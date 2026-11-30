// Strategic map constants and the SVG element helper.
export { GEOMETRY } from "../engine/index.js";

// Marker radii, in world units.
export const PLANET_R = 28;
export const MOON_R = 12;
export const SUN_R = 55;
export const POI_R = 9; // structure markers
export const FLEET_ICON_SIZE = 20;

// viewBox width limits.
export const ZOOM_MIN = 400;
export const ZOOM_MAX = 20000;

// Icons are drawn at a fixed world size: beyond BASE_VB_WIDTH they grow back
// (up to MAX_ICON_SCALE) so a fully zoomed-out system is still readable.
export const BASE_VB_WIDTH = 1600;
export const MAX_ICON_SCALE = 6;
// Past this width satellites collapse into their planet (which grows by
// COLLAPSED_PLANET_BOOST): their orbits would overlap on screen anyway.
export const MOON_COLLAPSE_VB_WIDTH = 4000;
export const COLLAPSED_PLANET_BOOST = 1.35;
// Structure names only show when zoomed in past this width.
export const POI_LABEL_VB_WIDTH = 2200;

export const NEUTRAL_STRUCTURE_COLOR = "#9a9a9a"; // owner isn't a family
export const SUN_COLOR = "#ffaa00";
export const FLEET_ICON = "images/icons/fleet.svg";
export const FALLBACK_PORTRAIT = "images/court/Position Empty.webp";
// The asteroid-belt artwork is sized to the orbit of this place.
export const BACKGROUND = { href: "images/maponlyasteroids.svg", orbitOf: "brion7" };
// A teleport stays drawn (fading) for this many months after it happens.
export const TELEPORT_MARKER_MONTHS = 1;

const SVG_NS = "http://www.w3.org/2000/svg";
export function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export const fx = (v) => v.toFixed(1);
