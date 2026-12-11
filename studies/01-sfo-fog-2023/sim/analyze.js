// Runs every scenario used in the report and writes results to data/build/results.json
const E=require('./src/engine.js'), {PARAMS,WEATHER}=require('./src/params.js');
const C=require('../data/build/case.json');
const clone=o=>JSON.parse(JSON.stringify(o));
function run(scheme, mod, opts){ const P=clone(PARAMS); if(mod) mod(P); return E.run(C,P,WEATHER,scheme,opts||{}); }
function summary(r){
  const m=r.metrics, c=r.plan.controlled, F=r.ctx.F;
  const d=c.map(f=>f.gdpDelay).sort((a,b)=>a-b);
  const byCar={};
  for(const f of c){const k=r.ctx.F.length&&f.mkt; const b=byCar[k]||(byCar[k]={n:0,gdp:0,pax:0}); b.n++; b.gdp+=f.gdpDelay; b.pax+=f.pax*f.gdpDelay;}
  return {paxMin:m.paxMin, paxMinLocal:m.paxMinLocal, paxMinConnect:m.paxMinConnect, paxMinDownstream:m.paxMinDownstream,
    misconnectPax:m.misconnectPax, cost:m.cost, gateHoldMin:m.gateHoldMin, airborneHoldMin:m.airborneHoldMin,
    controlled:c.length, exempt:r.plan.exempt.length, gdpAvg:d.reduce((a,x)=>a+x,0)/Math.max(1,d.length), gdpMax:d[d.length-1]||0,
    gdpP90:d[Math.floor(0.9*(d.length-1))]||0, byCarrier:byCar};
}
function hourly(r){ const L=r.sim.landings; const h={}; for(const x of L){const k=Math.floor(x.t/15); h[k]=(h[k]||0)+1;} return h; }
const out={generated:new Date().toISOString(), schemes:{}, flights:[], sens:[]};
const base={};
for(const s of ['rbs','weighted','optimal']){ const r=run(s); base[s]=r; out.schemes[s]=summary(r); out.schemes[s].landings15=hourly(r); }
// counterfactuals
const noWx=run('rbs',P=>{P.capacity.pairedApproachCeilingFt=0;P.gdp.enabled=false;}); out.noWeather=summary(noWx);
const noGdp=run('rbs',P=>{P.gdp.enabled=false;}); out.noGdpWeather=summary(noGdp); out.noGdpWeather.landings15=hourly(noGdp);
// per-flight table for controlled flights
const R=base.rbs, W=base.weighted, O=base.optimal;
for(const f of R.plan.controlled){ const w=W.ctx.byId.get(f.id), o=O.ctx.byId.get(f.id);
  out.flights.push({id:f.id,fn:f.fn,mkt:f.mkt,op:f.op,org:f.org,s_dep:f.s_dep,s_arr:f.s_arr,pax:f.pax,seats:f.seats,connPax:+f.connPax.toFixed(1),
    feat:f.feat, erta:f.erta, rbs:{cta:f.cta,delay:f.gdpDelay,gate:f.r.gate,in:f.r.in}, weighted:{cta:w.cta,delay:w.gdpDelay,gate:w.r.gate,in:w.r.in},
    optimal:{cta:o.cta,delay:o.gdpDelay,gate:o.r.gate,in:o.r.in}, actual:{dep:f.a_dep,arr:f.a_arr}}); }
// validation pairs (today's rule vs reality) for SFO arrivals 07:00-13:00
out.validation=R.ctx.F.filter(f=>f.dst==='SFO'&&!f.cxl&&f.a_arr!=null&&f.s_arr>=420&&f.s_arr<=780&&f.r.in!=null).map(f=>({fn:f.fn,ctrl:!!f.controlled,act:f.a_arr-f.s_arr,sim:f.r.in-f.s_arr}));
out.validationCtrl=R.plan.controlled.filter(f=>f.a_dep!=null).map(f=>({fn:f.fn,act:Math.max(0,f.a_dep-f.s_dep),sim:f.r.gate-f.s_dep}));
out.noWeather.landings15=hourly(noWx);
out.exemptReasons={}; for(const f of R.plan.exempt) out.exemptReasons[f.exempt]=(out.exemptReasons[f.exempt]||0)+1;
out.counts={legs:R.ctx.F.length, core:R.ctx.F.filter(f=>f.core).length, sfoArr:R.ctx.F.filter(f=>f.dst==='SFO'&&f.core).length, sfoDep:R.ctx.F.filter(f=>f.org==='SFO'&&f.core).length, conns:R.ctx.conns.length, connPax:R.ctx.conns.reduce((a,c)=>a+c.n,0), paxCore:R.ctx.F.filter(f=>f.core&&!f.cxl).reduce((a,f)=>a+f.pax,0)};
out.byFamilyCore={}; for(const f of R.ctx.F) if(f.core){const k=f.mkt; out.byFamilyCore[k]=(out.byFamilyCore[k]||0)+1;}
// sensitivity
const sens=[
 ['Base case',null],
 ['Connecting share low (UA 25%)',P=>{P.connections.share.UA=0.25}],
 ['Connecting share high (UA 45%)',P=>{P.connections.share.UA=0.45}],
 ['Tougher day (+4 background arrivals/h)',P=>{for(const k in P.background.arrivalsPerHour)P.background.arrivalsPerHour[k]=7}],
 ['Program rate 30/h',P=>{P.gdp.programRate=30;P.capacity.aarSingleStream=30}],
 ['Misconnect if connection < 35 min',P=>{P.connections.misconnectBelowMin=35}],
 ['Weights: passengers only',P=>{P.weighted.weights={special:3,connections:0,downstream:0,passengers:1,schedule:0}}],
 ['Weights: connections only',P=>{P.weighted.weights={special:3,connections:1,downstream:0,passengers:0,schedule:0}}],
 ['Weights: no aging term',P=>{P.weighted.weights.schedule=0}],
];
for(const [name,mod] of sens){ const a=summary(run('rbs',mod)), b=summary(run('weighted',mod)), c=summary(run('optimal',mod));
  out.sens.push({name, rbs:{paxMin:a.paxMin,mis:a.misconnectPax,cost:a.cost.total,max:a.gdpMax}, weighted:{paxMin:b.paxMin,mis:b.misconnectPax,cost:b.cost.total,max:b.gdpMax}, optimal:{paxMin:c.paxMin,mis:c.misconnectPax,cost:c.cost.total,max:c.gdpMax}}); }
// special flight demo: mark the controlled flight with most passengers as special? use an early small regional instead
require('fs').writeFileSync('data/build/results.json', JSON.stringify(out,null,1));
const f=x=>Math.round(x).toLocaleString();
for(const s of ['rbs','weighted','optimal']){const m=out.schemes[s]; console.log(s.padEnd(9),'paxMin',f(m.paxMin),'mis',m.misconnectPax.toFixed(0),'cost',f(m.cost.total),'gdpAvg',m.gdpAvg.toFixed(1),'max',m.gdpMax.toFixed(0),'p90',m.gdpP90.toFixed(0),'gate',f(m.gateHoldMin),'air',f(m.airborneHoldMin));}
console.log('noWeather paxMin',f(out.noWeather.paxMin),'mis',out.noWeather.misconnectPax.toFixed(0),'cost',f(out.noWeather.cost.total));
console.log('weather, no GDP paxMin',f(out.noGdpWeather.paxMin),'mis',out.noGdpWeather.misconnectPax.toFixed(0),'cost',f(out.noGdpWeather.cost.total),'air',f(out.noGdpWeather.airborneHoldMin));
for(const s of out.sens) console.log(s.name.padEnd(40), 'dPaxMin W', f(s.weighted.paxMin-s.rbs.paxMin),'O',f(s.optimal.paxMin-s.rbs.paxMin),'dMis W',(s.weighted.mis-s.rbs.mis).toFixed(0),'dCost W',f(s.weighted.cost-s.rbs.cost),'max R/W',s.rbs.max.toFixed(0),s.weighted.max.toFixed(0));
for(const s of ['rbs','weighted','optimal']) console.log(s, JSON.stringify(Object.fromEntries(Object.entries(out.schemes[s].byCarrier).map(([k,v])=>[k,[v.n,(v.gdp/v.n).toFixed(0)]]))));
