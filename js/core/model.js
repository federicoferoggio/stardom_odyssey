// The campaign data, indexed, plus the questions both the Court page and the
// Strategic Map (and the Node scripts) ask of it.
import { STAT_KEYS, statChangeIsActive, applyGovernmentStatRules } from "./rules.js";

const indexBy = (list, key) => Object.fromEntries((list || []).map((item) => [item[key], item]));

// Does an asset's every requirementId appear among the resource ids?
export const qualifiesFor = (asset, resourceIds) => (asset.requirementIds || []).every((id) => resourceIds.has(id));

// data: the object returned by loadData() (keys of DATA_FILES).
export function createModel(data) {
  const families = data.families || [];
  const places = data.places || [];
  const log = data.log || [];
  const treaties = data.treaties || [];
  const craftableAssets = data.craftableAssets || [];
  const familiesByName = indexBy(families, "name");
  const governmentsByName = indexBy(data.governments, "name");
  const pactTypesByName = indexBy(data.pactTypes, "name");
  const statChanges = log.filter((entry) => entry.category === "stat");

  // The treaties each family is party to: always as `from`, as `to` unless
  // the treaty is one-sided (bidirectional: false).
  const treatiesByFamily = {};
  const addRow = (family, row) => (treatiesByFamily[family] = treatiesByFamily[family] || []).push(row);
  treaties.forEach((t) => {
    addRow(t.from, { type: t.type, partner: t.to, side: "from", definition: pactTypesByName[t.type] });
    if (t.bidirectional !== false) addRow(t.to, { type: t.type, partner: t.from, side: "to", definition: pactTypesByName[t.type] });
  });

  // Base stat (families.json) plus every log stat change active at `month`.
  function statAt(familyName, stat, month) {
    const base = Number(familiesByName[familyName]?.stats?.[stat]) || 0;
    const m = Math.round(month);
    return statChanges.reduce((total, change) => {
      if (change.family !== familyName || change.stat !== stat || !statChangeIsActive(change, m)) return total;
      const amount = Number(change.amount);
      return total + (Number.isFinite(amount) ? amount : 0);
    }, base);
  }
  const statsAt = (familyName, month) => Object.fromEntries(STAT_KEYS.map((k) => [k, statAt(familyName, k, month)]));
  const governmentOf = (familyName) => governmentsByName[familiesByName[familyName]?.government] || null;
  // Stats as rolled: government stat rules (e.g. Diritto Divino) applied.
  const effectiveStatsAt = (familyName, month) => applyGovernmentStatRules(statsAt(familyName, month), governmentOf(familyName)?.effects);

  // A treaty row's modifiers: per side for asymmetric pacts (the feudal
  // ones), the shared list otherwise.
  function treatyModifiers(row) {
    const def = row.definition;
    if (!def) return [];
    if (def.modifiersAsFrom || def.modifiersAsTo) return (row.side === "from" ? def.modifiersAsFrom : def.modifiersAsTo) || [];
    return def.modifiers || [];
  }
  // Assets granted by held treaties (the "unique" pacts): no fixed owner,
  // they belong to whoever is currently party to the treaty.
  const treatyAssets = (familyName) =>
    (treatiesByFamily[familyName] || [])
      .filter((row) => row.definition && row.definition.grantsAsset)
      .map((row) => ({ ...row.definition.grantsAsset, treatyName: row.type, partner: row.partner }));

  const territories = (familyName) => places.filter((p) => p.owner === familyName);
  function controlledResourceIds(familyName) {
    const ids = new Set();
    territories(familyName).forEach((p) => p.resourceIds.forEach((id) => ids.add(id)));
    return ids;
  }
  const craftableFor = (familyName) => {
    const ids = controlledResourceIds(familyName);
    return craftableAssets.filter((asset) => qualifiesFor(asset, ids));
  };
  // Assets tied to the places a family controls, each with its place.
  const localizedAssetsOf = (familyName) =>
    territories(familyName).flatMap((place) => (place.assets || []).map((asset) => ({ ...asset, place })));

  return {
    families,
    familiesByName,
    places,
    placesById: indexBy(places, "id"),
    placeTypesById: indexBy(data.placeTypes, "id"),
    traitsById: indexBy(data.traits, "id"),
    governmentsByName,
    pactTypes: data.pactTypes || [],
    pactTypesByName,
    resourceCategories: (data.resources && data.resources.categories) || [],
    resourcesById: indexBy(data.resources && data.resources.resources, "id"),
    craftableAssets,
    compatibility: data.compatibility || {},
    fleetTypes: data.fleetTypes || [],
    fleets: data.fleets || [],
    treaties,
    log,
    statChanges,
    timeline: data.timeline || { currentMonth: 0, months: [] },
    actions: (data.actions && data.actions.actions) || [],
    warReasons: (data.actions && data.actions.warReasons) || [],
    statAt,
    statsAt,
    effectiveStatsAt,
    governmentOf,
    treatiesOf: (familyName) => treatiesByFamily[familyName] || [],
    treatyModifiers,
    treatyAssets,
    territories,
    controlledResourceIds,
    craftableFor,
    localizedAssetsOf,
  };
}
