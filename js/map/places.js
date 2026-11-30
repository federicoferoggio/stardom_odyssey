// Place types (data/rules/place-types.json): planets and moons are natural
// bodies; "structure" types are owned holdings with their own rules; points
// are everything else (always visible, never orbiting).
import { state } from "./state.js";

const typeOf = (b) => (b && state.model.placeTypesById[b.type]) || null;

export const structureType = (b) => {
  const t = typeOf(b);
  return t && t.structure ? t : null;
};
export const isStructure = (b) => !!structureType(b);
export const placeTypeIcon = (type) => state.model.placeTypesById[type]?.icon || state.model.placeTypesById.planet?.icon;
export const placeTypeEmoji = (type) => state.model.placeTypesById[type]?.emoji || "⬡";

// The type as shown in lists: the structure/point label, else the raw type.
export const placeTypeLabel = (b) => (b.type === "planet" || b.type === "moon" ? b.type : typeOf(b)?.label || b.type || "");

// A structure's rule cards, shaped like assets (population structures pick
// one card by their "variant").
export function structureRuleCards(b) {
  const t = structureType(b);
  if (!t) return [];
  if (t.variants) return t.variants[b.variant] ? [t.variants[b.variant]] : [];
  return t.rules || [];
}

// Every place except the sun, in data order.
export const allPlaces = () => Object.values(state.placeById).filter((b) => b.id !== "sun");
