# Study 2: SFO storm day, 21 November 2024

A flight-by-flight replay of one of San Francisco's two worst delay days of 2024 under five arrival-slot rules. It runs on a rebuilt simulator (engine v2), calibrated to the real day and fed with real seat counts and real ticket connections.

**Read the report:** [PDF](report/Who%20Lands%20First%20in%20a%20Storm%20-%20SFO%2021%20Nov%202024.pdf) · [Word](report/Who%20Lands%20First%20in%20a%20Storm%20-%20SFO%2021%20Nov%202024.docx) (18 pages, 9 figures)

## Result

Change in passenger-hours (every passenger's lateness at their final destination, added up) against **current practice**: schedule order plus airline swaps plus compression. Averages of 100 simulated versions of the day; 5 to 95% range in brackets, covering day-to-day noise only.

| Rule | Passenger-hours | Missed connections | Stranded overnight | Days better |
|---|---|---|---|---|
| Schedule order | +18,310 (+14,088 to +21,965) | −130 | +3 | 0% |
| **Shu's weighted rule** | **−12,379 (−16,440 to −9,108), −4.9%** | **−134 (−8%)** | **−78** | **100%** |
| Shu's rule + 60-min cap | −10,382 (−14,083 to −7,222), −4.1% | −83 | −18 | 100% |
| Cost-optimal | −26,215 (−30,146 to −22,354), −10.3% | +40 | −54 | 100% |

- **Real gain, about half the optimum.** Same program, runway and weather; only the order changes.
- **As implemented, small flights get starved.** The waiting credit stops growing after 2 h (a modelling choice), so in a 17-hour queue a 55-seat regional jet never reaches the front. In a single run, Alaska's held flights wait 192 min on average instead of 65; its passengers' delay roughly doubles.
- **The cap fixes most of that.** It cuts Alaska's loss by more than half and keeps 84% of the saving.
- **Other levers are as big.** In a single run, airline slot swaps already in use are worth about 22,700 passenger-hours on this day; empty seats for rebooking about 43,300.

![Change against current practice](figures/fig4_compare.png)

## The day

| | |
|---|---|
| Cause | Atmospheric river and south-east gales; arrivals forced onto runway 19 |
| Program | 28/h from 07:00, cut to 22/h at 14:00 on a single runway, re-issued at 19:34, cancelled 23:51 |
| Ground stop | 18:43 to 20:15, departures to SFO from the Los Angeles, Salt Lake City, Oakland and Seattle control regions |
| FAA average delay | 172 min at issue, 205 after re-issue |
| Flights | 878 SFO flights, 367 held by the program; 8,534 legs flown by the 811 aircraft involved |

## Method: what engine v2 adds

| Study 1 (v1) | Study 2 (v2) |
|---|---|
| Program planned once | Every FAA advisory replayed at its real time; each re-plans only flights still on the ground |
| Cancelled flights simply absent | Cancellations known 2 h ahead; compression every 30 min moves flights earlier only |
| Baseline = schedule order | Baseline = current practice: schedule order + airline slot swaps + compression |
| | New rule: Shu's weighted with a 60-min fairness cap |
| Flights leave exactly at their assigned time | Flights leave within 5 min either way |
| Fixed runway rate | Runway rate fitted to the real day, with random variation |
| Unlimited circling | Divert after 50 min circling, back 95 min later |
| Missed connection = fixed penalty | Rebooked onto real empty seats, else overnight |
| Estimated seats and connections | T-100 seats and load factors; DB1B ticket-based connections |
| One run | 100 simulated versions; every rule sees the same ones |

## Data

| Input | Status | Source |
|---|---|---|
| Flights, times, cancellations, diversions, tails | Real | BTS On-Time (Marketing Carrier), Nov 2024 |
| Program timeline and rates | Real | FAA ATCSCC advisories, 20 to 22 Nov 2024 |
| Weather | Real | KSFO METARs, Iowa Environmental Mesonet ([`data/raw/`](data/raw/)) |
| Seats, load factors | Real | BTS T-100 Domestic Segment, Nov 2024 (8,531 of 8,534 legs matched) |
| Connections | Real tickets | BTS DB1B Market, 2024 Q4 (8.5 million itineraries, 10% sample) |
| Which inbound feeds which outbound | Estimated | Spread over same-airline departures 35 to 240 min later |
| Realised runway rate, background traffic | Calibrated | Fitted to real hourly landings and delays |
| Airline behaviour, costs | Estimated | See the parameter register in [`sim/src/params.js`](sim/src/params.js) |

The analysis workspace could not reach the BTS website, so the BTS files were fetched and processed inside a browser and only results were kept. The flight-level case is therefore not stored here; [`sim/tools/browser_extract.js`](sim/tools/browser_extract.js) documents exactly how it was built.

## Layout

| Path | What it is |
|---|---|
| [`sim/src/engine.js`](sim/src/engine.js) | Engine v2: advisory replay, five allocators, compression, minute-by-minute physics, passengers and rebooking. Runs in Node and the browser |
| [`sim/src/params.js`](sim/src/params.js) | Every rule value, tagged [H] hard data, [E] estimate or [C] calibrated, plus both scenarios |
| [`sim/core/analysis.js`](sim/core/analysis.js) | Calibration, base runs, Monte Carlo, counterfactuals, validation, sensitivity, compact export |
| [`sim/core/real_data.js`](sim/core/real_data.js) | T-100 seats and DB1B connection shares |
| [`sim/core/case_from_rows.js`](sim/core/case_from_rows.js) | Builds a case from raw BTS on-time rows (JavaScript twin of `scripts/build_case.py`) |
| [`sim/run_study.js`](sim/run_study.js) | Runs everything for one case in Node and writes `data/build/results.json` |
| [`sim/tools/test_mechanics.js`](sim/tools/test_mechanics.js) | 12 mechanics checks: ground stop, revision, diversions, unique slots, rebooking |
| [`sim/tools/browser_extract.js`](sim/tools/browser_extract.js) | The in-browser BTS jobs that produced the storm case |
| [`sim/dist/index.html`](sim/dist/index.html) | Interactive page (fog case; the storm flights stayed in the browser) |
| [`scripts/`](scripts/) | Case builder for downloaded BTS files; report figures |
| [`data/build/results.json`](data/build/results.json) | Storm results (format described in its `note`) |
| [`data/build/results_fog2023_v2.json`](data/build/results_fog2023_v2.json) | Study 1's day rerun on engine v2 |
| [`report/`](report/) | Report (PDF, Word) and its build script |
| [`journal.tsv`](journal.tsv) | Work log |

## Reproduce

```bash
npm install && pip install -r requirements.txt      # from the repository root
cd studies/StormDay2024
node sim/tools/test_mechanics.js                    # 12 checks

# Fog day on engine v2 (data in the repository)
node sim/run_study.js fog2023 ../FogDay2023/data/build/case.json --mc 30 --no-calibrate --out /tmp/fog-v2

# Storm day: filter the Nov 2024 on-time file to data/raw/sfo_ontime_20241120_22.csv
# (the rule is onTime() in sim/tools/browser_extract.js), then
python3 scripts/build_case.py                       # -> data/build/case.json
node sim/run_study.js storm2024 data/build/case.json \
  --t100 T_T100D_SEGMENT_US_CARRIER_ONLY.csv \
  --db1b Origin_and_Destination_Survey_DB1BMarket_2024_4.csv --mc 100

python3 scripts/figures.py && node report/build_report.js   # figures and report from results.json
python3 sim/build_page.py                           # interactive page -> sim/dist/
```

The fog rerun reproduces `results_fog2023_v2.json` exactly. The browser pipeline that produced the storm results uses the same modules; its calibration and real-data steps were checked against this code.

## Known limits

- One day at one airport.
- Itineraries are modelled from quarterly ticket shares; international connections are missing.
- Airline swaps are simplified (each airline minimises its own expected cost). Cancellations are replayed, not decided by the model; in reality the longest holds would likely be cancelled.
- Calibration is a local search, so the start point matters; it is recorded in `params.js`.
- Departure delays at SFO are about 14 min too low and diversions too rare.
- Single flights scatter by about 80 min against reality; flight stories are illustrative.

Full source list: Section 14 of the report.
