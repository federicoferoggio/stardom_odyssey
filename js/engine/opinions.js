// Directional opinion from -> to = diplomatic baseline (government x race x
// religion compatibility of the two home places) + the opinionValue of every
// treaty the pair holds (mirrored both ways, even for one-sided treaties) +
// log entries of category "opinion" (undated ones always, dated ones from
// their month on).

// Every (a, b) term of the population-weighted average of a compatibility
// matrix, in summation order -- the map's tooltips show the biggest ones.
export function compatibilityTerms(matrix, compA, compB) {
  if (!compA || !compB) return [];
  const sumA = Object.values(compA).reduce((s, v) => s + v, 0) || 1;
  const sumB = Object.values(compB).reduce((s, v) => s + v, 0) || 1;
  const terms = [];
  for (const [a, pctA] of Object.entries(compA)) {
    if (!pctA) continue;
    const row = matrix[a];
    if (!row) continue;
    for (const [b, pctB] of Object.entries(compB)) {
      if (!pctB) continue;
      const matrixVal = row[b] ?? 0;
      terms.push({ a, b, pctA, pctB, matrixVal, contribution: (pctA / sumA) * (pctB / sumB) * matrixVal });
    }
  }
  return terms;
}

const weightedCompatibility = (matrix, compA, compB) => compatibilityTerms(matrix, compA, compB).reduce((s, t) => s + t.contribution, 0);

// data: {families, placesById, compatibility, pactTypesByName, treaties, log}
export function createOpinionModel({ families, placesById, compatibility, pactTypesByName, treaties, log }) {
  const familiesByName = new Map(families.map((f) => [f.name, f]));
  const pairKey = (a, b) => a + "|" + b;

  // Treaty opinion per ordered pair: total, plus the labelled entries.
  const treatyTotal = {};
  const treatyEntries = {};
  treaties.forEach((t) => {
    const value = Number(pactTypesByName[t.type]?.opinionValue) || 0;
    [pairKey(t.from, t.to), pairKey(t.to, t.from)].forEach((k) => {
      treatyTotal[k] = (treatyTotal[k] || 0) + value;
      (treatyEntries[k] = treatyEntries[k] || []).push({ label: t.type, value });
    });
  });

  // Log opinion entries: undated ones always count, dated ones from their month.
  const undated = {};
  const dated = {};
  const logEntries = {};
  const months = new Set();
  log.forEach((e) => {
    if (e.category !== "opinion") return;
    const k = pairKey(e.family, e.target);
    const amount = Number(e.amount) || 0;
    (logEntries[k] = logEntries[k] || []).push({ label: e.reason || "", value: amount, month: e.month });
    if (e.month == null) undated[k] = (undated[k] || 0) + amount;
    else {
      (dated[k] = dated[k] || []).push({ month: Number(e.month), amount });
      months.add(Number(e.month));
    }
  });

  const baselineCache = {};
  // Government x race x religion baseline for one direction, or null when
  // either side isn't a family (e.g. an NPC faction).
  function baseline(nameA, nameB) {
    const k = pairKey(nameA, nameB);
    if (k in baselineCache) return baselineCache[k];
    const a = familiesByName.get(nameA),
      b = familiesByName.get(nameB);
    if (!a || !b) return (baselineCache[k] = null);
    const popA = placesById[a.homeId]?.population;
    const popB = placesById[b.homeId]?.population;
    const government = ((compatibility.governments || {})[a.government] || {})[b.government] ?? 0;
    const race = popA && popB ? weightedCompatibility(compatibility.races || {}, popA.races, popB.races) : 0;
    const religion = popA && popB ? weightedCompatibility(compatibility.religions || {}, popA.religions, popB.religions) : 0;
    return (baselineCache[k] = { government, race, religion, total: government + race + religion });
  }

  function opinionAt(from, to, month) {
    const k = pairKey(from, to);
    const base = baseline(from, to);
    let total = (base ? base.total : 0) + (treatyTotal[k] || 0) + (undated[k] || 0);
    (dated[k] || []).forEach((d) => {
      if (d.month <= month) total += d.amount;
    });
    return total;
  }

  // The same opinion, itemised for the family screen: baseline plus every
  // treaty and log entry counted at `month`.
  function breakdown(from, to, month) {
    const k = pairKey(from, to);
    const mods = [...(treatyEntries[k] || []), ...(logEntries[k] || []).filter((e) => e.month == null || Number(e.month) <= month)];
    const curatedTotal = mods.reduce((sum, m) => sum + (m.value || 0), 0);
    const base = baseline(from, to);
    return { mods, baseline: base, total: curatedTotal + (base ? base.total : 0) };
  }

  return { baseline, opinionAt, breakdown, changeMonths: [...months].sort((a, b) => a - b) };
}
