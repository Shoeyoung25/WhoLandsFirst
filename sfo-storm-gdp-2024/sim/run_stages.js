// Node driver for the staged analysis (same code the browser runs).
// Usage: node sim/run_stages.js <scenario> <case.json> <out.json> [N]
const fs = require('fs');
const E = require('./src/engine.js'), { PARAMS, SCENARIOS } = require('./src/params.js'), AN = require('./core/analysis.js');
const [, , SID = 'storm2024', CASEP = 'data/build/case.json', OUTP = 'data/build/results.json', NMC = '40', NOCAL] = process.argv;
const C = JSON.parse(fs.readFileSync(CASEP, 'utf8'));
const A = AN.create(C, E, PARAMS, SCENARIOS[SID]);
let t = Date.now();
if (!NOCAL) { while (!A.calibrate(1e9)); console.log('calibrated', JSON.stringify(A.out.calibrated.fit.end), (Date.now() - t) + 'ms'); }
t = Date.now(); A.baseRuns(); console.log('base', (Date.now() - t) + 'ms');
t = Date.now(); while (!A.mcChunk(+NMC, 1e9)); console.log('mc', (Date.now() - t) + 'ms');
t = Date.now(); A.counterfactuals(); A.validate(); while (!A.sensChunk(1e9)); A.flightTable(); console.log('rest', (Date.now() - t) + 'ms');
fs.writeFileSync(OUTP, JSON.stringify(A.out));
const f0 = x => Math.round(x).toLocaleString('en-US');
for (const s of AN.SCHEMES) { const m = A.out.schemes[s], v = A.out.mc[s].vsToday.paxH; console.log(s.padEnd(9), 'paxH', f0(m.paxH), 'mis', f0(m.misconnect), 'strand', f0(m.stranded), 'div', m.diverted, 'avg', m.gdpAvg.toFixed(0), 'max', m.gdpMax.toFixed(0), '| MC vs today', f0(v.mean), '[', f0(v.p5), f0(v.p95), ']', Math.round(v.shareBetter * 100) + '%'); }
