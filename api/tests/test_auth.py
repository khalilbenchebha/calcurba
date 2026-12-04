"""Tests for authentication, password hashing and session tokens."""

from __future__ import annotations

from pathlib import Path

from api.auth import AuthStore, hash_password, verify_password


def test_password_hash_round_trip() -> None:
    stored = hash_password("supersecret1")
    assert stored != "supersecret1"
    assert verify_password("supersecret1", stored)
    assert not verify_password("wrongpassword", stored)
    assert not verify_password("", stored)


def test_auth_store_creates_user_and_token(tmp_path: Path) -> None:
    store = AuthStore(tmp_path / "auth.sqlite3")
    user = store.create_user("alice@example.com", "supersecret1", plan="free")
    assert user.email == "alice@example.com"
    assert user.plan == "free"

    assert store.get_user_by_email("alice@example.com") is not None
    assert store.get_user_by_email("bob@example.com") is None

    token = "tok-abc-123"
    store.create_token(user.id, token)
    assert store.get_user_by_token(token) is not None
    assert store.get_user_by_token("tok-abc-456") is None
    store.delete_token(token)
    assert store.get_user_by_token(token) is None
