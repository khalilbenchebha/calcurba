import type { Finding, Severity } from "../types";

const STYLES: Record<Severity, { label: string; box: string; dot: string }> = {
  error: {
    label: "Erreur",
    box: "border-red-200 bg-red-50/70",
    dot: "bg-red-500",
  },
  warning: {
    label: "Avertissement",
    box: "border-amber-200 bg-amber-50/70",
    dot: "bg-amber-500",
  },
  info: {
    label: "Information",
    box: "border-sky-200 bg-sky-50/60",
    dot: "bg-sky-500",
  },
};

export default function CoherenceList({ findings }: { findings: Finding[] }) {
  return (
    <div className="card p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="section-title">Cohérence</h2>
        <span className="chip border-paper-300 bg-paper-50 text-ink-500">
          {findings.length} alerte{findings.length > 1 ? "s" : ""}
        </span>
      </div>

      {findings.length === 0 ? (
        <div className="mt-4 rounded-lg border border-moss-500/20 bg-moss-500/5 px-4 py-5 text-center">
          <p className="text-sm font-medium text-moss-600">
            Aucune alerte déclenchée
          </p>
          <p className="mt-1 text-[11px] text-ink-500">
            Les seuils de cohérence du profil actif sont respectés.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {findings.map((finding) => {
            const style = STYLES[finding.severity];
            return (
              <li
                key={finding.code}
                className={`rounded-lg border px-3 py-2.5 ${style.box}`}
              >
                <div className="flex items-start gap-2">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${style.dot}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-semibold text-ink-800">
                        {finding.title}
                      </p>
                      <span className="text-[10px] uppercase tracking-wide text-ink-400">
                        {style.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-600">
                      {finding.message}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                      <span className="font-medium text-ink-500">Piste :</span>{" "}
                      {finding.remediation}
                    </p>
                    <p className="mt-1 font-mono text-[9px] text-ink-500">
                      règle {finding.rule_ref}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
