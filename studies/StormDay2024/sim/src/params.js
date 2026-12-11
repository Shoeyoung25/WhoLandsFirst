/* =====================================================================
   Parameters and scenarios for engine v2. Every number carries its
   source: [H] hard data from a cited source, [E] estimate, [C] calibrated
   to the observed day. The engine reads only these objects.

   Time base for each scenario: minutes after 00:00 local time on the
   case day (PDT for the fog day, PST for the storm day).
   ===================================================================== */
(function (root) {
  "use strict";
  const hm = (h, m) => h * 60 + m;

  /* ---------- rules shared by every case ---------- */
  const PARAMS = {
    taxi: { outNominal: 15, inNominal: 7, outCap: 45, inCap: 30 },          // [E] flights' own BTS taxi times used where present
    exogenous: { useReportedCarrierDelay: true },                            // [H] BTS carrier and security delay minutes
    classes: { regionalMaxSeats: 90, widebodyMinSeats: 220 },
    minTurn: { regional: 30, narrowbody: 40, widebody: 75 },                 // [E] typical minimum turn times
    seatsByOperator: { UA: 166, OO: 70, AS: 165, DL: 180, AA: 172, WN: 160, B6: 162, F9: 186, NK: 182, HA: 220, QX: 76, YX: 76, MQ: 65, _default: 150 }, // [E] fallback when T-100 is missing
    loadFactor: { _default: 0.82 },                                          // [E] used only when a route has no T-100 value
    families: { OO: "UA", QX: "AS", YX: "UA", MQ: "AA", G7: "UA", ZW: "UA", PT: "AA", OH: "AA", "9E": "DL" },
    connections: {
      share: { UA: 0.33, AS: 0.08, DL: 0.07, AA: 0.07, _default: 0.05 },     // [E] DWU Consulting ranges; replaced by DB1B flows when present
      odScale: 1,
      mctSellMin: 35,                 // [H] United domestic minimum connect time at SFO
      misconnectBelowMin: 15,         // [H] Barnhart, Fearing & Vaze: missed when under 15 min remain
      maxConnectMin: 240,             // [E]
      layoverDecayMin: 90,            // [E]
      planningMisconnectMin: 240,     // [E] delay a planner expects for a missed connection when costing slots
    },
    rebooking: {
      sellableShare: 1.0,             // [E] seats that can be resold on later flights (1.0 = every empty seat)
      handlingMin: 20,                // [E] extra time to rebook, walk to the new gate
      nextMorningMin: hm(8, 0),       // [E] stranded passengers fly next morning, arriving about 08:00 plus their trip
      overnightMinDelayMin: 600,      // [E] floor on an overnight delay
    },
    weighted: {
      weights: { special: 3.0, connections: 1.0, downstream: 1.0, passengers: 0.6, schedule: 0.3 },
      tightnessTauMin: 60,
      agingHorizonMin: 120,
      fairnessCapMin: 60,             // wcap scheme: never more than 60 min past current-practice slot
    },
    today: { substitution: true },
    airline: { cancelLeadMin: 120 },  // [E] cancellations become known about 2 h before departure
    gdp: { edctWindowMin: 5, releaseResponseMin: 15 },                       // [H] EDCT compliance -5/+5 min (FAA, NBAA); [E] response
    runway: { burst: 2 },             // [E]
    diversion: { maxHoldMin: 50, groundMin: 75, returnFlightMin: 20 },       // [E] fuel for about 50 min of holding; refuel at OAK/SJC
    noise: { eteCV: 0.04, taxiSdMin: 3, capacityCV: 0.08 },                  // [E] Monte Carlo spreads
    costs: {
      paxValuePerHour: 60.5,          // [E] FAA/DOT $47.10/h (2015$) moved to 2023$
      airlineAirbornePerMin: { regional: 51, narrowbody: 85, widebody: 175 }, // [H] FAA variable cost per block hour / 60
      airlineGroundPerMin: { regional: 25, narrowbody: 43, widebody: 88 },    // [E] 0.5 x airborne
      misconnectPerPax: 50,           // [E] rebooking handling and vouchers
      overnightPerPax: 150,           // [E] hotel and meal vouchers for a stranded passenger
      diversionPerFlight: 15000,      // [E] fuel, fees, crew time of a diversion and return
    },
  };

  /* ---------- fog day, Tue 26 Sep 2023 (the v1 study, rerun on v2) ---------- */
  const FOG_OBS = [
    [hm(0, 56), 4200], [hm(1, 56), 2800], [hm(2, 56), 2200], [hm(3, 56), 2400], [hm(4, 56), 2200], [hm(5, 56), 1700],
    [hm(6, 56), 1700], [hm(7, 56), 1500], [hm(8, 56), 99999], [hm(9, 56), 1300], [hm(10, 56), 99999], [hm(11, 56), 99999],
    [hm(12, 56), 99999], [hm(13, 56), 99999], [hm(16, 56), 99999], [hm(23, 56), 99999]].map(([t, ceiling]) => ({ t, ceiling }));
  // v1 stratus rule: one landing stream below 3,500 ft, clearing confirmed by the next report, 15 min to reconfigure
  function stratusProfile(obs, ceilFt, paired, single, lag) {
    const at = t => {
      let st = null, stT = -Infinity;
      obs.forEach((o, i) => {
        const ok = o.ceiling >= ceilFt, conf = ok && (i === obs.length - 1 || obs[i + 1].ceiling >= ceilFt);
        const tt = conf ? o.t + lag : o.t;
        if (tt <= t && tt >= stT) { st = conf; stT = tt; }
      });
      return st == null ? true : st;
    };
    const prof = []; let last = null;
    for (let t = 0; t <= 30 * 60; t++) { const r = at(t) ? paired : single; if (r !== last) { prof.push({ from: t, rate: r, config: r === paired ? "28L/28R paired" : "single stream" }); last = r; } }
    return prof;
  }
  const FOG = {
    id: "fog2023", hub: "SFO", day: "2023-09-26", tz: "PDT",
    weather: { obs: FOG_OBS },
    capacity: {
      arrival: stratusProfile(FOG_OBS, 3500, 54, 36, 15),   // [H] rates; [E] clearing rule
      departure: [{ from: 0, rate: 42 }],                    // [E]
    },
    tmi: [
      { t: hm(5, 58), type: "gdp", label: "ADVZY 036 issued", start: hm(8, 30), end: hm(11, 59), rates: [{ from: 0, rate: 36 }], postRate: 54,
        scopeNm: 1000, include: ["YVR", "YYC"], exempt: "time", exemptWithinMin: 45 },
      { t: hm(11, 13), type: "cnx", label: "ADVZY 069 cancelled" },
    ],
    compression: { everyMin: 30, from: hm(6, 30), to: hm(11, 0) },
    planning: { minLeadMin: 15, frozenMin: 20, slotHorizonAfterMin: 240 },
    background: { arrivalsPerHour: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 6, 3])) },   // [C] v1 calibration
    eteDisturbed: { from: hm(5, 0), to: hm(13, 0) },
    sim: { startMin: 0, endMin: hm(30, 0) },
    window: { from: hm(5, 0), to: hm(16, 0) },
  };

  /* ---------- storm day, Thu 21 Nov 2024 ---------- */
  // FAA ATCSCC advisories, 21-22 Nov 2024 (times converted Z -> PST, -8 h)
  const STORM = {
    id: "storm2024", hub: "SFO", day: "2024-11-21", tz: "PST",
    weather: { obs: [] },                                   // filled from data/raw/ksfo_metar_20241120_22.csv by the case build
    capacity: {
      // [H] runway configuration from the advisories: ARR 19L/R DEP 10L/R, then ARR 19L only from the 13:22 revision.
      // [H] FAA SFO rate table: 19L in-trail arrivals with 10L/10R departures 28/h in all weather; 19L alone 25-28.
      // [C] realised rates to be calibrated to BTS wheels-on counts once the flight data is in.
      arrival: [
        { from: 0, rate: 28, config: "ARR 19L/R, DEP 10L/R" },
        { from: hm(14, 0), rate: 22, config: "ARR 19L only, DEP 10R" },
        { from: hm(18, 0), rate: 20, config: "ARR 19L, compacted demand, holding to 30 min" },
        { from: hm(20, 15), rate: 28, config: "ARR 19L/R, DEP 10L/R" },
      ],
      departure: [{ from: 0, rate: 30 }],                   // [E] 10L/10R departures crossing 19L
    },
    tmi: [
      { t: hm(5, 20), type: "gdp", label: "ADVZY 025 program issued", start: hm(7, 0), end: hm(23, 59),
        rates: [{ from: 0, rate: 28 }, { from: hm(23, 0), rate: 48 }], postRate: 48,
        include: ["YEG", "YVR", "YYC"], exempt: "status" },                                   // avg 172, max 309
      { t: hm(13, 22), type: "gdp", label: "ADVZY 077 revision: 22/h at 14:00, single runway", start: hm(7, 0), end: hm(23, 59),
        rates: [{ from: 0, rate: 28 }, { from: hm(14, 0), rate: 22 }, { from: hm(15, 0), rate: 28 }], postRate: 28,
        include: ["YEG", "YVR", "YYC", "YTZ", "YYZ", "YOW", "YUL", "YQB", "YHZ", "YLW", "YYJ"], exempt: "status" },   // avg 178, max 1118
      { t: hm(18, 53), type: "gs", label: "ADVZY 014 ground stop 18:43 to 20:15, first tier", start: hm(18, 43), end: hm(20, 15), centers: ["ZLA", "ZLC", "ZOA", "ZSE"] },
      { t: hm(19, 34), type: "gdp", label: "ADVZY 017 program re-issued, ground stop cancelled", start: hm(7, 0), end: hm(23, 59),
        rates: [{ from: 0, rate: 28 }], postRate: 28, include: ["YEG", "YVR", "YYC"], exempt: "status" },   // avg 205, max 971
      { t: hm(23, 51), type: "cnx", label: "ADVZY 025 (22 Nov) program cancelled" },
    ],
    compression: { everyMin: 30, from: hm(6, 0), to: hm(23, 30) },
    planning: { minLeadMin: 15, frozenMin: 20, slotHorizonAfterMin: 300 },
    background: { arrivalsPerHour: Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i + 6, 3])) },  // [C] replaced by calibration
    // [C] start point of the final calibration (the result of a first fit on landings and arrival delay only).
    // The search is local; from the advised rates it stops at a much worse fit (loss 236 against 38).
    calibrationStart: { rates: [26, 25, 28, 27], bg: 7 },
    eteDisturbed: { from: hm(5, 0), to: hm(26, 0) },
    sim: { startMin: 0, endMin: hm(34, 0) },
    window: { from: hm(5, 0), to: hm(26, 0) },
  };

  const SCENARIOS = { fog2023: FOG, storm2024: STORM };
  const API = { PARAMS, SCENARIOS, hm };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPParams = API;
})(typeof window !== "undefined" ? window : globalThis);
