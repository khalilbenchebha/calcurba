export type Severity = "error" | "warning" | "info";

export interface AllocationInput {
  mode: "norm" | "manual";
  manual_m2: number | null;
}

export interface VentilationItem {
  id: string;
  label: string;
  share_pct: number;
}

export interface FacilitiesAllocationInput extends AllocationInput {
  ventilation: VentilationItem[];
}

export interface FrameGridInput {
  block_width_m: number;
  block_depth_m: number;
  road_width_m: number;
  orientation_deg: number | null;
}

export interface RoadsInput {
  mode: "manual" | "ratio_of_site" | "frame_grid";
  manual_m2: number | null;
  ratio_of_site: number | null;
  frame_grid: FrameGridInput | null;
}

export interface OtherAllocationItem {
  id: string;
  label: string;
  area_m2: number;
}

export interface OtherAllocationInput {
  enabled: boolean;
  items: OtherAllocationItem[];
}

export interface AllocationsInput {
  green_space: AllocationInput;
  facilities: FacilitiesAllocationInput;
  roads: RoadsInput;
  other: OtherAllocationInput;
}

export interface ParkingTypeInput {
  id: string;
  label: string;
  spaces_per_unit: number;
  unit_count: number;
}

export interface ParkingInput {
  enabled: boolean;
  spaces_per_dwelling: number;
  spaces_per_100m2_floor: number;
  moto_ratio: number;
  pmr_ratio: number;
  bike_spaces_per_dwelling: number;
  area_m2_per_car_space: number;
  area_m2_per_moto_space: number;
  area_m2_per_bike_space: number;
  categories?: ParkingTypeInput[];
}

export interface PhaseInput {
  name: string;
  share_pct: number;
  duration_months: number;
}

export interface PhasingInput {
  enabled: boolean;
  phases: PhaseInput[];
}

export interface MixUseInput {
  id: string;
  label: string;
  share_pct: number;
  m2_per_housing_unit?: number | null;
  jobs_per_100m2?: number | null;
}

export interface FunctionalMixInput {
  enabled: boolean;
  uses: MixUseInput[];
}

export interface FacilityTypeInput {
  id: string;
  label: string;
  m2_per_inhabitant: number;
  fixed_m2: number;
}

export interface FacilityCatalogInput {
  enabled: boolean;
  items: FacilityTypeInput[];
}

export interface Inputs {
  population: number;
  tol: number;
  site_area_m2: number;
  cos: number;
  ces: number;
  green_m2_per_inhabitant: number | null;
  facilities_m2_per_inhabitant: number | null;
  allocations: AllocationsInput;
  parking?: ParkingInput | null;
  phasing?: PhasingInput | null;
  functional_mix?: FunctionalMixInput | null;
  facility_catalog?: FacilityCatalogInput | null;
}

export interface MetricValue {
  value: number;
  unit: string;
  formula_id: string;
}

export interface BalanceCategory {
  id: string;
  label: string;
  area_m2: number;
  share_pct: number;
  formula_id: string;
}

export interface Balance {
  site_area_m2: number;
  allocated_total_m2: number;
  remainder_m2: number;
  remainder_pct: number;
  over_m2: number;
  categories: BalanceCategory[];
}

export interface Finding {
  code: string;
  severity: Severity;
  title: string;
  message: string;
  values: Record<string, unknown>;
  formula_refs: string[];
  input_refs: string[];
  rule_ref: string;
  remediation: string;
}

export interface FormulaTrace {
  formula_id: string;
  expression: string;
  substituted: string;
  result: MetricValue;
  source_ref: string;
}

export interface RulesRef {
  profile_id: string;
  version: string;
  sha256: string;
}

export interface AppliedNorms {
  green_m2_per_inhabitant: number;
  facilities_m2_per_inhabitant: number;
  avg_dwelling_area_min_m2: number;
}

export interface ParkingCategoryResult {
  id: string;
  label: string;
  car_spaces: number;
  area_m2: number;
}

export interface ParkingResult {
  enabled: boolean;
  car_spaces: number;
  moto_spaces: number;
  pmr_spaces: number;
  bike_spaces: number;
  car_area_m2: number;
  moto_area_m2: number;
  bike_area_m2: number;
  total_area_m2: number;
  categories?: ParkingCategoryResult[];
}

export interface PhaseResult {
  name: string;
  share_pct: number;
  duration_months: number;
  dwellings: number;
  floor_area_m2: number;
  green_m2: number;
  facilities_m2: number;
}

export interface PhasingResult {
  enabled: boolean;
  phases: PhaseResult[];
  total_share_pct: number;
}

export interface MixUseResult {
  id: string;
  label: string;
  share_pct: number;
  area_m2: number;
  housing_units?: number | null;
  jobs?: number | null;
}

export interface FunctionalMixResult {
  enabled: boolean;
  total_area_m2: number;
  uses: MixUseResult[];
  total_share_pct: number;
}

export interface FacilityTypeResult {
  id: string;
  label: string;
  required_m2: number;
  source: string;
}

export interface FacilityCatalogResult {
  enabled: boolean;
  total_m2: number;
  items: FacilityTypeResult[];
}

export interface CalculationResult {
  rules: RulesRef;
  inputs: Inputs;
  norms: AppliedNorms;
  results: Record<string, MetricValue>;
  balance: Balance;
  findings: Finding[];
  formula_traces: FormulaTrace[];
  parking?: ParkingResult;
  phasing?: PhasingResult;
  functional_mix?: FunctionalMixResult;
  facility_catalog?: FacilityCatalogResult;
}

export interface AISection {
  id: string;
  title: string;
  text: string;
}

export interface AIRecommendation {
  finding_code: string;
  title: string;
  text: string;
}

export interface AICommentary {
  title: string;
  sections: AISection[];
  recommendations: AIRecommendation[];
  source: "llm" | "fallback";
  verified: boolean;
  model: string | null;
  fallback_reason: string | null;
}

export interface ScenarioPoint {
  lat: number;
  lng: number;
}

export interface ScenarioLocation {
  lat: number;
  lng: number;
  label?: string;
  polygon?: ScenarioPoint[];
}

export interface ScenarioSummary {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  share_token: string | null;
  rules: RulesRef;
  metrics: Record<string, MetricValue>;
  site_area_m2: number;
  balance: Balance | null;
  location: ScenarioLocation | null;
}

export interface ScenarioDetail extends ScenarioSummary {
  inputs: Inputs;
  result: CalculationResult;
  commentary: AICommentary | null;
}

export interface ShareDetail {
  name: string;
  description: string;
  inputs: Inputs;
  result: CalculationResult;
  commentary: AICommentary | null;
  rules: RulesRef;
}

export interface FormulaSpec {
  id: string;
  label: string;
  expression: string;
  result: { key: string; unit: string; decimals: number };
  inputs: { key: string; symbol: string; unit: string }[];
  depends_on: string[];
  source_ref: string;
  source_note: string | null;
  explanation: string;
}

export interface CoherenceRule {
  id: string;
  engine_key: string;
  label: string;
  enabled: boolean;
  severity: Severity;
  params: Record<string, unknown>;
  message: string;
  remediation: string;
}

export interface ProfileResponse {
  profile_id: string;
  version: string;
  sha256: string;
  label: string;
  source: {
    author: string;
    title: string;
    publisher: string;
    year: number;
    citation_key: string;
    page_citations_verified: boolean;
    note: string | null;
  };
  disclaimer: string;
  norms: {
    green_space: { value: number; unit: string; label: string };
    facilities: { value: number; unit: string; label: string };
  };
  validation: Record<string, { gt?: number | null; ge?: number | null; lt?: number | null; le?: number | null }>;
  units: Record<string, unknown>;
  formulas: FormulaSpec[];
  coherence_rules: CoherenceRule[];
  formula_count: number;
  coherence_rule_count: number;
  ai_configured: boolean;
  ai_provider: string | null;
  ai_model: string | null;
}

export interface UserResponse {
  id: string;
  email: string;
  plan: "free" | "pro";
  created_at: string;
  updated_at: string;
  plan_started_at: string | null;
  plan_expires_at: string | null;
  email_verified: boolean;
}

export interface AdminPaymentSummary {
  id: string;
  user_id: string;
  email: string;
  amount_cents: number;
  currency: string;
  period_end: string | null;
  created_at: string;
}

export interface AdminOverview {
  user_count: number;
  pro_count: number;
  payment_total_cents: number;
  currency: string;
  recent_payments: AdminPaymentSummary[];
}

export interface Payment {
  id: string;
  user_id: string;
  amount_cents: number;
  currency: string;
  period_start: string | null;
  period_end: string | null;
  method: string;
  reference: string;
  note: string;
  created_at: string;
}

export interface ResetTokenResponse {
  token: string;
  expires_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_at: string;
}

export interface AuthResponse {
  user: UserResponse;
  token: AuthTokenResponse;
}

export interface CalculateResponse {
  result: CalculationResult;
}

export interface ExplainResponse {
  result: CalculationResult;
  commentary: AICommentary;
}
