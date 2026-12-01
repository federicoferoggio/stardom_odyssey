// Every place's position as a pure function of the month.
// A place's orbit is {anchor, distance?, period?, angle}: sun-anchored places
// sit `distance` AU out; moons take numbered rings around their anchor;
// structures orbiting a body share one ring just outside its last moon;
// points never move (angle only).
import { GEOMETRY } from "./constants.js";

const { CENTER, DIST_SCALE: DS, MOON_GAP, MOON_START, POI_MOON_ORBIT_R, POI_RING_OFFSET, POI_RING_GAP } = GEOMETRY;

export function createOrbit(places) {
  const bodies = {
    sun: { id: "sun", anchor: "", type: "sun", name: "Sun", owner: "", r: 0, omega: 0, phase: 0, moonCount: 0 },
  };
  const moonCount = {};
  places.forEach((p) => {
    const o = p.orbit || {};
    const anchor = o.anchor || "sun";
    let moonSlot = 0;
    if (anchor !== "sun" && p.type === "moon") {
      moonSlot = moonCount[anchor] || 0;
      moonCount[anchor] = moonSlot + 1;
    }
    bodies[p.id] = {
      id: p.id,
      anchor,
      distance: Number(o.distance) || 0,
      period: Number(o.period) || 1,
      angle: Number(o.angle) || 0,
      type: p.type,
      name: p.name,
      owner: p.owner || "",
      moonSlot,
    };
  });
  Object.values(bodies).forEach((b) => {
    b.moonCount = moonCount[b.id] || 0;
  });
  // Structures and points around a body: one ring per distinct orbit period
  // (file order), so ones moving at different speeds never pass over each
  // other; same-period ones share a ring and keep their angles apart. Around
  // a planet the rings start well outside its last moon, around a moon at
  // POI_MOON_ORBIT_R.
  const ringKeys = {}; // anchor -> [period key, ...]
  const ringOf = (b) => {
    const key = b.type === "point" ? "point" : String(b.period);
    const keys = (ringKeys[b.anchor] = ringKeys[b.anchor] || []);
    if (!keys.includes(key)) keys.push(key);
    return keys.indexOf(key);
  };
  const poiOrbitRadius = (b) => {
    const parent = bodies[b.anchor];
    const base =
      !parent || parent.anchor !== "sun" ? POI_MOON_ORBIT_R : MOON_START + (parent.moonCount || 0) * MOON_GAP + POI_RING_OFFSET;
    return base + ringOf(b) * POI_RING_GAP;
  };
  Object.values(bodies).forEach((b) => {
    if (b.id === "sun") return;
    b.r = b.anchor === "sun" ? b.distance * DS : b.type !== "moon" ? poiOrbitRadius(b) : MOON_START + b.moonSlot * MOON_GAP;
    b.omega = b.type === "point" || !(b.period > 0) ? 0 : (Math.PI * 2) / b.period;
    b.phase = (b.angle * Math.PI) / 180;
  });

  function bodyPos(id, t) {
    const b = bodies[id];
    if (!b || !b.anchor) return { x: CENTER, y: CENTER };
    const p = bodyPos(b.anchor, t);
    const a = b.omega * t + b.phase;
    return { x: p.x + b.r * Math.cos(a), y: p.y + b.r * Math.sin(a) };
  }

  // Heliocentric radius bounds (AU) and top speed (AU/month) over all time,
  // used to rule out jumps that can never fit in a range.
  const helioCache = {};
  function helio(id) {
    if (helioCache[id]) return helioCache[id];
    const b = bodies[id];
    let res;
    if (!b || !b.anchor) res = { rmin: 0, rmax: 0, vmax: 0 };
    else {
      const p = helio(b.anchor);
      const rAU = b.r / DS;
      res = {
        rmin: Math.max(0, p.rmin - rAU, rAU - p.rmax),
        rmax: p.rmax + rAU,
        vmax: p.vmax + b.omega * rAU,
      };
    }
    helioCache[id] = res;
    return res;
  }

  // All positions at t, in the shape the map renders from (single-slot
  // cache: every renderer in one frame asks for the same t).
  let lastT = null,
    lastAll = null;
  function positionsAt(t) {
    if (t === lastT) return lastAll;
    const cache = {};
    const pos = (id) => {
      if (cache[id]) return cache[id];
      const b = bodies[id];
      if (!b || !b.anchor) return (cache[id] = { x: CENTER, y: CENTER });
      const parent = pos(b.anchor);
      const a = b.omega * t + b.phase;
      return (cache[id] = {
        x: parent.x + b.r * Math.cos(a),
        y: parent.y + b.r * Math.sin(a),
        orbitR: b.r,
        parentX: parent.x,
        parentY: parent.y,
      });
    };
    Object.keys(bodies).forEach(pos);
    lastT = t;
    lastAll = cache;
    return cache;
  }
  return { bodies, bodyPos, positionsAt, helio };
}
