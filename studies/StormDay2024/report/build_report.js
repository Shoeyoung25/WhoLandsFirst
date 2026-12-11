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
const callout = parts => para(parts, { keepLines: true, spacing: { before: 120, after: 200, line: 300 }, shading: { type: ShadingType.CLEAR, color: "auto", fill: TINT }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: MAG, space: 8 } }, indent: { left: 200, right: 200 } });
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
const NAMES = { rbs: "Schedule order", today: "Current practice", weighted: "Shu's weighted rule", wcap: "Shu's rule + 60-min cap", optimal: "Cost-optimal" };
const sensBy = Object.fromEntries(R.sens.map(r => [r[0], r]));
const sv = (name, col) => sensBy[name][1][0] - sensBy[name][col][0];   // pax-h saved vs current practice, col 2 weighted, 3 cap, 4 optimal
const fogPct = k => 100 * FOG.mc[k].vsToday.paxH.mean / FOG.mc.today.paxH.mean;
const AS = s => S[s].carPaxH.AS;
const FOG_HELD = FOG.schemes.today.controlled, FOG_SAVE = -FOG.mc.weighted.vsToday.paxH.mean;
const STORM_HELD = S.today.controlled, STORM_SAVE = -vs("weighted", "paxH")[0];
const perFog = FOG_SAVE / FOG_HELD, perStorm = STORM_SAVE / STORM_HELD;
const single = run(" (single run)", { color: MUTED, size: 19 });

// ---------- content ----------
const C = [];
C.push(new Paragraph({ spacing: { before: 600, after: 120 }, children: [run("RESEARCH REPORT · DECEMBER 2026 · STUDY 2", { size: 18, color: MUTED, characterSpacing: 20 })] }));
C.push(new Paragraph({ spacing: { after: 160 }, children: [run("Who Lands First in a Storm?", { size: 60, bold: true, color: NAVY })] }));
C.push(new Paragraph({ spacing: { after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: MAG, space: 8 } },
  children: [run("Rethinking the landing order on one of San Francisco's two worst delay days of 2024, replayed flight by flight with real seats and real ticket connections", { size: 28, color: "33393F" })] }));
C.push(para([b("Author: "), run("Shu, with analysis and simulation by Claude")]));
C.push(para([b("Case: "), run("San Francisco International (SFO), Thursday 21 November 2024. A storm cut the airport's landing rate from 07:00 to 23:51, with one revision and one ground stop")]));
C.push(para([b("Follows: "), run("study 1, \"Who Lands First?\", a fog morning at SFO on 26 September 2023")]));
C.push(para([b("Code, data and interactive replays: "), link("github.com/Shoeyoung25/WhoLandsFirst", "https://github.com/Shoeyoung25/WhoLandsFirst")]));
C.push(para([run("Sources are tagged in the text: ", { color: MUTED, size: 19 }), run("[H: source]", { color: BLUE, size: 19 }), run(" hard data from a cited source; ", { color: MUTED, size: 19 }), run("[E: reason]", { color: MAG, size: 19 }), run(" an estimate, assumption or model output; ", { color: MUTED, size: 19 }), run("[C]", { color: MAG, size: 19 }), run(" fitted to match the real day.", { color: MUTED, size: 19 })]));
C.push(sp(200));
C.push(new Paragraph({ spacing: { after: 100 }, children: [b("Contents")] }));
const TOC = ["1. Summary of findings", "2. Background in one minute", "3. Why this day", "4. The case: SFO, 21 November 2024", "5. Data: what is real and what is estimated", "6. The model", "7. Does the model reproduce the real day?", "8. Results", "9. Sensitivity", "10. Fog day against storm day", "11. Discussion", "12. Where the evidence is weak", "13. What to test next", "14. Sources", "Appendix A. Parameter register"];
for (const t of TOC) C.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 240 }, children: [run(t, { size: 21 })] }));
C.push(new Paragraph({ children: [new PageBreak()] }));

// 1 summary
C.push(h1("1. Summary of findings"));
C.push(para("When a storm cuts how many planes an airport can land, the FAA holds inbound flights at their departure airports and hands out landing times in schedule order. Airlines then shuffle those times among their own flights. This study asks whether a different order, one that puts first the flights whose delay hurts the most people, would do better on a severe day. It replays San Francisco's storm of 21 November 2024 flight by flight under five rules; Section 2 explains the terms in one minute."));
C.push(callout([b("Reading the numbers. "), b("Passenger-hours"), run(" add up every passenger's lateness at their final destination. "), b("Current practice"), run(" is how the FAA and airlines run these programs today: schedule order, plus airline swaps, plus compression (Section 2). Findings 1, 2 and 4 are averages over 100 simulated versions of the day, with the 5 to 95% range in brackets. Those versions vary day-to-day noise such as departure timing and runway rate; the bigger unknowns are tested separately in Section 9. Airline breakdowns and what-if comparisons come from a single run and are marked; their numbers differ slightly from the averages.")]));
C.push(num([b(`Shu's weighted rule cut passenger delay by about ${f1(-pc("weighted"))}%, and came out ahead on all ${R.n} simulated days. `), run(`Against current practice it saved ${f0(STORM_SAVE)} passenger-hours (${f0(-vs("weighted", "paxH")[2])} to ${f0(-vs("weighted", "paxH")[1])}), ${f0(-vs("weighted", "misconnect")[0])} missed connections (about ${Math.round(-100 * vs("weighted", "misconnect")[0] / MC.today.abs.misconnect[0])}%), ${f0(-vs("weighted", "stranded")[0])} passengers stranded overnight and $${f1(-vs("weighted", "cost")[0] / 1e6)} million of delay cost. Same program, same runway, same weather; only the order changed.`)]));
C.push(num([b("That is about half of what a perfect allocation could do. "), run(`A cost-optimal assignment, computed with perfect information, saved ${f0(-vs("optimal", "paxH")[0])} passenger-hours (${f1(-pc("optimal"))}%) but missed slightly more connections than current practice. Shu's rule gets halfway there with a simple score, and does better on connections.`)]));
C.push(num([b("As implemented here, the rule starves small flights on a long program, and Alaska pays. "), run(`The rule gives each flight credit for time already waited, but in this model that credit stops growing after two hours (a modelling choice, not part of Shu's specification). In a 17-hour queue, a small regional jet with few connections can then be passed over all day. In a single run, Alaska's ${H.today.by.AS[0]} held flights waited ${H.weighted.by.AS[1]} minutes at the gate on average instead of ${H.today.by.AS[1]}; ${H.weighted.by.AS[2]} waited over 4 hours and the worst about 17 hours. Alaska's passengers lost ${f0(AS("weighted") - AS("today"))} passenger-hours while everyone else gained ${f0(-(dT("weighted")) + AS("weighted") - AS("today"))}. A 60-minute fairness cap cuts Alaska's loss by more than half and keeps ${Math.round(100 * vs("wcap", "paxH")[0] / vs("weighted", "paxH")[0])}% of the saving.`)]));
C.push(num([b("Real ticket data shrank the problem and the gain. "), run(`Ticket samples show that only ${Math.round(100 * D.db1b.connShareByFamily.UA)}% of United's domestic passengers into SFO change planes there (the estimate had been 33%), and under 1% for Delta, American and Southwest. With real tickets, the saving from Shu's rule fell by a quarter, from ${f0(-EST.mc_vsToday_paxH.weighted[0])} to ${f0(STORM_SAVE)} passenger-hours. The direction held.`)]));
C.push(num([b("Other levers matter as much or more "), run(`(single run). The swaps airlines already make are worth ${f0(dCF("noSubstitution"))} passenger-hours on this day, about twice what Shu's rule adds on top. Empty seats to rebook stranded passengers onto are worth ${f0(dCF("noEmptySeats"))}. Running the program at all, rather than letting every flight queue in the air, is worth ${f0(dCF("noProgram"))} and avoids about ${f0(CF.noProgram.diverted)} diversions. One result needs checking: switching off compression saved ${f0(-dCF("noCompression"))} passenger-hours in the model (Section 8.5).`)]));
C.push(callout([b("Bottom line. "), run(`On a severe day, putting the most-affected flights first is a real gain: about 5% of passenger delay and 8% of missed connections. That is far more than on a short fog morning: about ${f0(perStorm)} passenger-hours saved per held flight here, against about ${f0(perFog)} on the fog day. It needs a guard against starving small flights, either a waiting credit that keeps growing or a hard limit on any flight's extra wait. The capped version is the one worth proposing.`)]));

// 2 background
C.push(h1("2. Background in one minute"));
C.push(bullet([b("Ground delay program. "), run("When weather cuts how many planes an airport can land each hour, the FAA's Command Center holds flights bound for it at their departure airports. Waiting on the ground is cheaper and safer than circling in the air.")]));
C.push(bullet([b("Slots. "), run("The reduced landing rate becomes a list of landing times, called slots. Each held flight gets one, plus a departure time it must meet within 5 minutes either way (its EDCT, expected departure clearance time).")]));
C.push(bullet([b("Exempt flights. "), run("Flights already in the air, or departing from outside the program's area, keep their times and take slots first.")]));
C.push(bullet([b("Schedule order. "), run("The FAA's base rule, formally ration by schedule: held flights get slots in the order they were scheduled to arrive, whatever their size or passengers.")]));
C.push(bullet([b("Airline swaps and compression. "), run("Each airline may swap its own flights within its own slots, for example moving a full flight ahead of its own small one. When flights cancel, the FAA regularly compresses the list, moving later flights up into the freed slots. Schedule order plus swaps plus compression is what this report calls "), b("current practice"), run(".")]));
C.push(bullet([b("Revisions and ground stops. "), run("As the weather changes the FAA can revise the landing rate, or stop all departures to the airport for a while, a ground stop.")]));

// 3 why this day
C.push(h1("3. Why this day"));
C.push(para("Study 1 used a typical fog morning. Rerun against current practice, its gain was positive but small, about 0.6% of passenger delay. A rule that reorders a queue can only matter when the queue is long, so the next test is a very long program."));
C.push(table(["", "Study 1: fog day", "Study 2: storm day"], [
  ["Date", "Tue 26 Sep 2023", "Thu 21 Nov 2024, the week before Thanksgiving"],
  ["Cause", "Low cloud: SFO can land only one plane at a time instead of two side by side", "Atmospheric river (a long band of heavy rain) and south-east gales"],
  ["Program", "36 landings an hour, 08:30 to 11:13", "28 an hour, 07:00 to 23:51; cut to 22 at 14:00; re-issued at 19:34"],
  ["Ground stop", "none", "18:43 to 20:15 for all departures to SFO from the western US"],
  ["FAA's estimated average delay at issue", "41 min", "172 min, 205 min after re-issue"],
  ["Flights held by the program (model)", `${FOG_HELD}`, `${STORM_HELD}`],
  ["SFO delays that day (FlightAware)", "", "564, second only to 22 Nov (599) in all of 2024"],
], [2600, 2900, 3860]));
C.push(note("Sources: FAA advisories; San Francisco Chronicle analysis of FlightAware data; Crisis24. The 22 November program was longer, but it began on the 21st and ran into a third day, which makes its boundaries harder to model."));

// 4 case
C.push(h1("4. The case: SFO, 21 November 2024"));
C.push(para([run("SFO normally lands on its two west-facing runways. Strong south-easterly winds push arrivals onto runway 19, which handles fewer planes. The FAA's rate for landing one after another on 19L, with departures on 10L and 10R, is 28 an hour in any weather "), tagH("FAA SFO rate table via NBAA"), run(". With only one runway available it falls further. Gusts reached 31 knots and rain came and went all day "), tagH("KSFO weather reports, Iowa Environmental Mesonet"), run(".")]));
C.push(h2("4.1 Timeline"));
C.push(para([run("Each step below is an FAA advisory, the public notice that issues or changes a program. \"Average\" and \"max\" are the FAA's own estimates of delay per held flight, in minutes.", { size: 20, color: MUTED })]));
C.push(table(["Time (Pacific)", "Advisory", "Event"], [
  ["20 Nov 18:13", "009", "The previous day's program is revised: 28 an hour, average 184, max 909; cancelled at 22:48"],
  ["05:20", "025", "Program issued for arrivals 07:00 to 23:59 at 28 an hour (48 in the last hour); average 172, max 309. Landing on 19L and 19R, departing on 10L and 10R. Covers departures from the contiguous US plus Edmonton, Vancouver and Calgary"],
  ["12:50", "074", "Extension proposed; expected average 193, max 1,118"],
  ["13:22", "077", "Revision: 22 an hour from 14:00, then 28; landing on 19L only, departing on 10R; average 178, max 1,118"],
  ["18:35", "013", "Planes may hold in the air near SFO for up to 30 minutes"],
  ["18:53", "014", "Ground stop 18:43 to 20:15 for departures from the Los Angeles, Salt Lake City, Oakland and Seattle air traffic control regions"],
  ["19:34", "017", "Program re-issued 18:00 to 23:59 at 28 an hour; ground stop ended; average 205, max 971"],
  ["23:51", "025 (22 Nov)", "Program cancelled"],
], [1400, 1300, 6660]));
C.push(...img("figures/fig1_day.png", 6.4, "Figure 1. Wind, gusts and rain from hourly SFO weather reports (top). The landing rate the FAA set, the rate the model found the runway actually managed, and real landings per hour by the airlines in the data (bottom). Shaded: ground stop."));
C.push(h2("4.2 Traffic"));
C.push(para([run(`The case covers ${R.counts.hubArr} SFO arrivals and ${R.counts.hubDep} departures on the day (${R.counts.core} flights, about ${f0(R.counts.paxCore)} passengers on board), plus every other flight by the 811 aircraft involved, from the evening before to the morning after: ${f0(R.counts.legs)} flights in all `), tagH("BTS on-time data, Nov 2024"), run(`. ${V.cxl.arr} arrivals and ${V.cxl.dep} departures were cancelled and ${V.divObs} arrivals diverted to other airports.`)]));
C.push(table(["Airline (brand)", "SFO flights", "Held by the program (model)", "Passengers per held flight"], [
  ["United (incl. SkyWest as United Express)", "473", `${H.today.by.UA[0]}`, "regional 46 to 65; mainline 105 to 205"],
  ["Alaska (incl. Horizon, SkyWest)", "140", `${H.today.by.AS[0]}`, "regional 55 to 68; mainline 114 to 144"],
  ["Delta", "85", `${H.today.by.DL[0]}`, "60 to 171"], ["American", "73", `${H.today.by.AA[0]}`, "64 to 167"],
  ["Southwest", "46", `${H.today.by.WN[0]}`, "116 to 150"], ["Frontier", "29", `${H.today.by.F9[0]}`, "134 to 177"], ["JetBlue", "28", `${H.today.by.B6[0]}`, "124 to 129"],
], [3460, 1500, 2100, 2300]));
C.push(note("Passengers per flight: seats times the share of seats filled, both route averages for November 2024. \"Regional\" means a small jet of up to about 76 seats; \"mainline\" a larger single-aisle jet."));

// 5 data
C.push(h1("5. Data: what is real and what is estimated"));
C.push(para("All inputs are public. Two are new in this study: real seat counts and real ticket connections."));
C.push(table(["Input", "Status", "Source"], [
  [b("Flights, times, cancellations, diversions, aircraft"), "Real [H]", "BTS on-time data (the government's record of every flight by the large US airlines), Nov 2024"],
  [b("Program timeline and rates"), "Real [H]", "FAA advisories 009 to 025, 20 to 22 Nov, replayed at the times they were issued"],
  [b("Weather"), "Real [H]", "Hourly SFO weather reports (METARs), Iowa Environmental Mesonet"],
  [b("Seats and share of seats filled"), "Real [H], new", `BTS T-100, the monthly count of seats and passengers on every route: values for ${f0(D.t100.matchedLegs)} of ${f0(D.t100.legs)} flights. SFO flights average ${D.t100.coreSeatsMean} seats, ${f1(100 * D.t100.coreLF)}% full`],
  [b("Connections"), "Real tickets [H], new", `BTS DB1B, a 10% sample of all airline tickets, Oct to Dec 2024: ${f0(D.db1b.rows)} trips read, ${f0(D.db1b.sfoMarkets)} through SFO. Gives the share of each airline's passengers from each city who continue from SFO to each destination`],
  [b("Which arriving flight feeds which departing flight"), "Estimated [E]", "Each share is spread over the same airline's departures 35 to 240 minutes later, favouring larger flights and shorter layovers"],
  [b("Runway rate actually achieved; traffic missing from the data"), "Fitted [C]", "Chosen so the model reproduces the real day (Section 7)"],
  [b("Airline behaviour, costs"), "Estimated [E]", "Airlines swap to cut their own costs; cancellations become known 2 h ahead; dollar values from FAA guidance"],
], [2700, 1500, 5160]));
C.push(h2("5.1 What changed when real seats and tickets replaced the estimates"));
C.push(para("The first full run used estimates: published seat counts times an industry-wide 83.5% of seats filled, and connection shares per airline from consultancy ranges. Swapping in the real data changed the picture more than any modelling choice did:"));
C.push(table(["Quantity", "Estimated inputs", "Real seats and tickets", "Change"], [
  ["Share of seats filled, SFO flights", "83.5%", `${f1(100 * D.t100.coreLF)}%`, "planes emptier"],
  ["United passengers changing planes at SFO (domestic)", "33%", `${f1(100 * D.db1b.connShareByFamily.UA)}%`, "a third lower"],
  ["Alaska / Delta / American / Southwest", "8% / 7% / 7% / 5%", `${f1(100 * D.db1b.connShareByFamily.AS)}% / ${f1(100 * D.db1b.connShareByFamily.DL)}% / ${f1(100 * D.db1b.connShareByFamily.AA)}% / ${f1(100 * D.db1b.connShareByFamily.WN)}%`, "almost none outside United"],
  [["Missed connections, current practice", single], f0(EST.base_misconnect.today), f0(S.today.mis), "−70%"],
  [["Passenger-hours, current practice", single], f0(EST.base_paxH.today), f0(S.today.paxH), "−21%"],
  ["Saving from Shu's rule (average of 100 runs)", f0(-EST.mc_vsToday_paxH.weighted[0]), f0(STORM_SAVE), "−25%"],
  ["Saving from the cost-optimal benchmark (average)", f0(-EST.mc_vsToday_paxH.optimal[0]), f0(-vs("optimal", "paxH")[0]), "about the same"],
], [3300, 1900, 2100, 2060]));
C.push(para([run(`Only ${f1(100 * D.db1b.crossAirlineShareOfConnections)}% of domestic connections at SFO switch between airlines, so the model links connections within one airline only. The ticket sample covers domestic trips, so connections onto international flights are missing. Those flights are not in the on-time data either, so the model is consistent, but it misses United's role as an international hub at SFO `), tagE("Section 12")], { spacing: { before: 140, after: 140 } }));

// 6 model
C.push(h1("6. The model"));
C.push(para("Study 1's simulator was rebuilt so that the program, the airlines and the passengers behave as they do on a real day. The same code runs the interactive replays on the project website."));
C.push(table(["Study 1 (simulator v1)", "Study 2 (simulator v2)"], [
  ["Program planned once, at the start", "Every FAA advisory replayed at its real time; each re-plan moves only flights still on the ground, using what was known then"],
  ["Cancelled flights simply absent", "Cancellations become known 2 h before departure and hold their slots until then; compression every 30 minutes moves flights earlier, never later"],
  ["Compared against schedule order", "Compared against current practice: schedule order, airline swaps and compression"],
  ["Every flight leaves exactly on time for its slot", "Flights leave anywhere within 5 minutes of their departure time, as allowed [H: FAA, NBAA]"],
  ["Fixed runway rate", "Runway rate fitted to the real day for each runway setup, with random variation in the simulated versions"],
  ["Planes may circle indefinitely", "After 50 minutes of circling a flight diverts to another airport and returns 95 minutes later"],
  ["A missed connection costs a fixed delay", "Stranded passengers are rebooked onto real empty seats on later flights of the same airline, first come first served; if none are left they stay overnight"],
  ["Estimated passengers and connections", "Real seats (T-100) and ticket-based connections (DB1B)"],
  ["One run of the day", `${R.n} simulated versions of the day. Each varies departure timing, taxi and flight times and runway rate; every rule sees the same ${R.n} versions, so differences between rules are not luck`],
], [3000, 6360]));
C.push(h2("6.1 Five rules"));
C.push(bullet([b("Schedule order. "), run("Held flights in order of scheduled arrival, each taking the earliest free slot it can reach. Shown for reference; on its own it is not what happens today.")]));
C.push(bullet([b("Current practice. "), run("Schedule order, then each airline reassigns its own slots among its own flights to cut its expected costs, and compression refills freed slots, giving the airline that freed a slot the first chance to use it. The model's airlines use the same cost estimates as the benchmark below, which makes this a best case for airline swaps: real airlines also juggle crews, gates and connections at their hubs.")]));
C.push(bullet([b("Shu's weighted rule. "), run("Slots are filled in time order. Each goes to the waiting flight with the highest score, using the same weights as study 1:")]));
C.push(eqImg("figures/eq_score.png", 5.2));
C.push(para([run("Here "), i("s"), run(" marks a special flight (medical, military; none in the data). The other terms are scaled from 0 to 1 against the largest value among the day's held flights: connections at risk "), i("ĉ"), run(", later flights by the same aircraft "), i("d̂"), run(", passengers on board "), i("p̂"), run(", and a "), b("waiting credit"), run(" "), i("ŵ"), run(" for time already waited, which grows for two hours and then stops. Connections at risk count each group of connecting passengers more heavily the less spare time they have:")]));
C.push(eqImg("figures/eq_conn.png", 4.6));
C.push(para("and the number of connecting passengers now comes from tickets:"));
C.push(eqImg("figures/eq_share.png", 5.6));
C.push(bullet([b("Shu's rule + 60-minute cap. "), run("The weighted rule, except that no flight may land more than 60 minutes later than current practice would land it. A flight that reaches that limit takes the next slot ahead of higher scorers:")]));
C.push(eqImg("figures/eq_cap.png", 3.6));
C.push(para([run("The cap is measured against current practice at each re-plan, not against the schedule. Where current practice itself holds a flight for hours, the capped rule can too (Section 8.3).", { size: 20, color: MUTED })]));
C.push(bullet([b("Cost-optimal benchmark. "), run("The assignment of slots to flights with the lowest total expected cost, solved exactly. "), i("L"), run(" is lateness at the gate, "), i("G"), run(" time held on the ground, "), i("n"), run(" connecting passengers with spare time "), i("σ"), run("; later flights by the same aircraft add their own passengers' lateness. It assumes perfect information, so it marks the ceiling, not a proposal.")]));
C.push(eqImg("figures/eq_cost.png", 6.2));
C.push(h2("6.2 Planes, passengers and rebooking"));
C.push(para([run("A minute-by-minute replay moves every aircraft through gate, taxi, flight, holding and turnaround. Each flight's next trip waits for its aircraft (at least 30, 40 or 75 minutes on the ground for regional, single-aisle and twin-aisle jets "), tagE("industry typical"), run("). Delays the airlines reported as their own fault are carried over as given "), tagH("BTS"), run(". Passengers who miss a connection, or whose flight is cancelled, are rebooked in order onto empty seats on later flights to their destination; when none are left that day they stay overnight and fly the next morning "), tagE("rebooking rule"), run(".")]));

// 7 validation
C.push(h1("7. Does the model reproduce the real day?"));
C.push(para([run(`Two things cannot be observed: how many planes an hour the runway actually landed in each setup, and how much traffic is missing from the data (foreign airlines, cargo, business jets). Both were fitted, in ${CAL.evals} model runs, so that current practice reproduces the real day `), tagE("calibration"), run(".")]));
C.push(table(["Fitted value", "FAA rate", "Fitted"], [
  ["Landings per hour to 14:00, two runways", "28", `${CAL.rates[0]}`], ["14:00 to 18:00, one runway", "22", `${CAL.rates[1]}`],
  ["18:00 to 20:15, circling allowed", "28", `${CAL.rates[2]}`], ["After 20:15", "28", `${CAL.rates[3]}`],
  ["Arrivals missing from the data", "n/a", `${CAL.bg} an hour, 06:00 to 24:00 (about ${CAL.bg * 18} a day)`],
], [4360, 2500, 2500]));
C.push(para([run(`The late-evening rate (${CAL.rates[3]}) is above the FAA's 28. That is plausible once the backlog cleared with both runways back, but it is not confirmed. The ${CAL.bg * 18} missing arrivals a day could be checked against the FAA's own count of SFO operations (OPSNET); this study did not do that.`)]));
C.push(table(["Check", "Used to fit?", "Real", "Model"], [
  ["Landings per hour, airlines in the data: typical gap", "yes", "", `${f1(CAL.rmse)} flights an hour`],
  ["SFO arrivals: mean delay, min", "yes", f1(V.arr[0]), f1(V.arr[1])],
  ["Held flights: mean departure delay, min", "yes", f1(V.ctrl[0]), f1(V.ctrl[1])],
  ["SFO arrivals: median / 90th percentile delay, min", b("no"), `${V.arr[2]} / ${V.arr[4]}`, `${V.arr[3]} / ${V.arr[5]}`],
  ["Held flights leaving more than 4 h late", b("no"), `${HO.over4h}`, `${H.today.over4h}`],
  ["SFO departures: mean delay, min", b("no"), f1(V.hubDep[0]), f1(V.hubDep[1])],
  ["Diversions of SFO arrivals", b("no"), `${V.divObs}`, `${V.divSim} in the single run; ${f1(MC.today.abs.diverted[0])} on average`],
  ["Single flights: average error in arrival delay, min", b("no"), "", f1(V.arr[6])],
], [4300, 1200, 1700, 2160]));
C.push(...img("figures/fig2_landings.png", 6.3, "Figure 2. Landings per hour by the airlines in the data: real (bars) and the model under current practice (line). Traffic missing from the data is left out of both."));
C.push(...img("figures/fig9_valid.png", 6.3, "Figure 3. Mean arrival delay by scheduled hour, and three averages: SFO arrivals, held flights' departures, SFO departures."));
C.push(para([b("What this shows. "), run("The first three checks were targets of the fit, so matching them shows the fit worked, not that the model is right. The other checks were not used in fitting and are the real test. The results are mixed:")]));
C.push(bullet([b("Good: "), run(`delay percentiles and the hourly pattern match, and the tail of very long holds is in the right range (${H.today.over4h} flights over 4 hours against ${HO.over4h} real).`)]));
C.push(bullet([b("Weak: "), run(`departure delays at SFO are ${Math.round(V.hubDep[0] - V.hubDep[1])} minutes too low, because the departure side was not fitted and crew and gate knock-ons are missing. Diversions are too rare.`)]));
C.push(bullet([b("Loose: "), run(`single flights are off by about ${Math.round(V.arr[6])} minutes, because each airline's own swap and cancellation choices are not reproduced flight by flight. Flight stories in this report are illustrations, not predictions.`)]));
C.push(para([b("Why the FAA said 172 minutes. "), run(`The advisory's average delay (172, later 205) is far above the model's average assigned delay (${f1(S.today.avg)} minutes). They measure different things. The FAA figure is a planning estimate made at issue, before cancellations, swaps and compression. The model's figure is the delay in the final plan. The fair comparison is what held flights actually experienced: ${f1(V.ctrl[0])} minutes of departure delay in reality, within about 10 minutes of the model. The 172-minute figure reported by Crisis24 repeats the advisory `), tagH("Crisis24"), run(", so it is not an independent check.")]));

// 8 results
C.push(h1("8. Results"));
C.push(h2(`8.1 The five rules across ${R.n} versions of the day`));
const rows71 = ["rbs", "today", "weighted", "wcap", "optimal"].map(s => [NAMES[s], f0(MC[s].abs.paxH[0]), s === "today" ? "baseline" : `${sgn(vs(s, "paxH")[0])} (${rng(s, "paxH")})`, f0(MC[s].abs.misconnect[0]), f0(MC[s].abs.stranded[0]), f1(MC[s].abs.cost[0] / 1e6), s === "today" ? "" : `${Math.round(100 * vs(s, "paxH")[3])}%`]);
C.push(table(["Rule", "Passenger-hours", "Change vs current practice (5 to 95%)", "Missed conn.", "Stranded overnight", "Cost, $M", "Days better"], rows71, [1650, 1150, 2500, 1050, 1050, 850, 1110], { numeric: true, highlight: [2] }));
C.push(note(`Averages of ${R.n} simulated versions of the day. Passenger-hours include about ${k1(S.today.cxl)} hours of passengers whose flights were cancelled, which every rule shares.`));
C.push(...img("figures/fig4_compare.png", 6.5, "Figure 4. Change against current practice. Bars are averages; lines span the 5 to 95% range across simulated versions."));
C.push(para(`Every rule that weighs passengers beats current practice on every simulated version. Schedule order alone is ${f0(vs("rbs", "paxH")[0])} passenger-hours worse than current practice: that is what the airlines' own swaps are worth. Shu's rule saves a further ${f0(STORM_SAVE)}, the capped version ${f0(-vs("wcap", "paxH")[0])}, the benchmark ${f0(-vs("optimal", "paxH")[0])}. Shu's rule cuts missed connections where the benchmark adds a few (${sgn(vs("weighted", "misconnect")[0])} against ${sgn(vs("optimal", "misconnect")[0])}): it ranks connections directly, while the benchmark gives some up to land fuller flights earlier.`));
C.push(h2("8.2 Where the queue waited"));
C.push(...img("figures/fig3_state.png", 6.3, "Figure 5. SFO-bound flights held at their departure airport, flying, and circling near SFO, under current practice (15-minute steps; single run)."));
C.push(para(`From 14:00 to 23:00, 30 to 40 flights were held on the ground at any moment, with 50 to 80 more on the way. Circling near SFO peaked at about 17 planes around 19:00, after the FAA allowed 30 minutes of holding and then stopped departures from the West. Under Shu's rule, total circling time was about ${f0(-vs("weighted", "airHoldH")[0])} aircraft-hours lower on average.`));
C.push(h2("8.3 Who pays: fairness"));
C.push(...img("figures/fig5_fair.png", 6.4, `Figure 6. Time held at the gate by the ${H.today.n} held flights that flew (single run). Left: the wait at each percentile of flights; dotted, the same flights' real departure delay. Right: flights held more than 4 hours.`));
C.push(para([run(`Shu's rule shortens the shortest waits but lengthens the longest. A quarter of held flights waited ${H.weighted.holdQ[5]} minutes or less, against ${H.today.holdQ[5]} under current practice. The median barely moved (${H.weighted.holdQ[10]} against ${H.today.holdQ[10]} minutes), and the longest waits grew: ${H.weighted.over8h} flights waited over 8 hours, against ${H.today.over8h} under current practice and ${H.wcap.over8h} with the cap.`)]));
C.push(para([b("Why. "), run("The waiting credit stops growing after two hours. A fully credited small flight with few connections then scores about 0.45. Any fuller flight that has waited a little, or carries connections or later flights, can beat that. On a day when the queue never empties there is always such a flight, until the program ends. A waiting credit that keeps growing would avoid this; it is the first thing to test next (Section 13).")]));
C.push(para("Neither rule is fair at the tail. Schedule order never holds anyone over 4 hours. Current practice does, because airlines move their own small flights back to protect larger ones, and every passenger-weighted rule does too."));
C.push(...img("figures/fig6_airlines.png", 6.4, "Figure 7. Average time held at the gate by airline (single run)."));
C.push(table(["Airline", "Held flights", "Current practice: avg hold, min", "Shu's rule", "With cap", "Cost-optimal", "Passenger-hours: current → Shu"], ["UA", "AS", "DL", "AA", "WN", "F9", "B6"].map(c => [({ UA: "United", AS: "Alaska", DL: "Delta", AA: "American", WN: "Southwest", F9: "Frontier", B6: "JetBlue" })[c], `${H.today.by[c][0]}`, `${H.today.by[c][1]}`, `${H.weighted.by[c][1]}`, `${H.wcap.by[c][1]}`, `${H.optimal.by[c][1]}`, `${f0(S.today.carPaxH[c])} → ${f0(S.weighted.carPaxH[c])}`]), [1300, 1000, 1500, 1050, 1050, 1100, 2360], { numeric: true, highlight: [1] }));
C.push(para(`Alaska is the clear loser. Many of its held flights were small regional jets from Southern California and the Northwest, and its passengers' delay roughly doubles (${f0(AS("today"))} to ${f0(AS("weighted"))} passenger-hours). Southwest, Frontier and American, flying full single-aisle jets, gain the most. United is roughly unchanged: its mainline flights gain and its United Express flights lose, as in study 1. The cap brings Alaska down to ${f0(AS("wcap"))}.`, { spacing: { before: 140, after: 140 } }));
C.push(h2("8.4 Flight by flight"));
const FC = R.flightCols, fi = n => FC.indexOf(n);
const flRows = R.flights.map(r => [`${r[fi("fn")]} from ${r[fi("org")]}`, `${r[fi("pax")]}`, `${r[fi("connPax")]}`, `${r[fi("today_late")] ?? "cxl"}`, `${r[fi("weighted_late")] ?? "cxl"}`, `${r[fi("wcap_late")] ?? "cxl"}`, `${r[fi("obs_dep_delay")]}`]);
C.push(table(["Flight (single run)", "Passengers", "Connecting", "Minutes late: current practice", "Shu's rule", "With cap", "Real departure delay"], flRows, [1900, 1100, 1100, 1700, 1100, 1060, 1400], { numeric: true }));
C.push(note("Minutes late at the gate, including any time held, circling, and knock-on from the aircraft's earlier flights."));
C.push(para(`United Express 5401 from Redding (46 passengers, 29 of them connecting) shows the intended effect. It arrives about five hours earlier under Shu's rule than under current practice, where United moved it behind its own larger flights. Alaska 3380 from Palm Springs (55 passengers, 4 connecting) shows the cost. Due at 08:35, it is passed over all day and released only when the program is cancelled at 23:51, about 17 hours late. The cap gets it in 101 minutes late.`));
C.push(h2("8.5 What else could have been done"));
C.push(...img("figures/fig8_counterfactual.png", 6.3, "Figure 8. Passenger-hours under other programs and assumptions, against current practice as run (single runs)."));
C.push(table(["What-if (current practice unless stated)", "Passenger-hours vs current practice", "Diversions", "Circling, aircraft-h", "Stranded"], [
  ["As run", "0", `${S.today.diverted}`, `${S.today.airH}`, f0(S.today.stranded)],
  ["Shu's weighted rule", sgn(dT("weighted")), `${S.weighted.diverted}`, `${S.weighted.airH}`, f0(S.weighted.stranded)],
  ["No ground stop", sgn(dCF("noGroundStop")), `${CF.noGroundStop.diverted}`, `${CF.noGroundStop.airH}`, f0(CF.noGroundStop.stranded)],
  ["Program as first issued (no revision, no ground stop)", sgn(dCF("issuedOnly")), `${CF.issuedOnly.diverted}`, `${CF.issuedOnly.airH}`, f0(CF.issuedOnly.stranded)],
  ["No compression", sgn(dCF("noCompression")), `${CF.noCompression.diverted}`, `${CF.noCompression.airH}`, f0(CF.noCompression.stranded)],
  ["No airline swaps", sgn(dCF("noSubstitution")), `${CF.noSubstitution.diverted}`, `${CF.noSubstitution.airH}`, f0(CF.noSubstitution.stranded)],
  ["No empty seats for rebooking", sgn(dCF("noEmptySeats")), `${CF.noEmptySeats.diverted}`, `${CF.noEmptySeats.airH}`, f0(CF.noEmptySeats.stranded)],
  ["No program at all (every flight queues in the air)", sgn(dCF("noProgram")), `${CF.noProgram.diverted}`, `${CF.noProgram.airH}`, f0(CF.noProgram.stranded)],
], [3960, 1700, 1100, 1300, 1300], { numeric: true }));
C.push(bullet([b("The program earned its keep. "), run(`Without it, the same day costs ${f0(dCF("noProgram"))} more passenger-hours and about ${CF.noProgram.diverted} diversions as planes run low on fuel while circling. The 13:22 revision also helped: keeping the original plan all day adds ${f0(dCF("issuedOnly"))} passenger-hours and ${CF.issuedOnly.diverted} diversions.`)]));
C.push(bullet([b("The ground stop's effect is uncertain. "), run(`Removing it changes little in the model (${sgn(dCF("noGroundStop"))} passenger-hours), but the model diverts too few flights (Section 7), which is exactly what a ground stop prevents. Treat this result as unreliable.`)]));
C.push(bullet([b("Compression may have added circling. "), run(`Refilling freed slots assumes the runway can land the planned rate. In the model the runway landed fewer than planned (${CAL.rates[0]}, then ${CAL.rates[1]}, against 28 and 22), so filled slots became extra circling: ${S.today.airH} aircraft-hours with compression against ${CF.noCompression.airH} without. The runway rates were fitted with compression switched on, so this is a hypothesis to check against real holding data, not a finding.`)]));
C.push(bullet([b("Rebooking capacity is the biggest single lever. "), run(`With no empty seats available, stranded passengers would rise from ${f0(S.today.stranded)} to ${f0(CF.noEmptySeats.stranded)} and passenger-hours by ${f0(dCF("noEmptySeats"))}. On a Thanksgiving-week Thursday with planes ${Math.round(100 * D.t100.coreLF)}% full, this is where most of the passenger harm sits.`)]));

// 9 sensitivity
C.push(h1("9. Sensitivity"));
C.push(para("The ranges in Section 8 cover day-to-day noise only. This section changes one larger assumption at a time, each in a single run, to see whether the conclusions hold."));
C.push(...img("figures/fig7_sens.png", 6.4, "Figure 9. Passenger-hours saved against current practice when one assumption changes (single runs)."));
const sRows = R.sens.map(r => [r[0].replace("No airline substitution in today", "No airline swaps in current practice").replace("Weights: no aging term", "Weights: no waiting credit"), f0(r[1][0] - r[2][0]), f0(r[1][0] - r[3][0]), f0(r[1][0] - r[4][0]), `${f0(r[1][1] - r[2][1])}`, `${f0(r[1][5])} / ${f0(r[2][5])}`]);
C.push(table(["Case", "Shu's rule saves, pax-h", "With cap", "Cost-optimal", "Fewer missed conn., Shu", "Worst assigned delay, current / Shu"], sRows, [3060, 1200, 1100, 1200, 1300, 1500], { numeric: true }));
C.push(sp());
C.push(bullet([b("Robust. "), run(`Shu's saving stays between ${f0(Math.min(...["Connections 25% fewer than tickets show", "Fuller planes: 10% fewer resellable seats", "Diversion after 35 min holding", "Compression every 15 min", "Cancellations known 4 h ahead"].map(n => sv(n, 2))))} and ${f0(Math.max(...["Connections 35% more than tickets show", "Cancellations known 4 h ahead"].map(n => sv(n, 2))))} passenger-hours across connection levels, rebooking capacity, fuel for circling, compression frequency and cancellation notice.`)]));
C.push(bullet([b("Airline swaps set the baseline. "), run(`If airlines did not swap, Shu's rule would save ${f0(sv("No airline substitution in today", 2))} passenger-hours, three times as much. Airlines already capture much of the gain within their own flights.`)]));
C.push(bullet([b("Ranking on connections alone backfires, again. "), run(`It prevents the most missed connections but adds ${f0(-sv("Weights: connections only", 2))} passenger-hours, because it pushes small regional jets with a few tight connections ahead of full planes. Study 1 found the same on a smaller scale.`)]));
C.push(bullet([b("The weights are a starting point, not tuned. "), run(`Passengers alone, or no waiting credit, saves slightly more time (${f0(sv("Weights: passengers only", 2))} and ${f0(sv("Weights: no aging term", 2))}) but makes the longest waits longer. With the cap, a passengers-only score saves ${f0(sv("Weights: passengers only", 3))}, the most of any capped version.`)]));
C.push(bullet([b("The cap costs little. "), run(`A 120-minute cap keeps ${f0(sv("Fairness cap 120 min", 3))} of the saving, a 60-minute cap ${f0(sv("Base case", 3))}, a 30-minute cap ${f0(sv("Fairness cap 30 min", 3))}.`)]));

// 10 fog vs storm
C.push(h1("10. Fog day against storm day"));
C.push(...img("figures/fig10_fogstorm.png", 6.2, `Figure 10. Passenger-hours saved per held flight against current practice, same simulator: the 2023 fog day (${FOG_HELD} held flights, 30 simulated versions) and the 2024 storm day (${STORM_HELD} held flights, ${R.n} versions).`));
C.push(para(`The gain grows far faster than the number of held flights. Per held flight, Shu's rule saved about ${f1(perFog)} passenger-hours on the fog day and about ${f0(perStorm)} on the storm day. Two things drive it. A long program keeps a queue in place for hours, so the order of the queue decides more of the outcome. And a long queue mixes airlines: within its own slots an airline can already put its best flights first, but only a rule that works across airlines can move a full Southwest flight ahead of a nearly empty regional jet of another airline. The same length is what exposes the starvation problem, which never appeared in a 2.7-hour program.`));

// 11 discussion
C.push(h1("11. Discussion"));
C.push(h3("What would have to change"));
C.push(bullet([b("A waiting credit that keeps growing, "), run("or a hard limit on any flight's total wait. The 60-minute cap against current practice is one form; an absolute cap is another to test.")]));
C.push(bullet([b("Weights fitted to the job. "), run("On this day, passengers on board mattered more than connections. Real tickets show connections are concentrated in United, which already protects them with its own swaps.")]));
C.push(bullet([b("Equity. "), run("A rule across airlines moves delay from small aircraft, small communities and regional brands to everyone else. A cap limits this, but the argument over who waits is the main obstacle, not the arithmetic.")]));
C.push(h3("What adoption would take"));
C.push(bullet([b("Data. "), run("The FAA does not see passenger counts or itineraries. Airlines already share flight plans and cancellations with the FAA during programs; they would also have to share passenger and connection counts for every held flight.")]));
C.push(bullet([b("Trust. "), run("Any score an airline can raise invites gaming, so the counts would need auditing against what airlines report afterwards.")]));
C.push(bullet([b("Who decides. "), run("Schedule order is the agreed basis for sharing delay fairly between airlines. Changing it would need agreement between the FAA and the airlines, not just better software.")]));
C.push(h3("The levers outside the order"));
C.push(para(`On this day the swaps airlines already make, the program itself, and above all the number of empty seats for stranded passengers each matter as much as a new slot rule, or more. If the compression result holds up, planning at the rate the runway can really manage, rather than the advised rate, would have cut circling; that is a planning question as much as an allocation one.`));

// 12 weak
C.push(h1("12. Where the evidence is weak"));
for (const t of [
  "One day at one airport. The storm day is extreme by design; other airports, weather and airline mixes may differ.",
  "The ranges cover day-to-day noise only. Bigger unknowns (connections, airline behaviour, weights, the fitted runway rate and missing traffic) were tested one at a time (Section 9), not together, so \"better on 100% of days\" overstates how certain the size of the gain is.",
  "Model checks are partly circular: three of the checks were fitting targets (Section 7).",
  "Itineraries are modelled. Ticket samples give the share of passengers from each city who continue to each destination, averaged over three months; which arriving flight feeds which departing flight on the day is estimated. International connections are missing.",
  "Airline behaviour is simplified. Swaps use the model's own cost estimates, a best case for airlines. Cancellations are replayed as they happened and do not react to the rule being tested; in reality an airline would probably cancel a flight facing a 17-hour wait, so the longest waits overstate the harm in passenger-hours, though not the unfairness.",
  `The runway rates and the ${CAL.bg} missing arrivals an hour are fitted, not observed. The compression result depends on them.`,
  "Departure delays at SFO are about 14 minutes too low and diversions too rare, so knock-on effects are probably understated for every rule alike.",
  "Single flights are off by about 80 minutes; flight stories are illustrations.",
  "Each rule's scores are scaled against the largest flight held that day, so the same flight can rank differently on another day.",
  "The 28-an-hour runway rate comes from an FAA rate table quoted by NBAA, not the FAA document itself. Costs (overnight $150 per passenger, diversion $15,000, misconnect handling $50) are estimates; passenger-hour results do not depend on them.",
]) C.push(bullet(t));

// 13 next
C.push(h1("13. What to test next"));
for (const t of [
  "A waiting credit that keeps growing, and an absolute cap on any flight's wait; compare fairness and savings.",
  "Let airlines cancel flights whose delay passes a threshold, so starvation turns into cancellations as it would in reality.",
  "Fit the weights for long programs (passengers, connections, later flights, waiting) with the cap in place.",
  "Check the missing traffic against the FAA's OPSNET counts, refit the runway rates with compression switched off, and compare circling with real flight tracks.",
  "Test all the big unknowns together inside the simulated versions, not one at a time.",
  "Run the 22 November program and a long East Coast thunderstorm program (Newark or LaGuardia) to see if the pattern repeats.",
]) C.push(num(t, "num2"));

// 14 sources
C.push(h1("14. Sources"));
const ADV = (n, date, td) => `https://www.fly.faa.gov/adv/adv_otherdis?advn=${n}&adv_date=${date}&facId=*&title=*&titleDate=${td}`;
const SRC = [
  ["Case data", [
    ["BTS TranStats: On-Time Reporting, Marketing Carrier, November 2024", "https://www.transtats.bts.gov/"],
    ["BTS T-100 Domestic Segment (US carriers), November 2024", "https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FIM"],
    ["BTS DB1B Market, 2024 Q4", "https://www.transtats.bts.gov/PREZIP/Origin_and_Destination_Survey_DB1BMarket_2024_4.zip"],
    ["FAA Advisory 025, 21 Nov 2024 (program issued)", ADV("025", "11212024", "11/21/24")],
    ["FAA Advisory 077, 21 Nov 2024 (revision)", ADV("077", "11212024", "11/21/24")],
    ["FAA Advisory 014, 22 Nov 2024 UTC (ground stop)", ADV("014", "11222024", "11/22/24")],
    ["FAA Advisory 017, 22 Nov 2024 UTC (re-issue)", ADV("017", "11222024", "11/22/24")],
    ["Iowa Environmental Mesonet, ASOS/METAR archive (KSFO)", "https://mesonet.agron.iastate.edu/request/download.phtml"],
  ]],
  ["Reports of the day", [
    ["Crisis24: flight disruptions at SFO due to high winds, 21 Nov 2024", "https://crisis24.garda.com/alerts/2024/11/us-flight-disruptions-likely-at-san-francisco-international-airport-sfo-due-to-high-winds-on-nov-21-update-1"],
    ["San Francisco Chronicle: 564 and 599 delays on 21 and 22 Nov 2024 (FlightAware)", "https://www.sfchronicle.com/travel/article/sfo-flight-delay-airport-21138627.php"],
  ]],
  ["Program rules and behaviour", [
    ["FAA JO 7210.3, Ground Delay Programs", "https://www.faa.gov/air_traffic/publications/atpubs/foa_html/chap18_section_10.html"],
    ["NBAA, Ground Delay Program (departure time compliance)", "https://nbaa.org/aircraft-operations/airspace/tfm/tools-used-for-traffic-flow-management/ground-delay-program-gdp/"],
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
C.push(note("Also used, without a stable link: the FAA's SFO arrival rate table for runway 19 (quoted in an NBAA briefing), and Xiong & Hansen (2013) on airline cancellations during ground delay programs. Study 1's reading list applies unchanged."));

// appendix
C.push(new Paragraph({ children: [new PageBreak()] }));
C.push(h1("Appendix A. Parameter register"));
C.push(table(["Module", "Parameter", "Value", "Tag"], [
  ["Capacity", "Runway rate actually achieved, by setup", `${CAL.rates.join(", ")} an hour`, "C"], ["Capacity", "Arrivals missing from the data", `${CAL.bg} an hour, 06:00 to 24:00`, "C"], ["Capacity", "Departure rate", "30 an hour", "E"],
  ["Program", "Advisories replayed", "025, 077, 013, 014, 017, cancellation", "H"], ["Program", "Departure time window", "±5 min", "H"], ["Program", "Compression", "every 30 min, 06:00 to 23:30, earlier only", "E"],
  ["Program", "Cancellation known before departure", "120 min", "E"], ["Program", "Release after cancellation", "15 min", "E"],
  ["Physics", "Typical taxi out / in", "15 / 7 min (each flight's own times when known)", "E"], ["Physics", "Minimum turnaround", "30 / 40 / 75 min", "E"], ["Physics", "Diversion", "after 50 min circling, back 95 min later", "E"],
  ["Simulated versions", "Number; spreads", `${R.n}; flight time ±4%, taxi ±3 min, runway rate ±8% (one standard deviation)`, "E"],
  ["Passengers", "Seats, share filled", "T-100 route values, Nov 2024", "H"], ["Passengers", "Connections", "DB1B Q4 2024 shares by airline, origin, destination", "H"],
  ["Passengers", "Connection window; missed if", "35 to 240 min; under 15 min left", "H"], ["Passengers", "Rebooking", "empty seats on later flights of the same airline, else overnight", "E"],
  ["Costs", "Value of passenger time", "$60.5 an hour", "E"], ["Costs", "Airborne cost per minute (regional, single-aisle, twin-aisle)", "$51, $85, $175", "H"], ["Costs", "At-gate cost per minute", "$25, $43, $88", "E"],
  ["Costs", "Misconnect, overnight, diversion", "$50, $150 per passenger, $15,000 per flight", "E"],
  ["Weights", "Special, connections, later flights, passengers, waiting credit", "3.0, 1.0, 1.0, 0.6, 0.3", "Shu"], ["Weights", "Connection tightness τ, waiting credit horizon, cap", "60 min, 120 min, 60 min", "E"],
], [1500, 3700, 3160, 1000]));

// ---------- document ----------
const doc = new Document({
  creator: "Shu", title: "Who Lands First in a Storm?", description: "SFO storm-day GDP slot allocation study",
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
