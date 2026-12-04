"""Allocation resolution and land-balance computation."""

from __future__ import annotations

from dataclasses import dataclass

from engine import formulas
from engine.errors import InputValidationError
from engine.models import (
    AllocationInput,
    AllocationsInput,
    Balance,
    BalanceCategory,
    FacilitiesAllocationInput,
    FrameGridInput,
    Inputs,
    MetricValue,
    OtherAllocationInput,
    RoadsInput,
    RulesProfile,
)


@dataclass(frozen=True)
class ResolvedAllocations:
    input: AllocationsInput
    roads_missing: bool
    ventilation_enabled: bool
    ventilation_total_pct: float


def _frame_grid_from_rules(profile: RulesProfile) -> FrameGridInput | None:
    frame = profile.allocations.roads.frame_grid
    values = (frame.block_width_m, frame.block_depth_m, frame.road_width_m)
    if any(value is None for value in values):
        return None
    return FrameGridInput(
        block_width_m=frame.block_width_m,  # type: ignore[arg-type]
        block_depth_m=frame.block_depth_m,  # type: ignore[arg-type]
        road_width_m=frame.road_width_m,  # type: ignore[arg-type]
        orientation_deg=frame.orientation_deg,
    )


def _default_allocations(profile: RulesProfile) -> AllocationsInput:
    rules = profile.allocations
    return AllocationsInput(
        green_space=AllocationInput(
            mode=rules.green_space.mode,
            manual_m2=rules.green_space.manual_m2,
        ),
        facilities=FacilitiesAllocationInput(
            mode=rules.facilities.mode,
            manual_m2=rules.facilities.manual_m2,
            ventilation=list(rules.facilities.ventilation.items),
        ),
        roads=RoadsInput(
            mode=rules.roads.mode,
            manual_m2=rules.roads.manual_m2,
            ratio_of_site=rules.roads.ratio_of_site,
            frame_grid=_frame_grid_from_rules(profile),
        ),
        other=OtherAllocationInput(
            enabled=rules.other.enabled,
            items=list(rules.other.items),
        ),
    )


def resolve_allocations(inputs: Inputs, profile: RulesProfile) -> ResolvedAllocations:
    """Merge user allocations with rule defaults and validate the result."""
    allocations = inputs.allocations or _default_allocations(profile)

    errors: list[dict[str, str]] = []
    if allocations.green_space.mode == "manual" and allocations.green_space.manual_m2 is None:
        errors.append(
            {
                "field": "allocations.green_space.manual_m2",
                "message": "une surface manuelle est requise en mode manual",
            }
        )
    if allocations.facilities.mode == "manual" and allocations.facilities.manual_m2 is None:
        errors.append(
            {
                "field": "allocations.facilities.manual_m2",
                "message": "une surface manuelle est requise en mode manual",
            }
        )

    roads = allocations.roads
    roads_missing = (
        (roads.mode == "manual" and roads.manual_m2 is None)
        or (roads.mode == "ratio_of_site" and roads.ratio_of_site is None)
        or (roads.mode == "frame_grid" and roads.frame_grid is None)
    )

    ventilation_items = list(allocations.facilities.ventilation)
    if not ventilation_items and profile.allocations.facilities.ventilation.enabled:
        ventilation_items = list(profile.allocations.facilities.ventilation.items)
    ventilation_enabled = bool(profile.allocations.facilities.ventilation.enabled) or bool(
        ventilation_items
    )
    ventilation_total_pct = sum(item.share_pct for item in ventilation_items)

    if errors:
        raise InputValidationError(errors)

    resolved = AllocationsInput(
        green_space=allocations.green_space,
        facilities=FacilitiesAllocationInput(
            mode=allocations.facilities.mode,
            manual_m2=allocations.facilities.manual_m2,
            ventilation=ventilation_items,
        ),
        roads=roads,
        other=allocations.other,
    )
    return ResolvedAllocations(
        input=resolved,
        roads_missing=roads_missing,
        ventilation_enabled=ventilation_enabled,
        ventilation_total_pct=ventilation_total_pct,
    )


def compute_balance(
    site_area_m2: float,
    results: dict[str, MetricValue],
    other_enabled: bool,
) -> Balance:
    """Build the land balance from already-computed metric values."""
    site = float(site_area_m2)
    categories = [
        BalanceCategory(
            id="built_footprint",
            label="Emprise bâtie",
            area_m2=results["built_footprint_m2"].value,
            share_pct=formulas.allocation_share(
                results["built_footprint_m2"].value, site
            ),
            formula_id="built_footprint",
        ),
        BalanceCategory(
            id="green_space",
            label="Espaces verts",
            area_m2=results["green_allocated_m2"].value,
            share_pct=formulas.allocation_share(
                results["green_allocated_m2"].value, site
            ),
            formula_id="green_allocated",
        ),
        BalanceCategory(
            id="facilities",
            label="Équipements",
            area_m2=results["facilities_allocated_m2"].value,
            share_pct=formulas.allocation_share(
                results["facilities_allocated_m2"].value, site
            ),
            formula_id="facilities_allocated",
        ),
        BalanceCategory(
            id="roads",
            label="Voirie",
            area_m2=results["roads_m2"].value,
            share_pct=formulas.allocation_share(results["roads_m2"].value, site),
            formula_id="roads",
        ),
    ]

    if other_enabled:
        categories.append(
            BalanceCategory(
                id="other",
                label="Autres affectations",
                area_m2=results["other_allocated_m2"].value,
                share_pct=formulas.allocation_share(
                    results["other_allocated_m2"].value, site
                ),
                formula_id="other_allocated",
            )
        )

    allocated = formulas.allocated_total(*(category.area_m2 for category in categories))
    remainder = formulas.balance_remainder(site, allocated)
    over = formulas.balance_over(site, allocated)

    return Balance(
        site_area_m2=site,
        allocated_total_m2=allocated,
        remainder_m2=remainder,
        remainder_pct=formulas.balance_remainder_pct(site, remainder),
        over_m2=over,
        categories=categories,
    )
