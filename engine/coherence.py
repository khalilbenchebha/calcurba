"""Deterministic coherence checks driven by the rules profile."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from engine.balance import ResolvedAllocations
from engine.models import (
    AppliedNorms,
    Balance,
    CoherenceRule,
    Finding,
    Inputs,
    MetricValue,
    RulesProfile,
)
from engine.units import format_fr_number


@dataclass(frozen=True)
class CoherenceContext:
    inputs: Inputs
    norms: AppliedNorms
    results: dict[str, MetricValue]
    balance: Balance
    allocations: ResolvedAllocations


def _metric(ctx: CoherenceContext, key: str) -> float:
    return ctx.results[key].value


def _fmt(value: float, decimals: int = 0) -> str:
    return format_fr_number(value, decimals)


def _finding(
    rule: CoherenceRule,
    message: str,
    values: dict[str, object],
    formula_refs: list[str],
    input_refs: list[str],
) -> Finding:
    return Finding(
        code=rule.id,
        severity=rule.severity,
        title=rule.label,
        message=message,
        values=values,
        formula_refs=formula_refs,
        input_refs=input_refs,
        rule_ref=rule.id,
        remediation=rule.remediation,
    )


def check_cos_ge_ces(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    if ctx.inputs.cos >= ctx.inputs.ces:
        return None
    return _finding(
        rule,
        rule.message.format(
            cos=_fmt(ctx.inputs.cos, 3),
            ces=_fmt(ctx.inputs.ces, 3),
        ),
        {
            "cos": ctx.inputs.cos,
            "ces": ctx.inputs.ces,
            "avg_levels": _metric(ctx, "avg_levels"),
        },
        ["avg_levels"],
        ["cos", "ces"],
    )


def check_surface_balance(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    site = ctx.inputs.site_area_m2
    tolerance = max(
        float(rule.params.get("tolerance_m2", 0.0)),
        site * float(rule.params.get("tolerance_pct", 0.0)) / 100.0,
    )
    over = ctx.balance.over_m2
    if over <= tolerance:
        return None
    return _finding(
        rule,
        rule.message.format(
            allocated_total_m2=_fmt(ctx.balance.allocated_total_m2, 0),
            site_area_m2=_fmt(site, 0),
            balance_over_m2=_fmt(over, 0),
        ),
        {
            "allocated_total_m2": ctx.balance.allocated_total_m2,
            "site_area_m2": site,
            "balance_over_m2": over,
            "tolerance_m2": tolerance,
        },
        ["allocated_total", "balance_over"],
        ["site_area_m2", "allocations"],
    )


def check_surface_remainder(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    remainder = ctx.balance.remainder_m2
    ignore_below = float(rule.params.get("ignore_below_m2", 0.0))
    if remainder <= ignore_below:
        return None
    return _finding(
        rule,
        rule.message.format(
            balance_remainder_m2=_fmt(remainder, 0),
            balance_remainder_pct=_fmt(ctx.balance.remainder_pct, 1),
        ),
        {
            "balance_remainder_m2": remainder,
            "balance_remainder_pct": ctx.balance.remainder_pct,
            "site_area_m2": ctx.inputs.site_area_m2,
        },
        ["balance_remainder", "balance_remainder_pct"],
        ["site_area_m2", "allocations"],
    )


def check_avg_dwelling_area(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    avg = _metric(ctx, "avg_dwelling_area_m2")
    minimum = float(rule.params["min_m2"])
    if avg >= minimum:
        return None
    return _finding(
        rule,
        rule.message.format(
            avg_dwelling_area_m2=_fmt(avg, 1),
            min_m2=_fmt(minimum, 1),
        ),
        {
            "avg_dwelling_area_m2": avg,
            "min_m2": minimum,
            "dwellings_exact": _metric(ctx, "dwellings_exact"),
            "floor_area_m2": _metric(ctx, "floor_area_m2"),
        },
        ["avg_dwelling_area", "floor_area", "dwellings_exact"],
        ["population", "tol", "site_area_m2", "cos"],
    )


def _check_shortfall(
    ctx: CoherenceContext,
    rule: CoherenceRule,
    allocated_key: str,
    required_key: str,
    formula_refs: list[str],
    input_refs: list[str],
) -> Finding | None:
    allocated = _metric(ctx, allocated_key)
    required = _metric(ctx, required_key)
    tolerance_pct = float(rule.params.get("tolerance_pct", 0.0))
    if required <= 0:
        return None
    if allocated >= required * (1.0 - tolerance_pct / 100.0):
        return None
    return _finding(
        rule,
        rule.message.format(
            **{
                allocated_key: _fmt(allocated, 0),
                required_key: _fmt(required, 0),
            }
        ),
        {
            allocated_key: allocated,
            required_key: required,
            "shortfall_m2": required - allocated,
        },
        formula_refs,
        input_refs,
    )


def check_green_norm(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    return _check_shortfall(
        ctx,
        rule,
        "green_allocated_m2",
        "green_required_m2",
        ["green_allocated", "green_required", "green_actual_ratio"],
        ["population", "allocations.green_space", "norms.green_space.value"],
    )


def check_facilities_norm(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    return _check_shortfall(
        ctx,
        rule,
        "facilities_allocated_m2",
        "facilities_required_m2",
        ["facilities_allocated", "facilities_required", "facilities_actual_ratio"],
        ["population", "allocations.facilities", "norms.facilities.value"],
    )


def check_integer_dwellings(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    exact = _metric(ctx, "dwellings_exact")
    planned = _metric(ctx, "dwellings_planned")
    tolerance = float(rule.params.get("tolerance", 1e-6))
    if abs(exact - round(exact)) <= tolerance:
        return None
    return _finding(
        rule,
        rule.message.format(
            dwellings_exact=_fmt(exact, 2),
            dwellings_planned=_fmt(planned, 0),
        ),
        {
            "dwellings_exact": exact,
            "dwellings_planned": planned,
            "tolerance": tolerance,
        },
        ["dwellings_exact", "dwellings_planned"],
        ["population", "tol"],
    )


def check_roads_present(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    if not ctx.allocations.roads_missing:
        return None
    return _finding(
        rule,
        rule.message,
        {
            "roads_mode": ctx.allocations.input.roads.mode,
            "roads_m2": _metric(ctx, "roads_m2"),
        },
        ["roads"],
        ["allocations.roads"],
    )


def check_ces_positive(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    if ctx.inputs.ces > 0:
        return None
    return _finding(
        rule,
        rule.message,
        {"ces": ctx.inputs.ces},
        ["avg_levels"],
        ["ces"],
    )


def check_facility_ventilation(
    ctx: CoherenceContext, rule: CoherenceRule
) -> Finding | None:
    if not ctx.allocations.ventilation_enabled:
        return None
    total = ctx.allocations.ventilation_total_pct
    required = float(rule.params.get("total_required_pct", 100.0))
    tolerance = float(rule.params.get("tolerance_pct", 0.01))
    if abs(total - required) <= tolerance:
        return None
    return _finding(
        rule,
        rule.message.format(total_pct=_fmt(total, 2)),
        {
            "total_pct": total,
            "required_pct": required,
            "tolerance_pct": tolerance,
        },
        [],
        ["allocations.facilities.ventilation"],
    )


Check = Callable[[CoherenceContext, CoherenceRule], Finding | None]

CHECK_REGISTRY: dict[str, Check] = {
    "check_cos_ge_ces": check_cos_ge_ces,
    "check_surface_balance": check_surface_balance,
    "check_surface_remainder": check_surface_remainder,
    "check_avg_dwelling_area": check_avg_dwelling_area,
    "check_green_norm": check_green_norm,
    "check_facilities_norm": check_facilities_norm,
    "check_integer_dwellings": check_integer_dwellings,
    "check_roads_present": check_roads_present,
    "check_ces_positive": check_ces_positive,
    "check_facility_ventilation": check_facility_ventilation,
}


def evaluate(ctx: CoherenceContext, profile: RulesProfile) -> list[Finding]:
    """Evaluate every enabled coherence rule in profile order."""
    findings: list[Finding] = []
    for rule in profile.coherence.rules:
        if not rule.enabled:
            continue
        check = CHECK_REGISTRY.get(rule.engine_key)
        if check is None:
            raise ValueError(
                f"unknown coherence engine_key {rule.engine_key!r} in rule {rule.id!r}"
            )
        finding = check(ctx, rule)
        if finding is not None:
            findings.append(finding)
    return findings
