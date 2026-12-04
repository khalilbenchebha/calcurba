"""Land-balance and allocation-resolution tests."""

from __future__ import annotations

import pytest

from engine.balance import compute_balance, resolve_allocations
from engine.models import Inputs, MetricValue
from engine.rules_loader import LoadedRules


def metric(key: str, value: float) -> MetricValue:
    return MetricValue(value=value, unit="m2", formula_id=key)


def test_balance_includes_only_ground_allocations() -> None:
    results = {
        "built_footprint_m2": metric("built_footprint", 35_000),
        "green_allocated_m2": metric("green_allocated", 10_000),
        "facilities_allocated_m2": metric("facilities_allocated", 15_000),
        "roads_m2": metric("roads", 15_000),
        "other_allocated_m2": metric("other_allocated", 0),
    }
    balance = compute_balance(100_000, results, other_enabled=False)

    assert balance.allocated_total_m2 == 75_000
    assert balance.remainder_m2 == 25_000
    assert balance.remainder_pct == 25
    assert balance.over_m2 == 0
    assert [category.id for category in balance.categories] == [
        "built_footprint",
        "green_space",
        "facilities",
        "roads",
    ]
    assert sum(category.share_pct for category in balance.categories) == pytest.approx(75)


def test_other_category_is_added_when_enabled() -> None:
    results = {
        "built_footprint_m2": metric("built_footprint", 35_000),
        "green_allocated_m2": metric("green_allocated", 10_000),
        "facilities_allocated_m2": metric("facilities_allocated", 15_000),
        "roads_m2": metric("roads", 15_000),
        "other_allocated_m2": metric("other_allocated", 5_000),
    }
    balance = compute_balance(100_000, results, other_enabled=True)

    assert balance.allocated_total_m2 == 80_000
    assert balance.remainder_m2 == 20_000
    assert balance.categories[-1].id == "other"
    assert balance.categories[-1].area_m2 == 5_000


def test_profile_defaults_mark_roads_as_missing(rules: LoadedRules) -> None:
    inputs = Inputs(
        population=1_000,
        tol=2.5,
        site_area_m2=100_000,
        cos=1.0,
        ces=0.35,
    )
    resolved = resolve_allocations(inputs, rules.profile)

    assert resolved.roads_missing is True
    assert resolved.input.green_space.mode == "norm"
    assert resolved.input.facilities.mode == "norm"
    assert resolved.input.roads.mode == "manual"
    assert resolved.ventilation_enabled is False


def test_manual_allocations_are_copied(rules: LoadedRules) -> None:
    inputs = Inputs.model_validate(
        {
            "population": 1_000,
            "tol": 2.5,
            "site_area_m2": 100_000,
            "cos": 1.0,
            "ces": 0.35,
            "allocations": {
                "green_space": {"mode": "manual", "manual_m2": 12_000},
                "facilities": {
                    "mode": "manual",
                    "manual_m2": 16_000,
                    "ventilation": [
                        {"id": "school", "label": "École", "share_pct": 100}
                    ],
                },
                "roads": {"mode": "ratio_of_site", "ratio_of_site": 0.2},
            },
        }
    )
    resolved = resolve_allocations(inputs, rules.profile)

    assert resolved.roads_missing is False
    assert resolved.input.green_space.manual_m2 == 12_000
    assert resolved.input.facilities.manual_m2 == 16_000
    assert resolved.ventilation_enabled is True
    assert resolved.ventilation_total_pct == 100
