# La Compagnia · La Mano

Campaign website for La Mano: a static site (no build step, no
dependencies) with three pages.

| Page | |
| --- | --- |
| `index.html` — Corte | La Mano's stats, court, treaties and assets, and the Company roll calculator |
| `scrolls.html` — Esercito | warscrolls, army builder, dice roller, rules recap and card collection |
| `strategic-map.html` — Mappa Strategica | the system in orbit over the timeline, every fleet simulated, each family's screen |

## Running it

The pages load their data with `fetch` and their scripts as ES modules, so
they must be served over HTTP (opening the files directly won't work):

```sh
python3 -m http.server 8000     # then open http://localhost:8000
```

or use VS Code's Live Preview. Any static host (e.g. GitHub Pages) works as is.

## Project layout

```
index.html, scrolls.html, strategic-map.html
css/
  base.css          tokens, reset, navigation, shared components, glossary
  court.css, army.css, map.css     one stylesheet per page
js/
  core/             shared by every page: data loading, data model, game
                    rules, glossary tooltips, navigation, DOM helpers
  engine/           orbits, opinions and the fleet simulation (no DOM; also
                    used by the Node scripts)
  court/  army/  map/              one folder per page, entry point main.js
data/               all campaign data (see docs/data-format.md)
images/
scripts/            Node tools (Node 18+, no dependencies)
docs/
```

## Editing data

Everything shown on the site comes from `data/`; the format is described in
[`docs/data-format.md`](docs/data-format.md). After editing:

```sh
npm run validate    # checks every file and cross-reference
npm run report      # writes docs/fleet-report.md: fleet balance over the campaign
```
