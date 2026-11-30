// Single-step back navigation (Q): each "view" (a place, a fleet, a family
// screen) registers how to redraw itself; Q replays the previous one once.
let currentView = null;
let previousView = null;
let restoring = false;

export function enterView(render) {
  if (!restoring && currentView) previousView = currentView;
  currentView = render;
}

function replay(render) {
  restoring = true;
  try {
    render();
  } finally {
    restoring = false;
  }
}

export function goBack() {
  if (!previousView) return;
  const render = previousView;
  previousView = null;
  replay(render);
}

// Redraws whatever is on screen (e.g. after recolouring), history untouched.
export function refreshCurrentView() {
  if (currentView) replay(currentView);
}
