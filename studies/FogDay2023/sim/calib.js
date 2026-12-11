const E=require('./src/engine.js'), {PARAMS,WEATHER}=require('./src/params.js');
const C=require('../data/build/case.json');
const base=JSON.parse(JSON.stringify(PARAMS));
function run(mod){const P=JSON.parse(JSON.stringify(base)); mod(P); const r=E.run(C,P,WEATHER,'rbs',{}); const F=r.ctx.F;
 const ctrl=F.filter(f=>f.controlled&&f.a_dep!=null); let a=0,s=0,ae=0; for(const f of ctrl){const A=Math.max(0,f.a_dep-f.s_dep),S=f.r.gate-f.s_dep;a+=A;s+=S;ae+=Math.abs(A-S);}
 const v=F.filter(f=>f.dst==='SFO'&&!f.cxl&&f.a_arr!=null&&f.s_arr>=420&&f.s_arr<=780&&f.r.in!=null); let ae2=0,sa=0,ss=0; for(const f of v){const A=f.a_arr-f.s_arr,S=f.r.in-f.s_arr;ae2+=Math.abs(A-S);sa+=A;ss+=S;}
 return `ctrl ${ctrl.length} depDelay act ${(a/ctrl.length).toFixed(1)} sim ${(s/ctrl.length).toFixed(1)} MAE ${(ae/ctrl.length).toFixed(1)} | arr act ${(sa/v.length).toFixed(1)} sim ${(ss/v.length).toFixed(1)} MAE ${(ae2/v.length).toFixed(1)} | avgGDP ${(r.plan.controlled.reduce((x,f)=>x+f.gdpDelay,0)/r.plan.controlled.length).toFixed(1)}`;}
console.log('base       ', run(P=>{}));
for (const b of [0,3,5]) console.log('bg',b,'      ', run(P=>{for(const k in P.background.arrivalsPerHour)P.background.arrivalsPerHour[k]=b;}));
console.log('no exog    ', run(P=>{P.exogenous.useReportedCarrierDelay=false}));
console.log('release 5  ', run(P=>{P.gdp.releaseResponseMin=5}));
console.log('rate 38    ', run(P=>{P.gdp.programRate=38;P.capacity.aarSingleStream=38}));
