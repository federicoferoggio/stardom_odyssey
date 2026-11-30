// Strategic map page (strategic-map.html): the system in orbit, every fleet
// simulated over the timeline, and each family's screen.
import { byId } from "../core/dom.js";
import { loadData } from "../core/data.js";
import { initGlossaryTooltips, loadGlossary } from "../core/glossary.js";
import { createModel } from "../core/model.js";
import { initNav } from "../core/nav.js";
import { TIMELINE_WINDOW_MONTHS, createEngine } from "../engine/index.js";
import { initCamera } from "./camera.js";
import { safeColor, seedOwnerColors } from "./colors.js";
import { SUN_COLOR } from "./config.js";
import { initControls } from "./controls.js";
import { buildFamiliesPanel } from "./families-panel.js";
import { initFamilyOverlay } from "./family-overlay.js";
import { initKeyboard } from "./keyboard.js";
import { initModes } from "./modes.js";
import { initResourcesPanel } from "./resources-panel.js";
import { initRuler } from "./ruler.js";
import { buildScene, updateScene } from "./scene.js";
import { initSearch } from "./search.js";
import { state } from "./state.js";
import { initTime } from "./time.js";
import { buildTimelineEvents, initTimelinePanel, renderTimelinePanel } from "./timeline-panel.js";
import { initToolbar, renderPactsPanel } from "./toolbar.js";
import { initTooltips } from "./tooltips.js";

const FILES = [
  "actions",
  "compatibility",
  "craftableAssets",
  "families",
  "fleetTypes",
  "fleets",
  "governments",
  "log",
  "pactTypes",
  "placeTypes",
  "places",
  "resources",
  "timeline",
  "traits",
  "treaties",
];

// Data files are hand-edited: say on screen when one fails to load.
function showDataError(message) {
  const host = byId("data-error-banner");
  host.innerHTML = "";
  const msg = document.createElement("span");
  msg.textContent = message;
  const dismiss = document.createElement("button");
  dismiss.textContent = "Ignora";
  dismiss.addEventListener("click", () => host.classList.remove("show"));
  host.append(msg, dismiss);
  host.classList.add("show");
}

async function init() {
  const [{ data, failed }] = await Promise.all([loadData(FILES), loadGlossary()]);
  if (failed.length)
    showDataError(
      `⚠ Errore nel caricamento di: ${failed.join(", ")} — quella sezione userà valori vuoti/di default. Controlla la console per i dettagli.`,
    );
  const model = createModel(data);
  state.model = model;
  state.currentMonth = Number(model.timeline.currentMonth) || 0;
  const sun = { id: "sun", name: "Sun", anchor: "", owner: "", color: SUN_COLOR, description: "", resourceIds: [] };
  state.placeById = { sun };
  model.places.forEach((p) => (state.placeById[p.id] = { ...p, anchor: p.orbit.anchor, color: safeColor(p.color) }));
  seedOwnerColors(Object.values(state.placeById));
  Object.assign(state, createEngine(model, state.currentMonth + TIMELINE_WINDOW_MONTHS));
  renderPactsPanel();
  if (!model.places.length) return;

  initTime();
  buildTimelineEvents();
  buildScene();
  state.ready = true;
  updateScene(state.tick);
  renderTimelinePanel(state.tick);
  initResourcesPanel();
  buildFamiliesPanel();
}

initNav();
initToolbar();
initCamera();
initRuler();
initControls();
initTimelinePanel();
initFamilyOverlay();
initSearch();
initTooltips();
initKeyboard();
initModes();
init().catch((error) => {
  console.error("[Mappa Strategica] Errore inizializzazione", error);
  showDataError(`⚠ Errore durante il caricamento della mappa: ${error.message}`);
});
initGlossaryTooltips();
