"""Runtime configuration for the API."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from ai.client import resolve_provider_settings
from ai.env import load_env_file

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_RULES = ROOT / "rules" / "zucchelli-1983.yaml"
DEFAULT_DB = ROOT / "storage" / "calculatrice.sqlite3"
WEB_DIST = ROOT / "web" / "dist"


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    rules_path: Path
    database_path: Path
    web_dist: Path
    ai_base_url: str | None
    ai_api_key: str | None
    ai_model: str
    ai_timeout_s: float
    ai_provider: str | None = None
    admin_token: str = ""
    auth_login_max_failures: int = 10
    auth_login_window_s: int = 300
    auth_register_max_attempts: int = 20
    auth_register_window_s: int = 3600
    auth_reset_max_attempts: int = 5
    auth_reset_window_s: int = 900
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_starttls: bool = True
    app_base_url: str = "http://127.0.0.1:8000"
    database_url: str = ""
    google_client_id: str = ""
    google_client_secret: str = ""
    oauth_state_secret: str = ""

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host and self.smtp_from)

    @property
    def google_oauth_configured(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @classmethod
    def from_env(cls) -> Settings:
        load_env_file()
        provider = resolve_provider_settings(
            provider=os.getenv("CALC_AI_PROVIDER"),
            base_url=os.getenv("CALC_AI_BASE_URL"),
            api_key=os.getenv("CALC_AI_API_KEY"),
            model=os.getenv("CALC_AI_MODEL"),
            timeout_s=_env_float("CALC_AI_TIMEOUT_S", 45.0),
        )
        return cls(
            rules_path=Path(os.getenv("CALC_RULES_PATH", DEFAULT_RULES)),
            database_path=Path(os.getenv("CALC_DB_PATH", DEFAULT_DB)),
            web_dist=Path(os.getenv("CALC_WEB_DIST", WEB_DIST)),
            ai_base_url=provider.base_url,
            ai_api_key=provider.api_key,
            ai_model=provider.model,
            ai_timeout_s=provider.timeout_s,
            ai_provider=provider.provider,
            admin_token=os.getenv("CALC_ADMIN_TOKEN", "").strip(),
            auth_login_max_failures=_env_int("CALC_AUTH_LOGIN_MAX", 10),
            auth_login_window_s=_env_int("CALC_AUTH_LOGIN_WINDOW_S", 300),
            auth_register_max_attempts=_env_int("CALC_AUTH_REGISTER_MAX", 20),
            auth_register_window_s=_env_int("CALC_AUTH_REGISTER_WINDOW_S", 3600),
            auth_reset_max_attempts=_env_int("CALC_AUTH_RESET_MAX", 5),
            auth_reset_window_s=_env_int("CALC_AUTH_RESET_WINDOW_S", 900),
            smtp_host=os.getenv("CALC_SMTP_HOST", "").strip(),
            smtp_port=_env_int("CALC_SMTP_PORT", 587),
            smtp_user=os.getenv("CALC_SMTP_USER", "").strip(),
            smtp_password=os.getenv("CALC_SMTP_PASSWORD", ""),
            smtp_from=os.getenv("CALC_SMTP_FROM", "").strip(),
            smtp_starttls=_env_bool("CALC_SMTP_STARTTLS", True),
            app_base_url=os.getenv(
                "CALC_APP_BASE_URL", "http://127.0.0.1:8000"
            ).strip().rstrip("/"),
            database_url=os.getenv("DATABASE_URL", "").strip(),
            google_client_id=os.getenv("CALC_GOOGLE_CLIENT_ID", "").strip(),
            google_client_secret=os.getenv("CALC_GOOGLE_CLIENT_SECRET", "").strip(),
            oauth_state_secret=os.getenv("CALC_OAUTH_STATE_SECRET", "").strip(),
        )
