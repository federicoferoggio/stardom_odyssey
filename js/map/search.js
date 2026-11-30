// 🔍 Search: places, families, leaders and fleets.
import { byId } from "../core/dom.js";
import { linkify } from "../core/glossary.js";
import { centerOn, focusOnBody } from "./camera.js";
import { bodyColor, familyColor, safeColor } from "./colors.js";
import { showFamilyOverlay } from "./family-overlay.js";
import { showFleetInfo } from "./fleet-card.js";
import { showInfo } from "./info-panel.js";
import { placeTypeLabel } from "./places.js";
import { fleetState, state } from "./state.js";

const MAX_RESULTS = 12;
let matches = [];
let activeIdx = -1;

// Built per query: colours change with the corrupted view.
function searchIndex() {
  const index = Object.values(state.placeById).map((b) => ({
    type: "body",
    id: b.id,
    name: b.name || b.id,
    color: bodyColor(b),
    sub: placeTypeLabel(b),
  }));
  state.model.families.forEach((f) =>
    index.push({ type: "family", id: f.name, name: f.name, color: familyColor(f.name), sub: "famiglia" }),
  );
  state.model.families.forEach((f) =>
    f.leaders.forEach((leader) =>
      index.push({
        type: "leader",
        id: f.name,
        name: leader.name,
        color: familyColor(f.name),
        sub: `${leader.role || "Leader"} — ${f.name}`,
      }),
    ),
  );
  state.world.fleets.forEach((fl) =>
    index.push({ type: "fleet", id: fl.id, name: fl.name, color: familyColor(fl.owner), sub: `Flotta — ${fl.owner}`, fleet: fl }),
  );
  return index;
}

export function renderSearchResults(query) {
  const results = byId("searchResults");
  results.innerHTML = "";
  activeIdx = -1;
  const q = query.trim().toLowerCase();
  matches =
    q && state.ready
      ? searchIndex()
          .filter((it) => it.id.toLowerCase().includes(q) || it.name.toLowerCase().includes(q))
          .slice(0, MAX_RESULTS)
      : [];
  results.style.display = matches.length ? "block" : "none";
  matches.forEach((item, i) => {
    const div = document.createElement("div");
    div.className = "search-item";
    div.dataset.idx = String(i);
    div.innerHTML = `<span class="search-dot" style="background:${safeColor(item.color)}"></span><span class="search-name">${linkify(item.name)}</span><span class="search-sub">${linkify(item.sub)}</span>`;
    div.addEventListener("mousedown", (e) => {
      e.preventDefault();
      select(item);
    });
    results.appendChild(div);
  });
}

function select(item) {
  byId("searchInput").value = item.name;
  byId("searchResults").style.display = "none";
  if (item.type === "body") {
    focusOnBody(item.id);
    showInfo(state.placeById[item.id]);
  } else if (item.type === "fleet") {
    const st = fleetState(item.fleet);
    if (st && st.position) centerOn(st.position);
    showFleetInfo(item.fleet);
  } else showFamilyOverlay(item.id);
}

export function initSearch() {
  const input = byId("searchInput");
  const results = byId("searchResults");
  input.addEventListener("input", () => renderSearchResults(input.value));
  input.addEventListener("focus", () => renderSearchResults(input.value));
  input.addEventListener("blur", () => setTimeout(() => (results.style.display = "none"), 150));
  input.addEventListener("keydown", (e) => {
    const items = results.querySelectorAll(".search-item");
    if (!items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = Math.min(activeIdx + 1, items.length - 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = Math.max(activeIdx - 1, 0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (matches[Math.max(activeIdx, 0)]) select(matches[Math.max(activeIdx, 0)]);
      return;
    } else if (e.key === "Escape") {
      results.style.display = "none";
      return;
    }
    items.forEach((el, i) => el.classList.toggle("active", i === activeIdx));
  });
}
