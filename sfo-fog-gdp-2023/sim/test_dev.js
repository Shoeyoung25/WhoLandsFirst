const E=require('./src/engine.js'), {PARAMS,WEATHER}=require('./src/params.js');
const C=require('../data/build/dev_case.json');
PARAMS.background.arrivalsPerHour={6:4,7:4,8:4,9:4,10:4,11:4,12:4};
for (const s of ['rbs','weighted','optimal']) {
  const t0=Date.now(); const r=E.run(C,PARAMS,WEATHER,s,{});
  const m=r.metrics; const c=r.plan.controlled;
  const avg=c.reduce((a,f)=>a+f.gdpDelay,0)/c.length, mx=Math.max(...c.map(f=>f.gdpDelay));
  console.log(s.padEnd(9),'ctrl',c.length,'exempt',r.plan.exempt.length,'avgGDP',avg.toFixed(1),'max',mx.toFixed(0),
   'paxMin',Math.round(m.paxMin),'mis',m.misconnectPax.toFixed(0),'cost$',Math.round(m.cost.total),'ms',Date.now()-t0);
}
for (const t of [300,480,540,600,650,660,672,690,720]) console.log(t, E.arrivalRate(PARAMS,WEATHER,t));
