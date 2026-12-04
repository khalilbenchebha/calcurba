import { useEffect, useMemo, useState } from "react";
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

interface Props {
  onBack: () => void;
  scenarioId?: string | null;
  scenarioName?: string | null;
  initialLocation?: MapLocation | null;
  onSaveLocation?: (location: MapLocation) => Promise<void>;
}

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
  useEffect(() => {
    map.setView([lat, lng], map.getZoom());
  }, [lat, lng, map]);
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

export default function MapView({ onBack, scenarioId, scenarioName, initialLocation, onSaveLocation }: Props) {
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

  const position = useMemo(() => [lat, lng] as [number, number], [lat, lng]);

  useEffect(() => {
    setError(null);
  }, [lat, lng]);

  useEffect(() => {
    setPolygonAreaM2(null);
  }, [polygon]);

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
    if (!onSaveLocation || !scenarioId) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveLocation({ lat, lng, label: query.trim(), polygon });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost text-xs" onClick={onBack}>← Tableau de bord</button>
      </div>
      <div className="card p-5">
        <h1 className="font-display text-xl font-semibold text-ink-900">
          {scenarioName ? `Carte SIG — ${scenarioName}` : "Carte SIG"}
        </h1>
        <p className="mt-1 text-[11px] text-ink-500">
          {scenarioId
            ? "Désignez l'emplacement du projet sur la carte, puis enregistrez-le."
            : "Localisez un site, cliquez sur la carte pour placer un point, ou recherchez une adresse."}
        </p>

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
            {scenarioId && onSaveLocation ? (
              <button type="button" className="btn-primary w-full text-xs" onClick={() => void save()} disabled={saving}>
                {saving ? "Enregistrement..." : "Enregistrer l'emplacement du projet"}
              </button>
            ) : null}
            {error ? <p className="text-[11px] text-red-700">{error}</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}