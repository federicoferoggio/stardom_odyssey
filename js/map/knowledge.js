// What the players know about each family (families.json "known" flags and
// each leader's "traitsKnown"). La Mano always knows itself, and GM mode
// shows everything.
import { PLAYER_FAMILY, STAT_KEYS } from "../core/rules.js";
import { familyOf, state } from "./state.js";

const seesAll = (name) => state.revealAll || name === PLAYER_FAMILY;

export const statKnown = (name, key) => seesAll(name) || !!familyOf(name)?.known?.[key];
export const leaderTraitKnown = (name, leader, index) => seesAll(name) || !!(leader.traitsKnown || [])[index];
export const assetsKnown = (name) => seesAll(name) || !!familyOf(name)?.known?.assets;

// "Conoscenza Piena": 5 stats + 2 traits per leader + unique assets, so the
// total scales with how many leaders the family actually has.
export function knowledgeSummary(name) {
  const leaders = familyOf(name)?.leaders || [];
  const total = 5 + leaders.length * 2 + 1;
  if (seesAll(name)) return { known: total, total, pct: 100 };
  let known = STAT_KEYS.filter((k) => statKnown(name, k)).length;
  leaders.forEach((l) => {
    for (let i = 0; i < 2; i++) if (leaderTraitKnown(name, l, i)) known++;
  });
  if (assetsKnown(name)) known++;
  return { known, total, pct: total > 0 ? Math.round((known / total) * 100) : 100 };
}

export function lockedBadge(message = "I giocatori non hanno ancora scoperto questa informazione") {
  const span = document.createElement("span");
  span.className = "locked-badge";
  span.textContent = "🔒";
  span.title = message;
  return span;
}
