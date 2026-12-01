// The map viewport: pan, zoom, pinch, camera follow and focusing.
import { byId } from "../core/dom.js";
import { GEOMETRY, ZOOM_MAX, ZOOM_MIN } from "./config.js";
import { haloFlash, refreshIconScale } from "./scene.js";
import { fleetState, state } from "./state.js";

export const vb = { x: 0, y: 0, w: 0, h: 0 };
const svg = () => byId("solar-svg");

function applyVB() {
  svg().setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  refreshIconScale();
}

// Zoom both axes by the same factor so the aspect ratio never drifts from
// the element's (which would stretch content and skew click maths).
function clampVB() {
  const factorFor = (v) => (v > ZOOM_MAX ? ZOOM_MAX / v : v < ZOOM_MIN ? ZOOM_MIN / v : 1);
  const fw = factorFor(vb.w),
    fh = factorFor(vb.h);
  const factor = Math.abs(fw - 1) > Math.abs(fh - 1) ? fw : fh;
  if (factor !== 1) {
    vb.w *= factor;
    vb.h *= factor;
  }
}

export function centerOn(p) {
  if (!p) return;
  vb.x = p.x - vb.w / 2;
  vb.y = p.y - vb.h / 2;
  applyVB();
}

// Selecting a place or fleet keeps it centred as time moves. Panning stops
// following; zooming doesn't (it zooms on the centre instead of the cursor).
let follow = null; // {type:'body', id} | {type:'fleet', fleet} | null
export const setFollow = (entity) => (follow = entity);

export function applyCameraFollow() {
  if (!follow) return;
  const p = follow.type === "body" ? state.orbit.positionsAt(state.tick)[follow.id] : fleetState(follow.fleet)?.position;
  if (p) centerOn(p);
}

export function focusOnBody(id) {
  const p = state.orbit.positionsAt(state.tick)[id];
  if (!p) return;
  centerOn(p);
  haloFlash(id);
}

// Client coordinates -> world coordinates.
export function svgPoint(e) {
  const rect = svg().getBoundingClientRect();
  return { x: vb.x + ((e.clientX - rect.left) / rect.width) * vb.w, y: vb.y + ((e.clientY - rect.top) / rect.height) * vb.h };
}

export function initCamera() {
  const el = svg();
  vb.w = window.innerWidth;
  vb.h = window.innerHeight;
  vb.x = GEOMETRY.CENTER - vb.w / 2;
  vb.y = GEOMETRY.CENTER - vb.h / 2;
  applyVB();

  let panning = false,
    px = 0,
    py = 0,
    lastTouchDist = null;
  const panTo = (x, y) => {
    follow = null;
    vb.x -= (x - px) * (vb.w / el.clientWidth);
    vb.y -= (y - py) * (vb.h / el.clientHeight);
    px = x;
    py = y;
    applyVB();
  };
  el.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    panning = true;
    px = e.clientX;
    py = e.clientY;
  });
  el.addEventListener("mousemove", (e) => {
    if (panning) panTo(e.clientX, e.clientY);
  });
  el.addEventListener("mouseup", () => (panning = false));
  el.addEventListener("mouseleave", () => (panning = false));
  el.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const f = e.deltaY > 0 ? 1.04 : 0.96;
      const mx = follow ? 0.5 : e.offsetX / el.clientWidth;
      const my = follow ? 0.5 : e.offsetY / el.clientHeight;
      const prevW = vb.w,
        prevH = vb.h;
      vb.w *= f;
      vb.h *= f;
      clampVB();
      vb.x += (prevW - vb.w) * mx;
      vb.y += (prevH - vb.h) * my;
      applyVB();
    },
    { passive: false },
  );
  const touchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  // No preventDefault on touchstart: it would suppress the click a tap
  // generates, so places and fleets couldn't be selected on touch screens.
  // Native scrolling/zooming is disabled with `touch-action: none` in map.css.
  el.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 1) {
        panning = true;
        px = e.touches[0].clientX;
        py = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        panning = false;
        lastTouchDist = touchDist(e.touches);
      }
    },
    { passive: false },
  );
  el.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
      if (e.touches.length === 1 && panning) panTo(e.touches[0].clientX, e.touches[0].clientY);
      else if (e.touches.length === 2 && lastTouchDist) {
        const d = touchDist(e.touches);
        // Zoom around the midpoint of the two fingers (the centre when following).
        const rect = el.getBoundingClientRect();
        const mx = follow ? 0.5 : ((e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left) / rect.width;
        const my = follow ? 0.5 : ((e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top) / rect.height;
        const prevW = vb.w,
          prevH = vb.h;
        vb.w *= lastTouchDist / d;
        vb.h *= lastTouchDist / d;
        lastTouchDist = d;
        clampVB();
        vb.x += (prevW - vb.w) * mx;
        vb.y += (prevH - vb.h) * my;
        applyVB();
      }
    },
    { passive: false },
  );
  el.addEventListener("touchend", (e) => {
    lastTouchDist = null;
    // Lifting one finger of a pinch continues as a pan from where it is.
    if (e.touches.length === 1) {
      panning = true;
      px = e.touches[0].clientX;
      py = e.touches[0].clientY;
    } else panning = false;
  });
  window.addEventListener("resize", () => {
    vb.w = window.innerWidth;
    vb.h = window.innerHeight;
    applyVB();
  });
}
