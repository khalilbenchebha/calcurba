"""SQLite persistence for anonymous workspaces and shared scenarios."""

from __future__ import annotations

import json
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from api.sqlite_utils import connect, is_postgres

_UNSET = object()

SCHEMA = """
CREATE TABLE IF NOT EXISTS scenarios (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    inputs_json TEXT NOT NULL,
    result_json TEXT NOT NULL,
    commentary_json TEXT,
    share_token TEXT UNIQUE,
    location_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scenarios_workspace
    ON scenarios (workspace_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_scenarios_share
    ON scenarios (share_token);
"""


def _utcnow() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


@dataclass(frozen=True)
class ScenarioRecord:
    id: str
    workspace_id: str
    name: str
    description: str
    inputs: dict[str, Any]
    result: dict[str, Any]
    commentary: dict[str, Any] | None
    share_token: str | None
    location: dict[str, Any] | None
    created_at: str
    updated_at: str


class ScenarioStore:
    def __init__(self, database: str | Path) -> None:
        self.database = database
        if not (isinstance(database, str) and is_postgres(database)):
            Path(database).parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.executescript(SCHEMA)
            try:
                connection.execute("SAVEPOINT add_location")
                connection.execute("ALTER TABLE scenarios ADD COLUMN location_json TEXT")
                connection.execute("RELEASE SAVEPOINT add_location")
            except Exception:
                connection.execute("ROLLBACK TO SAVEPOINT add_location")
                connection.execute("RELEASE SAVEPOINT add_location")

    def _connect(self) -> Any:
        return connect(self.database)

    @staticmethod
    def _row_to_record(row: Any) -> ScenarioRecord:
        return ScenarioRecord(
            id=row["id"],
            workspace_id=row["workspace_id"],
            name=row["name"],
            description=row["description"],
            inputs=json.loads(row["inputs_json"]),
            result=json.loads(row["result_json"]),
            commentary=(
                json.loads(row["commentary_json"])
                if row["commentary_json"]
                else None
            ),
            share_token=row["share_token"],
            location=json.loads(row["location_json"]) if row["location_json"] else None,
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    def create(
        self,
        workspace_id: str,
        name: str,
        description: str,
        inputs: dict[str, Any],
        result: dict[str, Any],
        location: dict[str, Any] | None = None,
    ) -> ScenarioRecord:
        scenario_id = uuid.uuid4().hex
        now = _utcnow()
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO scenarios (
                    id, workspace_id, name, description, inputs_json,
                    result_json, commentary_json, share_token, location_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
                """,
                (
                    scenario_id,
                    workspace_id,
                    name,
                    description,
                    json.dumps(inputs, ensure_ascii=False),
                    json.dumps(result, ensure_ascii=False),
                    json.dumps(location, ensure_ascii=False) if location is not None else None,
                    now,
                    now,
                ),
            )
        record = self.get(workspace_id, scenario_id)
        if record is None:  # pragma: no cover - defensive
            raise RuntimeError("scenario disappeared after insert")
        return record

    def list(self, workspace_id: str) -> list[ScenarioRecord]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM scenarios
                WHERE workspace_id = ?
                ORDER BY updated_at DESC, created_at DESC
                """,
                (workspace_id,),
            ).fetchall()
        return [self._row_to_record(row) for row in rows]

    def get(self, workspace_id: str, scenario_id: str) -> ScenarioRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM scenarios WHERE id = ? AND workspace_id = ?",
                (scenario_id, workspace_id),
            ).fetchone()
        return self._row_to_record(row) if row else None

    def get_by_share_token(self, token: str) -> ScenarioRecord | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM scenarios WHERE share_token = ?", (token,)
            ).fetchone()
        return self._row_to_record(row) if row else None

    def update(
        self,
        workspace_id: str,
        scenario_id: str,
        *,
        name: str | None = None,
        description: str | None = None,
        inputs: dict[str, Any] | None = None,
        result: dict[str, Any] | None = None,
        commentary: dict[str, Any] | None = None,
        location: Any = _UNSET,
    ) -> ScenarioRecord | None:
        current = self.get(workspace_id, scenario_id)
        if current is None:
            return None

        fields: list[str] = ["updated_at = ?"]
        values: list[Any] = [_utcnow()]
        if name is not None:
            fields.append("name = ?")
            values.append(name)
        if description is not None:
            fields.append("description = ?")
            values.append(description)
        if inputs is not None:
            fields.append("inputs_json = ?")
            values.append(json.dumps(inputs, ensure_ascii=False))
        if result is not None:
            fields.append("result_json = ?")
            values.append(json.dumps(result, ensure_ascii=False))
        if commentary is not None:
            fields.append("commentary_json = ?")
            values.append(json.dumps(commentary, ensure_ascii=False))
        if location is not _UNSET:
            fields.append("location_json = ?")
            values.append(json.dumps(location, ensure_ascii=False) if location is not None else None)

        values.extend([scenario_id, workspace_id])
        with self._connect() as connection:
            connection.execute(
                f"UPDATE scenarios SET {', '.join(fields)} WHERE id = ? AND workspace_id = ?",
                values,
            )
        return self.get(workspace_id, scenario_id)

    def delete(self, workspace_id: str, scenario_id: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM scenarios WHERE id = ? AND workspace_id = ?",
                (scenario_id, workspace_id),
            )
        return cursor.rowcount > 0

    def duplicate(self, workspace_id: str, scenario_id: str) -> ScenarioRecord | None:
        current = self.get(workspace_id, scenario_id)
        if current is None:
            return None
        return self.create(
            workspace_id,
            f"{current.name} (copie)",
            current.description,
            current.inputs,
            current.result,
            current.location,
        )

    def ensure_share_token(self, workspace_id: str, scenario_id: str) -> str | None:
        current = self.get(workspace_id, scenario_id)
        if current is None:
            return None
        if current.share_token:
            return current.share_token
        token = secrets.token_urlsafe(18)
        with self._connect() as connection:
            connection.execute(
                "UPDATE scenarios SET share_token = ?, updated_at = ? "
                "WHERE id = ? AND workspace_id = ?",
                (token, _utcnow(), scenario_id, workspace_id),
            )
        return token

    def revoke_share(self, workspace_id: str, scenario_id: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "UPDATE scenarios SET share_token = NULL, updated_at = ? "
                "WHERE id = ? AND workspace_id = ?",
                (_utcnow(), scenario_id, workspace_id),
            )
        return cursor.rowcount > 0
