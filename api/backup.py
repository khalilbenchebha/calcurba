"""Online SQLite backups for the self-hosted deployment.

``Connection.backup`` copies a consistent snapshot even while the API keeps
writing, so the production instance does not need to be stopped for a backup.
"""

from __future__ import annotations

import argparse
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from ai.env import load_env_file

DEFAULT_DB = Path("storage/calculatrice.sqlite3")


def timestamp() -> str:
    return datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")


def default_backup_path(source: Path, backup_dir: Path | None = None) -> Path:
    directory = backup_dir if backup_dir is not None else source.parent / "backups"
    return directory / f"{source.stem}-{timestamp()}.sqlite3"


def backup_database(source: Path, destination: Path) -> Path:
    """Copy ``source`` into ``destination`` using the SQLite backup API."""
    if not source.is_file():
        raise FileNotFoundError(f"Base introuvable : {source}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        destination.unlink()
    with sqlite3.connect(source) as src, sqlite3.connect(destination) as dst:
        src.backup(dst)
    return destination


def main(argv: list[str] | None = None) -> int:
    load_env_file()
    parser = argparse.ArgumentParser(description="Sauvegarde en ligne de la base SQLite.")
    parser.add_argument(
        "--db",
        default=os.getenv("CALC_DB_PATH", str(DEFAULT_DB)),
        help="Chemin de la base source (défaut : CALC_DB_PATH).",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Fichier de sortie (défaut : <db>/../backups/<nom>-<horodatage>.sqlite3).",
    )
    args = parser.parse_args(argv)

    source = Path(args.db)
    destination = (
        Path(args.out) if args.out else default_backup_path(source)
    )
    path = backup_database(source, destination)
    print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
