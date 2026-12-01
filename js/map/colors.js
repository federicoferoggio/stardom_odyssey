// Family / place colours, the SVG recolour filters, and the corrupted view.
import { NEUTRAL_STRUCTURE_COLOR, svgEl } from "./config.js";
import { familyOf, state } from "./state.js";

// Corrupted view: every family turns red (all its leaders corrupted) or blue.
const CORRUPTED_RED = "#e44747";
const CORRUPTED_BLUE = "#438fe8";

// owner -> colour of its places, for owners that aren't families (NPCs).
const ownerColors = {};
export function seedOwnerColors(places) {
  places.forEach((p) => {
    if (p.owner) ownerColors[p.owner.trim()] = p.color;
  });
}

// Data colours are hand-edited: only accept a well-formed hex colour.
export function safeColor(color) {
  return typeof color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : "#888888";
}

export function hexToRgb(hex) {
  hex = hex.replace(/^#/, "");
  if (hex.length === 3)
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  return { r: parseInt(hex.slice(0, 2), 16) || 0, g: parseInt(hex.slice(2, 4), 16) || 0, b: parseInt(hex.slice(4, 6), 16) || 0 };
}

export function rgba(color, a) {
  const { r, g, b } = hexToRgb(color);
  return `rgba(${r},${g},${b},${a})`;
}

export const isCorruptedLeader = (leader) => leader.seethrough === true;
// A family with no leaders is never fully corrupted.
function familyIsCorrupted(name) {
  const leaders = familyOf(name)?.leaders || [];
  return leaders.length > 0 && leaders.every(isCorruptedLeader);
}

export function familyColor(name) {
  const family = familyOf(name);
  if (state.corrupted && family) return familyIsCorrupted(name) ? CORRUPTED_RED : CORRUPTED_BLUE;
  return safeColor((family && family.color) || ownerColors[name]);
}

// Planets and moons keep their own colour (their owner's in the corrupted view).
export function bodyColor(body) {
  if (state.corrupted && body && familyOf(body.owner)) return familyColor(body.owner);
  return safeColor(body && body.color);
}

// Structures and points take their owner's colour, grey for non-families.
export const structureColor = (b) => (familyOf(b.owner) ? familyColor(b.owner) : NEUTRAL_STRUCTURE_COLOR);

// An SVG filter that recolours an icon (and gives it a soft glow); reused
// and updated in place when the colour changes.
export function ensureColorFilter(id, color) {
  const defs = document.getElementById("svg-defs");
  const fId = `cf-${id}`;
  const existing = defs.querySelector(`#${fId}`);
  if (existing) {
    existing.querySelector("feFlood").setAttribute("flood-color", color);
    return fId;
  }
  const f = svgEl("filter", { id: fId, "color-interpolation-filters": "sRGB", x: "-80%", y: "-80%", width: "260%", height: "260%" });
  f.appendChild(svgEl("feFlood", { "flood-color": color, "flood-opacity": "1", result: "flood" }));
  f.appendChild(svgEl("feComposite", { in: "flood", in2: "SourceGraphic", operator: "in", result: "colored" }));
  f.appendChild(svgEl("feGaussianBlur", { in: "colored", stdDeviation: "3", result: "glow" }));
  // A wide, soft, near-white halo behind the coloured glow.
  f.appendChild(svgEl("feFlood", { "flood-color": "#f4f1ff", "flood-opacity": "0.75", result: "white" }));
  f.appendChild(svgEl("feComposite", { in: "white", in2: "SourceAlpha", operator: "in", result: "whiteShape" }));
  f.appendChild(svgEl("feGaussianBlur", { in: "whiteShape", stdDeviation: "7", result: "halo" }));
  const merge = svgEl("feMerge");
  merge.appendChild(svgEl("feMergeNode", { in: "halo" }));
  merge.appendChild(svgEl("feMergeNode", { in: "glow" }));
  merge.appendChild(svgEl("feMergeNode", { in: "colored" }));
  f.appendChild(merge);
  defs.appendChild(f);
  return fId;
}

// Fleets use the same recolour as planets, one filter per family.
export const fleetColorFilter = (owner) =>
  ensureColorFilter("fleet-" + String(owner || "x").replace(/[^A-Za-z0-9_-]/g, "_"), familyColor(owner));
