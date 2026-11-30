#!/usr/bin/env node
// ── DATA VALIDATOR ───────────────────────────────────────────────────────────
// Checks every file in data/ against docs/data-format.md: shapes, unique ids,
// and every cross-reference (places, families, traits, resources, treaties,
// fleets, log entries, image paths). Run it after editing data by hand:
//
//   npm run validate        (exit code 1 when something is wrong)
import fs from "node:fs";
import path from "node:path";
import { ROOT, readAllData } from "./read-data.mjs";

const errors = [];
const warnings = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

let d;
try {
  d = readAllData();
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}

const STAT_KEYS = ["might", "treasure", "influence", "territory", "sovereignty"];
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isStr = (v) => typeof v === "string" && v.trim() !== "";
const isHex = (v) => typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v);
const fileExists = (p) => fs.existsSync(path.join(ROOT, p));
function unique(list, key, where) {
  const seen = new Set();
  list.forEach((x, i) => {
    const k = x[key];
    if (!isStr(k)) err(`${where}[${i}]`, `missing "${key}"`);
    else if (seen.has(k)) err(`${where}`, `duplicate ${key} "${k}"`);
    seen.add(k);
  });
  return seen;
}
function isArray(v, where) {
  if (!Array.isArray(v)) err(where, "must be an array");
  return Array.isArray(v);
}

// ── rules ───────────────────────────────────────────────────────────────────
const actionNames = new Set();
const warReasons = new Set();
if (
  d.actions &&
  isArray(d.actions.actions, "rules/actions.json actions") &&
  isArray(d.actions.warReasons, "rules/actions.json warReasons")
) {
  d.actions.actions.forEach((a, i) => {
    const w = `rules/actions.json actions[${i}]`;
    if (!isStr(a.name) || !isStr(a.description)) err(w, "needs name and description");
    if (!Array.isArray(a.rolls) || !a.rolls.length || a.rolls.some((s) => !STAT_KEYS.includes(s)))
      err(w, `rolls must list stat keys (${STAT_KEYS.join(", ")})`);
    actionNames.add(a.name);
  });
  d.actions.warReasons.forEach((r, i) => {
    if (!isStr(r.name) || !isStr(r.description)) err(`rules/actions.json warReasons[${i}]`, "needs name and description");
    warReasons.add(r.name);
  });
}

function checkModifier(m, where) {
  const kinds = ["stat", "action", "armies"].filter((k) => m[k] != null);
  if (kinds.length !== 1) return err(where, "a modifier binds to exactly one of stat / action / armies");
  if (m.stat != null && !(STAT_KEYS.includes(m.stat) || m.stat === "all"))
    err(where, `unknown stat "${m.stat}" (use ${STAT_KEYS.join(", ")} or all)`);
  if (m.action != null) {
    const base = m.action.replace(/\s*\((.*)\)\s*$/, "");
    const qualifier = (m.action.match(/\((.*)\)\s*$/) || [])[1];
    const ok = actionNames.has(m.action) || m.action === "Aumento Stat" || (base === "Attacco" && warReasons.has(qualifier));
    if (!ok) err(where, `unknown action "${m.action}"`);
  }
  if (!(isNum(m.amount) || (typeof m.amount === "string" && /^[+-]?\d*(ED|MD|d|d10)$/i.test(m.amount.replace(/\s+/g, "")))))
    err(where, `amount "${m.amount}" is not a number or a dice string like +ED, -2MD, +1d`);
  if (typeof m.always !== "boolean") err(where, '"always" must be true or false');
}

const traits = unique(d.traits, "id", "rules/traits.json");
d.traits.forEach((t, i) => {
  if (!isStr(t.label)) err(`rules/traits.json[${i}]`, "missing label");
  (t.modifiers || []).forEach((m, j) => checkModifier(m, `rules/traits.json ${t.id} modifiers[${j}]`));
});

const governments = unique(d.governments, "name", "rules/governments.json");
d.governments.forEach((g) => {
  const w = `rules/governments.json ${g.name}`;
  STAT_KEYS.forEach((k) => isNum(g.statCaps?.[k]) || err(w, `statCaps.${k} must be a number`));
  (g.effects || []).forEach((e, j) => (isStr(e.name) && isStr(e.description)) || err(w, `effects[${j}] needs name and description`));
});

const categories = new Set((d.resources.categories || []).map((c) => c.id));
const resources = unique(d.resources.resources || [], "id", "rules/resources.json");
(d.resources.resources || []).forEach((r) => {
  if (!categories.has(r.category)) err(`rules/resources.json ${r.id}`, `unknown category "${r.category}"`);
});
d.resources.categories.forEach((c) => isHex(c.color) || err(`rules/resources.json category ${c.id}`, "color must be #hex"));

unique(d.craftableAssets, "name", "rules/craftable-assets.json");
d.craftableAssets.forEach((a) =>
  (a.requirementIds || []).forEach((id) => resources.has(id) || err(`rules/craftable-assets.json ${a.name}`, `unknown resource "${id}"`)),
);

const fleetTypes = unique(d.fleetTypes, "id", "rules/fleet-types.json");
d.fleetTypes.forEach((t) =>
  ["speed", "range", "bonusRange"].forEach((k) => isNum(t[k]) || err(`rules/fleet-types.json ${t.id}`, `${k} must be a number`)),
);

const placeTypes = Object.fromEntries(d.placeTypes.map((t) => [t.id, t]));
unique(d.placeTypes, "id", "rules/place-types.json");
d.placeTypes.forEach((t) => {
  if (!fileExists(t.icon)) err(`rules/place-types.json ${t.id}`, `icon ${t.icon} not found`);
  if (t.structure && !isStr(t.label)) err(`rules/place-types.json ${t.id}`, "structures need a label");
});
["planet", "moon", "point"].forEach((id) => placeTypes[id] || err("rules/place-types.json", `missing type "${id}"`));

const pactTypes = unique(d.pactTypes, "name", "rules/treaties.json");
const RESOURCE_ACCESS = ["none", "symmetric-conditional-fewer", "from-gets-to-all", "from-gets-to-exclusive"];
d.pactTypes.forEach((p) => {
  const w = `rules/treaties.json ${p.name}`;
  if (!["relational", "benefit", "unique"].includes(p.category)) err(w, `category must be relational, benefit or unique`);
  if (!RESOURCE_ACCESS.includes(p.resourceAccess)) err(w, `resourceAccess must be one of ${RESOURCE_ACCESS.join(", ")}`);
  if (!isNum(p.opinionValue)) err(w, "opinionValue must be a number");
  if (!!p.modifiersAsFrom !== !!p.modifiersAsTo) err(w, "asymmetric pacts need both modifiersAsFrom and modifiersAsTo");
  if (p.modifiers && p.modifiersAsFrom) err(w, "use either modifiers or modifiersAsFrom/modifiersAsTo");
  ["modifiers", "modifiersAsFrom", "modifiersAsTo"].forEach((k) => (p[k] || []).forEach((m, j) => checkModifier(m, `${w} ${k}[${j}]`)));
});

for (const [kind, matrix] of Object.entries(d.compatibility)) {
  for (const [a, row] of Object.entries(matrix))
    for (const [b, v] of Object.entries(row)) if (!isNum(v)) err(`rules/compatibility.json ${kind}`, `${a} × ${b} must be a number`);
}
for (const g of governments) if (!d.compatibility.governments?.[g]) warn("rules/compatibility.json", `no government row for "${g}"`);

// ── world ───────────────────────────────────────────────────────────────────
const families = unique(d.families, "name", "world/families.json");
const places = unique(d.places, "id", "world/places.json");
const placeById = Object.fromEntries(d.places.map((p) => [p.id, p]));

d.places.forEach((p) => {
  const w = `world/places.json ${p.id}`;
  if (!/^[a-z0-9-]+$/.test(p.id)) err(w, "ids are lowercase letters, digits and dashes");
  if (!isStr(p.name)) err(w, "missing name");
  const type = placeTypes[p.type];
  if (!type) err(w, `unknown type "${p.type}"`);
  if (type?.variants && !type.variants[p.variant]) err(w, `variant must be one of ${Object.keys(type.variants).join(", ")}`);
  if (!type?.variants && p.variant) err(w, `type "${p.type}" has no variants`);
  if (typeof p.owner !== "string") err(w, "owner must be a string (a family name, an NPC faction, or empty)");
  if (!isHex(p.color)) err(w, "color must be #hex");
  const o = p.orbit || {};
  if (o.anchor !== "sun" && !placeById[o.anchor]) err(w, `orbit.anchor "${o.anchor}" is not "sun" or a place id`);
  if (o.anchor === p.id) err(w, "a place can't orbit itself");
  if (o.anchor === "sun" && !isNum(o.distance)) err(w, "sun-anchored places need orbit.distance (AU)");
  if (o.anchor !== "sun" && o.distance != null) warn(w, "orbit.distance is ignored for places orbiting a body");
  if (p.type !== "point" && !(isNum(o.period) && o.period > 0)) err(w, "orbit.period (months per orbit) must be > 0");
  if (!isNum(o.angle)) err(w, "orbit.angle (degrees) must be a number");
  if (p.area != null && !(isNum(p.area) && p.area > 0)) err(w, "area must be a positive number (AU)");
  (p.resourceIds || []).forEach((id) => resources.has(id) || err(w, `unknown resource "${id}"`));
  if (p.population)
    ["races", "religions"].forEach((k) =>
      Object.values(p.population[k] || {}).forEach((v) => isNum(v) || err(w, `population.${k} values must be numbers`)),
    );
  (p.assets || []).forEach((a, j) => (isStr(a.id) && isStr(a.name)) || err(w, `assets[${j}] needs id and name`));
  (p.assets || []).forEach((a, j) => (a.modifiers || []).forEach((m, k) => checkModifier(m, `${w} assets[${j}] modifiers[${k}]`)));
});
// anchors must not loop
d.places.forEach((p) => {
  const seen = new Set();
  for (let cur = p; cur && cur.orbit.anchor !== "sun"; cur = placeById[cur.orbit.anchor]) {
    if (seen.has(cur.id)) {
      err(`world/places.json ${p.id}`, "orbit anchors form a loop");
      break;
    }
    seen.add(cur.id);
  }
});

d.families.forEach((f) => {
  const w = `world/families.json ${f.name}`;
  if (!governments.has(f.government)) err(w, `unknown government "${f.government}"`);
  if (!places.has(f.homeId)) err(w, `homeId "${f.homeId}" is not a place id`);
  if (!isHex(f.color)) err(w, "color must be #hex");
  if (!fileExists(f.crest)) err(w, `crest ${f.crest} not found`);
  STAT_KEYS.forEach((k) => isNum(f.stats?.[k]) || err(w, `stats.${k} must be a number`));
  [...STAT_KEYS, "assets"].forEach((k) => typeof f.known?.[k] === "boolean" || err(w, `known.${k} must be true or false`));
  (f.leaders || []).forEach((l, i) => {
    const lw = `${w} leaders[${i}] ${l.name}`;
    if (!isStr(l.name) || !isStr(l.role)) err(lw, "needs name and role");
    if (l.portrait && !fileExists(l.portrait)) err(lw, `portrait ${l.portrait} not found`);
    (l.traits || []).forEach((t) => traits.has(t) || err(lw, `unknown trait "${t}"`));
    if (
      !Array.isArray(l.traitsKnown) ||
      l.traitsKnown.length !== (l.traits || []).length ||
      l.traitsKnown.some((b) => typeof b !== "boolean")
    )
      err(lw, "traitsKnown needs one true/false per trait");
    if (typeof l.seethrough !== "boolean") err(lw, "seethrough must be true or false");
  });
  const roles = (f.leaders || []).map((l) => l.role);
  if (new Set(roles).size !== roles.length) warn(w, "two leaders share a role");
  (f.assets || []).forEach((a, i) => {
    if (!isStr(a.id) || !isStr(a.name)) err(`${w} assets[${i}]`, "needs id and name");
    (a.modifiers || []).forEach((m, j) => checkModifier(m, `${w} assets[${i}] modifiers[${j}]`));
  });
});
// Owners that aren't families are NPC factions; one that matches a family
// but for letter case is a typo.
d.places.forEach((p) => {
  const family = [...families].find((f) => f.toLowerCase() === p.owner.toLowerCase());
  if (family && family !== p.owner) err(`world/places.json ${p.id}`, `owner "${p.owner}" should be spelled "${family}"`);
});

// ── campaign ────────────────────────────────────────────────────────────────
if (!isNum(d.timeline.currentMonth)) err("campaign/timeline.json", "currentMonth must be a number");
let prevMonth = -Infinity;
(d.timeline.months || []).forEach((m) => {
  const w = `campaign/timeline.json month ${m.month}`;
  if (!isNum(m.month)) err(w, "month must be a number");
  if (m.month <= prevMonth) err(w, "months must be in increasing order, without repeats");
  prevMonth = m.month;
  if (!Array.isArray(m.events) || m.events.some((e) => typeof e !== "string")) err(w, "events must be a list of strings");
});

d.treaties.forEach((t, i) => {
  const w = `campaign/treaties.json[${i}] ${t.type}`;
  if (!pactTypes.has(t.type)) err(w, `unknown treaty type "${t.type}"`);
  if (!families.has(t.from)) err(w, `unknown family "${t.from}"`);
  if (!families.has(t.to)) err(w, `unknown family "${t.to}"`);
  if (t.from === t.to) err(w, "a family can't hold a treaty with itself");
  if (t.bidirectional != null && t.bidirectional !== false) err(w, "bidirectional is only written as false (one-sided treaties)");
  if (t.resourceId != null && !resources.has(t.resourceId)) err(w, `unknown resource "${t.resourceId}"`);
  if (t.placeId != null && !places.has(t.placeId)) err(w, `unknown place "${t.placeId}"`);
});

const fleets = unique(d.fleets, "id", "campaign/fleets.json");
const ORDER_ACTIONS = ["move", "follow", "teleport", "disable", "destroy"];
d.fleets.forEach((f) => {
  const w = `campaign/fleets.json ${f.id}`;
  if (!families.has(f.owner)) err(w, `unknown owner "${f.owner}"`);
  if (f.type != null && !fleetTypes.has(f.type)) err(w, `unknown type "${f.type}"`);
  if (f.type == null && !["speed", "range", "bonusRange"].every((k) => k in f))
    warn(w, "no type: speed, range and bonusRange fall back to defaults");
  if (f.spawn?.at != null && !places.has(f.spawn.at)) err(w, `spawn.at "${f.spawn.at}" is not a place id`);
  if (f.spawn && f.spawn.month != null && !isNum(f.spawn.month)) err(w, "spawn.month must be a number or null");
  let last = -Infinity;
  (f.orders || []).forEach((o, i) => {
    const ow = `${w} orders[${i}]`;
    if (!isNum(o.month)) err(ow, "month must be a number");
    if (o.month < last) warn(ow, "orders are not in chronological order");
    last = o.month;
    if (!ORDER_ACTIONS.includes(o.action)) return err(ow, `action must be one of ${ORDER_ACTIONS.join(", ")}`);
    if (o.action === "move" && o.target !== "home" && !places.has(o.target))
      err(ow, `move target "${o.target}" is not a place id or "home"`);
    if (o.action === "follow" && (!fleets.has(o.target) || o.target === f.id))
      err(ow, `follow target "${o.target}" is not another fleet id`);
    if (o.action === "teleport") {
      const base = placeById[o.target];
      if (!base || base.type !== "military" || base.owner !== f.owner)
        err(ow, `teleport target "${o.target}" is not a military base of ${f.owner}`);
    }
    if (o.action === "disable" && o.height != null && !isNum(o.height)) err(ow, "height must be a number");
  });
});

const LOG_CATEGORIES = ["stat", "opinion", "action", "diplomacy", "fleet"];
unique(d.log, "id", "campaign/log.json");
d.log.forEach((e) => {
  const w = `campaign/log.json ${e.id}`;
  if (!LOG_CATEGORIES.includes(e.category)) err(w, `category must be one of ${LOG_CATEGORIES.join(", ")}`);
  if (e.month != null && !isNum(e.month)) err(w, "month must be a number or null");
  if (!families.has(e.family)) err(w, `unknown family "${e.family}"`);
  if (!isStr(e.reason)) err(w, "missing reason");
  if (e.category === "stat") {
    if (!STAT_KEYS.includes(e.stat)) err(w, `stat must be one of ${STAT_KEYS.join(", ")}`);
    if (!isNum(e.amount)) err(w, "amount must be a number");
    if (!isNum(e.month)) err(w, "stat changes need a month");
    if (e.to != null && !isNum(e.to) && String(e.to).toLowerCase() !== "infinity") err(w, 'to must be a month, null or "infinity"');
  }
  if (e.category === "opinion") {
    if (!families.has(e.target)) err(w, `opinion target "${e.target}" is not a family`);
    if (!isNum(e.amount)) err(w, "amount must be a number");
  }
  if (e.category === "action" && !actionNames.has(e.action)) warn(w, `action "${e.action}" is not in rules/actions.json`);
  if (["action", "diplomacy"].includes(e.category) && e.target != null && !families.has(e.target))
    warn(w, `target "${e.target}" is not a family`);
});

// ── army ────────────────────────────────────────────────────────────────────
unique(d.units, "id", "army/units.json");
d.units.forEach((u) => (isStr(u.name) && isNum(u.points)) || err(`army/units.json ${u.id}`, "needs name and points"));
unique(d.cards, "id", "army/cards.json");
d.abilities.forEach((a, i) => (isStr(a.name) && isStr(a.phase)) || err(`army/abilities.json[${i}]`, "needs name and phase"));

// ── result ──────────────────────────────────────────────────────────────────
warnings.forEach((w) => console.warn(`⚠ ${w}`));
errors.forEach((e) => console.error(`✗ ${e}`));
const counts = `${d.places.length} places, ${d.families.length} families, ${d.fleets.length} fleets, ${d.treaties.length} treaties, ${d.log.length} log entries`;
if (errors.length) {
  console.error(`\n${errors.length} error(s), ${warnings.length} warning(s) (${counts}).`);
  process.exit(1);
}
console.log(`✓ data/ is consistent: ${counts}${warnings.length ? `, ${warnings.length} warning(s)` : ""}.`);
