"""Pure formula tests."""

from __future__ import annotations

from collections.abc import Callable

import pytest

from engine import formulas


def test_reference_programme_values() -> None:
    assert formulas.dwellings_exact(1_000, 2.5) == 400
    assert formulas.dwellings_planned(1_000, 2.5) == 400
    assert formulas.built_footprint(100_000, 0.35) == 35_000
    assert formulas.floor_area(100_000, 1.0) == 100_000
    assert formulas.avg_levels(1.0, 0.35) == pytest.approx(2.857142857)
    assert formulas.avg_dwelling_area(100_000, 400) == 250
    assert formulas.required_area(1_000, 10) == 10_000
    assert formulas.required_area(1_000, 15) == 15_000


def test_dwelling_rounding_modes() -> None:
    assert formulas.dwellings_exact(1_001, 2.5) == pytest.approx(400.4)
    assert formulas.dwellings_planned(1_001, 2.5, "ceil") == 401
    assert formulas.dwellings_planned(1_001, 2.5, "floor") == 400
    assert formulas.dwellings_planned(1_001, 2.5, "round") == 400
    # Repeating decimals must not be pushed to the next integer by float noise.
    assert formulas.dwellings_planned(3, 3) == 1
    assert formulas.dwellings_planned(10, 3) == 4


def test_surface_balance() -> None:
    allocated = formulas.allocated_total(35_000, 10_000, 15_000, 15_000)
    assert allocated == 75_000
    assert formulas.balance_remainder(100_000, allocated) == 25_000
    assert formulas.balance_over(100_000, allocated) == 0
    assert formulas.balance_remainder_pct(100_000, 25_000) == 25
    assert formulas.allocation_share(35_000, 100_000) == 35


def test_over_allocation() -> None:
    assert formulas.balance_remainder(100_000, 110_000) == -10_000
    assert formulas.balance_over(100_000, 110_000) == 10_000
    assert formulas.balance_remainder_pct(100_000, -10_000) == -10


def test_density_ratios() -> None:
    assert formulas.density_hab_per_ha(1_000, 100_000) == 100
    assert formulas.dwellings_per_ha(400, 100_000) == 40
    assert formulas.floor_area_per_inhabitant(100_000, 1_000) == 100
    assert formulas.actual_ratio(10_000, 1_000) == 10


def test_roads_estimators() -> None:
    assert formulas.roads_ratio(100_000, 0.15) == 15_000
    grid = formulas.roads_grid(100_000, 100, 60, 10)
    assert grid == pytest.approx(100_000 * (1 - 6_000 / 7_700))
    # A wider road produces more road area.
    assert formulas.roads_grid(100_000, 100, 60, 20) > grid


@pytest.mark.parametrize(
    ("call", "message"),
    [
        (lambda: formulas.dwellings_exact(0, 2.5), "population"),
        (lambda: formulas.dwellings_exact(1_000, 0), "tol"),
        (lambda: formulas.avg_levels(1.0, 0), "ces"),
        (lambda: formulas.required_area(1_000, -1), "norm_m2_per_inhabitant"),
        (lambda: formulas.roads_ratio(100_000, 1.2), "ratio_of_site"),
        (lambda: formulas.allocation_share(-1, 100_000), "category_area_m2"),
        (lambda: formulas.dwellings_planned(1_000, 2.5, "nearest"), "rounding mode"),  # type: ignore[arg-type]
    ],
)
def test_invalid_arguments(call: Callable[[], object], message: str) -> None:
    with pytest.raises(ValueError, match=message):
        call()
