import type { MetricValue } from "../types";
import { metricParts } from "../format";

interface ResultCardProps {
  label: string;
  metric: MetricValue;
  hint?: string;
  onInspect?: () => void;
  emphasis?: boolean;
}

export default function ResultCard({
  label,
  metric,
  hint,
  onInspect,
  emphasis = false,
}: ResultCardProps) {
  const parts = metricParts(metric);
  return (
    <div
      className={`card flex flex-col justify-between p-4 ${
        emphasis ? "border-ink-300 bg-white" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-400">
          {label}
        </p>
        {onInspect ? (
          <button
            type="button"
            className="rounded p-0.5 text-ink-300 transition hover:bg-ink-50 hover:text-ink-700"
            onClick={onInspect}
            aria-label={`Voir la formule de ${label}`}
            title="Voir la formule, l'unité et la source"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </button>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={`num font-display font-semibold leading-none text-ink-900 ${
            emphasis ? "text-4xl" : "text-3xl"
          }`}
        >
          {parts.number}
        </span>
        <span className="rounded bg-ink-50 px-1.5 py-0.5 text-[10px] font-medium text-ink-500">
          {parts.unit}
        </span>
      </div>
      {hint ? <p className="mt-2 text-[11px] leading-snug text-ink-400">{hint}</p> : null}
    </div>
  );
}
