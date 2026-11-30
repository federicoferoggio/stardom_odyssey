// Army page (scrolls.html): the Hand's warscrolls, army builder, dice
// roller, rules recap and card collection.
import { loadData } from "../core/data.js";
import { initGlossaryTooltips, linkify, loadGlossary } from "../core/glossary.js";
import { initNav } from "../core/nav.js";
import { clearArmy, renderArmy } from "./builder.js";
import { hideCardModal, initCardsDrawer, renderCards } from "./cards.js";
import { initDiceRoller } from "./dice.js";
import { initPhaseBar } from "./phases.js";
import { collapseOpenCard, renderUnits } from "./units.js";

// Side panels (army builder, dice, rules): one open at a time.
const PANELS = { "army-trigger": "army-panel", "dice-trigger": "dice-panel", "rules-trigger": "rules-panel" };

function closePanels() {
  Object.values(PANELS).forEach((id) => document.getElementById(id).classList.remove("open"));
  document.getElementById("panel-overlay").classList.remove("visible");
}

function initPanels() {
  Object.entries(PANELS).forEach(([trigger, panel]) => {
    document.getElementById(trigger).addEventListener("click", () => {
      closePanels();
      document.getElementById(panel).classList.add("open");
      document.getElementById("panel-overlay").classList.add("visible");
    });
    document.getElementById(`close-${panel}`).addEventListener("click", closePanels);
  });
  document.getElementById("panel-overlay").addEventListener("click", closePanels);
  document.getElementById("clear-army-btn").addEventListener("click", clearArmy);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closePanels();
    hideCardModal();
    collapseOpenCard();
  });
}

async function init() {
  initPanels();
  initCardsDrawer();
  initDiceRoller();
  initPhaseBar();
  initGlossaryTooltips();
  const [{ data, failed }] = await Promise.all([loadData(["units", "cards", "abilities"]), loadGlossary()]);
  renderUnits(data.units, data.abilities);
  renderCards(data.cards);
  renderArmy();
  if (failed.length) {
    document
      .getElementById("units-list")
      .insertAdjacentHTML("afterbegin", `<li class="error-block">Impossibile caricare i warscroll.<br>${linkify(failed.join(", "))}</li>`);
  }
}

initNav();
init();
