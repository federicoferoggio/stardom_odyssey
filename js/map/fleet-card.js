// The fleet card in the ℹ️ Info panel. Built once when a fleet is selected;
// its live slots (status, bonus bar, route, warnings) are refreshed every
// tick, touching the DOM only when their content changes.
import { byId, escapeHtml, h } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { fmtMonth } from "../engine/index.js";
import { setFollow } from "./camera.js";
import { familyColor, safeColor } from "./colors.js";
import { FLEET_OVERLAYS, overlayEnabled, setOverlayEnabled, setOverlayFleet } from "./fleet-overlays.js";
import { renderComposition, renderFamilyQuickView, renderLocalizedAssets, renderResourceChips, setInfoOwner } from "./info-panel.js";
import { buildSimForm, clearSim, currentSim, isPicking, pickSimTarget, renderSimResult } from "./simulator.js";
import { fleetState, placeLabel, state } from "./state.js";
import { openToolbarPanel } from "./toolbar.js";
import { enterView } from "./views.js";

let card = null; // {fleet, slots: {name: element}, last: {name: html}, sim}
export const openFleet = () => (card ? card.fleet : null);
export const fleetCardSim = () => card && card.sim;

// One-line status of a fleet at t ({icon, text}): card and family screen.
export function fleetStatus(fleet, st, t) {
  if (!st) return { icon: "?", text: "—" };
  if (st.destroyed) return { icon: "💥", text: `Distrutta (mese ${fmtMonth(st.segment.from)})` };
  if (st.notYetSpawned)
    return { icon: "🛠", text: `In costruzione: entra in servizio al mese ${fmtMonth(fleet.spawn.month)} a ${placeLabel(fleet.spawn.at)}` };
  if (st.disabled) {
    const d = st.disabled;
    const where = d.destId ? placeLabel(d.destId) : "il punto in cui si trova";
    return t < d.arrival
      ? {
          icon: "⏸",
          text: `Disabilitata: ripiega su ${where} (arrivo mese ${fmtMonth(d.arrival)}), poi bloccata fino al mese ${fmtMonth(d.until)}`,
        }
      : { icon: "⏸", text: `Disabilitata: bloccata su ${where} fino al mese ${fmtMonth(d.until)}` };
  }
  if (st.frozen) return { icon: "⚔", text: "Ferma dopo un contatto: attende un nuovo ordine" };
  if (st.tripInfo) {
    const ti = st.tripInfo;
    if (ti.purpose === "follow") return { icon: "🎯", text: `Insegue ${ti.destLabel}` };
    const base = `In rotta verso ${ti.destLabel}${ti.arrival != null ? `, arrivo mese ${fmtMonth(ti.arrival)}` : ""}`;
    if (st.pending)
      return {
        icon: "⏳",
        text: `${base} — attende una finestra di lancio verso ${placeLabel(st.pending.toId)} (partenza mese ${fmtMonth(st.pending.departureMonth)})`,
      };
    return { icon: "➤", text: base };
  }
  if (st.mode === "body") return { icon: "🛰", text: `In stazionamento su ${placeLabel(st.bodyId)}` };
  return { icon: "📍", text: "Ferma nello spazio" };
}

// One-line support/bonus reading (fleet chips in a place's panel).
export function fleetSupportText(fleet) {
  const sup = state.world.supportAt(fleet.id, state.tick);
  if (!sup) return null;
  if (sup.disabled) return { active: false, text: "⛔ Bonus inattivo: flotta disabilitata" };
  if (fleet.bonusRange == null) return { active: true, text: "✅ Bonus sempre attivo (nessun limite di supporto)" };
  const where = sup.nearest ? `${sup.nearest.distAU.toFixed(1)}/${fleet.bonusRange} UA da ${placeLabel(sup.nearest.id)}` : "?";
  return sup.bonusActive
    ? { active: true, text: `✅ Bonus attivo — supportata (${where})` }
    : { active: false, text: `⛔ Bonus inattivo — fuori supporto (${where})` };
}

export function setSlot(name, html) {
  if (!card || !card.slots[name] || card.last[name] === html) return;
  card.last[name] = html;
  card.slots[name].innerHTML = html;
}

export function closeFleetCard() {
  const host = byId("info-fleet");
  host.innerHTML = "";
  host.style.display = "none";
  card = null;
  byId("info-desc").style.display = "";
  byId("info-meta").style.display = "";
}

function buildFleetCard(fleet) {
  const host = byId("info-fleet");
  host.innerHTML = "";
  host.style.display = "block";
  byId("info-desc").style.display = "none";
  byId("info-meta").style.display = "none";
  const el = h("div", "fleet-card");
  el.style.setProperty("--fleet-color", safeColor(familyColor(fleet.owner)));
  el.appendChild(h("div", "fleet-type-pill", escapeHtml(fleet.typeLabel)));
  const tiles = el.appendChild(h("div", "fleet-stat-tiles"));
  const tile = (label, value, unit) =>
    tiles.appendChild(
      h(
        "div",
        "fleet-stat",
        `<span class="fleet-stat-label">${label}</span><span class="fleet-stat-value">${escapeHtml(value)} <small>${linkify(unit)}</small></span>`,
      ),
    );
  tile("Velocità", fleet.speed, "UA/mese");
  tile("Salto max", fleet.range ?? "∞", "UA");
  tile("Supporto", fleet.bonusRange ?? "∞", "UA");
  const slots = {};
  slots.status = el.appendChild(h("div", "fleet-status"));
  slots.bonus = el.appendChild(h("div", "fleet-bonus"));
  el.appendChild(
    h("div", "fleet-bonus-text", `<span class="fleet-section-label">Bonus</span>${linkify(fleet.bonus || "Nessun bonus dichiarato.")}`),
  );
  slots.route = el.appendChild(h("div", "fleet-route"));
  slots.warn = el.appendChild(h("div", "fleet-warnings"));
  el.appendChild(h("div", "fleet-section-label", "Sulla mappa"));
  const pills = el.appendChild(h("div", "fleet-overlay-pills"));
  FLEET_OVERLAYS.forEach(({ key, label }) => {
    const b = pills.appendChild(
      h("button", "fleet-pill" + (overlayEnabled(key) ? " on" : ""), `<span class="fleet-pill-swatch swatch-${key}"></span>${label}`),
    );
    b.type = "button";
    b.addEventListener("click", () => {
      const on = !b.classList.contains("on");
      b.classList.toggle("on", on);
      setOverlayEnabled(key, on);
    });
  });
  const sim = buildSimForm(fleet, el, slots);
  host.appendChild(el);
  card = { fleet, slots, last: {}, sim };
  renderSimResult();
}

// Bonus line + a bar that is full at a support point and empties toward
// the edge of the supported area (red and empty outside it).
function bonusSlotHtml(fleet, t) {
  const sup = state.world.supportAt(fleet.id, t);
  if (!sup) return "";
  if (sup.disabled) return `<div class="fleet-bonus-head off">⛔ Bonus inattivo<span>flotta disabilitata</span></div>`;
  if (fleet.bonusRange == null) return `<div class="fleet-bonus-head on">✅ Bonus sempre attivo</div>`;
  const d = sup.nearest ? sup.nearest.distAU : null;
  const fill = d == null ? 0 : Math.max(0, Math.min(1, 1 - d / fleet.bonusRange));
  const where = sup.nearest ? `${d.toFixed(1)} / ${fleet.bonusRange} UA da ${placeLabel(sup.nearest.id)}` : "";
  const cls = sup.bonusActive ? "on" : "off";
  return `<div class="fleet-bonus-head ${cls}">${sup.bonusActive ? "✅ Bonus attivo" : "⛔ Bonus inattivo: fuori supporto"}<span>${linkify(where)}</span></div>
    <div class="fleet-bonus-bar ${cls}" title="Piena sul punto di supporto, vuota al bordo dell'area"><div class="fleet-bonus-fill" style="width:${(sup.bonusActive ? Math.max(0.04, fill) * 100 : 0).toFixed(1)}%"></div></div>`;
}

function routeSlotHtml(fleet, st, t) {
  const rt = state.world.routeAt(fleet.id, t);
  if (!rt || rt.follow || !rt.stops.length) return "";
  const rows = rt.stops
    .map(
      (s, i) =>
        `<div class="fleet-route-row${s.arcane ? " arcane" : ""}"><span class="fleet-route-num">${i === rt.stops.length - 1 ? "★" : i + 1}</span><span class="fleet-route-name">${linkify(placeLabel(s.id))}${s.arcane ? " ⚡" : ""}</span><span class="fleet-route-eta">mese ${fmtMonth(s.eta)}</span></div>`,
    )
    .join("");
  const note =
    st && st.mode === "transit" && st.rangeLeft != null
      ? `<div class="fleet-route-note">${linkify(`⛽ Raggio residuo su questo salto: ${st.rangeLeft.toFixed(1)} UA`)}</div>`
      : "";
  return `<div class="fleet-section-label">Rotta</div>${rows}${note}`;
}

function warnSlotHtml(st) {
  const errs = (st && st.errors) || [];
  if (!errs.length) return "";
  const more = errs.length > 1 ? ` <span class="fleet-warn-more">(+${errs.length - 1} avvisi precedenti nella scheda famiglia)</span>` : "";
  return `⚠ ${linkify(errs[errs.length - 1].message)}${more}`;
}

export function renderFleetInfo(t = state.tick) {
  if (!card) return;
  const fleet = card.fleet;
  const st = fleetState(fleet, t);
  const status = fleetStatus(fleet, st, t);
  setSlot("status", `<span class="fleet-status-icon">${status.icon}</span><span>${linkify(status.text)}</span>`);
  setSlot("bonus", bonusSlotHtml(fleet, t));
  setSlot("route", routeSlotHtml(fleet, st, t));
  setSlot("warn", warnSlotHtml(st));
  const sim = currentSim();
  setSlot("simMonth", sim && sim.fleet === fleet ? `ordine al mese ${fmtMonth(sim.order.month)}` : `dal mese ${fmtMonth(t)}`);
}

// Clicking a fleet (its token, trail, chip, search result, family row).
export function showFleetInfo(fleet) {
  if (isPicking()) {
    pickSimTarget({ fleetId: fleet.id });
    return;
  }
  enterView(() => showFleetInfo(fleet));
  if (currentSim() && currentSim().fleet !== fleet) clearSim();
  byId("info-name").textContent = fleet.name || fleet.id;
  setInfoOwner(fleet.owner, familyColor(fleet.owner));
  buildFleetCard(fleet);
  renderFleetInfo();
  renderResourceChips(null);
  renderComposition(null);
  renderLocalizedAssets(null);
  renderFamilyQuickView(fleet.owner);
  setFollow({ type: "fleet", fleet });
  setOverlayFleet(fleet);
  openToolbarPanel("info");
}
