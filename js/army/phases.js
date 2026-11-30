// Battle phases: data spells them "startturn", "Start Turn", ...; the UI
// shows the label and colours by key (phase-tag--<key>, card-item--<key>).
import { escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";

const PHASES = {
  deployment: "Deployment",
  startturn: "Start Turn",
  power: "Power",
  movement: "Movement",
  shooting: "Shooting",
  charge: "Charge",
  fight: "Fight",
  endturn: "End Turn",
  passive: "Passive",
};

// raw phase -> {key, label} (key "" for a phase this table doesn't know).
export function phaseOf(raw) {
  if (!raw) return null;
  const key = raw.replace(/\s+/g, "").toLowerCase();
  return PHASES[key] ? { key, label: PHASES[key] } : { key: "", label: raw.trim() };
}

export const phaseTag = (phase) =>
  `<span class="phase-tag phase-tag--${phase.key}" data-phase="${escapeHtml(phase.label)}">${linkify(phase.label)}</span>`;

// The phase selected in the phase bar ("Shooting", ...), or null for all.
let activePhase = null;

// Hides abilities and cards of other phases (passive ones always show).
export function applyPhaseFilter() {
  const visible = (phase) => !activePhase || phase === "passive" || phase === activePhase.toLowerCase();
  document.querySelectorAll(".ability-block").forEach((block) => {
    block.classList.toggle("phase-hidden", !visible((block.dataset.phase || "").toLowerCase()));
  });
  document.querySelectorAll(".card-item").forEach((item) => {
    item.style.display = visible(item.dataset.phase || "") ? "" : "none";
  });
}

export function initPhaseBar() {
  const buttons = document.querySelectorAll("#phase-bar .phase-btn");
  buttons.forEach((btn) =>
    btn.addEventListener("click", () => {
      const selecting = activePhase !== btn.dataset.phase;
      activePhase = selecting ? btn.dataset.phase : null;
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(selecting && b === btn)));
      applyPhaseFilter();
    }),
  );
}
