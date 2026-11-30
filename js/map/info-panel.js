// The ℹ️ Info panel for a place: owner, description, type, parked fleets,
// resources, population, localized assets and a quick look at the owner.
import { byId, escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { STAT_KEYS, STAT_LABELS } from "../core/rules.js";
import { setFollow } from "./camera.js";
import { bodyColor, familyColor } from "./colors.js";
import { showFamilyOverlay } from "./family-overlay.js";
import { setCrest } from "./family-ui.js";
import { closeFleetCard, fleetSupportText, showFleetInfo } from "./fleet-card.js";
import { setOverlayFleet } from "./fleet-overlays.js";
import { statKnown } from "./knowledge.js";
import { topComposition } from "./opinions.js";
import { structureRuleCards, structureType } from "./places.js";
import { clearSim, isPicking, pickSimTarget } from "./simulator.js";
import { familyOf, fleetState, state } from "./state.js";
import { openToolbarPanel } from "./toolbar.js";
import { enterView } from "./views.js";

const POINT_LABEL = () => state.model.placeTypesById.point?.label || "Punto d'interesse";

// #info-meta lines: a plain string (glossary terms linked), or
// {prefix, parts: [{text, onClick?, color?}]} mixing text and links.
function setInfoMeta(lines) {
  const host = byId("info-meta");
  host.innerHTML = "";
  lines.forEach((line) => {
    const row = document.createElement("div");
    if (typeof line === "string") row.innerHTML = linkify(line);
    else {
      row.appendChild(document.createTextNode(line.prefix));
      line.parts.forEach((part, i) => {
        if (i > 0) row.appendChild(document.createTextNode(", "));
        const span = document.createElement("span");
        span.textContent = part.text;
        span.className = "owner-link";
        span.style.color = part.color;
        span.addEventListener("click", (e) => {
          e.stopPropagation();
          part.onClick();
        });
        row.appendChild(span);
      });
    }
    host.appendChild(row);
  });
}

// "⚑ Owner" link opening the owner's family screen.
export function setInfoOwner(name, color, title) {
  const host = byId("info-owner");
  host.innerHTML = "";
  host.style.color = color;
  if (!name) return;
  const link = document.createElement("span");
  link.textContent = `⚑ ${name}`;
  link.className = "owner-link";
  if (title) link.title = title;
  link.addEventListener("click", (e) => {
    e.stopPropagation();
    showFamilyOverlay(name);
  });
  host.appendChild(link);
}

const fleetsParkedAt = (bodyId) =>
  state.world.fleets.filter((fl) => {
    const st = fleetState(fl);
    return st && st.mode === "body" && st.bodyId === bodyId;
  });

function chip(text, borderColor, active = true) {
  const c = document.createElement("div");
  c.className = "trait-chip" + (active ? "" : " locked");
  if (borderColor) c.style.borderColor = borderColor;
  c.textContent = text;
  const tip = document.createElement("div");
  tip.className = "trait-tooltip";
  c.appendChild(tip);
  return { chip: c, tip };
}

// Resources are inert by themselves; the tooltip lists the craftable assets
// each one is an ingredient for.
export function renderResourceChips(resourceIds) {
  const host = byId("info-bonuses");
  host.innerHTML = "";
  if (!resourceIds || !resourceIds.length) {
    host.style.display = "none";
    return;
  }
  host.style.display = "flex";
  resourceIds.forEach((rid) => {
    const res = state.model.resourcesById[rid];
    if (!res) return;
    const cat = state.model.resourceCategories.find((c) => c.id === res.category);
    const { chip: c, tip } = chip(`${(cat && cat.icon) || ""} ${res.name}`, cat && cat.color);
    const usedBy = state.model.craftableAssets.filter((a) => a.requirementIds.includes(rid)).map((a) => a.name);
    tip.textContent = usedBy.length ? `Ingrediente per: ${usedBy.join(", ")}` : "Nessun asset craftabile registrato per questa risorsa.";
    host.appendChild(c);
  });
}

// Fleets parked here: chips with their bonus and live support status.
function renderFleetChips(fleets) {
  if (!fleets.length) return;
  const host = byId("info-bonuses");
  host.style.display = "flex";
  fleets.forEach((fleet) => {
    const sup = fleetSupportText(fleet);
    const { chip: c, tip } = chip(`⚔ ${fleet.name}`, familyColor(fleet.owner), sup && sup.active);
    const bonusText = fleet.bonus ? `${fleet.owner}: ${fleet.bonus}` : `Flotta di ${fleet.owner}, nessun bonus dichiarato.`;
    tip.innerHTML = `<div>${escapeHtml(bonusText)}</div>${sup ? `<div class="modline">${escapeHtml(sup.text)}</div>` : ""}`;
    c.addEventListener("click", (e) => {
      e.stopPropagation();
      showFleetInfo(fleet);
    });
    host.appendChild(c);
  });
}

// Top 3 races and religions of the place's population, when known.
export function renderComposition(place) {
  const host = byId("info-composition");
  const pop = place && place.population;
  if (!pop) {
    host.innerHTML = "";
    host.style.display = "none";
    return;
  }
  host.style.display = "block";
  const pills = (comp) =>
    topComposition(comp)
      .map(([n, p]) => `<span class="composition-pill">${p}% ${linkify(n)}</span>`)
      .join("");
  const races = pills(pop.races);
  const religions = pills(pop.religions);
  host.innerHTML = `
        ${races ? `<div class="composition-row"><span class="composition-label">Popolazione</span>${races}</div>` : ""}
        ${religions ? `<div class="composition-row"><span class="composition-label">Religione</span>${religions}</div>` : ""}`;
}

// Assets tied to the place (they follow it if it's conquered), after the
// rule cards of its structure type.
export function renderLocalizedAssets(place) {
  const host = byId("info-localized-assets");
  const list = place ? [...structureRuleCards(place), ...(place.assets || [])] : [];
  if (!list.length) {
    host.innerHTML = "";
    host.style.display = "none";
    return;
  }
  host.style.display = "block";
  host.innerHTML = list
    .map(
      (a) => `
        <div class="family-asset-item">
            <div class="family-asset-header">
                <span class="family-asset-name">${linkify(a.name || "—")}</span>
                <span class="family-asset-type">${linkify(a.type || "")}</span>
            </div>
            <div class="family-asset-desc">${linkify(a.description || "")}</div>
            ${a.effect ? `<div class="family-asset-effect">✦ ${linkify(a.effect)}</div>` : ""}
        </div>`,
    )
    .join("");
}

// Compact preview of the owner under the place/fleet info, with "Espandi"
// opening the full family screen.
let quickViewFamily = null;
export function renderFamilyQuickView(ownerName) {
  quickViewFamily = ownerName || null;
  const host = byId("info-family-quickview");
  host.innerHTML = "";
  if (!ownerName) {
    host.style.display = "none";
    return;
  }
  host.style.display = "block";
  const family = familyOf(ownerName);
  const header = document.createElement("div");
  header.className = "quickview-header";
  const crest = document.createElement("img");
  crest.className = "quickview-crest";
  crest.style.borderColor = familyColor(ownerName);
  setCrest(crest, ownerName);
  header.appendChild(crest);
  const textCol = document.createElement("div");
  const nameEl = document.createElement("div");
  nameEl.className = "quickview-name";
  nameEl.textContent = ownerName;
  const govEl = document.createElement("div");
  govEl.className = "quickview-gov";
  govEl.textContent = family ? family.government || "" : "Entità indipendente";
  textCol.append(nameEl, govEl);
  header.appendChild(textCol);
  host.appendChild(header);

  if (family) {
    const stats = state.model.effectiveStatsAt(ownerName, state.tick);
    const row = document.createElement("div");
    row.className = "quickview-stats";
    STAT_KEYS.forEach((k) => {
      const pill = document.createElement("span");
      pill.className = "quickview-stat-pill";
      if (statKnown(ownerName, k)) {
        pill.classList.add("glossary-term");
        pill.dataset.glossaryTerm = STAT_LABELS[k];
        pill.textContent = `${STAT_LABELS[k].slice(0, 3)} ${stats[k]}`;
      } else {
        pill.classList.add("locked");
        pill.textContent = `${STAT_LABELS[k].slice(0, 3)} 🔒`;
      }
      row.appendChild(pill);
    });
    host.appendChild(row);
  }

  const expand = document.createElement("button");
  expand.className = "quickview-expand";
  expand.textContent = "Espandi ▸";
  expand.addEventListener("click", (e) => {
    e.stopPropagation();
    showFamilyOverlay(ownerName);
  });
  host.appendChild(expand);
}
export const refreshQuickView = () => quickViewFamily && renderFamilyQuickView(quickViewFamily);

export function showInfo(b) {
  // While the simulator waits for a target, a click picks it instead.
  if (isPicking()) {
    if (b.id !== "sun") pickSimTarget({ bodyId: b.id });
    return;
  }
  enterView(() => showInfo(b));
  byId("info-name").textContent = b.name || b.id;
  setInfoOwner(b.owner, bodyColor(b) || "#aaa", "Vedi la famiglia");
  byId("info-desc").textContent = b.description || "—";
  closeFleetCard();
  clearSim();
  setOverlayFleet(null);

  const meta = [];
  const type = structureType(b);
  if (type) meta.push(`⬡ Struttura: ${type.label}`);
  else if (b.type === "point") meta.push(`⬡ ${POINT_LABEL()}${b.area ? ` (area: ${b.area} UA di raggio)` : ""}`);
  else if (b.type) meta.push(`⬡ Type: ${b.type}`);
  const parked = fleetsParkedAt(b.id);
  if (parked.length)
    meta.push({
      prefix: "⚔ Fleets: ",
      parts: parked.map((fl) => ({ text: fl.name, color: familyColor(fl.owner), onClick: () => showFleetInfo(fl) })),
    });
  if (b.anchor) meta.push(`↩ Orbits: ${state.placeById[b.anchor] ? state.placeById[b.anchor].name : b.anchor}`);
  setInfoMeta(meta);

  renderResourceChips(b.resourceIds);
  renderFleetChips(parked);
  renderComposition(b);
  renderLocalizedAssets(b);
  renderFamilyQuickView(b.owner);
  setFollow(b.id === "sun" ? null : { type: "body", id: b.id });
  openToolbarPanel("info");
}
