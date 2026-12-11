# Process log: SFO ground delay program slot allocation study

A running record of how this project was built: the decisions, the dead ends, and why things are the way they are. Newest entries at the bottom of each section.

---

## 1. Where the idea came from

- Started from Shu's ECE 470 path planning demo (UR3e) and a wish to build something in planning for transport.
- Narrowed from road traffic to air traffic, then to the planning side of air traffic control rather than the technology side.
- Research path in conversation, in order:
  1. What ATC struggled with in 2026: staffing and capacity, delays rationed through flow programs.
  2. The ATC positions (clearance, ground, local, TRACON, center) and where overload shows up (radar facilities).
  3. Delay by facility and cause: weather is about 75% of FAA-attributed delay minutes (FAA OPSNET, June 2017 to May 2023).
  4. Weather broken down by scenario: most weather delay is capacity reduction (wind, low ceilings), not full shutdown. NASA Ames GDP study: about 90% of SFO GDPs are low ceilings, and GDPs run on average 1 to 4 hours longer than the weather needed.
  5. The toolbox: GDPs, ground stops, AFPs, reroutes, miles-in-trail, metering.
  6. A worked thought experiment (storm crossing Chicago) showed the core issue: slots are rationed by schedule order (ration by schedule), not by who is hurt most by waiting.
- Shu proposed his own priority ranking:
  1. Special flights (medical, military, high-profile groups like pro sports teams)
  2. Connections at risk and downstream knock-on, tied
  3. Passengers on board
  4. Fallback: today's first-scheduled order

## 2. Scope decisions (agreed with Shu)

| Question | Decision |
|---|---|
| Strict tiers or weighted score | Weighted score |
| Output | Real case with detailed data for the simulation, an interactive simulation, a polished Word research report, and this log |
| Which day | A common type of event, Claude to pick |
| Scope | Every flight into and out of one airport across the whole weather event with margin, plus effects at the origin airports (gate holds) and downstream (late aircraft) |
| Missing data (loads, connections, special passengers) | Estimate, backed by researched data, clearly flagged |
| Metrics | Passenger-minutes of delay, missed connections, dollar cost |
| Airline mix | One airline at roughly 40 to 50% of traffic, the rest spread across many airlines |
| Simulation | Whatever is most presentable: an interactive web page. Rules, physics and scoring written as explicit, configurable models, not hard-coded numbers |

## 3. Choosing the case

- **Airport: San Francisco (SFO).** United carries 44.9% of SFO passengers (DWU Consulting, CY2025), the rest spread across Alaska, SkyWest, Delta, American (each about 7%), Southwest, Frontier, JetBlue and many international carriers. Matches the 40 to 50% brief.
- **Event type: marine stratus ground delay program.** The most common GDP type at the airport with the most GDPs. Stratus below 3,500 ft stops side-by-side approaches to 28L/28R (750 ft apart) and roughly halves arrival capacity.
- **Why not 2026:** SFO lost its side-by-side visual approach waiver on 30 Mar 2026 (cap dropped to 36/hr even in clear weather) and Runway 1R was closed for repaving until Oct 2026. Any 2026 day is atypical. Chose a pre-2026 day.
- **First candidate found:** 14 Oct 2024 (ADVZY 028), a short low-ceilings GDP, 16:00Z to 18:59Z, avg delay 30.
- **Chosen day: Tuesday 26 Sep 2023.** Fully reconstructed from the FAA ATCSCC advisory database:

| Time (PDT) | Time (Z) | Advisory | Event |
|---|---|---|---|
| 05:46 | 12:46 | ADVZY 035 | Proposed GDP: arrivals 08:30 to 10:59, rate 36, avg delay 37, max 88, scope 1625 nm + CYEG/CYVR/CYYC, UDP |
| 05:58 | 12:58 | ADVZY 036 | GDP issued: arrivals 08:30 to 11:59 (one hour longer than proposed), rate 36, avg 41, max 104, scope 1000 nm + CYVR/CYYC, UDP. Comments: ARR 28L/28R DEP 1L/1R, MED POP-UPS, TIME +45 |
| 10:43 | 17:43 | ADVZY 062 | National operations plan: SFO GDP still active until 11:59 |
| 11:13 | 18:13 | ADVZY 069 | GDP cancelled, 46 minutes before planned end |

- **Weather (KSFO METARs, Iowa Environmental Mesonet):** ceilings 1,500 to 3,000 ft overnight, light rain around 06:00, BKN015 at 07:56, SCT009 08:56, BKN013 09:56, SCT013 10:56 (no ceiling), FEW only from 11:56. Stratus effectively broke between about 10:00 and 11:00. Afternoon clear with westerly winds 17 to 22 kt, gusting 29.
- Observation worth testing: proposal was 08:30 to 11:00, the issued program went to 12:00, the weather broke near 10:30 to 11:00, the cancel came at 11:13. Consistent with MIT Lincoln Lab's finding that SFO stratus GDPs are planned conservatively.

## 4. Data access

- The flight-level source is the BTS On-Time Reporting Carrier On-Time Performance file (every flight by the large US carriers, with tail number and scheduled and actual times) and the BTS T-100 Segment file (seats and passengers by carrier, route and month).
- The workspace network blocks transtats.bts.gov. Asked Shu to allow the domain or attach the September 2023 file.
- The FAA advisory database and IEM METAR archive were readable through the web reader, which is how the timeline above was built.
