// The time slider. `state.tick` is the month on screen; every control sets
// a target and the displayed month glides there (~1-2 s), so scrubbing,
// stepping and "Corrente" all read as one continuous motion.
import { byId } from "../core/dom.js";
import { TIMELINE_WINDOW_MONTHS } from "../engine/index.js";
import { applyCameraFollow } from "./camera.js";
import { refreshFamiliesPanel } from "./families-panel.js";
import { refreshFamilyOverlay } from "./family-overlay.js";
import { renderFleetInfo } from "./fleet-card.js";
import { refreshQuickView } from "./info-panel.js";
import { updateScene } from "./scene.js";
import { state } from "./state.js";
import { renderTimelinePanel } from "./timeline-panel.js";

export const SLIDER_STEP = 1 / 32; // months
const EASE_TAU = 0.35; // seconds: ~4-5 tau to settle
// Below this gap (about half a day) snap, instead of re-rendering for
// seconds to close a difference nobody can see.
const SNAP_EPS = 0.02;

let targetTick = 0;
let animHandle = null;
let animLastTs = null;
let draggingSlider = false;
let holdInterval = null;
let lastStatMonth = null;

const slider = () => byId("tickSlider");
export const getTargetTick = () => targetTick;

function clampTick(v) {
  v = Math.round((parseFloat(v) || 0) * 100) / 100;
  const min = parseFloat(slider().min),
    max = parseFloat(slider().max);
  return Math.min(max, Math.max(min, v));
}

export function setTargetTick(v) {
  targetTick = clampTick(v);
  if (animHandle == null) animHandle = requestAnimationFrame(animStep);
}

function animStep(ts) {
  if (animLastTs == null) animLastTs = ts;
  const dt = Math.min(0.1, Math.max(0, (ts - animLastTs) / 1000)); // a backgrounded tab doesn't leap
  animLastTs = ts;
  const diff = targetTick - state.tick;
  if (Math.abs(diff) <= SNAP_EPS) {
    state.tick = targetTick;
    applyTick();
    animHandle = null;
    animLastTs = null;
    return;
  }
  state.tick += diff * (1 - Math.exp(-dt / EASE_TAU));
  applyTick();
  animHandle = requestAnimationFrame(animStep);
}

function applyTick() {
  const t = state.tick;
  if (!draggingSlider) slider().value = String(t);
  byId("tick-display").textContent = String(Math.round(t * 100) / 100);
  updateScene(t);
  renderTimelinePanel(t);
  renderFleetInfo(t);
  // Stats only change month by month.
  const month = Math.round(t);
  if (month !== lastStatMonth) {
    lastStatMonth = month;
    refreshFamiliesPanel();
    refreshQuickView();
    refreshFamilyOverlay();
  }
  applyCameraFollow();
}

// Holding a button keeps stepping the target, so the glide keeps chasing it.
function hold(button, step) {
  const start = () => {
    step();
    holdInterval = setInterval(step, 150);
  };
  const stop = () => {
    clearInterval(holdInterval);
    holdInterval = null;
  };
  button.addEventListener("mousedown", start);
  button.addEventListener("mouseleave", stop);
  button.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      start();
    },
    { passive: false },
  );
  button.addEventListener("touchend", stop);
  window.addEventListener("mouseup", stop);
}

export function initTime() {
  const s = slider();
  const base = state.currentMonth;
  state.tick = base;
  targetTick = base;
  s.min = String(base - TIMELINE_WINDOW_MONTHS);
  s.max = String(base + TIMELINE_WINDOW_MONTHS);
  s.step = String(SLIDER_STEP);
  s.value = String(base);
  byId("tick-display").textContent = String(base);
  hold(byId("mthPrevBtn"), () => setTargetTick(targetTick - 1));
  hold(byId("mthNextBtn"), () => setTargetTick(targetTick + 1));
  hold(byId("tickPrevBtn"), () => setTargetTick(targetTick - 0.03));
  hold(byId("tickNextBtn"), () => setTargetTick(targetTick + 0.03));
  s.addEventListener("input", (e) => setTargetTick(e.target.value));
  s.addEventListener("mousedown", () => (draggingSlider = true));
  s.addEventListener("touchstart", () => (draggingSlider = true), { passive: true });
  s.addEventListener("touchend", () => (draggingSlider = false));
  window.addEventListener("mouseup", () => (draggingSlider = false));
  byId("resetBtn").addEventListener("click", () => setTargetTick(base));
}
