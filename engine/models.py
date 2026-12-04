"""Typed models for the rules profile, engine inputs and engine outputs."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictModel(BaseModel):
    """Base model that rejects unknown keys, to catch rules typos early."""

    model_config = ConfigDict(extra="forbid")


# ---------------------------------------------------------------------------
# Rules profile
# ---------------------------------------------------------------------------


class Source(StrictModel):
    author: str
    title: str
    publisher: str
    year: int
    citation_key: str
    page_citations_verified: bool = False
    note: str | None = None


class Profile(StrictModel):
    id: str = Field(min_length=1)
    version: str = Field(min_length=1)
    label: str
    locale: str
    status: str
    description: str
    source: Source
    engine_compatibility: str
    disclaimer: str


class CanonicalUnits(StrictModel):
    area: str
    population: str
    dwellings: str
    levels: str
    ratio: str
    density: str


class Conversions(StrictModel):
    ha_to_m2: float = Field(gt=0)


class AreaDecimals(StrictModel):
    m2: int = Field(ge=0)
    ha: int = Field(ge=0)


class DisplayUnits(StrictModel):
    area: list[str]
    area_decimals: AreaDecimals
    ratio_decimals: int = Field(ge=0)
    levels_decimals: int = Field(ge=0)
    percent_decimals: int = Field(ge=0)


class UnitsConfig(StrictModel):
    canonical: CanonicalUnits
    conversions: Conversions
    display: DisplayUnits


class NumberBound(StrictModel):
    gt: float | None = None
    ge: float | None = None
    lt: float | None = None
    le: float | None = None

    def describe(self) -> str:
        parts: list[str] = []
        if self.gt is not None:
            parts.append(f"> {self.gt:g}")
        if self.ge is not None:
            parts.append(f">= {self.ge:g}")
        if self.lt is not None:
            parts.append(f"< {self.lt:g}")
        if self.le is not None:
            parts.append(f"<= {self.le:g}")
        return ", ".join(parts) or "aucune borne"


class ValidationConfig(StrictModel):
    population: NumberBound
    site_area_m2: NumberBound
    tol: NumberBound
    cos: NumberBound
    ces: NumberBound
    green_m2_per_inhabitant: NumberBound
    facilities_m2_per_inhabitant: NumberBound
    roads_m2: NumberBound
    avg_dwelling_area_min_m2: NumberBound


class DwellingRounding(StrictModel):
    program_count: Literal["ceil", "round", "floor"]
    use_for_average_dwelling_area: Literal["exact", "program"]
    note: str | None = None


class RoundingConfig(StrictModel):
    policy: Literal["exact_internal"]
    display: Literal["half_up", "half_even"]
    dwellings: DwellingRounding


class NormSpec(StrictModel):
    value: float = Field(ge=0)
    unit: str
    basis: Literal["population"]
    label: str
    source_ref: str
    source_note: str | None = None


class NormsConfig(StrictModel):
    green_space: NormSpec
    facilities: NormSpec


class VentilationItem(StrictModel):
    id: str = Field(min_length=1)
    label: str
    share_pct: float = Field(ge=0, le=100)


class OtherAllocationItem(StrictModel):
    id: str = Field(min_length=1)
    label: str
    area_m2: float = Field(ge=0)


class AllocationRule(StrictModel):
    mode: Literal["norm", "manual"] = "norm"
    manual_m2: float | None = Field(default=None, ge=0)
    note: str | None = None


class VentilationRule(StrictModel):
    enabled: bool = False
    total_required_pct: float = Field(default=100.0, gt=0, le=100)
    tolerance_pct: float = Field(default=0.01, ge=0)
    items: list[VentilationItem] = Field(default_factory=list)
    note: str | None = None


class FacilitiesAllocationRule(AllocationRule):
    ventilation: VentilationRule = Field(default_factory=VentilationRule)


class FrameGridRule(StrictModel):
    block_width_m: float | None = Field(default=None, gt=0)
    block_depth_m: float | None = Field(default=None, gt=0)
    road_width_m: float | None = Field(default=None, gt=0)
    orientation_deg: float | None = None
    formula_id: str = "roads_grid"
    assumptions: list[str] = Field(default_factory=list)


class RoadsRule(StrictModel):
    mode: Literal["manual", "ratio_of_site", "frame_grid"] = "manual"
    manual_m2: float | None = Field(default=None, ge=0)
    ratio_of_site: float | None = Field(default=None, ge=0, le=1)
    frame_grid: FrameGridRule = Field(default_factory=FrameGridRule)


class OtherRule(StrictModel):
    enabled: bool = False
    items: list[OtherAllocationItem] = Field(default_factory=list)


class AllocationsRule(StrictModel):
    green_space: AllocationRule
    facilities: FacilitiesAllocationRule
    roads: RoadsRule
    other: OtherRule


class FormulaInputSpec(StrictModel):
    key: str
    symbol: str
    unit: str


class FormulaResultSpec(StrictModel):
    key: str
    unit: str
    decimals: int = Field(ge=0)


class FormulaSpec(StrictModel):
    id: str = Field(min_length=1)
    label: str
    expression: str
    result: FormulaResultSpec
    inputs: list[FormulaInputSpec]
    depends_on: list[str] = Field(default_factory=list)
    source_ref: str
    source_note: str | None = None
    explanation: str


class CoherenceRule(StrictModel):
    id: str = Field(min_length=1)
    engine_key: str = Field(min_length=1)
    label: str
    enabled: bool = True
    severity: Literal["error", "warning", "info"]
    params: dict[str, Any] = Field(default_factory=dict)
    message: str
    remediation: str


class CoherenceConfig(StrictModel):
    finding_fields: list[str]
    rules: list[CoherenceRule]


class NumericPolicy(StrictModel):
    prefer_placeholders: bool
    verify_all_numeric_tokens: bool
    fallback_on_unverified: bool
    allow_years: list[int] = Field(default_factory=list)


class AIGrounding(StrictModel):
    allowed_sources: list[str]
    forbidden: list[str]
    numeric_policy: NumericPolicy


class AITemplates(StrictModel):
    explanation: str
    synthesis: str


class AILimits(StrictModel):
    max_recommendations: int = Field(gt=0)
    max_words: int = Field(gt=0)


class AIConfig(StrictModel):
    grounding: AIGrounding
    templates: AITemplates
    limits: AILimits


class RulesProfile(StrictModel):
    schema_version: str
    kind: Literal["urbanism_rules_profile"]
    profile: Profile
    units: UnitsConfig
    validation: ValidationConfig
    rounding: RoundingConfig
    norms: NormsConfig
    allocations: AllocationsRule
    formulas: list[FormulaSpec]
    coherence: CoherenceConfig
    ai: AIConfig

    @model_validator(mode="after")
    def _check_internal_references(self) -> RulesProfile:
        formula_ids = [formula.id for formula in self.formulas]
        if len(formula_ids) != len(set(formula_ids)):
            raise ValueError("formula ids must be unique")

        rule_ids = [rule.id for rule in self.coherence.rules]
        if len(rule_ids) != len(set(rule_ids)):
            raise ValueError("coherence rule ids must be unique")

        known = set(formula_ids)
        for formula in self.formulas:
            unknown = set(formula.depends_on) - known
            if unknown:
                raise ValueError(
                    f"formula {formula.id!r} depends on unknown formulas: {sorted(unknown)}"
                )
        return self

    @property
    def formula_map(self) -> dict[str, FormulaSpec]:
        return {formula.id: formula for formula in self.formulas}


# ---------------------------------------------------------------------------
# Engine inputs
# ---------------------------------------------------------------------------


class AllocationInput(StrictModel):
    mode: Literal["norm", "manual"] = "norm"
    manual_m2: float | None = Field(default=None, ge=0)


class FacilitiesAllocationInput(AllocationInput):
    ventilation: list[VentilationItem] = Field(default_factory=list)


class FrameGridInput(StrictModel):
    block_width_m: float = Field(gt=0)
    block_depth_m: float = Field(gt=0)
    road_width_m: float = Field(gt=0)
    orientation_deg: float | None = None


class RoadsInput(StrictModel):
    mode: Literal["manual", "ratio_of_site", "frame_grid"] = "manual"
    manual_m2: float | None = Field(default=None, ge=0)
    ratio_of_site: float | None = Field(default=None, ge=0, le=1)
    frame_grid: FrameGridInput | None = None


class OtherAllocationInput(StrictModel):
    enabled: bool = False
    items: list[OtherAllocationItem] = Field(default_factory=list)


class AllocationsInput(StrictModel):
    green_space: AllocationInput = Field(default_factory=AllocationInput)
    facilities: FacilitiesAllocationInput = Field(
        default_factory=FacilitiesAllocationInput
    )
    roads: RoadsInput = Field(default_factory=RoadsInput)
    other: OtherAllocationInput = Field(default_factory=OtherAllocationInput)


class ParkingTypeInput(StrictModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    spaces_per_unit: float = Field(default=0.0, ge=0)
    unit_count: float = Field(default=0.0, ge=0)  # dwellings or 100m2 units depending on use


class ParkingInput(StrictModel):
    enabled: bool = False
    spaces_per_dwelling: float = Field(default=1.0, ge=0)
    spaces_per_100m2_floor: float = Field(default=0.0, ge=0)
    moto_ratio: float = Field(default=0.1, ge=0)
    pmr_ratio: float = Field(default=0.05, ge=0, le=1)
    bike_spaces_per_dwelling: float = Field(default=0.5, ge=0)
    area_m2_per_car_space: float = Field(default=25.0, gt=0)
    area_m2_per_moto_space: float = Field(default=3.0, gt=0)
    area_m2_per_bike_space: float = Field(default=1.5, gt=0)
    # breakdown by type (optional). If provided, used in addition to base dwellings calc? We'll treat as extra categories.
    categories: list[ParkingTypeInput] = Field(default_factory=list)



class PhaseInput(StrictModel):
    name: str = Field(min_length=1)
    share_pct: float = Field(gt=0, le=100)
    duration_months: int = Field(default=12, ge=1)


class PhasingInput(StrictModel):
    enabled: bool = False
    phases: list[PhaseInput] = Field(default_factory=list)


class MixUseInput(StrictModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    share_pct: float = Field(default=0.0, ge=0, le=100)
    m2_per_housing_unit: float | None = Field(default=None, gt=0)
    jobs_per_100m2: float | None = Field(default=None, ge=0)


class FunctionalMixInput(StrictModel):
    enabled: bool = False
    uses: list[MixUseInput] = Field(default_factory=list)


class FacilityTypeInput(StrictModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    m2_per_inhabitant: float = Field(default=0.0, ge=0)
    fixed_m2: float = Field(default=0.0, ge=0)


class FacilityCatalogInput(StrictModel):
    enabled: bool = False
    items: list[FacilityTypeInput] = Field(default_factory=list)


class Inputs(StrictModel):
    population: float = Field(gt=0)
    tol: float = Field(gt=0)
    site_area_m2: float = Field(gt=0)
    cos: float = Field(ge=0)
    ces: float = Field(gt=0, le=1)
    green_m2_per_inhabitant: float | None = Field(default=None, ge=0)
    facilities_m2_per_inhabitant: float | None = Field(default=None, ge=0)
    allocations: AllocationsInput | None = None
    parking: ParkingInput | None = None
    phasing: PhasingInput | None = None
    functional_mix: FunctionalMixInput | None = None
    facility_catalog: FacilityCatalogInput | None = None


# ---------------------------------------------------------------------------
# Engine outputs
# ---------------------------------------------------------------------------


class RulesRef(StrictModel):
    profile_id: str
    version: str
    sha256: str


class MetricValue(StrictModel):
    value: float
    unit: str
    formula_id: str


class BalanceCategory(StrictModel):
    id: str
    label: str
    area_m2: float
    share_pct: float
    formula_id: str


class Balance(StrictModel):
    site_area_m2: float
    allocated_total_m2: float
    remainder_m2: float
    remainder_pct: float
    over_m2: float
    categories: list[BalanceCategory]


class Finding(StrictModel):
    code: str
    severity: Literal["error", "warning", "info"]
    title: str
    message: str
    values: dict[str, Any]
    formula_refs: list[str]
    input_refs: list[str]
    rule_ref: str
    remediation: str


class FormulaTrace(StrictModel):
    formula_id: str
    expression: str
    substituted: str
    result: MetricValue
    source_ref: str


class AppliedNorms(StrictModel):
    green_m2_per_inhabitant: float
    facilities_m2_per_inhabitant: float
    avg_dwelling_area_min_m2: float


class ParkingResult(StrictModel):
    enabled: bool = False
    car_spaces: int = 0
    moto_spaces: int = 0
    pmr_spaces: int = 0
    bike_spaces: int = 0
    car_area_m2: float = 0.0
    moto_area_m2: float = 0.0
    bike_area_m2: float = 0.0
    total_area_m2: float = 0.0
    categories: list[ParkingCategoryResult] = Field(default_factory=list)



class PhaseResult(StrictModel):
    name: str
    share_pct: float
    duration_months: int
    dwellings: int
    floor_area_m2: float
    green_m2: float
    facilities_m2: float


class PhasingResult(StrictModel):
    enabled: bool = False
    phases: list[PhaseResult] = Field(default_factory=list)
    total_share_pct: float = 0.0


class ParkingCategoryResult(StrictModel):
    id: str
    label: str
    car_spaces: int = 0
    area_m2: float = 0.0


class MixUseResult(StrictModel):
    id: str
    label: str
    share_pct: float
    area_m2: float
    housing_units: int | None = None
    jobs: int | None = None


class FunctionalMixResult(StrictModel):
    enabled: bool = False
    total_area_m2: float = 0.0
    uses: list[MixUseResult] = Field(default_factory=list)
    total_share_pct: float = 0.0


class FacilityTypeResult(StrictModel):
    id: str
    label: str
    required_m2: float
    source: str = "catalog"


class FacilityCatalogResult(StrictModel):
    enabled: bool = False
    total_m2: float = 0.0
    items: list[FacilityTypeResult] = Field(default_factory=list)


class CalculationResult(StrictModel):
    rules: RulesRef
    inputs: Inputs
    norms: AppliedNorms
    results: dict[str, MetricValue]
    balance: Balance
    findings: list[Finding]
    formula_traces: list[FormulaTrace]
    parking: ParkingResult = Field(default_factory=ParkingResult)
    phasing: PhasingResult = Field(default_factory=PhasingResult)
    functional_mix: FunctionalMixResult = Field(default_factory=FunctionalMixResult)
    facility_catalog: FacilityCatalogResult = Field(default_factory=FacilityCatalogResult)
