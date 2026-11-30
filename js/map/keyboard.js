// Public keyboard shortcuts (listed in the 🖲️ Scorciatoie popover).
import { byId, isEditableTarget } from "../core/dom.js";
import { closeFamilyOverlay, isFamilyOverlayOpen } from "./family-overlay.js";
import { hasOverlayFleet, setOverlayFleet } from "./fleet-overlays.js";
import { cancelRuler, isRulerActive, toggleRuler } from "./ruler.js";
import { clearSim, currentSim, isPicking, setPicking } from "./simulator.js";
import { SLIDER_STEP, getTargetTick, setTargetTick } from "./time.js";
import { toggleToolbarPanel } from "./toolbar.js";
import { goBack } from "./views.js";

const PANEL_KEYS = { f: "families", r: "resources", i: "info", t: "timeline" };

// Esc closes one layer per press, topmost first.
function escape() {
  if (isFamilyOverlayOpen()) closeFamilyOverlay();
  else if (isRulerActive()) cancelRuler();
  else if (isPicking()) setPicking(false);
  else if (currentSim()) clearSim();
  else if (hasOverlayFleet()) setOverlayFleet(null);
}

export function initKeyboard() {
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return escape();
    // Typing in a field (search, simulator filter) keeps its normal keys.
    if (isEditableTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "/") {
      e.preventDefault();
      byId("searchInput").focus();
    } else if (PANEL_KEYS[key]) toggleToolbarPanel(PANEL_KEYS[key]);
    else if (key === "m") toggleRuler();
    else if (key === "q") goBack();
    else if (key === "arrowleft" || key === "arrowright") {
      e.preventDefault();
      setTargetTick(getTargetTick() + (key === "arrowleft" ? -SLIDER_STEP : SLIDER_STEP));
    }
  });
}
