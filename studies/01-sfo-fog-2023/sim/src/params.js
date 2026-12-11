/* =====================================================================
   Parameters, weather and the GDP as issued. Every number carries its
   source: [H] hard data from a cited source, [E] estimate or derived.
   The engine reads only this object; nothing is hard-coded in it.
   ===================================================================== */
(function (root) {
  "use strict";
  const hm = (h, m) => h * 60 + m;          // clock time -> minutes after 00:00 PDT

  const WEATHER = {
    station: "KSFO",
    source: "[H] Iowa Environmental Mesonet ASOS archive, METARs for 2023-09-26",
    // ceiling = lowest BKN/OVC layer in ft; 99999 = no ceiling
    obs: [
      { t: hm(0, 56),  ceiling: 4200,  raw: "FEW024 BKN042 BKN055" },
      { t: hm(1, 56),  ceiling: 2800,  raw: "FEW022 BKN028 BKN055" },
      { t: hm(2, 56),  ceiling: 2200,  raw: "FEW006 BKN022 OVC030" },
      { t: hm(3, 56),  ceiling: 2400,  raw: "FEW006 SCT014 OVC024" },
      { t: hm(4, 56),  ceiling: 2200,  raw: "FEW008 BKN022 BKN030" },
      { t: hm(5, 56),  ceiling: 1700,  raw: "5SM -RA BR FEW008 BKN017 OVC022" },
      { t: hm(6, 56),  ceiling: 1700,  raw: "SCT005 OVC017" },
      { t: hm(7, 56),  ceiling: 1500,  raw: "FEW005 BKN015" },
      { t: hm(8, 56),  ceiling: 99999, raw: "FEW005 SCT009" },
      { t: hm(9, 56),  ceiling: 1300,  raw: "FEW006 BKN013" },
      { t: hm(10, 56), ceiling: 99999, raw: "FEW006 SCT013" },
      { t: hm(11, 56), ceiling: 99999, raw: "FEW006 FEW014" },
      { t: hm(12, 56), ceiling: 99999, raw: "FEW006 FEW015" },
      { t: hm(13, 56), ceiling: 99999, raw: "FEW006 FEW015" },
      { t: hm(16, 56), ceiling: 99999, raw: "FEW008 FEW024" },
      { t: hm(23, 56), ceiling: 99999, raw: "CLR" },
    ],
  };

  const PARAMS = {
    capacity: {
      // Stratus below 3,500 ft stops side-by-side approaches to 28L/28R
      pairedApproachCeilingFt: 3500,   // [H] MIT Lincoln Lab (Clark 2009); FAA SFO capacity profile VFR minimum
      aarPaired: 54,                   // [H] pre-2026 SFO peak clear-weather arrival rate (Travelers Today, Aug 2026)
      aarSingleStream: 36,             // [H] program rate in ADVZY 036, the rate traffic managers expected
      adr: 42,                         // [E] departures 1L/1R: FAA capacity profile 78 ops/hr in-trail minus 36 arrivals
      burst: 2,                        // [E] runway can catch up at most 2 aircraft of unused capacity
      clearRequiresNextObClear: true,  // [E] a break in the deck counts only if the next METAR is also clear
      clearTransitionLagMin: 15,       // [E] time to reconfigure to paired approaches after clearing
    },
    gdp: {
      issueAt: hm(5, 58),              // [H] ADVZY 036 signed 12:58Z
      start: hm(8, 30), end: hm(11, 59), // [H] arrivals estimated 1530Z-1859Z
      programRate: 36,                 // [H] ADVZY 036
      postProgramRate: 54,             // [E] planners expected paired approaches after the program
      slotHorizonAfterMin: 240,        // [E] slots generated past the program end to absorb overflow
      scopeNm: 1000,                   // [H] DEP SCOPE 1000, all contiguous US departures
      includeAirports: ["YVR", "YYC"], // [H] Canadian departure airports included
      exemptDepartingWithinMin: 45,    // [E] reading of the advisory comment "TIME +45": flights departing within 45 min of issue exempt
      cancelAt: hm(11, 13),            // [H] ADVZY 069 GDP CNX 18:13Z
      releaseResponseMin: 15,          // [E] time for a released flight to close doors and push
    },
    taxi: { outNominal: 15, inNominal: 7, outCap: 45, inCap: 30 },    // [E] typical; flights' own BTS taxi times used where available
    ete: { disturbedFrom: hm(5, 0), disturbedTo: hm(13, 0) },          // [E] window whose SFO air times include holding
    exogenous: { useReportedCarrierDelay: true },                      // [H] BTS carrier/security delay fields
    classes: { regionalMaxSeats: 90, widebodyMinSeats: 220 },
    minTurn: { regional: 30, narrowbody: 40, widebody: 75 },           // [E] typical minimum turn times
    seatsByOperator: { UA: 166, OO: 70, AS: 165, DL: 180, AA: 172, WN: 160, B6: 162, F9: 186, NK: 182, HA: 220, QX: 76, YX: 76, MQ: 65, _default: 150 }, // [E] fallback when T-100 route average missing
    loadFactor: { _default: 0.816 },                                   // [H] BTS US domestic load factor Sep 2023 (FRED LOADFACTORD); used only if a route has no T-100 value
    families: { OO: "UA", QX: "AS", YX: "UA", MQ: "AA", G7: "UA", ZW: "UA", PT: "AA", OH: "AA", "9E": "DL" },
    connections: {
      // [E] from DWU Consulting ranges: United domestic connecting 27-40% at SFO; SFO overall about 13%
      share: { UA: 0.33, AS: 0.08, DL: 0.07, AA: 0.07, _default: 0.05 },
      mctSellMin: 35,                  // [H] United dom-dom minimum connect time at SFO (OAG via ExpertFlyer, secondary)
      misconnectBelowMin: 15,          // [H] Barnhart, Fearing & Vaze: misconnect when available connect time < 15 min
      maxConnectMin: 240,              // [E] longest layover modelled
      layoverDecayMin: 90,             // [E] passengers favour shorter layovers
      reaccomSeatPenaltyMin: 30,       // [E] next flight may be full
      reaccomDefaultMin: 320,          // [H] average delay of a disrupted morning passenger, 320.3 min (Barnhart et al., NEXTOR)
    },
    weighted: {
      weights: { special: 3.0, connections: 1.0, downstream: 1.0, passengers: 0.6, schedule: 0.3 },
      tightnessTauMin: 60,
      agingHorizonMin: 120,
    },
    costs: {
      paxValuePerHour: 60.5,          // [E] FAA/DOT all-purpose air $47.10/h (2015$) moved to 2023$ with CPI-U
      // [H] FAA variable operating cost per block hour (YE Jun 2023) / 60 = airborne $/min; [E] at-gate = 0.5x (Westminster ratio)
      airlineAirbornePerMin: { regional: 51, narrowbody: 85, widebody: 175 },
      airlineGroundPerMin: { regional: 25, narrowbody: 43, widebody: 88 },
      misconnectPerPax: 50,           // [E] rebooking handling and meal voucher; no US source found
    },
    // [E] Arrivals not in BTS (foreign and non-reporting carriers, cargo, GA): calibrated so that
    // BTS wheels-on plus background equals 36/h in the saturated hours 09-11 (36-32=4, 36-26=10)
    background: { arrivalsPerHour: { 6: 3, 7: 3, 8: 3, 9: 3, 10: 3, 11: 3, 12: 3, 13: 3, 14: 3, 15: 3, 16: 3, 17: 3, 18: 3, 19: 3, 20: 3, 21: 3, 22: 3 } },
    sim: { startMin: hm(0, 0), endMin: hm(30, 0) },
  };

  const API = { PARAMS, WEATHER, hm };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPParams = API;
})(typeof window !== "undefined" ? window : globalThis);
