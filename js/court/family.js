// The family header: stat inputs (seeded from the data, editable to try a
// roll), government caps and effects, and the generated description.
import { byId } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { STATS, applyGovernmentStatRules, generateFamilyDescription, hasGovernmentEffect } from "../core/rules.js";

function currentInputStats() {
  return Object.fromEntries(
    STATS.map(({ key }) => {
      const value = Number.parseInt(byId(key).value, 10);
      return [key, Number.isFinite(value) ? value : 0];
    }),
  );
}

// The stats a roll actually uses: inputs with the government rules applied.
export const effectiveInputStats = (ctx) => applyGovernmentStatRules(currentInputStats(), ctx.government?.effects);

function renderGovernmentAdjustment(ctx) {
  const host = byId("government-adjustment");
  if (!hasGovernmentEffect(ctx.government?.effects, "Diritto Divino")) {
    host.textContent = "";
    return;
  }
  host.textContent =
    currentInputStats().sovereignty <= 2
      ? "Diritto Divino attivo: con Sovereignty ≤ 2, Might, Treasure, Influence e Territory subiscono ciascuna −1 nel calcolo dei tiri."
      : "Diritto Divino: nessuna penalità attiva finché Sovereignty resta sopra 2.";
}

export function renderFamilyDescription(ctx) {
  byId("dynamicDescription").textContent = generateFamilyDescription(effectiveInputStats(ctx));
  renderGovernmentAdjustment(ctx);
}

function renderGovernment(ctx) {
  const { government, hand } = ctx;
  byId("family-government").textContent = government?.italianName
    ? `${government.name} · ${government.italianName}`
    : government?.name || hand?.government || "Governo non disponibile";
  const effects = government?.effects || [];
  byId("government-effects").innerHTML = effects.length
    ? `<ul>${effects.map((effect) => `<li><strong>${linkify(effect.name)}:</strong> ${linkify(effect.description)}</li>`).join("")}</ul>`
    : "";
  STATS.forEach(({ key }) => {
    const cap = Number(government?.statCaps?.[key]) > 0 ? Number(government.statCaps[key]) : 7;
    byId(`${key}-cap`).textContent = `(max ${cap})`;
    byId(key).max = String(cap);
  });
  renderGovernmentAdjustment(ctx);
}

// Seeds the inputs with the family's stats at the current month.
export function renderFamilyStats(ctx) {
  if (ctx.hand) STATS.forEach(({ key }) => (byId(key).value = String(ctx.stats[key])));
  renderGovernment(ctx);
  if (ctx.hand) renderFamilyDescription(ctx);
}
