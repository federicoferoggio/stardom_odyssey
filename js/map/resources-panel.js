// 📦 Risorse & Asset. Atlante: each resource, the places that have it and
// their owners. Craftable: each craftable asset, its requirements and the
// families that qualify right now (from public place ownership).
import { byId, escapeHtml } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { qualifiesFor } from "../core/model.js";
import { focusOnBody } from "./camera.js";
import { familyColor } from "./colors.js";
import { showInfo } from "./info-panel.js";
import { allPlaces } from "./places.js";
import { state } from "./state.js";

const usedBy = (rid) => state.model.craftableAssets.filter((a) => a.requirementIds.includes(rid)).map((a) => a.name);

function buildAtlas(filter) {
  const host = byId("atlas-list");
  host.innerHTML = "";
  const q = filter.toLowerCase().trim();
  const resources = Object.values(state.model.resourcesById);
  state.model.resourceCategories.forEach((cat) => {
    const rows = resources
      .filter((r) => r.category === cat.id && (!q || r.name.toLowerCase().includes(q)))
      .map((res) => ({ res, holders: allPlaces().filter((b) => b.resourceIds.includes(res.id)) }))
      .filter(({ holders }) => q || holders.length > 0);
    if (!rows.length) return;
    const card = document.createElement("div");
    card.className = "asset-card";
    card.innerHTML = `<div class="res-header" style="color:${cat.color}">${cat.icon} ${cat.label}</div>`;
    rows.forEach(({ res, holders }) => {
      const block = document.createElement("div");
      block.className = "atlas-resource";
      const ingredientOf = usedBy(res.id);
      block.innerHTML = `<div class="atlas-resource-name" title="${escapeHtml(ingredientOf.length ? `Ingrediente per: ${ingredientOf.join(", ")}` : "")}">${linkify(res.name)}</div>`;
      const holdersEl = document.createElement("div");
      holdersEl.className = "atlas-holders";
      if (!holders.length) holdersEl.innerHTML = '<span class="atlas-none">Nessun pianeta noto</span>';
      holders.forEach((b) => {
        const chip = document.createElement("span");
        chip.className = "atlas-holder-chip";
        chip.innerHTML = `<span class="owner-dot" style="background:${familyColor(b.owner)}"></span>${linkify(b.name)}`;
        chip.title = b.owner || "";
        chip.addEventListener("click", () => {
          focusOnBody(b.id);
          showInfo(b);
        });
        holdersEl.appendChild(chip);
      });
      block.appendChild(holdersEl);
      card.appendChild(block);
    });
    host.appendChild(card);
  });
}

function buildCraft(filter) {
  const list = byId("craft-list");
  const empty = byId("craft-empty");
  list.innerHTML = "";
  const q = filter.toLowerCase().trim();
  const familyResources = Object.fromEntries(state.model.families.map((f) => [f.name, state.model.controlledResourceIds(f.name)]));
  const assets = q
    ? state.model.craftableAssets.filter((a) => (a.name || "").toLowerCase().includes(q) || (a.type || "").toLowerCase().includes(q))
    : state.model.craftableAssets;
  if (!assets.length) {
    empty.style.display = "block";
    empty.textContent = q ? "Nessun risultato." : "Nessun asset disponibile.";
    return;
  }
  empty.style.display = "none";
  assets.forEach((a) => {
    const item = document.createElement("div");
    item.className = "craft-item";
    const reqs = a.requirementIds
      .map((rid) => `<span class="craft-req-pill">${linkify(state.model.resourcesById[rid]?.name || rid)}</span>`)
      .join("");
    const qualifiers = state.model.families.map((f) => f.name).filter((name) => qualifiesFor(a, familyResources[name]));
    const qualifiersHtml = qualifiers.length
      ? qualifiers
          .map((name) => `<span class="craft-qualifier-chip" style="border-color:${familyColor(name)}">${linkify(name)}</span>`)
          .join("")
      : '<span class="craft-none">Nessuna famiglia qualificata al momento</span>';
    item.innerHTML = `
            <div class="craft-item-header">
                <span class="craft-item-name">${linkify(a.name || "—")}</span>
                <span class="craft-item-type">${linkify(a.type || "")}</span>
                <span class="craft-item-chevron">▶</span>
            </div>
            <div class="craft-item-detail">
                <div class="craft-detail-row"><span class="craft-detail-label">⏱ Tempo</span><span class="craft-detail-value">${linkify(a.generationTime || "—")}</span></div>
                <div class="craft-detail-row"><span class="craft-detail-label">🔩 Requisiti</span><div class="craft-req-list">${reqs || '<span class="craft-none">—</span>'}</div></div>
                <div class="craft-detail-desc">${linkify(a.description || "—")}</div>
                <div class="craft-detail-row"><span class="craft-detail-label">✅ Disponibile a</span><div class="craft-req-list">${qualifiersHtml}</div></div>
            </div>`;
    item.querySelector(".craft-item-header").addEventListener("click", () => {
      const wasOpen = item.classList.contains("expanded");
      list.querySelectorAll(".craft-item.expanded").forEach((e) => e.classList.remove("expanded"));
      if (!wasOpen) item.classList.add("expanded");
    });
    list.appendChild(item);
  });
}

// Rebuilds both tabs (search box filter, or a recolour).
export function buildResourcesPanel() {
  const filter = byId("resources-search-input").value;
  buildAtlas(filter);
  buildCraft(filter);
}

export function initResourcesPanel() {
  document.querySelectorAll(".res-subtab-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      document.querySelectorAll(".res-subtab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".res-subtab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      byId(`${btn.dataset.subtab}-panel`).classList.add("active");
    }),
  );
  byId("resources-search-input").addEventListener("input", buildResourcesPanel);
  buildResourcesPanel();
}
