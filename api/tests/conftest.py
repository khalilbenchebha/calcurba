"""Test isolation: prevent local .env DATABASE_URL from hitting real Postgres."""

import pytest


@pytest.fixture(autouse=True)
def _isolate_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    # Prevent local .env from pointing tests at a real Postgres database.
    monkeypatch.setenv("DATABASE_URL", "")
