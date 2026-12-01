// Overlays for the selected fleet, following the month:
//  - route: its remaining planned stops, numbered (bold dotted line);
//  - range: every system with an open stop it can reach jump by jump right
//    now (one marker per planet system), the area within one jump of them
//    (merged into one shape), the jump that first reaches each, ⚡ arcane
//    links, and red rings on closed systems it could still end a trip at;
//  - bonus: its supported area (bonusRange around home + military bases),
//    merged into one shape.
// Each can be switched off from the fleet card (remembered per browser).
// The order simulator adds its ghosts on top, in #fleet-sim-layer.
import { FLEET_ICON, GEOMETRY, fx, svgEl } from "./config.js";
import { familyColor, fleetColorFilter, rgba } from "./colors.js";
import { iconScaleK } from "./scene.js";
import { currentSim } from "./simulator.js";
import { fleetState, state } from "./state.js";

const { DIST_SCALE } = GEOMETRY;
export const FLEET_OVERLAYS = [
  { key: "route", label: "Rotta" },
  { key: "range", label: "Raggio di salto" },
  { key: "bonus", label: "Area di supporto" },
];
const PREFS_KEY = "strategicMap.fleetOverlays";
const prefs = { route: true, range: true, bonus: true };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"));
} catch {
  // storage unavailable: defaults
}
export const overlayEnabled = (key) => prefs[key] !== false;
export function setOverlayEnabled(key, on) {
  prefs[key] = on;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // not remembered, still applied
  }
  if (state.ready) drawFleetOverlays(state.tick);
}

let overlayFleet = null;
export const hasOverlayFleet = () => !!overlayFleet;
export function setOverlayFleet(fleet) {
  overlayFleet = fleet;
  if (state.ready) drawFleetOverlays(state.tick);
}

// An overlay group owns one SVG layer: its elements are rebuilt only when
// its key changes (another fleet, route, network shape...) and otherwise
// just repositioned every frame. Styles are inline so a stale cached
// stylesheet can't turn rings into filled discs.
const groups = {}; // layerId -> {key, layer, items: [update(ctx)], scaleEls}

export function rescaleOverlays(k) {
  Object.values(groups).forEach((g) => g.scaleEls.forEach((e) => e.setAttribute("transform", `scale(${k.toFixed(3)})`)));
}

export function resetOverlays() {
  Object.values(groups).forEach((g) => {
    g.layer.innerHTML = "";
    g.key = null;
    g.items = [];
    g.scaleEls = [];
  });
}

function syncOverlay(layerId, key, build, ctx) {
  const layer = document.getElementById(layerId);
  const g = (groups[layerId] = groups[layerId] || { key: null, items: [], scaleEls: [] });
  if (g.key !== key || g.layer !== layer) {
    layer.innerHTML = "";
    g.layer = layer;
    g.key = key;
    g.items = [];
    g.scaleEls = [];
    if (key != null) build(g, ctx);
  }
  for (const update of g.items) update(ctx);
}

function ovCircle(g, posFn, attrs, rFn) {
  const c = svgEl("circle", { "vector-effect": "non-scaling-stroke", "pointer-events": "none", ...attrs });
  g.layer.appendChild(c);
  g.items.push((ctx) => {
    const p = posFn(ctx);
    c.style.display = p ? "" : "none";
    if (!p) return;
    c.setAttribute("cx", fx(p.x));
    c.setAttribute("cy", fx(p.y));
    if (rFn) c.setAttribute("r", rFn(ctx));
  });
}

function ovLine(g, aFn, bFn, attrs) {
  const l = svgEl("line", { "vector-effect": "non-scaling-stroke", "pointer-events": "none", ...attrs });
  g.layer.appendChild(l);
  g.items.push((ctx) => {
    const a = aFn(ctx),
      b = bFn(ctx);
    l.style.display = a && b ? "" : "none";
    if (!a || !b) return;
    l.setAttribute("x1", fx(a.x));
    l.setAttribute("y1", fx(a.y));
    l.setAttribute("x2", fx(b.x));
    l.setAttribute("y2", fx(b.y));
  });
}

function ovPolyline(g, ptsFn, attrs) {
  const l = svgEl("polyline", { fill: "none", "vector-effect": "non-scaling-stroke", "pointer-events": "none", ...attrs });
  g.layer.appendChild(l);
  let last = "";
  g.items.push((ctx) => {
    const pts = ptsFn(ctx);
    const s = pts && pts.length > 1 ? pts.map((p) => `${fx(p.x)},${fx(p.y)}`).join(" ") : "";
    if (s === last) return;
    last = s;
    l.style.display = s ? "" : "none";
    if (s) l.setAttribute("points", s);
  });
}

// The union of a set of discs {x, y, r} as two SVG paths, so overlapping
// discs read as one blob: `fill` holds every disc as a subpath drawn in the
// same direction (nonzero fill paints overlaps once, at the same opacity),
// `outline` only the arcs of each circle not covered by another disc.
function discUnionPaths(discs) {
  const TAU = Math.PI * 2;
  const pt = (c, a) => `${fx(c.x + c.r * Math.cos(a))} ${fx(c.y + c.r * Math.sin(a))}`;
  let fill = "",
    outline = "";
  discs.forEach((a, i) => {
    if (!(a.r > 0)) return;
    const covered = [];
    for (let j = 0; j < discs.length; j++) {
      const b = discs[j];
      if (j === i || !(b.r > 0)) continue;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        d = Math.hypot(dx, dy);
      if (d + a.r <= b.r + 1e-6) {
        // inside b (of two identical discs, the first one is kept)
        if (d < 1e-6 && Math.abs(a.r - b.r) < 1e-6 && j > i) continue;
        return;
      }
      if (d >= a.r + b.r || d + b.r <= a.r) continue;
      const mid = Math.atan2(dy, dx);
      const half = Math.acos(Math.max(-1, Math.min(1, (a.r * a.r + d * d - b.r * b.r) / (2 * a.r * d))));
      let s = (((mid - half) % TAU) + TAU) % TAU;
      const e = s + 2 * half;
      if (e > TAU) {
        covered.push([s, TAU], [0, e - TAU]);
      } else covered.push([s, e]);
    }
    fill += `M${fx(a.x - a.r)} ${fx(a.y)}A${fx(a.r)} ${fx(a.r)} 0 1 0 ${fx(a.x + a.r)} ${fx(a.y)}A${fx(a.r)} ${fx(a.r)} 0 1 0 ${fx(a.x - a.r)} ${fx(a.y)}Z`;
    if (!covered.length) {
      outline += `M${pt(a, 0)}A${fx(a.r)} ${fx(a.r)} 0 1 1 ${pt(a, Math.PI)}A${fx(a.r)} ${fx(a.r)} 0 1 1 ${pt(a, 0)}`;
      return;
    }
    covered.sort((p, q) => p[0] - q[0]);
    const merged = [covered[0].slice()];
    covered.slice(1).forEach(([s, e]) => {
      const last = merged[merged.length - 1];
      if (s <= last[1]) last[1] = Math.max(last[1], e);
      else merged.push([s, e]);
    });
    merged.forEach((iv, k) => {
      const g0 = iv[1],
        g1 = k + 1 < merged.length ? merged[k + 1][0] : merged[0][0] + TAU;
      if (g1 - g0 < 1e-4) return;
      outline += `M${pt(a, g0)}A${fx(a.r)} ${fx(a.r)} 0 ${g1 - g0 > Math.PI ? 1 : 0} 1 ${pt(a, g1)}`;
    });
  });
  return { fill, outline };
}

// One merged area (see discUnionPaths), recomputed every frame from
// discsFn(ctx) -> [{x, y, r}].
function ovUnion(g, discsFn, fillAttrs, strokeAttrs) {
  const f = svgEl("path", { stroke: "none", "fill-rule": "nonzero", "pointer-events": "none", ...fillAttrs });
  const o = svgEl("path", { fill: "none", "vector-effect": "non-scaling-stroke", "pointer-events": "none", ...strokeAttrs });
  g.layer.appendChild(f);
  g.layer.appendChild(o);
  let last = null;
  g.items.push((ctx) => {
    const discs = discsFn(ctx);
    const sig = discs.map((d) => `${fx(d.x)},${fx(d.y)},${fx(d.r)}`).join(";");
    if (sig === last) return;
    last = sig;
    const p = discUnionPaths(discs);
    f.setAttribute("d", p.fill);
    o.setAttribute("d", p.outline);
  });
}

// A marker with a constant on-screen size (scaled like the fleet icons).
function ovMarker(g, posFn) {
  const outer = svgEl("g", { "pointer-events": "none" });
  const inner = svgEl("g", { transform: `scale(${iconScaleK().toFixed(3)})` });
  outer.appendChild(inner);
  g.layer.appendChild(outer);
  g.scaleEls.push(inner);
  g.items.push((ctx) => {
    const p = posFn(ctx);
    outer.style.display = p ? "" : "none";
    if (p) outer.setAttribute("transform", `translate(${fx(p.x)},${fx(p.y)})`);
  });
  return inner;
}

export function drawFleetOverlays(t) {
  const fleet = overlayFleet;
  const st = fleet ? fleetState(fleet, t) : null;
  const live = !!(st && st.mode !== "absent" && st.position);
  const color = fleet ? familyColor(fleet.owner) : "#888888";
  const ctx = { t, st, fleet, color, positions: state.orbit.positionsAt(t) };

  const bonusKey = live && overlayEnabled("bonus") && fleet.bonusRange != null ? `${fleet.id}|${color}` : null;
  syncOverlay("bonus-area-layer", bonusKey, buildBonusArea, ctx);

  let netKey = null;
  if (live && overlayEnabled("range")) {
    // Which stops connect is re-evaluated every 0.1 month; the elements are
    // only rebuilt when that shape actually changes.
    ctx.net = state.world.rangeNetworkAt(fleet.id, Math.round(t * 10) / 10);
    if (ctx.net && !ctx.net.unlimited) netKey = `${fleet.id}|${color}|${networkSig(ctx.net)}`;
  }
  syncOverlay("fleet-range-layer", netKey, buildRangeNetwork, ctx);

  let routeKey = null;
  if (live && overlayEnabled("route")) {
    ctx.route = state.world.routeAt(fleet.id, t);
    if (ctx.route) routeKey = `${fleet.id}|${color}|${routeSig(ctx.route)}`;
  }
  ctx.routeFrom = () => ctx.st && ctx.st.position;
  syncOverlay("fleet-route-layer", routeKey, (g, c) => buildRoute(g, c.route, color, false), ctx);

  drawSimOverlay(t);
}

const networkSig = (net) =>
  [
    net.origin.atStop || "space",
    net.nodes.map((n) => n.id).join(","),
    net.links.map((l) => l.join(">")).join(","),
    net.arcane.map((l) => l.join(">")).join(","),
    net.endpoints.map((e) => e.id).join(","),
  ].join("|");

const routeSig = (route) =>
  route.follow ? `follow:${route.targetFleetId}` : route.stops.map((s) => `${s.id}@${s.eta.toFixed(3)}${s.arcane ? "a" : ""}`).join(">");

// Discs of radius r around each place id, at the frame's positions.
const discsAt = (ids, r) => (c) =>
  ids.map((id) => c.positions[id]).filter(Boolean).map((p) => ({ x: p.x, y: p.y, r }));

function buildBonusArea(g, ctx) {
  const { fleet, color } = ctx;
  ovUnion(
    g,
    discsAt(state.world.supportPlacesOf(fleet.owner), fleet.bonusRange * DIST_SCALE),
    { fill: rgba(color, 0.08) },
    { stroke: rgba(color, 0.55), "stroke-width": "1.5" },
  );
}

function buildRangeNetwork(g, ctx) {
  const { net, color } = ctx;
  const R = net.range * DIST_SCALE;
  const posOf = (id) => (c) => (id === "@origin" ? c.st && c.st.position : c.positions[id]);
  ovUnion(
    g,
    discsAt(
      net.nodes.map((n) => n.id),
      R,
    ),
    { fill: rgba(color, 0.035) },
    { stroke: rgba(color, 0.4), "stroke-width": "1", "stroke-dasharray": "3 7" },
  );
  if (!net.origin.atStop)
    // Range left on the jump in progress -- shrinks as the fleet flies.
    ovCircle(g, posOf("@origin"), { fill: "none", stroke: rgba(color, 0.7), "stroke-width": "1.5", "stroke-dasharray": "8 5" }, (c) =>
      ((c.st && c.st.rangeLeft != null ? c.st.rangeLeft : net.range) * DIST_SCALE).toFixed(1),
    );
  net.links.forEach(([a, b]) => ovLine(g, posOf(a), posOf(b), { stroke: rgba(color, 0.45), "stroke-width": "1" }));
  net.arcane.forEach(([a, b]) =>
    ovLine(g, posOf(a), posOf(b), { stroke: "#c58bff", opacity: "0.85", "stroke-width": "1.5", "stroke-dasharray": "4 6" }),
  );
  net.nodes.forEach((n) => ovMarker(g, posOf(n.id)).appendChild(svgEl("circle", { r: 4, fill: rgba(color, 0.9) })));
  net.endpoints.forEach((e) =>
    ovMarker(g, posOf(e.id)).appendChild(
      svgEl("circle", { r: 17, fill: "none", stroke: "#ff6b6b", "stroke-width": "1.5", "stroke-dasharray": "3 3", opacity: "0.75" }),
    ),
  );
}

// Route line + numbered stops (★ = destination). `ghost` draws the
// simulator's version: thinner, dashed, hollow markers.
function buildRoute(g, route, color, ghost) {
  const lineAttrs = ghost
    ? { stroke: color, "stroke-width": "2", "stroke-dasharray": "6 6", opacity: "0.8" }
    : { stroke: color, "stroke-width": "3", "stroke-linecap": "round", "stroke-dasharray": "0.5 9" };
  if (route.follow) {
    ovLine(
      g,
      (c) => c.routeFrom(),
      (c) => c.route && c.route.targetPos,
      { ...lineAttrs, "stroke-dasharray": "10 7", "stroke-width": "2" },
    );
    const txt = svgEl("text", { "text-anchor": "middle", "dominant-baseline": "middle", y: -26, "font-size": "18" });
    txt.textContent = "🎯";
    ovMarker(g, (c) => c.route && c.route.targetPos).appendChild(txt);
    return;
  }
  let prevFn = (c) => c.routeFrom();
  route.stops.forEach((s, i) => {
    const pos = s.pos;
    ovLine(
      g,
      prevFn,
      () => pos,
      s.arcane ? { stroke: "#c58bff", opacity: "0.85", "stroke-width": "2.5", "stroke-dasharray": "4 6" } : lineAttrs,
    );
    prevFn = () => pos;
    const m = ovMarker(g, () => pos);
    m.appendChild(
      svgEl(
        "circle",
        ghost
          ? { r: 9, fill: "#0b0f17", stroke: color, "stroke-width": "2", "stroke-dasharray": "3 2" }
          : { r: 9, fill: color, stroke: "#0b0f17", "stroke-width": "1.5" },
      ),
    );
    const num = svgEl("text", {
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-size": "11",
      "font-weight": "700",
      fill: ghost ? color : "#0b0f17",
    });
    num.textContent = i === route.stops.length - 1 ? "★" : String(i + 1);
    m.appendChild(num);
  });
}

// Simulator ghosts: the simulated fleet (and any other fleet the simulated
// order would move or freeze, e.g. the target of a chase) drawn translucent
// at their simulated position, with the simulated trail and route.
function drawSimOverlay(t) {
  const sim = currentSim();
  const ctx = { t, sim };
  let key = null;
  if (sim && t >= sim.order.month) {
    const ghosts = [];
    state.world.fleets.forEach((f) => {
      const s2 = sim.world.stateAt(f.id, t);
      if (!s2 || s2.mode === "absent" || !s2.position) return;
      if (f.id !== sim.fleet.id) {
        const s1 = fleetState(f, t);
        if (s1 && s1.position && Math.hypot(s1.position.x - s2.position.x, s1.position.y - s2.position.y) < 2) return;
      }
      ghosts.push(f.id);
    });
    ctx.ghosts = ghosts;
    ctx.route = sim.world.routeAt(sim.fleet.id, t);
    ctx.routeFrom = () => sim.world.stateAt(sim.fleet.id, ctx.t)?.position;
    key = `${sim.id}|${ghosts.join(",")}|${ctx.route ? routeSig(ctx.route) : "-"}`;
  }
  syncOverlay("fleet-sim-layer", key, buildSimOverlay, ctx);
}

function buildSimOverlay(g, ctx) {
  const sim = ctx.sim;
  const color = familyColor(sim.fleet.owner);
  ovPolyline(g, (c) => c.sim.world.trailAt(c.sim.fleet.id, c.t), {
    stroke: color,
    opacity: "0.55",
    "stroke-width": "2",
    "stroke-dasharray": "2 5",
  });
  if (ctx.route) buildRoute(g, ctx.route, color, true);
  ctx.ghosts.forEach((id) => {
    const owner = state.world.fleetsById[id].owner;
    const m = ovMarker(g, (c) => c.sim.world.stateAt(id, c.t)?.position);
    m.appendChild(svgEl("circle", { r: 15, fill: "none", stroke: familyColor(owner), "stroke-width": "1.5", "stroke-dasharray": "3 3" }));
    m.appendChild(
      svgEl("image", {
        href: FLEET_ICON,
        x: -10,
        y: -10,
        width: 20,
        height: 20,
        filter: `url(#${fleetColorFilter(owner)})`,
        opacity: "0.45",
      }),
    );
    const tag = svgEl("text", { x: 0, y: 30, "text-anchor": "middle", "font-size": "10", fill: "#dfe1e4", opacity: "0.85" });
    tag.textContent = "simulazione";
    m.appendChild(tag);
  });
}
