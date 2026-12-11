/* Analysis in stages: calibration, base runs, Monte Carlo, counterfactuals,
   validation, sensitivity and the series behind the report figures. Pure
   functions over (case, engine, params, scenario), so the same code runs in
   Node (sim/analyze.js) and in the browser where the BTS data lives. Every
   stage can be run in time-limited chunks; state lives on the returned object. */
(function (root) {
  "use strict";
  const clone = o => JSON.parse(JSON.stringify(o));
  const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : null; };
  const SCHEMES = ["rbs", "today", "weighted", "wcap", "optimal"];

  function create(C, E, PARAMS, S0in, opt) {
    const S0 = clone(S0in);
    if (C.weather && C.weather.length && !S0.weather.obs.length) S0.weather.obs = C.weather;
    const hub = C.hub, win = S0.window;
    const A = { out: { scenario: S0.id, schemes: {}, mc: {}, counterfactual: {}, validation: {}, sens: [], series: {}, flights: [] }, S0, mcRaw: Object.fromEntries(SCHEMES.map(s => [s, []])) };

    function run(scheme, modP, modS, o) { const P = clone(PARAMS), S = clone(A.S0); if (modP) modP(P); if (modS) modS(S); return E.run(C, P, S, scheme, o || {}); }
    A.run = run;
    function summary(r) {
      const m = r.metrics, c = r.controlled, d = c.map(f => f.gdpDelay).sort((a, b) => a - b);
      return { paxH: m.paxMin / 60, paxHLocal: m.paxMinLocal / 60, paxHConnect: m.paxMinConnect / 60, paxHDownstream: m.paxMinDownstream / 60, paxHCancelled: m.paxMinCancelled / 60,
        misconnect: m.misconnectPax, stranded: m.strandedPax, rebooked: m.rebookedPax, diverted: m.diverted, gateHoldH: m.gateHoldMin / 60, airHoldH: m.airborneHoldMin / 60,
        cost: m.cost, controlled: c.length, gdpAvg: mean(d), gdpP90: pct(d, .9), gdpMax: d[d.length - 1] || 0, byCarrier: m.byCarrier };
    }
    A.summary = summary;

    /* ---- calibration: realised arrival rate per runway period + background traffic ---- */
    const obsOn = {}, idx = []; const obsD = [];
    for (const f of C.flights) if (f.dst === hub && f.core && !f.cxl && f.a_arr != null) {
      const h = Math.floor((f.a_arr - (f.taxi_in || 7)) / 60); obsOn[h] = (obsOn[h] || 0) + 1;
      if (f.s_arr >= win.from && f.s_arr <= win.to) { obsD.push(f.a_arr - f.s_arr); idx.push(f.id); }
    }
    const obsMean = mean(obsD), hours = Object.keys(obsOn).map(Number).filter(h => h * 60 >= win.from && h * 60 < win.to);
    function calEval(x) {
      const S = clone(A.S0);
      S.capacity.arrival = A.S0.capacity.arrival.map((seg, i) => Object.assign({}, seg, { rate: x.rates[i] }));
      for (const h of Object.keys(S.background.arrivalsPerHour)) S.background.arrivalsPerHour[h] = x.bg;
      const r = E.run(C, PARAMS, S, "today", {});
      const simOn = {}; for (const f of r.ctx.F) if (f.dst === hub && f.core && f.r.on != null && !f.cxl) { const h = Math.floor(f.r.on / 60); simOn[h] = (simOn[h] || 0) + 1; }
      let se = 0; for (const h of hours) se += ((simOn[h] || 0) - obsOn[h]) ** 2;
      let sd = 0, n = 0; for (const id of idx) { const f = r.ctx.byId.get(id); if (f.r.in != null) { sd += f.r.in - f.s_arr; n++; } }
      const simMean = sd / Math.max(1, n);
      return { loss: se / hours.length + 0.25 * (simMean - obsMean) ** 2, rmse: Math.sqrt(se / hours.length), simMean, simOn };
    }
    A.cal = null;
    A.calibrate = function (budgetMs) {
      const t0 = Date.now();
      if (!A.cal) { const x = { rates: A.S0.capacity.arrival.map(s => s.rate), bg: +Object.values(A.S0.background.arrivalsPerHour)[0] }; A.cal = { x, best: calEval(x), pass: 0, i: 0, j: 0, start: null, done: false, log: [] }; A.cal.start = { x: clone(x), loss: A.cal.best.loss, rmse: A.cal.best.rmse, simMean: A.cal.best.simMean }; }
      const K = A.cal;
      while (!K.done && Date.now() - t0 < budgetMs) {
        const nR = K.x.rates.length;
        const cands = K.i < nR ? [-4, -2, -1, 1, 2, 4].map(d => K.x.rates[K.i] + d).filter(v => v >= 8 && v <= 54) : [0, 1, 2, 3, 4, 5, 6, 8].filter(v => v !== K.x.bg);
        if (K.j < cands.length) {
          const y = clone(K.x); if (K.i < nR) y.rates[K.i] = cands[K.j]; else y.bg = cands[K.j];
          const r = calEval(y); if (r.loss < K.best.loss - 1e-9) { K.best = r; K.x = y; K.j = 0; continue; }
          K.j++;
        } else { K.j = 0; K.i++; if (K.i > nR) { K.i = 0; K.pass++; K.log.push({ pass: K.pass, x: clone(K.x), loss: K.best.loss, rmse: K.best.rmse, simMean: K.best.simMean }); if (K.pass >= 3) K.done = true; } }
      }
      if (K.done) {
        A.S0.capacity.arrival = A.S0.capacity.arrival.map((seg, i) => Object.assign({}, seg, { rate: K.x.rates[i] }));
        for (const h of Object.keys(A.S0.background.arrivalsPerHour)) A.S0.background.arrivalsPerHour[h] = K.x.bg;
        A.out.calibrated = { capacity: A.S0.capacity, background: A.S0.background, fit: { start: K.start, end: { x: K.x, loss: K.best.loss, rmseHourly: K.best.rmse, meanDelaySim: K.best.simMean }, meanDelayObs: obsMean, obsOn, simOn: K.best.simOn, hours, log: K.log } };
      }
      return K.done;
    };

    /* ---- base runs and figure series ---- */
    A.base = {};
    A.baseRuns = function () {
      for (const s of SCHEMES) { A.base[s] = run(s); A.out.schemes[s] = summary(A.base[s]); }
      const bin = 15, ser = { bin, from: win.from, to: win.to, landings: {}, capacity: [], program: [], observed: {} };
      for (const s of SCHEMES) { const h = {}; for (const L of A.base[s].sim.landings) { const k = Math.floor(L.t / bin) * bin; h[k] = (h[k] || 0) + 1; } ser.landings[s] = h; }
      for (const f of C.flights) if (f.dst === hub && f.core && !f.cxl && f.a_arr != null) { const k = Math.floor((f.a_arr - (f.taxi_in || 7)) / bin) * bin; ser.observed[k] = (ser.observed[k] || 0) + 1; }
      for (let t = win.from; t <= win.to; t += 15) ser.capacity.push([t, E.rateAt(A.S0.capacity.arrival, t)]);
      ser.tmi = A.S0.tmi.map(e => ({ t: e.t, type: e.type, label: e.label, start: e.start, end: e.end, rates: e.rates }));
      // held at origin and airborne/holding counts through the day (today vs weighted)
      ser.state = {};
      for (const s of ["today", "weighted"]) {
        const F = A.base[s].ctx.F, rows = [];
        for (let t = win.from; t <= win.to; t += 15) {
          let held = 0, hold = 0, air = 0;
          for (const f of F) { if (f.dst !== hub || !f.core || f.cxl) continue; const r = f.r;
            if (f.wasControlled && r.ready != null && t >= Math.min(r.ready, f.s_dep) && (r.gate == null || t < r.gate)) held++;
            else if (r.off != null && t >= r.off && (r.fix == null || t < r.fix)) air++;
            else if (r.fix != null && t >= r.fix && (r.on == null || t < r.on)) hold++; }
          rows.push([t, held, air, hold]);
        }
        ser.state[s] = rows;
      }
      // program delay assigned at each re-plan for flights held (distribution by scheme)
      ser.delayDist = {}; for (const s of SCHEMES) ser.delayDist[s] = A.base[s].controlled.map(f => Math.round(f.gdpDelay));
      ser.plans = A.base.today.sim.log.filter(x => x.type === "plan").map(x => [x.t, x.reason, x.mode, x.controlled]);
      A.out.series = ser;
    };

    /* ---- Monte Carlo with common random numbers ---- */
    A.mcNext = 1;
    A.mcChunk = function (N, budgetMs) {
      const t0 = Date.now();
      while (A.mcNext <= N && Date.now() - t0 < budgetMs) { const k = A.mcNext++; for (const s of SCHEMES) A.mcRaw[s].push(summary(run(s, null, null, { seed: k, stochastic: true }))); }
      if (A.mcNext > N) {
        const KEYS = ["paxH", "misconnect", "stranded", "diverted", "airHoldH", "gdpMax", "gdpAvg"];
        for (const s of SCHEMES) {
          const o = {}; for (const k of KEYS) { const a = A.mcRaw[s].map(x => x[k]); o[k] = { mean: mean(a), p5: pct(a, .05), p95: pct(a, .95) }; }
          const cost = A.mcRaw[s].map(x => x.cost.total); o.cost = { mean: mean(cost), p5: pct(cost, .05), p95: pct(cost, .95) };
          o.vsToday = {};
          for (const k of [...KEYS, "cost"]) { const a = A.mcRaw[s].map((x, i) => k === "cost" ? x.cost.total - A.mcRaw.today[i].cost.total : x[k] - A.mcRaw.today[i][k]); o.vsToday[k] = { mean: mean(a), p5: pct(a, .05), p95: pct(a, .95), shareBetter: a.filter(v => v < 0).length / a.length, all: a.map(v => Math.round(v)) }; }
          A.out.mc[s] = o;
        }
        A.out.nMonteCarlo = N;
        return true;
      }
      return false;
    };

    /* ---- counterfactuals, validation, sensitivity, per-flight table ---- */
    A.counterfactuals = function () {
      const cf = {
        noProgram: ["today", null, S => { S.tmi = []; }],
        issuedOnly: ["today", null, S => { S.tmi = S.tmi.filter((e, i) => i === 0 || e.type === "cnx"); }],
        noGroundStop: ["today", null, S => { S.tmi = S.tmi.filter(e => e.type !== "gs"); }],
        noCompression: ["today", null, S => { S.compression = { everyMin: 0 }; }],
        noSubstitution: ["today", P => { P.today.substitution = false; }, null],
        noEmptySeats: ["today", P => { P.rebooking.sellableShare = 0; }, null],
        weightedNoProgramChange: ["weighted", null, S => { S.tmi = S.tmi.filter((e, i) => i === 0 || e.type === "cnx"); }],
      };
      for (const [k, [s, mp, ms]] of Object.entries(cf)) A.out.counterfactual[k] = summary(run(s, mp, ms));
    };
    A.validate = function () {
      const r = A.base.today, F = r.ctx.F;
      const arr = F.filter(f => f.dst === hub && f.core && !f.cxl && f.a_arr != null && f.r.in != null && f.s_arr >= win.from && f.s_arr <= win.to);
      const oD = arr.map(f => f.a_arr - f.s_arr), sD = arr.map(f => f.r.in - f.s_arr);
      const simOn = {}; for (const f of F) if (f.dst === hub && f.core && f.r.on != null && !f.cxl) { const k = Math.floor(f.r.on / 60); simOn[k] = (simOn[k] || 0) + 1; }
      const ctrl = r.controlled.filter(f => f.a_dep != null && f.r.gate != null);
      const dep = F.filter(f => f.org === hub && f.core && !f.cxl && f.a_dep != null && f.r.gate != null);
      const byHourDelay = {}; for (const f of arr) { const h = Math.floor(f.s_arr / 60); const b = byHourDelay[h] || (byHourDelay[h] = [[], []]); b[0].push(f.a_arr - f.s_arr); b[1].push(f.r.in - f.s_arr); }
      A.out.validation = {
        nArr: arr.length,
        arrDelay: { obs: { mean: mean(oD), p50: pct(oD, .5), p75: pct(oD, .75), p90: pct(oD, .9) }, sim: { mean: mean(sD), p50: pct(sD, .5), p75: pct(sD, .75), p90: pct(sD, .9) }, mae: mean(arr.map((f, i) => Math.abs(oD[i] - sD[i]))) },
        arrDelayByHour: Object.fromEntries(Object.entries(byHourDelay).map(([h, [a, b]]) => [h, [Math.round(mean(a)), Math.round(mean(b)), a.length]])),
        controlledDepDelay: { n: ctrl.length, obs: mean(ctrl.map(f => Math.max(0, f.a_dep - f.s_dep))), sim: mean(ctrl.map(f => Math.max(0, f.r.gate - f.s_dep))) },
        hubDepDelay: { n: dep.length, obs: mean(dep.map(f => f.a_dep - f.s_dep)), sim: mean(dep.map(f => f.r.gate - f.s_dep)) },
        wheelsOnByHour: { obs: obsOn, sim: simOn },
        cancelledCore: { arr: F.filter(f => f.core && f.cxl && f.dst === hub).length, dep: F.filter(f => f.core && f.cxl && f.org === hub).length },
        divertedCoreObs: F.filter(f => f.core && f.div && f.dst === hub).length, divertedSim: r.metrics.diverted,
        exemptReasons: F.filter(f => f.exempt).reduce((a, f) => (a[f.exempt] = (a[f.exempt] || 0) + 1, a), {}),
      };
    };
    A.sensIdx = 0;
    A.SENS = [
      ["Base case", null, null],
      ["Connecting share low (UA 25%)", P => { P.connections.share.UA = 0.25; P.connections.odScale = 0.75; }, null],
      ["Connecting share high (UA 45%)", P => { P.connections.share.UA = 0.45; P.connections.odScale = 1.35; }, null],
      ["No airline substitution in today", P => { P.today.substitution = false; }, null],
      ["Fuller planes: 10% fewer resellable seats", P => { P.rebooking.sellableShare = 0.9; }, null],
      ["Diversion after 35 min holding", P => { P.diversion.maxHoldMin = 35; }, null],
      ["Cancellations known 4 h ahead", P => { P.airline.cancelLeadMin = 240; }, null],
      ["Compression every 15 min", null, S => { if (S.compression.everyMin) S.compression.everyMin = 15; }],
      ["Fairness cap 30 min", P => { P.weighted.fairnessCapMin = 30; }, null],
      ["Fairness cap 120 min", P => { P.weighted.fairnessCapMin = 120; }, null],
      ["Weights: passengers only", P => { P.weighted.weights = { special: 3, connections: 0, downstream: 0, passengers: 1, schedule: 0 }; }, null],
      ["Weights: connections only", P => { P.weighted.weights = { special: 3, connections: 1, downstream: 0, passengers: 0, schedule: 0 }; }, null],
      ["Weights: no aging term", P => { P.weighted.weights.schedule = 0; }, null],
    ];
    A.sensChunk = function (budgetMs) {
      const t0 = Date.now();
      while (A.sensIdx < A.SENS.length && Date.now() - t0 < budgetMs) {
        const [name, mp, ms] = A.SENS[A.sensIdx++]; const row = { name };
        for (const s of ["today", "weighted", "wcap", "optimal"]) { const x = summary(run(s, mp, ms)); row[s] = { paxH: x.paxH, mis: x.misconnect, stranded: x.stranded, cost: x.cost.total, avg: x.gdpAvg, max: x.gdpMax }; }
        A.out.sens.push(row);
      }
      return A.sensIdx >= A.SENS.length;
    };
    A.flightTable = function () {
      const T = A.base.today, g = (r, id) => { const x = r.ctx.byId.get(id); return [Math.round(x.gdpDelay), x.r.in != null ? Math.round(x.r.in - x.s_arr) : null, Math.round(r.metrics.misByFlight[id] || 0)]; };
      const ids = new Set(); for (const s of SCHEMES) for (const f of A.base[s].controlled) ids.add(f.id);
      A.out.flights = [...ids].map(id => { const f = T.ctx.byId.get(id);
        return [f.fn, f.mkt, f.org, Math.round(f.distNm || 0), f.s_arr, f.pax, Math.round(f.connPax || 0), f.downstream.length, f.cls[0], ...g(A.base.rbs, id), ...g(T, id), ...g(A.base.weighted, id), ...g(A.base.wcap, id), ...g(A.base.optimal, id), f.a_dep != null ? f.a_dep - f.s_dep : null, f.cxl ? 1 : 0]; });
      A.out.flightCols = ["fn", "mkt", "org", "distNm", "s_arr", "pax", "connPax", "downstream", "cls", "rbs_delay", "rbs_late", "rbs_mis", "today_delay", "today_late", "today_mis", "weighted_delay", "weighted_late", "weighted_mis", "wcap_delay", "wcap_late", "wcap_mis", "optimal_delay", "optimal_late", "optimal_mis", "obs_dep_delay", "cxl"];
      A.out.counts = { legs: C.flights.length, core: C.flights.filter(f => f.core).length, hubArr: C.flights.filter(f => f.core && f.dst === hub).length, hubDep: C.flights.filter(f => f.core && f.org === hub).length,
        conns: T.ctx.conns.length, connPax: T.ctx.conns.reduce((a, c) => a + c.n, 0), paxCore: T.ctx.F.filter(f => f.core && !f.cxl).reduce((a, f) => a + f.pax, 0),
        byMkt: C.flights.filter(f => f.core).reduce((a, f) => (a[f.mkt] = (a[f.mkt] || 0) + 1, a), {}) };
    };
    return A;
  }
  const API = { create, SCHEMES };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GDPAnalysis = API;
})(typeof window !== "undefined" ? window : globalThis);
