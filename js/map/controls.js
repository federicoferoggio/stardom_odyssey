// Popovers of the bottom control bar: 🖲️ Scorciatoie (shortcut legend) and
// 📍 Luoghi (place types, each row shows/hides that type on the map).
import { byId } from "../core/dom.js";
import { hiddenPlaceTypes, markScaleDirty, refreshIconScale } from "./scene.js";
import { allPlaces, isStructure } from "./places.js";
import { state } from "./state.js";

function buildPlacesLegend() {
  const panel = byId("poi-panel");
  panel.innerHTML = "";
  const counts = {};
  allPlaces().forEach((b) => {
    if (isStructure(b) || b.type === "point") counts[b.type] = (counts[b.type] || 0) + 1;
  });
  Object.values(state.model.placeTypesById)
    .filter((t) => t.structure || t.id === "point")
    .forEach((t) => {
      const hidden = hiddenPlaceTypes.has(t.id);
      const row = document.createElement("div");
      row.className = "poi-legend-row" + (hidden ? " off" : "");
      row.title = "Mostra/nascondi sulla mappa";
      const icon = document.createElement("span");
      icon.className = "poi-legend-icon";
      icon.style.backgroundImage = `url(${t.icon})`;
      const label = document.createElement("span");
      label.textContent = t.label;
      const count = document.createElement("span");
      count.className = "poi-legend-count";
      count.textContent = hidden ? "nascosti" : String(counts[t.id] || 0);
      row.append(icon, label, count);
      row.addEventListener("click", () => {
        if (hidden) hiddenPlaceTypes.delete(t.id);
        else hiddenPlaceTypes.add(t.id);
        buildPlacesLegend();
        markScaleDirty();
        refreshIconScale();
      });
      panel.appendChild(row);
    });
}

const popover = (buttonId, panelId, onOpen) =>
  byId(buttonId).addEventListener("click", () => {
    const open = byId(panelId).classList.toggle("open");
    byId(buttonId).classList.toggle("active", open);
    if (open && onOpen) onOpen();
  });

export function initControls() {
  popover("shortcutsBtn", "shortcuts-panel");
  popover("poiBtn", "poi-panel", buildPlacesLegend);
}
