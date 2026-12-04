import type { ScenarioSummary } from "../types";

interface ReportsViewProps {
  scenarios: ScenarioSummary[];
  busy: boolean;
  onExport: (scenarioId: string, extension: "pdf" | "docx") => void;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

export default function ReportsView({
  scenarios,
  busy,
  onExport,
}: ReportsViewProps) {
  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-semibold text-ink-900">Rapports</h1>

      {scenarios.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink-700">Aucun rapport généré pour le moment.</p>
          <p className="mt-1 text-[11px] text-ink-400">
            Les rapports sont créés à partir des scénarios enregistrés.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {scenarios.map((scenario) => (
            <li key={scenario.id} className="card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-ink-900">{scenario.name}</p>
                  <p className="mt-0.5 text-[10px] text-ink-400">
                    Généré le {formatDateTime(scenario.updated_at)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => onExport(scenario.id, "pdf")}
                    disabled={busy}
                  >
                    Exporter PDF
                  </button>
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => onExport(scenario.id, "docx")}
                    disabled={busy}
                  >
                    Exporter DOCX
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
