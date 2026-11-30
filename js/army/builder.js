// Army builder: units picked from the list, with a points budget bar.
import { linkify } from "../core/glossary.js";

const MAX_POINTS = 2000;
const CLOSE_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>`;

let army = {}; // unit id -> {unit, qty}

export function addUnitToArmy(unit) {
  if (army[unit.id]) army[unit.id].qty++;
  else army[unit.id] = { unit, qty: 1 };
  renderArmy();
}

function changeQty(id, delta) {
  if (!army[id]) return;
  army[id].qty = Math.max(0, army[id].qty + delta);
  if (!army[id].qty) delete army[id];
  renderArmy();
}

export function clearArmy() {
  army = {};
  renderArmy();
}

export function renderArmy() {
  const entries = Object.values(army);
  const totalPts = entries.reduce((s, e) => s + e.unit.points * e.qty, 0);
  const fill = document.getElementById("points-fill");
  fill.style.width = Math.min(100, (totalPts / MAX_POINTS) * 100) + "%";
  fill.classList.toggle("over-budget", totalPts > MAX_POINTS);
  document.getElementById("points-label").textContent = `${totalPts} / ${MAX_POINTS} pts`;
  const list = document.getElementById("army-units-list");
  list.innerHTML = "";
  if (!entries.length) {
    list.innerHTML = '<li class="empty-panel">Nessuna unità ancora.<br>Clicca <strong>+</strong> su qualsiasi unità.</li>';
    return;
  }
  entries.forEach(({ unit, qty }) => {
    const li = document.createElement("li");
    li.className = "army-unit-row";
    li.innerHTML = `
      <span class="army-unit-name">${linkify(unit.name)}</span>
      <span class="army-unit-pts">${unit.points * qty} pts</span>
      <div class="qty-controls">
        <button class="qty-btn" data-action="dec">−</button>
        <span class="qty-val">${qty}</span>
        <button class="qty-btn" data-action="inc">+</button>
      </div>
      <button class="remove-unit-btn">
        ${CLOSE_ICON}
      </button>`;
    li.querySelector('[data-action="dec"]').addEventListener("click", () => changeQty(unit.id, -1));
    li.querySelector('[data-action="inc"]').addEventListener("click", () => changeQty(unit.id, 1));
    li.querySelector(".remove-unit-btn").addEventListener("click", () => {
      delete army[unit.id];
      renderArmy();
    });
    list.appendChild(li);
  });
}
