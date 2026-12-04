"""FastAPI application exposing the deterministic engine, scenarios and exports."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import time
import unicodedata
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Any, cast
from urllib.parse import quote, urlencode

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from ai.client import AIClientError, OpenAICompatibleClient, ProviderSettings
from ai.fallback import build_fallback
from ai.schema import AICommentary
from ai.service import AIService
from api.auth import AuthStore, PaymentRecord, UserRecord, effective_plan, verify_password
from api.db import ScenarioRecord, ScenarioStore
from api.mailer import MailerError, send_email
from api.ratelimit import SlidingWindowLimiter
from api.schemas import (
    AdminOverview,
    AdminPaymentSummary,
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthResponse,
    AuthTokenResponse,
    CalculateRequest,
    CalculateResponse,
    ChangePasswordRequest,
    ChatRequest,
    ChatResponse,
    EmailVerificationResponse,
    ExplainRequest,
    ExplainResponse,
    ForgotPasswordRequest,
    HealthResponse,
    PaymentCreate,
    PaymentResponse,
    PlanUpdate,
    ProfileResponse,
    ResetPasswordRequest,
    ResetTokenResponse,
    ScenarioCreate,
    ScenarioDetail,
    ScenarioSummary,
    ScenarioUpdate,
    ShareDetail,
    ShareLink,
    UserResponse,
    VerifyEmailRequest,
)
from api.settings import Settings
from engine.calculator import calculate
from engine.errors import InputValidationError, RulesProfileError
from engine.models import CalculationResult
from engine.rules_loader import LoadedRules, load_rules
from reporting.context import ReportContext
from reporting.docx import build_docx
from reporting.pdf import build_pdf

WORKSPACE_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
LOGGER = logging.getLogger(__name__)
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
TOKEN_TTL_DAYS = 30
SUMMARY_METRICS = [
    "dwellings_planned",
    "built_footprint_m2",
    "floor_area_m2",
    "avg_levels",
    "density_hab_per_ha",
    "allocated_total_m2",
    "balance_remainder_m2",
]
SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}
CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: https://*.tile.openstreetmap.org https://tile.openstreetmap.org https://server.arcgisonline.com https://*.arcgisonline.com; "
    "font-src 'self'; "
    "connect-src 'self' https://nominatim.openstreetmap.org; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "form-action 'self'"
)


def _ai_service(rules: LoadedRules, settings: Settings) -> AIService:
    client: OpenAICompatibleClient | None = None
    if settings.ai_base_url:
        client = OpenAICompatibleClient(
            ProviderSettings(
                base_url=settings.ai_base_url,
                api_key=settings.ai_api_key,
                model=settings.ai_model,
                timeout_s=settings.ai_timeout_s,
                provider=settings.ai_provider,
            )
        )
    return AIService(rules.profile, client=client, model=settings.ai_model)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = Settings.from_env()
    rules = load_rules(settings.rules_path)
    db = settings.database_url or settings.database_path
    store = ScenarioStore(db)
    app.state.settings = settings
    app.state.rules = rules
    app.state.store = store
    app.state.auth_store = AuthStore(db)
    app.state.ai = _ai_service(rules, settings)
    app.state.login_limiter = SlidingWindowLimiter(
        settings.auth_login_max_failures, settings.auth_login_window_s
    )
    app.state.register_limiter = SlidingWindowLimiter(
        settings.auth_register_max_attempts, settings.auth_register_window_s
    )
    app.state.reset_limiter = SlidingWindowLimiter(
        settings.auth_reset_max_attempts, settings.auth_reset_window_s
    )
    yield


app = FastAPI(
    title="Calculatrice de l'urbaniste",
    version="0.1.0",
    description=(
        "Pré-dimensionnement urbain déterministe fondé sur la méthode de "
        "Zucchelli (1983). Outil pédagogique."
    ),
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def _apply_security_headers(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    response.headers.setdefault("Content-Security-Policy", CONTENT_SECURITY_POLICY)
    return response


@app.exception_handler(InputValidationError)
async def _input_validation_handler(
    _request: Request, exc: InputValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={"detail": str(exc), "errors": exc.errors},
    )


@app.exception_handler(RulesProfileError)
async def _rules_handler(_request: Request, exc: RulesProfileError) -> JSONResponse:
    return JSONResponse(status_code=500, content={"detail": str(exc), "errors": []})


def workspace_id(
    x_workspace_id: Annotated[str | None, Header()] = None,
) -> str:
    if not x_workspace_id:
        return "default"
    if not WORKSPACE_RE.match(x_workspace_id):
        raise HTTPException(
            status_code=400,
            detail="Identifiant d'espace de travail invalide (1-64 caractères alphanumériques).",
        )
    return x_workspace_id


def _rules(request: Request) -> LoadedRules:
    return cast(LoadedRules, request.app.state.rules)


def _store(request: Request) -> ScenarioStore:
    return cast(ScenarioStore, request.app.state.store)


def _ai(request: Request) -> AIService:
    return cast(AIService, request.app.state.ai)


def _auth_store(request: Request) -> AuthStore:
    return cast(AuthStore, request.app.state.auth_store)


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _limiter(request: Request, name: str) -> SlidingWindowLimiter:
    return cast(SlidingWindowLimiter, getattr(request.app.state, name))


def _too_many_attempts(limiter: SlidingWindowLimiter, key: str) -> HTTPException:
    return HTTPException(
        status_code=429,
        detail="Trop de tentatives. Réessayez plus tard.",
        headers={"Retry-After": str(limiter.retry_after(key))},
    )


def _token_payload(user: UserRecord, token: str) -> AuthTokenResponse:
    expires_at = (
        datetime.now(UTC) + timedelta(days=TOKEN_TTL_DAYS)
    ).isoformat(timespec="seconds")
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        expires_at=expires_at,
    )


def _settings(request: Request) -> Settings:
    return cast(Settings, request.app.state.settings)


def _payment_response(payment: PaymentRecord) -> PaymentResponse:
    return PaymentResponse(
        id=payment.id,
        user_id=payment.user_id,
        amount_cents=payment.amount_cents,
        currency=payment.currency,
        period_start=payment.period_start,
        period_end=payment.period_end,
        method=payment.method,
        reference=payment.reference,
        note=payment.note,
        created_at=payment.created_at,
    )


def _user_response(user: UserRecord) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        plan=effective_plan(user),
        created_at=user.created_at,
        updated_at=user.updated_at,
        plan_started_at=user.plan_started_at,
        plan_expires_at=user.plan_expires_at,
        email_verified=user.email_verified,
    )


def _send_verification_email(request: Request, user: UserRecord) -> None:
    settings = _settings(request)
    if not settings.smtp_configured:
        return
    token, _ = _auth_store(request).create_email_verification(user.id)
    link = f"{settings.app_base_url}/?verify={token}"
    try:
        send_email(
            settings,
            user.email,
            "Vérifiez votre adresse e-mail — Calculatrice de l'urbaniste",
            (
                "Bonjour,\n\n"
                "Confirmez votre adresse e-mail en ouvrant ce lien :\n"
                f"{link}\n\n"
                "Ce lien expire dans 24 heures. Si vous n'êtes pas à l'origine "
                "de cette inscription, ignorez ce message.\n"
            ),
        )
    except MailerError:
        LOGGER.warning("Échec de l'envoi de vérification e-mail", exc_info=True)


def _send_reset_email(request: Request, user: UserRecord, token: str) -> None:
    settings = _settings(request)
    link = f"{settings.app_base_url}/?reset={token}"
    send_email(
        settings,
        user.email,
        "Réinitialisation de mot de passe — Calculatrice de l'urbaniste",
        (
            "Bonjour,\n\n"
            "Un administrateur a initié une réinitialisation de mot de passe.\n"
            f"Ouvrez ce lien pour choisir un nouveau mot de passe : {link}\n\n"
            "Ce lien expire dans une heure et ne peut servir qu'une fois.\n"
        ),
    )


def _bearer_token(
    authorization: Annotated[str | None, Header()] = None,
    x_auth_token: Annotated[str | None, Header()] = None,
) -> str | None:
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[len("bearer ") :].strip()
    elif authorization:
        token = authorization.strip()
    if not token:
        token = (x_auth_token or "").strip()
    return token or None


def current_user_optional(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
    x_auth_token: Annotated[str | None, Header()] = None,
) -> UserRecord | None:
    token = _bearer_token(authorization, x_auth_token)
    if not token:
        return None
    return _auth_store(request).get_user_by_token(token)


def current_user(user: Annotated[UserRecord | None, Depends(current_user_optional)]) -> UserRecord:
    if user is None:
        raise HTTPException(status_code=401, detail="Authentification requise.")
    return user


def scenario_owner(
    user: Annotated[UserRecord | None, Depends(current_user_optional)],
    workspace: Annotated[str, Depends(workspace_id)],
) -> str:
    """Return the tenant owner key: authenticated user wins over workspace id."""
    return f"user:{user.id}" if user else workspace


def _compute(inputs: Any, rules: LoadedRules) -> CalculationResult:
    return calculate(inputs, rules)


def _summary(record: ScenarioRecord) -> ScenarioSummary:
    result = CalculationResult.model_validate(record.result)
    metrics = {
        key: metric.model_dump(mode="json")
        for key, metric in result.results.items()
        if key in SUMMARY_METRICS
    }
    return ScenarioSummary(
        id=record.id,
        name=record.name,
        description=record.description,
        created_at=record.created_at,
        updated_at=record.updated_at,
        share_token=record.share_token,
        rules=result.rules,
        metrics=metrics,
        site_area_m2=result.inputs.site_area_m2,
        balance=result.balance.model_dump(mode="json"),
        location=record.location,
    )


def _detail(record: ScenarioRecord) -> ScenarioDetail:
    summary = _summary(record)
    return ScenarioDetail(
        **summary.model_dump(),
        inputs=CalculationResult.model_validate(record.result).inputs,
        result=CalculationResult.model_validate(record.result),
        commentary=(
            AICommentary.model_validate(record.commentary)
            if record.commentary
            else None
        ),
    )


def _get_or_404(store: ScenarioStore, workspace: str, scenario_id: str) -> ScenarioRecord:
    record = store.get(workspace, scenario_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return record


def _slug(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", ascii_value).strip("-").lower()
    return slug or "scenario"


def _report_context(
    record: ScenarioRecord,
    rules: LoadedRules,
    commentary: AICommentary | None = None,
) -> ReportContext:
    result = CalculationResult.model_validate(record.result)
    if commentary is None:
        commentary = build_fallback(
            result,
            rules.profile,
            scenario_name=record.name,
            reason="Commentaire déterministe généré pour l'export.",
        )
    return ReportContext(
        result=result,
        profile=rules.profile,
        commentary=commentary,
        scenario_name=record.name,
    )


@app.get("/api/health", response_model=HealthResponse)
def health(request: Request) -> HealthResponse:
    rules: LoadedRules = request.app.state.rules
    return HealthResponse(
        status="ok",
        profile=rules.profile.profile.id,
        version=rules.profile.profile.version,
        sha256=rules.sha256,
    )


@app.post("/api/auth/register", response_model=AuthResponse, status_code=201)
def register(payload: AuthRegisterRequest, request: Request) -> AuthResponse:
    register_limiter = _limiter(request, "register_limiter")
    client_key = _client_ip(request)
    if register_limiter.is_limited(client_key):
        raise _too_many_attempts(register_limiter, client_key)
    register_limiter.record(client_key)

    email = payload.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Adresse e-mail invalide.")
    auth_store = _auth_store(request)
    if auth_store.get_user_by_email(email) is not None:
        raise HTTPException(status_code=409, detail="Un compte existe déjà pour cet e-mail.")
    user = auth_store.create_user(email, payload.password)
    token = secrets.token_urlsafe(32)
    auth_store.create_token(user.id, token)
    _send_verification_email(request, user)
    return AuthResponse(user=_user_response(user), token=_token_payload(user, token))


@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: AuthLoginRequest, request: Request) -> AuthResponse:
    email = payload.email.strip().lower()
    login_limiter = _limiter(request, "login_limiter")
    login_key = f"{_client_ip(request)}:{email}"
    if login_limiter.is_limited(login_key):
        raise _too_many_attempts(login_limiter, login_key)

    auth_store = _auth_store(request)
    user = auth_store.get_user_by_email(email)
    if user is None or not verify_password(payload.password, user.password_hash):
        login_limiter.record(login_key)
        raise HTTPException(status_code=401, detail="Identifiants invalides.")
    login_limiter.reset(login_key)
    token = secrets.token_urlsafe(32)
    auth_store.create_token(user.id, token)
    return AuthResponse(user=_user_response(user), token=_token_payload(user, token))


@app.post("/api/auth/logout", status_code=204)
def logout(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
    x_auth_token: Annotated[str | None, Header()] = None,
) -> Response:
    token = _bearer_token(authorization, x_auth_token)
    if token:
        _auth_store(request).delete_token(token)
    return Response(status_code=204)


@app.get("/api/auth/me", response_model=UserResponse)
def me(user: Annotated[UserRecord, Depends(current_user)]) -> UserResponse:
    return _user_response(user)


def _oauth_state_secret(settings: Settings) -> str:
    return settings.oauth_state_secret or settings.admin_token or settings.google_client_secret


def _sign_oauth_state(settings: Settings) -> str:
    payload = {"nonce": secrets.token_urlsafe(16), "ts": int(time.time())}
    raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
    sig = hmac.new(_oauth_state_secret(settings).encode(), raw.encode(), hashlib.sha256).hexdigest()
    return f"{raw}.{sig}"


def _verify_oauth_state(settings: Settings, state: str, max_age_s: int = 600) -> bool:
    try:
        raw, sig = state.rsplit(".", 1)
    except ValueError:
        return False
    expected = hmac.new(_oauth_state_secret(settings).encode(), raw.encode(), hashlib.sha256).hexdigest()
    if not secrets.compare_digest(sig, expected):
        return False
    try:
        payload = json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
        ts = int(payload.get("ts", 0))
    except Exception:
        return False
    return abs(int(time.time()) - ts) <= max_age_s


@app.get("/api/auth/google/login")
def google_login(request: Request) -> RedirectResponse:
    settings: Settings = request.app.state.settings
    if not settings.google_oauth_configured:
        raise HTTPException(status_code=503, detail="Connexion Google non configurée.")
    state = _sign_oauth_state(settings)
    redirect_uri = f"{settings.app_base_url}/api/auth/google/callback"
    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "prompt": "select_account",
    }
    return RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}")


@app.get("/api/auth/google/callback")
async def google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    settings: Settings = request.app.state.settings
    frontend = f"{settings.app_base_url}/"
    if error:
        return RedirectResponse(f"{frontend}?auth_error={quote('Connexion Google annulée.')}")
    if not settings.google_oauth_configured:
        return RedirectResponse(f"{frontend}?auth_error={quote('Connexion Google non configurée.')}")
    if not code or not state or not _verify_oauth_state(settings, state):
        return RedirectResponse(f"{frontend}?auth_error={quote('État OAuth invalide. Réessayez.')}")

    redirect_uri = f"{settings.app_base_url}/api/auth/google/callback"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": redirect_uri,
                },
            )
            token_res.raise_for_status()
            token_payload = token_res.json()
            access_token = str(token_payload.get("access_token", ""))
            if not access_token:
                raise ValueError("missing access_token")
            user_res = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            user_res.raise_for_status()
            info = user_res.json()
    except Exception:
        return RedirectResponse(f"{frontend}?auth_error={quote('Échec de la connexion Google. Réessayez.')}")

    email = str(info.get("email", "")).strip().lower()
    email_verified = bool(info.get("email_verified", False))
    if not email or not EMAIL_RE.match(email):
        return RedirectResponse(f"{frontend}?auth_error={quote('E-mail Google invalide.')}")
    if not email_verified:
        return RedirectResponse(f"{frontend}?auth_error={quote('E-mail Google non vérifié.')}")

    auth_store = _auth_store(request)
    user = auth_store.get_user_by_email(email)
    if user is None:
        user = auth_store.create_user(email, secrets.token_urlsafe(32))
    if not user.email_verified:
        auth_store.mark_email_verified(user.id)
        user = auth_store.get_user_by_email(email) or user

    token = secrets.token_urlsafe(32)
    auth_store.create_token(user.id, token)
    return RedirectResponse(f"{frontend}?auth_token={quote(token, safe='')}")


def require_admin(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    token = _bearer_token(authorization, None)
    admin_token = str(request.app.state.settings.admin_token)
    if not admin_token or not token or not secrets.compare_digest(token, admin_token):
        raise HTTPException(status_code=403, detail="Accès administrateur refusé.")


@app.get("/api/admin/overview", response_model=AdminOverview)
def admin_overview(
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> AdminOverview:
    auth_store = _auth_store(request)
    users = auth_store.list_users()
    recent = auth_store.list_recent_payments(limit=8)
    return AdminOverview(
        user_count=len(users),
        pro_count=sum(1 for user in users if effective_plan(user) == "pro"),
        payment_total_cents=auth_store.payment_total_cents(),
        currency=recent[0].payment.currency if recent else "EUR",
        recent_payments=[
            AdminPaymentSummary(
                id=item.payment.id,
                user_id=item.payment.user_id,
                email=item.email,
                amount_cents=item.payment.amount_cents,
                currency=item.payment.currency,
                period_end=item.payment.period_end,
                created_at=item.payment.created_at,
            )
            for item in recent
        ],
    )


@app.get("/api/admin/users", response_model=list[UserResponse])
def admin_list_users(
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> list[UserResponse]:
    return [_user_response(user) for user in _auth_store(request).list_users()]


@app.put("/api/admin/users/{user_id}/plan", response_model=UserResponse)
def admin_set_user_plan(
    user_id: str,
    payload: PlanUpdate,
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> UserResponse:
    user = _auth_store(request).update_user_plan(
        user_id, payload.plan, payload.plan_expires_at
    )
    if user is None:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")
    return _user_response(user)


@app.post(
    "/api/admin/users/{user_id}/payments",
    response_model=PaymentResponse,
    status_code=201,
)
def admin_create_payment(
    user_id: str,
    payload: PaymentCreate,
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> PaymentResponse:
    auth_store = _auth_store(request)
    if auth_store.get_user_by_id(user_id) is None:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")
    payment = auth_store.create_payment(
        user_id,
        amount_cents=payload.amount_cents,
        currency=payload.currency.upper(),
        period_start=payload.period_start,
        period_end=payload.period_end,
        method=payload.method,
        reference=payload.reference,
        note=payload.note,
    )
    if payload.activate_pro:
        auth_store.extend_pro(user_id, payload.period_end)
    return _payment_response(payment)


@app.get(
    "/api/admin/users/{user_id}/payments", response_model=list[PaymentResponse]
)
def admin_list_payments(
    user_id: str,
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> list[PaymentResponse]:
    auth_store = _auth_store(request)
    if auth_store.get_user_by_id(user_id) is None:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")
    return [_payment_response(item) for item in auth_store.list_payments(user_id)]


@app.delete("/api/admin/payments/{payment_id}", status_code=204)
def admin_delete_payment(
    payment_id: str,
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> Response:
    if not _auth_store(request).delete_payment(payment_id):
        raise HTTPException(status_code=404, detail="Paiement introuvable.")
    return Response(status_code=204)


@app.post(
    "/api/admin/users/{user_id}/reset-token", response_model=ResetTokenResponse
)
def admin_reset_token(
    user_id: str,
    request: Request,
    admin: Annotated[None, Depends(require_admin)],
) -> ResetTokenResponse:
    auth_store = _auth_store(request)
    user = auth_store.get_user_by_id(user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Utilisateur introuvable.")
    token, expires_at = auth_store.create_password_reset(user.id)
    if _settings(request).smtp_configured:
        try:
            _send_reset_email(request, user, token)
        except MailerError:
            LOGGER.warning("Échec de l'envoi du lien de réinitialisation", exc_info=True)
    return ResetTokenResponse(token=token, expires_at=expires_at)


@app.post("/api/auth/forgot-password", status_code=202)
def forgot_password(payload: ForgotPasswordRequest, request: Request) -> Response:
    limiter = _limiter(request, "reset_limiter")
    client_key = _client_ip(request)
    if limiter.is_limited(client_key):
        raise _too_many_attempts(limiter, client_key)
    limiter.record(client_key)

    settings = _settings(request)
    if not settings.smtp_configured:
        raise HTTPException(
            status_code=503,
            detail=(
                "L'envoi d'e-mails n'est pas configuré. "
                "Contactez l'administrateur pour réinitialiser votre mot de passe."
            ),
        )

    email = payload.email.strip().lower()
    user = _auth_store(request).get_user_by_email(email)
    if user is not None:
        token, _ = _auth_store(request).create_password_reset(user.id)
        try:
            _send_reset_email(request, user, token)
        except MailerError:
            LOGGER.warning("Échec de l'envoi du lien de réinitialisation", exc_info=True)
    return Response(status_code=202)


@app.post("/api/auth/reset-password", status_code=204)
def reset_password(payload: ResetPasswordRequest, request: Request) -> Response:
    limiter = _limiter(request, "reset_limiter")
    client_key = _client_ip(request)
    if limiter.is_limited(client_key):
        raise _too_many_attempts(limiter, client_key)
    limiter.record(client_key)

    if not _auth_store(request).consume_password_reset(payload.token, payload.password):
        raise HTTPException(
            status_code=400, detail="Lien de réinitialisation invalide ou expiré."
        )
    return Response(status_code=204)


@app.post("/api/auth/verify-email", response_model=EmailVerificationResponse)
def verify_email(payload: VerifyEmailRequest, request: Request) -> EmailVerificationResponse:
    if not _auth_store(request).consume_email_verification(payload.token):
        raise HTTPException(status_code=400, detail="Lien de vérification invalide ou expiré.")
    return EmailVerificationResponse(email_verified=True)


@app.post("/api/auth/resend-verification", status_code=202)
def resend_verification(
    request: Request,
    user: Annotated[UserRecord, Depends(current_user)],
) -> Response:
    if user.email_verified:
        raise HTTPException(status_code=400, detail="Cette adresse e-mail est déjà vérifiée.")
    if not _settings(request).smtp_configured:
        raise HTTPException(
            status_code=503,
            detail="L'envoi d'e-mails n'est pas configuré. Contactez l'administrateur.",
        )
    _send_verification_email(request, user)
    return Response(status_code=202)


@app.post("/api/auth/password", response_model=AuthTokenResponse)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    user: Annotated[UserRecord, Depends(current_user)],
) -> AuthTokenResponse:
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=401, detail="Mot de passe actuel invalide.")
    auth_store = _auth_store(request)
    auth_store.set_password(user.id, payload.new_password)
    auth_store.revoke_user_tokens(user.id)
    token = secrets.token_urlsafe(32)
    auth_store.create_token(user.id, token)
    return _token_payload(user, token)


@app.get("/api/geocode")
def geocode(q: str) -> list[dict[str, Any]]:
    query = q.strip()
    if not query:
        return []
    from urllib.parse import quote, urlencode
    from urllib.request import Request as UrlRequest, urlopen

    url = "https://nominatim.openstreetmap.org/search?" + urlencode(
        {"format": "json", "limit": 5, "q": query}
    )
    req = UrlRequest(url, headers={"User-Agent": "CalculatriceUrbaniste/1.0"})
    try:
        with urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Géocodage indisponible: {exc}") from exc
    if not isinstance(data, list):
        return []
    return [
        {
            "lat": float(item.get("lat", 0)),
            "lon": float(item.get("lon", 0)),
            "display_name": str(item.get("display_name", "")),
        }
        for item in data[:5]
        if isinstance(item, dict)
    ]


@app.get("/api/rules", response_model=ProfileResponse)
def profile(request: Request) -> ProfileResponse:
    rules: LoadedRules = request.app.state.rules
    settings: Settings = request.app.state.settings
    profile_data = rules.profile.profile
    return ProfileResponse(
        profile_id=profile_data.id,
        version=profile_data.version,
        sha256=rules.sha256,
        label=profile_data.label,
        source=profile_data.source.model_dump(mode="json"),
        disclaimer=profile_data.disclaimer,
        norms=rules.profile.norms.model_dump(mode="json"),
        validation=rules.profile.validation.model_dump(mode="json"),
        units=rules.profile.units.model_dump(mode="json"),
        formulas=[formula.model_dump(mode="json") for formula in rules.profile.formulas],
        coherence_rules=[
            rule.model_dump(mode="json") for rule in rules.profile.coherence.rules
        ],
        formula_count=len(rules.profile.formulas),
        coherence_rule_count=len(rules.profile.coherence.rules),
        ai_configured=bool(settings.ai_base_url and settings.ai_model),
        ai_provider=settings.ai_provider,
        ai_model=settings.ai_model,
        google_auth_enabled=settings.google_oauth_configured,
    )


@app.post("/api/calculate", response_model=CalculateResponse)
def calculate_endpoint(payload: CalculateRequest, request: Request) -> CalculateResponse:
    rules: LoadedRules = _rules(request)
    return CalculateResponse(result=_compute(payload.inputs, rules))


@app.post("/api/explain", response_model=ExplainResponse)
def explain_endpoint(payload: ExplainRequest, request: Request) -> ExplainResponse:
    rules: LoadedRules = _rules(request)
    result = _compute(payload.inputs, rules)
    commentary = _ai(request).explain(result, payload.scenario_name)
    return ExplainResponse(result=result, commentary=commentary)


@app.post("/api/chat", response_model=ChatResponse)
def chat_endpoint(
    payload: ChatRequest,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ChatResponse:
    context = ""
    if payload.scenario_id:
        record = _get_or_404(_store(request), owner, payload.scenario_id)
        result = CalculationResult.model_validate(record.result)
        metrics = result.results
        findings = result.findings
        context = (
            f"Scénario sélectionné: {record.name}\n"
            f"Description: {record.description}\n"
            f"Site: {result.inputs.site_area_m2} m², Population: {result.inputs.population}, "
            f"COS: {result.inputs.cos}, CES: {result.inputs.ces}\n"
            f"Logements planifiés: {metrics.get('dwellings_planned').value if metrics.get('dwellings_planned') else 'n/a'}\n"
            f"Emprise bâtie: {metrics.get('built_footprint_m2').value if metrics.get('built_footprint_m2') else 'n/a'} m²\n"
            f"Reste bilan: {result.balance.remainder_m2} m²\n"
            f"Constats: {', '.join(f.code for f in findings) or 'aucun'}\n"
        )
    system = (
        "Tu es l'assistant de la Calculatrice de l'urbaniste. "
        "Réponds en français, clairement et de façon pratique. "
        "N'invente pas de chiffres, de normes ou de résultats non fournis. "
        "Si un chiffre manque, dis-le explicitement. "
        "Utilise le contexte du scénario quand il est fourni.\n\n"
        f"{context}"
    )
    messages = [{"role": "system", "content": system}]
    for msg in payload.messages[-20:]:
        messages.append({"role": msg.role, "content": msg.content})
    try:
        reply = _ai(request).chat(messages)
    except AIClientError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return ChatResponse(reply=reply)


@app.get("/api/scenarios", response_model=list[ScenarioSummary])
def list_scenarios(
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> list[ScenarioSummary]:
    return [_summary(record) for record in _store(request).list(owner)]


@app.post("/api/scenarios", response_model=ScenarioDetail, status_code=201)
def create_scenario(
    payload: ScenarioCreate,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ScenarioDetail:
    rules: LoadedRules = _rules(request)
    result = _compute(payload.inputs, rules)
    record = _store(request).create(
        owner,
        payload.name,
        payload.description,
        payload.inputs.model_dump(mode="json"),
        result.model_dump(mode="json"),
        payload.location.model_dump(mode="json") if payload.location else None,
    )
    return _detail(record)


@app.get("/api/scenarios/{scenario_id}", response_model=ScenarioDetail)
def get_scenario(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ScenarioDetail:
    return _detail(_get_or_404(_store(request), owner, scenario_id))


@app.put("/api/scenarios/{scenario_id}", response_model=ScenarioDetail)
def update_scenario(
    scenario_id: str,
    payload: ScenarioUpdate,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ScenarioDetail:
    store = _store(request)
    current = _get_or_404(store, owner, scenario_id)
    rules: LoadedRules = _rules(request)
    result_payload = None
    inputs_payload = None
    if payload.inputs is not None:
        result = _compute(payload.inputs, rules)
        inputs_payload = payload.inputs.model_dump(mode="json")
        result_payload = result.model_dump(mode="json")
    kwargs: dict[str, Any] = {}
    if "location" in payload.model_fields_set:
        kwargs["location"] = payload.location.model_dump(mode="json") if payload.location else None
    record = store.update(
        owner,
        current.id,
        name=payload.name,
        description=payload.description,
        inputs=inputs_payload,
        result=result_payload,
        commentary=None,
        **kwargs,
    )
    if record is None:  # pragma: no cover - defensive
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return _detail(record)


@app.delete("/api/scenarios/{scenario_id}", status_code=204)
def delete_scenario(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> Response:
    if not _store(request).delete(owner, scenario_id):
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return Response(status_code=204)


@app.post(
    "/api/scenarios/{scenario_id}/duplicate",
    response_model=ScenarioDetail,
    status_code=201,
)
def duplicate_scenario(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ScenarioDetail:
    record = _store(request).duplicate(owner, scenario_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return _detail(record)


@app.post("/api/scenarios/{scenario_id}/explain", response_model=ScenarioDetail)
def explain_scenario(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ScenarioDetail:
    store = _store(request)
    record = _get_or_404(store, owner, scenario_id)
    result = CalculationResult.model_validate(record.result)
    commentary = _ai(request).explain(result, record.name)
    updated = store.update(
        owner,
        record.id,
        commentary=commentary.model_dump(mode="json"),
    )
    if updated is None:  # pragma: no cover - defensive
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return _detail(updated)


@app.post("/api/scenarios/{scenario_id}/share", response_model=ShareLink)
def share_scenario(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> ShareLink:
    token = _store(request).ensure_share_token(owner, scenario_id)
    if token is None:
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return ShareLink(token=token, path=f"/share/{token}")


@app.delete("/api/scenarios/{scenario_id}/share", status_code=204)
def unshare_scenario(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> Response:
    if not _store(request).revoke_share(owner, scenario_id):
        raise HTTPException(status_code=404, detail="Scénario introuvable.")
    return Response(status_code=204)


@app.get("/api/share/{token}", response_model=ShareDetail)
def get_shared(token: str, request: Request) -> ShareDetail:
    record = _store(request).get_by_share_token(token)
    if record is None:
        raise HTTPException(status_code=404, detail="Lien de partage introuvable.")
    result = CalculationResult.model_validate(record.result)
    return ShareDetail(
        name=record.name,
        description=record.description,
        inputs=result.inputs,
        result=result,
        commentary=(
            AICommentary.model_validate(record.commentary)
            if record.commentary
            else None
        ),
        rules=result.rules,
    )


def _export_response(
    record: ScenarioRecord,
    request: Request,
    extension: str,
) -> Response:
    rules: LoadedRules = _rules(request)
    commentary = (
        AICommentary.model_validate(record.commentary) if record.commentary else None
    )
    context = _report_context(record, rules, commentary)
    media_type = (
        "application/pdf"
        if extension == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    payload = build_pdf(context) if extension == "pdf" else build_docx(context)
    filename = f"note-programmation-{_slug(record.name)}.{extension}"
    return Response(
        content=payload,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/scenarios/{scenario_id}/export.pdf")
def export_pdf(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> Response:
    record = _get_or_404(_store(request), owner, scenario_id)
    return _export_response(record, request, "pdf")


@app.get("/api/scenarios/{scenario_id}/export.docx")
def export_docx(
    scenario_id: str,
    request: Request,
    owner: Annotated[str, Depends(scenario_owner)],
) -> Response:
    record = _get_or_404(_store(request), owner, scenario_id)
    return _export_response(record, request, "docx")


@app.get("/api/share/{token}/export.pdf")
def export_shared_pdf(token: str, request: Request) -> Response:
    record = _store(request).get_by_share_token(token)
    if record is None:
        raise HTTPException(status_code=404, detail="Lien de partage introuvable.")
    return _export_response(record, request, "pdf")


@app.get("/api/share/{token}/export.docx")
def export_shared_docx(token: str, request: Request) -> Response:
    record = _store(request).get_by_share_token(token)
    if record is None:
        raise HTTPException(status_code=404, detail="Lien de partage introuvable.")
    return _export_response(record, request, "docx")


def _mount_frontend(application: FastAPI, dist: Path) -> None:
    assets = dist / "assets"
    if assets.is_dir():
        application.mount("/assets", StaticFiles(directory=assets), name="assets")

    @application.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Route API introuvable.")
        candidate = (dist / full_path).resolve()
        if dist.resolve() in candidate.parents and candidate.is_file():
            return FileResponse(candidate)
        index = dist / "index.html"
        if index.is_file():
            return FileResponse(index)
        raise HTTPException(
            status_code=404,
            detail="Interface non construite. Lancez `npm run build` dans web/.",
        )


_mount_frontend(app, Settings.from_env().web_dist)
