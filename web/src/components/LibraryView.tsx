import type { ProfileResponse } from "../types";

interface LibraryViewProps {
  profile: ProfileResponse | null;
}

export default function LibraryView({ profile }: LibraryViewProps) {
  if (!profile) {
    return (
      <div className="card p-6 text-sm text-ink-600">
        Profil de règles indisponible.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-display text-xl font-semibold text-ink-900">
            Bibliothèque des règles
          </h1>
          <span className="chip border-paper-300 bg-paper-50 text-ink-500">
            {profile.formula_count} formules
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-400">
          {profile.label} — version {profile.version} — SHA-256{" "}
          <span className="font-mono">{profile.sha256}</span>
        </p>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
          {profile.disclaimer}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <h2 className="section-title">Normes en vigueur</h2>
          <dl className="mt-3 space-y-3">
            <div className="flex items-baseline justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-xs text-ink-600">Espaces verts</dt>
              <dd className="num text-sm font-semibold text-ink-900">
                {profile.norms.green_space.value} {profile.norms.green_space.unit} / habitant
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-b border-paper-200 pb-2">
              <dt className="text-xs text-ink-600">Équipements publics</dt>
              <dd className="num text-sm font-semibold text-ink-900">
                {profile.norms.facilities.value} {profile.norms.facilities.unit} / habitant
              </dd>
            </div>
          </dl>
        </div>

        <div className="card p-5">
          <h2 className="section-title">Bornes de validation</h2>
          <ul className="mt-3 space-y-2">
            {Object.entries(profile.validation).map(([key, bound]) => (
              <li
                key={key}
                className="flex items-baseline justify-between gap-2 border-b border-paper-200 pb-2 text-[11px]"
              >
                <span className="font-mono text-ink-600">{key}</span>
                <span className="num text-ink-800">
                  {bound.gt !== null && bound.gt !== undefined
                    ? `> ${bound.gt}`
                    : bound.ge !== null && bound.ge !== undefined
                      ? `≥ ${bound.ge}`
                      : bound.lt !== null && bound.lt !== undefined
                        ? `< ${bound.lt}`
                        : bound.le !== null && bound.le !== undefined
                          ? `≤ ${bound.le}`
                          : "—"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[10px] leading-relaxed text-ink-400">
            {profile.coherence_rule_count} règles de cohérence détectées par le moteur.
          </p>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="section-title">Formules du profil</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[11px]">
            <thead>
              <tr className="border-b border-paper-300 text-ink-500">
                <th className="py-2 pr-4 font-semibold">Identifiant</th>
                <th className="py-2 pr-4 font-semibold">Libellé</th>
                <th className="py-2 pr-4 font-semibold">Expression</th>
                <th className="py-2 font-semibold">Résultat</th>
                <th className="py-2 pr-4 font-semibold">Source</th>
              </tr>
            </thead>
            <tbody>
              {profile.formulas.map((formula) => (
                <tr key={formula.id} className="border-b border-paper-200 last:border-0">
                  <td className="py-2 pr-4 font-mono text-ink-700">{formula.id}</td>
                  <td className="py-2 pr-4 text-ink-800">{formula.label}</td>
                  <td className="py-2 pr-4 font-mono text-ink-600">{formula.expression}</td>
                  <td className="py-2 pr-4 text-ink-800">
                    {formula.result.key} · {formula.result.unit} ·{" "}
                    {formula.result.decimals} déc.
                  </td>
                  <td className="py-2 pr-4 text-ink-600">{formula.source_ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card p-5">
        <h2 className="section-title">Règles de cohérence</h2>
        <ul className="mt-3 space-y-3">
          {profile.coherence_rules.map((rule) => (
            <li key={rule.id} className="rounded-lg border border-paper-300 bg-white/70 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-semibold text-ink-800">{rule.label}</p>
                <span className="chip border-paper-300 bg-paper-50 text-ink-500">
                  {rule.severity}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-600">
                {rule.message}
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-500">
                Remédiation : {rule.remediation}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
