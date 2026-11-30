// Game rules shared by the Court page and the Strategic Map.

// The site is played from La Mano's point of view.
export const PLAYER_FAMILY = "La Mano";

export const STATS = [
  { key: "might", label: "Might" },
  { key: "treasure", label: "Treasure" },
  { key: "influence", label: "Influence" },
  { key: "territory", label: "Territory" },
  { key: "sovereignty", label: "Sovereignty" },
];
export const STAT_KEYS = STATS.map((s) => s.key);
export const STAT_LABELS = Object.fromEntries(STATS.map((s) => [s.key, s.label]));

// Case/whitespace-insensitive key for matching names typed in the data.
export function normalizeKey(value) {
  return String(value ?? "")
    .trim()
    .toLocaleLowerCase("it");
}

// A log entry of category "stat" applies from its month (inclusive) to its
// `to` month (exclusive); a missing/null/"infinity" `to` means permanent.
export function statChangeIsActive(change, month) {
  const from = Number(change.month);
  const to = change.to == null || String(change.to).toLowerCase() === "infinity" ? Infinity : Number(change.to);
  return Number.isFinite(from) && Number.isFinite(month) && month >= from && month < to;
}

// ── Government rules ─────────────────────────────────────────────────────────
// `effects`: a government's `effects` array (data/rules/governments.json).
export function hasGovernmentEffect(effects, name) {
  return (effects || []).some((effect) => normalizeKey(effect.name) === normalizeKey(name));
}

// Every government stat rule the site applies, on {might, treasure, ...}:
// "Diritto Divino" -- with Sovereignty <= 2, every other stat drops by 1.
export function applyGovernmentStatRules(stats, effects) {
  const adjusted = { ...stats };
  if (hasGovernmentEffect(effects, "Diritto Divino") && adjusted.sovereignty <= 2) {
    ["might", "treasure", "influence", "territory"].forEach((key) => {
      adjusted[key] = Math.max(0, (adjusted[key] || 0) - 1);
    });
  }
  return adjusted;
}

// ── Modifiers ────────────────────────────────────────────────────────────────
// A modifier ({stat|action|armies, amount, situation, always}) binds to
// exactly one of stat/action/armies; this is the name shown for it.
export function modifierLabel(m) {
  return (m.stat && (STAT_LABELS[m.stat] || m.stat)) || m.action || m.armies || "";
}

// ── Family flavor text ───────────────────────────────────────────────────────
// Two phrasings per stat and tier (low 1-2, mid 3-4, high 5+).
const FAMILY_QUALITIES = {
  might: [
    ["le loro truppe sono contadini con spade", "il loro esercito è più simbolico che reale"],
    ["le loro forze sono ben addestrate e pronte alla battaglia", "i loro soldati non temono lo scontro"],
    ["le loro forze sono terrificanti da affrontare in battaglia", "il loro esercito semina il terrore ovunque"],
  ],
  treasure: [
    ["hanno solo risparmi di poco valore", "le loro casse contengono appena il necessario"],
    ["trattano in monete d’oro", "la loro ricchezza è notevole"],
    ["commerciano in lingotti d’oro", "il loro tesoro è inestimabile"],
  ],
  influence: [
    ["a pochi interessa della loro esistenza", "sono ignorati da tutti nel sistema"],
    ["sono rispettati nel sistema", "godono di una discreta considerazione"],
    ["sono leggendari e riveriti in ogni angolo del sistema", "la loro parola è legge"],
  ],
  territory: [
    ["controllano una regione dimenticata", "i loro territori sono insignificanti"],
    ["governano un pianeta vasto e sviluppato, e numerose colonie", "le loro terre si espandono su più sistemi"],
    ["dominano pianeti, asteroidi, colonie e persino di più", "il loro dominio si estende oltre l’immaginabile"],
  ],
  sovereignty: [
    ["i loro sudditi li tollerano appena", "sono mal sopportati dalla popolazione"],
    ["i loro sudditi li sostengono", "hanno il supporto della popolazione"],
    ["i loro sudditi li venerano", "il loro regno è visto come sacro"],
  ],
};

// stats: {might, treasure, influence, territory, sovereignty} -> a short
// description pairing the stats two by two ("ma" when they contrast).
export function generateFamilyDescription(stats) {
  const entries = STAT_KEYS.map((key) => [key, stats[key]]);
  const average = entries.reduce((sum, [, value]) => sum + value, 0) / entries.length;
  const tierFor = (value) => (value <= 2 ? 0 : value <= 4 ? 1 : 2);
  const sentences = entries.map(([key, value]) => ({
    value,
    phrase: FAMILY_QUALITIES[key][tierFor(value)][Math.floor(Math.random() * 2)],
  }));
  const pairs = [];
  for (let index = 0; index < sentences.length - 1; index += 2) {
    const first = sentences[index];
    const second = sentences[index + 1];
    const contrast =
      Math.abs(first.value - average) > 1 &&
      Math.abs(second.value - average) > 1 &&
      ((first.value > average && second.value < average) || (first.value < average && second.value > average));
    pairs.push(`${first.phrase} ${contrast ? "ma" : "e"} ${second.phrase}`);
  }
  if (sentences.length % 2) pairs.push(sentences[sentences.length - 1].phrase);
  return `${pairs.join(". ")}.`.replace(/(^\w|\.\s*\w)/g, (letter) => letter.toUpperCase());
}
