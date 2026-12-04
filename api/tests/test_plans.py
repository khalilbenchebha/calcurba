"""Plans datés, paiements manuels, réinitialisation et vérification e-mail."""

from __future__ import annotations

import re
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.schemas import PaymentCreate

PASSWORD = "supersecret1"
ADMIN = "admin-secret-token"


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("CALC_DB_PATH", str(tmp_path / "security.sqlite3"))
    for key in (
        "CALC_AI_PROVIDER",
        "CALC_AI_BASE_URL",
        "CALC_AI_API_KEY",
        "CALC_AI_MODEL",
        "CALC_ADMIN_TOKEN",
        "CALC_SMTP_HOST",
        "CALC_SMTP_FROM",
        "CALC_SMTP_USER",
        "CALC_SMTP_PASSWORD",
    ):
        monkeypatch.setenv(key, "")
    with TestClient(app) as test_client:
        yield test_client


def _register(
    client: TestClient, email: str = "plan@example.com", password: str = PASSWORD
) -> dict[str, Any]:
    response = client.post(
        "/api/auth/register", json={"email": email, "password": password}
    )
    assert response.status_code == 201, response.text
    return cast(dict[str, Any], response.json())


def _admin_headers(token: str = ADMIN) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_payment_schema_accepts_mixed_naive_and_aware_dates() -> None:
    payment = PaymentCreate(
        amount_cents=4900,
        period_start=datetime.fromisoformat("2026-01-01T00:00:00"),
        period_end=datetime.fromisoformat("2027-01-01T00:00:00+00:00"),
    )
    assert payment.period_end is not None
    with pytest.raises(ValueError):
        PaymentCreate(
            amount_cents=4900,
            period_start=datetime.fromisoformat("2027-01-01T00:00:00+00:00"),
            period_end=datetime.fromisoformat("2026-01-01T00:00:00"),
        )


def test_admin_endpoints_require_admin_token(client: TestClient) -> None:
    _register(client)
    assert client.get("/api/admin/users").status_code == 403
    assert client.get("/api/admin/overview").status_code == 403


def test_expired_pro_plan_falls_back_to_free(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_ADMIN_TOKEN", ADMIN)
    with TestClient(app) as admin_client:
        created = _register(admin_client)
        user_id = created["user"]["id"]
        user_token = created["token"]["access_token"]

        updated = admin_client.put(
            f"/api/admin/users/{user_id}/plan",
            json={"plan": "pro", "plan_expires_at": "2020-01-01T00:00:00Z"},
            headers=_admin_headers(),
        )
        assert updated.status_code == 200, updated.text
        assert updated.json()["plan"] == "free"
        assert updated.json()["plan_expires_at"].startswith("2020-01-01")

        me = admin_client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {user_token}"}
        )
        assert me.status_code == 200
        assert me.json()["plan"] == "free"


def test_payment_records_and_extends_plan(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_ADMIN_TOKEN", ADMIN)
    with TestClient(app) as admin_client:
        created = _register(admin_client)
        user_id = created["user"]["id"]

        first = admin_client.post(
            f"/api/admin/users/{user_id}/payments",
            json={
                "amount_cents": 4900,
                "currency": "eur",
                "period_start": "2026-01-01T00:00:00Z",
                "period_end": "2027-01-01T00:00:00Z",
                "method": "virement",
                "reference": "FAC-2026-001",
                "note": "Abonnement annuel",
            },
            headers=_admin_headers(),
        )
        assert first.status_code == 201, first.text
        assert first.json()["amount_cents"] == 4900
        assert first.json()["currency"] == "EUR"

        # A later payment keeps the later expiry.
        second = admin_client.post(
            f"/api/admin/users/{user_id}/payments",
            json={
                "amount_cents": 1900,
                "period_end": "2026-06-01T00:00:00Z",
            },
            headers=_admin_headers(),
        )
        assert second.status_code == 201

        users = admin_client.get("/api/admin/users", headers=_admin_headers())
        assert users.status_code == 200
        row = next(item for item in users.json() if item["id"] == user_id)
        assert row["plan"] == "pro"
        assert row["plan_expires_at"].startswith("2027-01-01")

        payments = admin_client.get(
            f"/api/admin/users/{user_id}/payments", headers=_admin_headers()
        )
        assert payments.status_code == 200
        assert len(payments.json()) == 2

        overview = admin_client.get("/api/admin/overview", headers=_admin_headers())
        assert overview.status_code == 200
        body = overview.json()
        assert body["user_count"] == 1
        assert body["pro_count"] == 1
        assert body["payment_total_cents"] == 6800
        assert body["recent_payments"][0]["email"] == "plan@example.com"


def test_payment_requires_period_end_when_activating(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_ADMIN_TOKEN", ADMIN)
    with TestClient(app) as admin_client:
        created = _register(admin_client)
        response = admin_client.post(
            f"/api/admin/users/{created['user']['id']}/payments",
            json={"amount_cents": 1000},
            headers=_admin_headers(),
        )
        assert response.status_code == 422


def test_admin_reset_token_changes_password_and_revokes_sessions(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_ADMIN_TOKEN", ADMIN)
    with TestClient(app) as admin_client:
        created = _register(admin_client)
        user_id = created["user"]["id"]
        old_token = created["token"]["access_token"]

        reset = admin_client.post(
            f"/api/admin/users/{user_id}/reset-token", headers=_admin_headers()
        )
        assert reset.status_code == 200, reset.text
        reset_token = reset.json()["token"]

        changed = admin_client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "password": "newpassword1"},
        )
        assert changed.status_code == 204, changed.text

        assert (
            admin_client.get(
                "/api/auth/me", headers={"Authorization": f"Bearer {old_token}"}
            ).status_code
            == 401
        )
        assert (
            admin_client.post(
                "/api/auth/login",
                json={"email": "plan@example.com", "password": PASSWORD},
            ).status_code
            == 401
        )
        relogin = admin_client.post(
            "/api/auth/login",
            json={"email": "plan@example.com", "password": "newpassword1"},
        )
        assert relogin.status_code == 200

        # The token is single-use.
        replay = admin_client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "password": "anotherpass1"},
        )
        assert replay.status_code == 400


def test_forgot_password_without_smtp_is_explicit(client: TestClient) -> None:
    _register(client)
    response = client.post(
        "/api/auth/forgot-password", json={"email": "plan@example.com"}
    )
    assert response.status_code == 503
    assert "administrateur" in response.json()["detail"]


def _smtp_client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, name: str
) -> TestClient:
    monkeypatch.setenv("CALC_DB_PATH", str(tmp_path / name))
    monkeypatch.setenv("CALC_ADMIN_TOKEN", "")
    monkeypatch.setenv("CALC_SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("CALC_SMTP_PORT", "587")
    monkeypatch.setenv("CALC_SMTP_FROM", "noreply@example.com")
    monkeypatch.setenv("CALC_APP_BASE_URL", "https://calc.example.com")
    return TestClient(app)


def test_forgot_password_sends_reset_link(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[dict[str, str]] = []

    def fake_send(settings: Any, to: str, subject: str, body: str) -> None:
        sent.append({"to": to, "subject": subject, "body": body})

    monkeypatch.setattr("api.main.send_email", fake_send)
    with _smtp_client(tmp_path, monkeypatch, "smtp-forgot.sqlite3") as smtp_client:
        _register(smtp_client)
        response = smtp_client.post(
            "/api/auth/forgot-password", json={"email": "plan@example.com"}
        )
        assert response.status_code == 202
        message = next(item for item in sent if "Réinitialisation" in item["subject"])
        match = re.search(r"[?&]reset=([A-Za-z0-9_-]+)", message["body"])
        assert match is not None
        token = match.group(1)

        reset = smtp_client.post(
            "/api/auth/reset-password",
            json={"token": token, "password": "brandnewpass1"},
        )
        assert reset.status_code == 204
        login = smtp_client.post(
            "/api/auth/login",
            json={"email": "plan@example.com", "password": "brandnewpass1"},
        )
        assert login.status_code == 200


def test_verify_email_flow(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[dict[str, str]] = []

    def fake_send(settings: Any, to: str, subject: str, body: str) -> None:
        sent.append({"to": to, "subject": subject, "body": body})

    monkeypatch.setattr("api.main.send_email", fake_send)
    with _smtp_client(tmp_path, monkeypatch, "smtp-verify.sqlite3") as smtp_client:
        created = _register(smtp_client)
        assert created["user"]["email_verified"] is False
        message = next(item for item in sent if "Vérifiez" in item["subject"])
        match = re.search(r"[?&]verify=([A-Za-z0-9_-]+)", message["body"])
        assert match is not None

        verified = smtp_client.post(
            "/api/auth/verify-email", json={"token": match.group(1)}
        )
        assert verified.status_code == 200
        assert verified.json()["email_verified"] is True

        me = smtp_client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {created['token']['access_token']}"},
        )
        assert me.json()["email_verified"] is True


def test_change_password_rotates_session(client: TestClient) -> None:
    created = _register(client)
    old_token = created["token"]["access_token"]

    wrong = client.post(
        "/api/auth/password",
        json={"current_password": "wrongpassword", "new_password": "newsecret12"},
        headers={"Authorization": f"Bearer {old_token}"},
    )
    assert wrong.status_code == 401

    changed = client.post(
        "/api/auth/password",
        json={"current_password": PASSWORD, "new_password": "newsecret12"},
        headers={"Authorization": f"Bearer {old_token}"},
    )
    assert changed.status_code == 200, changed.text
    new_token = changed.json()["access_token"]

    assert (
        client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {old_token}"}
        ).status_code
        == 401
    )
    assert (
        client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {new_token}"}
        ).status_code
        == 200
    )
