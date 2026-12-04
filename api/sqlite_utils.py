"""Database connection helper supporting SQLite and PostgreSQL.

SQLite is the default (local file). Set DATABASE_URL to a postgres:// URL for
managed hosting. A thin wrapper normalizes `?` placeholders to `%s` for Postgres.
"""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path
from typing import Any


def is_postgres(database_url: str) -> bool:
    return database_url.startswith(("postgres://", "postgresql://"))


class _PgCursorWrapper:
    def __init__(self, cursor: Any) -> None:
        self._cursor = cursor

    def fetchone(self) -> Any:
        return self._cursor.fetchone()

    def fetchall(self) -> Any:
        return self._cursor.fetchall()

    @property
    def rowcount(self) -> int:
        return int(self._cursor.rowcount)

    @property
    def description(self) -> Any:
        return self._cursor.description


class _PgConnWrapper:
    def __init__(self, conn: Any) -> None:
        self._conn = conn

    @staticmethod
    def _convert(sql: str) -> str:
        # Convert sqlite-style ? placeholders to psycopg %s.
        return re.sub(r"\?", "%s", sql)

    def execute(self, sql: str, params: Any = ()) -> _PgCursorWrapper:
        return _PgCursorWrapper(self._conn.execute(self._convert(sql), params))

    def executescript(self, sql: str) -> None:
        # psycopg3 does not support multi-statement execute; split simply.
        for statement in sql.split(";"):
            stmt = statement.strip()
            if stmt:
                self._conn.execute(stmt)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()

    def __enter__(self) -> "_PgConnWrapper":
        self._conn.__enter__()
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> Any:
        return self._conn.__exit__(exc_type, exc, tb)


def connect(database: str | Path) -> Any:
    """Connect to SQLite path or Postgres URL."""
    if isinstance(database, str) and is_postgres(database):
        import psycopg
        from psycopg.rows import dict_row

        conn = psycopg.connect(database, row_factory=dict_row, autocommit=False)
        return _PgConnWrapper(conn)

    path = Path(database)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA synchronous=NORMAL")
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA busy_timeout=10000")
    return connection
