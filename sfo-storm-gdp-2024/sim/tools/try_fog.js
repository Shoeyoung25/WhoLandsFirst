// Quick check: engine v2 on the 2023 fog case
const E = require('../src/engine.js'), { PARAMS, SCENARIOS } = require('../src/params.js');
const C = require('../../../sfo-fog-gdp-2023/data/build/case.json');
const S = SCENARIOS.fog2023;
const stoch = process.argv[2] === 'mc';
for (const s of ['rbs', 'today', 'weighted', 'wcap', 'optimal']) {
  const t0 = Date.now();
  const r = E.run(C, PARAMS, S, s, { seed: 1, stochastic: stoch });
  const m = r.metrics, c = r.controlled;
  const avg = c.reduce((a, f) => a + f.gdpDelay, 0) / Math.max(1, c.length), mx = Math.max(...c.map(f => f.gdpDelay));
  const v = r.ctx.F.filter(f => f.dst === 'SFO' && !f.cxl && f.a_arr != null && f.s_arr >= 420 && f.s_arr <= 780 && f.r.in != null);
  const arrA = v.reduce((a, f) => a + (f.a_arr - f.s_arr), 0) / v.length, arrS = v.reduce((a, f) => a + (f.r.in - f.s_arr), 0) / v.length;
  const cd = c.filter(f => f.a_dep != null && f.r.gate != null);
  const depA = cd.reduce((a, f) => a + Math.max(0, f.a_dep - f.s_dep), 0) / cd.length, depS = cd.reduce((a, f) => a + Math.max(0, f.r.gate - f.s_dep), 0) / cd.length;
  console.log(s.padEnd(8), 'ctrl', c.length, 'avgGDP', avg.toFixed(1), 'max', mx.toFixed(0), 'paxH', Math.round(m.paxMin / 60), 'mis', m.misconnectPax.toFixed(0), 'strand', m.strandedPax.toFixed(0),
    'div', m.diverted, 'hold', Math.round(m.airborneHoldMin), 'cost$k', Math.round(m.cost.total / 1000), '| ctrl dep act/sim', depA.toFixed(1), depS.toFixed(1), 'arr act/sim', arrA.toFixed(1), arrS.toFixed(1), (Date.now() - t0) + 'ms');
}
