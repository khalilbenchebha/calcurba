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
interface Props { onBack: () => void; scenarioId?: string | null; scenarioName?: string | null; initialLocation?: MapLocation | null; scenarios?: ScenarioOption[] }

const COLORS = {
  parcel: "#2f5f3a",
  building: "#d8b8a3",
  buildingStroke: "#7a4a3a",
  green: "#b9ddb3",
  green2: "#d7ead2",
  equipment: "#c9d7ee",
  road: "#d9d3c8",
  roadLine: "#f7f4ee",
  text: "#243124",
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

type Rect = { x:number;y:number;w:number;h:number;label:string;kind:"building"|"green"|"equipment"|"road"|"courtyard"|"parking";area:number };
type Room = { x:number;y:number;w:number;h:number;label:string;kind:"unit"|"core"|"corridor"; };
function clamp(v:number,min:number,max:number){return Math.max(min,Math.min(max,v));}

function layoutPlan(siteAreaM2:number, categories:BalanceCategory[], remainderM2:number, minX:number,minY:number,bw:number,bh:number) {
  const get = (id:string)=>categories.find(c=>c.id===id)?.area_m2 ?? 0;
  const built = get("built_footprint");
  const green = get("green_space") + Math.max(0, remainderM2);
  const equip = get("facilities");
  const roads = get("roads");
  const other = get("other");
  const margin = Math.min(bw,bh)*0.04;
  const ix=minX+margin, iy=minY+margin, iw=Math.max(1,bw-margin*2), ih=Math.max(1,bh-margin*2);
  const roadH = clamp((roads/Math.max(siteAreaM2,1))*ih*1.15, ih*0.08, ih*0.22);
  const road: Rect = {x:ix,y:iy+ih-roadH,w:iw,h:roadH,label:`Voirie / accès (${fmt(roads)} m²)`,kind:"road",area:roads};
  const contentY=iy, contentH=Math.max(1,ih-roadH- margin*0.3);
  const equipShare = equip/Math.max(siteAreaM2,1);
  const equipW = clamp(iw*clamp(equipShare*1.8,0.12,0.28), iw*0.12, iw*0.30);
  const equipRect: Rect = {x:ix,y:contentY,w:equipW,h:contentH*0.42,label:`Équipements (${fmt(equip)} m²)`,kind:"equipment",area:equip};
  const greenRect: Rect = {x:ix,y:contentY+contentH*0.42,w:equipW,h:contentH*0.58,label:`Espace vert`,kind:"green",area:green*0.35};
  const buildX = ix + equipW + margin*0.5;
  const buildW = Math.max(1, ix+iw - buildX);
  const buildH = contentH;
  const targetBlockArea = clamp(built/Math.max(1, Math.round(built/350)), 220, 600);
  let nBlocks = Math.max(1, Math.round(built / Math.max(targetBlockArea,1)));
  nBlocks = clamp(nBlocks, 1, 12);
  const cols = nBlocks <= 2 ? nBlocks : nBlocks <= 4 ? 2 : nBlocks <= 9 ? 3 : 4;
  const rows = Math.ceil(nBlocks/cols);
  const gapX = buildW*0.05;
  const gapY = buildH*0.06;
  const cellW = (buildW - gapX*(cols-1))/cols;
  const cellH = (buildH - gapY*(rows-1))/rows;
  const totalCell = cellW*cellH*nBlocks;
  const scaleFactor = Math.sqrt(clamp(built/Math.max(totalCell,1),0.25,0.92));
  const bW = cellW*scaleFactor;
  const bH = cellH*scaleFactor;
  const buildings: Rect[] = [];
  for (let i=0;i<nBlocks;i++){
    const r=Math.floor(i/cols), c=i%cols;
    const cx = buildX + c*(cellW+gapX) + (cellW-bW)/2;
    const cy = contentY + r*(cellH+gapY) + (cellH-bH)/2;
    buildings.push({x:cx,y:cy,w:bW,h:bH,label:`Bâtiment ${String.fromCharCode(65+i)}`,kind:"building",area:built/nBlocks});
  }
  const pockets: Rect[] = [];
  for (let r=0;r<rows;r++){
    for (let c=0;c<cols-1;c++){
      const gx = buildX + c*(cellW+gapX) + cellW + gapX*0.15;
      const gy = contentY + r*(cellH+gapY) + cellH*0.1;
      const gw = gapX*0.7;
      const gh = cellH*0.8;
      if (gw>2 && gh>2) pockets.push({x:gx,y:gy,w:gw,h:gh,label:"",kind:"green",area:0});
    }
  }
  const centralGreen: Rect = {x:buildX,y:contentY+buildH- Math.min(buildH*0.16, 18),w:buildW,h:Math.min(buildH*0.16,18),label:`Espaces verts (${fmt(green)} m²)`,kind:"green",area:green*0.25};
  const otherRect: Rect | null = other > 0 ? {x:ix+equipW*0.1,y:contentY+contentH*0.18,w:equipW*0.8,h:contentH*0.18,label:`Autres (${fmt(other)} m²)`,kind:"parking",area:other} : null;
  return {road,equipRect,greenRect,buildings,pockets,centralGreen,otherRect,margin,ix,iy,iw,ih};
}


function layoutFloorPlan(dwellings:number|undefined, avgLevels:number|undefined, _floorAreaM2:number|undefined, builtFootprint:number) {
  const levels = Math.max(1, Math.round(avgLevels || 1));
  const totalDwellings = Math.max(1, Math.round(dwellings || 4));
  const perFloor = Math.max(1, Math.ceil(totalDwellings / levels));
  const plateW = Math.max(18, Math.sqrt(Math.max(builtFootprint, 120)) * 1.6);
  const plateH = Math.max(10, Math.max(builtFootprint, 120) / plateW);
  const coreW = Math.min(4.5, plateW * 0.18);
  const corridorH = Math.min(2.2, plateH * 0.22);
  const rooms: Room[] = [];
  // central core/stairs
  rooms.push({x: plateW/2 - coreW/2, y: plateH/2 - corridorH/2, w: coreW, h: corridorH, label: "Noyau / Esc.", kind:"core"});
  // corridor strip
  rooms.push({x:0, y: plateH/2 - corridorH/2, w: plateW/2 - coreW/2, h: corridorH, label:"Circulation", kind:"corridor"});
  rooms.push({x:plateW/2 + coreW/2, y: plateH/2 - corridorH/2, w: plateW/2 - coreW/2, h: corridorH, label:"Circulation", kind:"corridor"});
  // units top and bottom bands
  const bands = [
    {y:0, h: plateH/2 - corridorH/2, side:"top"},
    {y:plateH/2 + corridorH/2, h: plateH/2 - corridorH/2, side:"bottom"},
  ];
  let placed = 0;
  for (const band of bands) {
    const remaining = perFloor - placed;
    if (remaining <= 0) break;
    // split this band into units
    const count = Math.max(1, Math.ceil(remaining / (band.side === "top" ? 2 : 1)));
    const unitW = plateW / count;
    for (let i=0;i<count && placed < perFloor;i++) {
      rooms.push({x:i*unitW, y:band.y, w:unitW, h:band.h, label:`Log. ${placed+1}`, kind:"unit"});
      placed++;
    }
  }
  return { plateW, plateH, rooms, perFloor, levels, totalDwellings };
}

function buildSvg(polygon: MapPoint[], siteAreaM2: number, categories: BalanceCategory[], remainderM2: number, name: string, dwellings?: number, avgLevels?: number, floorAreaM2?: number) {
  const width=1200, siteH=820, floorH=420, height=siteH + floorH, pad=55;
  let pts = projectLocal(polygon);
  if (pts.length < 3) {
    const side=Math.sqrt(Math.max(siteAreaM2,1));
    const w=side*1.4, h=siteAreaM2/w;
    pts=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
  }
  const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  const bw=Math.max(maxX-minX,1), bh=Math.max(maxY-minY,1);
  const scale=Math.min((width-pad*2)/bw,(siteH-pad*2-50)/bh);
  const ox=pad + (width-pad*2-bw*scale)/2;
  const oy=pad + (siteH-pad*2-50-bh*scale)/2;
  const sx=(x:number)=>ox+(x-minX)*scale;
  const sy=(y:number)=>oy+(y-minY)*scale;
  const polyPoints = pts.map(p=>`${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join(" ");
  const plan = layoutPlan(siteAreaM2, categories, remainderM2, minX, minY, bw, bh);

  const rectSvg = (r:Rect, fill:string, stroke:string, sw=0.8, opacity=0.9, dash="") => {
    const x=sx(r.x), y=sy(r.y), w=sx(r.x+r.w)-sx(r.x), h=sy(r.y+r.h)-sy(r.y);
    const label = r.label && w>55 && h>22 ? `<text x="${(x+w/2).toFixed(1)}" y="${(y+h/2+4).toFixed(1)}" text-anchor="middle" font-size="10" font-family="Arial,sans-serif" fill="${COLORS.text}">${esc(r.label)}</text>` : "";
    return `<g><rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0,w).toFixed(2)}" height="${Math.max(0,h).toFixed(2)}" fill="${fill}" fill-opacity="${opacity}" stroke="${stroke}" stroke-width="${sw}" ${dash?`stroke-dasharray="${dash}"`:""}/>${label}</g>`;
  };

  const buildingsSvg = plan.buildings.map((b)=>{
    const x=sx(b.x), y=sy(b.y), w=sx(b.x+b.w)-sx(b.x), h=sy(b.y+b.h)-sy(b.y);
    return `<g>
      <rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0,w).toFixed(2)}" height="${Math.max(0,h).toFixed(2)}" fill="${COLORS.building}" fill-opacity="0.92" stroke="${COLORS.buildingStroke}" stroke-width="1.2"/>
      <line x1="${x.toFixed(2)}" y1="${y.toFixed(2)}" x2="${(x+w).toFixed(2)}" y2="${(y+h).toFixed(2)}" stroke="${COLORS.buildingStroke}" stroke-width="0.4" opacity="0.35"/>
      <line x1="${(x+w).toFixed(2)}" y1="${y.toFixed(2)}" x2="${x.toFixed(2)}" y2="${(y+h).toFixed(2)}" stroke="${COLORS.buildingStroke}" stroke-width="0.4" opacity="0.35"/>
      <text x="${(x+w/2).toFixed(1)}" y="${(y+h/2-4).toFixed(1)}" text-anchor="middle" font-size="10" font-family="Arial,sans-serif" fill="#4a2f28" font-weight="600">${esc(b.label)}</text>
      <text x="${(x+w/2).toFixed(1)}" y="${(y+h/2+10).toFixed(1)}" text-anchor="middle" font-size="9" font-family="Arial,sans-serif" fill="#4a2f28">${esc(fmt(b.area))} m²</text>
    </g>`;
  }).join("\n");

  const greenBase = `<rect x="${sx(minX).toFixed(2)}" y="${sy(minY).toFixed(2)}" width="${(sx(maxX)-sx(minX)).toFixed(2)}" height="${(sy(maxY)-sy(minY)).toFixed(2)}" fill="${COLORS.green2}" fill-opacity="0.55"/>`;
  const roadSvg = rectSvg(plan.road, COLORS.road, "#8a8478", 1, 0.95);
  const ry=sy(plan.road.y), rh=sy(plan.road.y+plan.road.h)-ry, rx=sx(plan.road.x), rw=sx(plan.road.x+plan.road.w)-rx;
  const roadLine = `<line x1="${(rx+10).toFixed(1)}" y1="${(ry+rh/2).toFixed(1)}" x2="${(rx+rw-10).toFixed(1)}" y2="${(ry+rh/2).toFixed(1)}" stroke="${COLORS.roadLine}" stroke-width="1.5" stroke-dasharray="10 6"/>`;
  const equipSvg = rectSvg(plan.equipRect, COLORS.equipment, "#6f86a8", 1, 0.9);
  const greenSvg = rectSvg(plan.greenRect, COLORS.green, "#6f9a6a", 0.8, 0.85);
  const centralGreenSvg = rectSvg(plan.centralGreen, COLORS.green, "#6f9a6a", 0.6, 0.7);
  const pocketsSvg = plan.pockets.map(p=>rectSvg(p, COLORS.green, "#7da07a", 0.4, 0.6)).join("\n");
  const otherSvg = plan.otherRect ? rectSvg(plan.otherRect, "#eadfce", "#a89a86", 0.8, 0.85, "4 3") : "";
  const nx=width-pad-30, ny=pad+35;
  const north = `<g><circle cx="${nx}" cy="${ny}" r="16" fill="#fff" stroke="#666"/><polygon points="${nx},${ny-12} ${nx-5},${ny+6} ${nx},${ny+2} ${nx+5},${ny+6}" fill="#333"/><text x="${nx}" y="${ny+28}" text-anchor="middle" font-size="10" font-family="Arial,sans-serif" fill="#333">N</text></g>`;
  const metersPerPx = 1/scale;
  const targetM = Math.pow(10, Math.floor(Math.log10(Math.max(1,60*metersPerPx))));
  const barM = targetM * (60*metersPerPx/targetM > 2 ? 2 : 1);
  const barPx = barM/metersPerPx;
  const scaleBar = `<g><line x1="${pad}" y1="${siteH-48}" x2="${(pad+barPx).toFixed(1)}" y2="${siteH-48}" stroke="#333" stroke-width="2"/><line x1="${pad}" y1="${siteH-53}" x2="${pad}" y2="${siteH-43}" stroke="#333" stroke-width="1.5"/><line x1="${(pad+barPx).toFixed(1)}" y1="${siteH-53}" x2="${(pad+barPx).toFixed(1)}" y2="${siteH-43}" stroke="#333" stroke-width="1.5"/><text x="${(pad+barPx/2).toFixed(1)}" y="${siteH-56}" text-anchor="middle" font-size="9" font-family="Arial,sans-serif" fill="#333">${fmt(barM)} m</text></g>`;
  const legendItems = [
    {c:COLORS.building,l:"Bâtiments / emprise"},
    {c:COLORS.green,l:"Espaces verts"},
    {c:COLORS.equipment,l:"Équipements"},
    {c:COLORS.road,l:"Voirie / accès"},
    {c:"#eadfce",l:"Autres / stationnement"},
  ];
  const legend = legendItems.map((it,i)=>`<rect x="${pad + i*160}" y="${siteH-24}" width="12" height="12" fill="${it.c}" stroke="#777"/><text x="${pad + i*160 + 16}" y="${siteH-14}" font-size="10" font-family="Arial,sans-serif" fill="#333">${esc(it.l)}</text>`).join("");
  const title = `Plan de masse 2D — ${name || "Projet"}`;
  const subtitle = `Espace de programmation uniquement (parcelle). ${dwellings ? `Logements: ${fmt(dwellings)}. ` : ""}Surface site: ${fmt(siteAreaM2)} m². Schéma indicatif.`;

  // Typical floor plan
  const built = categories.find(c=>c.id==="built_footprint")?.area_m2 ?? 0;
  const fp = layoutFloorPlan(dwellings, avgLevels, floorAreaM2, built);
  const fpTop = siteH + 30;
  const fpScale = Math.min((width-pad*2-120)/Math.max(fp.plateW,1), (floorH-100)/Math.max(fp.plateH,1));
  const fpx = pad + 40;
  const fpy = fpTop + 60;
  const fsx = (x:number)=>fpx + x*fpScale;
  const fsy = (y:number)=>fpy + y*fpScale;
  const floorRooms = fp.rooms.map((r)=>{
    const x=fsx(r.x), y=fsy(r.y), w=r.w*fpScale, h=r.h*fpScale;
    const fill = r.kind === "core" ? "#e8dccf" : r.kind === "corridor" ? "#f3efe8" : "#fdfbf7";
    const stroke = r.kind === "core" ? "#8a6a55" : "#8a8a7a";
    return `<g>
      <rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>
      <text x="${(x+w/2).toFixed(1)}" y="${(y+h/2+4).toFixed(1)}" text-anchor="middle" font-size="9" font-family="Arial,sans-serif" fill="#333">${esc(r.label)}</text>
    </g>`;
  }).join("\n");
  const floorOutline = `<rect x="${fsx(0).toFixed(2)}" y="${fsy(0).toFixed(2)}" width="${(fp.plateW*fpScale).toFixed(2)}" height="${(fp.plateH*fpScale).toFixed(2)}" fill="none" stroke="#333" stroke-width="1.8"/>`;
  // dimensions
  const dimY = fsy(fp.plateH) + 18;
  const dim = `<g>
    <line x1="${fsx(0).toFixed(1)}" y1="${dimY}" x2="${fsx(fp.plateW).toFixed(1)}" y2="${dimY}" stroke="#555" stroke-width="0.8"/>
    <line x1="${fsx(0).toFixed(1)}" y1="${dimY-4}" x2="${fsx(0).toFixed(1)}" y2="${dimY+4}" stroke="#555" stroke-width="0.8"/>
    <line x1="${fsx(fp.plateW).toFixed(1)}" y1="${dimY-4}" x2="${fsx(fp.plateW).toFixed(1)}" y2="${dimY+4}" stroke="#555" stroke-width="0.8"/>
    <text x="${fsx(fp.plateW/2).toFixed(1)}" y="${dimY+14}" text-anchor="middle" font-size="9" font-family="Arial,sans-serif" fill="#444">${fmt(fp.plateW)} m</text>
  </g>`;

  const floorTitle = `<text x="${pad}" y="${fpTop+18}" font-size="15" font-family="Arial,sans-serif" fill="#2f3a2f" font-weight="700">Plan d'étage type (schématique)</text>`;
  const floorSub = `<text x="${pad}" y="${fpTop+34}" font-size="10" font-family="Arial,sans-serif" fill="#666">Niveau type — ${fp.perFloor} logement(s) / niveau, ${fp.levels} niveau(x) estimé(s), ${fp.totalDwellings} logements au total. Schéma indicatif (non exécution).</text>`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${width} ${height}" style="max-width:${width}px;height:auto;background:#fbf9f4">
  <defs>
    <clipPath id="parcel"><polygon points="${polyPoints}" /></clipPath>
    <pattern id="trees" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="8" cy="8" r="4" fill="#8fbc8f" fill-opacity="0.35"/>
      <circle cx="20" cy="18" r="3.5" fill="#7faa7f" fill-opacity="0.30"/>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="#fbf9f4"/>
  <g id="TEXTE">
    <text x="${pad}" y="26" font-size="18" font-family="Arial,sans-serif" fill="#2f3a2f" font-weight="700">${esc(title)}</text>
    <text x="${pad}" y="42" font-size="10" font-family="Arial,sans-serif" fill="#666">${esc(subtitle)}</text>
  </g>
  <g id="COTATIONS">${north}${scaleBar}</g>
  <g id="PARCELLE" clip-path="url(#parcel)">
    <g id="ESPACES_VERTS">${greenBase}${greenSvg}${centralGreenSvg}${pocketsSvg}<rect x="${sx(minX).toFixed(2)}" y="${sy(minY).toFixed(2)}" width="${(sx(maxX)-sx(minX)).toFixed(2)}" height="${(sy(maxY)-sy(minY)).toFixed(2)}" fill="url(#trees)" fill-opacity="0.25" pointer-events="none"/></g>
    <g id="AUTRES">${otherSvg}</g>
    <g id="EQUIPEMENTS">${equipSvg}</g>
    <g id="VOIRIE">${roadSvg}${roadLine}</g>
    <g id="BATIMENT">${buildingsSvg}</g>
  </g>
  <g id="PARCELLE_CONTOUR"><polygon points="${polyPoints}" fill="none" stroke="${COLORS.parcel}" stroke-width="2.8"/></g>
  ${legend}
  <line x1="${pad}" y1="${siteH+5}" x2="${width-pad}" y2="${siteH+5}" stroke="#d8d2c8" stroke-width="1"/>
  <g id="NIVEAU_TYPE">
    ${floorTitle}
    ${floorSub}
    <g id="NIVEAU_TYPE_PIECES">${floorRooms}</g>
    <g id="NIVEAU_TYPE_MURS">${floorOutline}</g>
    <g id="COTATIONS_NIVEAU">${dim}</g>
  </g>
</svg>`;
  return { svg, pts, plan, floor: fp };
}

function buildAIPrompt(name:string, locationLabel:string|undefined, siteArea:number, dwellings:number|undefined, avgLevels:number|undefined, floorArea:number|undefined, categories:BalanceCategory[], remainder:number) {
  const get=(id:string)=>categories.find(c=>c.id===id)?.area_m2 ?? 0;
  const built=get("built_footprint"), green=get("green_space"), equip=get("facilities"), roads=get("roads"), other=get("other");
  const levels = avgLevels ? avgLevels.toFixed(1) : "N/A";
  const d = dwellings ? Math.round(dwellings).toString() : "N/A";
  const sdp = floorArea ? fmt(floorArea) : "N/A";
  const loc = locationLabel ? locationLabel : "site du projet";
  return `Generate a 2D architectural site & floor plan in both AutoCAD (DXF with clean layers/blocks) and clean scalable SVG format for the project "${name}".

Project identity (use these real program values, do not invent other numbers):
- Project: ${name}
- Location/context: ${loc}
- Programming area (parcel/site): ${fmt(siteArea)} m² (use only this parcel boundary, not the whole map)
- Dwellings (program): ${d}
- Estimated levels: ${levels}
- Floor area / SDP: ${sdp} m²
- Built footprint (emprise bâtie): ${fmt(built)} m²
- Green spaces: ${fmt(green)} m²
- Facilities/equipment: ${fmt(equip)} m²
- Roads/access: ${fmt(roads)} m²
- Other allocations: ${fmt(other)} m²
- Remaining/unassigned: ${fmt(Math.max(0,remainder))} m²

Overall Geometry & Layout
- Draw the site plan ONLY inside the project parcel/programming area (${fmt(siteArea)} m²). Do not draw outside the parcel.
- Create a coherent plan de masse / site layout: building blocks positioned with setbacks, internal access/road, pedestrian paths, equipment plot, green areas, and parking/service area if "Other allocations" > 0.
- Distribute buildings to match the built footprint (${fmt(built)} m² total) and ${d} dwellings across ~${levels} levels; label blocks (A, B, C...).
- Place green spaces (${fmt(green)} m²) as landscaped courtyards/pockets/tree planting areas.
- Place facilities/equipment (${fmt(equip)} m²) as a clearly identified plot.
- Place roads/access (${fmt(roads)} m²) as a readable circulation hierarchy (main access + internal path).

Typical Floor Plan
- Include a schematic typical floor plan for one residential block: entrance/core/stairs, circulation, dwelling units, simple dimensions.
- Number of units per typical floor should be consistent with ${d} dwellings / ${levels} levels.

Drafting & Layers
- AutoCAD DXF: clean layers (PARCELLE, BATIMENT, VOIRIE, ESPACES_VERTS, EQUIPEMENTS, AUTRES, COTATIONS, TEXTE, NIVEAU_TYPE_MURS, NIVEAU_TYPE_PIECES, NIVEAU_TYPE_NOYAU). Closed polylines for parcels/buildings/zones, text labels, simple dimensions, north arrow and scale bar.
- SVG: clean scalable vector with grouped layers (<g id="...">), crisp linework, readable labels, soft fills (light green for landscape, light blue/gray for water/paving where relevant, neutral building fills), dark outlines.

Output style
- Professional urban planning / architectural schematic (plan de masse + plan d'étage type), clear and legible.
- Keep it deterministic and consistent with the program values above. No invented regulatory numbers.`;
}

function downloadText(content: string, name: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

function buildDxf(polygon: MapPoint[], siteAreaM2: number, categories: BalanceCategory[], remainderM2: number, dwellings?: number, avgLevels?: number, floorAreaM2?: number): string {
  let pts = projectLocal(polygon);
  if (pts.length < 3) {
    const side = Math.sqrt(Math.max(siteAreaM2, 1));
    const w = side * 1.4; const h = siteAreaM2 / w;
    pts = [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
  }
  const xs = pts.map(p=>p.x), ys = pts.map(p=>p.y);
  const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
  const bw=Math.max(maxX-minX,1), bh=Math.max(maxY-minY,1);
  const plan = layoutPlan(siteAreaM2, categories, remainderM2, minX, minY, bw, bh);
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
  text("PARCELLE", minX, minY - Math.max(bh*0.03,1), Math.max(bh*0.03,1), `PARCELLE / ESPACE DE PROGRAMMATION${dwellings ? ` - ${Math.round(dwellings)} logements` : ""}`);
  const rectPts = (r:Rect)=>[{x:r.x,y:r.y},{x:r.x+r.w,y:r.y},{x:r.x+r.w,y:r.y+r.h},{x:r.x,y:r.y+r.h}];
  for (const b of plan.buildings) { poly("BATIMENT", rectPts(b), true); text("BATIMENT", b.x+b.w*0.1, b.y+b.h*0.5, Math.max(bh*0.02,0.5), `${b.label} ${fmt(b.area)}m2`); }
  poly("VOIRIE", rectPts(plan.road), true); text("VOIRIE", plan.road.x+plan.road.w*0.05, plan.road.y+plan.road.h*0.5, Math.max(bh*0.02,0.5), plan.road.label);
  poly("EQUIPEMENTS", rectPts(plan.equipRect), true); text("EQUIPEMENTS", plan.equipRect.x+plan.equipRect.w*0.05, plan.equipRect.y+plan.equipRect.h*0.5, Math.max(bh*0.018,0.5), plan.equipRect.label);
  poly("ESPACES_VERTS", rectPts(plan.greenRect), true); text("ESPACES_VERTS", plan.greenRect.x+plan.greenRect.w*0.05, plan.greenRect.y+plan.greenRect.h*0.5, Math.max(bh*0.018,0.5), plan.greenRect.label);
  poly("ESPACES_VERTS", rectPts(plan.centralGreen), true);
  if (plan.otherRect) { poly("AUTRES", rectPts(plan.otherRect), true); text("AUTRES", plan.otherRect.x+plan.otherRect.w*0.05, plan.otherRect.y+plan.otherRect.h*0.5, Math.max(bh*0.016,0.5), plan.otherRect.label); }
  for (const p of plan.pockets) poly("ESPACES_VERTS", rectPts(p), true);
  // typical floor plan (offset to the right of site)
  const built = categories.find(c=>c.id==="built_footprint")?.area_m2 ?? 0;
  const fp = layoutFloorPlan(dwellings, avgLevels, floorAreaM2, built);
  const ox = maxX + Math.max(bw*0.15, 10);
  const oy = minY;
  const r2 = (x:number,y:number,w:number,h:number,layer:string)=>poly(layer,[{x:ox+x,y:oy+y},{x:ox+x+w,y:oy+y},{x:ox+x+w,y:oy+y+h},{x:ox+x,y:oy+y+h}],true);
  r2(0,0,fp.plateW,fp.plateH,"NIVEAU_TYPE_MURS");
  for (const room of fp.rooms) {
    r2(room.x, room.y, room.w, room.h, room.kind==="core"?"NIVEAU_TYPE_NOYAU":"NIVEAU_TYPE_PIECES");
    text(room.kind==="core"?"NIVEAU_TYPE_NOYAU":"NIVEAU_TYPE_PIECES", ox+room.x+room.w*0.1, oy+room.y+room.h*0.55, Math.max(fp.plateH*0.04,0.3), room.label);
  }
  text("NIVEAU_TYPE_MURS", ox, oy - Math.max(fp.plateH*0.06,0.5), Math.max(fp.plateH*0.05,0.4), `PLAN ETAGE TYPE - ${fp.perFloor} log/niveau - ${fp.levels} niveaux`);

  pair(0, "ENDSEC"); pair(0, "EOF");
  return lines.join("\n");
}

export default function PlanView({ onBack, scenarioId, scenarioName, initialLocation, scenarios = [] }: Props) {
  const [pickedScenarioId, setPickedScenarioId] = useState<string>(scenarioId ?? "");
  const [detail, setDetail] = useState<ScenarioDetailLite | null>(null);
  const [polygon, setPolygon] = useState<MapPoint[]>(initialLocation?.polygon ?? []);
  const [svgOut, setSvgOut] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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
    const dwellings = detail.result?.results?.["dwellings_planned"]?.value;
    const avgLevels = detail.result?.results?.["avg_levels"]?.value;
    const floorAreaM2 = detail.result?.results?.["floor_area_m2"]?.value;
    const { svg } = buildSvg(polygon, siteArea, detail.result.balance.categories ?? [], detail.result.balance.remainder_m2 ?? 0, activeScenarioName, typeof dwellings === "number" ? dwellings : undefined, typeof avgLevels === "number" ? avgLevels : undefined, typeof floorAreaM2 === "number" ? floorAreaM2 : undefined);
    setSvgOut(svg);
  };

  const exportDxf = () => {
    if (!detail) return;
    const siteArea = detail.result?.balance?.site_area_m2 || detail.inputs?.site_area_m2 || 0;
    const dwellings = detail.result?.results?.["dwellings_planned"]?.value;
    const avgLevels = detail.result?.results?.["avg_levels"]?.value;
    const floorAreaM2 = detail.result?.results?.["floor_area_m2"]?.value;
    const dxf = buildDxf(polygon, siteArea, detail.result.balance.categories ?? [], detail.result.balance.remainder_m2 ?? 0, typeof dwellings === "number" ? dwellings : undefined, typeof avgLevels === "number" ? avgLevels : undefined, typeof floorAreaM2 === "number" ? floorAreaM2 : undefined);
    downloadText(dxf, `${(activeScenarioName || "plan").replace(/[^a-zA-Z0-9-_]+/g,"_")}.dxf`, "application/dxf");
  };

  const copyPrompt = async () => {
    if (!detail) return;
    const siteArea = detail.result?.balance?.site_area_m2 || detail.inputs?.site_area_m2 || 0;
    const dwellings = detail.result?.results?.["dwellings_planned"]?.value;
    const avgLevels = detail.result?.results?.["avg_levels"]?.value;
    const floorAreaM2 = detail.result?.results?.["floor_area_m2"]?.value;
    const loc = scenarios.find(s=>s.id===activeScenarioId)?.location?.label;
    const prompt = buildAIPrompt(activeScenarioName, loc, siteArea, typeof dwellings === "number" ? dwellings : undefined, typeof avgLevels === "number" ? avgLevels : undefined, typeof floorAreaM2 === "number" ? floorAreaM2 : undefined, detail.result.balance.categories ?? [], detail.result.balance.remainder_m2 ?? 0);
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost text-xs" onClick={onBack}>← Retour</button>
      </div>
      <div className="card p-5">
        <h1 className="font-display text-xl font-semibold text-ink-900">Plan de masse 2D (CAO) — {activeScenarioName}</h1>
        <p className="mt-1 text-[11px] text-ink-500">
          Plan de masse schématique généré uniquement dans l'espace de programmation (parcelle). Distribution des bâtiments, espaces verts, équipements et voirie selon le programme calculé. Exportable en SVG/DXF.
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
          <button type="button" className="btn-primary text-xs" onClick={generate} disabled={!activeScenarioId}>Générer le plan de masse</button>
          <button type="button" className="btn-secondary text-xs" disabled={!svgOut} onClick={() => { if (svgOut) downloadText(svgOut, `${(activeScenarioName||"plan").replace(/[^a-zA-Z0-9-_]+/g,"_")}.svg`, "image/svg+xml;charset=utf-8"); }}>Télécharger SVG</button>
          <button type="button" className="btn-secondary text-xs" disabled={!detail} onClick={exportDxf}>Télécharger DXF (AutoCAD)</button>
          <button type="button" className="btn-secondary text-xs" disabled={!detail} onClick={() => void copyPrompt()}>{copied ? "Prompt copié" : "Copier prompt IA (ce projet)"}</button>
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
            <p className="mt-2 text-[10px] text-ink-400">Schéma indicatif automatique (non cadastral / non exécution). À valider par un professionnel.</p>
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
