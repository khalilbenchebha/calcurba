"""Shared SQLite connection helper.

WAL keeps readers from blocking the single writer, and ``busy_timeout`` gives
the API a chance to retry briefly instead of failing under concurrent writes
(e.g. a backup running while a scenario is saved).
"""

from __future__ import annotations

import sqlite3
from pathlib import Path


def connect(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA synchronous=NORMAL")
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA busy_timeout=10000")
    return connection
