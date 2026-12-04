"""Deterministic calculation orchestrator."""

from __future__ import annotations

import math

from engine import balance as balance_module
from engine import coherence, formulas
from engine.errors import InputValidationError
from engine.models import (
    AllocationsInput,
    AppliedNorms,
    Balance,
    CalculationResult,
    FacilityCatalogResult,
    FacilityTypeResult,
    FormulaTrace,
    FunctionalMixResult,
    Inputs,
    MetricValue,
    MixUseResult,
    NumberBound,
    ParkingCategoryResult,
    ParkingResult,
    PhaseResult,
    PhasingResult,
    RoadsInput,
    RulesProfile,
)
from engine.rules_loader import LoadedRules
from engine.units import format_fr_number


def _fmt(value: float, decimals: int = 0) -> str:
    return format_fr_number(value, decimals)


def _validate_bound(
    field: str,
    value: float | None,
    bound: NumberBound,
    errors: list[dict[str, str]],
) -> None:
    if value is None:
        return
    if bound.gt is not None and not value > bound.gt:
        errors.append({"field": field, "message": f"doit être > {bound.gt:g}"})
    if bound.ge is not None and not value >= bound.ge:
        errors.append({"field": field, "message": f"doit être >= {bound.ge:g}"})
    if bound.lt is not None and not value < bound.lt:
        errors.append({"field": field, "message": f"doit être < {bound.lt:g}"})
    if bound.le is not None and not value <= bound.le:
        errors.append({"field": field, "message": f"doit être <= {bound.le:g}"})


def _validate_inputs(inputs: Inputs, profile: RulesProfile) -> None:
    errors: list[dict[str, str]] = []
    checks = (
        ("population", inputs.population, profile.validation.population),
        ("site_area_m2", inputs.site_area_m2, profile.validation.site_area_m2),
        ("tol", inputs.tol, profile.validation.tol),
        ("cos", inputs.cos, profile.validation.cos),
        ("ces", inputs.ces, profile.validation.ces),
        (
            "green_m2_per_inhabitant",
            inputs.green_m2_per_inhabitant,
            profile.validation.green_m2_per_inhabitant,
        ),
        (
            "facilities_m2_per_inhabitant",
            inputs.facilities_m2_per_inhabitant,
            profile.validation.facilities_m2_per_inhabitant,
        ),
    )
    for field, value, bound in checks:
        _validate_bound(field, value, bound, errors)
    if errors:
        raise InputValidationError(errors)


def _avg_dwelling_area_min(profile: RulesProfile) -> float:
    rule = next(
        (rule for rule in profile.coherence.rules if rule.id == "avg_dwelling_area_min"),
        None,
    )
    if rule is None:
        raise ValueError("rules profile is missing the avg_dwelling_area_min rule")
    return float(rule.params["min_m2"])


def _compute_roads(
    roads: RoadsInput, site_area_m2: float
) -> tuple[float, float | None, bool]:
    if roads.mode == "manual":
        if roads.manual_m2 is None:
            return 0.0, None, True
        return roads.manual_m2, None, False
    if roads.mode == "ratio_of_site":
        if roads.ratio_of_site is None:
            return 0.0, None, True
        return formulas.roads_ratio(site_area_m2, roads.ratio_of_site), None, False
    if roads.frame_grid is None:
        return 0.0, None, True
    grid = formulas.roads_grid(
        site_area_m2,
        roads.frame_grid.block_width_m,
        roads.frame_grid.block_depth_m,
        roads.frame_grid.road_width_m,
    )
    return grid, grid, False


def _metric(profile: RulesProfile, formula_id: str, value: float) -> MetricValue:
    spec = profile.formula_map[formula_id]
    return MetricValue(value=float(value), unit=spec.result.unit, formula_id=formula_id)


def _trace(
    profile: RulesProfile, formula_id: str, substituted: str, value: float
) -> FormulaTrace:
    spec = profile.formula_map[formula_id]
    return FormulaTrace(
        formula_id=formula_id,
        expression=spec.expression,
        substituted=substituted,
        result=MetricValue(
            value=float(value),
            unit=spec.result.unit,
            formula_id=formula_id,
        ),
        source_ref=spec.source_ref,
    )


def _manual_or_norm(
    mode: str,
    manual_m2: float | None,
    required_m2: float,
    field: str,
) -> float:
    if mode == "norm":
        return required_m2
    if manual_m2 is None:
        raise InputValidationError(
            [{"field": field, "message": "une surface manuelle est requise"}]
        )
    return manual_m2


def _build_traces(
    profile: RulesProfile,
    inputs: Inputs,
    allocations: AllocationsInput,
    values: dict[str, float],
    balance: Balance,
    roads_grid_m2: float | None,
) -> list[FormulaTrace]:
    site = inputs.site_area_m2
    traces: list[FormulaTrace] = []

    traces.append(
        _trace(
            profile,
            "dwellings_exact",
            f"{_fmt(inputs.population)} / {_fmt(inputs.tol, 2)}",
            values["dwellings_exact"],
        )
    )
    traces.append(
        _trace(
            profile,
            "dwellings_planned",
            f"{profile.rounding.dwellings.program_count}({_fmt(values['dwellings_exact'], 2)})",
            values["dwellings_planned"],
        )
    )
    traces.append(
        _trace(
            profile,
            "built_footprint",
            f"{_fmt(site)} × {_fmt(inputs.ces, 3)}",
            values["built_footprint_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "floor_area",
            f"{_fmt(site)} × {_fmt(inputs.cos, 3)}",
            values["floor_area_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "avg_levels",
            f"{_fmt(inputs.cos, 3)} / {_fmt(inputs.ces, 3)}",
            values["avg_levels"],
        )
    )
    traces.append(
        _trace(
            profile,
            "avg_dwelling_area",
            f"{_fmt(values['floor_area_m2'])} / {_fmt(values['dwellings_for_average'], 2)}",
            values["avg_dwelling_area_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "green_required",
            f"{_fmt(inputs.population)} × {_fmt(values['green_norm'], 1)}",
            values["green_required_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "green_allocated",
            "norme" if allocations.green_space.mode == "norm" else "saisie manuelle",
            values["green_allocated_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "facilities_required",
            f"{_fmt(inputs.population)} × {_fmt(values['facilities_norm'], 1)}",
            values["facilities_required_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "facilities_allocated",
            "norme" if allocations.facilities.mode == "norm" else "saisie manuelle",
            values["facilities_allocated_m2"],
        )
    )

    roads = allocations.roads
    if roads.mode == "manual":
        roads_substituted = "saisie manuelle"
    elif roads.mode == "ratio_of_site":
        roads_substituted = f"{_fmt(site)} × {_fmt(roads.ratio_of_site or 0, 3)}"
    else:
        roads_substituted = "estimation sur trame"
    if roads_substituted == "saisie manuelle" and roads.manual_m2 is None:
        roads_substituted = "non renseignée"
    traces.append(
        _trace(profile, "roads", roads_substituted, values["roads_m2"])
    )

    if roads_grid_m2 is not None and roads.frame_grid is not None:
        traces.append(
            _trace(
                profile,
                "roads_grid",
                (
                    f"îlot {_fmt(roads.frame_grid.block_width_m)} × "
                    f"{_fmt(roads.frame_grid.block_depth_m)} m, "
                    f"voirie {_fmt(roads.frame_grid.road_width_m)} m"
                ),
                roads_grid_m2,
            )
        )

    traces.append(
        _trace(
            profile,
            "other_allocated",
            "somme des autres affectations"
            if allocations.other.enabled
            else "désactivé",
            values["other_allocated_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "allocated_total",
            (
                f"{_fmt(values['built_footprint_m2'])} + "
                f"{_fmt(values['green_allocated_m2'])} + "
                f"{_fmt(values['facilities_allocated_m2'])} + "
                f"{_fmt(values['roads_m2'])} + "
                f"{_fmt(values['other_allocated_m2'])}"
            ),
            values["allocated_total_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "balance_remainder",
            f"{_fmt(site)} − {_fmt(values['allocated_total_m2'])}",
            values["balance_remainder_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "balance_over",
            f"max(0, {_fmt(values['allocated_total_m2'])} − {_fmt(site)})",
            values["balance_over_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "balance_remainder_pct",
            f"{_fmt(values['balance_remainder_m2'])} / {_fmt(site)} × 100",
            values["balance_remainder_pct"],
        )
    )
    traces.append(
        _trace(
            profile,
            "density",
            f"{_fmt(inputs.population)} / ({_fmt(site)} / 10 000)",
            values["density_hab_per_ha"],
        )
    )
    traces.append(
        _trace(
            profile,
            "dwellings_per_ha",
            f"{_fmt(values['dwellings_exact'], 2)} / ({_fmt(site)} / 10 000)",
            values["dwellings_per_ha"],
        )
    )
    traces.append(
        _trace(
            profile,
            "floor_area_per_inhabitant",
            f"{_fmt(values['floor_area_m2'])} / {_fmt(inputs.population)}",
            values["floor_area_per_inhabitant_m2"],
        )
    )
    traces.append(
        _trace(
            profile,
            "green_actual_ratio",
            f"{_fmt(values['green_allocated_m2'])} / {_fmt(inputs.population)}",
            values["green_actual_m2_per_inhabitant"],
        )
    )
    traces.append(
        _trace(
            profile,
            "facilities_actual_ratio",
            f"{_fmt(values['facilities_allocated_m2'])} / {_fmt(inputs.population)}",
            values["facilities_actual_m2_per_inhabitant"],
        )
    )

    for category in balance.categories:
        traces.append(
            _trace(
                profile,
                "allocation_share",
                f"{_fmt(category.area_m2)} / {_fmt(site)} × 100",
                category.share_pct,
            )
        )

    return traces


def _compute_parking(inputs: Inputs, dwellings_planned: float, floor_area_m2: float) -> ParkingResult:
    p = inputs.parking
    if p is None or not p.enabled:
        return ParkingResult(enabled=False)
    base_car = max(0.0, dwellings_planned * p.spaces_per_dwelling + (floor_area_m2 / 100.0) * p.spaces_per_100m2_floor)
    categories: list[ParkingCategoryResult] = []
    extra_car = 0.0
    for cat in p.categories:
        c = max(0.0, cat.unit_count * cat.spaces_per_unit)
        area = round(c * p.area_m2_per_car_space, 2)
        categories.append(ParkingCategoryResult(id=cat.id, label=cat.label, car_spaces=int(math.ceil(c)), area_m2=area))
        extra_car += c
    car_spaces = int(math.ceil(base_car + extra_car))
    moto_spaces = int(math.ceil(car_spaces * p.moto_ratio))
    pmr_spaces = int(math.ceil(car_spaces * p.pmr_ratio))
    bike_spaces = int(math.ceil(max(0.0, dwellings_planned * p.bike_spaces_per_dwelling)))
    car_area = round(car_spaces * p.area_m2_per_car_space, 2)
    moto_area = round(moto_spaces * p.area_m2_per_moto_space, 2)
    bike_area = round(bike_spaces * p.area_m2_per_bike_space, 2)
    total = round(car_area + moto_area + bike_area, 2)
    return ParkingResult(
        enabled=True,
        car_spaces=car_spaces,
        moto_spaces=moto_spaces,
        pmr_spaces=pmr_spaces,
        bike_spaces=bike_spaces,
        car_area_m2=car_area,
        moto_area_m2=moto_area,
        bike_area_m2=bike_area,
        total_area_m2=total,
        categories=categories,
    )



def _compute_phasing(inputs: Inputs, dwellings_planned: float, floor_area_m2: float, green_m2: float, facilities_m2: float) -> PhasingResult:
    ph = inputs.phasing
    if ph is None or not ph.enabled or not ph.phases:
        return PhasingResult(enabled=False)
    phases: list[PhaseResult] = []
    for item in ph.phases:
        ratio = item.share_pct / 100.0
        phases.append(PhaseResult(
            name=item.name,
            share_pct=item.share_pct,
            duration_months=item.duration_months,
            dwellings=int(round(dwellings_planned * ratio)),
            floor_area_m2=round(floor_area_m2 * ratio, 2),
            green_m2=round(green_m2 * ratio, 2),
            facilities_m2=round(facilities_m2 * ratio, 2),
        ))
    total_share = round(sum(p.share_pct for p in ph.phases), 2)
    return PhasingResult(enabled=True, phases=phases, total_share_pct=total_share)


def _compute_functional_mix(inputs: Inputs, floor_area_m2: float) -> FunctionalMixResult:
    mix = inputs.functional_mix
    if mix is None or not mix.enabled or not mix.uses:
        return FunctionalMixResult(enabled=False)
    uses: list[MixUseResult] = []
    for item in mix.uses:
        area = round(floor_area_m2 * (item.share_pct / 100.0), 2)
        housing_units = int(math.floor(area / item.m2_per_housing_unit)) if item.m2_per_housing_unit else None
        jobs = int(math.floor((area / 100.0) * item.jobs_per_100m2)) if item.jobs_per_100m2 is not None else None
        uses.append(MixUseResult(id=item.id, label=item.label, share_pct=item.share_pct, area_m2=area, housing_units=housing_units, jobs=jobs))
    return FunctionalMixResult(enabled=True, total_area_m2=round(floor_area_m2, 2), uses=uses, total_share_pct=round(sum(u.share_pct for u in mix.uses), 2))


def _compute_facility_catalog(inputs: Inputs, population: float) -> FacilityCatalogResult:
    cat = inputs.facility_catalog
    if cat is None or not cat.enabled or not cat.items:
        return FacilityCatalogResult(enabled=False)
    items: list[FacilityTypeResult] = []
    for item in cat.items:
        req = round(population * item.m2_per_inhabitant + item.fixed_m2, 2)
        items.append(FacilityTypeResult(id=item.id, label=item.label, required_m2=req, source="catalog"))
    return FacilityCatalogResult(enabled=True, total_m2=round(sum(i.required_m2 for i in items), 2), items=items)


def calculate(inputs: Inputs, loaded: LoadedRules) -> CalculationResult:
    """Run the deterministic calculation for validated inputs."""
    profile = loaded.profile
    _validate_inputs(inputs, profile)

    green_norm = (
        inputs.green_m2_per_inhabitant
        if inputs.green_m2_per_inhabitant is not None
        else profile.norms.green_space.value
    )
    facilities_norm = (
        inputs.facilities_m2_per_inhabitant
        if inputs.facilities_m2_per_inhabitant is not None
        else profile.norms.facilities.value
    )
    norms = AppliedNorms(
        green_m2_per_inhabitant=green_norm,
        facilities_m2_per_inhabitant=facilities_norm,
        avg_dwelling_area_min_m2=_avg_dwelling_area_min(profile),
    )

    resolved_allocations = balance_module.resolve_allocations(inputs, profile)
    resolved_inputs = inputs.model_copy(
        update={
            "green_m2_per_inhabitant": green_norm,
            "facilities_m2_per_inhabitant": facilities_norm,
            "allocations": resolved_allocations.input,
        }
    )

    population = resolved_inputs.population
    site = resolved_inputs.site_area_m2

    dwellings_exact = formulas.dwellings_exact(population, resolved_inputs.tol)
    dwellings_planned = formulas.dwellings_planned(
        population,
        resolved_inputs.tol,
        profile.rounding.dwellings.program_count,
    )
    dwellings_for_average = (
        dwellings_exact
        if profile.rounding.dwellings.use_for_average_dwelling_area == "exact"
        else float(dwellings_planned)
    )

    built = formulas.built_footprint(site, resolved_inputs.ces)
    sdp = formulas.floor_area(site, resolved_inputs.cos)
    levels = formulas.avg_levels(resolved_inputs.cos, resolved_inputs.ces)
    average_dwelling = formulas.avg_dwelling_area(sdp, dwellings_for_average)

    green_required = formulas.required_area(population, green_norm)
    facilities_required = formulas.required_area(population, facilities_norm)
    green_allocated = _manual_or_norm(
        resolved_allocations.input.green_space.mode,
        resolved_allocations.input.green_space.manual_m2,
        green_required,
        "allocations.green_space.manual_m2",
    )
    facilities_allocated = _manual_or_norm(
        resolved_allocations.input.facilities.mode,
        resolved_allocations.input.facilities.manual_m2,
        facilities_required,
        "allocations.facilities.manual_m2",
    )

    roads, roads_grid, _ = _compute_roads(resolved_allocations.input.roads, site)
    other_allocated = (
        sum(item.area_m2 for item in resolved_allocations.input.other.items)
        if resolved_allocations.input.other.enabled
        else 0.0
    )

    allocated = formulas.allocated_total(
        built, green_allocated, facilities_allocated, roads, other_allocated
    )
    remainder = formulas.balance_remainder(site, allocated)
    over = formulas.balance_over(site, allocated)
    remainder_pct = formulas.balance_remainder_pct(site, remainder)
    density = formulas.density_hab_per_ha(population, site)
    dwellings_ha = formulas.dwellings_per_ha(dwellings_exact, site)
    sdp_per_habitant = formulas.floor_area_per_inhabitant(sdp, population)
    green_actual = formulas.actual_ratio(green_allocated, population)
    facilities_actual = formulas.actual_ratio(facilities_allocated, population)

    results: dict[str, MetricValue] = {
        "dwellings_exact": _metric(profile, "dwellings_exact", dwellings_exact),
        "dwellings_planned": _metric(profile, "dwellings_planned", dwellings_planned),
        "built_footprint_m2": _metric(profile, "built_footprint", built),
        "floor_area_m2": _metric(profile, "floor_area", sdp),
        "avg_levels": _metric(profile, "avg_levels", levels),
        "avg_dwelling_area_m2": _metric(profile, "avg_dwelling_area", average_dwelling),
        "green_required_m2": _metric(profile, "green_required", green_required),
        "green_allocated_m2": _metric(profile, "green_allocated", green_allocated),
        "facilities_required_m2": _metric(
            profile, "facilities_required", facilities_required
        ),
        "facilities_allocated_m2": _metric(
            profile, "facilities_allocated", facilities_allocated
        ),
        "roads_m2": _metric(profile, "roads", roads),
        "other_allocated_m2": _metric(profile, "other_allocated", other_allocated),
        "allocated_total_m2": _metric(profile, "allocated_total", allocated),
        "balance_remainder_m2": _metric(
            profile, "balance_remainder", remainder
        ),
        "balance_over_m2": _metric(profile, "balance_over", over),
        "balance_remainder_pct": _metric(
            profile, "balance_remainder_pct", remainder_pct
        ),
        "density_hab_per_ha": _metric(profile, "density", density),
        "dwellings_per_ha": _metric(profile, "dwellings_per_ha", dwellings_ha),
        "floor_area_per_inhabitant_m2": _metric(
            profile, "floor_area_per_inhabitant", sdp_per_habitant
        ),
        "green_actual_m2_per_inhabitant": _metric(
            profile, "green_actual_ratio", green_actual
        ),
        "facilities_actual_m2_per_inhabitant": _metric(
            profile, "facilities_actual_ratio", facilities_actual
        ),
    }
    if roads_grid is not None:
        results["roads_grid_m2"] = _metric(profile, "roads_grid", roads_grid)

    balance = balance_module.compute_balance(
        site, results, resolved_allocations.input.other.enabled
    )
    ctx = coherence.CoherenceContext(
        inputs=resolved_inputs,
        norms=norms,
        results=results,
        balance=balance,
        allocations=resolved_allocations,
    )
    findings = coherence.evaluate(ctx, profile)

    values = {
        "dwellings_exact": dwellings_exact,
        "dwellings_planned": dwellings_planned,
        "dwellings_for_average": dwellings_for_average,
        "built_footprint_m2": built,
        "floor_area_m2": sdp,
        "avg_levels": levels,
        "avg_dwelling_area_m2": average_dwelling,
        "green_norm": green_norm,
        "facilities_norm": facilities_norm,
        "green_required_m2": green_required,
        "green_allocated_m2": green_allocated,
        "facilities_required_m2": facilities_required,
        "facilities_allocated_m2": facilities_allocated,
        "roads_m2": roads,
        "other_allocated_m2": other_allocated,
        "allocated_total_m2": allocated,
        "balance_remainder_m2": remainder,
        "balance_over_m2": over,
        "balance_remainder_pct": remainder_pct,
        "density_hab_per_ha": density,
        "dwellings_per_ha": dwellings_ha,
        "floor_area_per_inhabitant_m2": sdp_per_habitant,
        "green_actual_m2_per_inhabitant": green_actual,
        "facilities_actual_m2_per_inhabitant": facilities_actual,
    }
    traces = _build_traces(
        profile,
        resolved_inputs,
        resolved_allocations.input,
        values,
        balance,
        roads_grid,
    )

    parking = _compute_parking(resolved_inputs, dwellings_planned, sdp)
    phasing = _compute_phasing(resolved_inputs, dwellings_planned, sdp, green_allocated, facilities_allocated)
    functional_mix = _compute_functional_mix(resolved_inputs, sdp)
    facility_catalog = _compute_facility_catalog(resolved_inputs, population)

    return CalculationResult(
        rules=loaded.ref,
        inputs=resolved_inputs,
        norms=norms,
        results=results,
        balance=balance,
        findings=findings,
        formula_traces=traces,
        parking=parking,
        phasing=phasing,
        functional_mix=functional_mix,
        facility_catalog=facility_catalog,
    )
