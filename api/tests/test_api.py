"""API integration tests."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from api.main import app

REFERENCE_INPUTS = {
    "population": 1000,
    "tol": 2.5,
    "site_area_m2": 100_000,
    "cos": 1.0,
    "ces": 0.35,
    "allocations": {"roads": {"mode": "manual", "manual_m2": 15_000}},
}


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("CALC_DB_PATH", str(tmp_path / "test.sqlite3"))
    monkeypatch.setenv("DATABASE_URL", "")
    # Keep tests isolated from a developer's local .env (which setdefault
    # would otherwise load into the process).
    for key in (
        "CALC_AI_PROVIDER",
        "CALC_AI_BASE_URL",
        "CALC_AI_API_KEY",
        "CALC_AI_MODEL",
        "CALC_ADMIN_TOKEN",
    ):
        monkeypatch.setenv(key, "")
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def workspace_headers() -> dict[str, str]:
    return {"X-Workspace-Id": "test-workspace"}


def _create(
    client: TestClient, headers: dict[str, str], name: str = "Référence"
) -> dict[str, Any]:
    response = client.post(
        "/api/scenarios",
        headers=headers,
        json={"name": name, "inputs": REFERENCE_INPUTS},
    )
    assert response.status_code == 201, response.text
    return cast(dict[str, Any], response.json())


def test_health_and_rules(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["version"] == "1.0.0"

    rules = client.get("/api/rules")
    assert rules.status_code == 200
    body = rules.json()
    assert body["formula_count"] == 23
    assert body["coherence_rule_count"] == 10
    assert body["ai_configured"] is False
    assert body["ai_provider"] is None


def test_profile_reports_provider_preset(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_DB_PATH", str(tmp_path / "preset.sqlite3"))
    monkeypatch.setenv("CALC_AI_PROVIDER", "gemini")
    monkeypatch.setenv("CALC_AI_MODEL", "")
    monkeypatch.setenv("CALC_AI_BASE_URL", "")
    monkeypatch.setenv("CALC_AI_API_KEY", "test-key")

    with TestClient(app) as test_client:
        body = test_client.get("/api/rules").json()

    assert body["ai_configured"] is True
    assert body["ai_provider"] == "gemini"
    assert body["ai_model"] == "gemini-3.5-flash-lite"


def test_calculate_reference_case(client: TestClient) -> None:
    response = client.post("/api/calculate", json={"inputs": REFERENCE_INPUTS})
    assert response.status_code == 200, response.text
    result = response.json()["result"]
    assert result["results"]["dwellings_planned"]["value"] == 400
    assert result["results"]["built_footprint_m2"]["value"] == 35_000
    assert result["balance"]["remainder_m2"] == 25_000
    assert [finding["code"] for finding in result["findings"]] == ["surface_remainder"]


def test_invalid_input_returns_422(client: TestClient) -> None:
    response = client.post(
        "/api/calculate",
        json={"inputs": {**REFERENCE_INPUTS, "population": 0}},
    )
    assert response.status_code == 422


def test_scenario_crud_and_isolation(
    client: TestClient, workspace_headers: dict[str, str]
) -> None:
    created = _create(client, workspace_headers)
    scenario_id = created["id"]
    assert created["metrics"]["dwellings_planned"]["value"] == 400
    assert created["site_area_m2"] == 100_000
    assert created["balance"]["site_area_m2"] == 100_000
    assert any(c["id"] == "built_footprint" for c in created["balance"]["categories"])

    listed = client.get("/api/scenarios", headers=workspace_headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["site_area_m2"] == 100_000
    assert listed.json()[0]["balance"]["remainder_m2"] == 25_000

    other = client.get("/api/scenarios", headers={"X-Workspace-Id": "autre"})
    assert other.status_code == 200
    assert other.json() == []

    missing = client.get(f"/api/scenarios/{scenario_id}", headers={"X-Workspace-Id": "autre"})
    assert missing.status_code == 404

    updated = client.put(
        f"/api/scenarios/{scenario_id}",
        headers=workspace_headers,
        json={"name": "Référence modifiée", "inputs": {**REFERENCE_INPUTS, "population": 500}},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Référence modifiée"
    assert updated.json()["metrics"]["dwellings_planned"]["value"] == 200

    duplicated = client.post(
        f"/api/scenarios/{scenario_id}/duplicate", headers=workspace_headers
    )
    assert duplicated.status_code == 201
    assert duplicated.json()["name"].endswith("(copie)")

    deleted = client.delete(f"/api/scenarios/{scenario_id}", headers=workspace_headers)
    assert deleted.status_code == 204


def test_share_lifecycle(client: TestClient, workspace_headers: dict[str, str]) -> None:
    created = _create(client, workspace_headers)
    scenario_id = created["id"]

    shared = client.post(f"/api/scenarios/{scenario_id}/share", headers=workspace_headers)
    assert shared.status_code == 200
    token = shared.json()["token"]
    assert shared.json()["path"] == f"/share/{token}"

    public = client.get(f"/api/share/{token}")
    assert public.status_code == 200
    assert public.json()["result"]["results"]["dwellings_planned"]["value"] == 400

    revoked = client.delete(
        f"/api/scenarios/{scenario_id}/share", headers=workspace_headers
    )
    assert revoked.status_code == 204
    assert client.get(f"/api/share/{token}").status_code == 404


def test_explain_uses_fallback_without_provider(
    client: TestClient, workspace_headers: dict[str, str]
) -> None:
    created = _create(client, workspace_headers)
    scenario_id = created["id"]
    response = client.post(
        f"/api/scenarios/{scenario_id}/explain", headers=workspace_headers
    )
    assert response.status_code == 200
    commentary = response.json()["commentary"]
    assert commentary["source"] == "fallback"
    assert commentary["verified"] is True
    assert commentary["sections"]


def test_exports_pdf_and_docx(
    client: TestClient, workspace_headers: dict[str, str]
) -> None:
    created = _create(client, workspace_headers)
    scenario_id = created["id"]

    pdf = client.get(
        f"/api/scenarios/{scenario_id}/export.pdf", headers=workspace_headers
    )
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")
    assert len(pdf.content) > 5_000
    assert "attachment" in pdf.headers["content-disposition"]

    docx = client.get(
        f"/api/scenarios/{scenario_id}/export.docx", headers=workspace_headers
    )
    assert docx.status_code == 200
    assert docx.content.startswith(b"PK")


def test_shared_exports(client: TestClient, workspace_headers: dict[str, str]) -> None:
    created = _create(client, workspace_headers)
    token = client.post(
        f"/api/scenarios/{created['id']}/share", headers=workspace_headers
    ).json()["token"]

    assert client.get(f"/api/share/{token}/export.pdf").content.startswith(b"%PDF")
    assert client.get(f"/api/share/{token}/export.docx").content.startswith(b"PK")


def test_auth_me_requires_token(client: TestClient) -> None:
    response = client.get("/api/auth/me")
    assert response.status_code == 401


def test_auth_register_login_me_logout(client: TestClient) -> None:
    registered = client.post(
        "/api/auth/register",
        json={"email": "urbaniste@example.com", "password": "supersecret1"},
    )
    assert registered.status_code == 201, registered.text
    assert registered.json()["user"]["plan"] == "free"
    token = registered.json()["token"]["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "urbaniste@example.com"

    invalid_login = client.post(
        "/api/auth/login",
        json={"email": "urbaniste@example.com", "password": "wrongpassword"},
    )
    assert invalid_login.status_code == 401

    logged_in = client.post(
        "/api/auth/login",
        json={"email": "urbaniste@example.com", "password": "supersecret1"},
    )
    assert logged_in.status_code == 200
    assert logged_in.json()["token"]["token_type"] == "bearer"

    logout = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {logged_in.json()['token']['access_token']}"},
    )
    assert logout.status_code == 204

    after_logout = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {logged_in.json()['token']['access_token']}"},
    )
    assert after_logout.status_code == 401


def test_auth_duplicate_email_returns_409(client: TestClient) -> None:
    first = client.post(
        "/api/auth/register", json={"email": "doublon@example.com", "password": "supersecret1"}
    )
    assert first.status_code == 201
    second = client.post(
        "/api/auth/register", json={"email": "doublon@example.com", "password": "supersecret1"}
    )
    assert second.status_code == 409


def test_auth_scenario_isolation_per_user(client: TestClient) -> None:
    alice = client.post(
        "/api/auth/register", json={"email": "alice@example.com", "password": "supersecret1"}
    )
    assert alice.status_code == 201
    alice_token = alice.json()["token"]["access_token"]
    alice_headers = {"Authorization": f"Bearer {alice_token}"}

    created = client.post(
        "/api/scenarios",
        headers=alice_headers,
        json={"name": "Scénario Alice", "inputs": REFERENCE_INPUTS},
    )
    assert created.status_code == 201

    bob = client.post(
        "/api/auth/register", json={"email": "bob@example.com", "password": "supersecret1"}
    )
    assert bob.status_code == 201
    bob_headers = {"Authorization": f"Bearer {bob.json()['token']['access_token']}"}

    bob_scenarios = client.get("/api/scenarios", headers=bob_headers)
    assert bob_scenarios.status_code == 200
    assert bob_scenarios.json() == []

    alice_scenarios = client.get("/api/scenarios", headers=alice_headers)
    assert alice_scenarios.status_code == 200
    assert len(alice_scenarios.json()) == 1

    missing = client.get(f"/api/scenarios/{created.json()['id']}", headers=bob_headers)
    assert missing.status_code == 404


def test_admin_set_user_plan_requires_admin_token(client: TestClient) -> None:
    user = client.post(
        "/api/auth/register", json={"email": "admin-smoke@example.com", "password": "supersecret1"}
    )
    assert user.status_code == 201
    user_id = user.json()["user"]["id"]

    response = client.put(f"/api/admin/users/{user_id}/plan", json={"plan": "pro"})
    assert response.status_code == 403


def test_admin_set_user_plan_updates_plan(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_ADMIN_TOKEN", "admin-secret-token")
    with TestClient(app) as admin_client:
        user = admin_client.post(
            "/api/auth/register",
            json={"email": "admin-pro@example.com", "password": "supersecret1"},
        )
        assert user.status_code == 201
        user_id = user.json()["user"]["id"]
        user_token = user.json()["token"]["access_token"]

        response = admin_client.put(
            f"/api/admin/users/{user_id}/plan",
            json={"plan": "pro"},
            headers={"Authorization": "Bearer admin-secret-token"},
        )
        assert response.status_code == 200
        assert response.json()["plan"] == "pro"

        me = admin_client.get(
            "/api/auth/me", headers={"Authorization": f"Bearer {user_token}"}
        )
        assert me.status_code == 200
        assert me.json()["plan"] == "pro"


def test_admin_set_user_plan_rejects_unknown_plan(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_ADMIN_TOKEN", "admin-secret-token")
    with TestClient(app) as admin_client:
        user = admin_client.post(
            "/api/auth/register",
            json={"email": "admin-invalid@example.com", "password": "supersecret1"},
        )
        assert user.status_code == 201
        user_id = user.json()["user"]["id"]

        response = admin_client.put(
            f"/api/admin/users/{user_id}/plan",
            json={"plan": "platinum"},
            headers={"Authorization": "Bearer admin-secret-token"},
        )
        assert response.status_code == 422


def test_security_headers_are_applied(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    policy = response.headers["Content-Security-Policy"]
    assert "default-src 'self'" in policy
    assert "frame-ancestors 'none'" in policy


def test_login_is_rate_limited(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_DB_PATH", str(tmp_path / "ratelimit.sqlite3"))
    monkeypatch.setenv("CALC_AUTH_LOGIN_MAX", "3")
    monkeypatch.setenv("CALC_AUTH_LOGIN_WINDOW_S", "300")
    with TestClient(app) as limited:
        registered = limited.post(
            "/api/auth/register",
            json={"email": "limited@example.com", "password": "supersecret1"},
        )
        assert registered.status_code == 201

        wrong = {"email": "limited@example.com", "password": "wrongpassword"}
        for _ in range(3):
            assert limited.post("/api/auth/login", json=wrong).status_code == 401

        blocked = limited.post("/api/auth/login", json=wrong)
        assert blocked.status_code == 429
        assert int(blocked.headers["Retry-After"]) > 0

        # Even the right password stays blocked until the window expires.
        correct = {"email": "limited@example.com", "password": "supersecret1"}
        assert limited.post("/api/auth/login", json=correct).status_code == 429


def test_register_is_rate_limited(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CALC_DB_PATH", str(tmp_path / "ratelimit-register.sqlite3"))
    monkeypatch.setenv("CALC_AUTH_REGISTER_MAX", "1")
    monkeypatch.setenv("CALC_AUTH_REGISTER_WINDOW_S", "300")
    with TestClient(app) as limited:
        first = limited.post(
            "/api/auth/register",
            json={"email": "first@example.com", "password": "supersecret1"},
        )
        assert first.status_code == 201
        second = limited.post(
            "/api/auth/register",
            json={"email": "second@example.com", "password": "supersecret1"},
        )
        assert second.status_code == 429
        assert int(second.headers["Retry-After"]) > 0
