// Builds the Word research report. Run from the project root: node report/build_report.js
const fs = require("fs");
const d = require("docx");
const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  HeadingLevel, BorderStyle, LevelFormat, ExternalHyperlink, Footer, PageNumber, TabStopType, PageBreak,
  Math: OMath, MathRun, MathSubScript, MathSuperScript, MathSum, MathFraction, MathSubSuperScript } = d;

const R = JSON.parse(fs.readFileSync("data/build/results.json"));
const FOG = JSON.parse(fs.readFileSync("data/build/results_fog2023_v2.json"));
const EST = JSON.parse(fs.readFileSync("data/build/results_estimated_inputs_summary.json"));
const NAVY = "1F3A5F", MAG = "B3126A", BLUE = "1D5FA6", MUTED = "5B6873", RULE = "C9CDD2", TINT = "F3F4F6";
const FONT = "Calibri";
const W = 9360; // text width in DXA (US Letter, 1.25 in margins -> 6.5 in? we use 1 in -> 6.5 in = 9360)

// ---------- helpers ----------
const run = (t, o = {}) => new TextRun({ text: t, font: FONT, ...o });
function para(parts, o = {}) {
  const children = (Array.isArray(parts) ? parts : [parts]).map(p => typeof p === "string" ? run(p) : p);
  return new Paragraph({ children, spacing: { after: 140, line: 300 }, ...o });
}
const h1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [run(t)] });
const h2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [run(t)] });
const h3 = t => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [run(t)] });
const b = t => run(t, { bold: true });
const i = t => run(t, { italics: true });
const tagH = s => run(` [H: ${s}]`, { color: BLUE, size: 18 });
const tagE = s => run(` [E: ${s}]`, { color: MAG, size: 18 });
const link = (t, url) => new ExternalHyperlink({ link: url, children: [run(t, { color: BLUE, underline: {} })] });
const bullet = (parts, lvl = 0) => para(parts, { numbering: { reference: "bul", level: lvl }, spacing: { after: 80, line: 290 } });
const num = (parts, ref = "num") => para(parts, { numbering: { reference: ref, level: 0 }, spacing: { after: 100, line: 290 } });
function img(file, wIn, caption) {
  const buf = fs.readFileSync(file);
  const { width, height } = pngSize(buf);
  const wpx = wIn * 96, hpx = wpx * height / width;
  const out = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
    children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: hpx }, altText: { title: caption, description: caption, name: file } })] })];
  if (caption) out.push(new Paragraph({ spacing: { after: 220 }, children: [run(caption, { size: 18, color: MUTED, italics: true })] }));
  return out;
}
function pngSize(buf) { return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }; }
const border = { style: BorderStyle.SINGLE, size: 4, color: RULE };
function table(head, rows, widths, opts = {}) {
  const total = widths.reduce((a, x) => a + x, 0);
  const mk = (cells, isHead, shade) => new TableRow({ cantSplit: true, tableHeader: isHead, children: cells.map((c, k) => new TableCell({
    width: { size: widths[k], type: WidthType.DXA },
    shading: isHead ? { type: ShadingType.CLEAR, color: "auto", fill: "E8ECF1" } : shade ? { type: ShadingType.CLEAR, color: "auto", fill: shade } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    borders: { top: border, bottom: border, left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" } },
    children: [new Paragraph({ alignment: k > 0 && opts.numeric ? AlignmentType.RIGHT : AlignmentType.LEFT, spacing: { after: 0, line: 260 },
      children: (Array.isArray(c) ? c : [c]).map(x => typeof x === "string" ? run(x, { size: 19, bold: isHead, color: isHead ? NAVY : undefined }) : x) })],
  })) });
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: widths,
    rows: [mk(head, true), ...rows.map((r, k) => mk(r, false, opts.highlight && opts.highlight.includes(k) ? "FBEAF2" : undefined))] });
}
const sp = (n = 120) => new Paragraph({ spacing: { after: n }, children: [] });
const f0 = x => Math.round(x).toLocaleString("en-US");
const f1 = x => (Math.round(x * 10) / 10).toFixed(1);

// math helpers
const mr = t => new MathRun(t);
const sub = (base, s) => new MathSubScript({ children: [mr(base)], subScript: [mr(s)] });
function eqImg(file, wIn) { const buf = fs.readFileSync(file); const { width, height } = pngSize(buf); const wpx = wIn * 96; return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 100, after: 180 }, children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: wpx * height / width }, altText: { title: "equation", description: "equation", name: file } })] }); }
const callout = parts => para(parts, { spacing: { before: 120, after: 200, line: 300 }, shading: { type: ShadingType.CLEAR, color: "auto", fill: TINT }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: MAG, space: 8 } }, indent: { left: 200, right: 200 } });
const note = t => para([run(t, { size: 19, color: MUTED })], { spacing: { before: 80, after: 160 } });

// ---------- numbers ----------
const S = R.schemes, MC = R.mc, H = R.hold, HO = R.holdObs, CF = R.cf, V = R.validation, CAL = R.cal, D = R.data;
const T0 = MC.today.abs.paxH[0];
const vs = (s, k) => MC[s].vs[k];
const pc = s => (100 * vs(s, "paxH")[0] / T0);
const k1 = x => (Math.round(x / 100) / 10).toFixed(1) + "k";
const sgn = x => (x > 0 ? "+" : x < 0 ? "−" : "") + f0(Math.abs(x));
const rng = (s, k) => `${sgn(vs(s, k)[1])} to ${sgn(vs(s, k)[2])}`;
const dT = k => S[k].paxH - S.today.paxH, dCF = k => CF[k].paxH - S.today.paxH;
const NAMES = { rbs: "Schedule order only", today: "Today's practice", weighted: "Shu's weighted", wcap: "Shu + 60-min cap", optimal: "Cost-optimal" };
const sensBy = Object.fromEntries(R.sens.map(r => [r[0], r]));
const sv = (name, col) => sensBy[name][1][0] - sensBy[name][col][0];   // pax-h saved vs today, col 2 weighted, 3 wcap, 4 optimal
const fogPct = k => 100 * FOG.mc[k].vsToday.paxH.mean / FOG.mc.today.paxH.mean;
const AS = s => S[s].carPaxH.AS;

// ---------- content ----------
const C = [];
C.push(new Paragraph({ spacing: { before: 600, after: 120 }, children: [run("RESEARCH REPORT · DECEMBER 2026 · STUDY 2", { size: 18, color: MUTED, characterSpacing: 20 })] }));
C.push(new Paragraph({ spacing: { after: 160 }, children: [run("Who Lands First in a Storm?", { size: 60, bold: true, color: NAVY })] }));
C.push(new Paragraph({ spacing: { after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: MAG, space: 8 } },
  children: [run("Arrival-slot rules on San Francisco's worst delay day of 2024, replayed flight by flight on a rebuilt, calibrated simulator with real seats and real ticket connections", { size: 28, color: "33393F" })] }));
C.push(para([b("Author: "), run("Shu Fei, with analysis and simulation by Claude")]));
C.push(para([b("Case: "), run("San Francisco International (SFO), Thursday 21 November 2024, atmospheric river and south-east gales; ground delay program 07:00 to 23:51 PST, one revision, one ground stop")]));
C.push(para([b("Follows: "), run("\"Who Lands First?\" (study 1, SFO fog day of 26 September 2023). Code: repository atc-slot-allocation, folder sfo-storm-gdp-2024")]));
C.push(para([run("Tags used throughout: ", { color: MUTED, size: 19 }), run("[H: source]", { color: BLUE, size: 19 }), run(" hard data read from a cited source; ", { color: MUTED, size: 19 }), run("[E: reasoning]", { color: MAG, size: 19 }), run(" estimate, assumption or model output; ", { color: MUTED, size: 19 }), run("[C]", { color: MAG, size: 19 }), run(" calibrated to the real day.", { color: MUTED, size: 19 })]));
C.push(sp(200));
C.push(new Paragraph({ spacing: { after: 100 }, children: [b("Contents")] }));
const TOC = ["1. Summary of findings", "2. Why this day", "3. The case: SFO, 21 November 2024", "4. Data: what is real and what is estimated", "5. The model, version 2", "6. Does the model reproduce the real day?", "7. Results", "8. Sensitivity", "9. Fog day against storm day", "10. Discussion", "11. Where the evidence is weak", "12. What to test next", "13. Sources", "Appendix A. Parameter register"];
for (const t of TOC) C.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 240 }, children: [run(t, { size: 21 })] }));
C.push(new Paragraph({ children: [new PageBreak()] }));

// 1 summary
C.push(h1("1. Summary of findings"));
C.push(para([run(`The question is the same as in study 1: in a weather ground delay program, does ranking held flights by who is hurt most by waiting beat the FAA's first-scheduled, first-served rule? This time the day is far harder (a 17-hour program instead of under 3), the baseline is what actually happens today (schedule order plus airline swaps plus compression), and passengers and connections come from real BTS seat counts and ticket samples instead of estimates. Every number below is the mean of ${R.n} simulated versions of the day, with the 5 to 95% range in brackets `), tagE("Sections 5 and 6")]));
C.push(num([b(`Shu's weighted rule cut passenger delay by about ${f1(-pc("weighted"))}%, on every one of the ${R.n} simulated days. `), run(`Against today's practice it saved ${f0(-vs("weighted", "paxH")[0])} passenger-hours (${f0(-vs("weighted", "paxH")[2])} to ${f0(-vs("weighted", "paxH")[1])}), ${f0(-vs("weighted", "misconnect")[0])} missed connections (about ${Math.round(-100 * vs("weighted", "misconnect")[0] / MC.today.abs.misconnect[0])}%), ${f0(-vs("weighted", "stranded")[0])} passengers stranded overnight and $${f1(-vs("weighted", "cost")[0] / 1e6)} million of delay cost. The program, the runway and the weather were identical; only the order changed.`)]));
C.push(num([b(`That is about half of what a perfect allocation could do. `), run(`A cost-optimal assignment saved ${f0(-vs("optimal", "paxH")[0])} passenger-hours (${f1(-pc("optimal"))}%), but it lets missed connections rise slightly and holds its worst flights longer. Shu's rule is a simple score that gets halfway to the optimum and does better on connections.`)]));
C.push(num([b("On a long program the weighted rule starves small flights, and Alaska pays. "), run(`The aging term stops growing after two hours, so in a 17-hour queue a 55-seat regional jet never outranks a full narrowbody. Alaska's 61 held flights, mostly 65-seat regional jets, waited ${H.weighted.by.AS[1]} minutes at the gate on average instead of ${H.today.by.AS[1]}; ${H.weighted.by.AS[2]} of them waited over 4 hours and the worst over 17 hours. Alaska's passengers lost ${f0(AS("weighted") - AS("today"))} passenger-hours while everyone else gained ${f0(-(dT("weighted")) + AS("weighted") - AS("today"))}. A 60-minute fairness cap cuts Alaska's loss by more than half and keeps ${Math.round(100 * vs("wcap", "paxH")[0] / vs("weighted", "paxH")[0])}% of the saving.`)]));
C.push(num([b("Real ticket data shrank the problem and the gain. "), run(`Replacing estimated connections with DB1B tickets showed that only ${Math.round(100 * D.db1b.connShareByFamily.UA)}% of United's domestic passengers into SFO connect there (the estimate was 33%), and under 1% for Delta, American and Southwest. Missed connections in the baseline fell from about 5,300 to ${f0(S.today.mis)}, and the weighted rule's saving fell from ${f0(-EST.mc_vsToday_paxH.weighted[0])} to ${f0(-vs("weighted", "paxH")[0])} passenger-hours. The direction held; the size was overstated by a third.`)]));
C.push(num([b("Other levers are as big or bigger than the order. "), run(`Airline slot swaps, which already happen, are worth ${f0(dCF("noSubstitution"))} passenger-hours on this day, about twice the weighted rule's addition. Empty seats to rebook stranded passengers onto are worth ${f0(dCF("noEmptySeats"))}. Running the program at all, rather than queuing everyone in the air, is worth ${f0(dCF("noProgram"))} and avoids about ${f0(CF.noProgram.diverted)} diversions. One surprise: compression, which refills vacated slots, cost ${f0(-dCF("noCompression"))} passenger-hours here, because the program rate stayed above what the runway was really landing.`)]));
C.push(callout([b("Bottom line. "), run("On a severe day the weighted priority is a real, robust gain of about 5% in passenger delay and 8% in missed connections, roughly eight times its effect on the fog day. It should not be used as specified: the aging term must keep growing, or a hard cap on any flight's extra wait must be built in, or small-airline passengers will carry the cost. The cap version is the one worth proposing.")]));

// 2 why this day
C.push(h1("2. Why this day"));
C.push(para([run("Study 1 used a typical morning fog program. Its result was positive but small once airline swaps were modelled (about 0.6% of passenger delay). A rule that reorders a queue can only matter when the queue is long, so the obvious next test is the longest queue SFO had in recent years.")]));
C.push(table(["", "Study 1: fog day", "Study 2: storm day"], [
  ["Date", "Tue 26 Sep 2023", "Thu 21 Nov 2024, week before Thanksgiving"],
  ["Cause", "Marine stratus, one landing stream", "Atmospheric river and south-east gales; arrivals on runway 19"],
  ["Program", "36/h, 08:30 to 11:13", "28/h, 07:00 to 23:51; cut to 22/h at 14:00; re-issued at 19:34"],
  ["Ground stop", "none", "18:43 to 20:15, every departure from the four western centres"],
  ["FAA average delay at issue", "41 min", "172 min, 205 min after re-issue"],
  ["Flights held by the program (model)", "52", `${S.today.controlled}`],
  ["SFO delays that day (FlightAware)", "", "564, the second-worst day of 2024 after 22 Nov (599)"],
], [2600, 2900, 3860]));
C.push(note("Sources: FAA ATCSCC advisories; San Francisco Chronicle analysis of FlightAware data; Crisis24 (172-minute average on the morning of 21 Nov). The 22 Nov program was longer but began before midnight on the 21st and ran into a third day, which makes its boundaries less clean to model."));

// 3 case
C.push(h1("3. The case: SFO, 21 November 2024"));
C.push(para([run("A strong south-easterly flow forces SFO onto runway 19 for arrivals, a configuration it rarely uses. The FAA's rate table for 19L in-trail arrivals with 10L/R departures is 28 an hour in any weather "), tagH("FAA SFO rate table via NBAA"), run("; on a single runway with departures on 10R it falls further. Gusts reached 31 kt in the METARs and rain fell on and off all day "), tagH("KSFO METAR, Iowa Environmental Mesonet"), run(".")]));
C.push(h2("3.1 Timeline"));
C.push(table(["Time (PST)", "Source", "Event"], [
  ["20 Nov 18:13", "ADVZY 009", "Previous day's program revised: 28/h, average 184, max 909; cancelled 22:48"],
  ["05:20", "ADVZY 025", "Program issued: arrivals 07:00 to 23:59, 28/h (48 in the last hour), average 172, max 309 min. ARR 19L/R, DEP 10L/R. Exempt by status; scope all contiguous US plus Edmonton, Vancouver, Calgary"],
  ["12:50", "ADVZY 074", "Proposed extension; anticipated average 193, max 1,118 min"],
  ["13:22", "ADVZY 077", "Revision: 22/h from 14:00, then 28/h; arrivals on 19L only, departures 10R; average 178, max 1,118"],
  ["18:35", "ADVZY 013", "Airborne holding up to 30 min, compacted demand"],
  ["18:53", "ADVZY 014", "Ground stop 18:43 to 20:15 for departures in ZLA, ZLC, ZOA and ZSE"],
  ["19:34", "ADVZY 017", "Program re-issued 18:00 to 23:59 at 28/h, ground stop cancelled; average 205, max 971"],
  ["23:51", "ADVZY 025 (22 Nov)", "Program cancelled"],
], [1400, 1700, 6260]));
C.push(...img("figures/fig1_day.png", 6.4, "Figure 1. Wind, gusts and rain from hourly KSFO reports (top); the program rate as advised, the realised arrival rate the model fitted, and the real landings per hour by the airlines in the BTS data (bottom). Shaded: ground stop."));
C.push(h2("3.2 Traffic"));
C.push(para([run(`The case covers ${R.counts.hubArr} SFO arrivals and ${R.counts.hubDep} departures on the day (${R.counts.core} flights, about ${f0(R.counts.paxCore)} passengers on board), plus every other leg flown by the ${811} aircraft that touched SFO, from the evening before to the morning after: ${f0(R.counts.legs)} legs in all `), tagH("BTS On-Time, Nov 2024"), run(`. ${V.cxl.arr} arrivals and ${V.cxl.dep} departures were cancelled and ${V.divObs} arrivals diverted `), tagH("BTS"), run(". By brand: United 473 flights, Alaska 140, Delta 85, American 73, Southwest 46, Frontier 29, JetBlue 28, Hawaiian 4.")]));
C.push(table(["Airline (brand)", "SFO flights", "Held by the program (model)", "Mean seats, held flights"], [
  ["United (incl. SkyWest United Express)", "473", `${H.today.by.UA[0]}`, "mainline 105 to 205, regional 46 to 65"],
  ["Alaska (incl. Horizon, SkyWest)", "140", `${H.today.by.AS[0]}`, "regional 55 to 68, mainline 114 to 144"],
  ["Delta", "85", `${H.today.by.DL[0]}`, "60 to 171"], ["American", "73", `${H.today.by.AA[0]}`, "64 to 167"],
  ["Southwest", "46", `${H.today.by.WN[0]}`, "116 to 150"], ["Frontier", "29", `${H.today.by.F9[0]}`, "134 to 177"], ["JetBlue", "28", `${H.today.by.B6[0]}`, "124 to 129"],
], [3460, 1500, 2100, 2300], { numeric: false }));
C.push(note("Passengers per flight are T-100 route averages for November 2024 (seats per departure times load factor), shown here as the range across held flights."));

// 4 data
C.push(h1("4. Data: what is real and what is estimated"));
C.push(para([run("The workspace that runs the analysis cannot reach the BTS or FAA websites, so all public data was downloaded, unzipped and processed inside a browser on Shu's laptop, and only the results were brought back. Nothing was saved to disk on the laptop.")]));
C.push(table(["Input", "Status", "Source and how it was used"], [
  [b("Flights, times, cancellations, diversions, tail numbers"), "Real [H]", "BTS On-Time (Marketing Carrier), Nov 2024: every leg of the 811 aircraft that touched SFO, 20 to 22 Nov"],
  [b("Program timeline and rates"), "Real [H]", "FAA ATCSCC advisories 009 to 025, 20 to 22 Nov; replayed at their issue times"],
  [b("Weather"), "Real [H]", "KSFO METARs, Iowa Environmental Mesonet"],
  [b("Seats and load factors"), "Real [H], new", `BTS T-100 Domestic Segment, Nov 2024: route averages for ${f0(D.t100.matchedLegs)} of ${f0(D.t100.legs)} legs; SFO flights average ${D.t100.coreSeatsMean} seats and ${f1(100 * D.t100.coreLF)}% full`],
  [b("Connections"), "Real tickets [H], new", `BTS DB1B Market, Q4 2024: ${f0(D.db1b.rows)} itineraries read, ${f0(D.db1b.sfoMarkets)} passing through SFO; share of each airline's origin-to-SFO passengers continuing to each destination (${f0(D.db1b.odEntries)} origin-destination shares). A 10% sample of tickets, averaged over the quarter`],
  [b("Which inbound connects to which outbound flight"), "Estimated [E]", "Shares are spread over same-airline departures 35 to 240 min later, weighted by seats and shorter layovers"],
  [b("Realised runway rate, background traffic"), "Calibrated [C]", "Fitted so that the model reproduces the real hourly landings and delays (Section 6)"],
  [b("Airline behaviour, costs"), "Estimated [E]", "Swaps minimise each airline's expected cost; cancellations known 2 h ahead; dollar values from FAA guidance"],
], [2700, 1500, 5160]));
C.push(h2("4.1 What changed when real seats and tickets replaced the estimates"));
C.push(para([run("The first full run used estimates: published seat counts times an 83.5% industry load factor, and connecting shares per airline from airport consultancy ranges. Swapping in the real data changed the picture more than any modelling choice did:")]));
C.push(table(["Quantity", "Estimated inputs", "Real T-100 and DB1B", "Change"], [
  ["Load factor, SFO flights", "83.5%", `${f1(100 * D.t100.coreLF)}%`, "planes emptier"],
  ["United passengers connecting at SFO (domestic)", "33%", `${f1(100 * D.db1b.connShareByFamily.UA)}%`, "a third lower"],
  ["Alaska / Delta / American / Southwest", "8% / 7% / 7% / 5%", `${f1(100 * D.db1b.connShareByFamily.AS)}% / ${f1(100 * D.db1b.connShareByFamily.DL)}% / ${f1(100 * D.db1b.connShareByFamily.AA)}% / ${f1(100 * D.db1b.connShareByFamily.WN)}%`, "almost none outside United"],
  ["Missed connections, today's practice", f0(EST.base_misconnect.today), f0(S.today.mis), "−70%"],
  ["Passenger-hours, today's practice", f0(EST.base_paxH.today), f0(S.today.paxH), "−21%"],
  ["Weighted rule saving vs today (MC mean)", f0(-EST.mc_vsToday_paxH.weighted[0]), f0(-vs("weighted", "paxH")[0]), "−25%"],
  ["Cost-optimal saving vs today (MC mean)", f0(-EST.mc_vsToday_paxH.optimal[0]), f0(-vs("optimal", "paxH")[0]), "about the same"],
], [3300, 1900, 2100, 2060], { numeric: false }));
C.push(para([run(`Only ${f1(100 * D.db1b.crossAirlineShareOfConnections)}% of domestic connections at SFO switch airline family, which supports modelling connections within one airline. DB1B covers domestic tickets only, so connections onto international departures are missing; those departures are not in the BTS on-time data either, so the model is consistent but misses the international hub role of United at SFO `), tagE("limitation, Section 11")], { spacing: { before: 140, after: 140 } }));

// 5 model
C.push(h1("5. The model, version 2"));
C.push(para("Study 1's simulator was rebuilt so that the program, the airlines and the passengers behave the way they do on a real day. The same engine runs the interactive page and produced every number here."));
C.push(table(["Study 1 (v1)", "Study 2 (v2)"], [
  ["Program planned once", "Every advisory replayed at its real time (issue, revision, ground stop, re-issue, cancellation); each re-plans only flights still on the ground, from what was known then"],
  ["Cancelled flights simply absent", "Cancellations become known 2 h before departure and hold their slots until then; compression every 30 min moves flights up into freed slots and never later"],
  ["Baseline = pure ration by schedule", "Baseline = today's practice: ration by schedule, then each airline reorders its own flights inside its own slots (slot credit substitution), plus compression"],
  ["Wheels-off exactly at the EDCT", "Wheels-off anywhere in EDCT ±5 min [H: FAA, NBAA]"],
  ["Fixed runway rate", "Realised rate per runway configuration, fitted to the real day; varies every 15 min in Monte Carlo runs"],
  ["Unlimited airborne holding", "Fuel limit: after 50 min of holding a flight diverts and returns 95 min later"],
  ["Missed connection = fixed penalty", "Missed-connection and cancelled-flight passengers rebooked onto real empty seats on later same-airline flights, earliest disrupted first; otherwise stranded overnight"],
  ["Estimated passengers and connections", "T-100 seats and load factors; DB1B ticket-based connections"],
  ["One deterministic run", `${R.n} versions of the day with common random numbers (EDCT compliance, taxi and flight times, runway rate); means, 5 to 95% ranges, share of days each rule wins`],
], [3000, 6360]));
C.push(h2("5.1 Five allocation rules"));
C.push(bullet([b("Schedule order only (RBS). "), run("Held flights in order of scheduled arrival, each taking the earliest free slot it can reach. Shown for reference; not what happens in practice.")]));
C.push(bullet([b("Today's practice. "), run("RBS, then each airline reassigns its own slots among its own flights to minimise its expected cost; slots it cannot use go back to the pool. Compression refills vacated slots, giving the releasing airline first call.")]));
C.push(bullet([b("Shu's weighted rule. "), run("Each slot, in time order, goes to the eligible flight with the highest score, with the same weights as study 1:")]));
C.push(eqImg("figures/eq_score.png", 5.2));
C.push(para([run("where "), i("s"), run(" marks a special flight (none in the data) and the other features are scaled to 0 to 1: connections at risk "), i("ĉ"), run(", later legs of the same aircraft "), i("d̂"), run(", passengers on board "), i("p̂"), run(", and time already waited "), i("ŵ"), run(" (slot minus earliest arrival, divided by 120 minutes, capped at 1). Connections at risk weight each group of connecting passengers by how little slack it has:")]));
C.push(eqImg("figures/eq_conn.png", 4.6));
C.push(para([run("and the connecting counts now come from tickets:")]));
C.push(eqImg("figures/eq_share.png", 5.6));
C.push(bullet([b("Shu + 60-minute cap. "), run("The weighted rule, except that no flight may be placed more than 60 minutes after the slot today's practice would give it; a flight that reaches that deadline takes the slot before any higher scorer:")]));
C.push(eqImg("figures/eq_cap.png", 3.6));
C.push(bullet([b("Cost-optimal benchmark. "), run("Minimises expected cost over all held flights and slots, solved exactly with the Hungarian algorithm, where "), i("L"), run(" is lateness at the gate, "), i("G"), run(" time held on the ground, "), i("n"), run(" connecting passengers with slack "), i("σ"), run(", and later legs of the same aircraft add their passengers' lateness. A benchmark with perfect information, not a proposal.")]));
C.push(eqImg("figures/eq_cost.png", 6.2));
C.push(h2("5.2 Flight physics, passengers and rebooking"));
C.push(para([run("A minute-by-minute replay moves every aircraft through gate, taxi, flight, holding and turn. Each flight's next leg waits for its aircraft (minimum turns 30, 40 and 75 min for regional, narrowbody and widebody "), tagE("industry typical"), run("). Delays the airlines reported as their own cause are carried as given "), tagH("BTS"), run(". Passengers who miss a connection, or whose flight was cancelled, are rebooked in order of disruption onto empty seats on later same-airline flights to their destination; when none are left that day they are stranded overnight and fly the next morning "), tagE("rebooking rule"), run(". Passenger-hours count every passenger's delay at their final destination, including stranded passengers' overnight wait.")]));

// 6 validation
C.push(h1("6. Does the model reproduce the real day?"));
C.push(para([run(`Two things cannot be observed: how many arrivals an hour the runway really managed in each configuration, and how much traffic is missing from the BTS data (foreign airlines, cargo, business jets). Both were fitted by coordinate descent so that today's practice reproduces the real day's hourly landings, mean arrival delay and the held flights' departure delay (${CAL.evals} model runs) `), tagE("calibration")]));
C.push(table(["Fitted quantity", "Advised", "Fitted"], [
  ["Arrival rate to 14:00, 19L/R", "28/h", `${CAL.rates[0]}/h`], ["14:00 to 18:00, 19L only", "22/h", `${CAL.rates[1]}/h`],
  ["18:00 to 20:15, holding allowed", "28/h", `${CAL.rates[2]}/h`], ["After 20:15", "28/h", `${CAL.rates[3]}/h`],
  ["Background arrivals not in BTS data", "n/a", `${CAL.bg} per hour, 06:00 to 24:00`],
], [4360, 2500, 2500]));
C.push(table(["Check", "Real", "Model"], [
  ["Hourly landings, airlines in the data: typical gap (RMSE)", "", `${f1(CAL.rmse)} flights/h`],
  ["SFO arrivals: mean arrival delay, min", f1(V.arr[0]), f1(V.arr[1])],
  ["SFO arrivals: median / 90th percentile, min", `${V.arr[2]} / ${V.arr[4]}`, `${V.arr[3]} / ${V.arr[5]}`],
  ["Held flights: mean departure delay, min", f1(V.ctrl[0]), f1(V.ctrl[1])],
  ["Held flights leaving more than 4 h late", `${HO.over4h}`, `${H.today.over4h}`],
  ["SFO departures: mean departure delay, min", f1(V.hubDep[0]), f1(V.hubDep[1])],
  ["Diversions of SFO arrivals", `${V.divObs}`, `${V.divSim} in the base run; ${f1(MC.today.abs.diverted[0])} on average (0 to ${MC.today.abs.diverted[2]})`],
  ["Per-flight arrival delay: mean absolute error, min", "", f1(V.arr[6])],
], [5160, 2100, 2100]));
C.push(...img("figures/fig2_landings.png", 6.3, "Figure 2. Landings per hour by the airlines in the BTS data: real (bars) and the model under today's practice (line). Background traffic is excluded from both."));
C.push(...img("figures/fig9_valid.png", 6.3, "Figure 3. Mean arrival delay by scheduled hour, and the three averages used as checks."));
C.push(para([b("What fits and what does not. "), run(`Averages, percentiles and the hourly pattern match well; the tail of very long holds is close (${H.today.over4h} flights over 4 h against ${HO.over4h} real). Individual flights scatter by about ${Math.round(V.arr[6])} minutes, because airlines' own decisions (which flights to swap, cancel or hold for crews) are not reproduced one by one, so single-flight stories are illustrative. Departure delays at SFO are ${Math.round(V.hubDep[0] - V.hubDep[1])} minutes too low: the departure side was not calibrated and crew and gate knock-ons are missing. Diversions are too rare in the base run.`)]));
C.push(para([b("The FAA's 172 minutes. "), run(`The advisory's average delay (172, later 205) is far above the model's average assigned delay (${f1(S.today.avg)} min). They measure different things: the FAA figure is the planning tool's estimate at issue, over flights still to be controlled, before cancellations, swaps and compression; the model's figure is the delay beyond each flight's earliest possible arrival in the final plan. The comparable real measure, held flights' actual departure delay (${f1(V.ctrl[0])} min), is matched to within about 10 minutes. Crisis24's 172-minute figure for the morning repeats the advisory number `), tagH("Crisis24"), run(", so it is not an independent check.")]));

// 7 results
C.push(h1("7. Results"));
C.push(h2(`7.1 The five rules across ${R.n} versions of the day`));
const rows71 = ["rbs", "today", "weighted", "wcap", "optimal"].map(s => [NAMES[s], f0(MC[s].abs.paxH[0]), s === "today" ? "" : `${sgn(vs(s, "paxH")[0])} (${rng(s, "paxH")})`, f0(MC[s].abs.misconnect[0]), f0(MC[s].abs.stranded[0]), f1(MC[s].abs.cost[0] / 1e6), s === "today" ? "" : `${Math.round(100 * vs(s, "paxH")[3])}%`]);
C.push(table(["Rule", "Passenger-hours", "Change vs today (5 to 95%)", "Missed conn.", "Stranded overnight", "Cost, $M", "Days better"], rows71, [1500, 1150, 2650, 1050, 1050, 850, 1110], { numeric: true, highlight: [2] }));
C.push(note(`Means of ${R.n} runs with common random numbers, so differences between rules are measured on identical days. Passenger-hours include about ${k1(S.today.cxl)} hours of passengers whose flights were cancelled, which every rule shares.`));
C.push(...img("figures/fig4_compare.png", 6.5, "Figure 4. Change against today's practice. Bars are means, lines the 5 to 95% range across simulated days."));
C.push(para([run(`Every rule that weighs passengers beats today's practice on every simulated day. Schedule order alone is ${f0(vs("rbs", "paxH")[0])} passenger-hours worse than today, which is the value of the swaps airlines already make. Shu's rule adds a further ${f0(-vs("weighted", "paxH")[0])}, the cap version ${f0(-vs("wcap", "paxH")[0])}, and the optimum ${f0(-vs("optimal", "paxH")[0])}. Shu's rule cuts missed connections more than the optimum does (${f0(vs("weighted", "misconnect")[0])} against ${sgn(vs("optimal", "misconnect")[0])}), because it ranks connections explicitly while the optimiser trades them for lateness of full flights.`)]));
C.push(h2("7.2 Where the queue waited"));
C.push(...img("figures/fig3_state.png", 6.3, "Figure 5. SFO-bound flights held at their origin, in the air, and holding near SFO, under today's practice (15-minute steps)."));
C.push(para([run(`Thirty to forty flights were held on the ground at any moment from 14:00 to 23:00, with 50 to 80 more en route. Holding near SFO peaked at about 17 flights around 19:00, after the FAA allowed 30 minutes of airborne holding and then stopped departures from the West. The weighted rule cut airborne holding by about ${f0(-vs("weighted", "airHoldH")[0])} aircraft-hours, because it lands well-connected flights that are not then waiting for slots behind small ones.`)]));
C.push(h2("7.3 Who pays: fairness"));
C.push(...img("figures/fig5_fair.png", 6.4, "Figure 6. Time held at the gate by the 328 held flights that operated: percentiles (left; dotted: real departure delay of the same flights) and the number held over 4 hours (right)."));
C.push(...img("figures/fig6_airlines.png", 6.4, "Figure 7. Average time held at the gate by airline."));
C.push(para([run(`The weighted rule shortens the wait for most flights (median ${H.weighted.holdQ[10]} min against ${H.today.holdQ[10]} today) but lengthens the very end of the queue. Under today's practice ${H.today.over8h} flights wait over 8 hours; under Shu's rule ${H.weighted.over8h}; with the cap ${H.wcap.over8h}. The cause is the aging term. It reaches its maximum of 0.3 after two hours. A fully aged 55-seat flight with few connections then scores about 0.45, which any fuller flight that has waited a little, or carries connections or later legs, can beat; on a day when the queue never empties there is always such a flight, until the program ends. Ration by schedule never holds anyone over 4 hours; airline swaps (today's practice) and every passenger-weighted rule do.`)]));
C.push(table(["Airline", "Held flights", "Today: avg hold, min", "Shu: avg hold", "Shu + cap", "Optimal", "Passenger-hours, today → Shu"], ["UA", "AS", "DL", "AA", "WN", "F9", "B6"].map(c => [({ UA: "United", AS: "Alaska", DL: "Delta", AA: "American", WN: "Southwest", F9: "Frontier", B6: "JetBlue" })[c], `${H.today.by[c][0]}`, `${H.today.by[c][1]}`, `${H.weighted.by[c][1]}`, `${H.wcap.by[c][1]}`, `${H.optimal.by[c][1]}`, `${f0(S.today.carPaxH[c])} → ${f0(S.weighted.carPaxH[c])}`]), [1300, 1000, 1350, 1150, 1100, 1000, 2460], { numeric: true, highlight: [1] }));
C.push(para([run(`Alaska is the clear loser: many of its held flights were 55 to 68-seat regional jets from Southern California and the Northwest, and its passengers' delay roughly doubles (${f0(AS("today"))} to ${f0(AS("weighted"))} passenger-hours). Southwest, Frontier and American, flying full narrowbodies, gain the most. United is roughly unchanged: its mainline flights gain and its United Express flights lose, as in study 1. The cap brings Alaska to ${f0(AS("wcap"))}.`)], { spacing: { before: 140, after: 140 } }));
C.push(h2("7.4 Flight by flight"));
const FC = R.flightCols, fi = n => FC.indexOf(n);
const flRows = R.flights.map(r => [`${r[fi("fn")]} from ${r[fi("org")]}`, `${r[fi("pax")]}`, `${r[fi("connPax")]}`, `${r[fi("today_delay")]} / ${r[fi("today_late")] ?? "cxl"}`, `${r[fi("weighted_delay")]} / ${r[fi("weighted_late")] ?? "cxl"}`, `${r[fi("wcap_delay")]} / ${r[fi("wcap_late")] ?? "cxl"}`, `${r[fi("obs_dep_delay")]}`]);
C.push(table(["Flight", "Pax", "Connecting", "Today: assigned / arrival delay", "Shu", "Shu + cap", "Real dep. delay"], flRows, [1900, 700, 1100, 1650, 1300, 1300, 1410], { numeric: true }));
C.push(note("Assigned delay is the program delay in the last plan before the flight left; arrival delay is minutes late at the gate, which also includes waiting when a later re-plan pushed the flight back, holding near SFO and knock-on from the aircraft's earlier legs."));
C.push(para([run("United Express 5401 from Redding (46 passengers, 29 of them connecting) shows the intended effect: it arrives about five hours earlier under Shu's rule than under today's practice, where United swapped it behind its own larger flights. Alaska 3380 from Palm Springs (55 passengers, 4 connecting) shows the cost: scheduled for 08:35, it is outranked all day and only released when the program is cancelled at 23:51, about 17 hours late. The cap gets it in 101 minutes late.")]));
C.push(h2("7.5 What else could have been done"));
C.push(...img("figures/fig8_counterfactual.png", 6.3, "Figure 8. Passenger-hours under alternative programs and assumptions, against today's practice as run (deterministic runs)."));
C.push(table(["Variant (today's practice unless stated)", "Passenger-hours vs today", "Diversions", "Airborne holding, h", "Stranded"], [
  ["As run", "0", `${S.today.diverted}`, `${S.today.airH}`, f0(S.today.stranded)],
  ["Shu's weighted, as run", sgn(dT("weighted")), `${S.weighted.diverted}`, `${S.weighted.airH}`, f0(S.weighted.stranded)],
  ["No ground stop", sgn(dCF("noGroundStop")), `${CF.noGroundStop.diverted}`, `${CF.noGroundStop.airH}`, f0(CF.noGroundStop.stranded)],
  ["Program as first issued (no revision, no ground stop)", sgn(dCF("issuedOnly")), `${CF.issuedOnly.diverted}`, `${CF.issuedOnly.airH}`, f0(CF.issuedOnly.stranded)],
  ["No compression", sgn(dCF("noCompression")), `${CF.noCompression.diverted}`, `${CF.noCompression.airH}`, f0(CF.noCompression.stranded)],
  ["No airline swaps (pure schedule order with compression)", sgn(dCF("noSubstitution")), `${CF.noSubstitution.diverted}`, `${CF.noSubstitution.airH}`, f0(CF.noSubstitution.stranded)],
  ["No empty seats for rebooking", sgn(dCF("noEmptySeats")), `${CF.noEmptySeats.diverted}`, `${CF.noEmptySeats.airH}`, f0(CF.noEmptySeats.stranded)],
  ["No program at all (everyone queues in the air)", sgn(dCF("noProgram")), `${CF.noProgram.diverted}`, `${CF.noProgram.airH}`, f0(CF.noProgram.stranded)],
], [3960, 1500, 1100, 1500, 1300], { numeric: true }));
C.push(bullet([b("The program earned its keep. "), run(`Without it the same day costs ${f0(dCF("noProgram"))} more passenger-hours and about ${CF.noProgram.diverted} diversions as fuel runs out in the holding stacks. The 13:22 revision to a single runway was also right: running the original plan all day adds ${f0(dCF("issuedOnly"))} passenger-hours and ${CF.issuedOnly.diverted} diversions.`)]));
C.push(bullet([b("The ground stop barely mattered in the model "), run(`(${sgn(dCF("noGroundStop"))} passenger-hours without it), since the program had already metered most western departures. The model may underplay it because diversions are too rare (Section 6).`)]));
C.push(bullet([b("Compression hurt. "), run(`Refilling vacated slots assumes the runway can land the program rate. On this day the fitted runway rate (${CAL.rates[0]}, then ${CAL.rates[1]}) sat below the advised rate (28, then 22), so filled slots turned into airborne holding: ${S.today.airH} aircraft-hours with compression against ${CF.noCompression.airH} without. This is a model finding that depends on the calibrated rates and should be checked against real holding data.`)]));
C.push(bullet([b("Rebooking capacity is the biggest single lever. "), run(`If no empty seats were available, stranded passengers would rise from ${f0(S.today.stranded)} to ${f0(CF.noEmptySeats.stranded)} and passenger-hours by ${f0(dCF("noEmptySeats"))}. On a Thanksgiving-week Thursday with planes 78% full this is where most of the passenger harm sits.`)]));

// 8 sensitivity
C.push(h1("8. Sensitivity"));
C.push(...img("figures/fig7_sens.png", 6.4, "Figure 9. Passenger-hours saved against today's practice when one assumption changes at a time (deterministic runs)."));
const sRows = R.sens.map(r => [r[0], f0(r[1][0] - r[2][0]), f0(r[1][0] - r[3][0]), f0(r[1][0] - r[4][0]), `${f0(r[1][1] - r[2][1])}`, `${f0(r[1][5])} / ${f0(r[2][5])}`]);
C.push(table(["Case", "Shu saves, pax-h", "Shu + cap saves", "Optimal saves", "Fewer misconnects, Shu", "Worst assigned delay, today / Shu"], sRows, [3060, 1200, 1200, 1200, 1300, 1400], { numeric: true }));
C.push(sp());
C.push(bullet([b("Robust: "), run(`Shu's saving stays between ${f0(Math.min(...["Connections 25% fewer than tickets show", "Fuller planes: 10% fewer resellable seats", "Diversion after 35 min holding", "Compression every 15 min", "Cancellations known 4 h ahead"].map(n => sv(n, 2)))) } and ${f0(Math.max(...["Connections 35% more than tickets show", "Cancellations known 4 h ahead"].map(n => sv(n, 2))))} passenger-hours across connection levels, rebooking capacity, diversion fuel, compression frequency and cancellation notice.`)]));
C.push(bullet([b("Airline swaps set the baseline: "), run(`if airlines did not swap, Shu's rule would save ${f0(sv("No airline substitution in today", 2))} passenger-hours, three times as much. Much of a weighted rule's gain is already captured by airlines inside their own slots.`)]));
C.push(bullet([b("Connections alone is a trap, again: "), run(`ranking only on connections prevents the most missed connections but loses ${f0(-sv("Weights: connections only", 2))} passenger-hours, because it promotes regional flights with a few tight connections over full aircraft. Study 1 found the same on a smaller scale.`)]));
C.push(bullet([b("Passengers alone, or no aging, does slightly better on time "), run(`(${f0(sv("Weights: passengers only", 2))} and ${f0(sv("Weights: no aging term", 2))}), at the price of longer worst waits (and, for passengers only, more missed connections). With a cap, a passengers-only score saves ${f0(sv("Weights: passengers only", 3))}, the best of any capped variant. The weights are not tuned; Shu's ranking is a reasonable starting point but not the best one for a long program.`)]));
C.push(bullet([b("The cap's price is modest: "), run(`a 120-minute cap keeps ${f0(sv("Fairness cap 120 min", 3))} of the saving, a 60-minute cap ${f0(sv("Base case", 3))}, a 30-minute cap ${f0(sv("Fairness cap 30 min", 3))}.`)]));

// 9 fog vs storm
C.push(h1("9. Fog day against storm day"));
C.push(...img("figures/fig10_fogstorm.png", 6.2, "Figure 10. Passenger-hours against today's practice on the same engine, as a share of today's total: the 2023 fog day (30 simulated days) and the 2024 storm day (100)."));
C.push(para([run(`On the same engine the weighted rule's effect grows from ${f1(fogPct("weighted"))}% on the fog day to ${f1(pc("weighted"))}% on the storm day, and the optimum's from ${f1(fogPct("optimal"))}% to ${f1(pc("optimal"))}%. Two things drive it. A long program keeps a queue in place for hours, so the order of the queue decides more of the outcome. And a long queue crosses airlines: within one airline's slots the airline can already put its best flights first, but only a cross-airline rule can move a full Southwest flight ahead of a nearly empty regional jet of another airline. The same length is what exposes the starvation problem, which never appeared in a 2.7-hour program.`)]));

// 10 discussion
C.push(h1("10. Discussion"));
C.push(h3("What the study supports"));
C.push(para("A passenger-weighted priority is worth pursuing for long programs, and the gain is real on a severe day: about 12,000 passenger-hours and 130 missed connections on one day at one airport, consistent across every simulated variation of the day. On short programs it is close to zero once airline swaps are counted."));
C.push(h3("What would have to change"));
C.push(bullet([b("Aging that does not stop. "), run("The waited term should keep growing, or a hard limit on any flight's extra wait must be part of the rule. The 60-minute cap against today's slot is one practical form; a cap on absolute ground delay is another to test.")]));
C.push(bullet([b("Weights for the job. "), run("On this day passengers on board mattered more than connections; with real tickets, connections are concentrated in United and are already protected by United's own swaps.")]));
C.push(bullet([b("Data and trust. "), run("The FAA does not see passenger counts or itineraries. Airlines would have to share them for every program, and the counts would need auditing, because any score an airline can raise invites gaming.")]));
C.push(bullet([b("Equity. "), run("A cross-airline rule moves delay from small aircraft, small communities and regional brands to everyone else. A cap limits this, but the political argument is the main obstacle, not the arithmetic.")]));
C.push(h3("The levers outside the order"));
C.push(para("On this day the airline swaps that already happen, the program itself, and above all the number of empty seats available to rebook disrupted passengers each matter as much as or more than a new slot rule. The compression result suggests that metering at a rate the runway can really hold, rather than the advised rate, would have reduced airborne holding; that is a planning question as much as an allocation one."));

// 11 weak
C.push(h1("11. Where the evidence is weak"));
for (const t of [
  "One day at one airport. The storm day is extreme by design; other airports, weather types and airline mixes may differ.",
  "Itineraries are modelled, not observed. DB1B gives the share of an airline's passengers from each origin who continue to each destination, averaged over a quarter and sampled at 10%; which inbound flight feeds which outbound flight on the day is estimated. International connections are missing.",
  "Airlines' choices are stylised. Swaps are modelled as each airline minimising its own expected cost; real dispatchers also weigh crews, gates and aircraft. Cancellations are replayed as they happened and do not react to the rule being tested; under any rule, an airline would probably cancel a flight facing a 17-hour hold, so the extreme waits overstate the harm in passenger-hours but not the unfairness.",
  "Calibrated, not observed: realised runway rates and background traffic (7 an hour). The compression finding depends on them.",
  "Departure delays at SFO are underestimated by about 14 minutes and diversions are too rare, so outbound knock-on effects are probably understated for every rule alike.",
  "Single flights scatter by about 80 minutes against reality; per-flight stories are illustrative.",
  "Costs: overnight ($150 per passenger), diversion ($15,000) and misconnect handling ($50) are estimates; passenger-hour results do not depend on them.",
]) C.push(bullet(t));

// 12 next
C.push(h1("12. What to test next"));
for (const t of [
  "Replace the capped aging term with one that keeps growing, and with a cap on absolute ground delay; compare fairness and savings.",
  "Search the weights for long programs (passengers on board, connections, downstream legs, waiting) with the cap in place.",
  "Let airlines cancel flights whose assigned delay passes a threshold, so that starvation turns into cancellations as it would in reality.",
  "Check the compression result against real airborne holding and diversion data (for example ASPM or ADS-B tracks) for the same day.",
  "Run the 22 November program and one long East Coast thunderstorm program (Newark or LaGuardia) to see whether the storm-day pattern repeats.",
]) C.push(num(t, "num2"));

// 13 sources
C.push(h1("13. Sources"));
const ADV = (n, date, td) => `https://www.fly.faa.gov/adv/adv_otherdis?advn=${n}&adv_date=${date}&facId=*&title=*&titleDate=${td}`;
const SRC = [
  ["Case data", [
    ["BTS TranStats: On-Time Reporting, Marketing Carrier, November 2024", "https://www.transtats.bts.gov/"],
    ["BTS T-100 Domestic Segment (US carriers), November 2024", "https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FIM"],
    ["BTS DB1B Market, 2024 Q4", "https://www.transtats.bts.gov/PREZIP/Origin_and_Destination_Survey_DB1BMarket_2024_4.zip"],
    ["FAA ATCSCC Advisory 025, 21 Nov 2024 (program issued)", ADV("025", "11212024", "11/21/24")],
    ["FAA ATCSCC Advisory 077, 21 Nov 2024 (revision)", ADV("077", "11212024", "11/21/24")],
    ["FAA ATCSCC Advisory 014, 22 Nov 2024 UTC (ground stop)", ADV("014", "11222024", "11/22/24")],
    ["FAA ATCSCC Advisory 017, 22 Nov 2024 UTC (re-issue)", ADV("017", "11222024", "11/22/24")],
    ["Iowa Environmental Mesonet, ASOS/METAR archive (KSFO)", "https://mesonet.agron.iastate.edu/request/download.phtml"],
  ]],
  ["Reports of the day", [
    ["Crisis24: flight disruptions at SFO due to high winds, 21 Nov 2024", "https://crisis24.garda.com/alerts/2024/11/us-flight-disruptions-likely-at-san-francisco-international-airport-sfo-due-to-high-winds-on-nov-21-update-1"],
    ["San Francisco Chronicle: 564 and 599 delays on 21 and 22 Nov 2024 (FlightAware)", "https://www.sfchronicle.com/travel/article/sfo-flight-delay-airport-21138627.php"],
  ]],
  ["Program rules and behaviour", [
    ["FAA JO 7210.3, Ground Delay Programs", "https://www.faa.gov/air_traffic/publications/atpubs/foa_html/chap18_section_10.html"],
    ["NBAA, Ground Delay Program (EDCT compliance)", "https://nbaa.org/aircraft-operations/airspace/tfm/tools-used-for-traffic-flow-management/ground-delay-program-gdp/"],
    ["Ball, Vossen & Hoffman, Resource rationing methods for CDM", "https://bpb-us-e1.wpmucdn.com/blog.umd.edu/dist/9/604/files/2019/02/2003_JPO_UMD_CDM-Resource-Rationing-23vtzau.pdf"],
    ["Schummer & Vohra, Assignment of Arrival Slots (2013)", "https://www.kellogg.northwestern.edu/faculty/schummer/ftp/research/slots/slots-AEJM.pdf"],
    ["Barnhart, Fearing & Vaze, passenger delay modelling", "https://dspace.mit.edu/bitstream/handle/1721.1/89059/Barnhart_Modeling%20passenger.pdf"],
  ]],
  ["Costs", [
    ["FAA economic values: value of travel time", "https://www.faa.gov/regulations_policies/policy_guidance/benefit_cost/econ-value-section-1-tx-time.pdf"],
    ["FAA economic values: aircraft operating costs", "https://www.faa.gov/regulations_policies/policy_guidance/benefit_cost/econ-value-section-4-op-costs.pdf"],
  ]],
];
for (const [grp, list] of SRC) { C.push(h3(grp)); for (const [t, u] of list) C.push(bullet([link(t, u)])); }
C.push(note("Also used, without a stable link: the FAA's SFO arrival rate table for runway 19 configurations (via an NBAA briefing), and Xiong & Hansen (2013) on airline cancellations in ground delay programs. Study 1's literature list applies unchanged."));

// appendix
C.push(new Paragraph({ children: [new PageBreak()] }));
C.push(h1("Appendix A. Parameter register"));
C.push(table(["Module", "Parameter", "Value", "Tag"], [
  ["Capacity", "Realised arrival rate by configuration", `${CAL.rates.join(", ")} per h`, "C"], ["Capacity", "Background arrivals", `${CAL.bg} per h, 06:00 to 24:00`, "C"], ["Capacity", "Departure rate", "30 per h", "E"],
  ["Program", "Advisories replayed", "025, 077, 013, 014, 017, cancellation", "H"], ["Program", "EDCT compliance window", "±5 min", "H"], ["Program", "Compression", "every 30 min, 06:00 to 23:30, move-up only", "E"],
  ["Program", "Cancellation known before departure", "120 min", "E"], ["Program", "Release after cancellation", "15 min", "E"],
  ["Physics", "Nominal taxi out / in", "15 / 7 min (own BTS times when known)", "E"], ["Physics", "Minimum turn", "30 / 40 / 75 min", "E"], ["Physics", "Diversion", "after 50 min holding, back 95 min later", "E"],
  ["Monte Carlo", "Runs; spreads", `${R.n}; en-route CV 4%, taxi SD 3 min, runway rate CV 8%`, "E"],
  ["Passengers", "Seats, load factor", "T-100 route values, Nov 2024", "H"], ["Passengers", "Connections", "DB1B 2024 Q4 shares by airline, origin, destination", "H"],
  ["Passengers", "Connection window, misconnect threshold", "35 to 240 min, 15 min", "H"], ["Passengers", "Rebooking", "empty seats on later same-airline flights, else overnight", "E"],
  ["Costs", "Value of time", "$60.5/h", "E"], ["Costs", "Airborne $/min (regional, narrow, wide)", "51, 85, 175", "H"], ["Costs", "At-gate $/min", "25, 43, 88", "E"],
  ["Costs", "Misconnect, overnight, diversion", "$50, $150 per passenger, $15,000 per flight", "E"],
  ["Weights", "Special, connections, downstream, passengers, waited", "3.0, 1.0, 1.0, 0.6, 0.3", "Shu"], ["Weights", "Tightness τ, aging horizon, cap", "60 min, 120 min, 60 min", "E"],
], [1500, 3700, 3160, 1000]));

// ---------- document ----------
const doc = new Document({
  creator: "Shu Fei", title: "Who Lands First in a Storm?", description: "SFO storm-day GDP slot allocation study",
  styles: {
    default: { document: { run: { font: FONT, size: 22, color: "1D252C" } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 32, bold: true, color: NAVY }, paragraph: { spacing: { before: 360, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 26, bold: true, color: NAVY }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 23, bold: true, color: "33393F" }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 2 } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] },
    { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 300 } } } }] },
    { reference: "num2", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 300 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1300, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9360 }], children: [run("Who Lands First in a Storm? · SFO, 21 November 2024", { size: 17, color: MUTED }), run("\t", { size: 17 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 17, color: MUTED })] })] }) },
    children: C,
  }],
});
Packer.toBuffer(doc).then(buf => { fs.writeFileSync("report/Who Lands First in a Storm - SFO 21 Nov 2024.docx", buf); console.log("written", buf.length); });
