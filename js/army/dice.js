// Dice roller: quick dice, and a full attack sequence (hit, wound, save,
// ward) with critical-hit options, plus a short history.
import { linkify } from "../core/glossary.js";

const HISTORY_SIZE = 20;
const history = [];
const rollD = (sides) => Math.floor(Math.random() * sides) + 1;

function readInt(id, fallback, min, max) {
  const parsed = Number.parseInt(document.getElementById(id).value, 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

// Hit and wound rolls for tokens x attacks. A critical hit (>= critThreshold)
// either deals mortal damage, wounds automatically, or scores two hits.
function simulateAttack({ tokens, attacks, hit, wound, damage, critThreshold, crit2Hits, critAutoWound, critMortal }) {
  const r = { attackRolls: tokens * attacks, hitRolls: 0, wounds: 0, damage: 0, mortalDamage: 0, crits: 0, autoWounds: 0 };
  for (let i = 0; i < r.attackRolls; i++) {
    const hitRoll = rollD(6);
    if (hitRoll < hit) continue;
    r.hitRolls++;
    let hits = 1;
    if (hitRoll >= critThreshold) {
      r.crits++;
      if (critMortal) {
        r.mortalDamage += damage;
        continue;
      }
      if (critAutoWound) {
        r.damage += damage;
        r.autoWounds++;
        continue;
      }
      if (crit2Hits) hits = 2;
    }
    for (let j = 0; j < hits; j++) {
      if (rollD(6) < wound) continue;
      r.wounds++;
      r.damage += damage;
    }
  }
  return r;
}

// Saves (worsened by rend, capped at 6+) on normal damage, then the ward
// save on everything that got through plus mortal damage.
function simulateDefense(damage, mortalDamage, save, ward, rend) {
  const effectiveSave = Math.min(save + rend, 6);
  let toWard = mortalDamage;
  let armorSaves = 0;
  for (let i = 0; i < damage; i++) {
    if (rollD(6) < effectiveSave) toWard++;
    else armorSaves++;
  }
  let finalDamage = 0;
  let wardSaves = 0;
  for (let i = 0; i < toWard; i++) {
    if (rollD(6) < ward) finalDamage++;
    else wardSaves++;
  }
  return { effectiveSave, armorSaves, wardSaves, finalDamage };
}

function addToHistory(text) {
  history.unshift(text);
  if (history.length > HISTORY_SIZE) history.pop();
  document.getElementById("roll-history").innerHTML = history.map((h) => `<li class="roll-history-item">${linkify(h)}</li>`).join("");
}

function rollAttack() {
  const tok = readInt("tok-input", 10, 1, 100);
  const atk = readInt("atk-input", 2, 1, 20);
  const hit = readInt("hit-input", 3, 2, 6);
  const wnd = readInt("wnd-input", 4, 2, 6);
  const critThreshold = readInt("crit-threshold-input", 6, 1, 6);
  const rnd = readInt("rnd-input", 0, 0, 6);
  const save = readInt("save-input", 4, 2, 6);
  const ward = readInt("ward-input", 7, 2, 7);
  const dmg = readInt("dmg-input", 1, 1, 10);
  const flags = {
    crit2Hits: document.getElementById("crit-2-hits-input").checked,
    critAutoWound: document.getElementById("crit-auto-wound-input").checked,
    critMortal: document.getElementById("crit-mortal-input").checked,
  };
  const attack = simulateAttack({ tokens: tok, attacks: atk, hit, wound: wnd, damage: dmg, critThreshold, ...flags });
  const defense = simulateDefense(attack.damage, attack.mortalDamage, save, ward, rnd);
  const critFlags = [flags.crit2Hits && "2 Hits", flags.critAutoWound && "Auto-wound", flags.critMortal && "Mortal"].filter(Boolean);
  const wardLabel = ward === 7 ? "none" : `${ward}+`;
  document.getElementById("roll-result").innerHTML = `
            <strong>${attack.attackRolls}</strong> attacks → <strong>${attack.hitRolls}</strong> hits
            (<strong>${attack.crits}</strong> crits on ${critThreshold}+) → <strong>${attack.wounds}</strong> wounds
            ${attack.autoWounds ? `+ <strong>${attack.autoWounds}</strong> auto` : ""}
            → <strong>${attack.damage}</strong> normal + <strong>${attack.mortalDamage}</strong> mortal dmg<br>
            Save <strong>${defense.effectiveSave}+</strong> blocked <strong>${defense.armorSaves}</strong>;
            Ward <strong>${wardLabel}</strong> blocked <strong>${defense.wardSaves}</strong>
            → <strong>${defense.finalDamage}</strong> final dmg`;
  addToHistory(
    `${tok}×${atk} ${hit}+/${wnd}+ crit ${critThreshold}+ rend ${rnd} save ${save}+ ward ${wardLabel}${critFlags.length ? ` [Crit ${critFlags.join(", ")}]` : ""} → ${defense.finalDamage} dmg`,
  );
}

export function initDiceRoller() {
  document.querySelectorAll(".dice-quick-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      const sides = Number.parseInt(btn.dataset.sides, 10);
      const r = rollD(sides);
      document.getElementById("quick-result").textContent = String(r);
      addToHistory(`D${sides}: ${r}`);
    }),
  );
  document.getElementById("roll-dice-btn").addEventListener("click", rollAttack);
}
