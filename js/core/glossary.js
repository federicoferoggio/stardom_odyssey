// Glossary tooltips: every [data-glossary-term] element on every page shows
// that term's Italian definition on hover or tap, in one shared floating
// tooltip. Terms come from data/rules/glossary.json plus the names of the
// Company actions and war reasons (data/rules/actions.json), so rule text
// that mentions "Attacco" or "Razzia" explains itself.
import { DATA_FILES, loadJson } from "./data.js";
import { escapeHtml } from "./dom.js";

let terms = {};
let matchRegex = null;
let tooltip = null;
let activeTap = null;
let loading = null;

// Loads the terms once; pages await it before their first render so
// linkify() already knows every term.
export function loadGlossary() {
  loading ??= Promise.all([loadJson(DATA_FILES.glossary).catch(() => ({})), loadJson(DATA_FILES.actions).catch(() => ({}))]).then(
    ([glossary, rules]) => {
      terms = { ...glossary };
      [...(rules.actions || []), ...(rules.warReasons || [])].forEach(({ name, description }) => {
        if (!(name in terms)) terms[name] = description;
      });
      buildMatchRegex();
    },
  );
  return loading;
}

export const hasGlossaryTerm = (term) => term in terms;

// One alternation of every term as a whole word, longest first (so
// "Aumento Stat (Treasure)" wins over "Treasure"). Word boundaries are a
// manual accented-letter class: \b doesn't know Italian letters.
function buildMatchRegex() {
  const keys = Object.keys(terms).sort((a, b) => b.length - a.length);
  const word = "A-Za-z0-9À-ÖØ-öø-ÿ";
  const escaped = keys.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  matchRegex = keys.length ? new RegExp(`(?<![${word}])(${escaped.join("|")})(?![${word}])`, "g") : null;
}

// escapeHtml() for narrative text, plus a .glossary-term span around every
// known term so the shared tooltip picks it up. Content only: never use it
// inside an attribute value.
export function linkify(value) {
  const escaped = escapeHtml(value);
  if (!matchRegex) return escaped;
  return escaped.replace(matchRegex, (match) => `<span class="glossary-term" data-glossary-term="${match}">${match}</span>`);
}

function ensureTooltip() {
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.className = "glossary-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.setAttribute("aria-hidden", "true");
    document.body.appendChild(tooltip);
  }
  return tooltip;
}

function position(anchor) {
  const rect = anchor.getBoundingClientRect();
  const tipW = tooltip.offsetWidth || 240;
  const tipH = tooltip.offsetHeight || 60;
  const pad = 8;
  const left = Math.max(pad, Math.min(rect.left + rect.width / 2 - tipW / 2, window.innerWidth - tipW - pad));
  const top = rect.top - tipH - pad >= pad ? rect.top - tipH - pad : rect.bottom + pad;
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function show(el) {
  const definition = terms[el.dataset.glossaryTerm];
  if (!definition) return;
  ensureTooltip().textContent = definition;
  tooltip.setAttribute("aria-hidden", "false");
  tooltip.classList.add("visible");
  position(el);
}

function hide() {
  if (!tooltip) return;
  tooltip.classList.remove("visible");
  tooltip.setAttribute("aria-hidden", "true");
}

export function initGlossaryTooltips() {
  loadGlossary();
  const termAt = (event) => event.target.closest("[data-glossary-term]");
  document.addEventListener("mouseover", (event) => {
    const el = termAt(event);
    if (el) show(el);
  });
  document.addEventListener("mouseout", (event) => {
    const el = termAt(event);
    if (el && !el.contains(event.relatedTarget)) hide();
  });
  document.addEventListener("mousemove", (event) => {
    if (!tooltip || !tooltip.classList.contains("visible")) return;
    const el = termAt(event);
    if (el) position(el);
  });
  // Tap support (hover doesn't exist on touch screens): tapping a term
  // toggles its tooltip, tapping elsewhere dismisses it. No preventDefault:
  // some terms sit inside a <label> whose click must still focus its input.
  document.addEventListener("click", (event) => {
    const el = termAt(event);
    if (el) {
      if (activeTap === el) {
        hide();
        activeTap = null;
      } else {
        show(el);
        activeTap = el;
      }
      return;
    }
    if (activeTap) {
      hide();
      activeTap = null;
    }
  });
}
