// ── FLEET ENGINE ─────────────────────────────────────────────────────────────
// Everything about how fleets move, in one DOM-free file shared by the
// strategic map (browser global `FleetEngine`) and scripts/fleet-report.mjs
// (Node, via require). The map only draws what this file computes.
//
// RULES IN ONE PLACE
//  - Orbits: every place's position is a pure function of the month
//    (createOrbit). Coordinates are SVG units: DIST_SCALE per AU, sun at CENTER.
//  - Stops: a fleet can stop at any place except points of interest and the
//    Sun (its own home always counts, even if it's a point). A stop is OPEN
//    for fleet owner F if F owns it, or if the owner's opinion OF F is >= 0 at
//    that month (non-family owners have no opinion data, so they're open).
//  - Range: the longest single jump (AU actually flown, intercepting a moving
//    stop). Unlimited total distance, stops take no time; a fleet waits at a
//    stop when the next one is out of range because of orbits. Routes pick the
//    EARLIEST ARRIVAL. Only intermediate stops must be open: the destination
//    can be any place, and a fleet parked anywhere leaves with full range.
//  - Arcane network: Laboratori Arcani of one family X are linked by free,
//    instant jumps, usable by X and by families with an ALLY_PACTS pact with X.
//  - Replanning: a route is planned with the opinions known at that month (no
//    foresight). Every month where a dated opinion changes, every fleet still
//    on a route replans from where it is. Mid-jump, the first new jump only
//    has the range left on the current one; if nothing is reachable that way
//    the fleet finishes its jump and plans from there.
//  - Orders interrupt: a later order redirects the fleet from wherever it is.
//    A move with no route is rejected (the fleet keeps doing what it did) and
//    retried at the next opinion change.
//  - follow: every CHASE_TICK the chaser treats the target's current position
//    as a fixed point. Within the range left on its jump it pursues directly,
//    otherwise it hops toward it through open stops. Contact at CONTACT_AU: if
//    the target's owner has opinion < 0 of the chaser, BOTH fleets freeze
//    until each gets its own next order (which starts with full range);
//    otherwise the chaser shadows the target, breaking off to resupply when
//    its range runs low.
//  - disable {height}: the fleet routes to the earliest-reachable open stop and
//    stays blocked max(3, height) months from arrival (halved, rounded down,
//    with Accordo Spelljammer). Orders dated meanwhile run when the block ends
//    (the latest wins). destroy: off the map for good (a rebuilt fleet is a new
//    entry). teleport: Salto di Richiamo to one of the family's military bases.
//  - Support: within bonusRange of the home planet or one of the family's own
//    military bases. The bonus is active when supported and not disabled.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FleetEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const GEOMETRY = Object.freeze({
    CANVAS: 10000,
    CENTER: 5000,
    DIST_SCALE: 250,
    MOON_GAP: 60,
    MOON_START: 60,
    POI_MOON_ORBIT_R: 28,
  });
  const { CENTER, DIST_SCALE, MOON_GAP, MOON_START, POI_MOON_ORBIT_R } =
    GEOMETRY;
  const DS = DIST_SCALE;

  const RULES = Object.freeze({
    DEFAULT_SPEED: 4, // AU/month, when neither the fleet nor its archetype says
    CONTACT_AU: 0.2,
    CHASE_TICK: 1 / 32, // months -- same step as the map's tick slider
    HOP_REPLAN_MONTHS: 0.5, // a chaser re-picks its next stop at most this often
    SHADOW_BREAKOFF: 0.25, // a shadowing fleet breaks off below this share of range
    WAIT_STEP: 0.25, // launch-window scan step (then refined by bisection)
    SEARCH_HORIZON: 240, // months a route search looks ahead
    MIN_DISABLED_MONTHS: 3,
    ALLY_PACTS: ["Alleanza Militare", "Patto di Vassallaggio", "Patto Tributario"],
    SPELLJAMMER_PACT: "Accordo Spelljammer",
  });

  // Owner spellings in the data that differ from companies.json.
  const OWNER_NAME_ALIASES = Object.freeze({ Heretics: "Eretici" });
  function canonicalFamilyName(name) {
    return OWNER_NAME_ALIASES[name] || name;
  }

  // Genera Flotta: months from the roll to the fleet appearing.
  function buildMonths(height, width) {
    return Math.max(2, 12 - (Number(height) || 0) - (Number(width) || 0));
  }
  // Months a disabled fleet stays blocked once it reaches its retreat stop.
  function disabledMonths(height, hasSpelljammer) {
    const base = Math.max(RULES.MIN_DISABLED_MONTHS, Number(height) || 0);
    return hasSpelljammer ? Math.floor(base / 2) : base;
  }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  const fmtMonth = (m) => String(Math.round(m * 10) / 10);

  // ── ORBITS ──────────────────────────────────────────────────────────────────
  // places.json "type" is planet | moon | a structure type | point. Moons take
  // numbered slots around their parent; structures orbiting a planet share
  // one ring just outside its last moon; points never move (offset = angle).
  function createOrbit(places) {
    const bodies = {
      sun: { id: "sun", anchor: "", type: "sun", name: "Sun", owner: "", r: 0, omega: 0, phase: 0, moonSlot: 0, moonCount: 0 },
    };
    const moonCount = {};
    (places || []).forEach((p) => {
      const id = String(p.id || "").trim().toLowerCase();
      if (!id) return;
      const anchor = String(p.anchor || "sun").trim().toLowerCase();
      let moonSlot = 0;
      if (!p.node && anchor !== "sun" && (p.type || "moon") === "moon") {
        moonSlot = moonCount[anchor] || 0;
        moonCount[anchor] = moonSlot + 1;
      }
      bodies[id] = {
        id,
        anchor,
        distance: Number(p.distance) || 0,
        speed: Number(p.speed) || 1,
        offset: Number(p.offset) || 0,
        type: p.type || "planet",
        name: p.name || p.id,
        owner: p.owner || "",
        moonSlot,
      };
    });
    Object.values(bodies).forEach((b) => {
      b.moonCount = moonCount[b.id] || 0;
    });
    function poiOrbitRadius(parent) {
      if (!parent || parent.anchor !== "sun") return POI_MOON_ORBIT_R;
      return MOON_START + (parent.moonCount || 0) * MOON_GAP;
    }
    Object.values(bodies).forEach((b) => {
      if (b.id === "sun") return;
      b.r =
        b.anchor === "sun"
          ? b.distance * DS
          : b.type !== "moon"
            ? poiOrbitRadius(bodies[b.anchor])
            : MOON_START + b.moonSlot * MOON_GAP;
      b.omega = b.type === "point" || !(b.speed > 0) ? 0 : (Math.PI * 2) / b.speed;
      b.phase = ((b.offset || 0) * Math.PI) / 180;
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

    let lastT = null,
      lastAll = null;
    // All positions at t, in the shape the map renders from (single-slot cache).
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
    return { bodies, bodyPos, positionsAt, helio, poiOrbitRadius };
  }

  // ── OPINIONS ────────────────────────────────────────────────────────────────
  // Directional opinion from -> to = diplomatic baseline (government x race x
  // religion compatibility, diplomacy.json) + every pact both hold (its
  // opinionValue, mirrored both ways) + action_log opinion entries (undated
  // ones always, dated ones from their month on).
  function weightedCompatibility(matrix, compA, compB) {
    if (!compA || !compB) return 0;
    const sumA = Object.values(compA).reduce((s, v) => s + v, 0) || 1;
    const sumB = Object.values(compB).reduce((s, v) => s + v, 0) || 1;
    let total = 0;
    for (const [a, pctA] of Object.entries(compA)) {
      if (!pctA) continue;
      const row = matrix[a];
      if (!row) continue;
      for (const [b, pctB] of Object.entries(compB)) {
        if (!pctB) continue;
        total += (pctA / sumA) * (pctB / sumB) * (row[b] ?? 0);
      }
    }
    return total;
  }

  function createOpinionModel({ companies, pacts, logEntries, diplomacy, canonical }) {
    const canon = canonical || canonicalFamilyName;
    const byName = {};
    (companies || []).forEach((c) => (byName[c.name] = c));
    const dip = diplomacy || {};
    const raceComp = dip.planetRaceComposition || {};
    const relComp = dip.planetReligionComposition || {};

    const treaty = {};
    Object.values(pacts || {}).forEach((info) => {
      const v = Number(info.opinionValue) || 0;
      (info.holders || []).forEach((h) => {
        const a = canon(h.from),
          b = canon(h.to);
        treaty[a + "|" + b] = (treaty[a + "|" + b] || 0) + v;
        treaty[b + "|" + a] = (treaty[b + "|" + a] || 0) + v;
      });
    });
    const undated = {};
    const dated = {};
    const months = new Set();
    (logEntries || []).forEach((e) => {
      if (e.category !== "opinion") return;
      const k = canon(e.family) + "|" + canon(e.target);
      const amount = Number(e.amount) || 0;
      if (e.month == null) undated[k] = (undated[k] || 0) + amount;
      else {
        (dated[k] = dated[k] || []).push({ month: Number(e.month), amount });
        months.add(Number(e.month));
      }
    });

    const baselineCache = {};
    function baseline(nameA, nameB) {
      const k = nameA + "|" + nameB;
      if (k in baselineCache) return baselineCache[k];
      const a = byName[nameA],
        b = byName[nameB];
      if (!a || !b) return (baselineCache[k] = null);
      const planetA = raceComp[a.planet] ? a.planet : null;
      const planetB = raceComp[b.planet] ? b.planet : null;
      const government =
        ((dip.governmentCompatibility || {})[a.government] || {})[b.government] ?? 0;
      const race =
        planetA && planetB
          ? weightedCompatibility(dip.raceCompatibility || {}, raceComp[planetA], raceComp[planetB])
          : 0;
      const religion =
        planetA && planetB
          ? weightedCompatibility(dip.religionCompatibility || {}, relComp[planetA], relComp[planetB])
          : 0;
      return (baselineCache[k] = { government, race, religion, total: government + race + religion });
    }
    function opinionAt(from, to, month) {
      from = canon(from);
      to = canon(to);
      const k = from + "|" + to;
      const base = baseline(from, to);
      let total = (base ? base.total : 0) + (treaty[k] || 0) + (undated[k] || 0);
      (dated[k] || []).forEach((d) => {
        if (d.month <= month) total += d.amount;
      });
      return total;
    }
    return {
      baseline,
      opinionAt,
      changeMonths: [...months].sort((a, b) => a - b),
    };
  }

  // ── INTERCEPT ───────────────────────────────────────────────────────────────
  // Earliest month a fleet leaving startPos at `dep`, flying straight at
  // constant speed, meets a target following posFn -- or null if that takes
  // longer than maxDur months (i.e. more than the jump's range).
  function solveIntercept(startPos, dep, speedAU, posFn, maxDur) {
    if (!(speedAU > 0)) return null;
    const speedSVG = speedAU * DS;
    const f = (t) => {
      const p = posFn(t);
      return Math.hypot(p.x - startPos.x, p.y - startPos.y) - speedSVG * (t - dep);
    };
    if (f(dep) <= 0) return { dep, eta: dep, point: posFn(dep), distAU: 0, startPos };
    const end = dep + maxDur;
    const step = Math.max(1 / 64, Math.min(0.5, maxDur / 8));
    let prev = dep;
    for (let t = dep + step; ; t += step) {
      const tt = t > end ? end : t;
      if (f(tt) <= 0) {
        let lo = prev,
          hi = tt;
        for (let i = 0; i < 26; i++) {
          const mid = (lo + hi) / 2;
          if (f(mid) > 0) lo = mid;
          else hi = mid;
        }
        return { dep, eta: hi, point: posFn(hi), distAU: speedAU * (hi - dep), startPos };
      }
      if (tt >= end) return null;
      prev = tt;
    }
  }

  // Earliest feasible jump from a source to a target departing no earlier
  // than t0 (and, if the source can't wait, exactly at t0), departing before
  // `deadline`. A cheap bound skips the solve when the target is too far
  // right now to be caught within range even if it flies straight at us.
  function earliestJump(fromPosFn, canWait, t0, toPosFn, toVmax, speedAU, rangeAU, deadline) {
    const maxDur = rangeAU == null ? RULES.SEARCH_HORIZON : rangeAU / speedAU;
    const tryAt = (dep) => {
      const s = fromPosFn(dep);
      if (rangeAU != null) {
        const d0 = dist(s, toPosFn(dep)) / DS;
        if ((d0 * speedAU) / (speedAU + toVmax) > rangeAU + 1e-9) return null;
      }
      return solveIntercept(s, dep, speedAU, toPosFn, maxDur);
    };
    const first = tryAt(t0);
    if (first || !canWait) return first;
    let prev = t0;
    for (let dep = t0 + RULES.WAIT_STEP; dep < deadline; dep += RULES.WAIT_STEP) {
      const r = tryAt(dep);
      if (r) {
        let lo = prev,
          hi = dep,
          best = r;
        for (let i = 0; i < 8; i++) {
          const mid = (lo + hi) / 2;
          const m = tryAt(mid);
          if (m) {
            hi = mid;
            best = m;
          } else lo = mid;
        }
        return best;
      }
      prev = dep;
    }
    return null;
  }

  // Tiny binary heap for the simulation's event queue.
  function createHeap(cmp) {
    const a = [];
    return {
      get size() {
        return a.length;
      },
      push(x) {
        a.push(x);
        let i = a.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (cmp(a[i], a[p]) >= 0) break;
          [a[i], a[p]] = [a[p], a[i]];
          i = p;
        }
      },
      pop() {
        const top = a[0];
        const last = a.pop();
        if (a.length) {
          a[0] = last;
          let i = 0;
          for (;;) {
            const l = 2 * i + 1,
              r = l + 1;
            let m = i;
            if (l < a.length && cmp(a[l], a[m]) < 0) m = l;
            if (r < a.length && cmp(a[r], a[m]) < 0) m = r;
            if (m === i) break;
            [a[i], a[m]] = [a[m], a[i]];
            i = m;
          }
        }
        return top;
      },
    };
  }

  // ── WORLD ───────────────────────────────────────────────────────────────────
  // cfg: { orbit, opinion, companies, pacts, fleetsFile, simEnd, canonical? }
  function createWorld(cfg) {
    const { orbit, opinion } = cfg;
    const canon = cfg.canonical || canonicalFamilyName;
    const pacts = cfg.pacts || {};
    const simEnd = Number(cfg.simEnd);
    const bodies = orbit.bodies;
    const bodyPos = orbit.bodyPos;
    const helio = orbit.helio;
    const CONTACT_SVG = RULES.CONTACT_AU * DS;

    const companiesByName = {};
    (cfg.companies || []).forEach((c) => (companiesByName[c.name] = c));
    const idByName = {};
    Object.values(bodies).forEach((b) => {
      if (b.name) idByName[String(b.name).trim().toLowerCase()] = b.id;
    });
    const homeCache = {};
    function homeOf(owner) {
      if (owner in homeCache) return homeCache[owner];
      const c = companiesByName[owner];
      return (homeCache[owner] =
        c && c.planet ? idByName[c.planet.trim().toLowerCase()] || null : null);
    }
    const ownerOf = (id) => canon((bodies[id] && bodies[id].owner) || "");
    const label = (id) =>
      (bodies[id] && bodies[id].name) || (fleetsById[id] && fleetsById[id].name) || id || "?";

    const placeIds = Object.keys(bodies).filter((id) => id !== "sun");
    const stopIds = placeIds.filter((id) => bodies[id].type !== "point");
    function militaryBasesOf(owner) {
      return placeIds.filter((id) => bodies[id].type === "military" && ownerOf(id) === owner);
    }
    function supportPlacesOf(owner) {
      const ids = [];
      const home = homeOf(owner);
      if (home) ids.push(home);
      militaryBasesOf(owner).forEach((id) => {
        if (!ids.includes(id)) ids.push(id);
      });
      return ids;
    }
    const labsByOwner = {};
    placeIds.forEach((id) => {
      if (bodies[id].type === "arcane") (labsByOwner[ownerOf(id)] = labsByOwner[ownerOf(id)] || []).push(id);
    });
    const allyPairs = new Set();
    RULES.ALLY_PACTS.forEach((name) =>
      ((pacts[name] && pacts[name].holders) || []).forEach((h) => {
        allyPairs.add(canon(h.from) + "|" + canon(h.to));
        allyPairs.add(canon(h.to) + "|" + canon(h.from));
      }),
    );
    const isAlly = (a, b) => allyPairs.has(a + "|" + b);
    const spelljammer = new Set();
    ((pacts[RULES.SPELLJAMMER_PACT] && pacts[RULES.SPELLJAMMER_PACT].holders) || []).forEach((h) => {
      spelljammer.add(canon(h.from));
      spelljammer.add(canon(h.to));
    });
    // Other labs a fleet of `fleetOwner` can jump to, for free, from labId.
    function arcaneLinksFrom(labId, fleetOwner) {
      if (!bodies[labId] || bodies[labId].type !== "arcane") return [];
      const x = ownerOf(labId);
      if (!(x === fleetOwner || isAlly(fleetOwner, x))) return [];
      return (labsByOwner[x] || []).filter((id) => id !== labId);
    }

    // Opinions only change at a few dated months, so open-stop sets are
    // cached per (owner, opinion epoch).
    const changeMonths = opinion.changeMonths || [];
    function epochOf(month) {
      let lo = 0,
        hi = changeMonths.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (changeMonths[mid] <= month) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }
    const openCache = new Map();
    function openStops(owner, month) {
      const key = owner + "|" + epochOf(month);
      if (openCache.has(key)) return openCache.get(key);
      const set = new Set();
      stopIds.forEach((id) => {
        const host = ownerOf(id);
        if (host === owner || opinion.opinionAt(host, owner, month) >= 0) set.add(id);
      });
      const home = homeOf(owner);
      if (home) set.add(home);
      openCache.set(key, set);
      return set;
    }
    const isOpenStop = (id, owner, month) => openStops(owner, month).has(id);

    // ── fleets ──
    const archetypes = (cfg.fleetsFile && cfg.fleetsFile.archetypes) || {};
    const fleets = [];
    Object.entries((cfg.fleetsFile && cfg.fleetsFile.fleets) || {}).forEach(([ownerRaw, list]) =>
      (list || []).forEach((raw) => {
        const owner = canon(ownerRaw);
        const a = archetypes[raw.type] || {};
        const pick = (k, d) => (k in raw ? raw[k] : k in a ? a[k] : d);
        const range = pick("range", null);
        const bonusRange = pick("bonusRange", null);
        const spawn = raw.spawn || {};
        fleets.push({
          id: raw.id,
          name: raw.name || raw.id,
          owner,
          type: raw.type || null,
          typeLabel: a.label || raw.type || "personalizzata",
          speed: Number(pick("speed", RULES.DEFAULT_SPEED)) || RULES.DEFAULT_SPEED,
          range: range == null ? null : Number(range),
          bonusRange: bonusRange == null ? null : Number(bonusRange),
          bonus: pick("bonus", "") || "",
          spawn: {
            month: spawn.month == null ? null : Number(spawn.month),
            at: String(spawn.at || homeOf(owner) || "").toLowerCase(),
          },
          orders: (raw.orders || [])
            .map((o, i) => ({ ...o, month: Number(o.month), _i: i }))
            .sort((x, y) => x.month - y.month || x._i - y._i),
        });
      }),
    );
    const fleetsById = {};
    fleets.forEach((f) => (fleetsById[f.id] = f));

    // ── PATHFINDER ────────────────────────────────────────────────────────────
    // Time-dependent earliest-arrival search (Dijkstra) over open stops.
    // origin: {bodyId} | {pos} (holding in space, may wait) |
    //         {moving:true, pos, rangeLeft} (mid-jump: leaves now, partial range)
    // dest:   {bodyId} | {pos} (a fixed point) | {anyOpen:true}
    function planRoute(fleet, origin, t0, dest, opts) {
      opts = opts || {};
      const owner = fleet.owner,
        speed = fleet.speed,
        range = fleet.range;
      if (dest.bodyId && origin.bodyId === dest.bodyId && !origin.moving)
        return { legs: [], arrival: t0, destId: dest.bodyId };
      const open = openStops(owner, opts.opinionMonth != null ? opts.opinionMonth : t0);
      const horizonEnd = t0 + RULES.SEARCH_HORIZON;
      const nodes = new Map();
      const bodyNode = (key, id, isStop) => {
        const h = helio(id);
        return { key, bodyId: id, posFn: (t) => bodyPos(id, t), vmax: h.vmax, rmin: h.rmin, rmax: h.rmax, canWait: true, range, isStop };
      };
      const pointNode = (key, pos, canWait, rng) => {
        const r = dist(pos, { x: CENTER, y: CENTER }) / DS;
        return { key, bodyId: null, pos, posFn: () => pos, vmax: 0, rmin: r, rmax: r, canWait, range: rng, isStop: false };
      };
      open.forEach((id) => nodes.set(id, bodyNode(id, id, true)));
      let originKey;
      if (origin.moving) {
        originKey = "@O";
        nodes.set("@O", pointNode("@O", origin.pos, false, origin.rangeLeft == null ? null : Math.max(0, origin.rangeLeft)));
      } else if (origin.bodyId && open.has(origin.bodyId)) originKey = origin.bodyId;
      else if (origin.bodyId) {
        originKey = "@O";
        nodes.set("@O", bodyNode("@O", origin.bodyId, false));
      } else {
        originKey = "@O";
        nodes.set("@O", pointNode("@O", origin.pos, true, range));
      }
      let destKey = null;
      if (dest.bodyId) {
        if (open.has(dest.bodyId)) destKey = dest.bodyId;
        else {
          destKey = "@D";
          nodes.set("@D", bodyNode("@D", dest.bodyId, false));
        }
      } else if (dest.pos) {
        destKey = "@D";
        nodes.set("@D", pointNode("@D", dest.pos, false, 0));
      }
      const best = new Map([[originKey, t0]]);
      const prev = new Map();
      const done = new Set();
      for (;;) {
        let u = null,
          ut = Infinity;
        for (const [k, t] of best) if (!done.has(k) && t < ut) {
          u = k;
          ut = t;
        }
        if (u == null) return null;
        const nu = nodes.get(u);
        if ((destKey && u === destKey) || (dest.anyOpen && nu.isStop)) {
          const legs = [];
          for (let k = u; prev.has(k); k = prev.get(k).from) legs.unshift(prev.get(k).leg);
          return { legs, arrival: ut, destId: dest.anyOpen ? nu.bodyId : dest.bodyId || null };
        }
        done.add(u);
        if (u === "@D") continue;
        if (nu.isStop) {
          arcaneLinksFrom(u, owner).forEach((w) => {
            const wk = open.has(w) ? w : dest.bodyId === w ? "@D" : null;
            if (!wk || done.has(wk) || ut >= (best.get(wk) ?? Infinity)) return;
            best.set(wk, ut);
            prev.set(wk, {
              from: u,
              leg: { arcane: true, fromId: u, toId: w, dep: ut, eta: ut, startPos: bodyPos(u, ut), endPos: bodyPos(w, ut), distAU: 0, rangeAtDep: range },
            });
          });
        }
        const destBest = destKey ? best.get(destKey) ?? Infinity : Infinity;
        for (const [vk, nv] of nodes) {
          if (vk === u || vk === originKey || done.has(vk)) continue;
          if (!nv.isStop && vk !== "@D") continue;
          if (nu.range != null && Math.max(0, nu.rmin - nv.rmax, nv.rmin - nu.rmax) > nu.range + 1e-9) continue;
          const deadline = Math.min(best.get(vk) ?? Infinity, destBest, horizonEnd);
          if (ut >= deadline) continue;
          const j = earliestJump(nu.posFn, nu.canWait, ut, nv.posFn, nv.vmax, speed, nu.range, deadline);
          if (j && j.eta < (best.get(vk) ?? Infinity)) {
            best.set(vk, j.eta);
            prev.set(vk, {
              from: u,
              leg: { fromId: nu.bodyId, toId: nv.bodyId, dep: j.dep, eta: j.eta, startPos: j.startPos, endPos: j.point, distAU: j.distAU, rangeAtDep: nu.range },
            });
          }
        }
      }
    }

    // ── SIMULATION ────────────────────────────────────────────────────────────
    // Every fleet is simulated together in one chronological event loop,
    // because a contact can stop a fleet that was never given an order.
    // Each fleet has one current activity; when an event changes it, the old
    // one is "closed" into dated segments the map later reads:
    //   {mode:'absent'} | {mode:'body', bodyId, waitFor?} | {mode:'point', pos}
    //   | {mode:'course', startPos, endPos, dep, eta, toId, rangeAtDep}
    // each with from/to months and the tripId it belongs to (for trails).
    const F = {};
    const allEvents = [];
    fleets.forEach((f) => {
      F[f.id] = {
        f,
        segs: [],
        errors: [],
        events: [],
        teleports: [],
        trips: {},
        tripSeq: 0,
        disabledIntervals: [],
        frozenIntervals: [],
        absentIntervals: [],
        act: null,
        deferred: null,
        rejected: null,
        disabled: null,
        frozen: null,
        destroyed: false,
        chaseVersion: 0,
        blockVersion: 0,
      };
    });
    const heap = createHeap((a, b) => a.t - b.t || a.p - b.p || a.seq - b.seq);
    let seq = 0;
    const schedule = (t, p, kind, data) => heap.push({ t, p, kind, seq: seq++, ...data });

    function err(fs, month, message) {
      fs.errors.push({ month, message });
    }
    function event(fs, month, kind, text) {
      fs.events.push({ month, kind, fleetId: fs.f.id, text });
    }
    function newTrip(fs, info) {
      const id = fs.f.id + "#" + ++fs.tripSeq;
      fs.trips[id] = { id, plans: [], ...info };
      return id;
    }

    // Where a fleet is and what it's doing at t, from its CURRENT activity.
    function routeSituation(act, t, f) {
      const legs = act.plan.legs;
      if (!legs.length || t < legs[0].dep) {
        if (act.origin.bodyId)
          return { pos: bodyPos(act.origin.bodyId, t), bodyId: act.origin.bodyId, moving: false, rangeLeft: f.range };
        return { pos: act.origin.pos, bodyId: null, moving: false, rangeLeft: f.range };
      }
      for (let k = 0; k < legs.length; k++) {
        const L = legs[k];
        if (t < L.dep) {
          const at = legs[k - 1].toId;
          return { pos: bodyPos(at, t), bodyId: at, moving: false, rangeLeft: f.range };
        }
        if (t < L.eta) {
          const frac = (t - L.dep) / (L.eta - L.dep);
          return {
            pos: lerp(L.startPos, L.endPos, frac),
            bodyId: null,
            moving: true,
            rangeLeft: L.rangeAtDep == null ? null : L.rangeAtDep - f.speed * (t - L.dep),
            legToId: L.toId,
            legEta: L.eta,
          };
        }
      }
      const last = legs[legs.length - 1];
      if (last.toId) return { pos: bodyPos(last.toId, t), bodyId: last.toId, moving: false, rangeLeft: f.range };
      return { pos: last.endPos, bodyId: null, moving: false, rangeLeft: f.range };
    }
    function piecePos(piece, t) {
      if (piece.k === "park") return piece.bodyId ? bodyPos(piece.bodyId, t) : piece.pos;
      if (piece.k === "leg") {
        const L = piece.leg;
        if (t >= L.eta) return L.toId ? bodyPos(L.toId, t) : L.endPos;
        return lerp(L.startPos, L.endPos, Math.max(0, (t - L.dep) / (L.eta - L.dep)));
      }
      const pts = piece.pts;
      const last = pts[pts.length - 1];
      if (t >= last.t) return last.bodyId ? bodyPos(last.bodyId, t) : last.pos;
      for (let i = pts.length - 1; i > 0; i--) {
        if (t >= pts[i - 1].t) {
          const a = pts[i - 1],
            b = pts[i];
          if (a.bodyId && a.bodyId === b.bodyId) return bodyPos(a.bodyId, t);
          return lerp(a.pos, b.pos, (t - a.t) / (b.t - a.t || 1));
        }
      }
      return pts[0].pos;
    }
    function chaseSituation(act, t, f) {
      const p = act.cur;
      if (p.k === "park")
        return { pos: piecePos(p, t), bodyId: p.bodyId || null, moving: false, rangeLeft: p.bodyId ? f.range : act.rangeLeft };
      if (p.k === "leg") {
        const L = p.leg;
        if (t >= L.eta) return { pos: piecePos(p, t), bodyId: L.toId, moving: false, rangeLeft: f.range };
        return {
          pos: piecePos(p, t),
          bodyId: null,
          moving: true,
          rangeLeft: L.rangeAtDep == null ? null : L.rangeAtDep - f.speed * (t - L.dep),
          legToId: L.toId,
          legEta: L.eta,
        };
      }
      const last = p.pts[p.pts.length - 1];
      return { pos: piecePos(p, t), bodyId: last.bodyId || null, moving: !last.bodyId, rangeLeft: last.bodyId ? f.range : act.rangeLeft };
    }
    function situationAt(fs, t) {
      const act = fs.act;
      if (!act || act.kind === "absent") return null;
      if (act.kind === "idle")
        return act.bodyId
          ? { pos: bodyPos(act.bodyId, t), bodyId: act.bodyId, moving: false, rangeLeft: fs.f.range }
          : { pos: act.pos, bodyId: null, moving: false, rangeLeft: fs.f.range };
      if (act.kind === "route") return routeSituation(act, t, fs.f);
      return chaseSituation(act, t, fs.f);
    }
    const posAt = (fs, t) => {
      const s = situationAt(fs, t);
      return s ? s.pos : null;
    };
    function originFrom(s) {
      if (!s) return null;
      if (s.moving) return { moving: true, pos: s.pos, rangeLeft: s.rangeLeft, legToId: s.legToId || null, legEta: s.legEta };
      if (s.bodyId) return { bodyId: s.bodyId };
      return { pos: s.pos };
    }

    // Turns the current activity into segments up to month m.
    function closeAct(fs, m) {
      const act = fs.act;
      fs.chaseVersion++;
      if (!act) return;
      const out = [];
      const push = (s) => {
        const a = Math.max(s.from, act.start),
          b = Math.min(s.to, m);
        if (b > a) out.push({ ...s, from: a, to: b });
      };
      if (act.kind === "absent") push({ mode: "absent", from: act.start, to: m });
      else if (act.kind === "idle")
        // An idle fleet keeps its last trip's id only so the trail it flew
        // (e.g. a chase that ended in contact) stays drawn -- trailOnly.
        push(
          act.bodyId
            ? { mode: "body", bodyId: act.bodyId, from: act.start, to: m, tripId: act.tripId || null, trailOnly: !!act.tripId }
            : { mode: "point", pos: act.pos, from: act.start, to: m, tripId: act.tripId || null, trailOnly: !!act.tripId },
        );
      else if (act.kind === "route") {
        const legs = act.plan.legs;
        const trip = act.tripId;
        const firstDep = legs.length ? legs[0].dep : Infinity;
        const wait = legs.length && firstDep > act.start + 1e-6 ? { toId: legs[0].toId, dep: firstDep } : null;
        push(
          act.origin.bodyId
            ? { mode: "body", bodyId: act.origin.bodyId, from: act.start, to: firstDep, tripId: trip, waitFor: wait }
            : { mode: "point", pos: act.origin.pos, from: act.start, to: firstDep, tripId: trip, waitFor: wait },
        );
        legs.forEach((L, k) => {
          if (L.arcane) {
            if (L.dep < m) fs.teleports.push({ month: L.dep, fromPos: L.startPos, toId: L.toId, kind: "arcane" });
          } else
            push({ mode: "course", from: L.dep, to: L.eta, startPos: L.startPos, endPos: L.endPos, dep: L.dep, eta: L.eta, toId: L.toId, rangeAtDep: L.rangeAtDep, tripId: trip });
          const nextDep = k + 1 < legs.length ? legs[k + 1].dep : Infinity;
          const more = k + 1 < legs.length;
          const w = more && nextDep > L.eta + 1e-6 ? { toId: legs[k + 1].toId, dep: nextDep } : null;
          push(
            L.toId
              ? { mode: "body", bodyId: L.toId, from: L.eta, to: nextDep, tripId: more ? trip : null, waitFor: w }
              : { mode: "point", pos: L.endPos, from: L.eta, to: nextDep, tripId: more ? trip : null, waitFor: w },
          );
        });
        if (legs.length && firstDep < m && firstDep >= act.start - 1e-9) {
          const tripInfo = fs.trips[trip];
          const via = legs.slice(0, -1).filter((L) => L.toId).map((L) => label(L.toId));
          const viaText = via.length ? ` (via ${via.join(" → ")})` : "";
          const destName = tripInfo ? tripInfo.destLabel : label(legs[legs.length - 1].toId);
          if (act.isReplan) {
            if (act.announce) event(fs, act.start, "replan", `↺ ${fs.f.name} (${fs.f.owner}) ricalcola la rotta verso ${destName}${viaText}.`);
          } else if (act.purpose === "move")
            event(fs, firstDep, "depart", `⚔ ${fs.f.name} (${fs.f.owner}) parte verso ${destName}${viaText}.`);
        }
        legs.forEach((L) => {
          if (L.arcane && L.dep < m)
            event(fs, L.dep, "arcane", `⚡ ${fs.f.name} (${fs.f.owner}) attraversa la rete arcana: ${label(L.fromId)} → ${label(L.toId)}.`);
        });
      } else if (act.kind === "chase") {
        act.pieces.push(act.cur);
        act.pieces.forEach((p, i) => {
          const end = i + 1 < act.pieces.length ? act.pieces[i + 1].from : m;
          const trip = act.tripId;
          if (p.k === "park")
            push(p.bodyId ? { mode: "body", bodyId: p.bodyId, from: p.from, to: end, tripId: trip } : { mode: "point", pos: p.pos, from: p.from, to: end, tripId: trip });
          else if (p.k === "leg") {
            const L = p.leg;
            if (L.arcane) {
              fs.teleports.push({ month: L.dep, fromPos: L.startPos, toId: L.toId, kind: "arcane" });
              push({ mode: "body", bodyId: L.toId, from: L.dep, to: end, tripId: trip });
            } else {
              push({ mode: "course", from: L.dep, to: Math.min(L.eta, end), startPos: L.startPos, endPos: L.endPos, dep: L.dep, eta: L.eta, toId: L.toId, rangeAtDep: L.rangeAtDep, tripId: trip, chase: true });
              if (L.toId) push({ mode: "body", bodyId: L.toId, from: L.eta, to: end, tripId: trip });
            }
          } else {
            const pts = p.pts;
            for (let j = 0; j + 1 < pts.length; j++) {
              const a = pts[j],
                b = pts[j + 1];
              if (a.bodyId && a.bodyId === b.bodyId) push({ mode: "body", bodyId: a.bodyId, from: a.t, to: b.t, tripId: trip });
              else
                push({ mode: "course", from: a.t, to: b.t, startPos: a.pos, endPos: b.pos, dep: a.t, eta: b.t, toId: null, rangeAtDep: a.rangeLeft, tripId: trip, chase: true });
            }
            const last = pts[pts.length - 1];
            push(last.bodyId ? { mode: "body", bodyId: last.bodyId, from: last.t, to: end, tripId: trip } : { mode: "point", pos: last.pos, from: last.t, to: end, tripId: trip });
          }
        });
      }
      out.forEach((s) => fs.segs.push(s));
      fs.act = null;
    }
    function setIdle(fs, m, where, tripId) {
      fs.act = { kind: "idle", start: m, bodyId: where.bodyId || null, pos: where.bodyId ? null : where.pos, tripId: tripId || null };
    }
    function startFreeze(fs, m) {
      if (!fs.frozen) {
        fs.frozen = { from: m, until: Infinity };
        fs.frozenIntervals.push(fs.frozen);
      }
    }
    function endFreeze(fs, m) {
      if (fs.frozen) {
        fs.frozen.until = m;
        fs.frozen = null;
      }
    }

    // Plan from `origin`; a fleet that can't route from mid-jump finishes the
    // jump it's on and plans from that stop instead.
    function planFrom(fs, origin, m, dest) {
      const plan = planRoute(fs.f, origin, m, dest);
      if (plan || !origin.moving || !origin.legToId) return plan;
      const after = planRoute(fs.f, { bodyId: origin.legToId }, origin.legEta, dest, { opinionMonth: m });
      if (!after) return null;
      const lead = {
        fromId: null,
        toId: origin.legToId,
        dep: m,
        eta: origin.legEta,
        startPos: origin.pos,
        endPos: bodyPos(origin.legToId, origin.legEta),
        distAU: fs.f.speed * (origin.legEta - m),
        rangeAtDep: origin.rangeLeft,
      };
      return { legs: [lead, ...after.legs], arrival: after.arrival, destId: after.destId };
    }
    function finishJumpPlan(fs, origin, m) {
      return {
        legs: [{ fromId: null, toId: origin.legToId, dep: m, eta: origin.legEta, startPos: origin.pos, endPos: bodyPos(origin.legToId, origin.legEta), distAU: fs.f.speed * (origin.legEta - m), rangeAtDep: origin.rangeLeft }],
        arrival: origin.legEta,
        destId: origin.legToId,
      };
    }
    function beginRoute(fs, m, origin, plan, meta) {
      closeAct(fs, m);
      const tripId = meta.tripId || newTrip(fs, { purpose: meta.purpose, start: m, destLabel: meta.destLabel, destId: meta.destId || null });
      const trip = fs.trips[tripId];
      trip.plans.push({ madeAt: m, legs: plan.legs, arrival: plan.arrival });
      if (plan.destId && meta.purpose === "retreat") {
        trip.destId = plan.destId;
        trip.destLabel = label(plan.destId);
      }
      const actOrigin = origin.moving ? { pos: origin.pos } : origin.bodyId ? { bodyId: origin.bodyId } : { pos: origin.pos };
      if (!plan.legs.length) {
        setIdle(fs, m, actOrigin, null);
        return;
      }
      fs.act = { kind: "route", start: m, plan, origin: actOrigin, purpose: meta.purpose, dest: meta.dest, tripId, isReplan: !!meta.isReplan, announce: !!meta.announce, order: meta.order || null };
    }

    function destOfOrder(fs, o) {
      const target = o.target === "home" ? homeOf(fs.f.owner) : String(o.target || "").toLowerCase();
      return bodies[target] && target !== "sun" ? target : null;
    }

    function startMove(fs, o, m, quiet) {
      const target = destOfOrder(fs, o);
      if (!target) {
        if (fleetsById[o.target]) err(fs, m, `Per inseguire una flotta usa l'azione "follow" (ordine del mese ${fmtMonth(o.month)}).`);
        else err(fs, m, `Obiettivo "${o.target}" non riconosciuto.`);
        return false;
      }
      const origin = originFrom(situationAt(fs, m));
      const plan = planFrom(fs, origin, m, { bodyId: target });
      if (!plan) {
        if (!quiet)
          err(fs, m, `Nessuna rotta verso ${label(target)}: nessuna catena di scali aperti con salti entro ${fs.f.range} UA. Riprova al prossimo cambio di opinione.`);
        fs.rejected = o;
        return false;
      }
      fs.rejected = null;
      beginRoute(fs, m, origin, plan, { purpose: "move", dest: { bodyId: target }, destLabel: label(target), destId: target, order: o });
      return true;
    }

    function startFollow(fs, o, m) {
      const tgt = F[o.target];
      if (!tgt || o.target === fs.f.id) {
        err(fs, m, `Flotta bersaglio "${o.target}" non trovata.`);
        return;
      }
      const s = situationAt(fs, m);
      closeAct(fs, m);
      const tripId = newTrip(fs, { purpose: "follow", start: m, destLabel: tgt.f.name, targetFleetId: tgt.f.id });
      let cur;
      if (s.moving && s.legToId)
        cur = { k: "leg", from: m, leg: { fromId: null, toId: s.legToId, dep: m, eta: s.legEta, startPos: s.pos, endPos: bodyPos(s.legToId, s.legEta), rangeAtDep: s.rangeLeft } };
      else cur = { k: "park", from: m, bodyId: s.bodyId, pos: s.bodyId ? null : s.pos };
      fs.act = { kind: "chase", start: m, targetId: tgt.f.id, tripId, pieces: [], cur, rangeLeft: s.rangeLeft, mode: "hunt", nextReplanAt: m, warnedNoRoute: false };
      event(fs, m, "follow", `🎯 ${fs.f.name} (${fs.f.owner}) si mette all'inseguimento di ${tgt.f.name} (${tgt.f.owner}).`);
      schedule(m, 4, "chase", { id: fs.f.id, v: fs.chaseVersion });
    }

    function teleportToBase(fs, o, m) {
      const base = String(o.target || "").toLowerCase();
      if (!bodies[base] || bodies[base].type !== "military" || ownerOf(base) !== fs.f.owner) {
        err(fs, m, `Teletrasporto non valido: "${o.target}" non è una base militare di ${fs.f.owner}.`);
        return;
      }
      const from = posAt(fs, m);
      closeAct(fs, m);
      setIdle(fs, m, { bodyId: base });
      fs.teleports.push({ month: m, fromPos: from, toId: base, kind: "base" });
      event(fs, m, "teleport", `⚡ ${fs.f.name} (${fs.f.owner}) usa il Salto di Richiamo verso ${label(base)}.`);
    }

    function scheduleUnblock(fs) {
      fs.blockVersion++;
      if (fs.disabled.until <= simEnd) schedule(fs.disabled.until, 1, "unblock", { id: fs.f.id, v: fs.blockVersion });
    }
    function disable(fs, o, m) {
      const block = disabledMonths(o.height, spelljammer.has(fs.f.owner));
      endFreeze(fs, m);
      const origin = originFrom(situationAt(fs, m));
      const plan = planFrom(fs, origin, m, { anyOpen: true });
      let arrival = m,
        destId = origin.bodyId || null;
      if (plan) {
        beginRoute(fs, m, origin, plan, { purpose: "retreat", dest: { anyOpen: true }, destLabel: label(plan.destId), destId: plan.destId });
        arrival = plan.arrival;
        destId = plan.destId;
      } else {
        closeAct(fs, m);
        setIdle(fs, m, origin.bodyId ? { bodyId: origin.bodyId } : { pos: origin.pos });
        err(fs, m, "Disabilitata senza scali aperti raggiungibili: resta bloccata sul posto.");
      }
      const prevUntil = fs.disabled ? fs.disabled.until : -Infinity;
      if (!fs.disabled) {
        fs.disabled = { from: m };
        fs.disabledIntervals.push(fs.disabled);
      }
      Object.assign(fs.disabled, { arrival, block, destId, until: Math.max(prevUntil, arrival + block) });
      scheduleUnblock(fs);
      event(fs, m, "disable", `⏸ ${fs.f.name} (${fs.f.owner}) è disabilitata: ripiega su ${destId ? label(destId) : "il punto in cui si trova"} e resta bloccata ${block} mesi (fino al mese ${fmtMonth(fs.disabled.until)}).`);
    }
    function unblock(fs, m) {
      fs.disabled = null;
      event(fs, m, "unblock", `▶ ${fs.f.name} (${fs.f.owner}) torna operativa.`);
      const o = fs.deferred;
      fs.deferred = null;
      if (o) handleOrder(fs, o, m);
    }
    function destroy(fs, m) {
      closeAct(fs, m);
      fs.act = { kind: "absent", start: m };
      fs.destroyed = true;
      fs.absentIntervals.push({ from: m, to: Infinity, destroyed: true });
      if (fs.disabled) {
        fs.disabled.until = Math.min(fs.disabled.until, m);
        fs.disabled = null;
        fs.blockVersion++;
      }
      endFreeze(fs, m);
      fs.deferred = null;
      fs.rejected = null;
      event(fs, m, "destroy", `💥 ${fs.f.name} (${fs.f.owner}) è stata distrutta.`);
    }
    function spawn(fs, m) {
      if (fs.destroyed) return;
      const at = fs.f.spawn.at;
      closeAct(fs, m);
      setIdle(fs, m, { bodyId: bodies[at] ? at : homeOf(fs.f.owner) });
      event(fs, m, "spawn", `🚀 ${fs.f.name} (${fs.f.owner}) entra in servizio a ${label(at)}.`);
      const o = fs.deferred;
      fs.deferred = null;
      if (o) handleOrder(fs, o, m);
    }

    function handleOrder(fs, o, m) {
      if (fs.destroyed) {
        err(fs, m, `Ordine del mese ${fmtMonth(o.month)} ignorato: la flotta è distrutta.`);
        return;
      }
      if (o.action === "destroy") return destroy(fs, m);
      if (fs.act.kind === "absent") {
        fs.deferred = o;
        return;
      }
      if (o.action === "disable") return disable(fs, o, m);
      if (fs.disabled) {
        fs.deferred = o;
        event(fs, m, "deferred", `⏳ ${fs.f.name}: ordine rinviato alla fine del blocco (mese ${fmtMonth(fs.disabled.until)}).`);
        return;
      }
      endFreeze(fs, m);
      if (o.action === "move") startMove(fs, o, m);
      else if (o.action === "follow") {
        fs.rejected = null;
        startFollow(fs, o, m);
      } else if (o.action === "teleport") {
        fs.rejected = null;
        teleportToBase(fs, o, m);
      } else err(fs, m, `Azione sconosciuta "${o.action}" (mese ${fmtMonth(o.month)}).`);
    }

    // Every dated opinion change: routes in progress replan, rejected moves retry.
    function onOpinionChange(m) {
      Object.values(F).forEach((fs) => {
        const act = fs.act;
        if (act && act.kind === "route" && m < act.plan.arrival) {
          const origin = originFrom(routeSituation(act, m, fs.f));
          let plan = planFrom(fs, origin, m, act.dest);
          let lost = false;
          if (!plan) {
            lost = true;
            plan = origin.moving && origin.legToId ? finishJumpPlan(fs, origin, m) : { legs: [], arrival: m, destId: origin.bodyId || null };
          }
          const oldIds = act.plan.legs.filter((L) => L.eta > m).map((L) => L.toId).join(">");
          const newIds = plan.legs.map((L) => L.toId).join(">");
          const same = !lost && oldIds === newIds && Math.abs(plan.arrival - act.plan.arrival) < 1e-6;
          if (!same) {
            const purpose = act.purpose;
            const trip = fs.trips[act.tripId];
            beginRoute(fs, m, origin, plan, { purpose, dest: act.dest, tripId: act.tripId, isReplan: true, announce: !lost, order: act.order });
            if (lost) {
              err(fs, m, `Rotta verso ${trip ? trip.destLabel : "?"} interrotta: nessuno scalo aperto disponibile. Riprova al prossimo cambio di opinione.`);
              if (purpose === "move" && act.order) fs.rejected = act.order;
            }
            if (purpose === "retreat" && fs.disabled) {
              fs.disabled.arrival = plan.arrival;
              fs.disabled.destId = plan.destId;
              fs.disabled.until = plan.arrival + fs.disabled.block;
              scheduleUnblock(fs);
            }
          }
        } else if (fs.rejected && !fs.disabled && !fs.destroyed && act && act.kind !== "absent") {
          const o = fs.rejected;
          if (o.action === "move") startMove(fs, o, m, true);
        }
      });
    }

    // One pursuit step (see "follow" in the header).
    function stopChase(fs, m, reason) {
      const s = chaseSituation(fs.act, m, fs.f);
      const trip = fs.act.tripId;
      closeAct(fs, m);
      setIdle(fs, m, s.bodyId ? { bodyId: s.bodyId } : { pos: s.pos }, trip);
      err(fs, m, `Inseguimento interrotto: ${reason}.`);
    }
    function switchPiece(act, piece) {
      act.pieces.push(act.cur);
      act.cur = piece;
    }
    function startHop(act, L, m, f) {
      if (L.arcane) {
        switchPiece(act, { k: "leg", from: m, leg: { ...L, dep: m, eta: m, arcane: true } });
        switchPiece(act, { k: "park", from: m, bodyId: L.toId, pos: null });
        act.rangeLeft = f.range;
        act.nextReplanAt = m;
        return;
      }
      switchPiece(act, { k: "leg", from: m, leg: L });
      act.nextReplanAt = m + RULES.HOP_REPLAN_MONTHS;
    }
    function contact(fs, tgt, m, me) {
      const act = fs.act;
      const tSit = situationAt(tgt, m);
      const hostile = opinion.opinionAt(tgt.f.owner, fs.f.owner, m) < 0;
      if (!hostile) {
        if (act.mode !== "shadow")
          event(fs, m, "escort", `🤝 ${fs.f.name} (${fs.f.owner}) raggiunge ${tgt.f.name} (${tgt.f.owner}) e la affianca.`);
        act.mode = "shadow";
        switchPiece(act, { k: "shadow", from: m, pts: [{ t: m, pos: tSit.pos, bodyId: tSit.bodyId, rangeLeft: act.rangeLeft }] });
        if (tSit.bodyId) act.rangeLeft = fs.f.range;
        return false;
      }
      const trip = act.tripId;
      closeAct(fs, m);
      setIdle(fs, m, tSit.bodyId ? { bodyId: tSit.bodyId } : { pos: me.pos }, trip);
      fs.rejected = null;
      startFreeze(fs, m);
      if (!tgt.disabled) {
        const tTrip = tgt.act && tgt.act.tripId;
        closeAct(tgt, m);
        setIdle(tgt, m, tSit.bodyId ? { bodyId: tSit.bodyId } : { pos: tSit.pos }, tTrip);
        tgt.rejected = null;
        startFreeze(tgt, m);
      }
      const text = `⚔ Contatto: ${fs.f.name} (${fs.f.owner}) intercetta ${tgt.f.name} (${tgt.f.owner}) — entrambe ferme fino a un nuovo ordine.`;
      event(fs, m, "contact", text);
      return true;
    }
    function chaseTick(fs, m) {
      const act = fs.act;
      const f = fs.f;
      const range = f.range;
      const tgt = F[act.targetId];
      const tPos = posAt(tgt, m);
      if (!tPos) return stopChase(fs, m, `${tgt.f.name} non è più sulla mappa`);
      if (act.cur.k === "leg" && m >= act.cur.leg.eta - 1e-9) {
        const L = act.cur.leg;
        switchPiece(act, { k: "park", from: L.eta, bodyId: L.toId, pos: L.toId ? null : L.endPos });
        act.rangeLeft = range;
        act.nextReplanAt = m;
      }
      const me = chaseSituation(act, m, f);
      const next = Math.min(m + RULES.CHASE_TICK, simEnd);
      const again = () => {
        if (next > m) schedule(next, 4, "chase", { id: f.id, v: fs.chaseVersion });
      };
      const d = dist(me.pos, tPos);

      if (act.mode === "shadow") {
        const ts = situationAt(tgt, m);
        const pts = act.cur.k === "shadow" ? act.cur.pts : null;
        if (!pts) {
          // came back from resupplying: hunt again
          act.mode = "hunt";
        } else {
          const prevPt = pts[pts.length - 1];
          if (ts.bodyId) act.rangeLeft = range;
          else if (range != null) act.rangeLeft -= dist(prevPt.pos, ts.pos) / DS;
          pts.push({ t: m, pos: ts.pos, bodyId: ts.bodyId, rangeLeft: act.rangeLeft });
          if (range != null && act.rangeLeft < RULES.SHADOW_BREAKOFF * range) {
            const p = planRoute(f, { moving: true, pos: ts.pos, rangeLeft: act.rangeLeft }, m, { anyOpen: true });
            if (p && p.legs.length) {
              act.mode = "resupply";
              event(fs, m, "resupply", `⛽ ${f.name} (${f.owner}) si stacca da ${tgt.f.name} per rifornirsi a ${label(p.destId)}.`);
              startHop(act, p.legs[0], m, f);
            } else if (act.rangeLeft <= 0) return stopChase(fs, m, "raggio esaurito durante la scorta");
          }
          return again();
        }
      }
      if (act.mode === "resupply" && act.cur.k === "park") act.mode = "hunt";

      if (act.mode !== "shadow" && d <= CONTACT_SVG) {
        if (contact(fs, tgt, m, me)) return;
        return again();
      }

      const rl = me.rangeLeft == null ? Infinity : me.rangeLeft * DS;
      if (act.mode === "hunt" && d <= rl) {
        if (act.cur.k !== "pursue") {
          switchPiece(act, { k: "pursue", from: m, pts: [{ t: m, pos: me.pos, rangeLeft: me.rangeLeft }] });
          act.rangeLeft = me.rangeLeft;
        }
        const aim = posAt(tgt, next) || tPos;
        const dd = dist(me.pos, aim);
        const step = Math.min(f.speed * DS * (next - m), dd, rl);
        const np = dd > 0 ? lerp(me.pos, aim, step / dd) : me.pos;
        if (act.rangeLeft != null) act.rangeLeft -= step / DS;
        act.cur.pts.push({ t: next, pos: np, rangeLeft: act.rangeLeft });
        return again();
      }

      if (act.cur.k === "leg") {
        if (act.mode === "hunt" && m >= act.nextReplanAt) {
          act.nextReplanAt = m + RULES.HOP_REPLAN_MONTHS;
          const p = planRoute(f, { moving: true, pos: me.pos, rangeLeft: me.rangeLeft }, m, { pos: tPos });
          const L = p && p.legs[0];
          if (L && L.toId && L.toId !== act.cur.leg.toId && L.dep <= m + 1e-9) startHop(act, L, m, f);
        }
        return again();
      }
      if (act.cur.k === "pursue") {
        const origin = { moving: true, pos: me.pos, rangeLeft: me.rangeLeft };
        const p = planRoute(f, origin, m, { pos: tPos }) || planRoute(f, origin, m, { anyOpen: true });
        const L = p && p.legs[0];
        if (L && L.toId) startHop(act, L, m, f);
        else return stopChase(fs, m, "raggio esaurito prima di raggiungere il bersaglio");
        return again();
      }
      // parked at a stop (or holding in space)
      if (m >= act.nextReplanAt) {
        const origin = me.bodyId ? { bodyId: me.bodyId } : { pos: me.pos };
        const p = planRoute(f, origin, m, { pos: tPos });
        const L = p && p.legs[0];
        act.nextReplanAt = m + RULES.HOP_REPLAN_MONTHS;
        if (L) {
          act.warnedNoRoute = false;
          if (L.dep <= m + 1e-9 && L.toId) startHop(act, L, m, f);
          else if (L.dep > m) act.nextReplanAt = Math.min(act.nextReplanAt, L.dep);
        } else if (!act.warnedNoRoute) {
          act.warnedNoRoute = true;
          err(fs, m, `Nessuna rotta verso ${tgt.f.name} per ora: la flotta attende.`);
        }
      }
      return again();
    }

    // ── run ──
    const firstMonth = Math.min(
      ...fleets.flatMap((f) => f.orders.map((o) => o.month)),
      ...fleets.map((f) => (f.spawn.month == null ? Infinity : f.spawn.month)),
      simEnd,
    );
    fleets.forEach((f) => {
      const fs = F[f.id];
      if (!bodies[f.spawn.at]) {
        err(fs, -Infinity, `Punto di schieramento "${f.spawn.at}" non trovato: uso il pianeta natale.`);
        f.spawn.at = homeOf(f.owner) || "sun";
      } else if (f.spawn.month != null && f.spawn.at !== homeOf(f.owner) && !(bodies[f.spawn.at].type === "military" && ownerOf(f.spawn.at) === f.owner))
        err(fs, -Infinity, `Schierata a ${label(f.spawn.at)}, che non è né il pianeta natale né una base militare di ${f.owner}.`);
      if (f.spawn.month == null) setIdle(fs, -Infinity, { bodyId: f.spawn.at });
      else {
        fs.act = { kind: "absent", start: -Infinity };
        fs.absentIntervals.push({ from: -Infinity, to: f.spawn.month });
        schedule(f.spawn.month, 0, "spawn", { id: f.id });
      }
      f.orders.forEach((o) => schedule(o.month, 3, "order", { id: f.id, order: o }));
    });
    changeMonths.forEach((m) => {
      if (m >= firstMonth) schedule(m, 2, "opinion", {});
    });
    while (heap.size) {
      const ev = heap.pop();
      if (ev.t > simEnd) break;
      const fs = ev.id ? F[ev.id] : null;
      if (ev.kind === "order") handleOrder(fs, ev.order, ev.t);
      else if (ev.kind === "spawn") spawn(fs, ev.t);
      else if (ev.kind === "opinion") onOpinionChange(ev.t);
      else if (ev.kind === "unblock") {
        if (ev.v === fs.blockVersion && fs.disabled) unblock(fs, ev.t);
      } else if (ev.kind === "chase") {
        if (ev.v === fs.chaseVersion && fs.act && fs.act.kind === "chase") chaseTick(fs, ev.t);
      }
    }
    Object.values(F).forEach((fs) => {
      closeAct(fs, Infinity);
      fs.errors.sort((a, b) => a.month - b.month);
      fs.events.forEach((e) => allEvents.push(e));
    });
    allEvents.sort((a, b) => a.month - b.month);

    // ── QUERIES ───────────────────────────────────────────────────────────────
    function segAt(fs, t) {
      const s = fs.segs;
      let lo = 0,
        hi = s.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (s[mid].from <= t) lo = mid;
        else hi = mid - 1;
      }
      return s[lo];
    }
    const inInterval = (list, t) => list.find((iv) => t >= iv.from && t < iv.until) || null;
    function segPos(seg, t) {
      if (seg.mode === "body") return bodyPos(seg.bodyId, t);
      if (seg.mode === "point") return seg.pos;
      if (seg.mode === "course") {
        const span = seg.eta - seg.dep;
        return span > 0 ? lerp(seg.startPos, seg.endPos, Math.min(1, Math.max(0, (t - seg.dep) / span))) : seg.endPos;
      }
      return null;
    }
    // Everything the map shows about one fleet at month t.
    function stateAt(id, t) {
      const fs = F[id];
      if (!fs) return null;
      const f = fs.f;
      const seg = segAt(fs, t);
      const trip = seg && seg.tripId && !seg.trailOnly ? fs.trips[seg.tripId] : null;
      const absentIv = fs.absentIntervals.find((iv) => t >= iv.from && t < iv.to) || null;
      const st = {
        fleet: f,
        mode: !seg || seg.mode === "absent" ? "absent" : seg.mode === "course" ? "transit" : seg.mode,
        position: seg ? segPos(seg, t) : null,
        bodyId: seg && seg.mode === "body" ? seg.bodyId : null,
        segment: seg,
        trip,
        destroyed: !!(absentIv && absentIv.destroyed),
        notYetSpawned: !!(absentIv && !absentIv.destroyed),
        disabled: inInterval(fs.disabledIntervals, t),
        frozen: inInterval(fs.frozenIntervals, t),
        pending: seg && seg.waitFor ? { toId: seg.waitFor.toId, departureMonth: seg.waitFor.dep } : null,
        errors: fs.errors.filter((e) => e.month <= t),
        rangeLeft: null,
      };
      if (seg && seg.mode === "course")
        st.rangeLeft = seg.rangeAtDep == null ? null : Math.max(0, seg.rangeAtDep - f.speed * (t - seg.dep));
      else if (st.mode !== "absent") st.rangeLeft = f.range;
      if (trip) {
        const plan = trip.plans.filter((p) => p.madeAt <= t).pop();
        st.tripInfo = {
          purpose: trip.purpose,
          destLabel: trip.destLabel,
          destId: trip.destId || null,
          targetFleetId: trip.targetFleetId || null,
          arrival: plan ? plan.arrival : null,
        };
      }
      return st;
    }
    // Support: within bonusRange of home or an own military base.
    function supportAt(id, t) {
      const fs = F[id];
      const st = stateAt(id, t);
      if (!st || !st.position) return null;
      let near = null;
      supportPlacesOf(fs.f.owner).forEach((pid) => {
        const d = dist(st.position, bodyPos(pid, t)) / DS;
        if (!near || d < near.distAU) near = { id: pid, distAU: d };
      });
      const r = fs.f.bonusRange;
      const supported = r == null ? true : !!near && near.distAU <= r;
      return { supported, bonusActive: supported && !st.disabled, nearest: near, bonusRange: r, disabled: !!st.disabled };
    }
    // The fleet's remaining planned route at t (route overlay).
    function routeAt(id, t) {
      const st = stateAt(id, t);
      if (!st || !st.trip || st.mode === "absent") return null;
      const trip = st.trip;
      if (trip.purpose === "follow") {
        const tgt = F[trip.targetFleetId];
        const tp = tgt ? posAt2(tgt, t) : null;
        return tp ? { follow: true, from: st.position, targetPos: tp, targetFleetId: trip.targetFleetId } : null;
      }
      const plan = trip.plans.filter((p) => p.madeAt <= t).pop();
      if (!plan || t >= plan.arrival) return null;
      const stops = plan.legs.filter((L) => L.eta > t).map((L) => ({ id: L.toId, pos: L.toId ? bodyPos(L.toId, L.eta) : L.endPos, eta: L.eta, arcane: !!L.arcane, fromPos: L.startPos, dep: L.dep }));
      return { from: st.position, stops, arrival: plan.arrival, destLabel: trip.destLabel };
    }
    function posAt2(fs, t) {
      const seg = segAt(fs, t);
      return seg ? segPos(seg, t) : null;
    }
    // Path flown so far on the current trip (dim trail on the map).
    function trailAt(id, t) {
      const fs = F[id];
      const seg = segAt(fs, t);
      if (!seg || !seg.tripId) return null;
      const pts = [];
      for (const s of fs.segs) {
        if (s.from > t) break;
        if (s.tripId !== seg.tripId || s.mode !== "course") continue;
        if (!pts.length) pts.push(s.startPos);
        pts.push(t < s.to ? segPos(s, t) : s.to >= s.eta ? s.endPos : segPos(s, s.to));
      }
      if (seg.mode === "point" && pts.length) pts.push(seg.pos);
      return pts.length >= 2 ? pts : null;
    }

    // Range network at t: every open stop the fleet can reach jump by jump
    // departing now, the jump through which each is first reached (a tree
    // out from the fleet -- every pair within range would be a hairball),
    // arcane links, and the closed places it could still end a trip at.
    const netCache = new Map();
    function rangeNetworkAt(id, t) {
      const key = id + "|" + t.toFixed(2);
      if (netCache.has(key)) return netCache.get(key);
      if (netCache.size > 200) netCache.clear();
      const st = stateAt(id, t);
      const res = F[id] ? networkFrom(F[id].f, st, t) : null;
      netCache.set(key, res);
      return res;
    }
    // Same, for any profile {owner, speed, range} sitting at a place
    // (balance report: "what could an archetype reach from this home?").
    function networkAtPlace(profile, bodyId, t) {
      return networkFrom(profile, { position: bodyPos(bodyId, t), bodyId, mode: "body", rangeLeft: profile.range }, t);
    }
    function networkFrom(f, st, t) {
      let res = null;
      if (st && st.position && f) {
        if (f.range == null) res = { unlimited: true, origin: { pos: st.position } };
        else {
          const open = openStops(f.owner, t);
          const posOf = (pid) => bodyPos(pid, t);
          const canJump = (fromPos, fromH, rng, vid) => {
            const h = helio(vid);
            if (Math.max(0, fromH.rmin - h.rmax, h.rmin - fromH.rmax) > rng + 1e-9) return false;
            const to = (tt) => bodyPos(vid, tt);
            const d0 = dist(fromPos, to(t)) / DS;
            if ((d0 * f.speed) / (f.speed + h.vmax) > rng + 1e-9) return false;
            return !!solveIntercept(fromPos, t, f.speed, to, rng / f.speed);
          };
          const reached = new Set();
          const links = [];
          const arcane = [];
          const queue = [];
          const originAtStop = st.bodyId && open.has(st.bodyId) && st.mode === "body";
          let originRange = f.range;
          const originPos = st.position;
          const r0 = dist(originPos, { x: CENTER, y: CENTER }) / DS;
          const originH = st.bodyId ? helio(st.bodyId) : { rmin: r0, rmax: r0 };
          if (originAtStop) {
            reached.add(st.bodyId);
            queue.push(st.bodyId);
          } else {
            if (st.mode === "transit" && st.rangeLeft != null) originRange = st.rangeLeft;
            open.forEach((v) => {
              if (canJump(originPos, originH, originRange, v)) {
                reached.add(v);
                queue.push(v);
                links.push(["@origin", v]);
              }
            });
          }
          while (queue.length) {
            const u = queue.shift();
            arcaneLinksFrom(u, f.owner).forEach((w) => {
              if (!open.has(w)) return;
              arcane.push([u, w]);
              if (!reached.has(w)) {
                reached.add(w);
                queue.push(w);
              }
            });
            const up = posOf(u);
            const uh = helio(u);
            open.forEach((v) => {
              if (reached.has(v)) return;
              if (canJump(up, uh, f.range, v)) {
                reached.add(v);
                queue.push(v);
                links.push([u, v]); // the jump through which v is first reached
              }
            });
          }
          const list = [...reached];
          const endpoints = placeIds.filter((pid) => {
            if (open.has(pid) || pid === st.bodyId) return false;
            if (!originAtStop && canJump(originPos, originH, originRange, pid)) return true;
            return list.some((u) => canJump(posOf(u), helio(u), f.range, pid));
          });
          res = {
            origin: { pos: originPos, rangeAU: originAtStop ? null : originRange, atStop: originAtStop ? st.bodyId : null },
            range: f.range,
            nodes: list.map((pid) => ({ id: pid, pos: posOf(pid) })),
            links,
            arcane,
            endpoints: endpoints.map((pid) => ({ id: pid, pos: posOf(pid) })),
          };
        }
      }
      return res;
    }

    return {
      RULES,
      archetypes,
      fleets,
      fleetsById,
      simEnd,
      firstMonth,
      events: allEvents,
      label,
      homeOf,
      supportPlacesOf,
      militaryBasesOf,
      openStops,
      isOpenStop,
      isAlly,
      hasSpelljammer: (owner) => spelljammer.has(owner),
      planRoute,
      stateAt,
      supportAt,
      routeAt,
      trailAt,
      rangeNetworkAt,
      networkAtPlace,
      placeIds,
      stopIds,
      bodyPos,
      segmentsOf: (id) => (F[id] ? F[id].segs : []),
      tripsOf: (id) => (F[id] ? F[id].trips : {}),
      teleportsOf: (id) => (F[id] ? F[id].teleports : []),
      errorsOf: (id) => (F[id] ? F[id].errors : []),
      disabledIntervalsOf: (id) => (F[id] ? F[id].disabledIntervals : []),
      isDestroyedAt: (id, t) => !!(F[id] && F[id].absentIntervals.some((iv) => iv.destroyed && t >= iv.from)),
      withOrder,
    };

    // "What if": the same campaign re-simulated with one extra order for one
    // fleet, replacing that fleet's own orders from order.month on (other
    // fleets keep theirs). Returns a new, independent world.
    function withOrder(fleetId, order) {
      const ff = cfg.fleetsFile || {};
      const fleetsByOwner = {};
      Object.entries(ff.fleets || {}).forEach(([owner, list]) => {
        fleetsByOwner[owner] = (list || []).map((raw) =>
          raw.id !== fleetId
            ? raw
            : { ...raw, orders: [...(raw.orders || []).filter((o) => Number(o.month) < order.month), order] },
        );
      });
      return createWorld({ ...cfg, fleetsFile: { ...ff, fleets: fleetsByOwner } });
    }
  }

  // Convenience for Node scripts: everything from the parsed JSON files.
  function buildFromData(d) {
    const orbit = createOrbit(d.places);
    const opinion = createOpinionModel({ companies: d.companies, pacts: d.pacts, logEntries: d.logEntries, diplomacy: d.diplomacy });
    const world = createWorld({ orbit, opinion, companies: d.companies, pacts: d.pacts, fleetsFile: d.fleetsFile, simEnd: d.simEnd });
    return { orbit, opinion, world };
  }

  return {
    GEOMETRY,
    RULES,
    OWNER_NAME_ALIASES,
    canonicalFamilyName,
    buildMonths,
    disabledMonths,
    weightedCompatibility,
    solveIntercept,
    createOrbit,
    createOpinionModel,
    createWorld,
    buildFromData,
  };
});
