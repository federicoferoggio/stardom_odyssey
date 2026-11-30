// 📏 Righello: distance in UA between two clicks, plus how long each fleet
// type takes to fly it (and in how many jumps at least).
import { byId } from "../core/dom.js";
import { BASE_VB_WIDTH, GEOMETRY, svgEl } from "./config.js";
import { svgPoint, vb } from "./camera.js";
import { state } from "./state.js";
import { clampToViewport } from "./tooltips.js";

let active = false;
let start = null;
let layer = null;

const toAU = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) / GEOMETRY.DIST_SCALE;

function travelLines(au) {
  return [...state.model.fleetTypes]
    .sort((a, b) => b.speed - a.speed)
    .map((t) => {
      const months = au / t.speed;
      const jumps = t.range ? Math.ceil(au / t.range) : 1;
      return `${t.label || t.id}: ${months < 10 ? months.toFixed(2) : months.toFixed(1)} mesi${jumps > 1 ? ` (≥${jumps} salti)` : ""}`;
    });
}
const describe = (au) => [`${au.toFixed(2)} UA (1 UA = Sole–Hellcoast)`, ...travelLines(au)];

export const isRulerActive = () => active;

function setActive(on) {
  active = on;
  start = null;
  byId("rulerBtn").classList.toggle("active", on);
  layer.innerHTML = "";
  byId("ruler-tooltip").style.display = "none";
  byId("solar-svg").style.cursor = on ? "crosshair" : "grab";
}
export const toggleRuler = () => setActive(!active);
export const cancelRuler = () => setActive(false);

const dot = (p, opacity) => svgEl("circle", { cx: p.x, cy: p.y, r: 8, fill: "#ffc840", opacity });

function drawLine(a, b, final) {
  layer.innerHTML = "";
  layer.appendChild(dot(a, "0.9"));
  layer.appendChild(
    svgEl("line", {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      stroke: "#ffc840",
      "stroke-width": "3",
      "stroke-dasharray": "12 8",
      opacity: "0.85",
    }),
  );
  layer.appendChild(dot(b, final ? "1" : "0.6"));
  if (!final) return;
  // The label is sized in world units: grow it when zoomed out.
  const s = Math.max(1, vb.w / BASE_VB_WIDTH);
  const mx = (a.x + b.x) / 2,
    my = (a.y + b.y) / 2;
  const lines = describe(toAU(a, b));
  const lineH = 22 * s;
  const boxW = 250 * s;
  const boxH = lineH * lines.length + 12 * s;
  layer.appendChild(
    svgEl("rect", {
      x: mx - boxW / 2,
      y: my - boxH / 2,
      width: boxW,
      height: boxH,
      rx: 6 * s,
      fill: "rgba(8,8,22,0.88)",
      stroke: "rgba(255,200,80,0.4)",
      "stroke-width": 1.5 * s,
    }),
  );
  const txt = svgEl("text", {
    x: mx,
    y: my - boxH / 2 + 6 * s,
    "text-anchor": "middle",
    fill: "#ffc840",
    "font-size": 18 * s,
    "font-family": "Courier New, monospace",
    "font-weight": "600",
  });
  lines.forEach((line, i) => {
    const span = svgEl("tspan", {
      x: mx,
      dy: i === 0 ? lineH * 0.8 : lineH,
      "font-size": (i === 0 ? 20 : 15) * s,
      fill: i === 0 ? "#ffc840" : "#e8d9a8",
    });
    span.textContent = line;
    txt.appendChild(span);
  });
  layer.appendChild(txt);
  byId("ruler-tooltip").style.display = "none";
  start = null;
}

export function initRuler() {
  const svg = byId("solar-svg");
  const tooltip = byId("ruler-tooltip");
  layer = svgEl("g", { id: "ruler-layer" });
  svg.appendChild(layer);
  byId("rulerBtn").addEventListener("click", toggleRuler);
  svg.addEventListener("click", (e) => {
    if (!active) return;
    e.stopPropagation();
    const pt = svgPoint(e);
    if (start) {
      drawLine(start, pt, true);
      return;
    }
    start = pt;
    layer.innerHTML = "";
    layer.appendChild(dot(pt, "0.9"));
  });
  svg.addEventListener("mousemove", (e) => {
    if (!active || !start) return;
    const pt = svgPoint(e);
    drawLine(start, pt, false);
    tooltip.style.display = "block";
    tooltip.textContent = describe(toAU(start, pt)).join("\n");
    const rect = tooltip.getBoundingClientRect();
    const pos = clampToViewport(e.clientX + 14, e.clientY - 10, rect.width, rect.height);
    tooltip.style.left = pos.left + "px";
    tooltip.style.top = pos.top + "px";
  });
}
