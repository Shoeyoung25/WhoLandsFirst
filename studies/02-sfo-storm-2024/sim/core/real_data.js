/* Real passenger data for a case: seats and load factors from BTS T-100, and
   ticket-based connection shares from BTS DB1B. Pure functions, so the same
   code runs in Node (sim/run_study.js, on downloaded files) and in the browser
   (sim/tools/browser_extract.js, on files fetched into page memory).

   T-100 Domestic Segment (US carriers): fields DEPARTURES_PERFORMED, SEATS,
   PASSENGERS, UNIQUE_CARRIER, ORIGIN, DEST for one month.

   DB1B Market: fields AirportGroup (e.g. "RDD:SFO:DEN"), TkCarrierGroup,
   TkCarrier, Passengers for one quarter (a 10% sample of tickets). */
(function (root) {
  "use strict";
  const unq = s => s.replace(/"/g, "").trim();

  /* ---- T-100 ---- */
  // CSV text -> { "CAR|ORG|DST": [departures, seats, passengers] }
  function t100Aggregate(text) {
    const lines = text.trim().split("\n"), hdr = lines[0].split(",").map(unq);
    const iD = hdr.indexOf("DEPARTURES_PERFORMED"), iS = hdr.indexOf("SEATS"), iP = hdr.indexOf("PASSENGERS"),
      iC = hdr.indexOf("UNIQUE_CARRIER"), iO = hdr.indexOf("ORIGIN"), iT = hdr.indexOf("DEST");
    const agg = {};
    for (const l of lines.slice(1)) {
      const r = l.split(",").map(unq), k = r[iC] + "|" + r[iO] + "|" + r[iT];
      const a = agg[k] || (agg[k] = [0, 0, 0]);
      a[0] += +r[iD] || 0; a[1] += +r[iS] || 0; a[2] += +r[iP] || 0;
    }
    return agg;
  }
  // Sets f.seats and f.lf on every leg whose route is in T-100 (operating carrier first,
  // then marketing carrier); other legs fall back to the engine's defaults.
  function applySeats(C, agg, opt) {
    opt = Object.assign({ minDepartures: 3, lfFallback: 0.835 }, opt || {});
    let hit = 0;
    for (const f of C.flights) {
      const a = agg[f.op + "|" + f.org + "|" + f.dst] || agg[f.mkt + "|" + f.org + "|" + f.dst];
      if (a && a[0] >= opt.minDepartures && a[1] > 0) { f.seats = Math.round(a[1] / a[0]); f.lf = Math.min(1, +(a[2] / a[1]).toFixed(3)); f.seat_src = "T-100"; hit++; }
      else { delete f.seats; f.lf = opt.lfFallback; f.seat_src = null; }
    }
    const core = C.flights.filter(f => f.core && f.seats);
    const seats = core.reduce((s, f) => s + f.seats, 0);
    return { matchedLegs: hit, legs: C.flights.length, coreLF: +(core.reduce((s, f) => s + f.lf * f.seats, 0) / seats).toFixed(3), coreSeatsMean: +(seats / core.length).toFixed(1) };
  }

  /* ---- DB1B ---- */
  // Streaming accumulator: feed every CSV line (header first). For each market with the hub
  // in the middle of its airport group, adds passengers to
  //   seg["CARIN,ORG"]                 passengers flying ORG -> hub
  //   conn["CARIN,CAROUT,ORG,DST"]     passengers connecting ORG -> hub -> DST
  // where CARIN/CAROUT are the ticketing carriers of the legs into and out of the hub.
  function db1bAccumulator(hub) {
    const S = { conn: {}, seg: {}, rows: 0, hubRows: 0 };
    let hdr = null, iG, iTk, iTkG, iP;
    S.line = function (line) {
      if (!hdr) { hdr = line.split(",").map(unq); iG = hdr.indexOf("AirportGroup"); iTk = hdr.indexOf("TkCarrier"); iTkG = hdr.indexOf("TkCarrierGroup"); iP = hdr.indexOf("Passengers"); return; }
      S.rows++;
      if (line.indexOf(hub) < 0) return;
      const r = line.split(",");
      const g = unq(r[iG]).split(":"), k = g.indexOf(hub);
      if (k < 1) return;
      S.hubRows++;
      const pax = +r[iP] || 0, tg = unq(r[iTkG]).split(":");
      const carIn = tg[k - 1] || unq(r[iTk]);
      const ks = carIn + "," + g[k - 1]; S.seg[ks] = (S.seg[ks] || 0) + pax;
      if (k < g.length - 1) { const kc = carIn + "," + (tg[k] || carIn) + "," + g[k - 1] + "," + g[k + 1]; S.conn[kc] = (S.conn[kc] || 0) + pax; }
    };
    return S;
  }
  // Connection shares by airline family: odFlows[fam][org][dst] = share of the family's
  // ORG -> hub passengers who continue to DST on the same family. Origins with fewer than
  // minSeg sampled passengers in the quarter are left to the engine's default shares.
  function odFlowsFrom(conn, seg, families, opt) {
    opt = Object.assign({ minSeg: 50 }, opt || {});
    const fam = c => families[c] || c;
    const segF = {}, connF = {}; let same = 0, cross = 0;
    for (const [k, v] of Object.entries(seg)) { const [c, o] = k.split(","); const key = fam(c) + "," + o; segF[key] = (segF[key] || 0) + v; }
    for (const [k, v] of Object.entries(conn)) {
      const [ci, co, o, d] = k.split(",");
      if (fam(ci) !== fam(co)) { cross += v; continue; }
      same += v; const key = fam(ci) + "," + o + "," + d; connF[key] = (connF[key] || 0) + v;
    }
    const od = {}; let entries = 0;
    for (const [k, v] of Object.entries(connF)) {
      const [f, o, d] = k.split(","), s = segF[f + "," + o];
      if (!s || s < opt.minSeg) continue;
      ((od[f] = od[f] || {})[o] = od[f][o] || {})[d] = +(v / s).toFixed(4); entries++;
    }
    const tot = {};
    for (const [k, s] of Object.entries(segF)) { const f = k.split(",")[0]; (tot[f] = tot[f] || [0, 0])[0] += s; }
    for (const [k, v] of Object.entries(connF)) { const f = k.split(",")[0]; if (tot[f]) tot[f][1] += v; }
    const connShareByFamily = Object.fromEntries(Object.entries(tot).filter(([f, x]) => x[0] > 2000 && f !== "--").map(([f, x]) => [f, +(x[1] / x[0]).toFixed(3)]));
    return { odFlows: od, summary: { odEntries: entries, connShareByFamily, crossAirlineShareOfConnections: +(cross / (same + cross)).toFixed(3) } };
  }

  const API = { t100Aggregate, applySeats, db1bAccumulator, odFlowsFrom };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPRealData = API;
})(typeof window !== "undefined" ? window : globalThis);
