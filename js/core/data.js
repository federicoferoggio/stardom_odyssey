// Where every data file lives (see docs/data-format.md), and how pages load them.
export const DATA_FILES = {
  // rules: catalogs that rarely change
  actions: "data/rules/actions.json",
  compatibility: "data/rules/compatibility.json",
  craftableAssets: "data/rules/craftable-assets.json",
  fleetTypes: "data/rules/fleet-types.json",
  glossary: "data/rules/glossary.json",
  governments: "data/rules/governments.json",
  placeTypes: "data/rules/place-types.json",
  resources: "data/rules/resources.json",
  traits: "data/rules/traits.json",
  pactTypes: "data/rules/treaties.json",
  // world: the setting
  families: "data/world/families.json",
  places: "data/world/places.json",
  // campaign: the running game
  fleets: "data/campaign/fleets.json",
  log: "data/campaign/log.json",
  timeline: "data/campaign/timeline.json",
  treaties: "data/campaign/treaties.json",
  // army: the Hand's warscrolls
  abilities: "data/army/abilities.json",
  cards: "data/army/cards.json",
  units: "data/army/units.json",
};

// What a page gets for a file that failed to load (arrays otherwise).
const EMPTY = {
  actions: { actions: [], warReasons: [] },
  compatibility: {},
  glossary: {},
  resources: { categories: [], resources: [] },
  timeline: { currentMonth: 0, months: [] },
};
const emptyValue = (key) => structuredClone(EMPTY[key] ?? []);

// One request per file per page load, shared by every caller.
const requests = new Map();
export function loadJson(path) {
  if (!requests.has(path)) {
    requests.set(
      path,
      fetch(path, { cache: "no-store" }).then((response) => {
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        return response.json();
      }),
    );
  }
  return requests.get(path);
}

// Loads the named DATA_FILES entries. A file that can't be loaded (missing,
// or a JSON typo) falls back to its empty value and is listed in `failed`,
// so the page can say so on screen instead of silently showing less.
export async function loadData(keys) {
  const failed = [];
  const entries = await Promise.all(
    keys.map(async (key) => {
      try {
        return [key, await loadJson(DATA_FILES[key])];
      } catch (error) {
        console.error(`Impossibile caricare ${DATA_FILES[key]}`, error);
        failed.push(DATA_FILES[key]);
        return [key, emptyValue(key)];
      }
    }),
  );
  return { data: Object.fromEntries(entries), failed };
}
