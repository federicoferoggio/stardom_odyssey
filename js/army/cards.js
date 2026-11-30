// Card collection: a drawer of cards at the bottom, each opening a modal.
import { linkify } from "../core/glossary.js";
import { phaseOf, phaseTag } from "./phases.js";

const CLOSE_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>`;

const row = (label, value, extra = "") =>
  value
    ? `
        <div class="cm-row">
          <span class="cm-row-label">${label}</span>
          <p class="cm-row-value${extra}">${linkify(value)}</p>
        </div>`
    : "";

function showCardModal(card) {
  const phase = phaseOf(card.phase);
  const modal = document.getElementById("card-modal");
  modal.innerHTML = `
    <div class="cm-header phase-header--${phase ? phase.key : ""}">
      <div class="cm-header-text">
        <h2 class="cm-name">${linkify(card.name)}</h2>
        <div class="cm-meta">
          ${card.type ? `<span class="cm-type">${linkify(card.type)}</span>` : ""}
          ${phase ? phaseTag(phase) : ""}
        </div>
      </div>
      <button class="cm-close" aria-label="Chiudi">
        ${CLOSE_ICON}
      </button>
    </div>
    <div class="cm-body">
      ${row("Costo", card.cost)}
      ${row("Uso", card.use)}
      ${row("Effetto", card.effect, " cm-effect")}
    </div>`;
  modal.querySelector(".cm-close").addEventListener("click", hideCardModal);
  document.getElementById("card-modal-backdrop").classList.add("open");
}

export function hideCardModal() {
  document.getElementById("card-modal-backdrop").classList.remove("open");
}

export function renderCards(cards) {
  const scroller = document.getElementById("card-scroller");
  document.getElementById("card-count-badge").textContent = String(cards.length);
  scroller.innerHTML = "";
  if (!cards.length) {
    scroller.innerHTML = '<p class="empty-panel">Nessuna carta trovata.</p>';
    return;
  }
  cards.forEach((card) => {
    const phase = phaseOf(card.phase);
    const el = document.createElement("div");
    el.className = `card-item card-item--${phase ? phase.key : ""}`;
    el.dataset.phase = phase ? phase.label.toLowerCase() : "";
    el.innerHTML = `
      <p class="card-item-name">${linkify(card.name)}</p>
      <div class="card-item-footer">
        ${card.type ? `<span class="card-item-type">${linkify(card.type)}</span>` : ""}
        ${phase ? phaseTag(phase) : ""}
      </div>`;
    el.addEventListener("click", () => showCardModal(card));
    scroller.appendChild(el);
  });
}

export function initCardsDrawer() {
  const drawer = document.getElementById("cards-drawer");
  const toggle = document.getElementById("cards-toggle");
  const backdrop = document.getElementById("card-modal-backdrop");
  toggle.addEventListener("click", () => {
    const open = drawer.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
    document.getElementById("cards-body").setAttribute("aria-hidden", String(!open));
  });
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) hideCardModal();
  });
}
