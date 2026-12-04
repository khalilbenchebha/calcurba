"""API request and response models."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ai.schema import AICommentary
from engine.models import CalculationResult, Inputs, RulesRef


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CalculateRequest(StrictModel):
    inputs: Inputs


class ExplainRequest(StrictModel):
    inputs: Inputs
    scenario_name: str | None = Field(default=None, max_length=120)


class CalculateResponse(StrictModel):
    result: CalculationResult


class ExplainResponse(StrictModel):
    result: CalculationResult
    commentary: AICommentary


class ScenarioPoint(StrictModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class ScenarioLocation(StrictModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    label: str = Field(default="", max_length=300)
    polygon: list[ScenarioPoint] = Field(default_factory=list, max_length=200)


class ScenarioCreate(StrictModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2_000)
    inputs: Inputs
    location: ScenarioLocation | None = None


class ScenarioUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2_000)
    inputs: Inputs | None = None
    location: ScenarioLocation | None = None


class ScenarioSummary(StrictModel):
    id: str
    name: str
    description: str
    created_at: str
    updated_at: str
    share_token: str | None
    rules: RulesRef
    metrics: dict[str, Any]
    site_area_m2: float = 0.0
    balance: dict[str, Any] | None = None
    location: ScenarioLocation | None = None


class ScenarioDetail(ScenarioSummary):
    inputs: Inputs
    result: CalculationResult
    commentary: AICommentary | None


class ShareLink(StrictModel):
    token: str
    path: str


class ShareDetail(StrictModel):
    name: str
    description: str
    inputs: Inputs
    result: CalculationResult
    commentary: AICommentary | None
    rules: RulesRef


class ProfileResponse(StrictModel):
    profile_id: str
    version: str
    sha256: str
    label: str
    source: dict[str, Any]
    disclaimer: str
    norms: dict[str, Any]
    validation: dict[str, Any]
    units: dict[str, Any]
    formulas: list[dict[str, Any]]
    coherence_rules: list[dict[str, Any]]
    formula_count: int
    coherence_rule_count: int
    ai_configured: bool
    ai_provider: str | None = None
    ai_model: str | None = None
    google_auth_enabled: bool = False


class HealthResponse(StrictModel):
    status: str
    profile: str
    version: str
    sha256: str


class ApiError(StrictModel):
    detail: str
    errors: list[dict[str, str]] = Field(default_factory=list)


class UserResponse(StrictModel):
    id: str
    email: str
    plan: str = Field(pattern="^(free|pro)$")
    created_at: str
    updated_at: str
    plan_started_at: str | None = None
    plan_expires_at: str | None = None
    email_verified: bool = False


class AdminPaymentSummary(StrictModel):
    id: str
    user_id: str
    email: str
    amount_cents: int
    currency: str
    period_end: str | None
    created_at: str


class AdminOverview(StrictModel):
    user_count: int
    pro_count: int
    payment_total_cents: int
    currency: str = "EUR"
    recent_payments: list[AdminPaymentSummary] = Field(default_factory=list)


class PaymentCreate(StrictModel):
    amount_cents: int = Field(ge=0, le=1_000_000_000)
    currency: str = Field(default="EUR", pattern="^[A-Za-z]{3}$")
    period_start: datetime | None = None
    period_end: datetime | None = None
    method: str = Field(default="", max_length=60)
    reference: str = Field(default="", max_length=160)
    note: str = Field(default="", max_length=600)
    activate_pro: bool = True

    @model_validator(mode="after")
    def _check_period(self) -> PaymentCreate:
        if self.activate_pro and self.period_end is None:
            raise ValueError(
                "period_end est requis lorsque le paiement active le plan Pro."
            )
        if self.period_start is not None and self.period_end is not None:
            start = self.period_start
            end = self.period_end
            if start.tzinfo is None:
                start = start.replace(tzinfo=UTC)
            if end.tzinfo is None:
                end = end.replace(tzinfo=UTC)
            if end <= start:
                raise ValueError("period_end doit être postérieur à period_start.")
        return self


class PaymentResponse(StrictModel):
    id: str
    user_id: str
    amount_cents: int
    currency: str
    period_start: str | None
    period_end: str | None
    method: str
    reference: str
    note: str
    created_at: str


class ResetTokenResponse(StrictModel):
    token: str
    expires_at: str


class ForgotPasswordRequest(StrictModel):
    email: str = Field(min_length=3, max_length=254)


class ResetPasswordRequest(StrictModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(StrictModel):
    token: str = Field(min_length=10, max_length=200)


class EmailVerificationResponse(StrictModel):
    email_verified: bool


class ChangePasswordRequest(StrictModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class AuthTokenResponse(StrictModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: str


class AuthResponse(StrictModel):
    user: UserResponse
    token: AuthTokenResponse


class AuthRegisterRequest(StrictModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class AuthLoginRequest(StrictModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class PlanUpdate(StrictModel):
    plan: str = Field(pattern="^(free|pro)$")
    plan_expires_at: datetime | None = None


class ChatMessage(StrictModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(StrictModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=20)
    scenario_id: str | None = None


class ChatResponse(StrictModel):
    reply: str
