"""Rules profile loading and validation tests."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from engine.errors import RulesProfileError
from engine.rules_loader import LoadedRules, load_rules


def test_reference_profile_loads(rules: LoadedRules) -> None:
    loaded = rules
    profile = loaded.profile
    assert profile.profile.id == "zucchelli-1983"
    assert profile.profile.version == "1.0.0"
    assert profile.norms.green_space.value == 10
    assert profile.norms.facilities.value == 15
    assert profile.rounding.dwellings.program_count == "ceil"
    assert profile.rounding.dwellings.use_for_average_dwelling_area == "exact"
    assert len(profile.coherence.rules) == 10
    assert profile.formula_map["floor_area"].expression == "S × COS"


def test_profile_hash_is_semantic_and_stable(rules: LoadedRules) -> None:
    loaded = rules
    assert re.fullmatch(r"[0-9a-f]{64}", loaded.sha256)
    assert loaded.ref.sha256 == loaded.sha256
    reloaded = load_rules(loaded.path)
    assert reloaded.sha256 == loaded.sha256


def test_missing_profile_is_reported(tmp_path: Path) -> None:
    with pytest.raises(RulesProfileError, match="not found"):
        load_rules(tmp_path / "missing.yaml")


def test_unknown_key_is_rejected(tmp_path: Path) -> None:
    raw = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "rules" / "zucchelli-1983.yaml").read_text(
            encoding="utf-8"
        )
    )
    raw["unexpected"] = True
    path = tmp_path / "bad.yaml"
    path.write_text(yaml.safe_dump(raw, allow_unicode=True), encoding="utf-8")
    with pytest.raises(RulesProfileError, match="invalid rules profile"):
        load_rules(path)


def test_duplicate_formula_id_is_rejected(tmp_path: Path) -> None:
    raw = yaml.safe_load(
        (Path(__file__).resolve().parents[2] / "rules" / "zucchelli-1983.yaml").read_text(
            encoding="utf-8"
        )
    )
    raw["formulas"].append(raw["formulas"][0])
    path = tmp_path / "duplicate.yaml"
    path.write_text(yaml.safe_dump(raw, allow_unicode=True), encoding="utf-8")
    with pytest.raises(RulesProfileError, match="formula ids must be unique"):
        load_rules(path)
