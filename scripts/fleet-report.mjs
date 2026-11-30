#!/usr/bin/env node
// ── FLEET BALANCE REPORT ─────────────────────────────────────────────────────
// Runs the same simulation as the strategic map (js/engine/) over the whole
// campaign window and writes a Markdown report: per-fleet movement and bonus
// uptime, per-type averages, and "what if" tables (what each fleet type
// could cover/reach from each family's home).
//
//   npm run report                           -> docs/fleet-report.md
//   node scripts/fleet-report.mjs out.md     -> out.md
import fs from "node:fs";
import path from "node:path";
import { createModel } from "../js/core/model.js";
import { createEngine, GEOMETRY, TIMELINE_WINDOW_MONTHS } from "../js/engine/index.js";
import { ROOT, readAllData } from "./read-data.mjs";

const OUT = path.resolve(process.argv[2] || path.join(ROOT, "docs", "fleet-report.md"));

const model = createModel(readAllData());
const CUR = Number(model.timeline.currentMonth);
const W0 = Math.min(...model.timeline.months.map((m) => Number(m.month)), CUR);
const W1 = CUR + TIMELINE_WINDOW_MONTHS; // same horizon as the map's timeline slider
const DT = 1 / 32;

const { world, orbit } = createEngine(model, W1);
const bodies = orbit.bodies;
const DS = GEOMETRY.DIST_SCALE;

const f1 = (x) => (x == null || Number.isNaN(x) ? "—" : (Math.round(x * 10) / 10).toFixed(1));
const pct = (a, b) => (b > 0 ? `${Math.round((100 * a) / b)}%` : "—");
// align: one letter per column, "l" or "r" (default: first column left, rest right).
const table = (head, rows, align) =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map((_, i) => ((align ? align[i] : i === 0 ? "l" : "r") === "l" ? "---" : "---:")).join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");

// ── per fleet ────────────────────────────────────────────────────────────────
const fleetRows = world.fleets.map((f) => {
  const s = {
    present: 0,
    moving: 0,
    parked: 0,
    disabled: 0,
    waiting: 0,
    frozen: 0,
    supported: 0,
    bonus: 0,
    parkedTime: 0,
    parkedBonus: 0,
    maxGap: 0,
  };
  let gap = 0;
  for (let t = W0; t < W1; t += DT) {
    const st = world.stateAt(f.id, t);
    if (!st || st.mode === "absent") {
      gap = 0;
      continue;
    }
    s.present += DT;
    if (st.disabled) s.disabled += DT;
    else if (st.mode === "transit") s.moving += DT;
    else s.parked += DT;
    if (st.pending) s.waiting += DT;
    if (st.frozen) s.frozen += DT;
    const sup = world.supportAt(f.id, t);
    if (sup.supported) gap = 0;
    else s.maxGap = Math.max(s.maxGap, (gap += DT));
    if (sup.supported) s.supported += DT;
    if (sup.bonusActive) s.bonus += DT;
    if (st.mode === "body" && !st.disabled) {
      s.parkedTime += DT;
      if (sup.bonusActive) s.parkedBonus += DT;
    }
  }
  // Distance flown inside the window, from the exact course segments.
  const trips = {};
  let dist = 0,
    jumps = 0;
  world.segmentsOf(f.id).forEach((seg) => {
    if (seg.mode !== "course") return;
    const a = Math.max(seg.from, W0),
      b = Math.min(seg.to, W1);
    if (b <= a) return;
    const span = seg.eta - seg.dep;
    const len = Math.hypot(seg.endPos.x - seg.startPos.x, seg.endPos.y - seg.startPos.y) / DS;
    const d = span > 0 ? (len * (b - a)) / span : 0;
    dist += d;
    if (!seg.chase) jumps++;
    const tr = (trips[seg.tripId] = trips[seg.tripId] || { dist: 0, from: a, to: b });
    tr.dist += d;
    tr.from = Math.min(tr.from, a);
    tr.to = Math.max(tr.to, b);
  });
  const tripList = Object.values(trips);
  const teleports = world.teleportsOf(f.id).filter((tp) => tp.month >= W0 && tp.month < W1).length;
  return {
    f,
    s,
    dist,
    jumps,
    trips: tripList.length,
    avgTripDist: tripList.length ? tripList.reduce((x, t) => x + t.dist, 0) / tripList.length : null,
    avgTripMonths: tripList.length ? tripList.reduce((x, t) => x + (t.to - t.from), 0) / tripList.length : null,
    teleports,
    warnings: world.errorsOf(f.id).length,
  };
});

// ── per fleet type ───────────────────────────────────────────────────────────
const fleetTypes = Object.fromEntries(model.fleetTypes.map((t) => [t.id, t]));
const groups = {};
fleetRows.forEach((r) => {
  const k = r.f.type && fleetTypes[r.f.type] ? r.f.type : "custom";
  (groups[k] = groups[k] || []).push(r);
});
const avg = (rows, fn) => (rows.length ? rows.reduce((x, r) => x + fn(r), 0) / rows.length : null);

// ── what-if (fleet type x family) ────────────────────────────────────────────
const families = model.families.map((f) => f.name);
const stopIds = world.stopIds;
const allPlaces = world.placeIds;
const targets = allPlaces.filter((id) => ["planet", "moon"].includes(bodies[id].type));
const months = [];
for (let t = Math.ceil(W0); t < W1; t += 1) months.push(t);
const sparseMonths = months.filter((_, i) => i % 3 === 0);
const whatIf = {}; // fam -> arch -> {coverage, reach, travel, unreachable}
families.forEach((fam) => {
  const home = world.homeOf(fam);
  whatIf[fam] = {};
  Object.entries(fleetTypes).forEach(([key, a]) => {
    const support = world.supportPlacesOf(fam);
    let cov = 0;
    months.forEach((t) => {
      const sp = support.map((id) => world.bodyPos(id, t));
      const inside = stopIds.filter((id) => {
        const p = world.bodyPos(id, t);
        return sp.some((q) => Math.hypot(p.x - q.x, p.y - q.y) / DS <= a.bonusRange);
      }).length;
      cov += inside / stopIds.length;
    });
    let reach = 0;
    sparseMonths.forEach((t) => {
      const net = home ? world.networkAtPlace({ owner: fam, speed: a.speed, range: a.range }, home, t) : null;
      if (!net) return;
      const ids = new Set([home, ...net.nodes.map((n) => n.id), ...net.endpoints.map((e) => e.id)]);
      reach += ids.size / allPlaces.length;
    });
    let travel = 0,
      ok = 0,
      bad = 0;
    targets.forEach((id) => {
      if (!home || id === home) return;
      const r = world.planRoute({ owner: fam, speed: a.speed, range: a.range }, { bodyId: home }, CUR, { bodyId: id });
      if (r) {
        travel += r.arrival - CUR;
        ok++;
      } else bad++;
    });
    whatIf[fam][key] = {
      coverage: cov / months.length,
      reach: reach / sparseMonths.length,
      travel: ok ? travel / ok : null,
      unreachable: bad,
    };
  });
});

// ── write ────────────────────────────────────────────────────────────────────
const L = [];
const typeKeys = Object.keys(fleetTypes);
L.push("# Fleet balance report");
L.push("");
L.push(
  `Generated ${new Date().toISOString().slice(0, 10)} by \`npm run report\` from the data in \`data/\`, using the same simulation as the strategic map (\`js/engine/\`). Window: month ${W0} → ${f1(W1)} (campaign start to the current month ${CUR} + ${TIMELINE_WINDOW_MONTHS}, the end of the map's slider). Re-run it after changing any number in \`data/campaign/fleets.json\` or \`data/rules/fleet-types.json\`.`,
);
L.push("");
L.push("How to read it:");
L.push(
  "- **Range** is the longest single jump. Fleets refuel at any open stop (own places, neutral places, places whose owner's opinion of them is ≥ 0).",
);
L.push(
  "- **Supported** means within bonusRange of the family's home planet or one of its military bases. **Bonus active** = supported and not disabled.",
);
L.push("- Times are in months, distances in AU. Percentages are over the time the fleet existed in the window.");
L.push("");

L.push("## Fleet types");
L.push("");
L.push(
  table(
    ["Fleet type", "Speed", "Range", "Bonus range", "Fleets", "Bonus"],
    typeKeys.map((k) => {
      const a = fleetTypes[k];
      return [`${a.label} (\`${k}\`)`, a.speed, a.range ?? "∞", a.bonusRange ?? "∞", (groups[k] || []).length, a.bonus];
    }),
    "lrrrrl",
  ),
);
L.push("");
const custom = groups.custom || [];
if (custom.length) {
  L.push("Fleets with their own stats (no type, or overriding it):");
  L.push("");
  L.push(
    table(
      ["Fleet", "Owner", "Speed", "Range", "Bonus range", "Bonus"],
      custom.map((r) => [r.f.name, r.f.owner, r.f.speed, r.f.range ?? "∞", r.f.bonusRange ?? "∞", r.f.bonus]),
      "llrrrl",
    ),
  );
  L.push("");
}
const overridden = fleetRows
  .filter((r) => r.f.type && fleetTypes[r.f.type])
  .filter((r) => {
    const a = fleetTypes[r.f.type];
    return r.f.speed !== a.speed || r.f.range !== a.range || r.f.bonusRange !== a.bonusRange || r.f.bonus !== a.bonus;
  });
if (overridden.length) {
  L.push(
    `Typed fleets with overrides: ${overridden.map((r) => `${r.f.name} (speed ${r.f.speed}, range ${r.f.range ?? "∞"}, bonus range ${r.f.bonusRange ?? "∞"})`).join("; ")}.`,
  );
  L.push("");
}

L.push("## Averages by fleet type");
L.push("");
L.push(
  table(
    [
      "Fleet type",
      "Fleets",
      "AU flown",
      "Trips",
      "Jumps",
      "Months moving",
      "Months parked",
      "Months disabled",
      "Bonus active",
      "Bonus active while parked",
      "Longest unsupported stretch",
    ],
    [...typeKeys, "custom"]
      .filter((k) => groups[k])
      .map((k) => {
        const rows = groups[k];
        return [
          k === "custom" ? "Custom" : fleetTypes[k].label,
          rows.length,
          f1(avg(rows, (r) => r.dist)),
          f1(avg(rows, (r) => r.trips)),
          f1(avg(rows, (r) => r.jumps)),
          f1(avg(rows, (r) => r.s.moving)),
          f1(avg(rows, (r) => r.s.parked)),
          f1(avg(rows, (r) => r.s.disabled)),
          pct(
            avg(rows, (r) => r.s.bonus),
            avg(rows, (r) => r.s.present),
          ),
          pct(
            avg(rows, (r) => r.s.parkedBonus),
            avg(rows, (r) => r.s.parkedTime),
          ),
          f1(avg(rows, (r) => r.s.maxGap)),
        ];
      }),
  ),
);
L.push("");

L.push("## Every fleet");
L.push("");
L.push(
  table(
    [
      "Fleet",
      "Owner",
      "Type",
      "Speed / range / bonus range",
      "Trips",
      "Jumps",
      "AU flown",
      "Avg trip AU",
      "Avg trip months",
      "Moving",
      "Parked",
      "Disabled",
      "Waiting for window",
      "Supported",
      "Bonus active",
      "Bonus active while parked",
      "Longest unsupported",
      "Warnings",
    ],
    fleetRows.map((r) => [
      r.f.name,
      r.f.owner,
      r.f.typeLabel,
      `${r.f.speed} / ${r.f.range ?? "∞"} / ${r.f.bonusRange ?? "∞"}`,
      r.trips,
      r.jumps + (r.teleports ? ` (+${r.teleports} ⚡)` : ""),
      f1(r.dist),
      f1(r.avgTripDist),
      f1(r.avgTripMonths),
      f1(r.s.moving),
      f1(r.s.parked),
      f1(r.s.disabled),
      f1(r.s.waiting),
      pct(r.s.supported, r.s.present),
      pct(r.s.bonus, r.s.present),
      pct(r.s.parkedBonus, r.s.parkedTime),
      f1(r.s.maxGap),
      r.warnings,
    ]),
    "lll" + "r".repeat(15),
  ),
);
L.push("");

L.push("## What if: each fleet type for each family");
L.push("");
L.push(
  `Computed from each family's home, whatever fleets it actually has. **Support coverage**: share of all ${stopIds.length} stops inside the bonus area (home + own military bases), averaged month by month over the window. **Reach**: share of all ${allPlaces.length} places a fleet at home could fly to right now through open stops (as a stop or a final destination), averaged every 3 months. **Travel**: average months from home to each of the ${targets.length} planets and moons at month ${CUR}, waiting for launch windows included; "n ✗" = planets/moons with no route at all.`,
);
L.push("");
L.push("### Support coverage");
L.push("");
L.push(
  table(
    ["Family", ...typeKeys.map((k) => fleetTypes[k].label)],
    families.map((fam) => [fam, ...typeKeys.map((k) => pct(whatIf[fam][k].coverage, 1))]),
  ),
);
L.push("");
L.push("### Reach");
L.push("");
L.push(
  table(
    ["Family", ...typeKeys.map((k) => fleetTypes[k].label)],
    families.map((fam) => [fam, ...typeKeys.map((k) => pct(whatIf[fam][k].reach, 1))]),
  ),
);
L.push("");
L.push("### Travel time to planets and moons (months)");
L.push("");
L.push(
  table(
    ["Family", ...typeKeys.map((k) => fleetTypes[k].label)],
    families.map((fam) => [
      fam,
      ...typeKeys.map((k) => `${f1(whatIf[fam][k].travel)}${whatIf[fam][k].unreachable ? ` (${whatIf[fam][k].unreachable} ✗)` : ""}`),
    ]),
  ),
);
L.push("");

// Things that stand out (simple rules over the numbers above).
L.push("## Things that stand out");
L.push("");
const notes = [];
const maxRadius = Math.max(...allPlaces.map((id) => orbit.helio(id).rmax));
typeKeys.forEach((k) => {
  const a = fleetTypes[k];
  if (a.range != null && a.range >= 2 * maxRadius)
    notes.push(
      `**${a.label}**: range ${a.range} AU is more than the width of the whole system (${f1(2 * maxRadius)} AU), so it never needs a stop — range does nothing for it.`,
    );
  const covs = families.map((fam) => whatIf[fam][k].coverage);
  const meanCov = covs.reduce((x, y) => x + y, 0) / covs.length;
  notes.push(
    `**${a.label}**: support covers on average ${pct(meanCov, 1)} of all stops (from ${pct(Math.min(...covs), 1)} to ${pct(Math.max(...covs), 1)} depending on the family)` +
      (meanCov >= 0.95 ? ` — bonus range ${a.bonusRange} AU is effectively unlimited, the bonus is on almost everywhere.` : "."),
  );
});
const reaches = families.flatMap((fam) => typeKeys.map((k) => whatIf[fam][k].reach));
if (Math.min(...reaches) >= 0.95)
  notes.push(
    `Reach is at least ${pct(Math.min(...reaches), 1)} for every family and fleet type: with today's opinions, range almost never stops a fleet from getting somewhere — it only changes how long the trip takes (see the travel-time table).`,
  );
const neverMoved = fleetRows.filter((r) => r.trips === 0).map((r) => r.f.name);
if (neverMoved.length)
  notes.push(`${neverMoved.length} of ${fleetRows.length} fleets never moved in the window: ${neverMoved.join(", ")}.`);
const lowBonus = fleetRows
  .filter((r) => r.trips > 0 && r.s.present > 0 && r.s.bonus / r.s.present < 0.5)
  .map((r) => `${r.f.name} (${pct(r.s.bonus, r.s.present)})`);
if (lowBonus.length) notes.push(`Fleets that moved and had their bonus active less than half of the time: ${lowBonus.join(", ")}.`);
const parkedOff = fleetRows
  .filter((r) => r.s.parkedTime > 0 && r.s.parkedBonus / r.s.parkedTime < 0.5)
  .map((r) => `${r.f.name} (${pct(r.s.parkedBonus, r.s.parkedTime)})`);
if (parkedOff.length)
  notes.push(`Fleets mostly parked outside their support area (bonus active < 50% of parked time): ${parkedOff.join(", ")}.`);
const unreach = [];
families.forEach((fam) =>
  typeKeys.forEach((k) => {
    if (whatIf[fam][k].unreachable) unreach.push(`${fam}/${fleetTypes[k].label}: ${whatIf[fam][k].unreachable}`);
  }),
);
if (unreach.length) notes.push(`Planets/moons with no route at all from home (family/fleet type: count): ${unreach.join("; ")}.`);
notes.forEach((n) => L.push(`- ${n}`));
L.push("");

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, L.join("\n"));
console.log(`Wrote ${path.relative(process.cwd(), OUT)} (${fleetRows.length} fleets, window ${W0}–${f1(W1)}).`);
