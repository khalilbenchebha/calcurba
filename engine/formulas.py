"""Pure deterministic calculation functions.

These functions contain no I/O and no hidden state. Each one maps to a formula
declared in the versioned rules profile.
"""

from __future__ import annotations

import math
from typing import Literal

HA_TO_M2 = 10_000.0


def _require_positive(name: str, value: float) -> float:
    value = float(value)
    if value <= 0:
        raise ValueError(f"{name} must be > 0 (received {value})")
    return value


def _require_non_negative(name: str, value: float) -> float:
    value = float(value)
    if value < 0:
        raise ValueError(f"{name} must be >= 0 (received {value})")
    return value


def dwellings_exact(population: float, tol: float) -> float:
    """P / TOL: exact number of dwellings before programming rounding."""
    return _require_positive("population", population) / _require_positive("tol", tol)


def dwellings_planned(
    population: float,
    tol: float,
    mode: Literal["ceil", "round", "floor"] = "ceil",
) -> int:
    """Whole-dwelling programme count derived from the exact value."""
    exact = dwellings_exact(population, tol)
    if mode == "ceil":
        return math.ceil(round(exact, 9))
    if mode == "floor":
        return math.floor(round(exact, 9))
    if mode == "round":
        return int(round(exact))
    raise ValueError(f"unsupported dwelling rounding mode: {mode!r}")


def built_footprint(site_area_m2: float, ces: float) -> float:
    """S x CES: built ground footprint in m²."""
    _require_positive("site_area_m2", site_area_m2)
    _require_non_negative("ces", ces)
    return float(site_area_m2) * float(ces)


def floor_area(site_area_m2: float, cos: float) -> float:
    """S x COS: floor area (SDP) in m²."""
    _require_positive("site_area_m2", site_area_m2)
    _require_non_negative("cos", cos)
    return float(site_area_m2) * float(cos)


def avg_levels(cos: float, ces: float) -> float:
    """COS / CES: average number of levels."""
    _require_non_negative("cos", cos)
    return float(cos) / _require_positive("ces", ces)


def avg_dwelling_area(floor_area_m2: float, dwellings: float) -> float:
    """SDP / dwellings: average floor area per dwelling."""
    _require_non_negative("floor_area_m2", floor_area_m2)
    return float(floor_area_m2) / _require_positive("dwellings", dwellings)


def required_area(population: float, norm_m2_per_inhabitant: float) -> float:
    """P x norm: required area for a population-based norm."""
    _require_positive("population", population)
    _require_non_negative("norm_m2_per_inhabitant", norm_m2_per_inhabitant)
    return float(population) * float(norm_m2_per_inhabitant)


def roads_ratio(site_area_m2: float, ratio_of_site: float) -> float:
    """Road area as a share of the site."""
    _require_positive("site_area_m2", site_area_m2)
    _require_non_negative("ratio_of_site", ratio_of_site)
    if ratio_of_site > 1:
        raise ValueError("ratio_of_site must be <= 1")
    return float(site_area_m2) * float(ratio_of_site)


def roads_grid(
    site_area_m2: float,
    block_width_m: float,
    block_depth_m: float,
    road_width_m: float,
) -> float:
    """Parametric regular-grid road estimate.

    A repeating module is one block plus the road width on each side. The road
    share is therefore ``1 - block_area / module_area``. This is an explicit
    tool estimate, not a Zucchelli norm.
    """
    _require_positive("site_area_m2", site_area_m2)
    width = _require_positive("block_width_m", block_width_m)
    depth = _require_positive("block_depth_m", block_depth_m)
    road = _require_positive("road_width_m", road_width_m)

    block_area = width * depth
    module_area = (width + road) * (depth + road)
    return float(site_area_m2) * (1.0 - block_area / module_area)


def allocated_total(*areas: float) -> float:
    """Sum of land allocations."""
    return float(sum(_require_non_negative("allocation", area) for area in areas))


def balance_remainder(site_area_m2: float, allocated_total_m2: float) -> float:
    """S - allocated total; negative values indicate an over-allocation."""
    _require_positive("site_area_m2", site_area_m2)
    _require_non_negative("allocated_total_m2", allocated_total_m2)
    return float(site_area_m2) - float(allocated_total_m2)


def balance_over(site_area_m2: float, allocated_total_m2: float) -> float:
    """Positive over-allocation amount, or 0 when the balance is not exceeded."""
    return max(0.0, float(allocated_total_m2) - _require_positive("site_area_m2", site_area_m2))


def balance_remainder_pct(site_area_m2: float, remainder_m2: float) -> float:
    """Remainder as a percentage of the site area."""
    return (float(remainder_m2) / _require_positive("site_area_m2", site_area_m2)) * 100.0


def density_hab_per_ha(population: float, site_area_m2: float) -> float:
    """Inhabitants per hectare."""
    return _require_positive("population", population) / (
        _require_positive("site_area_m2", site_area_m2) / HA_TO_M2
    )


def dwellings_per_ha(dwellings: float, site_area_m2: float) -> float:
    """Dwellings per hectare."""
    return _require_positive("dwellings", dwellings) / (
        _require_positive("site_area_m2", site_area_m2) / HA_TO_M2
    )


def floor_area_per_inhabitant(floor_area_m2: float, population: float) -> float:
    """Floor area per inhabitant."""
    _require_non_negative("floor_area_m2", floor_area_m2)
    return float(floor_area_m2) / _require_positive("population", population)


def allocation_share(category_area_m2: float, site_area_m2: float) -> float:
    """Category area as a percentage of the site area."""
    _require_non_negative("category_area_m2", category_area_m2)
    return (float(category_area_m2) / _require_positive("site_area_m2", site_area_m2)) * 100.0


def actual_ratio(allocated_m2: float, population: float) -> float:
    """Allocated square metres per inhabitant."""
    _require_non_negative("allocated_m2", allocated_m2)
    return float(allocated_m2) / _require_positive("population", population)
