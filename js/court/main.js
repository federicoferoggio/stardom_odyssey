// Court page (index.html): La Mano's stats, court, treaties and assets, and
// the Company roll calculator.
import { byId } from "../core/dom.js";
import { loadData } from "../core/data.js";
import { initGlossaryTooltips, loadGlossary } from "../core/glossary.js";
import { createModel } from "../core/model.js";
import { initNav } from "../core/nav.js";
import { PLAYER_FAMILY, STAT_KEYS } from "../core/rules.js";
import { initCalculator, recalculateRoll } from "./calculator.js";
import { renderFamilyDescription, renderFamilyStats } from "./family.js";
import { renderCourt, renderCraftableAssets, renderFamilyAssets, renderLocalizedAssets, renderTreaties } from "./panels.js";

const FILES = [
  "actions",
  "craftableAssets",
  "families",
  "fleets",
  "governments",
  "log",
  "pactTypes",
  "places",
  "resources",
  "timeline",
  "traits",
  "treaties",
];

function showDataWarnings(failed, ctx) {
  const messages = [];
  if (failed.length) messages.push(`File non caricati: ${failed.join(", ")}.`);
  if (!ctx.hand) messages.push(`La famiglia “${PLAYER_FAMILY}” non è presente in families.json.`);
  if (!ctx.leaders.length) messages.push("Nessun leader trovato per La Mano in families.json.");
  const status = byId("data-status");
  status.hidden = !messages.length;
  status.textContent = messages.length
    ? `${messages.join(" ")} Verifica che i file richiesti siano nella cartella data e che la pagina sia servita tramite HTTP.`
    : "";
}

async function init() {
  const [{ data, failed }] = await Promise.all([loadData(FILES), loadGlossary()]);
  const model = createModel(data);
  const month = Math.round(Number(model.timeline.currentMonth) || 0);
  const hand = model.familiesByName[PLAYER_FAMILY] || null;
  const ctx = {
    model,
    hand,
    government: model.governmentOf(PLAYER_FAMILY),
    stats: model.statsAt(PLAYER_FAMILY, month),
    actions: model.actions,
    actionsByName: Object.fromEntries(model.actions.map((a) => [a.name, a])),
    warReasons: model.warReasons,
    leaders: hand ? hand.leaders : [],
    traitsById: model.traitsById,
    familyAssets: hand ? hand.assets : [],
    treaties: model.treatiesOf(PLAYER_FAMILY),
    treatyAssets: model.treatyAssets(PLAYER_FAMILY),
    oneSidedAgainst: model.treaties.filter((t) => t.to === PLAYER_FAMILY && t.bidirectional === false),
    localizedAssets: model.localizedAssetsOf(PLAYER_FAMILY),
    resourceIds: model.controlledResourceIds(PLAYER_FAMILY),
    craftable: model.craftableFor(PLAYER_FAMILY),
    // Destroyed fleets stay in fleets.json (with a 'destroy' order) but no longer count.
    fleetCount: model.fleets.filter((f) => f.owner === PLAYER_FAMILY && !f.orders.some((o) => o.action === "destroy")).length,
  };

  initCalculator(ctx);
  byId("current-month").textContent = String(month);
  renderFamilyStats(ctx);
  renderFamilyAssets(ctx);
  renderCourt(ctx);
  renderTreaties(ctx);
  renderLocalizedAssets(ctx);
  renderCraftableAssets(ctx);
  showDataWarnings(failed, ctx);
  STAT_KEYS.forEach((key) =>
    byId(key).addEventListener("input", () => {
      renderFamilyDescription(ctx);
      recalculateRoll();
    }),
  );
}

initNav();
initGlossaryTooltips();
init().catch((error) => {
  console.error("[La Compagnia] Errore inizializzazione", error);
  byId("data-status").hidden = false;
  byId("data-status").textContent = `Errore durante il caricamento dei dati: ${error.message}`;
});
