// The SVG scene: sun, planets, moons, structures and points, their orbit
// rings, and how icons scale and satellites collapse with zoom.
import { byId } from "../core/dom.js";
import { vb } from "./camera.js";
import {
  BACKGROUND,
  BASE_VB_WIDTH,
  COLLAPSED_PLANET_BOOST,
  GEOMETRY,
  MAX_ICON_SCALE,
  MOON_COLLAPSE_VB_WIDTH,
  MOON_R,
  PLANET_R,
  POI_LABEL_VB_WIDTH,
  POI_R,
  SUN_R,
  svgEl,
} from "./config.js";
import { bodyColor, ensureColorFilter, hexToRgb, structureColor } from "./colors.js";
import { showFamilyOverlay } from "./family-overlay.js";
import { drawFleetOverlays, rescaleOverlays, resetOverlays } from "./fleet-overlays.js";
import { drawFleetTeleports, renderFleets, rescaleFleets, resetFleetSvg } from "./fleet-layer.js";
import { showInfo } from "./info-panel.js";
import { placeTypeIcon, structureType } from "./places.js";
import { familyOf, state } from "./state.js";

const { CENTER, DIST_SCALE } = GEOMETRY;

let bodyGroups = {}; // place id -> outer <g> (positioned every frame)
let iconScaleGroups = {}; // place id -> inner <g> (scaled with zoom)
let halos = {}; // place id -> hover halo circle
// Body ids -> its satellites (moons, structures orbiting it).
export let satellitesByParent = {};
// Each body's own row of parked-fleet icons; bodies with satellites also get
// a merged row (body + satellites) shown when zoomed out past the collapse.
export let fleetIconGroups = {};
export let fleetIconGroupsCollapsed = {};
// Place types switched off in the 📍 Luoghi menu.
export const hiddenPlaceTypes = new Set();

// ── icon scale ──────────────────────────────────────────────────────────────
export const iconScaleK = () => Math.min(MAX_ICON_SCALE, Math.max(1, vb.w / BASE_VB_WIDTH));

let appliedWidth = null; // vb.w the scene was last scaled for
export const markScaleDirty = () => (appliedWidth = null);

// Everything here depends only on the zoom (vb.w): panning skips it.
export function refreshIconScale() {
  if (vb.w === appliedWidth) return;
  appliedWidth = vb.w;
  const k = iconScaleK();
  const collapsed = vb.w >= MOON_COLLAPSE_VB_WIDTH;
  const hide = (el, hidden) => (el.style.display = hidden ? "none" : "");
  Object.entries(iconScaleGroups).forEach(([id, g]) => {
    const boost = collapsed && satellitesByParent[id] && satellitesByParent[id].length ? COLLAPSED_PLANET_BOOST : 1;
    g.setAttribute("transform", `scale(${(k * boost).toFixed(3)})`);
  });
  Object.values(satellitesByParent)
    .flat()
    .forEach((id) => bodyGroups[id] && hide(bodyGroups[id], collapsed));
  byId("orbit-layer")
    .querySelectorAll(".moon-orbit-ring")
    .forEach((ring) => hide(ring, collapsed));
  // Structures and points: a hidden type hides them entirely; free-floating
  // structures drop their marker (not their fleet icons) when collapsed;
  // points always show.
  Object.values(state.placeById).forEach((b) => {
    const isPoint = b.type === "point";
    if (!isPoint && !structureType(b)) return;
    const g = bodyGroups[b.id];
    if (hiddenPlaceTypes.has(b.type)) return hide(g, true);
    if (b.anchor === "sun" || isPoint) hide(g, false);
    if (isPoint) return;
    g.querySelectorAll(".poi-visual").forEach((v) => hide(v, collapsed && b.anchor === "sun"));
  });
  byId("body-layer")
    .querySelectorAll(".poi-label")
    .forEach((lbl) => hide(lbl, vb.w > POI_LABEL_VB_WIDTH));
  Object.keys(fleetIconGroupsCollapsed).forEach((parentId) => {
    if (fleetIconGroups[parentId]) hide(fleetIconGroups[parentId], collapsed);
    hide(fleetIconGroupsCollapsed[parentId], !collapsed);
  });
  rescaleFleets(k);
  rescaleOverlays(k);
}

// ── markers ─────────────────────────────────────────────────────────────────
function hoverHalo(g, halo, icon, rest) {
  g.addEventListener("mouseenter", () => {
    halo.setAttribute("opacity", "0.25");
    icon.setAttribute("opacity", "1");
  });
  g.addEventListener("mouseleave", () => {
    halo.setAttribute("opacity", rest);
    icon.setAttribute("opacity", "0.85");
  });
}

function addFleetRows(b, scaleG) {
  const row = svgEl("g", { class: "fleet-icons" });
  scaleG.appendChild(row);
  fleetIconGroups[b.id] = row;
  if (satellitesByParent[b.id] && satellitesByParent[b.id].length) {
    const merged = svgEl("g", { class: "fleet-icons fleet-icons-collapsed" });
    scaleG.appendChild(merged);
    fleetIconGroupsCollapsed[b.id] = merged;
  }
}

// Structures: the type icon recoloured in the owner's colour. Everything but
// the fleet-icon row is .poi-visual so far zoom can hide just the marker.
function buildStructure(b, type, g, scaleG) {
  const color = structureColor(b);
  const cfId = ensureColorFilter(b.id, color);
  const visual = svgEl("g", { class: "poi-visual" });
  const halo = svgEl("circle", { r: POI_R * 2.2, fill: color, opacity: "0", style: "transition:opacity .2s" });
  const icon = svgEl("image", {
    href: type.icon,
    x: -POI_R,
    y: -POI_R,
    width: POI_R * 2,
    height: POI_R * 2,
    filter: `url(#${cfId})`,
    opacity: "0.85",
  });
  const title = svgEl("title");
  title.textContent = `${b.name} — ${type.label} (${b.owner})`;
  const lbl = svgEl("text", { x: POI_R + 5, y: 0, class: "poi-label", "dominant-baseline": "middle" });
  lbl.textContent = b.name;
  visual.append(halo, icon, title, lbl);
  scaleG.appendChild(visual);
  hoverHalo(g, halo, icon, "0");
  halos[b.id] = halo;
  g.addEventListener("click", (e) => {
    e.stopPropagation();
    showInfo(b);
  });
  addFleetRows(b, scaleG);
}

function buildBody(b, g, scaleG) {
  const isMain = b.anchor === "sun" || b.type === "planet";
  const r = { planet: PLANET_R, moon: MOON_R, point: MOON_R * 0.75 }[b.type] ?? MOON_R;
  // Points take their owner's colour; planets and moons keep their own.
  const color = b.type === "point" ? structureColor(b) : bodyColor(b);
  const cfId = ensureColorFilter(b.id, color);
  if (b.type === "point" && b.area > 0) {
    // A region rather than a spot: its area ring is in world units (AU).
    const { r: cr, g: cg, b: cb } = hexToRgb(color);
    const tint = (f, a) => `rgba(${Math.round(cr * f)},${Math.round(cg * f)},${Math.round(cb * f)},${a})`;
    g.insertBefore(
      svgEl("circle", {
        r: b.area * DIST_SCALE,
        fill: tint(0.4, 0.18),
        stroke: tint(0.6, 0.35),
        "stroke-width": "2",
        "stroke-dasharray": "8 6",
        "pointer-events": "none",
      }),
      g.firstChild,
    );
  }
  const halo = svgEl("circle", { r: r * 2.2, fill: color, opacity: "0.0", style: "transition:opacity .2s" });
  const icon = svgEl("image", { href: placeTypeIcon(b.type), x: -r, y: -r, width: r * 2, height: r * 2, filter: `url(#${cfId})` });
  const lbl = svgEl("text", { x: r + 7, y: 0, class: isMain ? "body-label" : "moon-label", "dominant-baseline": "middle" });
  lbl.textContent = b.name;
  scaleG.append(halo, icon, lbl);
  hoverHalo(g, halo, icon, "0.0");
  icon.setAttribute("opacity", "0.85");
  halos[b.id] = halo;
  g.addEventListener("click", (e) => {
    e.stopPropagation();
    // In the corrupted view a family's places open its screen directly.
    if (state.corrupted && familyOf(b.owner)) showFamilyOverlay(b.owner);
    else showInfo(b);
  });
  addFleetRows(b, scaleG);
}

function buildSun(bodyLayer) {
  const g = svgEl("g", { "data-id": "sun", class: "body-group" });
  const scaleG = svgEl("g", { class: "icon-scale" });
  scaleG.appendChild(svgEl("circle", { r: SUN_R * 2.8, fill: "url(#sunGrad)", opacity: "0.5", filter: "url(#glow-strong)" }));
  scaleG.appendChild(
    svgEl("circle", { r: SUN_R, fill: "url(#sunGrad)", filter: "url(#glow-strong)", stroke: "rgba(255,240,180,0.3)", "stroke-width": "2" }),
  );
  const lbl = svgEl("text", { x: SUN_R + 8, y: 0, class: "body-label", "dominant-baseline": "middle" });
  lbl.textContent = "Sun";
  scaleG.appendChild(lbl);
  const row = svgEl("g", { class: "fleet-icons" });
  scaleG.appendChild(row);
  fleetIconGroups.sun = row;
  g.appendChild(scaleG);
  g.addEventListener("click", () => showInfo(state.placeById.sun));
  g.setAttribute("transform", `translate(${CENTER},${CENTER})`);
  bodyLayer.appendChild(g);
  bodyGroups.sun = g;
  iconScaleGroups.sun = scaleG;
}

// The asteroid-belt artwork, sized to one place's orbit, under everything.
function addBackground() {
  byId("map-bg-image")?.remove();
  const anchorPlace = state.placeById[BACKGROUND.orbitOf];
  if (!anchorPlace) return;
  const orbitR = anchorPlace.orbit.distance * DIST_SCALE;
  const img = svgEl("image", {
    id: "map-bg-image",
    href: BACKGROUND.href,
    x: CENTER - orbitR,
    y: CENTER - orbitR,
    width: orbitR * 2,
    height: orbitR * 2,
    opacity: "1",
    "pointer-events": "none",
  });
  byId("solar-svg").insertBefore(img, byId("orbit-layer"));
}

// (Re)builds every marker -- at load and when the corrupted view recolours.
export function buildScene() {
  byId("orbit-layer").innerHTML = "";
  orbitRings = null;
  resetFleetSvg();
  resetOverlays();
  const bodyLayer = byId("body-layer");
  bodyLayer.innerHTML = "";
  bodyGroups = {};
  iconScaleGroups = {};
  halos = {};
  fleetIconGroups = {};
  fleetIconGroupsCollapsed = {};
  satellitesByParent = {};
  Object.values(state.placeById).forEach((b) => {
    // Points always show, so they never collapse into their parent.
    if (b.id !== "sun" && b.type !== "point" && b.anchor !== "sun")
      (satellitesByParent[b.anchor] = satellitesByParent[b.anchor] || []).push(b.id);
  });
  buildSun(bodyLayer);
  Object.values(state.placeById).forEach((b) => {
    if (b.id === "sun") return;
    // Visuals live in an inner "icon-scale" group so zoom can grow them
    // without touching the outer group's world position.
    const g = svgEl("g", { "data-id": b.id, class: "body-group" });
    const scaleG = svgEl("g", { class: "icon-scale" });
    g.appendChild(scaleG);
    const type = structureType(b);
    if (type) buildStructure(b, type, g, scaleG);
    else buildBody(b, g, scaleG);
    bodyLayer.appendChild(g);
    bodyGroups[b.id] = g;
    iconScaleGroups[b.id] = scaleG;
  });
  addBackground();
  markScaleDirty();
  refreshIconScale();
}

export function haloFlash(id) {
  const halo = halos[id];
  if (!halo) return;
  halo.setAttribute("opacity", "0.5");
  setTimeout(() => halo.setAttribute("opacity", "0.0"), 600);
}

// Orbit rings are created once; per frame only moon/satellite rings move.
let orbitRings = null; // [{ring, id}]
function updateOrbitRings(positions) {
  if (!orbitRings) {
    const layer = byId("orbit-layer");
    orbitRings = [];
    const collapsed = vb.w >= MOON_COLLAPSE_VB_WIDTH;
    Object.values(state.placeById).forEach((b) => {
      if (b.type !== "planet" && b.type !== "moon") return;
      const p = positions[b.id];
      const isMoonRing = b.anchor !== "sun";
      const ring = svgEl("circle", { cx: p.parentX, cy: p.parentY, r: p.orbitR, class: isMoonRing ? "moon-orbit-ring" : "orbit-ring" });
      if (isMoonRing && collapsed) ring.style.display = "none";
      layer.appendChild(ring);
      if (isMoonRing) orbitRings.push({ ring, id: b.id });
    });
  }
  orbitRings.forEach(({ ring, id }) => {
    ring.setAttribute("cx", positions[id].parentX.toFixed(1));
    ring.setAttribute("cy", positions[id].parentY.toFixed(1));
  });
}

export function updateScene(t) {
  if (!state.ready) return;
  const positions = state.orbit.positionsAt(t);
  updateOrbitRings(positions);
  Object.values(state.placeById).forEach((b) => {
    if (b.id === "sun") return;
    const p = positions[b.id];
    bodyGroups[b.id].setAttribute("transform", `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
  });
  renderFleets(t);
  drawFleetOverlays(t);
  drawFleetTeleports(t);
}
