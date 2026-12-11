/* Build a case from raw BTS On-Time Marketing Carrier rows (all 119 columns,
   original column order), in JavaScript, so it can run in the browser where the
   data was downloaded. Mirrors scripts/build_case.py.
   airports: { CODE: [lat, lon, tz, country, state, center] }                    */
(function (root) {
  "use strict";
  const C = { day: 3, mkt: 6, fn: 10, op: 15, tail: 18, org: 23, dst: 32, crsDep: 38, depDelay: 40, taxiOut: 45, taxiIn: 48, arrDelay: 51,
    cxl: 56, cxlCode: 57, div: 58, crsElapsed: 59, air: 61, dist: 63, dCar: 65, dWx: 66, dNas: 67, dSec: 68, dLate: 69, addG: 71, divReached: 74, divArrDelay: 76, div1: 78 };
  const fmts = new Map();
  function offsetMs(ms, tz) {
    let f = fmts.get(tz);
    if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }); fmts.set(tz, f); }
    const p = {}; for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - ms;
  }
  function wallToUtc(y, mo, d, h, mi, tz) {
    const naive = Date.UTC(y, mo - 1, d, h, mi); let g = naive;
    for (let k = 0; k < 3; k++) g = naive - offsetMs(g, tz);
    return g;
  }
  const num = v => (v === "" || v == null) ? null : +v;
  const truthy = v => v === "1" || v === "1.00" || v === "1.0";

  function buildCase(rows, airports, metar, o) {
    const [Y, M, D] = o.day.split("-").map(Number);
    const epoch = wallToUtc(Y, M, D, 0, 0, o.tz);
    const toMin = (day, hhmm, ap) => {
      let x = Math.round(+hhmm), d = +day;
      let h = Math.floor(x / 100), mi = x % 100; if (x === 2400) { h = 0; mi = 0; d += 1; }
      return Math.round((wallToUtc(Y, M, d, h, mi, airports[ap][2]) - epoch) / 60000);
    };
    const flights = [];
    for (const r of rows) {
      const org = r[C.org], dst = r[C.dst];
      if (!airports[org] || !airports[dst] || r[C.crsElapsed] === "") continue;
      const s_dep = toMin(r[C.day], r[C.crsDep], org), s_block = Math.round(+r[C.crsElapsed]), s_arr = s_dep + s_block;
      const cxl = truthy(r[C.cxl]), div = truthy(r[C.div]), dd = num(r[C.depDelay]), ad = num(r[C.arrDelay]);
      let a_arr = null;
      if (!cxl && !div && ad != null) a_arr = s_arr + Math.round(ad);
      else if (div && truthy(r[C.divReached]) && num(r[C.divArrDelay]) != null) a_arr = s_arr + Math.round(num(r[C.divArrDelay]));
      const tail = (r[C.tail] || "").trim();
      const f = { mkt: r[C.mkt], op: r[C.op].trim(), fn: r[C.mkt] + r[C.fn], tail: tail || null, org, dst, dist: num(r[C.dist]),
        s_dep, s_arr, s_block, a_dep: cxl || dd == null ? null : s_dep + Math.round(dd), a_arr,
        taxi_out: num(r[C.taxiOut]), taxi_in: num(r[C.taxiIn]), air: div ? null : num(r[C.air]), cxl, cxl_code: r[C.cxlCode] || null, div,
        div_apt: r[C.div1] || null, dly_carrier: num(r[C.dCar]), dly_wx: num(r[C.dWx]), dly_nas: num(r[C.dNas]), dly_security: num(r[C.dSec]), dly_late_ac: num(r[C.dLate]),
        lf: o.lfFallback };
      f.core = (dst === o.hub && s_arr >= o.arrWin[0] && s_arr <= o.arrWin[1]) || (org === o.hub && s_dep >= o.depWin[0] && s_dep <= o.depWin[1]);
      flights.push(f);
    }
    const seen = new Set(), uniq = [];
    for (const f of flights) { const k = f.tail + "|" + f.org + "|" + f.s_dep + "|" + f.op; if (f.tail && seen.has(k)) continue; seen.add(k); uniq.push(f); }
    uniq.sort((a, b) => (a.tail || "~").localeCompare(b.tail || "~") || a.s_dep - b.s_dep);
    uniq.forEach((f, i) => { f.id = i; });
    const byTail = new Map();
    for (const f of uniq) if (f.tail) (byTail.get(f.tail) || byTail.set(f.tail, []).get(f.tail)).push(f);
    let links = 0;
    for (const legs of byTail.values()) for (let i = 0; i + 1 < legs.length; i++) { const a = legs[i], b = legs[i + 1]; if (a.dst === b.org && b.s_dep >= a.s_arr - 5) { a.next = b.id; b.prev = a.id; links++; } }
    const aps = {};
    for (const f of uniq) for (const c of [f.org, f.dst]) if (!aps[c]) { const a = airports[c]; aps[c] = { lat: a[0], lon: a[1], tz: a[2], country: a[3], state: a[4], center: a[5] }; }
    return { day: o.day, hub: o.hub, flights: uniq, airports: aps, weather: metar, stats: { legs: uniq.length, links, aircraft: byTail.size } };
  }
  const API = { buildCase, wallToUtc };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPCaseBuild = API;
})(typeof window !== "undefined" ? window : globalThis);
