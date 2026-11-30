// The top toolbar: one dropdown panel open at a time.
import { byId } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { state } from "./state.js";

const PANELS = ["families", "resources", "info", "timeline", "pacts"];

export const isToolbarPanelOpen = (name) => byId(`${name}-panel`).classList.contains("open");

function closeAll() {
  PANELS.forEach((name) => {
    byId(`${name}-panel`).classList.remove("open");
    byId(`toolbar-${name}-btn`).classList.remove("active");
  });
}

export function openToolbarPanel(name) {
  closeAll();
  byId(`${name}-panel`).classList.add("open");
  byId(`toolbar-${name}-btn`).classList.add("active");
}

export function toggleToolbarPanel(name) {
  if (isToolbarPanelOpen(name)) closeAll();
  else openToolbarPanel(name);
}

// 🤝🏻 Trattati: every treaty type with its terms and current holders.
export function renderPactsPanel() {
  const host = byId("pacts-list");
  host.innerHTML = state.model.pactTypes
    .map((p) => {
      const holders = state.model.treaties
        .filter((t) => t.type === p.name)
        .map((t) => `${linkify(t.from)} → ${linkify(t.to)}`)
        .join(", ");
      const opinion = p.opinionValue ?? 0;
      const row = (label, value) => `
            <div class="pact-detail-row">
                <span class="pact-detail-label">${label}</span>
                <div class="pact-detail-value">${value}</div>
            </div>`;
      return `<section class="pact-card">
            <h2 class="pact-card-title">${linkify(p.name)}</h2>
            <div class="pact-description">
                ${linkify(p.description || "")}
                <em>${linkify(p.effects || "")}</em>
            </div>
            ${row("Costo Diplomatico:", linkify(p.diplomacyCost || "—"))}
            ${row("Costo di Rottura:", linkify(p.breakupCost || "—"))}
            ${row("Cambio di Opinione:", Number(opinion) > 0 ? `+${linkify(opinion)}` : linkify(opinion))}
            ${row("Trattati attuali:", holders || "Nessuno")}
        </section>`;
    })
    .join("");
}

export function initToolbar() {
  PANELS.forEach((name) => byId(`toolbar-${name}-btn`).addEventListener("click", () => toggleToolbarPanel(name)));
}
