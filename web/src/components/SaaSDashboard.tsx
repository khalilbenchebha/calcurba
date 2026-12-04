import { useState, type FormEvent } from "react";
import type { ScenarioSummary, UserResponse } from "../types";

export interface SaaSDashboardProps {
  user: UserResponse | null;
  scenarios: ScenarioSummary[];
  onNavigate: (section: string) => void;
  onUpgrade: () => void;
  onAskAssistant: () => void;
  onNewProject: () => void;
  onConsultNorms: () => void;
  onGenerateReport: () => void;
  onOpenMap: () => void;
  onOpenCalculator: (metricKey?: string) => void;
  onOpenProjects: () => void;
}

type IconName =
  | "home"
  | "folder"
  | "calc"
  | "book"
  | "bot"
  | "file"
  | "settings"
  | "send"
  | "map"
  | "plus"
  | "chart";

interface QuickCalculator {
  id: string;
  label: string;
  detail: string;
  icon: IconName;
}

const NAV_ITEMS: Array<{ id: string; label: string; icon: IconName }> = [
  { id: "dashboard", label: "Dashboard", icon: "home" },
  { id: "projects", label: "Mes Projets", icon: "folder" },
  { id: "calculateurs", label: "Calculateurs", icon: "calc" },
  { id: "library", label: "Bibliothèque", icon: "book" },
  { id: "assistant", label: "Assistant IA", icon: "bot" },
  { id: "reports", label: "Rapports", icon: "file" },
  { id: "settings", label: "Paramètres", icon: "settings" },
];

const QUICK_CALCULATORS: QuickCalculator[] = [
  { id: "programmation", label: "Programmation urbaine", detail: "COS / CES / Densité", icon: "calc" },
  { id: "besoins", label: "Besoins en logements", detail: "P / TOL / SDP", icon: "calc" },
  { id: "equipements", label: "Équipements publics", detail: "Normes et ventilation", icon: "book" },
  { id: "espaces", label: "Espaces verts", detail: "Norme m²/hab.", icon: "book" },
  { id: "voiries", label: "Voiries et trames", detail: "Manuel / ratio / grille", icon: "map" },
  { id: "autres", label: "Autres affectations", detail: "Surfaces complémentaires", icon: "file" },
  { id: "bilan", label: "Bilan des surfaces", detail: "Emprise / SDP / reste", icon: "file" },
  { id: "densite", label: "Densité résidentielle", detail: "hab/ha / log./ha", icon: "chart" },
  { id: "parking", label: "Stationnement", detail: "Places VL / 2RM / PMR / v?lo", icon: "map" },
  { id: "mixite", label: "Mixit? fonctionnelle", detail: "Logements / bureaux / commerce", icon: "file" },
  { id: "equipements_catalogue", label: "?quipements par type", detail: "Catalogue param?trable", icon: "book" },
  { id: "phasage", label: "Phasage op?rationnel", detail: "Phases / calendrier / cumuls", icon: "chart" },
];

function DashboardIcon({ name }: { name: IconName }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "h-4 w-4",
  };
  switch (name) {
    case "home":
      return <svg {...common}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.8V21h14V9.8" /><path d="M9 21v-6h6v6" /></svg>;
    case "folder":
      return <svg {...common}><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>;
    case "calc":
      return <svg {...common}><rect x="4" y="6" width="16" height="12" rx="2" /><rect x="8" y="9" width="8" height="3" rx="1" /><path d="M8 15.5h2M14 15.5h2" /></svg>;
    case "book":
      return <svg {...common}><path d="M4 19.3 12 5l8 14.3" /><path d="M12 5v14" /></svg>;
    case "bot":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><circle cx="9" cy="10" r="1.4" /><circle cx="15" cy="10" r="1.4" /><path d="M9 14c1.6 1.6 4.4 1.6 6 0" /></svg>;
    case "file":
      return <svg {...common}><path d="M6 2h8l4 4v16H6z" /></svg>;
    case "settings":
      return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" /></svg>;
    case "send":
      return <svg {...common}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4z" /></svg>;
    case "map":
      return <svg {...common}><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" /><circle cx="12" cy="10" r="3" /></svg>;
    case "plus":
      return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>;
    case "chart":
      return <svg {...common}><path d="M3 3v18h18" /><path d="M7 15v-5M12 15V8M17 15v-7" /></svg>;
    default:
      return <svg {...common}><circle cx="12" cy="12" r="9" /></svg>;
  }
}

function StatusBadge({ shared }: { shared: boolean }) {
  const label = shared ? "Partagé" : "Enregistré";
  const tone = shared
    ? "border-moss-500/30 bg-moss-500/10 text-moss-600"
    : "border-ink-300 bg-ink-50 text-ink-500";
  return <span className={`chip border ${tone}`}>{label}</span>;
}

function ProgramDonut({ balance }: { balance?: ScenarioSummary["balance"] }) {
  if (!balance || !balance.categories || balance.categories.length === 0) {
    return (
      <p className="text-[11px] text-ink-500">
        Aucun scénario avec bilan disponible. Créez et enregistrez un scénario dans le calculateur.
      </p>
    );
  }
  const total = balance.site_area_m2 || 0;
  const segments = balance.categories.map((cat) => ({
    id: cat.id,
    label: cat.label,
    pct: Math.round(cat.share_pct * 10) / 10,
    color:
      cat.id === "built_footprint"
        ? "#228B4E"
        : cat.id === "green_space"
          ? "#70A89A"
          : cat.id === "facilities"
            ? "#3B82C4"
            : cat.id === "roads"
              ? "#B07B2C"
              : "#8A6D4B",
  }));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex items-center gap-6">
      <div className="relative h-36 w-36 shrink-0" role="img" aria-label="Répartition du programme">
        <svg viewBox="0 0 120 120" className="h-36 w-36 -rotate-90">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#E9EEF4" strokeWidth="14" />
          {segments.map((segment) => {
            const dash = (segment.pct / 100) * circumference;
            const element = (
              <circle
                key={segment.id}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="14"
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={-offset}
              />
            );
            offset += dash;
            return element;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="num text-lg font-semibold text-ink-900">
            {total.toLocaleString("fr-FR")} m²
          </span>
          <span className="mt-0.5 text-[10px] leading-snug text-ink-400">Surface du site</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2">
        {segments.map((segment) => (
          <li key={segment.id} className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: segment.color }} aria-hidden="true" />
            <span className="flex-1 truncate text-xs text-ink-600">{segment.label}</span>
            <span className="num text-xs font-medium text-ink-800">{segment.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function SaaSDashboard({
  user,
  scenarios,
  onNavigate,
  onUpgrade,
  onAskAssistant,
  onNewProject,
  onConsultNorms,
  onGenerateReport,
  onOpenMap,
  onOpenCalculator,
  onOpenProjects,
}: SaaSDashboardProps) {
  const [query, setQuery] = useState("");
  const handleNav = (section: string) => onNavigate(section);
  const handleAsk = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onAskAssistant();
  };

  const quickActions = [
    { id: "new-project", label: "Nouveau projet", icon: "plus" as IconName, run: () => onNewProject() },
    { id: "calc", label: "Lancer un calcul", icon: "calc" as IconName, run: () => onOpenCalculator() },
    { id: "norms", label: "Consulter les normes", icon: "book" as IconName, run: () => onConsultNorms() },
    { id: "report", label: "Générer un rapport", icon: "file" as IconName, run: () => onGenerateReport() },
    { id: "map", label: "Ouvrir la carte (SIG)", icon: "map" as IconName, run: () => onOpenMap() },
  ];

  const sorted = [...scenarios].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  const recent = sorted.slice(0, 3);
  const latest = sorted[0];

  const q = query.trim().toLowerCase();
  const match = (value: string) => value.toLowerCase().includes(q);
  const filteredScenarios = q ? sorted.filter((s) => match(s.name)) : recent;
  const calculatorMatches = q
    ? QUICK_CALCULATORS.filter((c) => match(c.label) || match(c.detail))
    : [];
  const actionMatches = q ? quickActions.filter((a) => match(a.label)) : [];

  const totalProjects = scenarios.length;
  const totalDwellings = scenarios.reduce((sum, s) => sum + (s.metrics.dwellings_planned?.value ?? 0), 0);
  const avgDensity = totalProjects
    ? scenarios.reduce((sum, s) => sum + (s.metrics.density_hab_per_ha?.value ?? 0), 0) / totalProjects
    : 0;
  const totalSiteArea = scenarios.reduce((sum, s) => sum + (s.site_area_m2 || 0), 0);

  const kpiCards = [
    { id: "projects", label: "Projets", value: String(totalProjects), hint: `${totalProjects} scénario${totalProjects === 1 ? "" : "s"}`, icon: "folder" as IconName, bg: "#E9F5EC", color: "#2EA058" },
    { id: "dwellings", label: "Logements (total)", value: totalDwellings.toLocaleString("fr-FR"), hint: "Somme des scénarios", icon: "calc" as IconName, bg: "#E3F0FA", color: "#3B82C4" },
    { id: "density", label: "Densité moy.", value: avgDensity ? avgDensity.toFixed(1) : "—", hint: "hab./ha", icon: "chart" as IconName, bg: "#F8EDD8", color: "#B07B2C" },
    { id: "area", label: "Surface étudiée", value: totalSiteArea ? `${(totalSiteArea / 10_000).toFixed(2)} ha` : "—", hint: "Total site", icon: "file" as IconName, bg: "#F1E9F7", color: "#7C5CBF" },
  ];

  return (
    <div className="flex min-h-screen bg-[#F6F8FA] text-ink-900">
      <aside className="w-full shrink-0 border-b border-white/10 bg-[#0A2232] lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:flex-col">
        <div className="flex h-full flex-col gap-6 px-5 py-6">
          <div className="flex items-baseline gap-2 px-1">
            <span className="font-display text-lg font-semibold tracking-tight text-white">
              Calculatrice de l'Urbaniste
            </span>
            <span className="hidden text-[10px] uppercase tracking-[0.16em] text-white/60 sm:inline">
              Zucchelli · 1983
            </span>
          </div>
          <nav className="flex flex-1 flex-col gap-1" aria-label="Navigation principale">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                  item.id === "dashboard" ? "bg-[#2E8B57] text-white" : "text-white/80 hover:bg-white/10"
                }`}
                onClick={() => handleNav(item.id)}
              >
                <DashboardIcon name={item.icon} />
                <span className="flex-1">{item.label}</span>
                {item.id === "calculateurs" ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-white/70"><path d="m9 18 6-6-6-6" /></svg>
                ) : null}
              </button>
            ))}
          </nav>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <p className="text-sm font-semibold text-white">{user?.plan === "pro" ? "Plan Pro actif" : "Version Pro"}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/70">
              {user?.plan === "pro" ? "Fonctionnalités avancées, exports et assistance prioritaire inclus." : "Fonctionnalités avancées, export et assistance prioritaire."}
            </p>
            {user?.plan === "pro" ? (
              <p className="mt-3 inline-flex rounded-full bg-[#2E8B57]/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8FD3A8]">Abonnement actif</p>
            ) : (
              <button type="button" className="mt-3 w-full rounded-lg bg-[#2E8B57] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#2EA058]" onClick={onUpgrade}>Mettre à niveau</button>
            )}
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#E2D8C6]/80 bg-[#F6F8FA]/90 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="relative w-full max-w-md">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400"><DashboardIcon name="calc" /></span>
              <input
                className="field w-full rounded-full py-2 pl-9 pr-3"
                placeholder="Rechercher un projet, un calcul, une norme..."
                aria-label="Rechercher un projet, un calcul, une norme"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {q ? (
                <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-80 overflow-auto rounded-xl border border-paper-300 bg-white p-2 shadow-card">
                  {filteredScenarios.length === 0 && calculatorMatches.length === 0 && actionMatches.length === 0 ? (
                    <p className="px-2 py-2 text-[11px] text-ink-500">Aucun résultat pour “{query.trim()}”.</p>
                  ) : null}
                  {filteredScenarios.length > 0 ? (
                    <div className="mb-1">
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">Projets</p>
                      {filteredScenarios.slice(0, 5).map((s) => (
                        <button key={s.id} type="button" className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-xs text-ink-700 hover:bg-paper-100" onClick={() => { onOpenProjects(); setQuery(""); }}>
                          <span className="truncate">{s.name}</span>
                          <span className="ml-2 text-[10px] text-ink-400">{s.updated_at.slice(0, 10)}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {calculatorMatches.length > 0 ? (
                    <div className="mb-1">
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">Calculateurs</p>
                      {calculatorMatches.slice(0, 5).map((c) => (
                        <button key={c.id} type="button" className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-xs text-ink-700 hover:bg-paper-100" onClick={() => { onOpenCalculator(c.id); setQuery(""); }}>
                          <span>{c.label}</span>
                          <span className="ml-2 text-[10px] text-ink-400">{c.detail}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {actionMatches.length > 0 ? (
                    <div>
                      <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-400">Actions</p>
                      {actionMatches.slice(0, 4).map((a) => (
                        <button key={a.id} type="button" className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs text-ink-700 hover:bg-paper-100" onClick={() => { a.run(); setQuery(""); }}>
                          <DashboardIcon name={a.icon} />
                          <span>{a.label}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="flex items-center gap-3">
              <button type="button" className="rounded-full border border-paper-300 bg-white p-2 text-ink-600 transition hover:bg-paper-50" aria-label="Notifications">?</button>
              <div className="flex items-center gap-2 rounded-full border border-paper-300 bg-white px-3 py-1.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2E8B57] text-[10px] font-semibold uppercase text-white">{(user?.email ?? "a").charAt(0)}</span>
                <span className="max-w-[150px] truncate text-xs font-medium text-ink-800">{user?.email ?? "Mode anonyme"}</span>
                {user ? (
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] ${user.plan === "pro" ? "bg-[#2E8B57]/15 text-[#2E8B57]" : "bg-paper-200 text-ink-500"}`}>{user.plan}</span>
                ) : null}
              </div>
            </div>
          </div>
        </header>
        <main className="flex-1 px-4 py-5 sm:px-6">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 space-y-4">
              <section className="card relative overflow-hidden p-0">
                <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(to bottom right, #0A2232, #123C52, #1B4A5B)" }} aria-hidden="true" />
                <div className="relative p-6 sm:p-8">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9FC5D8]">Tableau de bord</p>
                  <h1 className="mt-2 font-display text-2xl font-semibold text-white sm:text-3xl">Bienvenue sur Calculatrice de l'Urbaniste</h1>
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">La plateforme professionnelle de calcul, de programmation et d'analyse urbaine.</p>
                </div>
              </section>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {kpiCards.map((kpi) => (
                  <div key={kpi.id} className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-400">{kpi.label}</p>
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: kpi.bg, color: kpi.color }}><DashboardIcon name={kpi.icon} /></span>
                    </div>
                    <div className="mt-3 flex items-baseline gap-x-2">
                      <span className="num font-display text-3xl font-semibold leading-none text-ink-900">{kpi.value}</span>
                      <span className="text-[11px] text-ink-500">{kpi.hint}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <section className="card p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="section-title">Mes projets récents</h2>
                    <button type="button" className="btn-ghost text-xs" onClick={onOpenProjects}>Voir tous →</button>
                  </div>
                  {filteredScenarios.length === 0 ? (
                    <p className="mt-3 text-[11px] text-ink-500">{q ? `Aucun projet trouvé pour “${query.trim()}”.` : "Aucun scénario enregistré. Créez-en un depuis le calculateur."}</p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {filteredScenarios.map((scenario) => (
                        <li key={scenario.id} className="flex items-center gap-3 rounded-lg border border-paper-300 bg-white/70 p-3">
                          <div className="h-12 w-16 shrink-0 rounded-md bg-ink-900/80" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-ink-800">{scenario.name}</p>
                            <p className="mt-0.5 text-[10px] text-ink-400">{new Date(scenario.updated_at).toLocaleDateString("fr-FR", { dateStyle: "medium" })}</p>
                          </div>
                          <StatusBadge shared={!!scenario.share_token} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section className="card p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="section-title">Répartition du programme</h2>
                    {latest ? <span className="num text-[11px] text-ink-400">{latest.name}</span> : null}
                  </div>
                  <div className="mt-4">
                    <ProgramDonut balance={latest?.balance} />
                  </div>
                </section>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {quickActions.map((action) => (
                  <button key={action.id} type="button" className="card flex items-center gap-3 p-4 text-left" onClick={action.run}>
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F8F4EC] text-ink-700"><DashboardIcon name={action.icon} /></span>
                    <span className="text-[11px] font-medium text-ink-600">{action.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0 space-y-4">
              <section className="card p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink-900 text-white"><DashboardIcon name="bot" /></span>
                  <div className="min-w-0 flex-1">
                    <h2 className="section-title">Assistant IA Urbanisme</h2>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink-400">Posez une question, interprétez un résultat ou demandez une recommandation.</p>
                    <form className="mt-3 flex items-center gap-2" onSubmit={handleAsk}>
                      <input className="field flex-1" placeholder="Ex. : Comment dimensionner les équipements ?" aria-label="Question de l'assistant IA" />
                      <button type="submit" className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2E8B57] text-white transition hover:bg-[#2EA058]" aria-label="Envoyer"><DashboardIcon name="send" /></button>
                    </form>
                  </div>
                </div>
              </section>
              <section className="card p-5">
                <h2 className="section-title">Calculateurs rapides</h2>
                <ul className="mt-3 divide-y divide-paper-200">
                  {QUICK_CALCULATORS.map((calculator) => (
                    <li key={calculator.id}>
                      <button type="button" className="flex w-full items-center gap-3 py-2.5 text-left" onClick={() => onOpenCalculator(calculator.id)}>
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-paper-300 bg-white text-ink-600"><DashboardIcon name={calculator.icon} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-ink-800">{calculator.label}</span>
                          <span className="block text-[10px] text-ink-400">{calculator.detail}</span>
                        </span>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-ink-300"><path d="m9 18 6-6-6-6" /></svg>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}