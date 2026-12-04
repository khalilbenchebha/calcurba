import type { FormulaSpec, MetricValue } from "./types";

export const METRIC_LABELS: Record<string, string> = {
  dwellings_exact: "Logements exacts",
  dwellings_planned: "Logements du programme",
  built_footprint_m2: "Emprise bâtie",
  floor_area_m2: "Surface de plancher (SDP)",
  avg_levels: "Niveaux moyens",
  avg_dwelling_area_m2: "Surface moyenne par logement",
  density_hab_per_ha: "Densité",
  dwellings_per_ha: "Logements par hectare",
  floor_area_per_inhabitant_m2: "SDP par habitant",
  green_required_m2: "Espaces verts requis",
  green_allocated_m2: "Espaces verts affectés",
  green_actual_m2_per_inhabitant: "Espaces verts réels",
  facilities_required_m2: "Équipements requis",
  facilities_allocated_m2: "Équipements affectés",
  facilities_actual_m2_per_inhabitant: "Équipements réels",
  roads_m2: "Voirie",
  other_allocated_m2: "Autres affectations",
  allocated_total_m2: "Total affecté",
  balance_remainder_m2: "Reste non affecté",
  balance_remainder_pct: "Part non affectée",
  balance_over_m2: "Dépassement",
};

export const METRIC_ORDER = [
  "dwellings_planned",
  "built_footprint_m2",
  "floor_area_m2",
  "avg_levels",
  "avg_dwelling_area_m2",
  "density_hab_per_ha",
  "dwellings_per_ha",
  "floor_area_per_inhabitant_m2",
];

export function decimalsForUnit(unit: string): number {
  switch (unit) {
    case "m2":
    case "habitants":
    case "logements":
    case "hab/ha":
      return 0;
    case "m2/habitant":
    case "m2/logement":
    case "logements/ha":
    case "%":
      return 1;
    case "niveaux":
      return 2;
    case "ratio":
      return 3;
    default:
      return 2;
  }
}

export function formatNumber(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatMetric(metric: MetricValue): string {
  const decimals = decimalsForUnit(metric.unit);
  return `${formatNumber(metric.value, decimals)} ${unitLabel(metric.unit)}`.trim();
}

export function metricParts(metric: MetricValue): { number: string; unit: string } {
  return {
    number: formatNumber(metric.value, decimalsForUnit(metric.unit)),
    unit: unitLabel(metric.unit),
  };
}

export function unitLabel(unit: string): string {
  switch (unit) {
    case "m2":
      return "m²";
    case "m2/habitant":
      return "m²/hab.";
    case "m2/logement":
      return "m²/log.";
    case "hab/ha":
      return "hab/ha";
    case "logements/ha":
      return "log./ha";
    case "logements":
      return "logements";
    case "habitants":
      return "habitants";
    case "niveaux":
      return "niveaux";
    case "%":
      return "%";
    case "ratio":
      return "";
    default:
      return unit;
  }
}

export function metricLabel(
  key: string,
  formulas: FormulaSpec[] = []
): string {
  if (METRIC_LABELS[key]) {
    return METRIC_LABELS[key];
  }
  const formula = formulas.find((item) => item.id === key);
  return formula?.label ?? key;
}

export function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatArea(value: number): string {
  return `${formatNumber(value, 0)} m²`;
}

export function formatPct(value: number, decimals = 1): string {
  return `${formatNumber(value, decimals)} %`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
