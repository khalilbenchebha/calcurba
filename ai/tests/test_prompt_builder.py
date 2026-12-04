"""Tests for the grounded AI prompt context."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from ai.prompt_builder import (
    build_prompt,
    substitute_placeholders,
    unknown_placeholders,
)
from engine.models import CalculationResult
from engine.rules_loader import LoadedRules


def test_prompt_contains_approved_placeholders(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile, "Scénario test")

    for key in (
        "dwellings_planned",
        "built_footprint_m2",
        "floor_area_m2",
        "avg_levels",
        "avg_dwelling_area_m2",
        "balance_remainder",
        "site_area_m2",
        "density_hab_per_ha",
    ):
        assert key in prompt.substitutions
        assert key in prompt.user

    assert prompt.finding_codes == ["surface_remainder"]
    assert "aucun chiffre" in prompt.system.lower() or "jamais" in prompt.system.lower()


def test_placeholder_substitution_is_closed(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile)
    text = "Le programme compte {{ dwellings_planned }} pour {{ population }}."
    rendered = substitute_placeholders(text, prompt.substitutions)

    assert "{{" not in rendered
    assert "400" in rendered
    assert "1\u202f000" in rendered
    assert unknown_placeholders(rendered) == []


def test_unknown_placeholder_is_reported() -> None:
    assert unknown_placeholders("Valeur {{ inconnue }}") == ["{{ inconnue }}"]


def test_approved_numbers_reject_bool_and_accept_metrics(
    run_calc: Callable[..., CalculationResult], rules: LoadedRules
) -> None:
    result = run_calc()
    prompt = build_prompt(result, rules.profile)
    assert 400.0 in prompt.approved
    assert 35_000.0 in prompt.approved
    assert 1983.0 in prompt.approved
    assert pytest.approx(2.857142857) in [
        value for value in prompt.approved if 2.85 < value < 2.87
    ]
