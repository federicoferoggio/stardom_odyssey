// Numbers every part of the fleet engine (and the map that draws it) agrees on.

// SVG world units: DIST_SCALE units per AU, the sun at (CENTER, CENTER).
export const GEOMETRY = Object.freeze({
  CENTER: 5000,
  DIST_SCALE: 250,
  MOON_GAP: 70, // ring spacing between successive moons of one body
  MOON_START: 80, // radius of a body's first moon ring (room for its own structures)
  POI_MOON_ORBIT_R: 36, // first ring of the structures orbiting a moon
  POI_RING_OFFSET: 40, // a planet's first structure ring sits this far past its next free moon ring
  POI_RING_GAP: 40, // each further structure ring (one per distinct orbit period)
});

export const RULES = Object.freeze({
  DEFAULT_SPEED: 4, // AU/month, when neither the fleet nor its type says
  CONTACT_AU: 0.2,
  CHASE_TICK: 1 / 32, // months -- same step as the map's tick slider
  HOP_REPLAN_MONTHS: 0.5, // a chaser re-picks its next stop at most this often
  SHADOW_BREAKOFF: 0.25, // a shadowing fleet breaks off below this share of range
  WAIT_STEP: 0.125, // departure scan step for each jump (the best is then polished 8x finer)
  SEARCH_HORIZON: 240, // months a route search looks ahead
  MIN_DISABLED_MONTHS: 3,
  ALLY_PACTS: ["Alleanza Militare", "Patto di Vassallaggio", "Patto Tributario"],
  SPELLJAMMER_PACT: "Accordo Spelljammer",
});

// The map's timeline shows this many months either side of the current
// month, so the campaign is simulated up to currentMonth + this.
export const TIMELINE_WINDOW_MONTHS = 24;

// Months a disabled fleet stays blocked once it reaches its retreat stop.
export function disabledMonths(height, hasSpelljammer) {
  const base = Math.max(RULES.MIN_DISABLED_MONTHS, Number(height) || 0);
  return hasSpelljammer ? Math.floor(base / 2) : base;
}

export const fmtMonth = (m) => String(Math.round(m * 10) / 10);
