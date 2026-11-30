# Fleet balance report

Generated 2026-11-30 by `node scripts/fleet-report.mjs` from the data in `all_info/`, using the same simulation as the strategic map (`fleet-engine.js`). Window: month 10200 → 10251.3 (campaign start to the current month 10227.3 + 24, the end of the map's slider). Re-run it after changing any number in `fleets.json`.

How to read it:
- **Range** is the longest single jump. Fleets refuel at any open stop (own places, neutral places, places whose owner's opinion of them is ≥ 0).
- **Supported** means within bonusRange of the family's home planet or one of its military bases. **Bonus active** = supported and not disabled.
- Times are in months, distances in AU. Percentages are over the time the fleet existed in the window.

## Archetypes

| Archetype | Speed | Range | Bonus range | Fleets | Bonus |
| --- | ---: | ---: | ---: | ---: | --- |
| Intercettore (`interceptor`) | 8 | 10 | 24 | 10 | Quando questa flotta ingaggia un'altra flotta in combattimento, ottiene +1d a Might per il tiro d'attacco. |
| Soppressore (`suppressor`) | 2 | 16 | 16 | 6 | Finché orbita attorno a un pianeta nemico, ogni tiro nemico che coinvolge Territory su quel corpo subisce -1d. |
| Supporto (`ground-support`) | 4 | 10 | 8 | 9 | Per ogni cobattimento di tipo esercito contro esercito su questo corpo, ottieni 750 punti schieramento aggiuntivi. |
| Scudo (`arcanic-shield`) | 4 | 12 | 16 | 9 | Finché questa flotta orbita attorno a un pianeta, né tu né il nemico potete usare la fase Poteri su quel corpo. |

Fleets with their own stats (no archetype, or overriding it):

| Fleet | Owner | Speed | Range | Bonus range | Bonus |
| --- | --- | ---: | ---: | ---: | --- |
| Professorato Armato | Ntsu | 8 | 20 | 32 | Quando orbita un sistema, riduci di 1 tutte le statistiche avversarie su quel pianeta. Inoltre, ogni spell slot sopra il livello 5 non è usabile da nemici, e i nemici non possono usare la power phase. |
| ULTRAFLOTTA | Mitsumoro | 12 | 24 | 48 | Questa flotta non può essere usata per lanciare invasioni (Attacco): mentre la flotta orbita questo pianeta, togli due dadi dai risultati di ogni azione che tu scegli che avviene su questo pianeta. |

## Averages by archetype

| Archetype | Fleets | AU flown | Trips | Jumps | Months moving | Months parked | Months disabled | Bonus active | Bonus active while parked | Longest unsupported stretch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Intercettore | 10 | 6.0 | 0.6 | 0.8 | 0.8 | 50.6 | 0.0 | 95% | 95% | 2.0 |
| Soppressore | 6 | 17.5 | 0.8 | 1.5 | 8.8 | 42.5 | 0.0 | 87% | 92% | 5.4 |
| Supporto | 9 | 14.1 | 0.6 | 1.8 | 3.5 | 47.8 | 0.0 | 70% | 73% | 15.6 |
| Scudo | 9 | 6.4 | 0.3 | 0.8 | 1.6 | 49.7 | 0.0 | 86% | 87% | 7.3 |
| Custom | 2 | 11.4 | 1.0 | 1.5 | 1.3 | 50.0 | 0.0 | 95% | 95% | 1.5 |

## Every fleet

| Fleet | Owner | Type | Speed / range / bonus range | Trips | Jumps | AU flown | Avg trip AU | Avg trip months | Moving | Parked | Disabled | Waiting for window | Supported | Bonus active | Bonus active while parked | Longest unsupported | Warnings |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| L'Unica Flotta | La Mano | Soppressore | 2 / 16 / 16 | 2 | 4 | 50.6 | 25.3 | 13.5 | 25.3 | 26.0 | 0.0 | 1.7 | 51% | 51% | 78% | 25.0 | 0 |
| Sanguinii di Ahleza | Rivera | Intercettore | 8 / 10 / 24 | 2 | 4 | 28.3 | 14.1 | 5.4 | 3.6 | 47.8 | 0.0 | 7.3 | 100% | 100% | 100% | 0.0 | 0 |
| Rifornitori | Shawel | Scudo | 4 / 12 / 16 | 2 | 5 | 42.5 | 21.2 | 14.2 | 10.7 | 40.7 | 0.0 | 17.8 | 40% | 40% | 41% | 30.7 | 0 |
| Spada di Bane | Wueng | Intercettore | 8 / 10 / 24 | 2 | 2 | 21.2 | 10.6 | 1.3 | 2.7 | 48.7 | 0.0 | 0.0 | 84% | 84% | 83% | 5.0 | 0 |
| Lancia di Bane | Wueng | Soppressore | 2 / 16 / 16 | 1 | 2 | 22.9 | 22.9 | 19.0 | 11.5 | 39.8 | 0.0 | 7.6 | 94% | 94% | 92% | 3.2 | 0 |
| Scudo di Bane | Wueng | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Arco di Bane | Wueng | Intercettore | 8 / 10 / 24 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Professorato Armato | Ntsu | personalizzata | 8 / 20 / 32 | 1 | 2 (+1 ⚡) | 15.7 | 15.7 | 2.0 | 2.0 | 49.3 | 0.0 | 0.0 | 90% | 90% | 89% | 3.0 | 0 |
| Flottiglia X'nol | Gith | Intercettore | 8 / 10 / 24 | 1 | 1 | 9.0 | 9.0 | 1.1 | 1.1 | 50.2 | 0.0 | 1.0 | 70% | 70% | 69% | 15.4 | 2 |
| Flottiglia X'uel | Gith | Intercettore | 8 / 10 / 24 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Ultraflotta A | Mitsumoro | Supporto | 4 / 10 / 8 | 1 | 6 | 46.0 | 46.0 | 36.1 | 11.5 | 39.8 | 0.0 | 24.6 | 28% | 28% | 33% | 36.8 | 0 |
| Ultraflotta B | Mitsumoro | Supporto | 4 / 10 / 8 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Ultraflotta C | Mitsumoro | Supporto | 4 / 10 / 8 | 1 | 4 | 28.4 | 28.4 | 21.2 | 7.1 | 44.2 | 0.0 | 14.1 | 56% | 56% | 61% | 22.7 | 0 |
| ULTRAFLOTTA | Mitsumoro | personalizzata | 12 / 24 / 48 | 1 | 1 | 7.1 | 7.1 | 0.6 | 0.6 | 50.7 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Sparassidae | Ousssek | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Salticidae | Ousssek | Supporto | 4 / 10 / 8 | 1 | 1 | 10.0 | 10.0 | 2.5 | 2.5 | 48.8 | 0.0 | 0.8 | 57% | 57% | 55% | 22.2 | 0 |
| Tarantole | Ousssek | Intercettore | 8 / 10 / 24 | 1 | 1 | 1.1 | 1.1 | 0.1 | 0.2 | 51.2 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Erario Blindato | Grayshine | Supporto | 4 / 10 / 8 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Falce Dorata | Caillot | Supporto | 4 / 10 / 8 | 1 | 2 | 18.1 | 18.1 | 4.5 | 4.5 | 46.8 | 0.0 | 0.0 | 30% | 30% | 30% | 36.0 | 0 |
| Custode delle Stelle | Caillot | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Velo Arcano | Amoako | Scudo | 4 / 12 / 16 | 1 | 2 | 15.4 | 15.4 | 3.8 | 3.9 | 47.4 | 0.0 | 0.0 | 31% | 31% | 30% | 35.2 | 0 |
| Tempesta Nera | Amoako | Intercettore | 8 / 10 / 24 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Lama della Legge | Zolinath | Soppressore | 2 / 16 / 16 | 1 | 2 | 23.6 | 23.6 | 11.8 | 11.8 | 39.5 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Giuramento Infranto | Zolinath | Soppressore | 2 / 16 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Argine Spezzato | Sifu | Supporto | 4 / 10 / 8 | 1 | 3 | 24.1 | 24.1 | 22.0 | 6.0 | 45.3 | 0.0 | 16.0 | 55% | 55% | 60% | 23.1 | 0 |
| Furia degli Orchi | Rasaily | Soppressore | 2 / 16 / 16 | 1 | 1 | 8.2 | 8.2 | 4.1 | 4.1 | 47.2 | 0.0 | 0.0 | 77% | 77% | 76% | 4.5 | 0 |
| Corvo di Ferro | Rasaily | Soppressore | 2 / 16 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Manto Oscuro | Kesk | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Onda d'Acciaio | Carxus | Intercettore | 8 / 10 / 24 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Ultimo Bastione | Carxus | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Bruma Inebriante | Stozav | Intercettore | 8 / 10 / 24 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Tregua Fragile | Hai | Supporto | 4 / 10 / 8 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Fucina Fiammeggiante | Sudriz | Supporto | 4 / 10 / 8 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Scisma Proibito | Eretici | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Spina del Cielo | Eretici | Intercettore | 8 / 10 / 24 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |
| Anatema Vivente | Eretici | Scudo | 4 / 12 / 16 | 0 | 0 | 0.0 | — | — | 0.0 | 51.3 | 0.0 | 0.0 | 100% | 100% | 100% | 0.0 | 0 |

## What if: each archetype for each family

Computed from each family's home, whatever fleets it actually has. **Support coverage**: share of all 65 stops inside the bonus area (home + own military bases), averaged month by month over the window. **Reach**: share of all 69 places a fleet at home could fly to right now through open stops (as a stop or a final destination), averaged every 3 months. **Travel**: average months from home to each of the 24 planets and moons at month 10227.3, waiting for launch windows included; "n ✗" = planets/moons with no route at all.

### Support coverage

| Family | Intercettore | Soppressore | Supporto | Scudo |
| --- | ---: | ---: | ---: | ---: |
| Wueng | 80% | 63% | 40% | 63% |
| Ntsu | 72% | 56% | 24% | 56% |
| Gith | 62% | 39% | 10% | 39% |
| Mitsumoro | 69% | 53% | 26% | 53% |
| Ousssek | 75% | 48% | 21% | 48% |
| Grayshine | 71% | 53% | 35% | 53% |
| Caillot | 47% | 26% | 15% | 26% |
| Amoako | 47% | 26% | 15% | 26% |
| Zolinath | 69% | 58% | 27% | 58% |
| Sifu | 71% | 43% | 17% | 43% |
| Rasaily | 66% | 47% | 29% | 47% |
| Kesk | 47% | 26% | 15% | 26% |
| Carxus | 76% | 63% | 32% | 63% |
| Stozav | 67% | 53% | 23% | 53% |
| Shawel | 47% | 26% | 15% | 26% |
| Hai | 71% | 42% | 18% | 42% |
| La Mano | 48% | 26% | 16% | 26% |
| Sudriz | 67% | 52% | 27% | 52% |
| Rivera | 71% | 43% | 17% | 43% |
| Eretici | 18% | 12% | 8% | 12% |

### Reach

| Family | Intercettore | Soppressore | Supporto | Scudo |
| --- | ---: | ---: | ---: | ---: |
| Wueng | 61% | 80% | 58% | 68% |
| Ntsu | 66% | 76% | 62% | 72% |
| Gith | 16% | 63% | 16% | 28% |
| Mitsumoro | 59% | 76% | 59% | 66% |
| Ousssek | 43% | 69% | 38% | 49% |
| Grayshine | 59% | 74% | 59% | 67% |
| Caillot | 32% | 62% | 27% | 37% |
| Amoako | 38% | 67% | 32% | 43% |
| Zolinath | 50% | 64% | 46% | 57% |
| Sifu | 47% | 72% | 40% | 51% |
| Rasaily | 47% | 69% | 44% | 53% |
| Kesk | 31% | 66% | 27% | 36% |
| Carxus | 72% | 78% | 69% | 74% |
| Stozav | 57% | 72% | 55% | 67% |
| Shawel | 19% | 42% | 18% | 27% |
| Hai | 19% | 48% | 16% | 23% |
| La Mano | 23% | 46% | 21% | 27% |
| Sudriz | 58% | 72% | 58% | 63% |
| Rivera | 43% | 73% | 37% | 49% |
| Eretici | 8% | 4% | 8% | 9% |

### Travel time to planets and moons (months)

| Family | Intercettore | Soppressore | Supporto | Scudo |
| --- | ---: | ---: | ---: | ---: |
| Wueng | 5.2 (1 ✗) | 11.2 | 7.9 (1 ✗) | 7.6 (1 ✗) |
| Ntsu | 6.2 (1 ✗) | 13.7 | 6.1 (1 ✗) | 5.2 (1 ✗) |
| Gith | 5.8 (8 ✗) | 16.6 (1 ✗) | 22.0 (8 ✗) | 15.4 (5 ✗) |
| Mitsumoro | 10.5 (1 ✗) | 15.0 | 11.9 (1 ✗) | 11.6 (1 ✗) |
| Ousssek | 9.9 (1 ✗) | 13.5 | 12.6 (1 ✗) | 11.1 (1 ✗) |
| Grayshine | 5.2 (1 ✗) | 14.0 | 10.8 (1 ✗) | 10.5 (1 ✗) |
| Caillot | 29.1 (1 ✗) | 23.7 | 29.3 (1 ✗) | 24.5 (1 ✗) |
| Amoako | 29.7 (1 ✗) | 20.4 | 33.7 (1 ✗) | 25.8 (1 ✗) |
| Zolinath | 1.1 (10 ✗) | 12.2 | 4.3 (10 ✗) | 8.8 (1 ✗) |
| Sifu | 8.6 (1 ✗) | 13.5 | 9.4 (1 ✗) | 8.5 (1 ✗) |
| Rasaily | 1.5 (5 ✗) | 14.2 | 2.8 (5 ✗) | 16.4 (1 ✗) |
| Kesk | 8.3 (1 ✗) | 20.5 | 28.7 (1 ✗) | 24.2 (1 ✗) |
| Carxus | 4.7 (1 ✗) | 10.4 | 5.4 (1 ✗) | 5.1 (1 ✗) |
| Stozav | 5.4 (1 ✗) | 14.7 | 6.1 (1 ✗) | 5.7 (1 ✗) |
| Shawel | 54.2 (1 ✗) | 20.5 | 29.5 (1 ✗) | 25.0 (1 ✗) |
| Hai | 26.5 (4 ✗) | 13.6 | 27.2 (4 ✗) | 28.9 (1 ✗) |
| La Mano | 9.0 (1 ✗) | 25.9 | 34.0 (1 ✗) | 30.6 (1 ✗) |
| Sudriz | 7.4 (1 ✗) | 15.2 | 8.8 (1 ✗) | 8.6 (1 ✗) |
| Rivera | 9.9 (1 ✗) | 13.0 | 10.9 (1 ✗) | 9.2 (1 ✗) |
| Eretici | 22.9 (15 ✗) | 31.6 (10 ✗) | 22.8 (15 ✗) | 20.8 (14 ✗) |

## Things that stand out

- **Intercettore**: support covers on average 62% of all stops (from 18% to 80% depending on the family).
- **Soppressore**: support covers on average 43% of all stops (from 12% to 63% depending on the family).
- **Supporto**: support covers on average 21% of all stops (from 8% to 40% depending on the family).
- **Scudo**: support covers on average 43% of all stops (from 12% to 63% depending on the family).
- 19 of 36 fleets never moved in the window: Scudo di Bane, Arco di Bane, Flottiglia X'uel, Ultraflotta B, Sparassidae, Erario Blindato, Custode delle Stelle, Tempesta Nera, Giuramento Infranto, Corvo di Ferro, Manto Oscuro, Onda d'Acciaio, Ultimo Bastione, Bruma Inebriante, Tregua Fragile, Fucina Fiammeggiante, Scisma Proibito, Spina del Cielo, Anatema Vivente.
- Fleets that moved and had their bonus active less than half of the time: Rifornitori (40%), Ultraflotta A (28%), Falce Dorata (30%), Velo Arcano (31%).
- Fleets mostly parked outside their support area (bonus active < 50% of parked time): Rifornitori (41%), Ultraflotta A (33%), Falce Dorata (30%), Velo Arcano (30%).
- Planets/moons with no route at all from home (family/archetype: count): Wueng/Intercettore: 1; Wueng/Supporto: 1; Wueng/Scudo: 1; Ntsu/Intercettore: 1; Ntsu/Supporto: 1; Ntsu/Scudo: 1; Gith/Intercettore: 8; Gith/Soppressore: 1; Gith/Supporto: 8; Gith/Scudo: 5; Mitsumoro/Intercettore: 1; Mitsumoro/Supporto: 1; Mitsumoro/Scudo: 1; Ousssek/Intercettore: 1; Ousssek/Supporto: 1; Ousssek/Scudo: 1; Grayshine/Intercettore: 1; Grayshine/Supporto: 1; Grayshine/Scudo: 1; Caillot/Intercettore: 1; Caillot/Supporto: 1; Caillot/Scudo: 1; Amoako/Intercettore: 1; Amoako/Supporto: 1; Amoako/Scudo: 1; Zolinath/Intercettore: 10; Zolinath/Supporto: 10; Zolinath/Scudo: 1; Sifu/Intercettore: 1; Sifu/Supporto: 1; Sifu/Scudo: 1; Rasaily/Intercettore: 5; Rasaily/Supporto: 5; Rasaily/Scudo: 1; Kesk/Intercettore: 1; Kesk/Supporto: 1; Kesk/Scudo: 1; Carxus/Intercettore: 1; Carxus/Supporto: 1; Carxus/Scudo: 1; Stozav/Intercettore: 1; Stozav/Supporto: 1; Stozav/Scudo: 1; Shawel/Intercettore: 1; Shawel/Supporto: 1; Shawel/Scudo: 1; Hai/Intercettore: 4; Hai/Supporto: 4; Hai/Scudo: 1; La Mano/Intercettore: 1; La Mano/Supporto: 1; La Mano/Scudo: 1; Sudriz/Intercettore: 1; Sudriz/Supporto: 1; Sudriz/Scudo: 1; Rivera/Intercettore: 1; Rivera/Supporto: 1; Rivera/Scudo: 1; Eretici/Intercettore: 15; Eretici/Soppressore: 10; Eretici/Supporto: 15; Eretici/Scudo: 14.
