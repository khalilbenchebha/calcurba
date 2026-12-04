import type { AICommentary } from "../types";

interface AICommentaryPanelProps {
  commentary: AICommentary | null;
  loading: boolean;
  aiConfigured: boolean;
  aiModel?: string | null;
  onGenerate: () => void;
  error?: string | null;
}

export default function AICommentaryPanel({
  commentary,
  loading,
  aiConfigured,
  aiModel,
  onGenerate,
  error,
}: AICommentaryPanelProps) {
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title">Lecture pédagogique</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
            {aiConfigured
              ? `Fournisseur configuré${aiModel ? ` : « ${aiModel} »` : ""}. En cas d'échec, repli déterministe.`
              : "Aucun fournisseur LLM configuré : le repli déterministe est utilisé."}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary text-xs"
          onClick={onGenerate}
          disabled={loading}
        >
          {loading ? (
            <>
              <span className="h-3 w-3 animate-spin rounded-full border border-ink-300 border-t-ink-700" />
              Génération…
            </>
          ) : commentary ? (
            "Regénérer"
          ) : (
            "Générer la lecture"
          )}
        </button>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
          {error}
        </p>
      ) : null}

      {!commentary && !loading ? (
        <div className="mt-4 rounded-lg border border-dashed border-paper-300 bg-paper-50 px-4 py-6 text-center">
          <p className="text-sm text-ink-600">
            Obtenez une synthèse rédigée du programme et du bilan.
          </p>
          <p className="mt-1 text-[11px] text-ink-400">
            Les chiffres sont insérés depuis le moteur ; le modèle ne calcule pas.
          </p>
        </div>
      ) : null}

      {commentary ? (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`chip ${
                commentary.source === "llm"
                  ? "border-moss-500/30 bg-moss-500/10 text-moss-600"
                  : "border-ochre-500/30 bg-ochre-500/10 text-ochre-600"
              }`}
            >
              {commentary.source === "llm"
                ? "Lecture IA vérifiée"
                : "Repli déterministe"}
            </span>
            {commentary.model ? (
              <span className="chip border-paper-300 bg-paper-50 text-ink-500">
                {commentary.model}
              </span>
            ) : null}
            {commentary.verified ? (
              <span className="text-[10px] text-moss-600">
                Nombres et références contrôlés
              </span>
            ) : null}
          </div>

          {commentary.fallback_reason ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
              {commentary.fallback_reason}
            </p>
          ) : null}

          <div className="space-y-3">
            {commentary.sections.map((section) => (
              <section key={section.id}>
                <h3 className="font-display text-sm font-semibold text-ink-800">
                  {section.title}
                </h3>
                <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-ink-600">
                  {section.text}
                </p>
              </section>
            ))}
          </div>

          {commentary.recommendations.length > 0 ? (
            <div className="rounded-lg border border-paper-300 bg-paper-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">
                Pistes de travail
              </p>
              <ul className="mt-2 space-y-2">
                {commentary.recommendations.map((recommendation) => (
                  <li key={`${recommendation.finding_code}-${recommendation.title}`}>
                    <p className="text-xs font-medium text-ink-800">
                      {recommendation.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-ink-500">
                      {recommendation.text}
                    </p>
                    <p className="mt-0.5 font-mono text-[9px] text-ink-500">
                      {recommendation.finding_code}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="border-t border-paper-200 pt-3 text-[10px] leading-relaxed text-ink-500">
            Commentaire non prescriptif. Il ne remplace ni un PLU, ni une étude de
            faisabilité, ni un avis réglementaire.
          </p>
        </div>
      ) : null}
    </div>
  );
}
