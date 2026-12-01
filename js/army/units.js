// Warscroll cards: stats on top, weapons and abilities when expanded.
import { escapeHtml } from "../core/dom.js";
import { hasGlossaryTerm, linkify } from "../core/glossary.js";
import { addUnitToArmy } from "./builder.js";
import { applyPhaseFilter, phaseOf, phaseTag } from "./phases.js";

const SHARE_ICON = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
        </svg>`;

let openCard = null;

const statBlock = (value, label, term = label) => `<div class="stat-block">
    <span class="stat-value">${linkify(String(value))}</span>
    <span class="stat-label glossary-term" data-glossary-term="${escapeHtml(term)}">${escapeHtml(label)}</span>
  </div>`;

// One table for melee and ranged weapons; the Range column only appears
// when the unit has ranged weapons.
function weaponTable(melee = [], ranged = []) {
  if (!melee.length && !ranged.length) return "";
  const hasRanged = ranged.length > 0;
  const row = (w, type) => {
    const props = (w.properties || [])
      .map((p) => {
        const key = p.trim();
        return hasGlossaryTerm(key)
          ? `<span class="weapon-prop weapon-prop--keyword glossary-term" data-glossary-term="${escapeHtml(key)}">${escapeHtml(key)}</span>`
          : `<span class="weapon-prop">${escapeHtml(key)}</span>`;
      })
      .join("");
    const rangeCell = hasRanged ? `<td>${type === "ranged" ? linkify(String(w.range ?? "–")) + '"' : "–"}</td>` : "";
    return `<tr>
      <td class="weapon-type-cell weapon-type--${type}">${type === "melee" ? "Mischia" : "Distanza"}</td>
      <td class="weapon-name-cell">${linkify(w.name)}</td>
      ${rangeCell}
      <td>${linkify(String(w.attack ?? "–"))}</td>
      <td>${linkify(String(w.hit ?? "–"))}+</td>
      <td>${linkify(String(w.wound ?? "–"))}+</td>
      <td>${linkify(String(w.rend ?? "–"))}</td>
      <td>${linkify(String(w.damage ?? "–"))}</td>
      <td><div class="weapon-properties">${props}</div></td>
    </tr>`;
  };
  return `<p class="detail-section-title">Armi</p>
    <div class="weapon-table-scroll"><table class="weapon-table">
      <thead>
        <tr>
          <th>Tipo</th>
          <th class="weapon-name-header">Arma</th>
          ${hasRanged ? '<th class="glossary-term" data-glossary-term="Range">Rng</th>' : ""}
          <th class="glossary-term" data-glossary-term="Attack">Atk</th><th class="glossary-term" data-glossary-term="Hit">Hit</th><th class="glossary-term" data-glossary-term="Wound">Wnd</th><th class="glossary-term" data-glossary-term="Rend">Rnd</th><th class="glossary-term" data-glossary-term="Damage">Dmg</th><th>Propr.</th>
        </tr>
      </thead>
      <tbody>${melee.map((w) => row(w, "melee")).join("")}${ranged.map((w) => row(w, "ranged")).join("")}</tbody>
    </table></div>`;
}

function abilityBlock(a, isShared) {
  const phase = phaseOf(a.phase);
  const uses = !a.uses_per_round || a.uses_per_round >= 999 ? "∞" : `${a.uses_per_round}×`;
  return `<div class="ability-block${isShared ? " shared-ability" : ""}" data-phase="${escapeHtml(phase ? phase.label : "")}">
    ${isShared ? `<div class="shared-badge">\n        ${SHARE_ICON}Abilità condivisa</div>` : ""}
    <div class="ability-header">
      <span class="ability-name">${linkify(a.name)}</span>
      <div class="ability-meta">
        ${phase ? phaseTag(phase) : ""}
        <span class="ability-uses">${uses}</span>
      </div>
    </div>
    <p class="ability-desc">${linkify(a.description)}</p>
  </div>`;
}

function expand(li, detailHtml) {
  li.classList.add("expanded");
  const wrap = document.createElement("div");
  wrap.className = "card-detail-wrap";
  const detail = document.createElement("div");
  detail.className = "card-detail";
  detail.innerHTML = detailHtml;
  wrap.appendChild(detail);
  li.appendChild(wrap);
  li.querySelector(".unit-card-top").setAttribute("aria-expanded", "true");
  openCard = li;
  applyPhaseFilter();
}

export function collapseOpenCard() {
  if (!openCard) return;
  openCard.classList.remove("expanded");
  openCard.querySelector(".card-detail-wrap")?.remove();
  openCard.querySelector(".unit-card-top").setAttribute("aria-expanded", "false");
  openCard = null;
}

function unitCard(unit, sharedAbilities) {
  const li = document.createElement("li");
  li.className = "unit-card";
  li.dataset.unitId = unit.id;
  const top = document.createElement("div");
  top.className = "unit-card-top";
  top.setAttribute("role", "button");
  top.setAttribute("aria-expanded", "false");
  top.setAttribute("tabindex", "0");
  top.innerHTML = `
    <div class="unit-card-info">
      <h3 class="unit-card-name">${linkify(unit.name)}</h3>
      <div class="unit-tags">${(unit.tags || []).map((t) => `<span class="unit-tag">${linkify(t)}</span>`).join("")}</div>
      <div class="unit-stats">${[
        statBlock(unit.move ?? "–", "Move"),
        statBlock(unit.health ?? "–", "HP", "Health"),
        statBlock(unit.save ?? "–", "Save"),
        statBlock(unit.control ?? "–", "Ctrl", "Control"),
        statBlock(unit.morale ?? "–", "Morale"),
      ].join("")}</div>
    </div>
    <div class="unit-card-actions">
      <span class="unit-pts">${linkify(String(unit.points ?? 0))} pts</span>
      <button class="add-unit-btn" aria-label="Aggiungi ${escapeHtml(unit.name)} all'esercito">+</button>
      <svg class="expand-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="6 9 12 15 18 9"/>
      </svg>
    </div>`;
  li.appendChild(top);

  const abilities = [
    ...(unit.abilities || []).map((a) => abilityBlock(a, false)),
    ...sharedAbilities.map((a) => abilityBlock(a, true)),
  ].join("");
  const detailHtml = `
    ${weaponTable(unit.melee_weapons, unit.ranged_weapons)}${abilities ? `<p class="detail-section-title">Abilità</p>${abilities}` : ""}`;
  // One card open at a time; clicking an open card closes it.
  const toggle = () => {
    const wasOpen = openCard === li;
    collapseOpenCard();
    if (!wasOpen) expand(li, detailHtml);
  };
  top.addEventListener("click", (e) => {
    if (!e.target.closest(".add-unit-btn")) toggle();
  });
  top.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  });
  top.querySelector(".add-unit-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    addUnitToArmy(unit);
  });
  return li;
}

export function renderUnits(units, sharedAbilities) {
  const list = document.getElementById("units-list");
  list.innerHTML = "";
  if (!units.length) {
    list.innerHTML = '<li class="empty-list">Nessuna unità trovata.</li>';
    return;
  }
  units.forEach((u) => list.appendChild(unitCard(u, sharedAbilities)));
}
