// The family screen's opinions table, and the population helpers it shares
// with the info panel.
import { escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { PLAYER_FAMILY } from "../core/rules.js";
import { compatibilityTerms } from "../engine/index.js";
import { familyColor } from "./colors.js";
import { showFamilyOverlay } from "./family-overlay.js";
import { familyOf, state } from "./state.js";

// The n largest shares of a composition ({name: percent}).
export const topComposition = (comp, n = 3) =>
  Object.entries(comp || {})
    .filter(([, pct]) => pct > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);

// The (a, b) pairs that moved a compatibility baseline the most.
const topContributingPairs = (matrix, compA, compB, n = 3) =>
  compatibilityTerms(matrix, compA, compB)
    .filter((t) => t.contribution)
    .sort((x, y) => Math.abs(y.contribution) - Math.abs(x.contribution))
    .slice(0, n);

const fmtSigned = (v) => {
  const n = Math.round(v * 10) / 10;
  return (n > 0 ? "+" : "") + (Number.isInteger(n) ? n : n.toFixed(1));
};
const fmtTotal = (t) => (t > 0 ? "+" : "") + (Number.isInteger(t) ? t : t.toFixed(1));
const totalClass = (t) => (t > 0 ? "positive" : t < 0 ? "negative" : "neutral");

// Opinions in the family screen are those of the campaign's current month.
const breakdown = (from, to) => state.opinion.breakdown(from, to, state.currentMonth);

// Baseline pills (Governo / Popolazione / Religione) with their maths in a
// tooltip, then one pill per treaty and log entry. Tooltips ignore the
// pointer, so their text is plain (no glossary links).
function breakdownHtml(from, to, { mods, baseline }) {
  let html = "";
  const a = familyOf(from),
    b = familyOf(to);
  if (baseline && a && b) {
    const popA = state.placeById[a.homeId]?.population || {};
    const popB = state.placeById[b.homeId]?.population || {};
    const top = (comp) =>
      topComposition(comp)
        .map(([n, p]) => `${p}% ${escapeHtml(n)}`)
        .join(", ");
    const contribs = (matrix, kind) =>
      topContributingPairs(matrix, popA[kind], popB[kind]).map(
        (c) => `${escapeHtml(c.a)} (${c.pctA}%) × ${escapeHtml(c.b)} (${c.pctB}%) × ${c.matrixVal} = ${fmtSigned(c.contribution)}`,
      );
    const pill = (label, value, lines) =>
      `<span class="opinion-mod baseline ${value >= 0 ? "positive" : "negative"}">${label} ${fmtSigned(value)}
            <div class="trait-tooltip">${lines}<div class="modline">Totale = ${fmtSigned(value)}</div></div></span>`;
    const detail = (kind, matrix) => {
      const list = contribs(matrix, kind);
      return `<div>${escapeHtml(from)}: ${top(popA[kind]) || "—"}</div><div>${escapeHtml(to)}: ${top(popB[kind]) || "—"}</div>${(list.length ? list : ["(nessun contributo significativo)"]).map((l) => `<div class="modline">${l}</div>`).join("")}`;
    };
    html += pill(
      "Governo",
      baseline.government,
      `<div>${escapeHtml(a.government)} (${escapeHtml(from)}) ↔ ${escapeHtml(b.government)} (${escapeHtml(to)})</div>`,
    );
    html += pill("Popolazione", baseline.race, detail("races", state.model.compatibility.races || {}));
    html += pill("Religione", baseline.religion, detail("religions", state.model.compatibility.religions || {}));
  }
  mods.forEach((m) => {
    const type = state.model.pactTypesByName[m.label];
    html += `<span class="opinion-mod ${m.value >= 0 ? "positive" : "negative"}">${linkify(m.label)} ${m.value > 0 ? "+" : ""}${m.value}${type ? `<div class="trait-tooltip">${escapeHtml(type.description)}</div>` : ""}</span>`;
  });
  return html || '<div class="opinion-empty">Nessun modificatore.</div>';
}

// One row per other family: Noi→Loro, Loro→Noi, and Loro→La Mano (omitted
// on La Mano's own screen). A row toggles its breakdown; the family name
// opens that family's screen.
export function renderOpinions(name) {
  const list = document.getElementById("family-opinions-list");
  list.innerHTML = "";
  const handColumn = name !== PLAYER_FAMILY;
  const rows = state.model.families
    .map((f) => f.name)
    .filter((n) => n !== name)
    .map((other) => ({
      other,
      ours: breakdown(name, other),
      theirs: breakdown(other, name),
      theirsOfHand: handColumn ? breakdown(other, PLAYER_FAMILY) : null,
    }))
    .sort((a, b) => Math.abs(b.ours.total) - Math.abs(a.ours.total));
  if (!rows.length) {
    list.innerHTML = '<div class="opinion-empty">Nessuna relazione registrata.</div>';
    return;
  }
  const table = document.createElement("div");
  table.className = "opinion-table";
  const header = document.createElement("div");
  header.className = "opinion-table-row opinion-table-header";
  header.innerHTML = `
        <span class="opinion-family-name">Famiglia</span>
        <span class="opinion-total-header">${linkify(name)} → </span>
        <span class="opinion-total-header"> → ${linkify(name)}</span>
        ${handColumn ? `<span class="opinion-total-header"> → ${linkify(PLAYER_FAMILY)}</span>` : ""}`;
  table.appendChild(header);
  const total = (b) => `<span class="opinion-total ${totalClass(b.total)}">${fmtTotal(b.total)}</span>`;
  const block = (title, html) => `
            <div class="opinion-detail-block">
                <h4>${title}</h4>
                <div class="opinion-modifiers">${html}</div>
            </div>`;
  rows.forEach(({ other, ours, theirs, theirsOfHand }) => {
    const row = document.createElement("div");
    row.className = "opinion-table-row";
    row.innerHTML = `
            <span class="opinion-family-name"><span class="opinion-dot" style="background:${familyColor(other)}"></span>${linkify(other)}</span>
            ${total(ours)}
            ${total(theirs)}
            ${handColumn ? total(theirsOfHand) : ""}`;
    const detail = document.createElement("div");
    detail.className = "opinion-detail";
    detail.innerHTML =
      block("Noi → Loro", breakdownHtml(name, other, ours)) +
      block("Loro → Noi", breakdownHtml(other, name, theirs)) +
      (handColumn ? block(`Loro → ${linkify(PLAYER_FAMILY)}`, breakdownHtml(other, PLAYER_FAMILY, theirsOfHand)) : "");
    row.addEventListener("click", () => {
      const isOpen = detail.classList.contains("open");
      table.querySelectorAll(".opinion-detail.open").forEach((d) => d.classList.remove("open"));
      if (!isOpen) detail.classList.add("open");
    });
    row.querySelector(".opinion-family-name").addEventListener("click", (e) => {
      e.stopPropagation();
      showFamilyOverlay(other);
    });
    table.append(row, detail);
  });
  list.appendChild(table);
}
