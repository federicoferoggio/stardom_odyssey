// Distances and interception maths for fleets flying between moving bodies.
import { GEOMETRY, RULES } from "./constants.js";

const DS = GEOMETRY.DIST_SCALE;

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

// Earliest month a fleet leaving startPos at `dep`, flying straight at
// constant speed, meets a target following posFn -- or null if that takes
// longer than maxDur months (i.e. more than the jump's range). vmaxAU is
// the target's top speed, so the gap (distance to the target minus distance
// flown) closes by at most speed + vmax per month: stepping ahead by
// gap / (speed + vmax) can never skip a close pass, however brief, and a
// far-off target only takes a few big steps.
export function solveIntercept(startPos, dep, speedAU, posFn, maxDur, vmaxAU) {
  if (!(speedAU > 0)) return null;
  const speedSVG = speedAU * DS;
  const closingSVG = (speedAU + vmaxAU) * DS;
  const gap = (t) => {
    const p = posFn(t);
    return Math.hypot(p.x - startPos.x, p.y - startPos.y) - speedSVG * (t - dep);
  };
  let g = gap(dep);
  if (g <= 0) return { dep, eta: dep, point: posFn(dep), distAU: 0, startPos };
  const end = dep + maxDur;
  for (let prev = dep; ; ) {
    const t = Math.min(end, prev + Math.max(1 / 1024, g / closingSVG));
    g = gap(t);
    if (g <= 0) {
      let lo = prev,
        hi = t;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (gap(mid) > 0) lo = mid;
        else hi = mid;
      }
      return { dep, eta: hi, point: posFn(hi), distAU: speedAU * (hi - dep), startPos };
    }
    if (t >= end) return null;
    prev = t;
  }
}

// Earliest-ARRIVING jump from a source to a target, departing no earlier
// than t0 (exactly at t0 if the source can't wait) and arriving before
// `deadline`. Leaving at the first open window isn't always best: with a
// short range the first window is usually a jump at the edge of the range,
// and waiting a little for a closer alignment lands sooner. So departures
// are scanned every WAIT_STEP until no later one could beat the best
// arrival found, then the best is polished on a finer grid. Two cheap
// bounds skip most solves: the target flying straight at us must still be
// out of range, or unable to beat the best arrival so far.
export function earliestJump(fromPosFn, canWait, t0, toPosFn, toVmax, speedAU, rangeAU, deadline) {
  const maxDur = rangeAU == null ? RULES.SEARCH_HORIZON : rangeAU / speedAU;
  const tryAt = (dep, cap) => {
    const s = fromPosFn(dep);
    const lead = dist(s, toPosFn(dep)) / DS / (speedAU + toVmax);
    if (rangeAU != null && lead * speedAU > rangeAU + 1e-9) return null;
    if (dep + lead >= cap) return null;
    return solveIntercept(s, dep, speedAU, toPosFn, Math.min(maxDur, cap - dep), toVmax);
  };
  let best = tryAt(t0, deadline);
  if (!canWait) return best;
  const cap = () => (best ? best.eta : deadline);
  const step = RULES.WAIT_STEP;
  for (let dep = t0 + step; dep < cap(); dep += step) {
    const r = tryAt(dep, cap());
    if (r) best = r;
  }
  if (!best) return null;
  const c = best.dep;
  for (let dep = Math.max(t0, c - step); dep < Math.min(c + step, cap()); dep += step / 8) {
    if (Math.abs(dep - c) < 1e-9) continue;
    const r = tryAt(dep, cap());
    if (r) best = r;
  }
  return best;
}
