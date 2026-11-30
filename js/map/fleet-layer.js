// Fleets on the map. Every fleet gets one trail and one token, created the
// first time they're needed and afterwards only moved, shown or hidden, so
// scrubbing the timeline never rebuilds the SVG.
//  - Trail: the path flown so far on the current trip (dim dashed line).
//  - Token: a fleet that isn't simply parked at a body -- moving, holding in
//    space, disabled (⏸, ghosted) or frozen after a contact (⚔).
//  - Parked fleets fold into their body's icon row: one icon per family,
//    ×N, ⏳ when one of them is waiting for a launch window.
import { byId } from "../core/dom.js";
import { FLEET_ICON, FLEET_ICON_SIZE, MOON_R, PLANET_R, TELEPORT_MARKER_MONTHS, fx, svgEl } from "./config.js";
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
    renderFamilyIcons(fleetIconGroups[bodyId], familyCounts(bodyId), bodyId === "sun" || b.anchor === "sun" || b.type === "planet");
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
    renderFamilyIcons(fleetIconGroupsCollapsed[parentId], merged, true);
  });
}

function renderFamilyIcons(group, counts, isMain) {
  const names = Object.keys(counts);
  const sig = (isMain ? "M" : "m") + names.map((n) => `${n}:${counts[n].count}:${counts[n].pending ? 1 : 0}`).join("|");
  if (iconRowSigs.get(group) === sig) return;
  iconRowSigs.set(group, sig);
  group.innerHTML = "";
  const size = isMain ? 14 : 10;
  const gap = isMain ? 16 : 12;
  const r = isMain ? PLANET_R : MOON_R;
  const startX = r - ((names.length - 1) * gap) / 2;
  const topY = -(r + 10);
  names.forEach((name, i) => {
    const cx = startX + i * gap;
    group.appendChild(
      svgEl("image", {
        href: FLEET_ICON,
        x: cx - size / 2,
        y: topY - size / 2,
        width: size,
        height: size,
        filter: `url(#${fleetColorFilter(name)})`,
        opacity: "0.95",
      }),
    );
    if (counts[name].count > 1) {
      const badge = svgEl("text", {
        x: cx + size / 2 + 1,
        y: topY + size / 2 + 2,
        class: "fleet-count-badge",
        fill: "#e6e7ea",
        "font-size": "12",
        "font-weight": "600",
      });
      badge.textContent = `×${counts[name].count}`;
      group.appendChild(badge);
    }
    if (counts[name].pending) {
      const badge = svgEl("text", {
        x: cx - size / 2 - 2,
        y: topY - size / 2 - 2,
        class: "fleet-wait-badge",
        fill: "#7fd4e0",
        "font-size": "14",
      });
      badge.textContent = "⏳";
      group.appendChild(badge);
    }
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
