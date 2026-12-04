import type { ScenarioSummary } from "../types";

interface ProjectsViewProps {
  scenarios: ScenarioSummary[];
  busy: boolean;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onNew: () => void;
  onOpenMap: (id: string) => void;
  onOpenPlan?: (id: string) => void;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

export default function ProjectsView({
  scenarios,
  busy,
  onLoad,
  onDelete,
  onNew,
  onOpenMap,
  onOpenPlan,
}: ProjectsViewProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="font-display text-xl font-semibold text-ink-900">Mes projets</h1>
        <button type="button" className="btn-secondary text-xs" onClick={onNew} disabled={busy}>
          Nouveau scénario
        </button>
      </div>

      {scenarios.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink-700">Aucun scénario enregistré pour le moment.</p>
          <p className="mt-1 text-[11px] text-ink-400">
            Créez votre premier scénario depuis le calculateur.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {scenarios.map((scenario) => (
            <li key={scenario.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink-900">{scenario.name}</p>
                  {scenario.description ? (
                    <p className="mt-0.5 text-[11px] text-ink-500">{scenario.description}</p>
                  ) : null}
                  <p className="mt-1 text-[10px] text-ink-400">
                    Mis à jour le {formatDateTime(scenario.updated_at)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => onLoad(scenario.id)}
                    disabled={busy}
                  >
                    Charger
                  </button>
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => onOpenMap(scenario.id)}
                    disabled={busy}
                  >
                    Carte
                  </button>
                  {onOpenPlan ? (
                    <button
                      type="button"
                      className="btn-secondary text-xs"
                      onClick={() => onOpenPlan(scenario.id)}
                      disabled={busy}
                    >
                      Plan 2D/CAO
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn-ghost text-xs text-red-700 hover:bg-red-50"
                    onClick={() => onDelete(scenario.id)}
                    disabled={busy}
                  >
                    Supprimer
                  </button>
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {Object.entries(scenario.metrics)
                  .filter(([key]) => ["dwellings_planned", "built_footprint_m2", "balance_remainder_m2"].includes(key))
                  .map(([key, metric]) => (
                    <div key={key} className="rounded-lg border border-paper-300 bg-white/70 px-3 py-2">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-ink-400">
                        {key}
                      </p>
                      <p className="num mt-0.5 text-xs font-semibold text-ink-800">
                        {metric ? metric.value.toLocaleString("fr-FR") : "—"}
                      </p>
                    </div>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
