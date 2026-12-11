// Calibrate the realised arrival rate in each runway period and the hourly
// background traffic (carriers not in BTS: foreign airlines, cargo, GA) so
// that today's practice reproduces the real day's hourly SFO landings and
// mean arrival delay. Coordinate descent over a small grid.
// Usage: node sim/calibrate.js [scenario] [case.json] [out.json]
const fs = require('fs');
const E = require('./src/engine.js'), { PARAMS, SCENARIOS } = require('./src/params.js');
const [, , SID = 'storm2024', CASEP = 'data/build/case.json', OUTP = 'data/build/calibration.json'] = process.argv;
const C = JSON.parse(fs.readFileSync(CASEP, 'utf8'));
const S0 = JSON.parse(JSON.stringify(SCENARIOS[SID]));
const hub = C.hub, win = S0.window;

// observed: wheels-on per hour of core SFO arrivals (reporting carriers), mean arrival delay
const obsOn = {}; let obsD = [], idx = [];
for (const f of C.flights) if (f.dst === hub && f.core && !f.cxl && f.a_arr != null) {
  const h = Math.floor((f.a_arr - (f.taxi_in || 7)) / 60); obsOn[h] = (obsOn[h] || 0) + 1;
  if (f.s_arr >= win.from && f.s_arr <= win.to) { obsD.push(f.a_arr - f.s_arr); idx.push(f.id); }
}
const obsMean = obsD.reduce((a, b) => a + b, 0) / obsD.length;
const hours = Object.keys(obsOn).map(Number).filter(h => h * 60 >= win.from && h * 60 < win.to);

function evalScenario(x) {
  const S = JSON.parse(JSON.stringify(S0));
  S.capacity.arrival = S0.capacity.arrival.map((seg, i) => Object.assign({}, seg, { rate: x.rates[i] }));
  for (const h of Object.keys(S.background.arrivalsPerHour)) S.background.arrivalsPerHour[h] = x.bg;
  const r = E.run(C, PARAMS, S, 'today', {});
  const simOn = {}; for (const f of r.ctx.F) if (f.dst === hub && f.core && f.r.on != null && !f.cxl) { const h = Math.floor(f.r.on / 60); simOn[h] = (simOn[h] || 0) + 1; }
  let se = 0; for (const h of hours) se += ((simOn[h] || 0) - obsOn[h]) ** 2;
  let sd = 0, n = 0; for (const id of idx) { const f = r.ctx.byId.get(id); if (f.r.in != null) { sd += f.r.in - f.s_arr; n++; } }
  const simMean = sd / Math.max(1, n);
  const loss = se / hours.length + 0.25 * (simMean - obsMean) ** 2;
  return { loss, rmseHourly: Math.sqrt(se / hours.length), simMean, simOn };
}

let x = { rates: S0.capacity.arrival.map(s => s.rate), bg: S0.background.arrivalsPerHour[Object.keys(S0.background.arrivalsPerHour)[0]] };
let best = evalScenario(x);
console.log('start', JSON.stringify(x), 'loss', best.loss.toFixed(2), 'hourly RMSE', best.rmseHourly.toFixed(2), 'mean delay sim/obs', best.simMean.toFixed(1), obsMean.toFixed(1));
for (let pass = 0; pass < 3; pass++) {
  for (let i = 0; i <= x.rates.length; i++) {
    const cands = i < x.rates.length ? [-4, -2, -1, 1, 2, 4].map(d => x.rates[i] + d).filter(v => v >= 8 && v <= 54) : [0, 1, 2, 3, 4, 5, 6, 8].filter(v => v !== x.bg);
    for (const v of cands) {
      const y = JSON.parse(JSON.stringify(x)); if (i < x.rates.length) y.rates[i] = v; else y.bg = v;
      const r = evalScenario(y);
      if (r.loss < best.loss - 1e-9) { best = r; x = y; }
    }
  }
  console.log('pass', pass + 1, JSON.stringify(x), 'loss', best.loss.toFixed(2), 'hourly RMSE', best.rmseHourly.toFixed(2), 'mean delay sim/obs', best.simMean.toFixed(1), obsMean.toFixed(1));
}
const capacity = { arrival: S0.capacity.arrival.map((seg, i) => Object.assign({}, seg, { rate: x.rates[i] })), departure: S0.capacity.departure };
const background = { arrivalsPerHour: Object.fromEntries(Object.keys(S0.background.arrivalsPerHour).map(h => [h, x.bg])) };
fs.writeFileSync(OUTP, JSON.stringify({ scenario: SID, capacity, background, fit: { loss: best.loss, rmseHourly: best.rmseHourly, meanDelaySim: best.simMean, meanDelayObs: obsMean, hours, obsOn, simOn: best.simOn } }, null, 1));
console.log('wrote', OUTP);
