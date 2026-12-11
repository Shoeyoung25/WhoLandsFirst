// Runs every scenario for one case and writes a results file.
// Usage: node sim/analyze.js <scenarioId> <case.json> <out.json> [monteCarloRuns]
const fs = require('fs');
const E = require('./src/engine.js'), { PARAMS, SCENARIOS } = require('./src/params.js');
const [, , SID = 'storm2024', CASEP = 'data/build/case.json', OUTP = 'data/build/results.json', NMC = '40'] = process.argv;
const C = JSON.parse(fs.readFileSync(CASEP, 'utf8'));
const S0 = SCENARIOS[SID];
if (C.weather && C.weather.length && !S0.weather.obs.length) S0.weather.obs = C.weather;
// calibrated realised rates and background traffic (sim/calibrate.js), when present
const CALP = require('path').join(require('path').dirname(OUTP), 'calibration.json');
let CAL = null;
if (fs.existsSync(CALP)) { CAL = JSON.parse(fs.readFileSync(CALP, 'utf8')); if (CAL.scenario === SID) { S0.capacity = CAL.capacity; S0.background = CAL.background; } else CAL = null; }
const clone = o => JSON.parse(JSON.stringify(o));
const SCHEMES = ['rbs', 'today', 'weighted', 'wcap', 'optimal'];
const N = +NMC;
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : null; };
const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

function run(scheme, modP, modS, opts) {
  const P = clone(PARAMS), S = clone(S0);
  if (modP) modP(P); if (modS) modS(S);
  return E.run(C, P, S, scheme, opts || {});
}
function summary(r) {
  const m = r.metrics, c = r.controlled, d = c.map(f => f.gdpDelay).sort((a, b) => a - b);
  return {
    paxH: m.paxMin / 60, paxHLocal: m.paxMinLocal / 60, paxHConnect: m.paxMinConnect / 60, paxHDownstream: m.paxMinDownstream / 60, paxHCancelled: m.paxMinCancelled / 60,
    misconnect: m.misconnectPax, stranded: m.strandedPax, rebooked: m.rebookedPax, diverted: m.diverted,
    gateHoldH: m.gateHoldMin / 60, airHoldH: m.airborneHoldMin / 60, cost: m.cost, controlled: c.length,
    gdpAvg: mean(d), gdpP90: pct(d, 0.9), gdpMax: d[d.length - 1] || 0,
    byCarrier: m.byCarrier,
  };
}
const hub = C.hub;
function hourlyLandings(r) { const h = {}; for (const x of r.sim.landings) { const k = Math.floor(x.t / 60); h[k] = (h[k] || 0) + 1; } return h; }

const out = { generated: new Date().toISOString(), scenario: SID, nMonteCarlo: N, schemes: {}, mc: {}, counterfactual: {}, validation: {}, sens: [], flights: [] };
const t0 = Date.now();

/* 1. deterministic base runs */
const base = {};
for (const s of SCHEMES) { base[s] = run(s); out.schemes[s] = summary(base[s]); out.schemes[s].landingsByHour = hourlyLandings(base[s]); }
console.log('base done', Date.now() - t0, 'ms');

/* 2. Monte Carlo with common random numbers: every scheme sees the same world per seed */
const mc = Object.fromEntries(SCHEMES.map(s => [s, []]));
for (let k = 1; k <= N; k++) for (const s of SCHEMES) mc[s].push(summary(run(s, null, null, { seed: k, stochastic: true })));
const KEYS = ['paxH', 'misconnect', 'stranded', 'diverted', 'airHoldH', 'gdpMax'];
for (const s of SCHEMES) {
  out.mc[s] = {};
  for (const k of KEYS) { const a = mc[s].map(x => x[k]); out.mc[s][k] = { mean: mean(a), p5: pct(a, 0.05), p95: pct(a, 0.95) }; }
  const cost = mc[s].map(x => x.cost.total); out.mc[s].cost = { mean: mean(cost), p5: pct(cost, 0.05), p95: pct(cost, 0.95) };
  // paired difference against today's practice
  out.mc[s].vsToday = {};
  for (const k of [...KEYS, 'cost']) {
    const a = mc[s].map((x, i) => (k === 'cost' ? x.cost.total - mc.today[i].cost.total : x[k] - mc.today[i][k]));
    out.mc[s].vsToday[k] = { mean: mean(a), p5: pct(a, 0.05), p95: pct(a, 0.95), shareBetter: a.filter(v => v < 0).length / a.length };
  }
}
console.log('monte carlo done', Date.now() - t0, 'ms');

/* 3. counterfactuals (today's practice unless noted) */
const cf = {
  noProgram: run('today', null, S => { S.tmi = []; }),
  issuedOnly: run('today', null, S => { S.tmi = S.tmi.filter((e, i) => i === 0 || e.type === 'cnx'); }),
  noGroundStop: run('today', null, S => { S.tmi = S.tmi.filter(e => e.type !== 'gs'); }),
  noCompression: run('today', null, S => { S.compression = { everyMin: 0 }; }),
  noSubstitution: run('today', P => { P.today.substitution = false; }),
  fullSeats: run('today', P => { P.rebooking.sellableShare = 0; }),
};
for (const [k, r] of Object.entries(cf)) { out.counterfactual[k] = summary(r); out.counterfactual[k].landingsByHour = hourlyLandings(r); }

/* 4. validation: today's practice against what really happened */
{
  const r = base.today, F = r.ctx.F;
  const win = S0.window;
  const arr = F.filter(f => f.dst === hub && f.core && !f.cxl && f.a_arr != null && f.r.in != null && f.s_arr >= win.from && f.s_arr <= win.to);
  const obsD = arr.map(f => f.a_arr - f.s_arr), simD = arr.map(f => f.r.in - f.s_arr);
  const obsOn = {}, simOn = {};
  for (const f of F) if (f.dst === hub && f.core && !f.cxl && f.a_arr != null) { const k = Math.floor((f.a_arr - (f.taxi_in || 7)) / 60); obsOn[k] = (obsOn[k] || 0) + 1; }
  for (const f of F) if (f.dst === hub && f.core && f.r.on != null && !f.cxl) { const k = Math.floor(f.r.on / 60); simOn[k] = (simOn[k] || 0) + 1; }
  const ctrl = r.controlled.filter(f => f.a_dep != null && f.r.gate != null);
  const dep = F.filter(f => f.org === hub && f.core && !f.cxl && f.a_dep != null && f.r.gate != null);
  out.validation = {
    nArr: arr.length,
    arrDelay: { obs: { mean: mean(obsD), p50: pct(obsD, .5), p75: pct(obsD, .75), p90: pct(obsD, .9) }, sim: { mean: mean(simD), p50: pct(simD, .5), p75: pct(simD, .75), p90: pct(simD, .9) },
      mae: mean(arr.map((f, i) => Math.abs(obsD[i] - simD[i]))) },
    controlledDepDelay: { n: ctrl.length, obs: mean(ctrl.map(f => Math.max(0, f.a_dep - f.s_dep))), sim: mean(ctrl.map(f => Math.max(0, f.r.gate - f.s_dep))) },
    hubDepDelay: { n: dep.length, obs: mean(dep.map(f => f.a_dep - f.s_dep)), sim: mean(dep.map(f => f.r.gate - f.s_dep)) },
    wheelsOnByHour: { obs: obsOn, sim: simOn },
    cancelledCore: F.filter(f => f.core && f.cxl).length,
    divertedCoreObs: F.filter(f => f.core && f.div && f.dst === hub).length, divertedSim: r.metrics.diverted,
    exemptReasons: Object.fromEntries(Object.entries(F.filter(f => f.exempt).reduce((a, f) => (a[f.exempt] = (a[f.exempt] || 0) + 1, a), {}))),
  };
}

/* 5. sensitivity: weighted vs today under alternative assumptions */
const SENS = [
  ['Base case', null, null],
  ['Connecting share low (UA 25%)', P => { P.connections.share.UA = 0.25; P.connections.odScale = 0.75; }, null],
  ['Connecting share high (UA 45%)', P => { P.connections.share.UA = 0.45; P.connections.odScale = 1.35; }, null],
  ['No airline substitution in today', P => { P.today.substitution = false; }, null],
  ['Fuller planes: 10% fewer empty seats', P => { P.rebooking.sellableShare = 0.9; }, null],
  ['Diversion after 35 min holding', P => { P.diversion.maxHoldMin = 35; }, null],
  ['Cancellations known 4 h ahead', P => { P.airline.cancelLeadMin = 240; }, null],
  ['Compression every 15 min', null, S => { if (S.compression.everyMin) S.compression.everyMin = 15; }],
  ['Weights: passengers only', P => { P.weighted.weights = { special: 3, connections: 0, downstream: 0, passengers: 1, schedule: 0 }; }, null],
  ['Weights: connections only', P => { P.weighted.weights = { special: 3, connections: 1, downstream: 0, passengers: 0, schedule: 0 }; }, null],
  ['Weights: no aging term', P => { P.weighted.weights.schedule = 0; }, null],
];
for (const [name, mp, ms] of SENS) {
  const row = { name };
  for (const s of ['today', 'weighted', 'wcap', 'optimal']) { const x = summary(run(s, mp, ms)); row[s] = { paxH: x.paxH, mis: x.misconnect, stranded: x.stranded, cost: x.cost.total, max: x.gdpMax }; }
  out.sens.push(row);
}

/* 6. per-flight table for every flight the program held */
{
  const T = base.today, W = base.weighted, O = base.optimal, R = base.rbs, X = base.wcap;
  for (const f of T.controlled) {
    const g = (r) => { const x = r.ctx.byId.get(f.id); return { cta: x.cta, delay: x.gdpDelay, gate: x.r.gate, on: x.r.on, in: x.r.in, div: x.r.diverted, mis: r.metrics.misByFlight[f.id] || 0 }; };
    out.flights.push({ id: f.id, fn: f.fn, mkt: f.mkt, op: f.op, org: f.org, s_dep: f.s_dep, s_arr: f.s_arr, pax: f.pax, seats: f.seats, connPax: +(f.connPax || 0).toFixed(1),
      downstream: f.downstream.length, feat: f.feat, rbs: g(R), today: g(T), weighted: g(W), wcap: g(X), optimal: g(O), actual: { dep: f.a_dep, arr: f.a_arr, div: f.div } });
  }
}

out.counts = { legs: C.flights.length, core: C.flights.filter(f => f.core).length, hubArr: C.flights.filter(f => f.core && f.dst === hub).length,
  hubDep: C.flights.filter(f => f.core && f.org === hub).length, conns: base.today.ctx.conns.length, connPax: base.today.ctx.conns.reduce((a, c) => a + c.n, 0),
  paxCore: base.today.ctx.F.filter(f => f.core && !f.cxl).reduce((a, f) => a + f.pax, 0) };
if (CAL) out.calibrated = { capacity: CAL.capacity, background: CAL.background, fit: CAL.fit };
out.runtimeMs = Date.now() - t0;
fs.writeFileSync(OUTP, JSON.stringify(out, null, 1));

const f0 = x => Math.round(x).toLocaleString('en-US');
console.log('\nscheme    paxH      mis   strand  div  airHoldH  cost$k  avgGDP  maxGDP | MC dPaxH vs today [p5,p95]  share better');
for (const s of SCHEMES) {
  const m = out.schemes[s], v = out.mc[s].vsToday.paxH;
  console.log(s.padEnd(9), f0(m.paxH).padStart(7), f0(m.misconnect).padStart(7), f0(m.stranded).padStart(7), String(m.diverted).padStart(4), f0(m.airHoldH).padStart(8), f0(m.cost.total / 1000).padStart(7),
    m.gdpAvg.toFixed(0).padStart(7), m.gdpMax.toFixed(0).padStart(7), '|', f0(v.mean).padStart(7), `[${f0(v.p5)}, ${f0(v.p95)}]`.padStart(18), (v.shareBetter * 100).toFixed(0) + '%');
}
console.log('\ncounterfactuals (today):'); for (const [k, m] of Object.entries(out.counterfactual)) console.log(' ', k.padEnd(15), 'paxH', f0(m.paxH), 'mis', f0(m.misconnect), 'div', m.diverted, 'airHoldH', f0(m.airHoldH), 'cost$k', f0(m.cost.total / 1000));
const V = out.validation;
console.log('\nvalidation: arr delay obs/sim mean', V.arrDelay.obs.mean.toFixed(1), V.arrDelay.sim.mean.toFixed(1), 'p50', V.arrDelay.obs.p50, V.arrDelay.sim.p50, 'p90', V.arrDelay.obs.p90, V.arrDelay.sim.p90, 'MAE', V.arrDelay.mae.toFixed(1),
  '| ctrl dep obs/sim', V.controlledDepDelay.obs.toFixed(1), V.controlledDepDelay.sim.toFixed(1), '| hub dep obs/sim', V.hubDepDelay.obs.toFixed(1), V.hubDepDelay.sim.toFixed(1), '| div obs/sim', V.divertedCoreObs, V.divertedSim);
console.log('wheels-on by hour obs/sim:', Object.keys(V.wheelsOnByHour.obs).sort((a, b) => a - b).map(h => `${h}:${V.wheelsOnByHour.obs[h]}/${V.wheelsOnByHour.sim[h] || 0}`).join(' '));
console.log('\nsensitivity: d paxH vs today (weighted / wcap / optimal), max delay today/weighted');
for (const r of out.sens) console.log(' ', r.name.padEnd(40), f0(r.weighted.paxH - r.today.paxH).padStart(7), f0(r.wcap.paxH - r.today.paxH).padStart(7), f0(r.optimal.paxH - r.today.paxH).padStart(7), '|', f0(r.today.max), f0(r.weighted.max));
console.log('runtime', out.runtimeMs, 'ms');
