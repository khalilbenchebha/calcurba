import type { FormulaSpec, FormulaTrace } from "../types";
import { formatMetric } from "../format";
import Modal from "./Modal";

interface FormulaModalProps {
  label: string;
  trace?: FormulaTrace;
  formula?: FormulaSpec;
  onClose: () => void;
}

export default function FormulaModal({
  label,
  trace,
  formula,
  onClose,
}: FormulaModalProps) {
  return (
    <Modal title={`Formule — ${label}`} onClose={onClose}>
      {formula ? (
        <div className="mb-4 rounded-lg border border-paper-300 bg-white p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            Objet
          </p>
          <p className="mt-1 text-sm leading-relaxed text-ink-700">
            {formula.explanation}
          </p>
        </div>
      ) : null}

      <dl className="space-y-4">
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            Expression
          </dt>
          <dd className="mt-1 rounded-lg bg-ink-950 px-3 py-2 font-mono text-xs text-paper-100">
            {trace?.expression ?? formula?.expression ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
            Substitution
          </dt>
          <dd className="num mt-1 rounded-lg border border-paper-300 bg-white px-3 py-2 font-mono text-xs text-ink-700">
            {trace?.substituted ?? "—"}
          </dd>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
              Résultat
            </dt>
            <dd className="num mt-1 text-lg font-semibold text-ink-900">
              {trace ? formatMetric(trace.result) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
              Source
            </dt>
            <dd className="mt-1 text-xs text-ink-600">
              {trace?.source_ref ?? formula?.source_ref ?? "—"}
            </dd>
          </div>
        </div>
        {trace ? (
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-400">
              Identifiant de formule
            </dt>
            <dd className="mt-1 font-mono text-[11px] text-ink-400">
              {trace.formula_id}
            </dd>
          </div>
        ) : null}
      </dl>

      <p className="mt-5 border-t border-paper-300 pt-3 text-[11px] leading-relaxed text-ink-400">
        Le résultat est calculé par le moteur déterministe à partir de cette
        expression et des hypothèses saisies. La couche IA ne produit jamais ce
        nombre.
      </p>
    </Modal>
  );
}
