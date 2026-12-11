const E=require('./src/engine.js'), {PARAMS,WEATHER}=require('./src/params.js');
const C=require('../data/build/case.json');
const res={};
for (const s of ['rbs','weighted','optimal']) {
  const t0=Date.now(); const r=E.run(C,PARAMS,WEATHER,s,{}); res[s]=r;
  const m=r.metrics; const c=r.plan.controlled;
  const avg=c.reduce((a,f)=>a+f.gdpDelay,0)/c.length, mx=Math.max(...c.map(f=>f.gdpDelay));
  console.log(s.padEnd(9),'ctrl',c.length,'exempt',r.plan.exempt.length,'avgGDP',avg.toFixed(1),'max',mx.toFixed(0),
   'paxMin',Math.round(m.paxMin),'local',Math.round(m.paxMinLocal),'conn',Math.round(m.paxMinConnect),'down',Math.round(m.paxMinDownstream),
   'mis',m.misconnectPax.toFixed(0),'cost$',Math.round(m.cost.total),'ms',Date.now()-t0);
}
// validation: RBS sim vs actual arrival delays for SFO arrivals scheduled 07:00-13:00
const r=res.rbs, F=r.ctx.F;
const v=F.filter(f=>f.dst==='SFO'&&!f.cxl&&f.a_arr!=null&&f.s_arr>=420&&f.s_arr<=780&&f.r.in!=null);
let se=0,ae=0,sumA=0,sumS=0; for(const f of v){const a=f.a_arr-f.s_arr, s=f.r.in-f.s_arr; ae+=Math.abs(a-s); sumA+=a; sumS+=s;}
console.log('validation n',v.length,'mean actual',(sumA/v.length).toFixed(1),'mean sim',(sumS/v.length).toFixed(1),'MAE',(ae/v.length).toFixed(1));
const ctrl=F.filter(f=>f.controlled&&f.a_arr!=null); let a2=0,s2=0;for(const f of ctrl){a2+=Math.max(0,f.a_dep-f.s_dep); s2+=f.r.gate-f.s_dep;} console.log('controlled dep delay actual',(a2/ctrl.length).toFixed(1),'sim',(s2/ctrl.length).toFixed(1));
const reasons={}; for(const f of r.plan.exempt) reasons[f.exempt]=(reasons[f.exempt]||0)+1; console.log(reasons);
console.log('conns',r.ctx.conns.length, 'connPax', r.ctx.conns.reduce((a,c)=>a+c.n,0).toFixed(0));
