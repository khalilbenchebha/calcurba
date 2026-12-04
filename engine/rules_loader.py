"""Load, validate and hash versioned rules profiles."""

from __future__ import annotations

import hashlib
import json
import sys
from dataclasses import dataclass
from pathlib import Path

import yaml
from pydantic import ValidationError

from engine.errors import RulesProfileError
from engine.models import RulesProfile, RulesRef


@dataclass(frozen=True)
class LoadedRules:
    profile: RulesProfile
    sha256: str
    path: Path

    @property
    def ref(self) -> RulesRef:
        return RulesRef(
            profile_id=self.profile.profile.id,
            version=self.profile.profile.version,
            sha256=self.sha256,
        )


def _profile_digest(profile: RulesProfile) -> str:
    canonical = json.dumps(
        profile.model_dump(mode="json"),
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def load_rules(path: str | Path) -> LoadedRules:
    """Load a YAML profile, validate it and return it with a semantic hash."""
    rules_path = Path(path)
    if not rules_path.is_file():
        raise RulesProfileError(f"rules profile not found: {rules_path}")

    raw = yaml.safe_load(rules_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise RulesProfileError(f"rules profile must be a YAML mapping: {rules_path}")

    try:
        profile = RulesProfile.model_validate(raw)
    except ValidationError as exc:
        raise RulesProfileError(f"invalid rules profile {rules_path}: {exc}") from exc

    return LoadedRules(profile=profile, sha256=_profile_digest(profile), path=rules_path)


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        print("usage: python -m engine.rules_loader <profile.yaml>", file=sys.stderr)
        return 2

    loaded = load_rules(args[0])
    print(
        json.dumps(
            {
                "profile_id": loaded.profile.profile.id,
                "version": loaded.profile.profile.version,
                "sha256": loaded.sha256,
                "formulas": len(loaded.profile.formulas),
                "coherence_rules": len(loaded.profile.coherence.rules),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
