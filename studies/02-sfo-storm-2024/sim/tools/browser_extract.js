/* How the storm-day data was obtained and processed.

   The analysis workspace could not reach transtats.bts.gov, so every BTS file was
   fetched into the memory of a browser tab on transtats.bts.gov, processed there,
   and only results were brought back. Nothing was saved to disk. These are the jobs
   that ran (11 Dec 2026), in order. Load sim/src/params.js, sim/src/engine.js,
   sim/core/case_from_rows.js, sim/core/real_data.js and sim/core/analysis.js into
   the page first (they attach GDPParams, GDPSim, GDPCaseBuild, GDPRealData and
   GDPAnalysis to window).

   1. onTime()   On-Time Marketing Carrier, Nov 2024 (31.8 MB zip, 614,597 rows):
                 every leg on 19 to 23 Nov, then SFO flights on 20 to 22 Nov plus
                 every leg of each aircraft that touched SFO (8,534 legs, 811 aircraft).
                 GDPCaseBuild.buildCase() turns the rows into the case.
   2. t100(zip)  T-100 Domestic Segment, US carriers, Nov 2024. The TranStats form
                 (DL_SelectFields.aspx?gnoyr_VQ=FIM) must be set to 2024 / November
                 with DEPARTURES_PERFORMED, SEATS, PASSENGERS, UNIQUE_CARRIER, ORIGIN,
                 DEST ticked; posting it returns a zip (about 276 kB) passed in here.
   3. db1b()     DB1B Market, 2024 Q4 (109 MB zip, 8.5 million itineraries), streamed.
   4. Then: GDPRealData.applySeats(case, t100Aggregate), case.odFlows = odFlowsFrom(...),
            GDPAnalysis.create(case, ...) and the stages exactly as in sim/run_study.js,
            ending with GDPAnalysis.exportCompact() -> data/build/results.json.

   The DB1B job is the slow one: about 10 min when the tab is hidden (browsers throttle
   background tabs), under a minute when it is visible. */

// First CSV inside a zip held in memory, streamed line by line through onLine(line).
// The zip's central directory follows the compressed data, which the decompressor
// reports as "junk"; that error marks the end of the file and is ignored.
async function streamZipCsv(source, onLine, progress) {
  let reader, head = new Uint8Array(0), bytes = 0;
  if (source instanceof Uint8Array) reader = new Blob([source]).stream().getReader();
  else reader = (await fetch(source)).body.getReader();
  while (head.length < 430) {
    const { value, done } = await reader.read(); if (done) break;
    bytes += value.length; const n = new Uint8Array(head.length + value.length); n.set(head); n.set(value, head.length); head = n;
  }
  const dv = new DataView(head.buffer);
  if (dv.getUint32(0, true) !== 0x04034b50) throw new Error("not a zip file");
  const nl = dv.getUint16(26, true), xl = dv.getUint16(28, true);
  const rest = head.slice(30 + nl + xl);
  const src = new ReadableStream({
    start(c) { c.enqueue(rest); },
    async pull(c) { const { value, done } = await reader.read(); if (done) { c.close(); return; } bytes += value.length; if (progress) progress(bytes); c.enqueue(value); },
  });
  const tr = src.pipeThrough(new DecompressionStream("deflate-raw")).pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await tr.read(); if (done) break;
      buf += value; let i, start = 0;
      while ((i = buf.indexOf("\n", start)) >= 0) { onLine(buf.slice(start, i)); start = i + 1; }
      buf = buf.slice(start);
    }
  } catch (e) { if (!/junk/i.test(String(e))) throw e; }
  if (buf.trim()) onLine(buf);
}
const splitCSV = ln => { const o = []; let c = "", q = false; for (let i = 0; i < ln.length; i++) { const ch = ln[i]; if (ch === '"') q = !q; else if (ch === "," && !q) { o.push(c); c = ""; } else c += ch; } o.push(c); return o; };

// 1. On-time rows for the case (all 119 columns, original order)
async function onTime() {
  const rows = []; let header = null;
  await streamZipCsv("https://www.transtats.bts.gov/PREZIP/On_Time_Marketing_Carrier_On_Time_Performance_Beginning_January_2018_2024_11.zip", l => {
    if (header === null) { header = l; return; }
    const d = +l.split(",", 4)[3]; if (d >= 19 && d <= 23) rows.push(splitCSV(l));
  });
  const tails = new Set();
  for (const r of rows) { const d = +r[3]; if (d >= 20 && d <= 22 && (r[23] === "SFO" || r[32] === "SFO") && r[18]) tails.add(r[18]); }
  return rows.filter(r => { const d = +r[3]; return d >= 20 && d <= 22 && (r[23] === "SFO" || r[32] === "SFO" || (r[18] && tails.has(r[18]))); });
}

// 2. T-100: zip bytes from the form post -> { "CAR|ORG|DST": [departures, seats, passengers] }
async function t100(zipBytes) {
  const lines = [];
  await streamZipCsv(zipBytes, l => lines.push(l));
  return GDPRealData.t100Aggregate(lines.join("\n"));
}

// 3. DB1B: streamed into the accumulator; returns { conn, seg, rows, hubRows }
async function db1b(hub = "SFO") {
  const acc = GDPRealData.db1bAccumulator(hub);
  await streamZipCsv("https://www.transtats.bts.gov/PREZIP/Origin_and_Destination_Survey_DB1BMarket_2024_4.zip", acc.line);
  return acc;
}
