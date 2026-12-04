import type { ScenarioSummary } from "../types";
import { METRIC_LABELS, formatMetric } from "../format";

const COMPARE_KEYS = [
  "dwellings_planned",
  "built_footprint_m2",
  "floor_area_m2",
  "avg_levels",
  "density_hab_per_ha",
  "allocated_total_m2",
  "balance_remainder_m2",
];

interface ScenarioCompareProps {
  scenarios: ScenarioSummary[];
  onRemove: (id: string) => void;
  onClose: () => void;
}

export default function ScenarioCompare({
  scenarios,
  onRemove,
  onClose,
}: ScenarioCompareProps) {
  if (scenarios.length === 0) {
    return null;
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-paper-200 px-5 py-3">
        <div>
          <h2 className="section-title">Comparaison de scénarios</h2>
          <p className="mt-1 text-[11px] text-ink-400">
            {scenarios.length} scénario{scenarios.length > 1 ? "s" : ""} sélectionné
            {scenarios.length > 1 ? "s" : ""} — les valeurs restent calculées par le
            moteur.
          </p>
        </div>
        <button type="button" className="btn-ghost text-xs" onClick={onClose}>
          Masquer
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left">
          <thead>
            <tr className="bg-paper-50 text-[10px] uppercase tracking-wide text-ink-400">
              <th className="px-5 py-2 font-medium">Indicateur</th>
              {scenarios.map((scenario) => (
                <th key={scenario.id} className="px-3 py-2 font-medium">
                  <span className="block max-w-[180px] truncate text-ink-700">
                    {scenario.name}
                  </span>
                  <button
                    type="button"
                    className="mt-0.5 text-[9px] font-normal text-ink-500 hover:text-red-500"
                    onClick={() => onRemove(scenario.id)}
                  >
                    Retirer
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-paper-200">
            {COMPARE_KEYS.map((key) => (
              <tr key={key}>
                <th className="px-5 py-2 text-[11px] font-medium text-ink-500">
                  {METRIC_LABELS[key] ?? key}
                </th>
                {scenarios.map((scenario) => {
                  const metric = scenario.metrics[key];
                  return (
                    <td
                      key={scenario.id}
                      className="num px-3 py-2 text-xs text-ink-800"
                    >
                      {metric ? formatMetric(metric) : "—"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
