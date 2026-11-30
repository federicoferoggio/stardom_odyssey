// "Simula un ordine": what if this fleet got this order now? The order (move
// to a place, or follow a fleet) is issued at the slider's month and
// replaces that fleet's later orders; the whole campaign is re-simulated,
// so launch windows, replans and interceptions are all real. The result is
// a summary in the fleet card plus translucent ghosts on the map that move
// with the slider. One simulation at a time.
import { byId, h } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { GEOMETRY, fmtMonth } from "../engine/index.js";
import { drawFleetOverlays } from "./fleet-overlays.js";
import { fleetCardSim, openFleet, renderFleetInfo, setSlot } from "./fleet-card.js";
import { allPlaces } from "./places.js";
import { placeLabel, state } from "./state.js";

let sim = null; // {id, fleet, order, world, targetValue, summaryHtml}
let simSeq = 0;
let picking = false; // the next click on a place/fleet sets the target

export const currentSim = () => sim;
export const isPicking = () => picking;

function targetGroups(fleet, filter) {
  const q = (filter || "").trim().toLowerCase();
  const groups = [
    { label: "Pianeti", items: [] },
    { label: "Lune", items: [] },
    { label: "Strutture", items: [] },
    { label: "Punti d'interesse", items: [] },
    { label: "Flotte (inseguimento)", items: [] },
  ];
  allPlaces().forEach((b) => {
    const gi = b.type === "planet" ? 0 : b.type === "moon" ? 1 : b.type === "point" ? 3 : 2;
    groups[gi].items.push({ value: `place:${b.id}`, label: b.owner ? `${b.name} (${b.owner})` : b.name });
  });
  state.world.fleets.forEach((f) => {
    if (f.id !== fleet.id) groups[4].items.push({ value: `fleet:${f.id}`, label: `${f.name} — ${f.owner}` });
  });
  groups.forEach((g) => {
    g.items = g.items.filter((it) => !q || it.label.toLowerCase().includes(q)).sort((a, b) => a.label.localeCompare(b.label));
  });
  return groups.filter((g) => g.items.length);
}

// Options are rebuilt on every filter keystroke (Safari can't hide <option>s).
function fillSelect(select, fleet, filter, keepValue) {
  select.innerHTML = "";
  targetGroups(fleet, filter).forEach((g) => {
    const og = document.createElement("optgroup");
    og.label = g.label;
    g.items.forEach((it) => {
      const o = document.createElement("option");
      o.value = it.value;
      o.textContent = it.label;
      og.appendChild(o);
    });
    select.appendChild(og);
  });
  if (keepValue) select.value = keepValue;
}

export function buildSimForm(fleet, card, slots) {
  const box = card.appendChild(h("div", "fleet-sim"));
  const head = box.appendChild(h("div", "fleet-sim-head", "🧭 Simula un ordine "));
  slots.simMonth = head.appendChild(h("span", "fleet-sim-month"));
  const filter = box.appendChild(h("input", "fleet-sim-filter"));
  filter.type = "search";
  filter.placeholder = "Cerca un luogo o una flotta…";
  const select = box.appendChild(h("select", "fleet-sim-target"));
  fillSelect(select, fleet, "", sim && sim.fleet === fleet ? sim.targetValue : null);
  filter.addEventListener("input", () => fillSelect(select, fleet, filter.value, select.value));
  const actions = box.appendChild(h("div", "fleet-sim-actions"));
  const pick = actions.appendChild(h("button", "fleet-sim-pick", "🎯 Scegli sulla mappa"));
  const run = actions.appendChild(h("button", "fleet-sim-run", "Simula"));
  const cancel = actions.appendChild(h("button", "fleet-sim-cancel", "Annulla"));
  [pick, run, cancel].forEach((b) => (b.type = "button"));
  slots.simResult = box.appendChild(h("div", "fleet-sim-result"));
  pick.addEventListener("click", () => setPicking(!picking));
  run.addEventListener("click", () => {
    if (select.value) runSim(fleet, select.value);
  });
  cancel.addEventListener("click", clearSim);
  return { select, filter, pick };
}

export function setPicking(on) {
  picking = on;
  byId("solar-svg").style.cursor = on ? "crosshair" : "grab";
  fleetCardSim()?.pick.classList.toggle("active", on);
  renderSimResult();
}

export function pickSimTarget(target) {
  const fleet = openFleet();
  if (!fleet) return setPicking(false);
  if (target.fleetId === fleet.id) return; // clicked itself: keep waiting
  const value = target.fleetId ? `fleet:${target.fleetId}` : `place:${target.bodyId}`;
  const form = fleetCardSim();
  form.filter.value = "";
  fillSelect(form.select, fleet, "", value);
  setPicking(false);
  runSim(fleet, value);
}

function runSim(fleet, value) {
  const sep = value.indexOf(":");
  const kind = value.slice(0, sep),
    id = value.slice(sep + 1);
  const month = Math.round(state.tick * 100) / 100;
  const order = { month, action: kind === "fleet" ? "follow" : "move", target: id };
  const world = state.world.withOrder(fleet.id, order);
  sim = { id: ++simSeq, fleet, order, targetValue: value, world, summaryHtml: summaryHtml(fleet, order, world) };
  renderSimResult();
  renderFleetInfo();
  drawFleetOverlays(state.tick);
}

export function clearSim() {
  const had = sim || picking;
  sim = null;
  if (picking) setPicking(false);
  renderSimResult();
  if (had && state.ready) drawFleetOverlays(state.tick);
}

export function renderSimResult() {
  const fleet = openFleet();
  if (!fleet) return;
  let html = "";
  if (picking) html = `<div class="fleet-sim-hint">Clicca un luogo o una flotta sulla mappa (Esc per annullare).</div>`;
  else if (sim && sim.fleet === fleet) html = sim.summaryHtml;
  setSlot("simResult", html);
}

// What the simulated order leads to, read back from the simulated world.
function summaryHtml(f, order, w) {
  const m = order.month;
  const after = (x) => x.month >= m - 1e-9;
  const errs = w.errorsOf(f.id).filter(after);
  const events = w.events.filter((e) => after(e) && e.fleetId === f.id);
  const lines = [];
  let outcome,
    ok = true;
  if (order.action === "move") {
    const dest = order.target;
    const name = placeLabel(dest);
    const segs = w.segmentsOf(f.id);
    const arrive = segs.find((seg) => seg.from >= m - 1e-9 && seg.mode === "body" && seg.bodyId === dest && !seg.tripId);
    const rejected = errs.find((e) => e.message.startsWith("Nessuna rotta"));
    if (arrive && arrive.from - m < 1e-6) outcome = `La flotta è già a ${name}.`;
    else if (arrive) {
      const arr = arrive.from;
      outcome = `➤ Arriva a ${name} al mese ${fmtMonth(arr)} (${fmtMonth(arr - m)} mesi)`;
      const stops = [];
      let wait = 0,
        flown = 0;
      segs.forEach((seg) => {
        if (seg.to <= m || seg.from >= arr) return;
        const a = Math.max(seg.from, m),
          b = Math.min(seg.to, arr);
        if (seg.waitFor) wait += b - a;
        if (seg.mode === "course" && seg.eta > seg.dep)
          flown +=
            (Math.hypot(seg.endPos.x - seg.startPos.x, seg.endPos.y - seg.startPos.y) / GEOMETRY.DIST_SCALE) *
            ((b - a) / (seg.eta - seg.dep));
        if (seg.mode === "body" && seg.tripId && seg.from > m + 1e-6 && seg.bodyId !== dest) stops.push(seg);
      });
      if (stops.length)
        lines.push(`Scali: ${stops.map((seg, i) => `${i + 1}. ${placeLabel(seg.bodyId)} (mese ${fmtMonth(seg.from)})`).join(" → ")}`);
      lines.push(`${fmtMonth(flown)} UA percorse${wait > 0.05 ? ` · ${fmtMonth(wait)} mesi in attesa di finestre di lancio` : ""}`);
      const sup = w.supportAt(f.id, arr + 1e-3);
      if (sup && f.bonusRange != null) {
        const where = sup.nearest ? ` (${sup.nearest.distAU.toFixed(1)}/${f.bonusRange} UA da ${placeLabel(sup.nearest.id)})` : "";
        lines.push(sup.bonusActive ? `✅ Bonus attivo all'arrivo${where}` : `⛔ Bonus inattivo all'arrivo${where}`);
      }
    } else {
      ok = false;
      outcome = rejected
        ? `⚠ ${rejected.message.replace(/ Riprova al prossimo cambio di opinione\.$/, "")}`
        : `⚠ Non arriva a ${name} entro il mese ${fmtMonth(w.simEnd)} (fine della timeline).`;
    }
  } else {
    const target = state.world.fleetsById[order.target];
    const tName = target ? target.name : order.target;
    const contact = events.find((e) => e.kind === "contact");
    const escort = events.find((e) => e.kind === "escort");
    const stopped = errs.find((e) => e.message.startsWith("Inseguimento interrotto"));
    if (contact)
      outcome = `⚔ Intercetta ${tName} al mese ${fmtMonth(contact.month)} (${fmtMonth(contact.month - m)} mesi): entrambe le flotte si fermano.`;
    else if (escort) outcome = `🤝 Raggiunge ${tName} al mese ${fmtMonth(escort.month)} e la affianca (nessuno scontro: opinione ≥ 0).`;
    else {
      ok = false;
      outcome = stopped ? `⚠ ${stopped.message}` : `⚠ Non raggiunge ${tName} entro il mese ${fmtMonth(w.simEnd)} (fine della timeline).`;
    }
  }
  events
    .filter((e) => e.kind === "replan" || e.kind === "arcane" || e.kind === "resupply")
    .forEach((e) => lines.push(`mese ${fmtMonth(e.month)} · ${e.text}`));
  w.events
    .filter((e) => after(e) && e.kind === "contact" && e.fleetId !== f.id && e.text.includes(f.name))
    .forEach((e) => lines.push(`mese ${fmtMonth(e.month)} · ${e.text}`));
  return (
    `<div class="fleet-sim-outcome ${ok ? "ok" : "bad"}">${linkify(outcome)}</div>` +
    lines.map((l) => `<div class="fleet-sim-line">${linkify(l)}</div>`).join("") +
    `<div class="fleet-sim-note">Scorri la timeline per vedere il percorso simulato (il fantasma tratteggiato sulla mappa).</div>`
  );
}
