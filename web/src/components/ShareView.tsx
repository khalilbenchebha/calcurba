import { useEffect, useState } from "react";
import { apiFetch, downloadExport } from "../api";
import type { ShareDetail } from "../types";
import { METRIC_LABELS } from "../format";
import BalanceChart from "./BalanceChart";
import CoherenceList from "./CoherenceList";
import ResultCard from "./ResultCard";

const HERO_KEYS = [
  "dwellings_planned",
  "built_footprint_m2",
  "floor_area_m2",
  "avg_levels",
  "avg_dwelling_area_m2",
  "density_hab_per_ha",
];

export default function ShareView({ token }: { token: string }) {
  const [share, setShare] = useState<ShareDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<ShareDetail>(`/api/share/${token}`)
      .then((payload) => {
        if (active) {
          setShare(payload);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Lien de partage introuvable."
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-ink-500">
        Chargement du scénario partagé…
      </div>
    );
  }

  if (error || !share) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="card max-w-md p-8 text-center">
          <h1 className="font-display text-xl font-semibold text-ink-900">
            Lien indisponible
          </h1>
          <p className="mt-2 text-sm text-ink-500">{error}</p>
          <a className="btn-secondary mt-5" href="/">
            Revenir à la calculatrice
          </a>
        </div>
      </div>
    );
  }

  const result = share.result;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ochre-600">
            Scénario partagé — lecture seule
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink-900">
            {share.name}
          </h1>
          {share.description ? (
            <p className="mt-1 max-w-2xl text-sm text-ink-500">{share.description}</p>
          ) : null}
          <p className="mt-2 text-[11px] text-ink-400">
            Profil {share.rules.profile_id} v{share.rules.version} · empreinte{" "}
            {share.rules.sha256.slice(0, 12)}…
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() =>
              downloadExport(
                `/api/share/${token}/export.pdf`,
                `note-programmation-${share.name}.pdf`
              )
            }
          >
            Export PDF
          </button>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={() =>
              downloadExport(
                `/api/share/${token}/export.docx`,
                `note-programmation-${share.name}.docx`
              )
            }
          >
            Export DOCX
          </button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {HERO_KEYS.map((key, index) => {
          const metric = result.results[key];
          if (!metric) {
            return null;
          }
          return (
            <ResultCard
              key={key}
              label={METRIC_LABELS[key] ?? key}
              metric={metric}
              emphasis={index === 0}
            />
          );
        })}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <BalanceChart
          balance={result.balance}
          floorArea={result.results.floor_area_m2?.value ?? 0}
        />
        <CoherenceList findings={result.findings} />
      </div>

      {share.commentary ? (
        <section className="card mt-4 p-5">
          <h2 className="section-title">Lecture pédagogique</h2>
          <div className="mt-3 space-y-3">
            {share.commentary.sections.map((section) => (
              <div key={section.id}>
                <h3 className="font-display text-sm font-semibold text-ink-800">
                  {section.title}
                </h3>
                <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-ink-600">
                  {section.text}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <footer className="mt-8 border-t border-paper-300 pt-4 text-[11px] leading-relaxed text-ink-400">
        <p>
          {share.result.rules.profile_id} v{share.result.rules.version} — document
          produit par le moteur déterministe. Cette note est pédagogique et ne
          constitue ni un avis réglementaire ni une étude de faisabilité.
        </p>
        <a className="mt-2 inline-block text-ink-600 underline" href="/">
          Ouvrir la calculatrice
        </a>
      </footer>
    </div>
  );
}
