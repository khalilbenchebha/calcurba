import { useState, type ReactElement } from "react";
import { apiFetch } from "../api";
import type { CalculationResult, Inputs } from "../types";
import { formatNumber } from "../format";

interface Props {
  globalInputs: Inputs;
  onApplyToGlobal: (patch: Partial<Inputs>) => void;
  onOpenGlobal: () => void;
  activeCalculator?: string | null;
  onSelectCalculator: (id: string | null) => void;
}

type CalcId =
  | "logements"
  | "capacite"
  | "espaces_verts"
  | "equipements"
  | "voiries"
  | "autres"
  | "bilan"
  | "densite"
  | "parking"
  | "phasage"
  | "mixite"
  | "equipements_catalogue";

interface CalcResult {
  result: CalculationResult | null;
  error: string | null;
  loading: boolean;
}

const EMPTY: CalcResult = { result: null, error: null, loading: false };

function mergeInputs(base: Partial<Inputs>, patch: Partial<Inputs>): Partial<Inputs> {
  const bAlloc = (base.allocations ?? {}) as Partial<Inputs["allocations"]>;
  const pAlloc = (patch.allocations ?? {}) as Partial<Inputs["allocations"]>;
  return {
    ...base,
    ...patch,
    allocations: {
      ...(bAlloc as Inputs["allocations"]),
      ...(pAlloc as Inputs["allocations"]),
      green_space: { ...(bAlloc.green_space ?? {}), ...(pAlloc.green_space ?? {}) } as Inputs["allocations"]["green_space"],
      facilities: { ...(bAlloc.facilities ?? {}), ...(pAlloc.facilities ?? {}) } as Inputs["allocations"]["facilities"],
      roads: { ...(bAlloc.roads ?? {}), ...(pAlloc.roads ?? {}) } as Inputs["allocations"]["roads"],
      other: { ...(bAlloc.other ?? {}), ...(pAlloc.other ?? {}) } as Inputs["allocations"]["other"],
    },
    parking: { ...(base.parking ?? {}), ...(patch.parking ?? {}) } as Inputs["parking"],
    phasing: patch.phasing ?? base.phasing,
  };
}

function mergeFull(base: Inputs, patch: Partial<Inputs>): Inputs {
  return mergeInputs(base, patch) as Inputs;
}

function Num({ label, value, onChange, unit, step = 1, min = 0 }: { label: string; value: number; onChange: (v: number) => void; unit?: string; step?: number; min?: number }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <div className="flex items-center gap-2">
        <input
          className="field"
          type="number"
          value={Number.isFinite(value) ? value : 0}
          step={step}
          min={min}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {unit ? <span className="text-[11px] text-ink-400">{unit}</span> : null}
      </div>
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-paper-300 bg-white/70 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wide text-ink-400">{label}</p>
      <p className="num mt-0.5 text-sm font-semibold text-ink-900">{value}</p>
    </div>
  );
}

const ALIASES: Record<string, CalcId> = {
  parking: "parking",
  phasage: "phasage",
  mixite: "mixite",
  equipements_catalogue: "equipements_catalogue",
  programmation: "capacite",
  besoins: "logements",
  espaces: "espaces_verts",
  logements: "logements",
  capacite: "capacite",
  espaces_verts: "espaces_verts",
  equipements: "equipements",
  voiries: "voiries",
  autres: "autres",
  bilan: "bilan",
  densite: "densite",
};

export default function CalculatorsView({ globalInputs, onApplyToGlobal, onOpenGlobal, activeCalculator, onSelectCalculator }: Props) {
  const [local, setLocal] = useState<Record<CalcId, Partial<Inputs>>>({
    logements: { population: globalInputs.population, tol: globalInputs.tol },
    capacite: { site_area_m2: globalInputs.site_area_m2, cos: globalInputs.cos, ces: globalInputs.ces },
    espaces_verts: {
      population: globalInputs.population,
      green_m2_per_inhabitant: globalInputs.green_m2_per_inhabitant,
      allocations: { green_space: { ...globalInputs.allocations.green_space } } as Inputs["allocations"],
    },
    equipements: {
      population: globalInputs.population,
      facilities_m2_per_inhabitant: globalInputs.facilities_m2_per_inhabitant,
      allocations: { facilities: { ...globalInputs.allocations.facilities } } as Inputs["allocations"],
    },
    voiries: {
      site_area_m2: globalInputs.site_area_m2,
      allocations: { roads: { ...globalInputs.allocations.roads } } as Inputs["allocations"],
    },
    autres: {
      site_area_m2: globalInputs.site_area_m2,
      allocations: { other: { ...globalInputs.allocations.other } } as Inputs["allocations"],
    },
    bilan: {
      site_area_m2: globalInputs.site_area_m2,
      cos: globalInputs.cos,
      ces: globalInputs.ces,
      population: globalInputs.population,
      tol: globalInputs.tol,
    },
    densite: { population: globalInputs.population, site_area_m2: globalInputs.site_area_m2, tol: globalInputs.tol },
    parking: { parking: globalInputs.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5 } },
    phasage: { phasing: globalInputs.phasing ?? { enabled: true, phases: [{ name: "Phase 1", share_pct: 50, duration_months: 12 }, { name: "Phase 2", share_pct: 50, duration_months: 12 }] } },
    mixite: { functional_mix: globalInputs.functional_mix ?? { enabled: true, uses: [ {id:"housing", label:"Logements", share_pct:70, m2_per_housing_unit:80, jobs_per_100m2:0}, {id:"offices", label:"Bureaux", share_pct:10, m2_per_housing_unit:null, jobs_per_100m2:4}, {id:"commerce", label:"Commerce", share_pct:10, m2_per_housing_unit:null, jobs_per_100m2:3}, {id:"equipements", label:"?quipements", share_pct:10, m2_per_housing_unit:null, jobs_per_100m2:2} ] } },
    equipements_catalogue: { facility_catalog: globalInputs.facility_catalog ?? { enabled: true, items: [ {id:"ecole", label:"?cole", m2_per_inhabitant:0, fixed_m2:0}, {id:"sante", label:"Sant?", m2_per_inhabitant:0, fixed_m2:0}, {id:"sport", label:"Sport", m2_per_inhabitant:0, fixed_m2:0}, {id:"culture", label:"Culture", m2_per_inhabitant:0, fixed_m2:0} ] } },
  });
  const [results, setResults] = useState<Record<CalcId, CalcResult>>({
    logements: EMPTY, capacite: EMPTY, espaces_verts: EMPTY, equipements: EMPTY, voiries: EMPTY, autres: EMPTY, bilan: EMPTY, densite: EMPTY, parking: EMPTY, phasage: EMPTY, mixite: EMPTY, equipements_catalogue: EMPTY,
  });

  const patchLocal = (id: CalcId, patch: Partial<Inputs>) => {
    setLocal((prev) => ({ ...prev, [id]: mergeInputs(prev[id] as Inputs, patch as Inputs) }));
  };

  const run = async (id: CalcId) => {
    setResults((prev) => ({ ...prev, [id]: { ...prev[id], loading: true, error: null } }));
    try {
      const merged = mergeFull(globalInputs, local[id]);
      const payload = await apiFetch<{ result: CalculationResult }>("/api/calculate", {
        method: "POST",
        body: JSON.stringify({ inputs: merged }),
      });
      setResults((prev) => ({ ...prev, [id]: { result: payload.result, error: null, loading: false } }));
    } catch (e) {
      setResults((prev) => ({ ...prev, [id]: { result: null, error: e instanceof Error ? e.message : "Calcul impossible.", loading: false } }));
    }
  };

  const apply = (id: CalcId) => {
    onApplyToGlobal(local[id]);
  };

  const cards: Array<{ id: CalcId; title: string; desc: string; fields: ReactElement; metrics: (r: CalculationResult) => ReactElement }> = [
    {
      id: "logements",
      title: "Besoins en logements",
      desc: "Population et taille moyenne des ménages.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Population" value={local.logements.population ?? globalInputs.population} unit="hab." onChange={(v) => patchLocal("logements", { population: v })} />
          <Num label="TOL" value={local.logements.tol ?? globalInputs.tol} unit="hab./log." step={0.1} min={0.1} onChange={(v) => patchLocal("logements", { tol: v })} />
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-2">
          <Metric label="Logements exacts" value={formatNumber(r.results.dwellings_exact.value, 2)} />
          <Metric label="Logements planifiés" value={formatNumber(r.results.dwellings_planned.value, 0)} />
        </div>
      ),
    },
    {
      id: "capacite",
      title: "Capacité foncière (COS/CES)",
      desc: "Emprise, surface de plancher et niveaux moyens.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Surface site" value={local.capacite.site_area_m2 ?? globalInputs.site_area_m2} unit="m²" step={100} onChange={(v) => patchLocal("capacite", { site_area_m2: v })} />
          <Num label="COS" value={local.capacite.cos ?? globalInputs.cos} step={0.05} onChange={(v) => patchLocal("capacite", { cos: v })} />
          <Num label="CES" value={local.capacite.ces ?? globalInputs.ces} step={0.01} min={0.01} onChange={(v) => patchLocal("capacite", { ces: v })} />
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-3">
          <Metric label="Emprise bâtie" value={`${formatNumber(r.results.built_footprint_m2.value, 0)} m²`} />
          <Metric label="SDP" value={`${formatNumber(r.results.floor_area_m2.value, 0)} m²`} />
          <Metric label="Niveaux moy." value={formatNumber(r.results.avg_levels.value, 2)} />
        </div>
      ),
    },
    {
      id: "espaces_verts",
      title: "Espaces verts",
      desc: "Besoin normatif et surface affectée.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Population" value={local.espaces_verts.population ?? globalInputs.population} unit="hab." onChange={(v) => patchLocal("espaces_verts", { population: v })} />
          <Num label="Norme EV" value={local.espaces_verts.green_m2_per_inhabitant ?? 10} unit="m²/hab." step={0.5} onChange={(v) => patchLocal("espaces_verts", { green_m2_per_inhabitant: v })} />
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-2">
          <Metric label="EV requis" value={`${formatNumber(r.results.green_required_m2.value, 0)} m²`} />
          <Metric label="EV affectés" value={`${formatNumber(r.results.green_allocated_m2.value, 0)} m²`} />
        </div>
      ),
    },
    {
      id: "equipements",
      title: "Équipements publics",
      desc: "Besoin normatif et surface affectée.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Population" value={local.equipements.population ?? globalInputs.population} unit="hab." onChange={(v) => patchLocal("equipements", { population: v })} />
          <Num label="Norme équipements" value={local.equipements.facilities_m2_per_inhabitant ?? 3} unit="m²/hab." step={0.5} onChange={(v) => patchLocal("equipements", { facilities_m2_per_inhabitant: v })} />
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-2">
          <Metric label="Équipements requis" value={`${formatNumber(r.results.facilities_required_m2.value, 0)} m²`} />
          <Metric label="Équipements affectés" value={`${formatNumber(r.results.facilities_allocated_m2.value, 0)} m²`} />
        </div>
      ),
    },
    {
      id: "voiries",
      title: "Voiries et réseaux",
      desc: "Surface de voirie selon le mode choisi.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Surface site" value={local.voiries.site_area_m2 ?? globalInputs.site_area_m2} unit="m²" step={100} onChange={(v) => patchLocal("voiries", { site_area_m2: v })} />
          <Num label="Voirie manuelle" value={local.voiries.allocations?.roads?.manual_m2 ?? globalInputs.allocations.roads.manual_m2 ?? 0} unit="m²" step={100} onChange={(v) => patchLocal("voiries", { allocations: { ...globalInputs.allocations, roads: { ...globalInputs.allocations.roads, mode: "manual", manual_m2: v } } })} />
        </div>
      ),
      metrics: (r) => <div className="grid gap-2"><Metric label="Voirie" value={`${formatNumber(r.results.roads_m2.value, 0)} m²`} /></div>,
    },
    {
      id: "autres",
      title: "Autres affectations",
      desc: "Affectations complémentaires hors catégories standard.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Surface site" value={local.autres.site_area_m2 ?? globalInputs.site_area_m2} unit="m²" step={100} onChange={(v) => patchLocal("autres", { site_area_m2: v })} />
          <label className="flex items-center gap-2 text-[11px] text-ink-600">
            <input type="checkbox" checked={local.autres.allocations?.other?.enabled ?? globalInputs.allocations.other.enabled} onChange={(e) => patchLocal("autres", { allocations: { ...globalInputs.allocations, other: { ...globalInputs.allocations.other, enabled: e.target.checked } } })} />
            Activer les autres affectations
          </label>
        </div>
      ),
      metrics: (r) => <div className="grid gap-2"><Metric label="Autres affectés" value={`${formatNumber(r.results.other_allocated_m2.value, 0)} m²`} /></div>,
    },
    {
      id: "bilan",
      title: "Bilan des surfaces",
      desc: "Vérifie le solde entre site et affectations.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Surface site" value={local.bilan.site_area_m2 ?? globalInputs.site_area_m2} unit="m²" step={100} onChange={(v) => patchLocal("bilan", { site_area_m2: v })} />
          <Num label="Population" value={local.bilan.population ?? globalInputs.population} unit="hab." onChange={(v) => patchLocal("bilan", { population: v })} />
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-3">
          <Metric label="Total affecté" value={`${formatNumber(r.results.allocated_total_m2.value, 0)} m²`} />
          <Metric label="Reste" value={`${formatNumber(r.results.balance_remainder_m2.value, 0)} m²`} />
          <Metric label="Dépassement" value={`${formatNumber(r.results.balance_over_m2.value, 0)} m²`} />
        </div>
      ),
    },
    {
      id: "densite",
      title: "Densité résidentielle",
      desc: "Densité d'habitants et de logements à l'hectare.",
      fields: (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Population" value={local.densite.population ?? globalInputs.population} unit="hab." onChange={(v) => patchLocal("densite", { population: v })} />
          <Num label="Surface site" value={local.densite.site_area_m2 ?? globalInputs.site_area_m2} unit="m²" step={100} onChange={(v) => patchLocal("densite", { site_area_m2: v })} />
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-2">
          <Metric label="Densité" value={`${formatNumber(r.results.density_hab_per_ha.value, 1)} hab./ha`} />
          <Metric label="Logements/ha" value={`${formatNumber(r.results.dwellings_per_ha.value, 1)} log./ha`} />
        </div>
      ),
    },

    {
      id: "parking",
      title: "Stationnement (parking)",
      desc: "Besoins en places et surfaces de stationnement.",
      fields: (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Num label="Places VL / logement" value={local.parking.parking?.spaces_per_dwelling ?? 1} step={0.1} onChange={(v) => patchLocal("parking", { parking: { ...(local.parking.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5, categories: [] }), enabled: true, spaces_per_dwelling: v } })} />
            <Num label="Places VL / 100 m? SDP" value={local.parking.parking?.spaces_per_100m2_floor ?? 0} step={0.1} onChange={(v) => patchLocal("parking", { parking: { ...(local.parking.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5, categories: [] }), enabled: true, spaces_per_100m2_floor: v } })} />
            <Num label="Ratio 2RM / place VL" value={local.parking.parking?.moto_ratio ?? 0.1} step={0.05} onChange={(v) => patchLocal("parking", { parking: { ...(local.parking.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5, categories: [] }), enabled: true, moto_ratio: v } })} />
            <Num label="Ratio PMR / place VL" value={local.parking.parking?.pmr_ratio ?? 0.05} step={0.01} onChange={(v) => patchLocal("parking", { parking: { ...(local.parking.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5, categories: [] }), enabled: true, pmr_ratio: v } })} />
            <Num label="Places v?lo / logement" value={local.parking.parking?.bike_spaces_per_dwelling ?? 0.5} step={0.1} onChange={(v) => patchLocal("parking", { parking: { ...(local.parking.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5, categories: [] }), enabled: true, bike_spaces_per_dwelling: v } })} />
            <Num label="Surface / place VL" value={local.parking.parking?.area_m2_per_car_space ?? 25} unit="m?" step={1} onChange={(v) => patchLocal("parking", { parking: { ...(local.parking.parking ?? { enabled: true, spaces_per_dwelling: 1, spaces_per_100m2_floor: 0, moto_ratio: 0.1, pmr_ratio: 0.05, bike_spaces_per_dwelling: 0.5, area_m2_per_car_space: 25, area_m2_per_moto_space: 3, area_m2_per_bike_space: 1.5, categories: [] }), enabled: true, area_m2_per_car_space: v } })} />
          </div>
          <div className="border-t border-paper-200 pt-2">
            <p className="field-label mb-2">Types additionnels (administratif / commercial / etc.)</p>
            {(local.parking.parking?.categories ?? []).map((cat, idx) => (
              <div key={idx} className="mb-2 grid gap-2 sm:grid-cols-3">
                <label className="block"><span className="field-label">Type</span><input className="field" value={cat.label} onChange={(e)=>{ const cats=[...(local.parking.parking?.categories ?? [])]; cats[idx]={...cat,label:e.target.value}; patchLocal("parking",{parking:{...(local.parking.parking ?? { enabled:true, spaces_per_dwelling:1, spaces_per_100m2_floor:0, moto_ratio:0.1, pmr_ratio:0.05, bike_spaces_per_dwelling:0.5, area_m2_per_car_space:25, area_m2_per_moto_space:3, area_m2_per_bike_space:1.5, categories:[] }), enabled:true, categories:cats}}); }} /></label>
                <Num label="Places / unit?" value={cat.spaces_per_unit} step={0.1} onChange={(v)=>{ const cats=[...(local.parking.parking?.categories ?? [])]; cats[idx]={...cat,spaces_per_unit:v}; patchLocal("parking",{parking:{...(local.parking.parking ?? { enabled:true, spaces_per_dwelling:1, spaces_per_100m2_floor:0, moto_ratio:0.1, pmr_ratio:0.05, bike_spaces_per_dwelling:0.5, area_m2_per_car_space:25, area_m2_per_moto_space:3, area_m2_per_bike_space:1.5, categories:[] }), enabled:true, categories:cats}}); }} />
                <Num label="Nb unit?s (log./100m?)" value={cat.unit_count} step={1} onChange={(v)=>{ const cats=[...(local.parking.parking?.categories ?? [])]; cats[idx]={...cat,unit_count:v}; patchLocal("parking",{parking:{...(local.parking.parking ?? { enabled:true, spaces_per_dwelling:1, spaces_per_100m2_floor:0, moto_ratio:0.1, pmr_ratio:0.05, bike_spaces_per_dwelling:0.5, area_m2_per_car_space:25, area_m2_per_moto_space:3, area_m2_per_bike_space:1.5, categories:[] }), enabled:true, categories:cats}}); }} />
              </div>
            ))}
            <button type="button" className="btn-secondary text-xs" onClick={()=>{ const cats=[...(local.parking.parking?.categories ?? []), {id:`cat-${Date.now()}`, label:"Commercial", spaces_per_unit:1, unit_count:0}]; patchLocal("parking",{parking:{...(local.parking.parking ?? { enabled:true, spaces_per_dwelling:1, spaces_per_100m2_floor:0, moto_ratio:0.1, pmr_ratio:0.05, bike_spaces_per_dwelling:0.5, area_m2_per_car_space:25, area_m2_per_moto_space:3, area_m2_per_bike_space:1.5, categories:[] }), enabled:true, categories:cats}}); }}>+ Ajouter type</button>
          </div>
        </div>
      ),
      metrics: (r) => (
        <div className="grid gap-2 sm:grid-cols-2">
          <Metric label="Places VL" value={formatNumber(r.parking?.car_spaces ?? 0, 0)} />
          <Metric label="Places PMR" value={formatNumber(r.parking?.pmr_spaces ?? 0, 0)} />
          <Metric label="Places 2RM" value={formatNumber(r.parking?.moto_spaces ?? 0, 0)} />
          <Metric label="Places v?lo" value={formatNumber(r.parking?.bike_spaces ?? 0, 0)} />
          <Metric label="Surface totale parking" value={`${formatNumber(r.parking?.total_area_m2 ?? 0, 0)} m?`} />
        </div>
      ),
    },
    {
      id: "phasage",
      title: "Phasage op?rationnel",
      desc: "R?partition du programme en phases (?ditable).",
      fields: (
        <div className="space-y-2">
          {(local.phasage.phasing?.phases ?? []).map((ph, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-3">
              <label className="block"><span className="field-label">Phase</span><input className="field" value={ph.name} onChange={(e)=>{ const phases=[...(local.phasage.phasing?.phases ?? [])]; phases[idx]={...ph, name:e.target.value}; patchLocal("phasage",{phasing:{enabled:true, phases}}); }} /></label>
              <Num label="Part (%)" value={ph.share_pct} step={1} onChange={(v)=>{ const phases=[...(local.phasage.phasing?.phases ?? [])]; phases[idx]={...ph, share_pct:v}; patchLocal("phasage",{phasing:{enabled:true, phases}}); }} />
              <Num label="Dur?e (mois)" value={ph.duration_months} step={1} min={1} onChange={(v)=>{ const phases=[...(local.phasage.phasing?.phases ?? [])]; phases[idx]={...ph, duration_months:Math.max(1,Math.round(v))}; patchLocal("phasage",{phasing:{enabled:true, phases}}); }} />
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" className="btn-secondary text-xs" onClick={()=>{ const phases=[...(local.phasage.phasing?.phases ?? []), {name:`Phase ${(local.phasage.phasing?.phases?.length ?? 0)+1}`, share_pct:0, duration_months:12}]; patchLocal("phasage",{phasing:{enabled:true, phases}}); }}>+ Ajouter phase</button>
            {(local.phasage.phasing?.phases?.length ?? 0) > 1 ? <button type="button" className="btn-ghost text-xs" onClick={()=>{ const phases=[...(local.phasage.phasing?.phases ?? [])]; phases.pop(); patchLocal("phasage",{phasing:{enabled:true, phases}}); }}>Supprimer derni?re</button> : null}
          </div>
        </div>
      ),
      metrics: (r) => (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Metric label="Part totale" value={`${formatNumber(r.phasing?.total_share_pct ?? 0, 0)} %`} />
            <Metric label="Phases" value={String(r.phasing?.phases?.length ?? 0)} />
          </div>
          {(r.phasing?.phases ?? []).map((p) => (
            <div key={p.name} className="rounded-lg border border-paper-300 bg-white/70 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-ink-400">{p.name} ? {p.share_pct}% / {p.duration_months} mois</p>
              <p className="num mt-0.5 text-sm font-semibold text-ink-900">{p.dwellings} log. ? {formatNumber(p.floor_area_m2, 0)} m? SDP ? {formatNumber(p.green_m2,0)} m? EV</p>
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "mixite",
      title: "Programmation fonctionnelle / mixit?",
      desc: "R?partition de la SDP par usage (logements, bureaux, commerce, ?quipements...).",
      fields: (
        <div className="space-y-2">
          {(local.mixite.functional_mix?.uses ?? []).map((u, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-4">
              <label className="block"><span className="field-label">Usage</span><input className="field" value={u.label} onChange={(e)=>{ const uses=[...(local.mixite.functional_mix?.uses ?? [])]; uses[idx]={...u, label:e.target.value, id:u.id||`use-${idx}`}; patchLocal("mixite",{functional_mix:{enabled:true, uses}}); }} /></label>
              <Num label="Part (%)" value={u.share_pct} step={1} onChange={(v)=>{ const uses=[...(local.mixite.functional_mix?.uses ?? [])]; uses[idx]={...u, share_pct:v}; patchLocal("mixite",{functional_mix:{enabled:true, uses}}); }} />
              <Num label="m? / logement" value={u.m2_per_housing_unit ?? 0} step={1} onChange={(v)=>{ const uses=[...(local.mixite.functional_mix?.uses ?? [])]; uses[idx]={...u, m2_per_housing_unit:v>0?v:null}; patchLocal("mixite",{functional_mix:{enabled:true, uses}}); }} />
              <Num label="Emplois / 100 m?" value={u.jobs_per_100m2 ?? 0} step={0.5} onChange={(v)=>{ const uses=[...(local.mixite.functional_mix?.uses ?? [])]; uses[idx]={...u, jobs_per_100m2:v}; patchLocal("mixite",{functional_mix:{enabled:true, uses}}); }} />
            </div>
          ))}
          <button type="button" className="btn-secondary text-xs" onClick={()=>{ const uses=[...(local.mixite.functional_mix?.uses ?? []), {id:`use-${Date.now()}`, label:"Nouvel usage", share_pct:0, m2_per_housing_unit:null, jobs_per_100m2:null}]; patchLocal("mixite",{functional_mix:{enabled:true, uses}}); }}>+ Ajouter usage</button>
        </div>
      ),
      metrics: (r) => (
        <div className="space-y-2">
          <Metric label="Part totale" value={`${formatNumber(r.functional_mix?.total_share_pct ?? 0, 0)} %`} />
          {(r.functional_mix?.uses ?? []).map((u) => (
            <div key={u.id} className="rounded-lg border border-paper-300 bg-white/70 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-ink-400">{u.label} ? {u.share_pct}%</p>
              <p className="num mt-0.5 text-sm font-semibold text-ink-900">{formatNumber(u.area_m2,0)} m? {u.housing_units!=null?`? ${u.housing_units} log.`:""} {u.jobs!=null?`? ${u.jobs} emplois`:""}</p>
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "equipements_catalogue",
      title: "?quipements par type (catalogue)",
      desc: "Catalogue param?trable (m?/hab + m? fixe). Aucune norme impos?e.",
      fields: (
        <div className="space-y-2">
          {(local.equipements_catalogue.facility_catalog?.items ?? []).map((it, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-3">
              <label className="block"><span className="field-label">Type</span><input className="field" value={it.label} onChange={(e)=>{ const items=[...(local.equipements_catalogue.facility_catalog?.items ?? [])]; items[idx]={...it, label:e.target.value, id:it.id||`eq-${idx}`}; patchLocal("equipements_catalogue",{facility_catalog:{enabled:true, items}}); }} /></label>
              <Num label="m? / habitant" value={it.m2_per_inhabitant} step={0.1} onChange={(v)=>{ const items=[...(local.equipements_catalogue.facility_catalog?.items ?? [])]; items[idx]={...it, m2_per_inhabitant:v}; patchLocal("equipements_catalogue",{facility_catalog:{enabled:true, items}}); }} />
              <Num label="Surface fixe (m?)" value={it.fixed_m2} step={10} onChange={(v)=>{ const items=[...(local.equipements_catalogue.facility_catalog?.items ?? [])]; items[idx]={...it, fixed_m2:v}; patchLocal("equipements_catalogue",{facility_catalog:{enabled:true, items}}); }} />
            </div>
          ))}
          <button type="button" className="btn-secondary text-xs" onClick={()=>{ const items=[...(local.equipements_catalogue.facility_catalog?.items ?? []), {id:`eq-${Date.now()}`, label:"Nouvel ?quipement", m2_per_inhabitant:0, fixed_m2:0}]; patchLocal("equipements_catalogue",{facility_catalog:{enabled:true, items}}); }}>+ Ajouter type</button>
        </div>
      ),
      metrics: (r) => (
        <div className="space-y-2">
          <Metric label="Total catalogue" value={`${formatNumber(r.facility_catalog?.total_m2 ?? 0, 0)} m?`} />
          {(r.facility_catalog?.items ?? []).map((it) => (
            <div key={it.id} className="rounded-lg border border-paper-300 bg-white/70 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-ink-400">{it.label}</p>
              <p className="num mt-0.5 text-sm font-semibold text-ink-900">{formatNumber(it.required_m2,0)} m?</p>
            </div>
          ))}
        </div>
      ),
    },
  ];

  const selectedId = activeCalculator ? ALIASES[activeCalculator] ?? null : null;
  const visibleCards = selectedId ? cards.filter((c) => c.id === selectedId) : cards;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold text-ink-900">
            {selectedId ? visibleCards[0]?.title ?? "Calculateur" : "Calculateurs indépendants"}
          </h1>
          <p className="mt-1 text-[11px] text-ink-500">
            {selectedId
              ? "Ce calculateur est indépendant. Appliquez ses entrées au scénario global pour combiner avec les autres."
              : "Chaque calculateur fonctionne séparément. Appliquez ses entrées au scénario global pour combiner les résultats."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedId ? (
            <button type="button" className="btn-secondary text-xs" onClick={() => onSelectCalculator(null)}>Tous les calculateurs</button>
          ) : null}
          <button type="button" className="btn-secondary text-xs" onClick={onOpenGlobal}>Ouvrir le scénario complet</button>
        </div>
      </div>
      <div className={`grid gap-4 ${selectedId ? "" : "lg:grid-cols-2"}`}>
        {visibleCards.map((card) => {
          const state = results[card.id];
          return (
            <section key={card.id} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-ink-900">{card.title}</h2>
                  <p className="mt-0.5 text-[11px] text-ink-400">{card.desc}</p>
                </div>
                {!selectedId ? (
                  <button type="button" className="btn-ghost text-xs" onClick={() => onSelectCalculator(card.id)}>Ouvrir</button>
                ) : null}
              </div>
              <div className="mt-3 space-y-3">{card.fields}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn-primary text-xs" onClick={() => void run(card.id)} disabled={state.loading}>
                  {state.loading ? "Calcul..." : "Calculer"}
                </button>
                <button type="button" className="btn-secondary text-xs" onClick={() => apply(card.id)}>Appliquer au scénario global</button>
              </div>
              {state.error ? <p className="mt-2 text-[11px] text-red-700">{state.error}</p> : null}
              {state.result ? <div className="mt-3">{card.metrics(state.result)}</div> : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}