"""Shared fixtures for AI tests."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

import pytest

from engine.calculator import calculate
from engine.models import CalculationResult, Inputs
from engine.rules_loader import LoadedRules, load_rules

ROOT = Path(__file__).resolve().parents[2]
RULES_PATH = ROOT / "rules" / "zucchelli-1983.yaml"


@pytest.fixture(scope="session")
def rules() -> LoadedRules:
    return load_rules(RULES_PATH)


@pytest.fixture
def run_calc(rules: LoadedRules) -> Callable[..., CalculationResult]:
    def _run(**overrides: object) -> CalculationResult:
        payload: dict[str, object] = {
            "population": 1000,
            "tol": 2.5,
            "site_area_m2": 100_000,
            "cos": 1.0,
            "ces": 0.35,
            "allocations": {"roads": {"mode": "manual", "manual_m2": 15_000}},
        }
        payload.update(overrides)
        return calculate(Inputs.model_validate(payload), rules)

    return _run
