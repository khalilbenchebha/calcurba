"""Tests for the online SQLite backup helper."""

from __future__ import annotations

from pathlib import Path

import pytest

from api.auth import AuthStore
from api.backup import backup_database, default_backup_path
from api.db import ScenarioStore


def test_backup_copies_users_and_scenarios(tmp_path: Path) -> None:
    database = tmp_path / "app.sqlite3"
    auth = AuthStore(database)
    user = auth.create_user("backup@example.com", "supersecret1")
    Scenarios = ScenarioStore(database)
    record = Scenarios.create(
        f"user:{user.id}",
        "Scénario sauvegardé",
        "",
        {"population": 1000},
        {"results": {}},
    )

    destination = tmp_path / "backups" / "snapshot.sqlite3"
    path = backup_database(database, destination)

    assert path == destination
    assert destination.is_file()

    restored = AuthStore(destination)
    restored_user = restored.get_user_by_email("backup@example.com")
    assert restored_user is not None
    assert restored_user.id == user.id

    restored_scenarios = ScenarioStore(destination).list(f"user:{user.id}")
    assert [item.id for item in restored_scenarios] == [record.id]


def test_backup_missing_source_raises(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        backup_database(tmp_path / "missing.sqlite3", tmp_path / "out.sqlite3")


def test_default_backup_path_uses_timestamp(tmp_path: Path) -> None:
    source = tmp_path / "calculatrice.sqlite3"
    path = default_backup_path(source)
    assert path.parent == tmp_path / "backups"
    assert path.name.startswith("calculatrice-")
    assert path.suffix == ".sqlite3"
