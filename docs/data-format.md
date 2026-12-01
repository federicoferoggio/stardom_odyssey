# Data format

All campaign data lives in `data/` as plain JSON, hand-edited by the GM (or
written by the GM tool). The site only reads it. Run `npm run validate` after
any edit: it checks the shape of every file and every cross-reference, and
names the file and entry that is wrong.

```
data/
├── rules/      catalogs that rarely change
├── world/      the setting: places and families
├── campaign/   the running game: calendar, log, fleets, active treaties
└── army/       La Mano's warscrolls
```

## Conventions

- **Ids** are lowercase kebab-case (`draconia`, `ntsu-flotta-1`). Places,
  fleets, traits, resources, fleet types and place types have one.
- **Families are referenced by name**, exactly as in `world/families.json`
  (`"La Mano"`). So are governments and treaty types.
- **Months** are campaign months (`10227`); fractions are allowed where a
  moment inside a month matters (`10227.3`).
- **Stats** are always the keys `might`, `treasure`, `influence`,
  `territory`, `sovereignty`.
- **Modifiers** (traits, treaty types, assets) share one shape:

  ```json
  { "stat": "might", "amount": 1, "situation": "When…", "always": false }
  ```

  A modifier binds to exactly one of `stat` (a stat key or `"all"`),
  `action` (an action name from `rules/actions.json`, `"Aumento Stat"` for
  all four stat increases, or `"Attacco (<war reason>)"`) or `armies` (a
  battle-phase effect, never part of a Company roll). `amount` is a number
  of normal dice, or a string naming the dice type: `"+ED"`, `"-2MD"`,
  `"+1d"`. `always: true` applies automatically; `false` only in the
  situation described.

## rules/

### actions.json

The Company actions offered by the Court page's roll calculator, and the war
reasons of an Attacco. Their names and descriptions are also glossary terms.

```json
{
  "actions": [
    { "name": "Attacco", "description": "…", "rolls": ["might", "treasure"],
      "asksWarReason": true, "asksOpponent": true }
  ],
  "warReasons": [{ "name": "Razzia", "description": "…" }]
}
```

Optional flags (only written when true): `asksWarReason`, `asksOpponent`,
`asksLocation` (Difesa: assets of the defended place), `asksTreaty`
(Diplomazia), `showsFleetCost` (Genera Flotta).

### governments.json

`[{ name, italianName, statCaps: {might, …}, effects: [{ name, description }] }]`.
The site applies two effects by name: *Diritto Divino* (Sovereignty ≤ 2 →
every other stat −1) and *Volontà Divina* (monthly blessing/punishment in the
calculator).

### traits.json

`[{ id, label, description, modifiers: [modifier…] }]`: leader traits.

### treaties.json

Treaty **types** (the terms). Which families currently hold them is in
`campaign/treaties.json`.

| Field | |
| --- | --- |
| `name` | Italian name shown in the UI; the id other files use |
| `category` | `relational`, `benefit` or `unique` (unique ones can't be offered in the calculator) |
| `description`, `effects`, `diplomacyCost`, `breakupCost` | text |
| `opinionValue` | added to both families' opinion of each other while held |
| `resourceAccess` | `none`, `symmetric-conditional-fewer`, `from-gets-to-all` or `from-gets-to-exclusive` (rule reference; the site does not apply it) |
| `modifiers` | for symmetric treaties, or… |
| `modifiersAsFrom`, `modifiersAsTo` | …for asymmetric ones (feudal pacts: `from` = Signore, `to` = Vassallo) |
| `grantsAsset` | `{ name, type, description, effect, modifiers? }`: an asset held by every party to the treaty |
| `onSigning` | what happens when signed (credit/debt treaties) |

### craftable-assets.json

`[{ name, type, generationTime, description, requirementIds: [resource id…] }]`.
A family can craft an asset when the places it owns provide every required
resource.

### resources.json

```json
{
  "categories": [{ "id": "shards", "label": "Shards", "color": "#88ccff", "icon": "💎" }],
  "resources": [{ "id": "bobssium", "name": "Bobssium", "category": "shards", "aliases": ["Bossio"] }]
}
```

`aliases` (optional) records other spellings found in older notes.

### fleet-types.json

`[{ id, label, speed, range, bonusRange, bonus }]`: speed in AU/month,
range = longest single jump in AU, bonusRange = distance from home or a
military base within which the fleet's bonus is active.

### place-types.json

`[{ id, label?, emoji, icon, structure?, rules?, variants? }]`. `planet`,
`moon` and `point` are required. Types with `structure: true` are owned
holdings drawn in the owner's colour; their `rules` (or, for `population`,
the card picked by the place's `variant`) show in every such place's info
panel. Edit structure rules here, not per place.

### compatibility.json

`{ governments, races, religions }`: symmetric matrices (`A → B → number`)
used for the always-on diplomatic baseline between two families,
population-weighted by their home places.

### glossary.json

`{ "Term": "Italian definition" }`. Any `data-glossary-term` element and any
exact occurrence of a term in rendered text gets a tooltip.

## world/

### places.json

```json
{
  "id": "tithion", "name": "Tithion", "type": "moon",
  "owner": "Rasaily", "color": "#00B3F5",
  "orbit": { "anchor": "draconia", "period": 5, "angle": 225 },
  "description": "…",
  "resourceIds": ["bobssium"],
  "population": { "races": { "Orcs": 80, "Goblinoids": 20 }, "religions": { "Bane": 40, "Gruumsh": 60 } },
  "assets": [{ "id": "…", "name": "…", "type": "…", "description": "…", "effect": "…" }]
}
```

| Field | |
| --- | --- |
| `type` | a `rules/place-types.json` id |
| `variant` | required for types with variants (`population`: `sovrappopolazione` or `sostenitori`) |
| `owner` | a family name, an NPC faction, or `""` |
| `orbit.anchor` | `"sun"` or the id of the body it orbits |
| `orbit.distance` | AU from the sun; only for sun-anchored places |
| `orbit.period` | months per orbit (not for points, which never move) |
| `orbit.angle` | starting angle in degrees |
| `area` | optional, AU: the place is a region rather than a spot |
| `population` | optional, percentages; drives the diplomatic baseline of families based here |
| `assets` | optional: assets tied to the place (they follow it if conquered) |

Order matters: moons take numbered rings around their anchor in file order.
Structures and points orbiting a body sit on rings outside its moons, one
ring per distinct `period` (in file order), so ones moving at different
speeds never cross; give same-ring structures different `angle`s.

### families.json

```json
{
  "name": "La Mano", "color": "#CC6E35", "crest": "images/symbols/HandIcon.png",
  "motto": "…", "description": "…",
  "government": "Divine Mandate", "homeId": "elbethel",
  "stats": { "might": 2, "treasure": 2, "influence": 3, "territory": 3, "sovereignty": 5 },
  "leaders": [
    { "name": "…", "role": "Capo Politico", "portrait": "images/court/….webp",
      "traits": ["esperto_treasure", "connesso"], "traitsKnown": [true, true], "seethrough": false }
  ],
  "assets": [{ "id": "…", "name": "…", "type": "…", "description": "…", "effect": "…", "modifiers": [] }],
  "known": { "might": true, "treasure": true, "influence": true, "territory": true, "sovereignty": true, "assets": true }
}
```

- `stats` are the campaign's starting values; changes come from
  `campaign/log.json` stat entries.
- `known` and each leader's `traitsKnown` say what the players have
  discovered (the map hides the rest). La Mano always sees itself.
- `assets` are the family's unique assets (`modifiers` optional).

## campaign/

### timeline.json

`{ currentMonth, months: [{ month, title, events: ["…"] }] }`: the
narrative, one entry per month in increasing order. `currentMonth` drives
"what month is it" on every page.

### log.json

The structured history, one flat list.

| Field | |
| --- | --- |
| `id` | unique (`al-0117`) |
| `month` | when it happened; `null` only for standing opinions with no known date |
| `category` | `stat`, `opinion`, `action`, `diplomacy` or `fleet` |
| `family` | the actor |
| `target` | the other party (a family, or a place id for `fleet`) |
| `action` | `action`: an action name; `diplomacy`/`fleet`: a free label |
| `stat`, `amount`, `to` | `stat`: a stat key changes by `amount` from `month` until `to` (exclusive; `null` = permanent) |
| `amount` | `opinion`: change of `family`'s opinion of `target` |
| `outcome`, `isUsage` | optional |
| `reason` | always present |
| `sourceMonth` | optional: the timeline month the entry was reconstructed from |
| `inferred` | optional `true`: reconstructed from the narrative, worth a check |

The site reads `stat` and `opinion` entries; `fleet` entries are a history
of orders only (fleets are moved by `campaign/fleets.json`).

### fleets.json

Every named fleet, one flat list.

```json
{
  "id": "lunicaflotta", "owner": "La Mano", "name": "L'Unica Flotta",
  "type": "suppressor",
  "spawn": { "month": null, "at": "elbethel" },
  "orders": [
    { "month": 10214, "action": "move", "target": "promeneus" },
    { "month": 10224, "action": "move", "target": "elbethel" }
  ]
}
```

- `type` (a `rules/fleet-types.json` id) gives `speed`, `range`,
  `bonusRange` and `bonus`; writing any of those on the fleet overrides it.
- `spawn.month`: `null` = in service since the start; otherwise the month it
  enters service at `spawn.at` (home or one of the family's military bases).
- `orders`, chronological:
  - `move {target}`: a place id or `"home"`; routed through open stops;
  - `follow {target}`: another fleet id;
  - `teleport {target}`: one of the family's military bases (Salto di Richiamo);
  - `disable {height}`: retreats and stays blocked max(3, height) months;
  - `destroy`: removed for good (a rebuilt fleet is a new entry).

The routing rules are documented at the top of `js/engine/world.js`.

### treaties.json

The treaties in force: `[{ type, from, to, bidirectional?, resourceId?, placeId? }]`.
`bidirectional: false` (only written when false) marks a one-sided treaty:
`to` is not a party to it, though both opinions still shift. `resourceId` and
`placeId` say what was seized, for *Risorsa Conquistata*.

## army/

`units.json` (warscrolls), `cards.json` (the card collection) and
`abilities.json` (abilities every unit has): lists, shown as-is by the Army
page.

## Where things moved

For tools written against the previous layout:

| Before | Now |
| --- | --- |
| `all_info/action_log.json` `{ entries: [...] }` | `campaign/log.json` `[...]`; `confidence: "inferred"` → `inferred: true`, `"exact"` and `sourceMonth: null` dropped |
| `all_info/fleets.json` `{ archetypes, fleets: { owner: [...] } }` | `rules/fleet-types.json` `[{ id, … }]` + `campaign/fleets.json` `[{ id, owner, … }]` |
| `all_info/treaties.json` `{ pacts: { name: { …, holders } } }` | `rules/treaties.json` `[{ name, … }]` + `campaign/treaties.json` `[{ type, from, to }]`; `resourceAccess: {mode}` → string; `bonus` → `onSigning` |
| `all_info/companies.json` + `leaders.json` + `reveals.json` | `world/families.json` (`planet` name → `homeId`, stats under `stats`, `trait1`/`trait2` dropped, reveal flags → `known` / `traitsKnown` / `seethrough`, `crest` added) |
| `all_info/assets.json` | `familyAssets` → `world/families.json` `assets`; `localizedAssets` → `world/places.json` `assets`; `craftAssets` → `rules/craftable-assets.json` |
| `all_info/places.json` `{ places }` | `world/places.json` `[...]`; `anchor`/`distance`/`speed`/`offset` → `orbit: { anchor, distance, period, angle }`; `descr` → `description`; `node` dropped |
| `all_info/diplomacy.json` | matrices → `rules/compatibility.json`; per-planet compositions → each place's `population` (zeros dropped) |
| `all_info/governi.json` | `rules/governments.json` (English keys, stat caps keyed by stat key) |
| `all_info/timeline.json` | `campaign/timeline.json`; events are plain strings |
| `all_info/traits.json`, `resources.json`, `glossary.json` | `rules/…` (top-level arrays/objects, no wrapper; stat names lowercase) |
| `warscrolls/units.json`, `cards.json`, `shared-abilities.json` | `army/units.json`, `army/cards.json`, `army/abilities.json` |
| hard-coded in JS: actions, war reasons, structure rules, resource categories | `rules/actions.json`, `rules/place-types.json`, `rules/resources.json` |
