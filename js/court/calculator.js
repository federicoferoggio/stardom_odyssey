// The roll calculator: pick an action, see every bonus that could apply
// (family assets, leader traits, treaties, assets of the place defended),
// tick the situational ones and read the resulting dice pool.
import { byId, escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { PLAYER_FAMILY, STAT_LABELS, hasGovernmentEffect, normalizeKey } from "../core/rules.js";
import { effectiveInputStats } from "./family.js";
import {
  calculateDicePool,
  deltaIsZero,
  formatDelta,
  modifierIsMandatory,
  modifierMatches,
  parseLocalizedAsset,
  parseManualBonus,
  parseModifierAmount,
} from "./dice.js";

const MODIFIER_GROUPS = [
  ["assets", "Asset della famiglia"],
  ["court", "Tratti della Corte"],
  ["treaties", "Trattati"],
  ["localized", "Asset legati al luogo"],
];
const EMPTY_ACTION =
  '<p class="empty-state">Seleziona un’azione per vedere la descrizione, i modificatori applicabili e la riserva di dadi.</p>';

let ctx = null;
let entries = []; // modifier entries offered for the selected action
let divineOutcome = "none"; // Volontà Divina: survives switching action

const selectedAction = () => ctx.actionsByName[byId("actionsMenu").value] || null;
const selectValue = (id) => byId(id)?.value || "";

function collectModifiers(action, situation) {
  const out = [];
  const push = (entry) => out.push({ ...entry, id: `modifier-${out.length}` });
  const matches = (m) => modifierMatches(m, action.name, action.rolls, situation.warReason);

  for (const asset of [...ctx.familyAssets, ...ctx.treatyAssets]) {
    for (const modifier of asset.modifiers || []) {
      if (!matches(modifier)) continue;
      push({
        group: "assets",
        source: asset.treatyName ? `Asset da trattato · ${asset.treatyName} · ${asset.partner}` : "Asset della famiglia",
        name: asset.name || "Asset senza nome",
        modifier,
        description: asset.description || "",
        effect: asset.effect || "",
      });
    }
  }

  for (const leader of ctx.leaders) {
    for (const traitId of leader.traits) {
      const trait = ctx.traitsById[traitId];
      // Army-phase modifiers belong to battles, not to a Company dice pool.
      for (const modifier of trait?.modifiers || []) {
        if (modifier.armies || !matches(modifier)) continue;
        push({
          group: "court",
          source: `${leader.role || "Corte"} · ${leader.name}`,
          name: trait.label || traitId,
          modifier,
          description: trait.description || "",
          effect: "",
        });
      }
    }
  }

  for (const row of ctx.treaties) {
    for (const modifier of ctx.model.treatyModifiers(row)) {
      if (!matches(modifier)) continue;
      // Bonuses "against the other party" only count when rolling against them.
      const needsPartner = /altro partito|altra parte|controparte/i.test(String(modifier.situation || ""));
      if (needsPartner && normalizeKey(situation.opponent) !== normalizeKey(row.partner)) continue;
      push({
        group: "treaties",
        source: `Trattato · ${row.type} · ${row.partner}`,
        name: row.type,
        modifier,
        description: row.definition?.description || "",
        effect: row.definition?.effects || "",
      });
    }
  }

  if (action.asksLocation && situation.location) {
    for (const asset of ctx.localizedAssets.filter((a) => a.place.id === situation.location)) {
      const parsed = parseLocalizedAsset(asset);
      if (parsed.stat && !action.rolls.includes(parsed.stat)) continue;
      push({
        group: "localized",
        source: `Asset del luogo · ${parsed.placeName}`,
        name: asset.name || "Asset localizzato",
        modifier: { stat: parsed.stat || "all", amount: parsed.conflict ? 0 : parsed.amount, situation: parsed.situation, always: false },
        description: asset.description || "",
        effect: asset.effect || "",
        conflict: parsed.conflict,
      });
    }
  }
  return out;
}

function modifierCard(entry) {
  const modifier = entry.modifier;
  const mandatory = modifierIsMandatory(modifier);
  const delta = parseModifierAmount(modifier.amount);
  const deltaClass = Object.values(delta).some((v) => v < 0) ? "modifier-delta penalty" : "modifier-delta";
  const badge = mandatory ? '<span class="badge-mandatory">Automatico</span>' : '<span class="badge-optional">Situazionale</span>';
  return `
    <article class="modifier-card${mandatory ? " mandatory" : ""}${entry.conflict ? " conflicting" : ""}">
      <label class="modifier-toggle">
        <input type="checkbox" class="modifier-checkbox" data-modifier-id="${escapeHtml(entry.id)}" ${mandatory ? "checked disabled" : ""}>
        <span class="modifier-title">${linkify(entry.name)} ${badge}</span>
        <span class="${deltaClass}">${linkify(formatDelta(delta))}</span>
      </label>
      <p class="modifier-source">${linkify(entry.source)}</p>
      ${modifier.situation ? `<p class="modifier-situation"><strong>Quando applicarlo:</strong> ${linkify(modifier.situation)}</p>` : ""}
      ${entry.effect ? `<p class="modifier-effect"><strong>Effetto:</strong> ${linkify(entry.effect)}</p>` : ""}
      ${entry.description ? `<p class="modifier-asset-description">${linkify(entry.description)}</p>` : ""}
      ${deltaIsZero(delta) ? '<p class="modifier-note">Modifica il risultato o applica un effetto speciale; non aggiunge né rimuove dadi.</p>' : ""}${entry.conflict ? '<p class="modifier-conflict">Il JSON contiene due valori incompatibili. Verificare la regola prima di applicare un bonus.</p>' : ""}
    </article>`;
}

function renderModifierGroups() {
  const host = byId("modifier-area");
  const html = MODIFIER_GROUPS.map(([key, title]) => {
    const group = entries.filter((e) => e.group === key);
    return group.length ? `<div class="modifier-group"><h3>${title}</h3>${group.map(modifierCard).join("")}</div>` : "";
  }).join("");
  host.innerHTML =
    html ||
    '<p class="no-modifiers">Nessun modificatore strutturato di asset, Corte o trattati è associato a questo tiro. Controlla comunque gli effetti narrativi e le condizioni elencate nella scheda della famiglia.</p>';
  host.querySelectorAll(".modifier-checkbox").forEach((box) => box.addEventListener("change", recalculateRoll));
}

function refreshModifiers() {
  const action = selectedAction();
  if (!action) return;
  entries = collectModifiers(action, {
    warReason: selectValue("warReasonsMenu"),
    opponent: selectValue("opponentMenu"),
    location: selectValue("locationMenu"),
  });
  renderModifierGroups();
  recalculateRoll();
}

const option = (value, label = value) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;

function warReasonMarkup() {
  return `
    <div class="action-extra">
      <label for="warReasonsMenu">Obiettivo dell’attacco</label>
      <select id="warReasonsMenu">
        <option value="">Seleziona una ragione di guerra…</option>
        ${ctx.warReasons.map((r) => option(r.name)).join("")}
      </select>
      <p id="warReasonDescription">La descrizione dell’obiettivo selezionato apparirà qui.</p>
    </div>`;
}

function opponentMarkup() {
  return `
    <div class="action-extra">
      <label for="opponentMenu">Compagnia coinvolta (per i bonus legati alla controparte)</label>
      <select id="opponentMenu">
        <option value="">Seleziona una compagnia…</option>
        ${ctx.model.families
          .filter((f) => f.name !== PLAYER_FAMILY)
          .map((f) => option(f.name))
          .join("")}
      </select>
    </div>`;
}

function locationMarkup() {
  const places = [...new Map(ctx.localizedAssets.map((a) => [a.place.id, a.place])).values()];
  if (!places.length) return "";
  return `
    <div class="action-extra">
      <label for="locationMenu">Luogo del tiro di Difesa</label>
      <select id="locationMenu">
        <option value="">Nessun luogo selezionato</option>
        ${places.map((p) => option(p.id, p.name)).join("")}
      </select>
      <p>Gli asset locali vengono proposti solo se il luogo e l’azione corrispondono.</p>
    </div>`;
}

function treatyMarkup() {
  const offerable = ctx.model.pactTypes.filter((p) => p.category !== "unique");
  if (!offerable.length) return '<div class="action-extra"><p>Le definizioni dei trattati non sono disponibili.</p></div>';
  return `
    <div class="action-extra">
      <label for="treatyTypeMenu">Tipo di trattato da proporre</label>
      <select id="treatyTypeMenu">
        <option value="">Seleziona un trattato…</option>
        ${offerable.map((p) => option(p.name)).join("")}
      </select>
      <div id="treatyTypeDetails"></div>
    </div>`;
}

function fleetCostMarkup() {
  const cost = ctx.fleetCount * 2;
  const difficulty = ctx.fleetCount * 3;
  return `<div class="action-extra fleet-details"><strong>Flotte attualmente possedute:</strong> ${ctx.fleetCount}. <strong>Costo:</strong> Might −${cost} e Treasure −${cost} permanente. <strong>Difficoltà (3 volte il numero di flotte attuali possedute):</strong> Height ${difficulty}.</div>`;
}

function divineWillMarkup() {
  const effects = ctx.government?.effects;
  if (!hasGovernmentEffect(effects, "Volontà Divina")) return "";
  const effect = effects.find((e) => normalizeKey(e.name) === normalizeKey("Volontà Divina"));
  return `
    <div class="action-extra government-roll-control">
      <label for="divineOutcomeMenu">Volontà Divina · esito del tiro mensile</label>
      <select id="divineOutcomeMenu">
        <option value="none">Non applicare un esito</option>
        <option value="blessing">Benedizione · +2d a tutti i tiri</option>
        <option value="punishment">Castigo · −2d a tutti i tiri</option>
      </select>
      <p>${linkify(effect.description)}</p>
      <p class="input-note">La pagina non tira il d10 mensile: seleziona l’esito effettivamente ottenuto.</p>
    </div>`;
}

function renderActionDetails() {
  const action = selectedAction();
  const host = byId("actionDetails");
  if (!action) {
    entries = [];
    host.innerHTML = EMPTY_ACTION;
    return;
  }
  host.innerHTML = `
    <p class="action-description">${linkify(action.description)}</p>
    ${action.asksWarReason ? warReasonMarkup() : ""}${action.asksOpponent ? opponentMarkup() : ""}${action.asksLocation ? locationMarkup() : ""}${action.asksTreaty ? treatyMarkup() : ""}${action.showsFleetCost ? fleetCostMarkup() : ""}
    ${divineWillMarkup()}
    <div class="action-extra modifier-extra">
      <div class="modifier-area-heading">
        <label>Bonus e malus applicabili</label>
        <span class="modifier-legend"><span class="legend-auto">Automatico</span> · <span class="legend-situational">Situazionale, da selezionare</span></span>
      </div>
      <div id="modifier-area"><p class="empty-state">Calcolo dei modificatori…</p></div>
    </div>
    <div class="action-control">
      <label for="bonusDropdown">Bonus / malus manuale (per effetti narrativi non strutturati)</label>
      <select id="bonusDropdown">
        <option value="none">Nessun modificatore</option>
        <option value="-3d">−3 dadi normali</option>
        <option value="-2d">−2 dadi normali</option>
        <option value="-1d">−1 dado normale</option>
        <option value="1d">+1 dado normale</option>
        <option value="2d">+2 dadi normali</option>
        <option value="3d">+3 dadi normali</option>
        <option value="ED">+1 dado esperto</option>
        <option value="-ED">−1 dado esperto</option>
        <option value="MD">+1 dado maestro</option>
        <option value="-MD">−1 dado maestro</option>
        <option value="1+MD">+1 dado normale e +1 dado maestro</option>
        <option value="2+MD">+2 dadi normali e +1 dado maestro</option>
      </select>
    </div>
    <div id="rollSummary" class="roll-summary" aria-live="polite">
      <span class="roll-summary-label">Riserva calcolata</span>
      <div id="rollTotal" class="roll-summary-total">—</div>
      <p id="rollBreakdown" class="roll-summary-breakdown"></p>
      <p id="rollWarning" class="roll-warning" hidden></p>
    </div>`;

  const warSelect = byId("warReasonsMenu");
  warSelect?.addEventListener("change", () => {
    const reason = ctx.warReasons.find((r) => r.name === warSelect.value);
    byId("warReasonDescription").textContent = reason?.description || "Seleziona una ragione di guerra.";
    refreshModifiers();
  });
  byId("opponentMenu")?.addEventListener("change", refreshModifiers);
  byId("locationMenu")?.addEventListener("change", refreshModifiers);
  const treatySelect = byId("treatyTypeMenu");
  treatySelect?.addEventListener("change", () => {
    const info = ctx.model.pactTypesByName[treatySelect.value];
    byId("treatyTypeDetails").innerHTML = info
      ? `<p><strong>Descrizione:</strong> ${linkify(info.description || "—")}</p>
           <p><strong>Effetti:</strong> ${linkify(info.effects || "—")}</p>
           <p><strong>Costo di creazione:</strong> ${linkify(info.diplomacyCost || "—")}</p>
           <p><strong>Costo di rottura:</strong> ${linkify(info.breakupCost || "—")}</p>`
      : "";
  });
  const divineSelect = byId("divineOutcomeMenu");
  if (divineSelect) {
    divineSelect.value = divineOutcome;
    divineSelect.addEventListener("change", () => {
      divineOutcome = divineSelect.value;
      recalculateRoll();
    });
  }
  byId("bonusDropdown").addEventListener("change", recalculateRoll);
  refreshModifiers();
}

const signed = (n, unit) => `${n > 0 ? "+" : "−"}${Math.abs(n)}${unit}`;

export function recalculateRoll() {
  const action = selectedAction();
  if (!action || !byId("rollTotal")) return;
  const stats = effectiveInputStats(ctx);
  const rolled = action.rolls.map((key) => ({ label: STAT_LABELS[key] || key, value: stats[key] || 0 }));
  const baseDice = rolled.reduce((total, s) => total + s.value, 0);
  const deltas = [];
  const applied = [];
  for (const entry of entries) {
    const box = document.querySelector(`.modifier-checkbox[data-modifier-id="${entry.id}"]`);
    if (!modifierIsMandatory(entry.modifier) && !box?.checked) continue;
    deltas.push(parseModifierAmount(entry.modifier.amount));
    applied.push(`${entry.name} (${entry.source})`);
  }
  const manual = parseManualBonus(selectValue("bonusDropdown") || "none");
  if (!deltaIsZero(manual)) {
    deltas.push(manual);
    applied.push("Bonus / malus manuale");
  }
  if (divineOutcome === "blessing") {
    deltas.push({ normal: 2, expert: 0, master: 0 });
    applied.push("Volontà Divina · Benedizione");
  } else if (divineOutcome === "punishment") {
    deltas.push({ normal: -2, expert: 0, master: 0 });
    applied.push("Volontà Divina · Castigo");
  }

  const { modifiers, rawTotals, totals } = calculateDicePool(baseDice, deltas);
  const pool = [`${totals.normal}d10`];
  if (totals.expert) pool.push(`${totals.expert} ED`);
  if (totals.master) pool.push(`${totals.master} MD`);
  byId("rollTotal").textContent = pool.join(" + ");

  const details = [`Base: ${rolled.map((s) => `${s.label} (${s.value})`).join(" + ")} = ${baseDice}d10.`];
  if (modifiers.normal || modifiers.expert || modifiers.master) {
    const changes = [];
    if (modifiers.normal) changes.push(signed(modifiers.normal, " dadi normali"));
    if (modifiers.expert) changes.push(signed(modifiers.expert, " ED"));
    if (modifiers.master) changes.push(signed(modifiers.master, " MD"));
    details.push(`Modificatori netti: ${changes.join(", ")}.`);
  } else {
    details.push("Nessun modificatore numerico selezionato.");
  }
  if (applied.length) details.push(`Fonti applicate: ${applied.join("; ")}.`);
  byId("rollBreakdown").textContent = details.join(" ");

  const overReduced = rawTotals.normal < 0 || rawTotals.expert < 0 || rawTotals.master < 0;
  byId("rollWarning").hidden = !overReduced;
  byId("rollWarning").textContent = overReduced
    ? "Una riduzione supera i dadi disponibili per quel tipo: la riserva è stata limitata a zero."
    : "";
}

export function initCalculator(context) {
  ctx = context;
  const menu = byId("actionsMenu");
  ctx.actions.forEach((action) => {
    const o = document.createElement("option");
    o.value = action.name;
    o.textContent = action.name;
    menu.appendChild(o);
  });
  menu.addEventListener("change", renderActionDetails);
}
