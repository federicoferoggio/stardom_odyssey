// 🕰 Timeline panel: one month per page, synced with the time slider. Shows
// the GM's narrative events plus lines generated from the data: every fleet
// event the simulation produced and every stat change starting or expiring.
import { byId } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { STAT_LABELS } from "../core/rules.js";
import { state } from "./state.js";
import { getTargetTick, setTargetTick } from "./time.js";

let monthsByNumber = {};
let autoEventsByMonth = {};
let shownMonth = null;

// Built once per data load.
export function buildTimelineEvents() {
  monthsByNumber = Object.fromEntries(state.model.timeline.months.map((m) => [m.month, m]));
  autoEventsByMonth = {};
  const add = (month, text) => {
    const n = Math.round(Number(month));
    if (Number.isFinite(n)) (autoEventsByMonth[n] = autoEventsByMonth[n] || []).push(text);
  };
  const statLines = [];
  state.model.statChanges.forEach((change) => {
    const label = STAT_LABELS[change.stat];
    const amount = Number(change.amount);
    if (!change.family || !label || !Number.isFinite(amount) || !Number.isFinite(Number(change.month))) return;
    const amountText = amount > 0 ? `+${amount}` : `${amount}`;
    statLines.push([change.month, `📊 ${change.family}: ${label} ${amountText}${change.reason ? ` — ${change.reason}` : ""}.`]);
    if (change.to != null && String(change.to).toLowerCase() !== "infinity" && Number.isFinite(Number(change.to)))
      statLines.push([change.to, `⌛ ${change.family}: ${label} modifier (${amountText}) expires.`]);
  });
  // Fleet events first, then stat changes, as each month lists them.
  state.world.events.forEach((e) => add(e.month, e.text));
  statLines.forEach(([month, text]) => add(month, text));
  shownMonth = null;
}

export function renderTimelinePanel(t) {
  const monthNum = Math.round(t);
  if (monthNum === shownMonth) return;
  shownMonth = monthNum;
  const month = monthsByNumber[monthNum];
  byId("timeline-panel-month").textContent = `Mese ${monthNum}`;
  byId("timeline-panel-title").textContent = (month && month.title) || "—";
  const host = byId("timeline-panel-events");
  const narrative = ((month && month.events) || []).filter(Boolean);
  const auto = autoEventsByMonth[monthNum] || [];
  if (!narrative.length && !auto.length) {
    host.innerHTML = '<div class="opinion-empty">Nessun evento registrato per questo mese.</div>';
    return;
  }
  host.innerHTML = [
    ...narrative.map((text) => `<div class="timeline-event-row"><div class="timeline-event-desc">${linkify(text)}</div></div>`),
    ...auto.map((text) => `<div class="timeline-event-row auto"><div class="timeline-event-desc">${linkify(text)}</div></div>`),
  ].join("");
}

export function initTimelinePanel() {
  byId("timeline-prev-btn").addEventListener("click", () => setTargetTick(Math.round(getTargetTick()) - 1));
  byId("timeline-next-btn").addEventListener("click", () => setTargetTick(Math.round(getTargetTick()) + 1));
}
