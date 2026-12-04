import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api";

interface MapPoint { lat: number; lng: number }
interface MapLocation { lat: number; lng: number; label?: string; polygon?: MapPoint[] }
interface BalanceCategory { id: string; label: string; area_m2: number; share_pct: number }
interface ScenarioDetailLite {
  name: string;
  inputs: { site_area_m2: number; population: number };
  result: {
    results: Record<string, { value: number; unit?: string }>;
    balance: { site_area_m2: number; allocated_total_m2: number; remainder_m2: number; categories: BalanceCategory[] };
  };
}
interface ScenarioOption { id: string; name: string; location?: MapLocation | null }
interface Props {
  onBack: () => void;
  scenarioId?: string | null;
  scenarioName?: string | null;
  initialLocation?: MapLocation | null;
  scenarios?: ScenarioOption[];
}

const CATEGORY_COLORS: Record<string, string> = {
  built_footprint: "#d7b39a",
  green_space: "#9bc59b",
  facilities: "#b7c8e6",
  roads: "#d8d0c2",
  other: "#d4c7dd",
  remainder: "#f3eee7",
};
const CATEGORY_LABELS: Record<string, string> = {
  built_footprint: "Emprise bâtie / bâtiments",
  green_space: "Espaces verts",
  facilities: "Équipements",
  roads: "Voirie / accès",
  other: "Autres affectations",
  remainder: "Espace libre",
};

function projectLocal(points: MapPoint[]): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length * (Math.PI / 180);
  const lng0 = points.reduce((s, p) => s + p.lng, 0) / points.length * (Math.PI / 180);
  const R = 6378137;
  return points.map((p) => {
    const lat = p.lat * (Math.PI / 180);
    const lng = p.lng * (Math.PI / 180);
    return { x: R * (lng - lng0) * Math.cos(lat0), y: -R * (lat - lat0) };
  });
}
function fmt(n: number): string { return n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }); }
function esc(s: string): string { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

type Zone = { id: string; label: string; area: number; color: string; x: number; y: number; w: number; h: number };

function layoutZones(categories: BalanceCategory[], remainderM2: number, _total: number, minX: number, minY: number, bw: number, bh: number): Zone[] {
  const items: { id: string; label: string; area: number; color: string }[] = [];
  for (const c of categories) items.push({ id: c.id, label: CATEGORY_LABELS[c.id] ?? c.label, area: Math.max(0, c.area_m2), color: CATEGORY_COLORS[c.id] ?? "#ccc" });
  if (remainderM2 > 0.01) items.push({ id: "remainder", label: CATEGORY_LABELS.remainder, area: remainderM2, color: CATEGORY_COLORS.remainder });
  // Two-row block layout: top row for built/facilities/other, bottom for roads/green/remainder, sized by area.
  const topIds = new Set(["built_footprint", "facilities", "other"]);
  const top = items.filter(i => topIds.has(i.id));
  const bottom = items.filter(i => !topIds.has(i.id));
  const sumTop = top.reduce((s, i) => s + i.area, 0);
  const sumBottom = bottom.reduce((s, i) => s + i.area, 0);
  const totalArea = Math.max(sumTop + sumBottom, 1);
  const topH = bh * (sumTop / totalArea);
  const bottomH = bh - topH;
  const zones: Zone[] = [];
  let cx = minX;
  for (const item of top) {
    const w = sumTop > 0 ? bw * (item.area / sumTop) : 0;
    zones.push({ ...item, x: cx, y: minY, w, h: topH });
    cx += w;
  }
  cx = minX;
  for (const item of bottom) {
    const w = sumBottom > 0 ? bw * (item.area / sumBottom) : 0;
    zones.push({ ...item, x: cx, y: minY + topH, w, h: bottomH });
    cx += w;
  }
  return zones;
}

function buildSvg(polygon: MapPoint[], siteAreaM2: number, categories: BalanceCategory[], remainderM2: number, name: string): { svg: string; zones: Zone[]; polyPts: {x:number;y:number}[] } {
  const width = 1100; const height = 760; const pad = 50;
  let pts = projectLocal(polygon);
  if (pts.length < 3) {
    const side = Math.sqrt(Math.max(siteAreaM2, 1));
    const w = side * 1.35; const h = siteAreaM2 / w;
    pts = [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
  }
  const xs = pts.map(p=>p.x), ys = pts.map(p=>p.y);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  const bw=Math.max(maxX-minX,1), bh=Math.max(maxY-minY,1);
  const scale = Math.min((width-pad*2)/bw,(height-pad*2-40)/bh);
  const ox = pad + (width-pad*2-bw*scale)/2;
  const oy = pad + (height-pad*2-40-bh*scale)/2;
  const sx=(x:number)=>ox+(x-minX)*scale;
  const sy=(y:number)=>oy+(y-minY)*scale;
  const polyPoints = pts.map(p=>`${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join(" ");
  const zones = layoutZones(categories, remainderM2, Math.max(siteAreaM2,1), minX, minY, bw, bh);

  const zoneRects = zones.map((z) => {
    const rx=sx(z.x), ry=sy(z.y), rw=sx(z.x+z.w)-sx(z.x), rh=sy(z.y+z.h)-sy(z.y);
    const label = esc(z.label);
    const area = esc(fmt(z.area)) + " m²";
    const show = rw > 55 && rh > 28;
    const cx = rx+rw/2, cy=ry+rh/2;
    return `<g>
      <rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${Math.max(0,rw).toFixed(2)}" height="${Math.max(0,rh).toFixed(2)}" fill="${z.color}" fill-opacity="0.82" stroke="#6b6b5f" stroke-width="0.8"/>
      ${show ? `<text x="${cx.toFixed(2)}" y="${(cy-6).toFixed(2)}" text-anchor="middle" font-size="12" font-family="Arial,sans-serif" fill="#1f2a1f">${label}</text>
      <text x="${cx.toFixed(2)}" y="${(cy+12).toFixed(2)}" text-anchor="middle" font-size="10" font-family="Arial,sans-serif" fill="#3a3a3a">${area}</text>` : ""}
    </g>`;
  }).join("\n    ");

  // building footprint inner hatch/block for built_footprint
  const built = zones.find(z=>z.id==="built_footprint");
  let buildingExtra = "";
  if (built && built.w > 0 && built.h > 0) {
    const inset = Math.min(built.w, built.h) * 0.12;
    const bx=sx(built.x+inset), by=sy(built.y+inset), bw2=sx(built.x+built.w-inset)-bx, bh2=sy(built.y+built.h-inset)-by;
    if (bw2>20 && bh2>20) {
      buildingExtra = `<rect x="${bx.toFixed(2)}" y="${by.toFixed(2)}" width="${bw2.toFixed(2)}" height="${bh2.toFixed(2)}" fill="none" stroke="#7a4a3a" stroke-width="1.2"/>
      <line x1="${bx.toFixed(2)}" y1="${by.toFixed(2)}" x2="${(bx+bw2).toFixed(2)}" y2="${(by+bh2).toFixed(2)}" stroke="#7a4a3a" stroke-width="0.5" opacity="0.5"/>
      <line x1="${(bx+bw2).toFixed(2)}" y1="${by.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${(by+bh2).toFixed(2)}" stroke="#7a4a3a" stroke-width="0.5" opacity="0.5"/>`;
    }
  }

  const legend = zones.map((z,i)=>`<rect x="${pad + i*170}" y="${height-24}" width="12" height="12" fill="${z.color}" stroke="#777"/><text x="${pad + i*170 + 16}" y="${height-14}" font-size="10" font-family="Arial,sans-serif" fill="#333">${esc(z.label)}</text>`).join("");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${height}" style="max-width:${width}px;height:auto;background:#fbf9f4">
  <defs>
    <clipPath id="parcel"><polygon points="${polyPoints}" /></clipPath>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#ece7dd" stroke-width="0.7"/>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="#fbf9f4"/>
  <rect x="${pad}" y="${pad}" width="${width-pad*2}" height="${height-pad*2-30}" fill="url(#grid)" opacity="0.5"/>
  <text x="${pad}" y="26" font-size="17" font-family="Arial,sans-serif" fill="#2f3a2f" font-weight="700">Plan de masse 2D — ${esc(name || "Projet")}</text>
  <text x="${pad}" y="42" font-size="10" font-family="Arial,sans-serif" fill="#666">Plan schématique généré dans l'espace de programmation (parcelle). Exportable SVG/DXF pour DAO/CAO.</text>
  <g clip-path="url(#parcel)">
    ${zoneRects}
    ${buildingExtra}
  </g>
  <polygon points="${polyPoints}" fill="none" stroke="#2f5f3a" stroke-width="2.5"/>
  ${legend}
</svg>`;
  return { svg, zones, polyPts: pts };
}

function downloadText(content: string, name: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

function buildDxf(polygon: MapPoint[], siteAreaM2: number, categories: BalanceCategory[], remainderM2: number): string {
  let pts = projectLocal(polygon);
  if (pts.length < 3) {
    const side = Math.sqrt(Math.max(siteAreaM2, 1));
    const w = side * 1.35; const h = siteAreaM2 / w;
    pts = [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
  }
  const xs = pts.map(p=>p.x), ys = pts.map(p=>p.y);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  const bw=Math.max(maxX-minX,1), bh=Math.max(maxY-minY,1);
  const zones = layoutZones(categories, remainderM2, Math.max(siteAreaM2,1), minX, minY, bw, bh);

  const lines: string[] = [];
  const pair = (code: number|string, value: number|string) => { lines.push(String(code)); lines.push(String(value)); };
  pair(0, "SECTION"); pair(2, "HEADER"); pair(0, "ENDSEC");
  pair(0, "SECTION"); pair(2, "TABLES"); pair(0, "ENDSEC");
  pair(0, "SECTION"); pair(2, "ENTITIES");

  const poly = (layer: string, points: {x:number;y:number}[], closed=true) => {
    pair(0, "LWPOLYLINE"); pair(8, layer); pair(90, points.length); pair(70, closed ? 1 : 0);
    for (const p of points) { pair(10, p.x.toFixed(4)); pair(20, (-p.y).toFixed(4)); }
  };
  const text = (layer: string, x:number, y:number, h:number, t:string) => {
    pair(0,"TEXT"); pair(8,layer); pair(10,x.toFixed(4)); pair(20,(-y).toFixed(4)); pair(40,h.toFixed(4)); pair(1,t);
  };

  poly("PARCELLE", pts, true);
  text("PARCELLE", minX, minY - Math.max(bh*0.03,1), Math.max(bh*0.03,1), "PARCELLE / ESPACE DE PROGRAMMATION");

  for (const z of zones) {
    const rect = [{x:z.x,y:z.y},{x:z.x+z.w,y:z.y},{x:z.x+z.w,y:z.y+z.h},{x:z.x,y:z.y+z.h}];
    poly(z.id.toUpperCase(), rect, true);
    const th = Math.max(Math.min(bw,bh)*0.025, 0.5);
    text(z.id.toUpperCase(), z.x + z.w*0.05, z.y + z.h*0.5, th, `${z.label} - ${fmt(z.area)} m2`);
  }

  pair(0, "ENDSEC"); pair(0, "EOF");
  return lines.join("\n");
}

export default function PlanView({ onBack, scenarioId, scenarioName, initialLocation, scenarios = [] }: Props) {
  const [pickedScenarioId, setPickedScenarioId] = useState<string>(scenarioId ?? "");
  const [detail, setDetail] = useState<ScenarioDetailLite | null>(null);
  const [polygon, setPolygon] = useState<MapPoint[]>(initialLocation?.polygon ?? []);
  const [svgOut, setSvgOut] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const activeScenarioId = scenarioId ?? (pickedScenarioId || null);
  const activeScenarioName = scenarioName ?? (scenarios.find(s=>s.id===pickedScenarioId)?.name ?? "Projet");

  useEffect(() => {
    if (scenarioId) return;
    const s = scenarios.find((x) => x.id === pickedScenarioId);
    if (s?.location?.polygon) setPolygon(s.location.polygon);
  }, [pickedScenarioId, scenarioId, scenarios]);

  useEffect(() => {
    if (!activeScenarioId) { setDetail(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<ScenarioDetailLite>(`/api/scenarios/${activeScenarioId}`);
        if (!cancelled) setDetail(data);
      } catch { if (!cancelled) setDetail(null); }
    })();
    return () => { cancelled = true; };
  }, [activeScenarioId]);

  const programRows = useMemo(() => {
    if (!detail?.result?.results) return [];
    const r = detail.result.results;
    const rows: {label:string; value:string}[] = [];
    const add = (label:string, key:string, suffix=" m²") => { const v=r[key]?.value; if(typeof v==="number") rows.push({label, value: fmt(v)+suffix}); };
    if (typeof r["dwellings_planned"]?.value === "number") rows.push({label:"Logements", value: fmt(r["dwellings_planned"].value)});
    add("Emprise bâtie","built_footprint_m2"); add("SDP","floor_area_m2"); add("Espaces verts","green_allocated_m2");
    add("Équipements","facilities_allocated_m2"); add("Voirie","roads_m2"); add("Autres","other_allocated_m2");
    return rows;
  }, [detail]);

  const generate = () => {
    setErr(null);
    if (!detail) { setErr(activeScenarioId ? "Programme en cours de chargement." : "Sélectionnez un projet."); return; }
    const siteArea = detail.result?.balance?.site_area_m2 || detail.inputs?.site_area_m2 || 0;
    if (!(siteArea > 0)) { setErr("Surface du site invalide."); return; }
    const { svg } = buildSvg(polygon, siteArea, detail.result.balance.categories ?? [], detail.result.balance.remainder_m2 ?? 0, activeScenarioName);
    setSvgOut(svg);
  };

  const exportDxf = () => {
    if (!detail) return;
    const siteArea = detail.result?.balance?.site_area_m2 || detail.inputs?.site_area_m2 || 0;
    const dxf = buildDxf(polygon, siteArea, detail.result.balance.categories ?? [], detail.result.balance.remainder_m2 ?? 0);
    downloadText(dxf, `${(activeScenarioName || "plan").replace(/[^a-zA-Z0-9-_]+/g,"_")}.dxf`, "application/dxf");
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost text-xs" onClick={onBack}>← Retour</button>
      </div>
      <div className="card p-5">
        <h1 className="font-display text-xl font-semibold text-ink-900">Plan de masse 2D (CAO) — {activeScenarioName}</h1>
        <p className="mt-1 text-[11px] text-ink-500">
          Plan généré uniquement dans l'espace de programmation (contour du projet), à partir du programme calculé. Pas sur toute la carte.
        </p>

        {!scenarioId && scenarios.length > 0 ? (
          <label className="mt-3 block max-w-md">
            <span className="field-label">Projet</span>
            <select className="field" value={pickedScenarioId} onChange={(e) => setPickedScenarioId(e.target.value)}>
              <option value="">— Sélectionner un projet —</option>
              {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-primary text-xs" onClick={generate} disabled={!activeScenarioId}>Générer le plan 2D</button>
          <button type="button" className="btn-secondary text-xs" disabled={!svgOut} onClick={() => { if (svgOut) downloadText(svgOut, `${(activeScenarioName||"plan").replace(/[^a-zA-Z0-9-_]+/g,"_")}.svg`, "image/svg+xml;charset=utf-8"); }}>Télécharger SVG</button>
          <button type="button" className="btn-secondary text-xs" disabled={!detail} onClick={exportDxf}>Télécharger DXF (AutoCAD)</button>
        </div>
        {err ? <p className="mt-2 text-[11px] text-red-700">{err}</p> : null}
        {!detail && activeScenarioId ? <p className="mt-2 text-[11px] text-ink-400">Chargement du programme...</p> : null}

        <div className="mt-4 grid gap-4 lg:grid-cols-[260px_1fr]">
          <div>
            <p className="text-[11px] font-medium text-ink-700">Programme (espace de programmation)</p>
            <div className="mt-2 space-y-1">
              {programRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-2 border-b border-paper-200 py-1 text-[11px]">
                  <span className="text-ink-500">{row.label}</span>
                  <span className="num font-medium text-ink-800">{row.value}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-ink-400">
              {polygon.length >= 3 ? "Contour de la parcelle utilisé (tracé carte)." : "Aucun contour: rectangle indicatif basé sur la surface du site."}
            </p>
            <p className="mt-2 text-[10px] text-ink-400">Le DXF contient les polylignes des zones (calques par affectation) pour AutoCAD.</p>
          </div>
          <div className="overflow-auto rounded border border-paper-200 bg-paper-50 p-2 min-h-[420px]">
            {svgOut ? <div dangerouslySetInnerHTML={{ __html: svgOut }} /> : (
              <div className="flex h-64 items-center justify-center text-[11px] text-ink-400">Générez le plan pour l'afficher.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
