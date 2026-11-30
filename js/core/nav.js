// The navigation menu (every page has an empty <nav class="navigation-menu">)
// and a fade-out between pages for browsers without cross-document view
// transitions (those get the native @view-transition from base.css).
const LINKS = [
  { href: "index.html", text: "Corte" },
  { href: "scrolls.html", text: "Esercito" },
  { href: "strategic-map.html", text: "Mappa Strategica" },
];

export function initNav() {
  const container = document.querySelector(".navigation-menu");
  const button = document.createElement("button");
  button.className = "navigation-menu-button";
  button.textContent = "Menu";
  const links = document.createElement("div");
  links.className = "navigation-menu-links";
  LINKS.forEach(({ href, text }) => {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = text;
    links.appendChild(link);
  });
  const setOpen = (open) => {
    links.style.display = open ? "block" : "none";
    button.classList.toggle("active", open);
  };
  button.addEventListener("click", () => {
    const open = links.style.display !== "block";
    setOpen(open);
    if (!open) button.blur();
  });
  button.addEventListener("focusout", (event) => {
    if (!links.contains(event.relatedTarget)) setOpen(false);
  });
  container.append(button, links);
  initPageTransitions();
}

function initPageTransitions() {
  if ("startViewTransition" in document) return;
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || (link.target && link.target !== "_self")) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || url.href === location.href) return;
    event.preventDefault();
    document.documentElement.classList.add("page-leaving");
    setTimeout(() => {
      location.href = url.href;
    }, 140);
  });
}
