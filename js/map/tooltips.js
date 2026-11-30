// .trait-tooltip children (resource/trait chips, the government line,
// opinion pills, treaty rows) show on hover. CSS :hover alone gets clipped
// inside scrolling panels, so the tooltip is switched to position:fixed and
// placed with viewport-clamped coordinates instead.
const HOST_SELECTOR = ".trait-chip, #family-government, .opinion-mod, .treaty-row";

// Keeps a fixed-position popup fully on screen.
export function clampToViewport(left, top, w, h, pad = 8) {
  return {
    left: Math.max(pad, Math.min(left, window.innerWidth - w - pad)),
    top: Math.max(pad, Math.min(top, window.innerHeight - h - pad)),
  };
}

export function initTooltips() {
  document.addEventListener("mouseover", (e) => {
    const host = e.target.closest(HOST_SELECTOR);
    const tip = host && host.querySelector(".trait-tooltip");
    if (!tip || tip.style.display === "block") return;
    tip.style.display = "block";
    tip.style.position = "fixed";
    const hostRect = host.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let top = hostRect.top - tipRect.height - 8;
    if (top < 8) top = hostRect.bottom + 8;
    const pos = clampToViewport(hostRect.left + hostRect.width / 2 - tipRect.width / 2, top, tipRect.width, tipRect.height);
    tip.style.left = pos.left + "px";
    tip.style.top = pos.top + "px";
  });
  document.addEventListener("mouseout", (e) => {
    const host = e.target.closest(HOST_SELECTOR);
    if (!host || (e.relatedTarget && host.contains(e.relatedTarget))) return;
    const tip = host.querySelector(".trait-tooltip");
    if (tip) tip.style.display = "none";
  });
}
