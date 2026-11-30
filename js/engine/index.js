// Fleet engine entry point: everything about how places orbit and fleets
// move, DOM-free, shared by the strategic map and the Node scripts.
import { createOrbit } from "./orbit.js";
import { createOpinionModel } from "./opinions.js";
import { createWorld } from "./world.js";

export { GEOMETRY, TIMELINE_WINDOW_MONTHS, fmtMonth } from "./constants.js";
export { compatibilityTerms } from "./opinions.js";

// model: the shared data model (js/core/model.js); simEnd: last simulated month.
export function createEngine(model, simEnd) {
  const orbit = createOrbit(model.places);
  const opinion = createOpinionModel({
    families: model.families,
    placesById: model.placesById,
    compatibility: model.compatibility,
    pactTypesByName: model.pactTypesByName,
    treaties: model.treaties,
    log: model.log,
  });
  const world = createWorld({
    orbit,
    opinion,
    families: model.families,
    treaties: model.treaties,
    fleetTypes: model.fleetTypes,
    fleets: model.fleets,
    simEnd,
  });
  return { orbit, opinion, world };
}
