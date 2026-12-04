"""Focused coherence-rule tests for cases not covered by the integrator."""

from __future__ import annotations

from engine import coherence
from engine.calculator import calculate
from engine.models import Inputs
from engine.rules_loader import LoadedRules


def test_registry_covers_every_profile_rule(rules: LoadedRules) -> None:
    declared = {rule.engine_key for rule in rules.profile.coherence.rules}
    assert declared == set(coherence.CHECK_REGISTRY)


def test_rule_ids_match_expected_contract(rules: LoadedRules) -> None:
    assert [rule.id for rule in rules.profile.coherence.rules] == [
        "cos_lt_ces",
        "surface_over_allocation",
        "surface_remainder",
        "avg_dwelling_area_min",
        "green_shortfall",
        "facilities_shortfall",
        "non_integer_dwellings",
        "roads_missing",
        "ces_non_positive",
        "facility_ventilation_total",
    ]


def test_disabled_rules_are_skipped(rules: LoadedRules) -> None:
    # The profile is the single source of truth: disabling a rule must remove
    # its finding without touching the engine code.
    profile = rules.profile.model_copy(deep=True)
    for rule in profile.coherence.rules:
        if rule.id == "surface_remainder":
            rule.enabled = False
    loaded = LoadedRules(profile=profile, sha256=rules.sha256, path=rules.path)
    inputs = Inputs.model_validate(
        {
            "population": 1_000,
            "tol": 2.5,
            "site_area_m2": 100_000,
            "cos": 1.0,
            "ces": 0.35,
            "allocations": {"roads": {"mode": "manual", "manual_m2": 15_000}},
        }
    )

    result = calculate(inputs, loaded)

    assert result.findings == []
