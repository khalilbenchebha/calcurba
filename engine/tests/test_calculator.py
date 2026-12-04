"""Calculator integration tests, including the reference case."""

from __future__ import annotations

from collections.abc import Callable

import pytest
from pydantic import ValidationError

from engine.calculator import calculate
from engine.errors import InputValidationError
from engine.models import (
    CalculationResult,
    FacilitiesAllocationInput,
    Inputs,
    RoadsInput,
)
from engine.rules_loader import LoadedRules
from engine.units import NARROW_NO_BREAK_SPACE

RunCalc = Callable[..., CalculationResult]


def plain(text: str) -> str:
    return text.replace(NARROW_NO_BREAK_SPACE, " ")


def finding_codes(result: CalculationResult) -> list[str]:
    return [finding.code for finding in result.findings]


def test_reference_case(run_calc: RunCalc) -> None:
    result = run_calc()

    assert result.results["dwellings_exact"].value == 400
    assert result.results["dwellings_planned"].value == 400
    assert result.results["built_footprint_m2"].value == 35_000
    assert result.results["floor_area_m2"].value == 100_000
    assert result.results["avg_levels"].value == pytest.approx(2.857142857)
    assert result.results["avg_dwelling_area_m2"].value == 250
    assert result.results["green_required_m2"].value == 10_000
    assert result.results["green_allocated_m2"].value == 10_000
    assert result.results["facilities_required_m2"].value == 15_000
    assert result.results["facilities_allocated_m2"].value == 15_000
    assert result.results["roads_m2"].value == 15_000
    assert result.results["allocated_total_m2"].value == 75_000
    assert result.results["balance_remainder_m2"].value == 25_000
    assert result.results["balance_over_m2"].value == 0
    assert result.results["balance_remainder_pct"].value == 25
    assert result.results["density_hab_per_ha"].value == 100
    assert result.results["dwellings_per_ha"].value == 40
    assert result.results["floor_area_per_inhabitant_m2"].value == 100

    assert result.balance.allocated_total_m2 == 75_000
    assert result.balance.remainder_m2 == 25_000
    assert result.balance.over_m2 == 0
    assert [category.id for category in result.balance.categories] == [
        "built_footprint",
        "green_space",
        "facilities",
        "roads",
    ]
    assert [category.share_pct for category in result.balance.categories] == [
        35,
        10,
        15,
        15,
    ]

    assert finding_codes(result) == ["surface_remainder"]
    remainder = result.findings[0]
    assert remainder.severity == "info"
    assert "25 000 m²" in plain(remainder.message)
    assert "25,0 %" in plain(remainder.message)

    assert result.rules.profile_id == "zucchelli-1983"
    assert result.rules.version == "1.0.0"
    assert len(result.rules.sha256) == 64
    assert result.inputs.allocations is not None
    assert result.inputs.allocations.roads.manual_m2 == 15_000


def test_every_result_has_a_formula(run_calc: RunCalc) -> None:
    result = run_calc()
    formula_ids = {trace.formula_id for trace in result.formula_traces}
    for key, metric in result.results.items():
        assert metric.formula_id in formula_ids, key
        assert metric.unit


def test_floor_area_never_enters_the_land_balance(run_calc: RunCalc) -> None:
    result = run_calc()
    category_areas = {category.id: category.area_m2 for category in result.balance.categories}
    assert category_areas["built_footprint"] == 35_000
    assert result.results["floor_area_m2"].value == 100_000
    assert sum(category_areas.values()) == 75_000
    assert 100_000 not in category_areas.values()


def test_manual_allocation_below_norm_warns(run_calc: RunCalc) -> None:
    result = run_calc(
        allocations={
            "green_space": {"mode": "manual", "manual_m2": 5_000},
            "facilities": {"mode": "manual", "manual_m2": 10_000},
            "roads": {"mode": "manual", "manual_m2": 15_000},
        }
    )
    assert finding_codes(result) == [
        "surface_remainder",
        "green_shortfall",
        "facilities_shortfall",
    ]
    assert result.results["green_actual_m2_per_inhabitant"].value == 5
    assert result.results["facilities_actual_m2_per_inhabitant"].value == 10
    assert result.balance.allocated_total_m2 == 65_000


def test_missing_roads_is_an_error_and_uses_zero(run_calc: RunCalc) -> None:
    result = run_calc(allocations={"roads": {"mode": "manual"}})
    assert result.results["roads_m2"].value == 0
    assert result.balance.allocated_total_m2 == 60_000
    assert "roads_missing" in finding_codes(result)
    roads_finding = next(f for f in result.findings if f.code == "roads_missing")
    assert roads_finding.severity == "error"


def test_frame_grid_roads(run_calc: RunCalc) -> None:
    result = run_calc(
        allocations={
            "roads": {
                "mode": "frame_grid",
                "frame_grid": {
                    "block_width_m": 100,
                    "block_depth_m": 60,
                    "road_width_m": 10,
                    "orientation_deg": 45,
                },
            }
        }
    )
    expected = 100_000 * (1 - 6_000 / 7_700)
    assert result.results["roads_m2"].value == pytest.approx(expected)
    assert result.results["roads_grid_m2"].value == pytest.approx(expected)
    assert any(trace.formula_id == "roads_grid" for trace in result.formula_traces)
    assert "roads_missing" not in finding_codes(result)


def test_ratio_roads(run_calc: RunCalc) -> None:
    result = run_calc(
        allocations={"roads": {"mode": "ratio_of_site", "ratio_of_site": 0.15}}
    )
    assert result.results["roads_m2"].value == 15_000


def test_non_integer_dwellings_are_flagged_but_average_uses_exact(run_calc: RunCalc) -> None:
    result = run_calc(population=1_001)
    assert result.results["dwellings_exact"].value == pytest.approx(400.4)
    assert result.results["dwellings_planned"].value == 401
    assert result.results["avg_dwelling_area_m2"].value == pytest.approx(100_000 / 400.4)
    assert "non_integer_dwellings" in finding_codes(result)


def test_cos_below_ces_is_an_error(run_calc: RunCalc) -> None:
    result = run_calc(cos=0.2, ces=0.35)
    assert "cos_lt_ces" in finding_codes(result)
    assert next(f for f in result.findings if f.code == "cos_lt_ces").severity == "error"


def test_over_allocation_is_an_error(run_calc: RunCalc) -> None:
    result = run_calc(
        allocations={"roads": {"mode": "manual", "manual_m2": 50_000}}
    )
    assert result.balance.over_m2 == 10_000
    assert finding_codes(result) == ["surface_over_allocation"]
    assert "10 000 m²" in plain(result.findings[0].message)


def test_small_average_dwelling_is_a_warning(run_calc: RunCalc) -> None:
    result = run_calc(
        site_area_m2=10_000,
        cos=0.1,
        ces=0.05,
        green_m2_per_inhabitant=0,
        facilities_m2_per_inhabitant=0,
        allocations={"roads": {"mode": "manual", "manual_m2": 0}},
    )
    assert result.results["avg_dwelling_area_m2"].value == 2.5
    assert "avg_dwelling_area_min" in finding_codes(result)


def test_other_allocations_are_optional(run_calc: RunCalc) -> None:
    result = run_calc(
        allocations={
            "roads": {"mode": "manual", "manual_m2": 15_000},
            "other": {
                "enabled": True,
                "items": [{"id": "parking", "label": "Parking", "area_m2": 5_000}],
            },
        }
    )
    assert result.results["other_allocated_m2"].value == 5_000
    assert result.balance.allocated_total_m2 == 80_000
    assert result.balance.remainder_m2 == 20_000
    assert [category.id for category in result.balance.categories][-1] == "other"


def test_ventilation_must_total_one_hundred(run_calc: RunCalc) -> None:
    result = run_calc(
        allocations={
            "roads": {"mode": "manual", "manual_m2": 15_000},
            "facilities": {
                "mode": "norm",
                "ventilation": [
                    {"id": "school", "label": "École", "share_pct": 60},
                    {"id": "health", "label": "Santé", "share_pct": 33},
                ],
            },
        }
    )
    assert "facility_ventilation_total" in finding_codes(result)
    finding = next(f for f in result.findings if f.code == "facility_ventilation_total")
    assert finding.values["total_pct"] == 93


def test_default_allocation_requires_roads(run_calc: RunCalc) -> None:
    result = run_calc(allocations=None)
    assert result.results["green_allocated_m2"].value == 10_000
    assert result.results["facilities_allocated_m2"].value == 15_000
    assert result.results["roads_m2"].value == 0
    assert "roads_missing" in finding_codes(result)


@pytest.mark.parametrize(
    "allocations",
    [
        {"green_space": {"mode": "manual"}},
        {"facilities": {"mode": "manual"}},
    ],
)
def test_manual_mode_requires_an_area(run_calc: RunCalc, allocations: dict[str, object]) -> None:
    with pytest.raises(InputValidationError):
        run_calc(allocations=allocations)


def test_profile_bounds_are_checked_by_the_engine(rules: LoadedRules) -> None:
    inputs = Inputs.model_construct(
        population=-1,
        tol=2.5,
        site_area_m2=100_000,
        cos=1.0,
        ces=0.35,
        green_m2_per_inhabitant=None,
        facilities_m2_per_inhabitant=None,
        allocations=None,
    )
    with pytest.raises(InputValidationError, match="population"):
        calculate(inputs, rules)


def test_invalid_input_shape_is_rejected_by_pydantic() -> None:
    with pytest.raises(ValidationError):
        Inputs(population=1_000, tol=2.5, site_area_m2=100_000, cos=1.0, ces=0)


def test_worker_helpers_are_reusable() -> None:
    roads = RoadsInput(mode="manual", manual_m2=15_000)
    facilities = FacilitiesAllocationInput(mode="norm")
    assert roads.manual_m2 == 15_000
    assert facilities.ventilation == []
