// 🏛 Famiglie: every family with its stats at the displayed month.
import { byId } from "../core/dom.js";
import { STAT_KEYS, STAT_LABELS } from "../core/rules.js";
import { familyColor } from "./colors.js";
import { showFamilyOverlay } from "./family-overlay.js";
import { setCrest } from "./family-ui.js";
import { statKnown } from "./knowledge.js";
import { state } from "./state.js";
import { isToolbarPanelOpen } from "./toolbar.js";

export function buildFamiliesPanel() {
  const list = byId("families-list");
  list.innerHTML = "";
  const header = document.createElement("div");
  header.className = "families-list-columns families-list-grid";
  const first = document.createElement("span");
  first.textContent = "Famiglia";
  header.appendChild(first);
  STAT_KEYS.forEach((key) => {
    const h = document.createElement("span");
    h.className = "glossary-term";
    h.dataset.glossaryTerm = STAT_LABELS[key];
    h.textContent = STAT_LABELS[key].slice(0, 3).toUpperCase();
    header.appendChild(h);
  });
  list.appendChild(header);

  state.model.families
    .map((f) => f.name)
    .sort()
    .forEach((name) => {
      const color = familyColor(name);
      const row = document.createElement("div");
      row.className = "families-list-row families-list-grid";
      row.style.borderLeftColor = color;
      row.style.setProperty("--row-accent", color);
      const cell = document.createElement("div");
      cell.className = "families-list-family";
      const crest = document.createElement("img");
      crest.className = "families-list-crest";
      setCrest(crest, name);
      const label = document.createElement("span");
      label.className = "families-list-name";
      label.textContent = name;
      cell.append(crest, label);
      row.appendChild(cell);
      const stats = state.model.effectiveStatsAt(name, state.tick);
      STAT_KEYS.forEach((key) => {
        const value = document.createElement("span");
        value.className = "families-list-stat";
        if (statKnown(name, key)) {
          value.classList.add("glossary-term");
          value.dataset.glossaryTerm = STAT_LABELS[key];
          value.textContent = String(stats[key]);
        } else {
          value.textContent = "🔒";
          value.classList.add("locked");
          value.title = "Valore sconosciuto";
        }
        row.appendChild(value);
      });
      row.addEventListener("click", () => showFamilyOverlay(name));
      list.appendChild(row);
    });
}

export function refreshFamiliesPanel() {
  if (isToolbarPanelOpen("families")) buildFamiliesPanel();
}
