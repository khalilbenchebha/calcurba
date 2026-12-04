"""User accounts, plans, payments, password hashing and opaque bearer tokens.

Session, password-reset and e-mail-verification tokens are stored as SHA-256
hashes: a database leak does not expose usable credentials.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from api.sqlite_utils import connect, is_postgres

PBKDF2_ITERATIONS = 100_000
TOKEN_TTL_DAYS = 30
RESET_TTL_MINUTES = 60
VERIFY_TTL_HOURS = 24


@dataclass(frozen=True)
class UserRecord:
    id: str
    email: str
    password_hash: str
    plan: str
    created_at: str
    updated_at: str
    plan_started_at: str | None = None
    plan_expires_at: str | None = None
    email_verified: bool = False


@dataclass(frozen=True)
class PaymentRecord:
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


@dataclass(frozen=True)
class PaymentWithEmail:
    payment: PaymentRecord
    email: str


def _utcnow() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _to_iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat(timespec="seconds")


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def effective_plan(user: UserRecord) -> str:
    """Return ``pro`` only while the paid period is still valid."""
    if user.plan != "pro":
        return "free"
    if user.plan_expires_at and user.plan_expires_at <= _utcnow():
        return "free"
    return "pro"


def hash_password(password: str) -> str:
    """PBKDF2-HMAC-SHA256 password hash with a random hex salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt), PBKDF2_ITERATIONS
    )
    return f"pbkdf2$sha256${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    parts = stored.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2" or parts[1] != "sha256":
        return False
    try:
        salt = bytes.fromhex(parts[2])
        expected = bytes.fromhex(parts[3])
    except ValueError:
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS
    )
    return hmac.compare_digest(digest, expected)


def _ensure_columns(connection: Any, table: str, columns: dict[str, str]) -> None:
    try:
        connection.execute("SAVEPOINT ensure_cols")
        rows = connection.execute(f"PRAGMA table_info({table})").fetchall()
        connection.execute("RELEASE SAVEPOINT ensure_cols")
        existing = {str(row["name"]) for row in rows}
    except Exception:
        connection.execute("ROLLBACK TO SAVEPOINT ensure_cols")
        connection.execute("RELEASE SAVEPOINT ensure_cols")
        rows = connection.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_name = ?",
            (table,),
        ).fetchall()
        existing = {str(row["column_name"]) for row in rows}
    for name, definition in columns.items():
        if name not in existing:
            try:
                connection.execute("SAVEPOINT add_col")
                connection.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
                connection.execute("RELEASE SAVEPOINT add_col")
            except Exception:
                connection.execute("ROLLBACK TO SAVEPOINT add_col")
                connection.execute("RELEASE SAVEPOINT add_col")


class AuthStore:
    """SQLite persistence for users, plans, payments and tokens."""

    def __init__(self, database: str | Path) -> None:
        self.database = database
        if not (isinstance(database, str) and is_postgres(database)):
            Path(database).parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    plan TEXT NOT NULL DEFAULT 'free',
                    plan_started_at TEXT,
                    plan_expires_at TEXT,
                    email_verified INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS auth_tokens (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_auth_tokens_user
                    ON auth_tokens (user_id);
                CREATE TABLE IF NOT EXISTS payments (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    amount_cents INTEGER NOT NULL,
                    currency TEXT NOT NULL DEFAULT 'EUR',
                    period_start TEXT,
                    period_end TEXT,
                    method TEXT NOT NULL DEFAULT '',
                    reference TEXT NOT NULL DEFAULT '',
                    note TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_payments_user
                    ON payments (user_id);
                CREATE TABLE IF NOT EXISTS password_resets (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    used_at TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS email_verifications (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    used_at TEXT,
                    created_at TEXT NOT NULL
                );
                """
            )
            # Databases created before plans/payments existed.
            _ensure_columns(
                connection,
                "users",
                {
                    "plan_started_at": "TEXT",
                    "plan_expires_at": "TEXT",
                    "email_verified": "INTEGER NOT NULL DEFAULT 0",
                },
            )

    def _connect(self) -> Any:
        return connect(self.database)

    # -- Users ---------------------------------------------------------
    def create_user(self, email: str, password: str, plan: str = "free") -> UserRecord:
        user_id = secrets.token_hex(12)
        now = _utcnow()
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO users
                    (id, email, password_hash, plan, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (user_id, email, hash_password(password), plan, now, now),
            )
        return self.get_user_by_id(user_id) or UserRecord(  # pragma: no cover - defensive
            id=user_id,
            email=email,
            password_hash=hash_password(password),
            plan=plan,
            created_at=now,
            updated_at=now,
        )

    def get_user_by_email(self, email: str) -> UserRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM users WHERE email = ?", (email,)
            ).fetchone()
        return self._row_to_user(row) if row else None

    def get_user_by_id(self, user_id: str) -> UserRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM users WHERE id = ?", (user_id,)
            ).fetchone()
        return self._row_to_user(row) if row else None

    def list_users(self, limit: int = 500) -> list[UserRecord]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM users ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [self._row_to_user(row) for row in rows]

    def update_user_plan(
        self,
        user_id: str,
        plan: str,
        expires_at: datetime | None = None,
    ) -> UserRecord | None:
        existing = self.get_user_by_id(user_id)
        if existing is None:
            return None
        now = _utcnow()
        if plan == "pro":
            started = existing.plan_started_at or now
            expires = _to_iso(expires_at)
        else:
            started = None
            expires = None
        with self._connect() as connection:
            connection.execute(
                """
                UPDATE users
                SET plan = ?, plan_started_at = ?, plan_expires_at = ?, updated_at = ?
                WHERE id = ?
                """,
                (plan, started, expires, now, user_id),
            )
        return self.get_user_by_id(user_id)

    def extend_pro(self, user_id: str, period_end: datetime | None) -> UserRecord | None:
        """Activate/extend Pro, keeping the later of both expiry dates."""
        existing = self.get_user_by_id(user_id)
        if existing is None:
            return None
        candidate = _to_iso(period_end)
        current = existing.plan_expires_at
        if current and (candidate is None or current > candidate):
            candidate = current
        parsed = datetime.fromisoformat(candidate) if candidate else None
        return self.update_user_plan(user_id, "pro", parsed)

    def set_password(self, user_id: str, password: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                (hash_password(password), _utcnow(), user_id),
            )
        return cursor.rowcount > 0

    def mark_email_verified(self, user_id: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?",
                (_utcnow(), user_id),
            )
        return cursor.rowcount > 0

    # -- Session tokens ------------------------------------------------
    def create_token(self, user_id: str, token: str) -> None:
        expires_at = (
            datetime.now(UTC) + timedelta(days=TOKEN_TTL_DAYS)
        ).isoformat(timespec="seconds")
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO auth_tokens (token_hash, user_id, expires_at, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (_hash_token(token), user_id, expires_at, _utcnow()),
            )

    def get_user_by_token(self, token: str) -> UserRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT u.id, u.email, u.password_hash, u.plan, u.created_at,
                       u.updated_at, u.plan_started_at, u.plan_expires_at,
                       u.email_verified, t.expires_at AS token_expires_at
                FROM auth_tokens t
                JOIN users u ON u.id = t.user_id
                WHERE t.token_hash = ?
                """,
                (_hash_token(token),),
            ).fetchone()
        if row is None:
            return None
        if str(row["token_expires_at"]) <= _utcnow():
            self.delete_token(token)
            return None
        return self._row_to_user(row)

    def delete_token(self, token: str) -> None:
        with self._connect() as connection:
            connection.execute(
                "DELETE FROM auth_tokens WHERE token_hash = ?", (_hash_token(token),)
            )

    def revoke_user_tokens(self, user_id: str) -> None:
        with self._connect() as connection:
            connection.execute("DELETE FROM auth_tokens WHERE user_id = ?", (user_id,))

    # -- Password reset and e-mail verification ------------------------
    def create_password_reset(
        self, user_id: str, ttl_minutes: int = RESET_TTL_MINUTES
    ) -> tuple[str, str]:
        token = secrets.token_urlsafe(32)
        expires_at = (
            datetime.now(UTC) + timedelta(minutes=ttl_minutes)
        ).isoformat(timespec="seconds")
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO password_resets
                    (token_hash, user_id, expires_at, used_at, created_at)
                VALUES (?, ?, ?, NULL, ?)
                """,
                (_hash_token(token), user_id, expires_at, _utcnow()),
            )
        return token, expires_at

    def consume_password_reset(self, token: str, new_password: str) -> bool:
        now = _utcnow()
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM password_resets WHERE token_hash = ?",
                (_hash_token(token),),
            ).fetchone()
            if row is None:
                return False
            if row["used_at"] or str(row["expires_at"]) <= now:
                return False
            connection.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                (hash_password(new_password), now, str(row["user_id"])),
            )
            connection.execute(
                "UPDATE password_resets SET used_at = ? WHERE token_hash = ?",
                (now, _hash_token(token)),
            )
            connection.execute(
                "DELETE FROM auth_tokens WHERE user_id = ?", (str(row["user_id"]),)
            )
        return True

    def create_email_verification(
        self, user_id: str, ttl_hours: int = VERIFY_TTL_HOURS
    ) -> tuple[str, str]:
        token = secrets.token_urlsafe(32)
        expires_at = (
            datetime.now(UTC) + timedelta(hours=ttl_hours)
        ).isoformat(timespec="seconds")
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO email_verifications
                    (token_hash, user_id, expires_at, used_at, created_at)
                VALUES (?, ?, ?, NULL, ?)
                """,
                (_hash_token(token), user_id, expires_at, _utcnow()),
            )
        return token, expires_at

    def consume_email_verification(self, token: str) -> bool:
        now = _utcnow()
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM email_verifications WHERE token_hash = ?",
                (_hash_token(token),),
            ).fetchone()
            if row is None or row["used_at"] or str(row["expires_at"]) <= now:
                return False
            connection.execute(
                "UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?",
                (now, str(row["user_id"])),
            )
            connection.execute(
                "UPDATE email_verifications SET used_at = ? WHERE token_hash = ?",
                (now, _hash_token(token)),
            )
        return True

    # -- Payments ------------------------------------------------------
    def create_payment(
        self,
        user_id: str,
        amount_cents: int,
        currency: str = "EUR",
        period_start: datetime | None = None,
        period_end: datetime | None = None,
        method: str = "",
        reference: str = "",
        note: str = "",
    ) -> PaymentRecord:
        payment_id = secrets.token_hex(12)
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO payments
                    (id, user_id, amount_cents, currency, period_start,
                     period_end, method, reference, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payment_id,
                    user_id,
                    amount_cents,
                    currency.upper(),
                    _to_iso(period_start),
                    _to_iso(period_end),
                    method,
                    reference,
                    note,
                    _utcnow(),
                ),
            )
        payment = self.get_payment(payment_id)
        if payment is None:  # pragma: no cover - defensive
            raise RuntimeError("Paiement introuvable après insertion.")
        return payment

    def get_payment(self, payment_id: str) -> PaymentRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM payments WHERE id = ?", (payment_id,)
            ).fetchone()
        return self._row_to_payment(row) if row else None

    def list_payments(self, user_id: str) -> list[PaymentRecord]:
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC",
                (user_id,),
            ).fetchall()
        return [self._row_to_payment(row) for row in rows]

    def list_recent_payments(self, limit: int = 10) -> list[PaymentWithEmail]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT p.*, u.email
                FROM payments p
                JOIN users u ON u.id = p.user_id
                ORDER BY p.created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [
            PaymentWithEmail(payment=self._row_to_payment(row), email=str(row["email"]))
            for row in rows
        ]

    def payment_total_cents(self) -> int:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payments"
            ).fetchone()
        return int(row["total"]) if row else 0

    def delete_payment(self, payment_id: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM payments WHERE id = ?", (payment_id,)
            )
        return cursor.rowcount > 0

    # -- Row mapping ---------------------------------------------------
    @staticmethod
    def _row_to_user(row: Any) -> UserRecord:
        return UserRecord(
            id=str(row["id"]),
            email=str(row["email"]),
            password_hash=str(row["password_hash"]),
            plan=str(row["plan"]),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
            plan_started_at=(
                str(row["plan_started_at"]) if row["plan_started_at"] else None
            ),
            plan_expires_at=(
                str(row["plan_expires_at"]) if row["plan_expires_at"] else None
            ),
            email_verified=bool(row["email_verified"]),
        )

    @staticmethod
    def _row_to_payment(row: Any) -> PaymentRecord:
        return PaymentRecord(
            id=str(row["id"]),
            user_id=str(row["user_id"]),
            amount_cents=int(row["amount_cents"]),
            currency=str(row["currency"]),
            period_start=(
                str(row["period_start"]) if row["period_start"] else None
            ),
            period_end=str(row["period_end"]) if row["period_end"] else None,
            method=str(row["method"]),
            reference=str(row["reference"]),
            note=str(row["note"]),
            created_at=str(row["created_at"]),
        )
