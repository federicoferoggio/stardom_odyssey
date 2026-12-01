// Fleets on the map. Every fleet gets one trail and one token, created the
// first time they're needed and afterwards only moved, shown or hidden, so
// scrubbing the timeline never rebuilds the SVG.
//  - Trail: the path flown so far on the current trip (dim dashed line).
//  - Token: a fleet that isn't simply parked at a body -- moving, holding in
//    space, disabled (⏸, ghosted) or frozen after a contact (⚔).
//  - Parked fleets fold into their body's icon row: one icon per family,
//    ×N, ⏳ when one of them is waiting for a launch window.
import { byId } from "../core/dom.js";
import { FLEET_ICON, FLEET_ICON_SIZE, MOON_R, PLANET_R, POI_R, SUN_R, TELEPORT_MARKER_MONTHS, fx, svgEl } from "./config.js";
import { isStructure } from "./places.js";
import { familyColor, fleetColorFilter } from "./colors.js";
import { showFleetInfo } from "./fleet-card.js";
import { fleetIconGroups, fleetIconGroupsCollapsed, iconScaleK, satellitesByParent } from "./scene.js";
import { fleetState, state } from "./state.js";

let fleetSvg = null; // {teleportsG, trailsG, tokensG, byId: Map(fleetId -> elements), teleportsShown}
const iconRowSigs = new Map(); // icon-row <g> -> signature of what it shows

export function resetFleetSvg() {
  fleetSvg = null;
  iconRowSigs.clear();
}

// Tokens keep a constant on-screen size; trails a constant width.
export function rescaleFleets(k) {
  fleetSvg?.byId.forEach((e) => {
    e.scaleG.setAttribute("transform", `scale(${k.toFixed(3)})`);
    e.trailLine.setAttribute("stroke-width", (2 * k).toFixed(2));
  });
}

function ensureFleetSvg() {
  if (fleetSvg) return fleetSvg;
  const layer = byId("path-layer");
  layer.innerHTML = "";
  fleetSvg = { teleportsG: svgEl("g"), trailsG: svgEl("g"), tokensG: svgEl("g"), byId: new Map(), teleportsShown: false };
  layer.append(fleetSvg.teleportsG, fleetSvg.trailsG, fleetSvg.tokensG);
  return fleetSvg;
}

function fleetSvgFor(fleet) {
  const svg = ensureFleetSvg();
  let e = svg.byId.get(fleet.id);
  if (e) return e;
  const k = iconScaleK();
  const open = (ev) => {
    ev.stopPropagation();
    showFleetInfo(fleet);
  };
  const trail = svgEl("g", { style: "display:none" });
  const trailHit = svgEl("polyline", { fill: "none", stroke: "transparent", "stroke-width": "18", style: "cursor:pointer" });
  const trailLine = svgEl("polyline", {
    fill: "none",
    stroke: familyColor(fleet.owner),
    opacity: "0.4",
    "stroke-dasharray": "10 6",
    "stroke-width": (2 * k).toFixed(2),
  });
  trail.append(trailHit, trailLine);
  trail.addEventListener("click", open);
  svg.trailsG.appendChild(trail);

  const size = FLEET_ICON_SIZE;
  const token = svgEl("g", { class: "fleet-token", style: "display:none;cursor:pointer" });
  const scaleG = svgEl("g", { class: "fleet-icon-scale", transform: `scale(${k.toFixed(3)})` });
  token.appendChild(scaleG);
  // Transparent hit area so the bare icon stays easy to click.
  scaleG.appendChild(svgEl("circle", { r: size / 2 + 2, fill: "transparent" }));
  const img = svgEl("image", {
    href: FLEET_ICON,
    x: -size / 2,
    y: -size / 2,
    width: size,
    height: size,
    filter: `url(#${fleetColorFilter(fleet.owner)})`,
    opacity: "0.95",
  });
  // Badge colours are inline: the map must not depend on a fresh stylesheet.
  const stateBadge = svgEl("text", { x: size / 2 + 4, y: 4, class: "fleet-ghost-badge", fill: "#dfe1e4", "font-size": "15" });
  const warnBadge = svgEl("text", { x: -(size / 2 + 12), y: 4, class: "fleet-warn-badge", fill: "#ffb84d", "font-size": "15" });
  scaleG.append(img, stateBadge, warnBadge);
  token.addEventListener("click", open);
  svg.tokensG.appendChild(token);
  e = { trail, trailHit, trailLine, trailPts: "", token, scaleG, tokenShown: false, img, stateBadge, warnBadge, look: "" };
  svg.byId.set(fleet.id, e);
  return e;
}

export function renderFleets(t) {
  const parkedByBody = {}; // bodyId -> [{fleet, st}]
  state.world.fleets.forEach((fleet) => {
    const st = fleetState(fleet, t);
    const show = !!(st && st.mode !== "absent" && st.position);
    const parked = show && st.mode === "body" && !!st.bodyId && !st.disabled && !st.frozen;
    if (parked) (parkedByBody[st.bodyId] = parkedByBody[st.bodyId] || []).push({ fleet, st });
    const trail = show ? state.world.trailAt(fleet.id, t) : null;
    if (!(fleetSvg && fleetSvg.byId.has(fleet.id)) && !trail && (!show || parked)) return; // nothing to draw or hide
    const e = fleetSvgFor(fleet);
    const pts = trail ? trail.map((p) => `${fx(p.x)},${fx(p.y)}`).join(" ") : "";
    if (pts !== e.trailPts) {
      e.trailPts = pts;
      e.trail.style.display = pts ? "" : "none";
      if (pts) {
        e.trailHit.setAttribute("points", pts);
        e.trailLine.setAttribute("points", pts);
      }
    }
    if (!show || parked) {
      if (e.tokenShown) {
        e.token.style.display = "none";
        e.tokenShown = false;
      }
      return;
    }
    if (!e.tokenShown) {
      e.token.style.display = "";
      e.tokenShown = true;
    }
    e.token.setAttribute("transform", `translate(${fx(st.position.x)},${fx(st.position.y)})`);
    const look = `${st.disabled ? "d" : ""}${st.frozen ? "f" : ""}${st.errors.length ? "w" : ""}`;
    if (look !== e.look) {
      e.look = look;
      e.token.setAttribute("class", "fleet-token" + (st.disabled ? " fleet-token-ghost" : ""));
      e.img.setAttribute("opacity", st.disabled ? "0.4" : "0.95");
      e.stateBadge.textContent = st.disabled ? "⏸" : st.frozen ? "⚔" : "";
      e.warnBadge.textContent = st.errors.length ? "⚠" : "";
    }
  });
  renderIconRows(parkedByBody);
}

// Each body's own row, plus for bodies with satellites the merged row (body
// + all satellites, recursively). A row is only redrawn when it changes.
function renderIconRows(parkedByBody) {
  const familyCounts = (bodyId) => {
    const counts = {}; // owner -> {count, pending}
    (parkedByBody[bodyId] || []).forEach(({ fleet, st }) => {
      const c = (counts[fleet.owner] = counts[fleet.owner] || { count: 0, pending: false });
      c.count++;
      if (st.pending) c.pending = true;
    });
    return counts;
  };
  Object.keys(fleetIconGroups).forEach((bodyId) => {
    const b = state.placeById[bodyId];
    renderFamilyIcons(fleetIconGroups[bodyId], familyCounts(bodyId), markerRadius(b, bodyId));
  });
  Object.keys(fleetIconGroupsCollapsed).forEach((parentId) => {
    const merged = familyCounts(parentId);
    const addSatellites = (id) =>
      (satellitesByParent[id] || []).forEach((satId) => {
        Object.entries(familyCounts(satId)).forEach(([name, v]) => {
          merged[name] = merged[name] || { count: 0, pending: false };
          merged[name].count += v.count;
          merged[name].pending = merged[name].pending || v.pending;
        });
        addSatellites(satId);
      });
    addSatellites(parentId);
    // The collapsed planet is drawn COLLAPSED_PLANET_BOOST larger, but its
    // row lives in the same scaled group, so the planet radius still fits.
    renderFamilyIcons(fleetIconGroupsCollapsed[parentId], merged, PLANET_R);
  });
}

// Radius of the marker a place is drawn with (see scene.js), so its row of
// fleet icons sits just above it whatever kind of place it is.
function markerRadius(b, id) {
  if (id === "sun") return SUN_R;
  if (!b) return MOON_R;
  if (b.type === "point") return MOON_R * 0.9;
  if (isStructure(b)) return POI_R;
  return b.anchor === "sun" || b.type === "planet" ? PLANET_R : MOON_R;
}

// One row per place, centred just above its marker: for each family present
// [⏳ if waiting for a launch window][fleet icon][×N if more than one]. Each
// entry takes the width it needs, so badges never sit on a neighbour.
function renderFamilyIcons(group, counts, r) {
  const names = Object.keys(counts);
  const sig = r + "|" + names.map((n) => `${n}:${counts[n].count}:${counts[n].pending ? 1 : 0}`).join("|");
  if (iconRowSigs.get(group) === sig) return;
  iconRowSigs.set(group, sig);
  group.innerHTML = "";
  if (!names.length) return;
  const big = r >= PLANET_R;
  const size = big ? 14 : 10;
  const font = big ? 12 : 10;
  const waitW = font + 2;
  const countW = (n) => (n > 1 ? 4 + font * 0.62 * (1 + String(n).length) : 0);
  const entries = names.map((name) => {
    const c = counts[name];
    return { name, c, w: (c.pending ? waitW : 0) + size + countW(c.count) };
  });
  const gap = 5;
  const total = entries.reduce((s, e) => s + e.w, 0) + gap * (entries.length - 1);
  const y = -(r + 6 + size / 2);
  let x = -total / 2;
  entries.forEach(({ name, c, w }) => {
    let cx = x;
    if (c.pending) {
      const wait = svgEl("text", { x: cx, y, "dominant-baseline": "central", class: "fleet-wait-badge", fill: "#7fd4e0", "font-size": String(font) });
      wait.textContent = "⏳";
      group.appendChild(wait);
      cx += waitW;
    }
    group.appendChild(
      svgEl("image", {
        href: FLEET_ICON,
        x: cx,
        y: y - size / 2,
        width: size,
        height: size,
        filter: `url(#${fleetColorFilter(name)})`,
        opacity: "0.95",
      }),
    );
    cx += size;
    if (c.count > 1) {
      const badge = svgEl("text", {
        x: cx + 2,
        y,
        "dominant-baseline": "central",
        class: "fleet-count-badge",
        fill: "#e6e7ea",
        "font-size": String(font),
        "font-weight": "600",
      });
      badge.textContent = `×${c.count}`;
      group.appendChild(badge);
    }
    x += w + gap;
  });
}

// A teleport (Salto di Richiamo or an arcane link) is instant, so for a
// month afterwards a fading dashed "jump" line shows where it left from.
export function drawFleetTeleports(t) {
  const svg = ensureFleetSvg();
  const active = [];
  state.world.fleets.forEach((fleet) =>
    state.world.teleportsOf(fleet.id).forEach((tp) => {
      if (t >= tp.month && t < tp.month + TELEPORT_MARKER_MONTHS && tp.fromPos) active.push({ fleet, tp });
    }),
  );
  if (!active.length && !svg.teleportsShown) return;
  svg.teleportsG.innerHTML = "";
  svg.teleportsShown = active.length > 0;
  const positions = state.orbit.positionsAt(t);
  active.forEach(({ fleet, tp }) => {
    const to = positions[tp.toId];
    if (!to) return;
    const fade = 1 - (t - tp.month) / TELEPORT_MARKER_MONTHS;
    svg.teleportsG.appendChild(
      svgEl("line", {
        x1: fx(tp.fromPos.x),
        y1: fx(tp.fromPos.y),
        x2: fx(to.x),
        y2: fx(to.y),
        stroke: tp.kind === "arcane" ? "#c58bff" : familyColor(fleet.owner),
        "stroke-width": "2",
        "stroke-dasharray": "3 9",
        "vector-effect": "non-scaling-stroke",
        opacity: (0.9 * fade).toFixed(2),
        "pointer-events": "none",
      }),
    );
    const mark = svgEl("text", {
      x: fx(tp.fromPos.x),
      y: fx(tp.fromPos.y),
      class: "teleport-mark",
      "font-size": "26",
      "text-anchor": "middle",
      "dominant-baseline": "middle",
      opacity: fade.toFixed(2),
      "pointer-events": "none",
    });
    mark.textContent = "⚡";
    svg.teleportsG.appendChild(mark);
  });
}
