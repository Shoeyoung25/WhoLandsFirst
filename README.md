# Who Lands First When Weather Slows an Airport?

[![tests](https://github.com/Shoeyoung25/WhoLandsFirst/actions/workflows/test.yml/badge.svg)](https://github.com/Shoeyoung25/WhoLandsFirst/actions/workflows/test.yml)
[![code: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)
[![reports: CC BY 4.0](https://img.shields.io/badge/reports-CC%20BY%204.0-lightgrey.svg)](LICENSE-docs.md)

When bad weather cuts how many planes an airport can land, the FAA holds inbound flights at their departure airports and hands out landing times (slots) in schedule order. This project asks whether ranking held flights by who is hurt most by waiting (connections at risk, knock-on to later flights, passengers on board) would do better, and replays real San Francisco days flight by flight to find out.

Shu · 2026

**Site with reports and interactive replays:** <https://shoeyoung25.github.io/WhoLandsFirst/>

## Findings

Results are in **passenger-hours**: every passenger's lateness at their final destination, added up. The baseline is **current practice**: schedule order, plus the swaps airlines make among their own flights, plus compression (the FAA refilling slots freed by cancellations). Ranges and "better on" come from 100 simulated versions of each day that vary day-to-day noise only.

| | Study 1: fog, 26 Sep 2023 | Study 2: storm, 21 Nov 2024 |
|---|---|---|
| Program | 2.7 h, 45 flights held | 17 h, 367 flights held, a revision and a ground stop |
| Shu's weighted rule vs current practice | −106 passenger-hours (−0.6%) | **−12,379 passenger-hours (−4.9%), better on 100% of simulated days** |
| Saved per held flight | about 2.4 passenger-hours | about 34 passenger-hours |
| Missed connections | about the same (+5) | −134 (−8%) |
| Cost-optimal benchmark | −197 passenger-hours (−1.0%) | −26,215 passenger-hours (−10.3%) |
| Fairness | small regional flights wait longer | small flights can wait all day; a 60-min cap fixes most of it |

1. **The rule pays off when the queue is long.** On a short morning program, airlines' own swaps already capture most of the gain. On an all-day storm program, a priority that works across airlines saves about 5% of passenger delay and 8% of missed connections.
2. **As implemented, it starves small flights.** The waiting credit stops growing after two hours (a modelling choice), so a nearly empty regional jet can wait all day. Capping any flight at 60 minutes behind its current-practice slot keeps 84% of the saving and cuts the worst-hit airline's loss by more than half.
3. **Real data matters.** Ticket samples (DB1B) show only 23% of United's domestic passengers into SFO connect there, not the 33% often assumed; using them cut the estimated gain by a quarter.

![Passenger-hours saved per held flight against current practice, both days](studies/StormDay2024/figures/fig10_fogstorm.png)

## The rules compared

| Rule | How slots are given |
|---|---|
| Schedule order | Earliest scheduled arrival first; the FAA's base rule (ration by schedule) |
| Current practice | Schedule order, then each airline swaps its own flights inside its own slots, plus compression |
| Shu's weighted rule | Each slot goes to the waiting flight with the highest score: special flights, then connections at risk and knock-on, then passengers, then a waiting credit |
| Shu's rule + cap | Weighted, but no flight more than 60 min behind its current-practice slot |
| Cost-optimal | Exact minimum expected cost (Hungarian algorithm); a benchmark with perfect information, not a proposal |

## Studies

| Study | Case | Simulator | Report |
|---|---|---|---|
| [`FogDay2023`](studies/FogDay2023/) | SFO marine stratus, Tue 26 Sep 2023 | v1: one plan, three rules | [PDF](studies/FogDay2023/report/Who%20Lands%20First%20-%20SFO%20GDP%20slot%20study.pdf) · [process record](studies/FogDay2023/report/How%20This%20Was%20Built%20-%20process%20record.pdf) |
| [`StormDay2024`](studies/StormDay2024/) | SFO atmospheric river and gales, Thu 21 Nov 2024 | v2: advisory replay, airline swaps, compression, diversions, rebooking, Monte Carlo | [PDF](studies/StormDay2024/report/Who%20Lands%20First%20in%20a%20Storm%20-%20SFO%2021%20Nov%202024.pdf) |

Each study is self-contained: data, simulator, parameters, figures, report and work log.

## Method in brief

- **Real days, replayed.** Every flight and every other leg of each aircraft involved, from BTS on-time data; the FAA's own advisories replayed at their real times; weather from airport METARs.
- **Passengers.** Seats and load factors from BTS T-100; connections from DB1B ticket samples (study 2); missed and cancelled passengers rebooked onto real empty seats or stranded overnight.
- **Calibrated, then validated.** Unobservable inputs (realised runway rate, traffic missing from the data) are fitted to the real day's hourly landings and delays, then checked against delay percentiles, held flights' departure delays and the tail of long holds.
- **Uncertainty.** 100 simulated versions of the storm day (departure timing, taxi and flight times, runway rate); every rule faces the same versions, so differences between rules are not luck. Bigger unknowns are tested one at a time in each report's sensitivity section.
- **Every number tagged** as hard data, estimate or calibrated, in each study's `params.js` and reports.

## Repository

```
studies/
  FogDay2023/      study 1: data, simulator v1, figures, report, process record
  StormDay2024/    study 2: simulator v2, analysis pipeline, results, figures, report
pages/                  landing page of the project site (GitHub Pages)
.github/workflows/      tests on every push; site deployment
package.json            Node dependency for the report builders (docx) and shortcuts
requirements.txt        Python dependencies for case builders and figures
CITATION.cff            how to cite
LICENSE, LICENSE-docs.md
```

## Run it

```bash
npm install
pip install -r requirements.txt
npm test                       # simulator mechanics checks
npm run storm:figures          # figures from results
npm run storm:report           # Word report from results
npm run fog:rerun-v2           # study 1's day on engine v2, about 10 s
```

Each study's README has the full pipeline, including how to rebuild a case from BTS downloads. The interactive pages (`sim/dist/index.html`) need a local web server: `python3 -m http.server` in that folder.

## Limits

One airport, two days. Itineraries are modelled from ticket shares, not observed bookings. Airline behaviour is simplified; cancellations do not react to the rule being tested. Each report has a section on where its evidence is weak. The results describe what these rules would have done on these days under the stated assumptions; they are not a forecast for the national system.

## Data sources

BTS TranStats (On-Time Reporting, T-100 Segment, DB1B Market) · FAA ATCSCC advisories · Iowa Environmental Mesonet (METARs) · FAA economic values for delay costs. Full lists with links are in each report.

## How this was made

The research question, the weighted rule and the direction of each study are Shu's. The data work, simulators, analysis and reports were built with Claude (Anthropic) as an AI collaborator; study 1's [process record](studies/FogDay2023/report/How%20This%20Was%20Built%20-%20process%20record.pdf) and both work logs (`journal.tsv`) show how.

## License and citation

Code: [MIT](LICENSE). Reports, figures and text: [CC BY 4.0](LICENSE-docs.md). Public data from BTS and the FAA is in the public domain. To cite, use [`CITATION.cff`](CITATION.cff) (GitHub's "Cite this repository" button).
