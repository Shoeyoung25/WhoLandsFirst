// Runs the whole study for one case and writes the results.
//
//   node sim/run_study.js <scenario> <case.json> [options]
//
// Options
//   --t100 <file.csv>        T-100 Domestic Segment CSV (seats, load factors)
//   --db1b <file.csv>        DB1B Market CSV (ticket-based connections); can be large, read line by line
//   --mc <N>                 Monte Carlo runs (default 100)
//   --no-calibrate           keep the scenario's capacity and background traffic
//   --cal-start r1,r2,..,bg  start the calibration from these rates and background
//   --out <dir>              output folder (default data/build)
//
// Writes <out>/results_full.json (every number) and <out>/results.json (the compact
// file the figures and report read). The storm-day results in this repository were
// produced by the same modules running in a browser (see sim/tools/browser_extract.js).
const fs = require("fs"), path = require("path"), readline = require("readline");
const E = require("./src/engine.js"), { PARAMS, SCENARIOS } = require("./src/params.js");
const AN = require("./core/analysis.js"), RD = require("./core/real_data.js");

const argv = process.argv.slice(2), opt = { mc: 100, out: "data/build", calibrate: true };
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--t100") opt.t100 = argv[++i]; else if (a === "--db1b") opt.db1b = argv[++i];
  else if (a === "--mc") opt.mc = +argv[++i]; else if (a === "--out") opt.out = argv[++i];
  else if (a === "--no-calibrate") opt.calibrate = false;
  else if (a === "--cal-start") { const v = argv[++i].split(",").map(Number); opt.calStart = { rates: v.slice(0, -1), bg: v[v.length - 1] }; }
  else pos.push(a);
}
const [SID = "storm2024", CASEP = "data/build/case.json"] = pos;
const FLIGHTS = ["UA5401", "UA5435", "UA644", "AS3380", "AS3302", "AS3355", "WN1186", "AA4971"];   // the report's flight table

(async () => {
  const C = JSON.parse(fs.readFileSync(CASEP, "utf8"));
  const sources = {};
  if (opt.t100) { sources.t100 = RD.applySeats(C, RD.t100Aggregate(fs.readFileSync(opt.t100, "utf8"))); console.log("T-100", JSON.stringify(sources.t100)); }
  if (opt.db1b) {
    const acc = RD.db1bAccumulator(C.hub);
    for await (const line of readline.createInterface({ input: fs.createReadStream(opt.db1b) })) acc.line(line);
    const r = RD.odFlowsFrom(acc.conn, acc.seg, PARAMS.families);
    C.odFlows = r.odFlows; sources.db1b = Object.assign({ rows: acc.rows, sfoMarkets: acc.hubRows }, r.summary);
    console.log("DB1B", JSON.stringify(sources.db1b));
  }
  const A = AN.create(C, E, PARAMS, SCENARIOS[SID]);
  let t = Date.now();
  if (opt.calibrate) { while (!A.calibrate(1e9, opt.calStart)); console.log("calibrated", JSON.stringify(A.out.calibrated.fit.end), (Date.now() - t) + " ms"); }
  t = Date.now(); A.baseRuns(); A.holdStats(); console.log("base runs", (Date.now() - t) + " ms");
  t = Date.now(); while (!A.mcChunk(opt.mc, 1e9)); console.log("Monte Carlo", opt.mc, (Date.now() - t) + " ms");
  t = Date.now(); A.counterfactuals(); A.validate(); while (!A.sensChunk(1e9)); A.flightTable(); console.log("counterfactuals, validation, sensitivity", (Date.now() - t) + " ms");
  if (Object.keys(sources).length) A.out.dataSources = sources;

  fs.mkdirSync(opt.out, { recursive: true });
  fs.writeFileSync(path.join(opt.out, "results_full.json"), JSON.stringify(A.out));
  if (A.out.calibrated) fs.writeFileSync(path.join(opt.out, "results.json"), JSON.stringify(AN.exportCompact(A.out, { flights: FLIGHTS, inputs: [opt.t100 && "T-100 seats and load factors", opt.db1b && "DB1B ticket-based connections"].filter(Boolean).join("; ") })));

  const f0 = x => Math.round(x).toLocaleString("en-US");
  for (const s of AN.SCHEMES) {
    const m = A.out.schemes[s], v = A.out.mc[s].vsToday.paxH;
    console.log(s.padEnd(9), "pax-h", f0(m.paxH), "missed", f0(m.misconnect), "stranded", f0(m.stranded), "| MC vs today", f0(v.mean), "[", f0(v.p5), "to", f0(v.p95), "]", Math.round(v.shareBetter * 100) + "% of days better");
  }
})();
