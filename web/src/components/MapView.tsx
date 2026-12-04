import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api";
import { MapContainer, Marker, Polygon, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

interface MapPoint { lat: number; lng: number }

interface MapLocation {
  lat: number;
  lng: number;
  label?: string;
  polygon?: MapPoint[];
}

interface BalanceCategory {
  id: string;
  label: string;
  area_m2: number;
  share_pct: number;
}

interface ScenarioDetailLite {
  name: string;
  inputs: { site_area_m2: number; population: number };
  result: {
    results: Record<string, { value: number; unit?: string }>;
    balance: {
      site_area_m2: number;
      allocated_total_m2: number;
      remainder_m2: number;
      categories: BalanceCategory[];
    };
  };
}

interface ScenarioOption { id: string; name: string; location?: MapLocation | null }

interface Props {
  onBack: () => void;
  scenarioId?: string | null;
  scenarioName?: string | null;
  initialLocation?: MapLocation | null;
  onSaveLocation?: (location: MapLocation, scenarioId: string) => Promise<void>;
  scenarios?: ScenarioOption[];
  onOpenPlan?: (scenarioId: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  built_footprint: "#c97b63",
  green_space: "#6a9a6a",
  facilities: "#7a8fb3",
  roads: "#b8a88a",
  other: "#9a8fa8",
  remainder: "#efe8dc",
};

const CATEGORY_LABELS: Record<string, string> = {
  built_footprint: "Emprise bâtie",
  green_space: "Espaces verts",
  facilities: "Équipements",
  roads: "Voirie",
  other: "Autres affectations",
  remainder: "Non affecté",
};

function ClickHandler({
  onPick,
  drawing,
  onAddPoint,
}: {
  onPick: (lat: number, lng: number) => void;
  drawing: boolean;
  onAddPoint: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (drawing) {
        onAddPoint(e.latlng.lat, e.latlng.lng);
      } else {
        onPick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => { map.setView([lat, lng]); }, [lat, lng, map]);
  return null;
}

function polygonAreaM2Calc(points: MapPoint[]): number {
  if (points.length < 3) return 0;
  const R = 6378137;
  const toRad = (d: number) => (d * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    total += (toRad(p2.lng) - toRad(p1.lng)) * (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  return Math.abs((total * R * R) / 2);
}

function projectLocal(points: MapPoint[]): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length * (Math.PI / 180);
  const lng0 = points.reduce((s, p) => s + p.lng, 0) / points.length * (Math.PI / 180);
  const R = 6378137;
  return points.map((p) => {
    const lat = p.lat * (Math.PI / 180);
    const lng = p.lng * (Math.PI / 180);
    return {
      x: R * (lng - lng0) * Math.cos(lat0),
      y: -R * (lat - lat0),
    };
  });
}

function fmtM2(n: number): string {
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

function buildPlanSvg(
  polygon: MapPoint[],
  siteAreaM2: number,
  categories: BalanceCategory[],
  remainderM2: number,
): string {
  const width = 900;
  const height = 700;
  const pad = 40;
  let pts = projectLocal(polygon);
  if (pts.length < 3) {
    // fallback rectangle from site area
    const side = Math.sqrt(Math.max(siteAreaM2, 1));
    const w = side * 1.3;
    const h = siteAreaM2 / w;
    pts = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const bw = Math.max(maxX - minX, 1);
  const bh = Math.max(maxY - minY, 1);
  const scale = Math.min((width - pad * 2) / bw, (height - pad * 2) / bh);
  const ox = pad + (width - pad * 2 - bw * scale) / 2;
  const oy = pad + (height - pad * 2 - bh * scale) / 2;
  const sx = (x: number) => ox + (x - minX) * scale;
  const sy = (y: number) => oy + (y - minY) * scale;
  const polyPoints = pts.map((p) => `${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join(" ");

  const total = Math.max(siteAreaM2, 1);
  const items: { id: string; label: string; area: number; color: string }[] = [];
  for (const c of categories) {
    items.push({ id: c.id, label: CATEGORY_LABELS[c.id] ?? c.label, area: Math.max(0, c.area_m2), color: CATEGORY_COLORS[c.id] ?? "#ccc" });
  }
  if (remainderM2 > 0.01) {
    items.push({ id: "remainder", label: CATEGORY_LABELS.remainder, area: remainderM2, color: CATEGORY_COLORS.remainder });
  }

  let cursor = minX;
  const strips: string[] = [];
  for (const item of items) {
    const share = item.area / total;
    const w = bw * share;
    const x0 = cursor;
    const x1 = cursor + w;
    cursor = x1;
    const rx = sx(x0);
    const ry = sy(minY);
    const rw = Math.max(0, sx(x1) - sx(x0));
    const rh = Math.max(0, sy(maxY) - sy(minY));
    strips.push(`<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="${item.color}" fill-opacity="0.78" stroke="#fff" stroke-width="1" />`);
    // label
    if (rw > 60 && rh > 30) {
      const lx = rx + rw / 2;
      const ly = ry + rh / 2;
      const label = item.label;
      const area = fmtM2(item.area) + " m²";
      strips.push(`<text x="${lx.toFixed(2)}" y="${(ly - 6).toFixed(2)}" text-anchor="middle" font-size="13" font-family="Arial, sans-serif" fill="#1f2a1f">${escapeXml(label)}</text>`);
      strips.push(`<text x="${lx.toFixed(2)}" y="${(ly + 12).toFixed(2)}" text-anchor="middle" font-size="11" font-family="Arial, sans-serif" fill="#3a3a3a">${escapeXml(area)}</text>`);
    }
  }

  const legendY = height - 18;
  const legend = items.map((item, i) => {
    const lx = pad + i * 150;
    return `<rect x="${lx}" y="${legendY - 10}" width="12" height="12" fill="${item.color}" stroke="#999" /><text x="${lx + 16}" y="${legendY}" font-size="10" font-family="Arial, sans-serif" fill="#333">${escapeXml(item.label)}</text>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${height}" style="max-width:${width}px;height:auto;">
  <defs>
    <clipPath id="parcel"><polygon points="${polyPoints}" /></clipPath>
  </defs>
  <rect width="100%" height="100%" fill="#faf8f3"/>
  <text x="${pad}" y="24" font-size="16" font-family="Arial, sans-serif" fill="#2f3a2f" font-weight="600">Plan 2D schématique — programme sur surface du site</text>
  <text x="${pad}" y="40" font-size="10" font-family="Arial, sans-serif" fill="#666">Schéma indicatif généré à partir du bilan d'affectation. Ne constitue pas un plan d'exécution.</text>
  <g clip-path="url(#parcel)">
    ${strips.join("\n    ")}
  </g>
  <polygon points="${polyPoints}" fill="none" stroke="#2f5f3a" stroke-width="2.5" />
  ${legend}
</svg>`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function downloadSvg(svg: string, name: string) {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MapView({ onBack, scenarioId, scenarioName, initialLocation, onSaveLocation, scenarios = [], onOpenPlan }: Props) {
  const [pickedScenarioId, setPickedScenarioId] = useState<string>(scenarioId ?? "");

  useEffect(() => {
    if (scenarioId) return; // controlled by parent
    const s = scenarios.find((x) => x.id === pickedScenarioId);
    if (!s) return;
    if (s.location?.lat && s.location?.lng) {
      setLat(s.location.lat);
      setLng(s.location.lng);
      if (s.location.label) setQuery(s.location.label);
      if (s.location.polygon) setPolygon(s.location.polygon);
    }
  }, [pickedScenarioId, scenarioId, scenarios]);
  const [lat, setLat] = useState(initialLocation?.lat ?? 36.7538);
  const [lng, setLng] = useState(initialLocation?.lng ?? 3.0588);
  const [zoom] = useState(initialLocation ? 15 : 13);
  const [query, setQuery] = useState(initialLocation?.label ?? "");
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [base, setBase] = useState<"osm" | "satellite">("osm");
  const [drawing, setDrawing] = useState(false);
  const [polygon, setPolygon] = useState<MapPoint[]>(initialLocation?.polygon ?? []);
  const [polygonAreaM2, setPolygonAreaM2] = useState<number | null>(null);
  const [detail, setDetail] = useState<ScenarioDetailLite | null>(null);
  const [planSvg, setPlanSvg] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const position = useMemo(() => [lat, lng] as [number, number], [lat, lng]);

  useEffect(() => { setError(null); }, [lat, lng]);
  useEffect(() => { setPolygonAreaM2(null); }, [polygon]);

  const activeScenarioId = scenarioId ?? (pickedScenarioId || null);
  const activeScenarioName = scenarioName ?? (scenarios.find(s => s.id === pickedScenarioId)?.name ?? null);

  useEffect(() => {
    if (!activeScenarioId) { setDetail(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<ScenarioDetailLite>(`/api/scenarios/${activeScenarioId}`);
        if (!cancelled) setDetail(data);
      } catch {
        if (!cancelled) setDetail(null);
      }
    })();
    return () => { cancelled = true; };
  }, [activeScenarioId]);

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    try {
      let data: Array<{ lat: number; lon: number; display_name: string }> = [];
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          data = (await res.json()) as Array<{ lat: number; lon: number; display_name: string }>;
        } else {
          throw new Error("backend geocode failed");
        }
      } catch {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error("Recherche indisponible.");
        const raw = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
        data = raw.map((r) => ({ lat: Number(r.lat), lon: Number(r.lon), display_name: r.display_name }));
      }
      if (!data[0]) {
        setError("Aucun résultat trouvé.");
        return;
      }
      setLat(Number(data[0].lat));
      setLng(Number(data[0].lon));
      setQuery(data[0].display_name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Recherche impossible.");
    } finally {
      setSearching(false);
    }
  };

  const save = async () => {
    if (!onSaveLocation || !activeScenarioId) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveLocation({ lat, lng, label: query.trim(), polygon }, activeScenarioId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  };

  const generatePlan = () => {
    setPlanError(null);
    try {
      if (!detail) {
        setPlanError(activeScenarioId ? "Programme en cours de chargement. Réessayez dans un instant." : "Sélectionnez un projet calculé pour générer le plan 2D.");
        return;
      }
      const siteArea = detail.result?.balance?.site_area_m2 || detail.inputs?.site_area_m2 || 0;
      if (!(siteArea > 0)) {
        setPlanError("Surface du site invalide.");
        return;
      }
      const poly = polygon.length >= 3 ? polygon : [];
      const svg = buildPlanSvg(poly, siteArea, detail.result.balance.categories ?? [], detail.result.balance.remainder_m2 ?? 0);
      setPlanSvg(svg);
    } catch (e) {
      setPlanError(e instanceof Error ? e.message : "Génération impossible.");
    }
  };

  const programRows: { label: string; value: string }[] = [];
  if (detail?.result?.results) {
    const r = detail.result.results;
    const pick = (k: string, suffix = "") => {
      const v = r[k]?.value;
      return typeof v === "number" ? `${fmtM2(v)}${suffix}` : null;
    };
    const items: Array<[string, string | null]> = [
      ["Logements (planifiés)", r["dwellings_planned"] ? fmtM2(r["dwellings_planned"].value) : null],
      ["Emprise bâtie", pick("built_footprint_m2", " m²")],
      ["SDP", pick("floor_area_m2", " m²")],
      ["Espaces verts", pick("green_allocated_m2", " m²")],
      ["Équipements", pick("facilities_allocated_m2", " m²")],
      ["Voirie", pick("roads_m2", " m²")],
    ];
    for (const [label, value] of items) { if (value) programRows.push({ label, value }); }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost text-xs" onClick={onBack}>← Retour</button>
      </div>
      <div className="card p-5">
        <h1 className="font-display text-xl font-semibold text-ink-900">
          {activeScenarioName ? `Carte SIG — ${activeScenarioName}` : "Carte SIG"}
        </h1>
        <p className="mt-1 text-[11px] text-ink-500">
          {activeScenarioId
            ? "Désignez l'emplacement du projet sur la carte, puis enregistrez-le."
            : "Localisez un site, cliquez sur la carte pour placer un point, ou recherchez une adresse."}
        </p>
        {!scenarioId && scenarios.length > 0 ? (
          <label className="mt-3 block max-w-md">
            <span className="field-label">Projet (pour charger le programme)</span>
            <select className="field" value={pickedScenarioId} onChange={(e) => setPickedScenarioId(e.target.value)}>
              <option value="">— Sélectionner un projet —</option>
              {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        ) : null}

        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_320px]">
          <div className="overflow-hidden rounded-lg border border-paper-300">
            <MapContainer center={position} zoom={zoom} maxZoom={28} style={{ height: 480, width: "100%" }} scrollWheelZoom>
              {base === "satellite" ? (
                <TileLayer
                  attribution='Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                  maxNativeZoom={19}
                  maxZoom={28}
                />
              ) : (
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  maxNativeZoom={19}
                  maxZoom={28}
                />
              )}
              <Recenter lat={lat} lng={lng} />
              <ClickHandler
                onPick={(a, b) => { setLat(a); setLng(b); }}
                drawing={drawing}
                onAddPoint={(a, b) => setPolygon((prev) => [...prev, { lat: a, lng: b }])}
              />
              {polygon.length >= 3 ? (
                <Polygon positions={polygon.map((p) => [p.lat, p.lng])} pathOptions={{ color: "#2E8B57", weight: 2 }} />
              ) : null}
              <Marker position={position} />
            </MapContainer>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="field-label">Fond de carte</span>
              <select className="field" value={base} onChange={(e) => setBase(e.target.value as "osm" | "satellite")}>
                <option value="osm">Plan (OpenStreetMap)</option>
                <option value="satellite">Satellite (Esri)</option>
              </select>
            </label>
            <label className="block">
              <span className="field-label">Rechercher un lieu</span>
              <div className="flex gap-2">
                <input className="field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Adresse, ville..." onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} />
                <button type="button" className="btn-secondary text-xs" onClick={() => void search()} disabled={searching}>{searching ? "..." : "Chercher"}</button>
              </div>
            </label>
            <label className="block">
              <span className="field-label">Latitude</span>
              <input className="field" type="number" step="0.0001" value={lat} onChange={(e) => setLat(Number(e.target.value))} />
            </label>
            <label className="block">
              <span className="field-label">Longitude</span>
              <input className="field" type="number" step="0.0001" value={lng} onChange={(e) => setLng(Number(e.target.value))} />
            </label>
            <div className="rounded-lg border border-paper-300 bg-white/70 px-3 py-2 text-[11px] text-ink-600">
              <div><span className="text-ink-400">Coordonnées :</span> <span className="num font-medium text-ink-800">{lat.toFixed(5)}, {lng.toFixed(5)}</span></div>
              <div className="mt-1 text-[10px] text-ink-400">{drawing ? "Mode dessin: cliquez pour ajouter des points au contour." : "Cliquez sur la carte pour déplacer le point."}</div>
            </div>

            <div className="rounded-lg border border-paper-300 bg-white/70 px-3 py-3">
              <p className="text-[11px] font-medium text-ink-700">Surface du projet</p>
              <p className="mt-1 text-[10px] text-ink-400">Tracez le contour du projet sur la carte.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={`text-xs ${drawing ? "btn-primary" : "btn-secondary"}`} onClick={() => setDrawing((d) => !d)}>
                  {drawing ? "Terminer le tracé" : "Tracer la surface"}
                </button>
                <button type="button" className="btn-ghost text-xs" onClick={() => setPolygon([])} disabled={polygon.length === 0}>
                  Effacer
                </button>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  onClick={() => setPolygonAreaM2(polygonAreaM2Calc(polygon))}
                  disabled={polygon.length < 3}
                >
                  Calculer la surface
                </button>
              </div>
              <p className="mt-2 text-[10px] text-ink-500">{polygon.length} point{polygon.length > 1 ? "s" : ""}</p>
              {polygonAreaM2 !== null ? (
                <p className="mt-1 text-[11px] text-ink-700">
                  Surface estimée : <span className="num font-semibold">{polygonAreaM2.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} m²</span>
                  <span className="text-ink-400"> ({(polygonAreaM2 / 10000).toLocaleString("fr-FR", { maximumFractionDigits: 4 })} ha)</span>
                </p>
              ) : null}
            </div>
            {activeScenarioId && onSaveLocation ? (
              <button type="button" className="btn-primary w-full text-xs" onClick={() => void save()} disabled={saving}>
                {saving ? "Enregistrement..." : "Enregistrer l'emplacement du projet"}
              </button>
            ) : null}
            {error ? <p className="text-[11px] text-red-700">{error}</p> : null}
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-paper-300 bg-white/70 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink-800">Plan 2D schématique (programme sur la surface)</h2>
              <p className="mt-1 text-[11px] text-ink-500">
                Génère un schéma 2D indicatif à partir du programme calculé (bilan d'affectation) à l'intérieur de la surface tracée sur la carte.
                Ce n'est pas un plan d'exécution.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary text-xs" onClick={generatePlan} disabled={!activeScenarioId}>
                Générer le plan 2D
              </button>
              <button
                type="button"
                className="btn-secondary text-xs"
                disabled={!planSvg}
                onClick={() => { if (planSvg) downloadSvg(planSvg, `${(scenarioName || "plan-2d").replace(/[^a-zA-Z0-9-_]+/g, "_")}.svg`); }}
              >
                Télécharger SVG
              </button>
              {activeScenarioId && onOpenPlan ? (
                <button type="button" className="btn-secondary text-xs" onClick={() => onOpenPlan(activeScenarioId)}>
                  Ouvrir le plan CAO (DXF)
                </button>
              ) : null}
            </div>
          </div>
          {planError ? <p className="mt-2 text-[11px] text-red-700">{planError}</p> : null}
          {!detail && activeScenarioId ? <p className="mt-2 text-[11px] text-ink-400">Chargement du programme du scénario...</p> : null}
          {detail ? (
            <div className="mt-3 grid gap-4 lg:grid-cols-[260px_1fr]">
              <div>
                <p className="text-[11px] font-medium text-ink-700">Programme gagné (calculé)</p>
                <div className="mt-2 space-y-1">
                  {programRows.map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-2 border-b border-paper-200 py-1 text-[11px]">
                      <span className="text-ink-500">{row.label}</span>
                      <span className="num font-medium text-ink-800">{row.value}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-ink-400">
                  Surface site: {fmtM2(detail.result.balance.site_area_m2)} m². {polygon.length >= 3 ? "Le contour tracé est utilisé." : "Aucun contour tracé: un rectangle indicatif est utilisé."}
                </p>
              </div>
              <div className="overflow-auto rounded border border-paper-200 bg-paper-50 p-2">
                {planSvg ? (
                  <div dangerouslySetInnerHTML={{ __html: planSvg }} />
                ) : (
                  <div className="flex h-64 items-center justify-center text-[11px] text-ink-400">
                    Cliquez sur « Générer le plan 2D » pour afficher le schéma.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-ink-400">Sélectionnez un projet (ou ouvrez la carte depuis un projet) pour générer un plan 2D basé sur son programme.</p>
          )}
        </div>
      </div>
    </div>
  );
}
