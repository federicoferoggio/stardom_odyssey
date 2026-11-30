// The family screen: stats (gated by what the players know), leaders,
// GM-only active bonuses, resources, fleets, territories, treaties, assets
// and opinions.
import { byId, escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { STAT_KEYS, STAT_LABELS, generateFamilyDescription } from "../core/rules.js";
import { fmtMonth } from "../engine/index.js";
import { centerOn, focusOnBody } from "./camera.js";
import { familyColor, isCorruptedLeader } from "./colors.js";
import { FALLBACK_PORTRAIT } from "./config.js";
import { formatModifierLine, setCrest, treatyDisplayLabel } from "./family-ui.js";
import { fleetStatus, showFleetInfo } from "./fleet-card.js";
import { showInfo } from "./info-panel.js";
import { assetsKnown, knowledgeSummary, leaderTraitKnown, lockedBadge, statKnown } from "./knowledge.js";
import { renderOpinions } from "./opinions.js";
import { placeTypeEmoji, placeTypeLabel } from "./places.js";
import { familyOf, fleetState, state } from "./state.js";
import { enterView } from "./views.js";

let currentFamily = null;
const overlay = () => byId("family-overlay");
const empty = (text, extra = "") => `<div class="opinion-empty${extra}">${text}</div>`;

export function closeFamilyOverlay() {
  overlay().classList.remove("open");
  currentFamily = null;
}
export const isFamilyOverlayOpen = () => overlay().classList.contains("open");
// Redraws the open screen (e.g. the month changed), history untouched.
export function refreshFamilyOverlay() {
  if (currentFamily && isFamilyOverlayOpen()) showFamilyOverlay(currentFamily, true);
}

function renderKnowledgeBar(name) {
  const host = byId("family-infiltration");
  host.innerHTML = "";
  const { known, total, pct } = knowledgeSummary(name);
  const label = document.createElement("div");
  label.className = "infiltration-label";
  label.textContent = `Conoscenza: ${known}/${total} (${pct}%)`;
  host.appendChild(label);
  const bar = document.createElement("div");
  bar.className = "infiltration-bar";
  for (let i = 1; i <= total; i++) {
    const seg = document.createElement("div");
    seg.className = "infiltration-seg" + (i <= known ? " filled" : "");
    bar.appendChild(seg);
  }
  host.appendChild(bar);
  if (total > 0 && known >= total) {
    const badge = document.createElement("div");
    badge.className = "full-knowledge-badge";
    badge.textContent = "🎲 Conoscenza Piena";
    badge.title = "I giocatori conoscono tutto ciò che è tracciato su questa famiglia: i tiri vengono ora dichiarati apertamente.";
    host.appendChild(badge);
  }
}

// Every warning the fleet simulation raised for the family's fleets up to
// the displayed month (rejected routes, interrupted chases...).
function renderFleetWarnings(name) {
  const host = byId("family-fleet-warning");
  const warnings = [];
  state.world.fleets
    .filter((fl) => fl.owner === name)
    .forEach((fl) =>
      (fleetState(fl)?.errors || []).forEach((e) =>
        warnings.push(`⚠ ${fl.name}${Number.isFinite(e.month) ? ` (mese ${fmtMonth(e.month)})` : ""}: ${e.message}`),
      ),
    );
  host.innerHTML = warnings.map((w) => `<div>${linkify(w)}</div>`).join("");
  host.style.display = warnings.length ? "block" : "none";
}

function renderStats(name) {
  const row = byId("family-stats-row");
  const gov = state.model.governmentOf(name);
  const stats = state.model.effectiveStatsAt(name, state.tick);
  STAT_KEYS.forEach((k) => {
    const card = document.createElement("div");
    card.className = "family-stat";
    const label = `<div class="family-stat-label glossary-term" data-glossary-term="${STAT_LABELS[k]}">${STAT_LABELS[k]}</div>`;
    if (!statKnown(name, k)) {
      card.classList.add("locked");
      card.innerHTML = label;
      card.appendChild(lockedBadge("I giocatori non conoscono ancora questo valore"));
    } else {
      const value = stats[k];
      const cap = gov ? gov.statCaps[k] || 7 : 7;
      // A stat can exceed its cap: the number shows it, the bar stops at 100%.
      const pct = Math.max(0, Math.min(100, (value / Math.max(cap, value, 1)) * 100));
      card.innerHTML = `
                ${label}
                <div class="family-stat-value">${value} <span class="family-stat-cap">(${cap})</span></div>
                <div class="family-stat-bar"><div class="family-stat-bar-fill" style="width:${pct}%"></div></div>`;
    }
    row.appendChild(card);
  });
  const desc = byId("family-description");
  if (STAT_KEYS.every((k) => statKnown(name, k))) desc.textContent = generateFamilyDescription(stats);
  else {
    desc.appendChild(lockedBadge());
    desc.appendChild(document.createTextNode(" Serve profilare tutte le statistiche per capire il carattere attuale di questa famiglia."));
  }
}

// The government line, with its effects in a hover tooltip.
function renderGovernment(govEl, name) {
  const gov = state.model.governmentOf(name);
  govEl.textContent = familyOf(name).government || "";
  if (!gov) return;
  govEl.style.position = "relative";
  const tip = document.createElement("div");
  tip.className = "trait-tooltip";
  tip.innerHTML =
    `<div>${escapeHtml(gov.italianName || "")}</div>` +
    gov.effects.map((e) => `<div class="modline"><strong>${escapeHtml(e.name)}</strong> — ${escapeHtml(e.description)}</div>`).join("");
  govEl.appendChild(tip);
}

export function showFamilyOverlay(name, refreshOnly = false) {
  if (!refreshOnly) enterView(() => showFamilyOverlay(name));
  currentFamily = name;
  const family = familyOf(name);
  byId("family-overlay-panel").style.setProperty("--family-accent", familyColor(name));
  byId("family-name").textContent = name;
  const motto = byId("family-motto");
  motto.textContent = family && family.motto ? `"${family.motto}"` : "";
  motto.style.display = family && family.motto ? "block" : "none";
  setCrest(byId("family-crest"), name);
  const history = byId("family-history");
  history.textContent = (family && family.description) || "";
  history.style.display = family && family.description ? "block" : "none";
  byId("family-stats-row").innerHTML = "";
  byId("family-description").innerHTML = "";
  const govEl = byId("family-government");
  const planetEl = byId("family-planet");
  if (!family) {
    byId("family-infiltration").innerHTML = "";
    govEl.textContent = "Entità indipendente";
    planetEl.textContent = "";
    byId("family-fleet-warning").style.display = "none";
  } else {
    renderKnowledgeBar(name);
    const home = state.placeById[family.homeId];
    planetEl.textContent = home ? `Sede: ${home.name}` : "";
    renderGovernment(govEl, name);
    renderFleetWarnings(name);
    renderStats(name);
  }
  renderLeaders(name);
  renderActiveBonuses(name);
  renderResourceSummary(name);
  renderFleetLocations(name);
  renderTerritories(name);
  renderTreaties(name);
  renderAssets(name);
  renderOpinions(name);
  overlay().classList.add("open");
}

function renderTerritories(name) {
  const list = byId("family-territories-list");
  list.innerHTML = "";
  const territories = state.model.territories(name).map((p) => state.placeById[p.id]);
  if (!territories.length) {
    list.innerHTML = empty("Nessun territorio noto.");
    return;
  }
  territories
    .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
    .forEach((b) => {
      const row = document.createElement("div");
      row.className = "territory-row";
      const resCount = (b.resourceIds || []).length;
      row.innerHTML = `
                <span class="territory-icon">${placeTypeEmoji(b.type)}</span>
                <span class="territory-name">${linkify(b.name)}</span>
                <span class="territory-type">${linkify(placeTypeLabel(b))}</span>
                ${resCount ? `<span class="territory-res-count">${resCount} risorse</span>` : ""}`;
      row.addEventListener("click", () => {
        closeFamilyOverlay();
        focusOnBody(b.id);
        showInfo(b);
      });
      list.appendChild(row);
    });
}

// Every resource the family controls, by category, each listing the places
// it comes from in its tooltip.
function renderResourceSummary(name) {
  const host = byId("family-resources-summary");
  const placesByResource = {};
  state.model
    .territories(name)
    .forEach((p) => p.resourceIds.forEach((rid) => (placesByResource[rid] = placesByResource[rid] || new Set()).add(p.name)));
  const byCategory = {};
  Object.entries(placesByResource).forEach(([rid, places]) => {
    const res = state.model.resourcesById[rid];
    if (res) (byCategory[res.category] = byCategory[res.category] || []).push({ res, places: [...places] });
  });
  if (!Object.keys(byCategory).length) {
    host.innerHTML = empty("Nessuna risorsa controllata.");
    return;
  }
  host.innerHTML = state.model.resourceCategories
    .filter((c) => byCategory[c.id])
    .map(
      (c) => `
            <div class="resource-summary-group">
                <div class="resource-summary-label" style="color:${c.color}">${c.icon} ${linkify(c.label)}</div>
                <div class="resource-summary-chips">
                    ${byCategory[c.id]
                      .map(
                        ({ res, places }) => `
                        <div class="trait-chip" style="border-color:${c.color}">
                            ${linkify(res.name)}
                            <div class="trait-tooltip">${escapeHtml(places.join(", "))}</div>
                        </div>`,
                      )
                      .join("")}
                </div>
            </div>`,
    )
    .join("");
}

// One row per fleet with its live status (including fleets being built and
// destroyed ones); a row jumps to the fleet on the map.
function renderFleetLocations(name) {
  const host = byId("family-fleet-locations");
  const fleets = state.world.fleets.filter((fl) => fl.owner === name).map((fleet) => ({ fleet, st: fleetState(fleet) }));
  if (!fleets.length) {
    host.innerHTML = empty("Nessuna flotta rilevata.");
    return;
  }
  host.innerHTML = fleets
    .map(({ fleet, st }, i) => {
      const { icon, text } = fleetStatus(fleet, st, state.tick);
      return `
            <div class="fleet-row" data-named-idx="${i}">
                <span class="fleet-icon">${icon}</span>
                <span class="fleet-location">${linkify(fleet.name)}${st && st.errors && st.errors.length ? " ⚠" : ""}</span>
                <span class="fleet-count">${linkify(text)}</span>
            </div>`;
    })
    .join("");
  host.querySelectorAll(".fleet-row").forEach((row) =>
    row.addEventListener("click", () => {
      const { fleet, st } = fleets[Number(row.dataset.namedIdx)];
      closeFamilyOverlay();
      if (st && st.position) centerOn(st.position);
      showFleetInfo(fleet);
    }),
  );
}

function renderTreaties(name) {
  const host = byId("family-treaties-list");
  const rows = state.model.treatiesOf(name);
  if (!rows.length) {
    host.innerHTML = empty("Nessun trattato in essere.");
    return;
  }
  host.innerHTML = rows
    .map(
      (t, i) => `
            <div class="treaty-row" data-idx="${i}">
                <span class="treaty-type">${linkify(treatyDisplayLabel(t))}</span>
                <span class="treaty-partner">con ${linkify(t.partner)}</span>
                ${t.definition ? `<div class="trait-tooltip">${escapeHtml(t.definition.description)}</div>` : ""}
            </div>`,
    )
    .join("");
  host.querySelectorAll(".treaty-row").forEach((row, i) => row.addEventListener("click", () => showFamilyOverlay(rows[i].partner)));
}

const assetItem = (a, extra = "") => `
            <div class="family-asset-item${extra}">
                <div class="family-asset-header">
                    <span class="family-asset-name">${linkify(a.name || "—")}</span>
                    <span class="family-asset-type">${linkify(a.type || "")}</span>
                </div>`;

// Craftable assets the family qualifies for right now, and its unique ones
// (its own plus those granted by held treaties) once the players know them.
function renderAssets(name) {
  const craftable = state.model.craftableFor(name);
  byId("family-craftable-list").innerHTML = craftable.length
    ? craftable
        .map((a) => {
          const reqs = a.requirementIds
            .map((rid) => `<span class="craft-req-pill">${linkify(state.model.resourcesById[rid]?.name || rid)}</span>`)
            .join("");
          return `${assetItem(a)}
                    <div class="family-asset-desc">${linkify(a.description || "")}</div>
                    <div class="craft-req-list">${reqs}</div>
                </div>`;
        })
        .join("")
    : empty("Nessun asset craftabile con le risorse attuali.");

  const uniqueHost = byId("family-unique-assets-list");
  if (!assetsKnown(name)) {
    uniqueHost.innerHTML = empty("🔒 I giocatori non hanno ancora scoperto gli asset unici di questa famiglia.", " locked");
    return;
  }
  const unique = [...(familyOf(name)?.assets || []), ...state.model.treatyAssets(name)];
  uniqueHost.innerHTML = unique.length
    ? unique
        .map(
          (a) => `${assetItem(a, " unique")}
                ${a.treatyName ? `<div class="family-asset-via">Da ${linkify(a.treatyName)} con ${linkify(a.partner)}</div>` : ""}
                <div class="family-asset-desc">${linkify(a.description || "")}</div>
                ${a.effect ? `<div class="family-asset-effect">✦ ${linkify(a.effect)}</div>` : ""}
            </div>`,
        )
        .join("")
    : empty("Nessun asset unico registrato.");
}

function renderLeaders(name) {
  const row = byId("family-leaders-row");
  row.innerHTML = "";
  const leaders = familyOf(name)?.leaders || [];
  for (let i = 0; i < 3; i++) {
    const leader = leaders[i];
    const card = document.createElement("div");
    if (!leader) {
      card.className = "leader-card empty";
      card.textContent = "Posizione vacante";
      row.appendChild(card);
      continue;
    }
    card.className = "leader-card";
    const img = document.createElement("img");
    img.className = "leader-portrait";
    img.dataset.seethroughTrait = String(isCorruptedLeader(leader));
    img.classList.toggle("seethrough-trait-corrupted", state.corrupted && isCorruptedLeader(leader));
    img.src = leader.portrait;
    img.alt = leader.name;
    img.onerror = () => {
      img.onerror = null;
      img.src = FALLBACK_PORTRAIT;
    };
    card.appendChild(img);
    const nameEl = document.createElement("div");
    nameEl.className = "leader-name";
    nameEl.textContent = leader.name;
    const roleEl = document.createElement("div");
    roleEl.className = "leader-role";
    roleEl.textContent = leader.role || "";
    const traitsEl = document.createElement("div");
    traitsEl.className = "leader-traits";
    leader.traits.forEach((traitId, idx) => {
      const trait = state.model.traitsById[traitId];
      if (!trait) return;
      const chip = document.createElement("div");
      if (!leaderTraitKnown(name, leader, idx)) {
        chip.className = "trait-chip locked";
        chip.textContent = "🔒 ???";
        chip.title = "I giocatori non hanno ancora scoperto questo tratto";
      } else {
        chip.className = "trait-chip";
        chip.textContent = trait.label;
        const tip = document.createElement("div");
        tip.className = "trait-tooltip";
        tip.innerHTML =
          `<div>${escapeHtml(trait.description || "")}</div>` +
          trait.modifiers.map((m) => formatModifierLine(m, { linkify: false })).join("");
        chip.appendChild(tip);
      }
      traitsEl.appendChild(chip);
    });
    card.append(nameEl, roleEl, traitsEl);
    row.appendChild(card);
  }
}

// ── Bonus Attivi (GM only) ──────────────────────────────────────────────────
// Every modifier the family has (leader traits, treaties, assets), grouped by
// the action whose roll it would join, so "what applies if I declare
// Attacco?" is one glance. Shown only in GM mode.

// Action -> stats it rolls; the four "Aumento Stat (X)" share one row.
function actionRolls() {
  const groups = {};
  state.model.actions.forEach((a) => {
    const key = /^Aumento Stat \(/.test(a.name) ? "Aumento Stat" : a.name;
    const bucket = (groups[key] = groups[key] || []);
    a.rolls.forEach((stat) => bucket.includes(stat) || bucket.push(stat));
  });
  return groups;
}

// [{source, modifier} | {source, effect: {name, text}}]: effects of assets
// granted by treaties are prose, never part of a roll.
function familyActiveModifiers(name) {
  const out = [];
  const m = state.model;
  (familyOf(name)?.leaders || []).forEach((leader) =>
    leader.traits.forEach((traitId) => {
      const trait = m.traitsById[traitId];
      (trait?.modifiers || []).forEach((modifier) => out.push({ source: `Leader: ${leader.name} — ${trait.label}`, modifier }));
    }),
  );
  m.treatiesOf(name).forEach((row) => {
    const source = `Trattato: ${treatyDisplayLabel(row)} con ${row.partner}`;
    m.treatyModifiers(row).forEach((modifier) => out.push({ source, modifier }));
    const asset = row.definition && row.definition.grantsAsset;
    if (asset && asset.effect) out.push({ source, effect: { name: asset.name, text: asset.effect } });
  });
  (familyOf(name)?.assets || []).forEach((a) =>
    (a.modifiers || []).forEach((modifier) => out.push({ source: `Asset: ${a.name}`, modifier })),
  );
  m.localizedAssetsOf(name).forEach((a) =>
    (a.modifiers || []).forEach((modifier) => out.push({ source: `Asset: ${a.name} (${a.place.name})`, modifier })),
  );
  m.craftableFor(name).forEach((a) => (a.modifiers || []).forEach((modifier) => out.push({ source: `Asset: ${a.name}`, modifier })));
  return out;
}

// Action-bound modifiers go under their action ("Attacco (Conquista)" under
// Attacco); stat-bound ones under every action rolling that stat.
function groupByAction(entries) {
  const rolls = actionRolls();
  const groups = Object.fromEntries(Object.keys(rolls).map((a) => [a, []]));
  const other = [];
  entries.forEach((entry) => {
    const m = entry.modifier;
    if (entry.effect || m.armies) return other.push(entry);
    if (m.action) {
      const base = m.action.replace(/\s*\(.*\)\s*$/, "");
      const target = groups[m.action] ? m.action : groups[base] ? base : null;
      return target ? groups[target].push(entry) : other.push(entry);
    }
    const stat = (m.stat || "").toLowerCase();
    Object.entries(rolls).forEach(([action, stats]) => {
      if (stat === "all" || stats.includes(stat)) groups[action].push(entry);
    });
  });
  return { groups, other };
}

function renderActiveBonuses(name) {
  byId("family-bonuses-section").style.display = state.revealAll ? "" : "none";
  if (!state.revealAll) return;
  const host = byId("family-active-bonuses");
  const { groups, other } = groupByAction(familyActiveModifiers(name));
  const rows = (list) =>
    list
      .map(
        ({ source, modifier, effect }) => `
        <div class="active-bonus-row${modifier && modifier.armies ? " armies-mod" : ""}">
            <span class="active-bonus-source">${linkify(source)}</span>
            <span class="active-bonus-line">${effect ? `<div class="modline">✦ ${linkify(effect.name)} — ${linkify(effect.text)}</div>` : formatModifierLine(modifier)}</span>
        </div>`,
      )
      .join("");
  const group = (title, list) => `
            <div class="active-bonus-group">
                <h3 class="family-subsection-label">${title}</h3>
                ${rows(list)}
            </div>`;
  const sections = Object.entries(groups)
    .filter(([, list]) => list.length)
    .map(([action, list]) => group(linkify(action), list));
  if (other.length) sections.push(group("Altri bonus (non legati a un tiro)", other));
  host.innerHTML = sections.length ? sections.join("") : empty("Nessun bonus attivo registrato.");
}

export function initFamilyOverlay() {
  byId("family-overlay-close").addEventListener("click", closeFamilyOverlay);
  byId("family-overlay-backdrop").addEventListener("click", closeFamilyOverlay);
}
