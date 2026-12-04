"""Minimal .env loader for local runtime configuration.

The project intentionally avoids a python-dotenv dependency. Real environment
variables always win over values read from the file, so CI and production
secrets are never overridden by a local .env file.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ENV_PATH = ROOT / ".env"
KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def load_env_file(path: Path | None = None) -> None:
    """Load KEY=VALUE pairs from a .env file into os.environ.

    Supported syntax: blank lines, ``#`` comments, optional ``export`` prefix,
    single or double quoted values. Missing files are ignored.
    """
    env_path = path or DEFAULT_ENV_PATH
    try:
        content = env_path.read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return
    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if not KEY_RE.match(key):
            continue
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        os.environ.setdefault(key, value)
