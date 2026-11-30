// Small pieces of family UI used by several map panels.
import { escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { modifierLabel } from "../core/rules.js";
import { FALLBACK_PORTRAIT } from "./config.js";
import { familyOf } from "./state.js";

// Points an <img> at a family's crest (or the empty-seat portrait).
export function setCrest(img, name) {
  img.src = familyOf(name)?.crest || FALLBACK_PORTRAIT;
  img.alt = name;
  img.onerror = () => {
    img.onerror = null;
    img.src = FALLBACK_PORTRAIT;
  };
}

// Asymmetric pacts (the feudal ones) say which side the family is on.
export function treatyDisplayLabel(row) {
  const def = row.definition;
  if (def && (def.modifiersAsFrom || def.modifiersAsTo)) return `${row.type} (${row.side === "from" ? "Signore" : "Vassallo"})`;
  return row.type;
}

// One modifier as a line. `linkify: false` inside .trait-tooltip, which
// ignores the pointer, so glossary terms there could never be hovered.
export function formatModifierLine(m, { linkify: useGlossary = true } = {}) {
  const render = useGlossary ? linkify : escapeHtml;
  const isArmies = !!m.armies;
  const sign = typeof m.amount === "number" && m.amount > 0 ? "+" : "";
  return `<div class="modline${isArmies ? " armies-mod" : ""}">${isArmies ? "⚔ " : ""}${sign}${render(m.amount)}d ${render(modifierLabel(m))} — ${render(m.situation || "Always")}</div>`;
}
