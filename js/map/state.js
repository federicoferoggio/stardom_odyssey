// State shared by the map modules. Module-private state lives in its module.
export const state = {
  model: null, // js/core/model.js, built once at load
  orbit: null, // fleet engine: every place's position at any month
  opinion: null, // fleet engine: opinions between families at any month
  world: null, // fleet engine: every named fleet, simulated once
  placeById: {}, // the sun + every place, each with its orbit `anchor` lifted up
  currentMonth: 0, // the campaign's current month (timeline.json)
  tick: 0, // the month on screen (fractional)
  ready: false, // scene built
  revealAll: false, // GM mode: ignore what the players don't know yet
  corrupted: false, // the corrupted view (alignment colours)
};

export const fleetState = (fleet, t = state.tick) => (state.world && fleet ? state.world.stateAt(fleet.id, t) : null);
export const placeLabel = (id) => (state.world ? state.world.label(id) : id || "?");
export const familyOf = (name) => (state.model ? state.model.familiesByName[name] : null) || null;
