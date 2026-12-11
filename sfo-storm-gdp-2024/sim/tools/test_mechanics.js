// Mechanics tests for engine v2 on the fog case with artificial events
const assert = require('assert');
const E = require('../src/engine.js'), { PARAMS, SCENARIOS } = require('../src/params.js');
const C = require('../../../sfo-fog-gdp-2023/data/build/case.json');
const clone = o => JSON.parse(JSON.stringify(o));
const hm = (h, m) => h * 60 + m;
let pass = 0;
function ok(cond, msg) { assert(cond, msg); pass++; console.log('ok', msg); }

// 1. ground stop: no in-scope SFO arrival takes off inside the stop (once known)
{
  const S = clone(SCENARIOS.fog2023);
  S.tmi = [S.tmi[0], { t: hm(8, 0), type: 'gs', start: hm(8, 0), end: hm(9, 30), centers: null }, { t: hm(9, 30), type: 'gdp', label: 're-issue', start: hm(8, 30), end: hm(11, 59), rates: [{ from: 0, rate: 36 }], postRate: 54, scopeNm: 1000, include: [], exempt: 'status' }, S.tmi[1]];
  const r = E.run(C, PARAMS, S, 'rbs', { seed: 3 });
  const bad = r.ctx.F.filter(f => f.dst === 'SFO' && r.ctx.driven.has(f.id) && f.r.gate != null && f.r.gate > hm(8, 1) && f.r.gate < hm(9, 30) && f.distNm < 1000 && !f.intl);
  ok(bad.length === 0, `ground stop holds every in-scope flight (${bad.length} violations)`);
  const after = r.ctx.F.filter(f => f.dst === 'SFO' && f.r.gate != null && f.r.gate >= hm(9, 30) && f.r.gate < hm(10, 0)).length;
  ok(after > 0, `held flights are released after the stop (${after} push in the first half hour)`);
}
// 2. revision: a lower program rate gives fewer slots and more delay
{
  const S = clone(SCENARIOS.fog2023);
  const a = E.run(C, PARAMS, S, 'rbs', {});
  S.tmi.splice(1, 0, { t: hm(7, 0), type: 'gdp', label: 'revision to 24', start: hm(8, 30), end: hm(11, 59), rates: [{ from: 0, rate: 24 }], postRate: 54, scopeNm: 1000, include: [], exempt: 'time', exemptWithinMin: 45 });
  S.capacity.arrival = [{ from: 0, rate: 54 }, { from: hm(8, 0), rate: 24 }, { from: hm(12, 0), rate: 54 }];
  const b = E.run(C, PARAMS, S, 'rbs', {});
  const avg = r => r.controlled.reduce((x, f) => x + f.gdpDelay, 0) / r.controlled.length;
  ok(avg(b) > avg(a) + 5, `revision to 24/h raises assigned delay (${avg(a).toFixed(1)} -> ${avg(b).toFixed(1)})`);
}
// 3. diversions: closing the runway for 2 h with no program forces diversions
{
  const S = clone(SCENARIOS.fog2023);
  S.tmi = []; S.capacity.arrival = [{ from: 0, rate: 54 }, { from: hm(9, 0), rate: 0.0001 }, { from: hm(11, 0), rate: 54 }];
  const r = E.run(C, PARAMS, S, 'rbs', {});
  ok(r.metrics.diverted > 5, `runway closed without a program -> ${r.metrics.diverted} diversions`);
  const late = r.ctx.F.filter(f => f.r.diverted && f.r.in != null).length;
  ok(late === r.metrics.diverted, 'every diverted flight still reaches SFO later');
}
// 4. common random numbers: same seed, same world for two schemes outside the program
{
  const a = E.run(C, PARAMS, SCENARIOS.fog2023, 'rbs', { seed: 9, stochastic: true });
  const b = E.run(C, PARAMS, SCENARIOS.fog2023, 'weighted', { seed: 9, stochastic: true });
  const early = id => a.ctx.byId.get(id).r.in === b.ctx.byId.get(id).r.in;
  const ids = a.ctx.F.filter(f => f.dst === 'SFO' && f.s_arr < hm(6, 0) && f.r.in != null).map(f => f.id);
  ok(ids.every(early), `flights before the program land at identical times in both schemes (${ids.length})`);
}
// 5. slot capacity respected: in every planning round, no two flights get the same slot
{
  for (const sch of ['rbs', 'today', 'weighted', 'wcap', 'optimal']) {
    const r = E.run(C, PARAMS, SCENARIOS.fog2023, sch, {});
    const rounds = new Map();
    for (const f of r.controlled) for (const [t, st] of f.ctaHistory) (rounds.get(t) || rounds.set(t, []).get(t)).push(st);
    let dup = 0; for (const v of rounds.values()) dup += v.length - new Set(v.map(x => x.toFixed(4))).size;
    ok(dup === 0, `${sch}: no slot given twice in any of ${rounds.size} planning rounds`);
  }
}
// 6. seat-limited rebooking: with no empty seats every misconnect is stranded
{
  const P = clone(PARAMS); P.rebooking.sellableShare = 0;
  const r = E.run(C, P, SCENARIOS.fog2023, 'rbs', {});
  ok(Math.abs(r.metrics.rebookedPax) < 1e-9, 'no seats -> nobody rebooked the same day');
}
console.log(pass, 'checks passed');
