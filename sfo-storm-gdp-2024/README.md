# SFO storm day, 21 November 2024

A flight-by-flight replay of the worst day of the November 2024 bomb cyclone at San Francisco, under five arrival-slot rules, on a rebuilt and much more realistic engine (v2).

> **Status (11 Dec 2026):** done. Storm-day results are in `data/build/results.json` and the report `report/Who Lands First in a Storm - SFO 21 Nov 2024.docx`. They use real BTS seats (T-100, Nov 2024) and real ticket connections (DB1B, Q4 2024). All BTS data was downloaded and processed inside a browser on Shu's laptop. Only results came back; no files were saved there.

## Storm-day results (100 simulated days, change against today's practice)

| | Passenger-hours | Missed connections | Stranded overnight | Days better |
|---|---|---|---|---|
| Schedule order only | +18,310 (+14,088 to +21,965) | −130 | +3 | 0% |
| **Shu's weighted** | **−12,379 (−16,440 to −9,108), −4.9%** | −134 | −78 | 100% |
| Shu + 60-min cap | −10,382 (−14,083 to −7,222) | −83 | −18 | 100% |
| Cost-optimal | −26,215 (−30,146 to −22,354) | +40 | −54 | 100% |

Catch: the aging term stops growing after 2 h, so in a 17-hour program small regional flights get starved. Alaska's held flights wait 192 min on average instead of 65, and its passengers' delay roughly doubles. The cap more than halves that loss and keeps 84% of the saving.

## Why this day

| | Fog day (v1 study) | Storm day |
|---|---|---|
| Date | Tue 26 Sep 2023 | Thu 21 Nov 2024, week before Thanksgiving |
| Cause | Marine stratus, one landing stream | Atmospheric river and southeast gales, arrivals on runway 19 |
| Program | 36/h, 08:30 to 11:13 | 28/h, 07:00 to 23:51; cut to 22/h on a single runway; revised three times |
| Ground stop | none | 18:43 to 20:15, every departure to SFO from the western centres |
| Average assigned delay | 41 min (as issued) | 172 min (as issued), 205 min after the re-issue |
| Worst assigned delay | 104 min | 1,118 min (as revised) |

Same airport, same airline mix (United around 45%, the rest spread across many airlines), so the two days compare directly.

## The FAA timeline (ATCSCC advisories, times PST)

| Time | Advisory | Event |
|---|---|---|
| 20 Nov 18:13 | 009 | Previous day's program revised: 28/h, average 184, max 909; cancelled 22:48 |
| 05:20 | 025 | Program issued: arrivals 07:00 to 23:59, 28/h (48 in the last hour), average 172, max 309. ARR 19L/R, DEP 10L/R. Exempt by status |
| 12:50 | 074 | Proposed extension; anticipated average 193, max 1,118 |
| 13:22 | 077 | Revision: 22/h from 14:00 then 28/h; AAR 19L only, DEP 10R; average 178, max 1,118 |
| 18:35 | 013 (22 Nov) | Airborne holding up to 30 min, compacted demand |
| 18:53 | 014 | Ground stop 18:43 to 20:15, first tier ZLA ZLC ZOA ZSE |
| 19:34 | 017 | Program re-issued 18:00 to 23:59 at 28/h; ground stop cancelled; average 205, max 971 |
| 23:51 | 025 (22 Nov) | Program cancelled |

Weather (KSFO METARs, Iowa Environmental Mesonet): winds 140 to 180° at 9 to 19 kt all day, gusts to 31 kt and a 35 kt peak at 13:05, rain on and off, ceilings 1,100 to 3,300 ft, visibility down to 2½ miles.

## What v2 changes, and why it is more realistic

| v1 (fog study) | v2 |
|---|---|
| Program planned once, from schedule | Every advisory replayed at its real time: issue, revisions, ground stop, re-issue, cancellation. Each re-plans only flights not yet airborne, from what was known then |
| Cancelled flights simply absent | Cancellations become known about 2 h before departure; until then they hold their slots. Compression every 30 min moves flights up into freed slots and never moves anyone later |
| Today's rule = pure ration by schedule | **Today's practice = ration by schedule + airline slot substitution + compression.** Airlines already reorder their own flights inside their own slots, so this is the fair baseline |
| — | **Shu + fairness cap**: weighted, but no flight more than 60 min (adjustable) behind its today-slot |
| Wheels-off exactly at EDCT | EDCT compliance window: wheels-off anywhere in EDCT ±5 min |
| Fixed runway rate | Realised rate per runway configuration, calibrated to the real hourly landings, varying every 15 min in Monte Carlo runs |
| Unlimited airborne holding | Fuel limit: after 50 min holding a flight diverts, refuels, comes back 95 min later |
| Misconnect = next flight + fixed penalty | Missed-connection and cancelled-flight passengers rebooked only onto **real empty seats** on later same-airline flights, earliest disrupted first; otherwise stranded overnight |
| Connection shares guessed per airline | Ticket-based shares by origin and destination from DB1B, Q4 2024, when loaded |
| One deterministic run | 40 versions of the day with common random numbers; every result is a mean with a 5 to 95% range, plus the share of days each rule wins |
| Mean delay check | Validation on hourly wheels-on counts, delay percentiles, held flights' departure delay, diversions |

## What the v2 engine already shows on the fog day

Rerunning the 2023 fog day on v2 (30 simulated days, against today's practice):

| | Schedule order | Shu's weighted | Shu + cap | Cost-optimal |
|---|---|---|---|---|
| Passenger-hours vs today | +376 (+115 to +651) | −106 (−331 to +83) | −106 | −197 (−330 to −2) |
| Days better than today | 0% | 83% | 83% | 97% |

**Shu's gain shrinks once airline swaps are modelled:** v1 compared against pure schedule order and found 580 passenger-hours saved. Against today's real practice the gain is about 100, and it is not significant on every day. Airline substitution already captures most of what the weighted rule offers on a short, mild program. The storm day is the real test: 17 hours of program, a revision and a ground stop give a cross-airline queue far more room to matter.

## Layout

| Path | What it is |
|---|---|
| `sim/src/engine.js` | Engine v2: preparation, five allocators, planning events, compression, minute-by-minute physics, passengers and rebooking |
| `sim/src/params.js` | Every rule value, each tagged [H] hard data, [E] estimate or [C] calibrated, plus both scenarios (fog 2023, storm 2024) with their advisory timelines |
| `sim/src/page.html` | Interactive page template (both cases, five rules, Monte Carlo and validation panels) |
| `sim/analyze.js` | Base runs, Monte Carlo, counterfactuals, validation, sensitivity -> `data/build/results.json` |
| `sim/calibrate.js` | Fits realised runway rates and background traffic to the real day -> `data/build/calibration.json` |
| `sim/build_page.py` | Builds `sim/dist/index.html` and `sim/dist/case_*.json` |
| `sim/tools/test_mechanics.js` | 12 mechanics checks: ground stop, revision, diversions, common random numbers, unique slots, seat-limited rebooking |
| `sim/tools/browser_extract.js` | In-browser download and filter jobs for BTS files (the workspace cannot reach transtats.bts.gov) |
| `scripts/build_case.py` | BTS on-time, T-100, DB1B and METAR -> `data/build/case.json` |
| `data/raw/` | KSFO METARs for 20 to 22 Nov 2024; BTS files once transferred |

## Run it

```bash
python3 scripts/build_case.py                     # raw files -> data/build/case.json
node sim/calibrate.js                             # realised rates and background traffic
node sim/analyze.js storm2024 data/build/case.json data/build/results.json 40
node sim/tools/test_mechanics.js                  # mechanics checks
(cd sim/tools && npm install) && python3 sim/build_page.py
cd sim/dist && python3 -m http.server             # open http://localhost:8000
```

## Known limits

- Passenger itineraries are estimated: loads from route averages and connections from ticket samples, not real bookings.
- Crews are not modelled; airlines' own cancellations are replayed as they happened, not decided by the model.
- Airline substitution is modelled as each airline minimising its own expected cost inside its slots; real dispatchers also weigh crews, gates and aircraft swaps.
- First-tier ground stop scope uses approximate centre boundaries.
- Background traffic (foreign carriers, cargo, general aviation) is calibrated, not observed.

## Sources

- FAA ATCSCC advisories database, 20 to 22 Nov 2024 (ADVZY 009, 015, 025, 074, 077 on 21 Nov; 013, 014, 015, 017, 019, 025 on 22 Nov Z)
- Iowa Environmental Mesonet, KSFO METAR archive
- BTS TranStats: On-Time Reporting (Marketing Carrier) Nov 2024; T-100 Segment; DB1B Market Q4 2024
- FAA SFO airport rate table (19L in-trail with 10L/10R departures 28/h); fly.sfo.gov on the Southeast Plan
- NBAA and FAA: EDCT compliance ±5 min; FAA Order JO 7210.3 on UDP, compression and slot credit substitution
- Xiong and Hansen (2013) on airline cancellation behaviour in ground delay programs
- IATA, November 2024: US domestic load factor 83.5%
