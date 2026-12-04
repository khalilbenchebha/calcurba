import type { Balance } from "../types";
import { formatArea, formatNumber, formatPct } from "../format";

const COLORS = ["#3f6551", "#6f8f7c", "#b07b2c", "#8a6d4b", "#5b7493", "#a9b9cd"];

interface BalanceChartProps {
  balance: Balance;
  floorArea: number;
}

export default function BalanceChart({ balance, floorArea }: BalanceChartProps) {
  const remainder = Math.max(0, balance.remainder_m2);
  const segments = [
    ...balance.categories.map((category, index) => ({
      id: category.id,
      label: category.label,
      area: category.area_m2,
      pct: category.share_pct,
      color: COLORS[index % COLORS.length],
    })),
    ...(remainder > 0
      ? [
          {
            id: "remainder",
            label: "Reste non affecté",
            area: remainder,
            pct: balance.remainder_pct,
            color: "#e2d8c6",
          },
        ]
      : []),
  ];

  const total = balance.site_area_m2 || 1;

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">Bilan foncier</h2>
        <span className="num text-[11px] text-ink-400">
          Site : {formatArea(balance.site_area_m2)}
        </span>
      </div>

      <div className="mt-4 space-y-2">
        <div
          className="flex h-4 w-full overflow-hidden rounded-full border border-paper-300 bg-paper-100"
          role="img"
          aria-label={`Répartition du site : ${segments
            .map((segment) => `${segment.label} ${formatPct(segment.pct)}`)
            .join(", ")}`}
        >
          {segments.map((segment) => (
            <div
              key={segment.id}
              style={{
                width: `${Math.max(0, (segment.area / total) * 100)}%`,
                backgroundColor: segment.color,
              }}
              title={`${segment.label} — ${formatArea(segment.area)}`}
            />
          ))}
        </div>

        <ul className="divide-y divide-paper-200">
          {segments.map((segment) => (
            <li key={segment.id} className="flex items-center gap-3 py-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: segment.color }}
                aria-hidden="true"
              />
              <span className="flex-1 text-xs text-ink-600">{segment.label}</span>
              <span className="num text-xs font-medium text-ink-800">
                {formatArea(segment.area)}
              </span>
              <span className="num w-14 text-right text-[11px] text-ink-400">
                {formatPct(segment.pct)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-paper-200 pt-3 text-[11px] text-ink-500">
        <div>
          <span className="block text-ink-400">Total affecté</span>
          <span className="num font-semibold text-ink-800">
            {formatArea(balance.allocated_total_m2)}
          </span>
        </div>
        <div>
          <span className="block text-ink-400">Reste non affecté</span>
          <span className="num font-semibold text-ink-800">
            {formatArea(balance.remainder_m2)}
          </span>
        </div>
      </div>

      <p className="mt-3 border-t border-paper-200 pt-3 text-[11px] leading-relaxed text-ink-400">
        La surface de plancher (SDP) est de{" "}
        <span className="num font-medium text-ink-700">{formatArea(floorArea)}</span>.
        Elle n'est jamais comptée dans le bilan foncier : seule l'emprise bâtie
        au sol y figure, afin d'éviter les doubles comptages.
      </p>
      <p className="mt-1 text-[10px] text-ink-500">
        Vérification : {formatNumber(balance.remainder_pct, 1)} % du site reste
        non affecté.
      </p>
    </div>
  );
}
