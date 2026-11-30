// Dice-pool arithmetic for the Court roll calculator (no DOM).
// A delta is {normal, expert, master}: dice added (or removed) by type.
import { normalizeKey, STAT_LABELS } from "../core/rules.js";

const emptyDelta = () => ({ normal: 0, expert: 0, master: 0 });

// Modifier amounts: a number is normal dice; strings like "+ED", "-2MD",
// "+1d" or "2d10" name the dice type explicitly.
export function parseModifierAmount(amount) {
  const delta = emptyDelta();
  if (amount === null || amount === undefined || amount === "") return delta;
  if (typeof amount === "number" || /^[-+]?\d+(?:\.\d+)?$/.test(String(amount).trim())) {
    const numeric = Number(amount);
    if (Number.isFinite(numeric)) delta.normal += numeric;
    return delta;
  }
  const text = String(amount).trim().toUpperCase().replace(/\s+/g, "");
  const expert = text.match(/^([+-]?)(\d*)ED$/);
  const master = text.match(/^([+-]?)(\d*)MD$/);
  const normal = text.match(/^([+-]?)(\d+)D(?:10)?$/);
  if (expert) delta.expert = (expert[1] === "-" ? -1 : 1) * Number(expert[2] || 1);
  else if (master) delta.master = (master[1] === "-" ? -1 : 1) * Number(master[2] || 1);
  else if (normal) delta.normal = (normal[1] === "-" ? -1 : 1) * Number(normal[2]);
  return delta;
}

export const deltaIsZero = (d) => d.normal === 0 && d.expert === 0 && d.master === 0;

export function formatDelta(delta) {
  if (deltaIsZero(delta)) return "Effetto speciale · nessun dado";
  const parts = [];
  if (delta.normal) parts.push(`${delta.normal > 0 ? "+" : "−"}${Math.abs(delta.normal)}d10`);
  if (delta.expert) parts.push(`${delta.expert > 0 ? "+" : "−"}${Math.abs(delta.expert)} ED`);
  if (delta.master) parts.push(`${delta.master > 0 ? "+" : "−"}${Math.abs(delta.master)} MD`);
  return parts.join(" · ");
}

// The manual bonus dropdown's values ("2d", "-ED", "1+MD", ...).
export function parseManualBonus(value) {
  if (!value || value === "none") return emptyDelta();
  if (value === "1+MD") return { normal: 1, expert: 0, master: 1 };
  if (value === "2+MD") return { normal: 2, expert: 0, master: 1 };
  return parseModifierAmount(value);
}

// Base dice plus every delta; a type can't go below zero (rawTotals keeps
// the unclamped numbers so the UI can warn about it).
export function calculateDicePool(baseDice, deltas) {
  const modifiers = deltas.reduce(
    (total, d) => ({ normal: total.normal + d.normal, expert: total.expert + d.expert, master: total.master + d.master }),
    emptyDelta(),
  );
  const rawTotals = { normal: baseDice + modifiers.normal, expert: modifiers.expert, master: modifiers.master };
  const totals = {
    normal: Math.max(0, rawTotals.normal),
    expert: Math.max(0, rawTotals.expert),
    master: Math.max(0, rawTotals.master),
  };
  return { modifiers, rawTotals, totals };
}

export const modifierIsMandatory = (modifier) => modifier?.always === true;

// "Aumento Stat" covers the four "Aumento Stat (X)" actions; "Attacco (Razzia)"
// only applies to an Attacco declared for that war reason.
function matchesActionTarget(target, actionName, warReason) {
  const expected = normalizeKey(target);
  const actual = normalizeKey(actionName);
  if (!expected) return false;
  if (expected === actual) return true;
  if (expected === "aumento stat" && actual.startsWith("aumento stat (")) return true;
  if (actual === "attacco" && expected.startsWith("attacco (")) {
    return normalizeKey(warReason) === expected.slice("attacco (".length).replace(/\)$/, "");
  }
  return false;
}

// Does a modifier apply to this roll? Action-bound ones match the action;
// stat-bound ones match any rolled stat ("all" matches every roll).
export function modifierMatches(modifier, actionName, rollStats, warReason) {
  if (!modifier || !(modifier.stat || modifier.action)) return false;
  if (modifier.action) return matchesActionTarget(modifier.action, actionName, warReason);
  return modifier.stat === "all" || rollStats.includes(modifier.stat);
}

// Localized assets carry their bonus as prose ("+1d Territory in difesa");
// read the dice and the stat out of effect/description, flagging the asset
// when the two texts disagree so it is never applied silently.
export function parseLocalizedAsset(asset) {
  const placeName = asset.place.name;
  const effectText = String(asset.effect || "");
  const descriptionText = String(asset.description || "");
  const read = (text) => {
    const m = text.match(/([+-])\s*(\d+)\s*d\b/i);
    return m ? (m[1] === "-" ? -1 : 1) * Number(m[2]) : null;
  };
  const effectAmount = read(effectText);
  const descriptionAmount = read(descriptionText);
  const conflict = effectAmount !== null && descriptionAmount !== null && effectAmount !== descriptionAmount;
  const statMatch = effectText.match(/\b(Might|Treasure|Influence|Territory|Sovereignty)\b/i);
  const stat = statMatch ? statMatch[1].toLowerCase() : null;
  return {
    placeName,
    amount: effectAmount ?? descriptionAmount ?? 0,
    stat,
    conflict,
    situation: conflict
      ? `Dati discordanti: effect indica ${effectAmount > 0 ? "+" : ""}${effectAmount}d, mentre description indica ${descriptionAmount > 0 ? "+" : ""}${descriptionAmount}d. Non viene applicato automaticamente.`
      : `Solo per un tiro di Difesa su ${placeName}. ${effectText || descriptionText}`,
  };
}

// "Stat: Might" / "Azione: Difesa" / "Effetto armate: ..." for trait cards.
export function modifierTargetText(modifier) {
  if (modifier.stat) return `Stat: ${STAT_LABELS[modifier.stat] || modifier.stat}`;
  if (modifier.action) return `Azione: ${modifier.action}`;
  if (modifier.armies) return `Effetto armate: ${modifier.armies}`;
  return "Effetto speciale";
}
