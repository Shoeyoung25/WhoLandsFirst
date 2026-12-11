# Study 1: SFO fog day, 26 September 2023

A flight-by-flight replay of a real San Francisco ground delay program under three slot allocation rules: ration by schedule, Shu's weighted priority, and an exact cost-optimal benchmark. This is the first study, on simulator v1.

**Read the report:** [PDF](report/Who%20Lands%20First%20-%20SFO%20GDP%20slot%20study.pdf) · [Word](report/Who%20Lands%20First%20-%20SFO%20GDP%20slot%20study.docx) (16 pages) · How it was built: [PDF](report/How%20This%20Was%20Built%20-%20process%20record.pdf) · [Word](report/How%20This%20Was%20Built%20-%20process%20record.docx)

> **Update from study 2.** Rerun on engine v2 against today's real practice (ration by schedule plus airline slot swaps and compression), the weighted rule saves about 106 passenger-hours (0.6%), not 580, and wins on 83% of 30 simulated days. Airline swaps already capture most of the gain on a short program. See [`../02-sfo-storm-2024/`](../02-sfo-storm-2024/).

## Result (v1, against pure ration by schedule)

On the real day, the weighted rule cut the delay caused by the fog by about a quarter, at the cost of fairness to small regional flights. These are model outputs, calibrated to the real day:

| Caused by the fog day | Today's rule | Weighted | Cost-optimal |
|---|---|---|---|
| Passenger-hours | 2,301 | 1,721 | 1,694 |
| Missed connections | 60 | 44 | 53 |
| Cost of delay | $188k | $150k | $149k |
| Worst held flight, min | 51 | 81 | 72 |

- The weighted rule captures about 95% of the cost-optimal saving (580 of 607 passenger-hours).
- Average ground delay is unchanged (19.9 min): the rule changes who waits, not how much waiting there is.
- The bigger lever on this day was the program's length. An ideal airborne queue would have cost about 500 passenger-hours, and the program as run cost 2,301.

**Calibration check (today's rule):** held flights' mean departure delay is 27.0 min modelled against 27.7 real; SFO arrivals 07:00 to 13:00 average 7.2 min modelled against 7.1 real.

## Case

- **Program:** FAA advisory 036 capped SFO arrivals at 36 an hour from 08:30, planned to 11:59; it was cancelled at 11:13.
- **Cause:** marine stratus below 3,500 ft stops paired landings on 28L/28R.
- **Flights:** 493 SFO flights and 1,538 legs in all, with 52 flights held by the program. United-branded flights are 50% of the SFO flights in the data.

## Layout

| Path | What it is |
|---|---|
| `sim/src/engine.js` | Simulation engine. Stages: weather to capacity, program planner, three allocators (RBS, weighted, Hungarian optimal), minute-by-minute physics, scoring. Runs in Node and the browser. |
| `sim/src/params.js` | Every rule value in one place, each tagged [H] hard data or [E] estimate |
| `sim/src/page.html` | Interactive page template |
| `sim/dist/` | Built interactive page (`index.html`) and its data (`case.json`) |
| `sim/analyze.js` | Runs all scenarios and sensitivity cases, writes `data/build/results.json` |
| `sim/calib.js`, `sim/test_real.js` | Calibration of background traffic and taxi times; quick check of the three rules on the real case |
| `scripts/build_case.py` | Builds `data/build/case.json` from the raw BTS files |
| `scripts/figures.py`, `equations.py`, `process_figs.py` | Report and process figures |
| `data/raw/` | BTS On-Time Marketing Carrier extract (SFO plus every leg of the 383 aircraft touching SFO, 25 to 27 Sep 2023) and BTS T-100 Segment routes (Sep 2023) |
| `data/build/` | Built case, model results, research-agent statistics |
| `report/` | Word report "Who Lands First?", the process record, and the scripts that build them |
| `journal.tsv`, `PROCESS_LOG.md` | Work log |

## Run it

```bash
python3 scripts/build_case.py        # raw BTS -> data/build/case.json
node sim/analyze.js                  # all scenarios -> data/build/results.json
python3 sim/build_page.py            # inline params + engine -> sim/dist/index.html
cd sim/dist && python3 -m http.server   # open http://localhost:8000
```

The page loads `case.json` with `fetch`, so serve it over HTTP rather than opening the file directly. Change any value in `sim/src/params.js`, then rebuild, to rerun everything.

## Known limits

- One day only, and passenger loads and connections are estimated from route averages and published ranges.
- No compression, airline slot swaps or pop-up reserve slots; published work suggests compression alone could erode up to about 30% of the gains.
- Traffic missing from the US data (3 arrivals an hour) is calibrated, not observed.
- Per-flight error is about 12 min, so individual flight stories are illustrative.

## Data sources

- BTS TranStats: On-Time Reporting (Marketing Carrier), T-100 Segment
- FAA ATCSCC advisories 035, 036, 062 and 069, 26 Sep 2023
- Iowa Environmental Mesonet: KSFO METAR archive
- The full source list is in Section 12 of the report
