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
  children: [run("One of San Francisco's two worst delay days of 2024, replayed flight by flight under five landing-order rules", { size: 28, color: "33393F" })] }));
C.push(para([b("Author: "), run("Shu, with analysis and simulation by Claude")]));
C.push(para([b("Case: "), run("San Francisco International (SFO), Thursday 21 November 2024: a storm, a 17-hour ground delay program, one revision and one ground stop")]));
C.push(para([b("Follows: "), run("study 1, \"Who Lands First?\", a fog morning at SFO on 26 September 2023")]));
C.push(para([b("Code, data and interactive replays: "), link("github.com/Shoeyoung25/WhoLandsFirst", "https://github.com/Shoeyoung25/WhoLandsFirst")]));
C.push(para([run("Tags: ", { color: MUTED, size: 19 }), run("[H: source]", { color: BLUE, size: 19 }), run(" hard data; ", { color: MUTED, size: 19 }), run("[E: reason]", { color: MAG, size: 19 }), run(" estimate or model output; ", { color: MUTED, size: 19 }), run("[C]", { color: MAG, size: 19 }), run(" fitted to the real day.", { color: MUTED, size: 19 })]));
C.push(sp(200));
C.push(new Paragraph({ spacing: { after: 100 }, children: [b("Contents")] }));
const TOC = ["1. Summary", "2. Background in one minute", "3. Why this day", "4. The day", "5. Data", "6. The model", "7. Does the model match the real day?", "8. Results", "9. Sensitivity", "10. Fog day against storm day", "11. Toward practice", "12. Where the evidence is weak", "13. What to test next", "14. Sources", "Appendix A. Parameters"];
for (const t of TOC) C.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 240 }, children: [run(t, { size: 21 })] }));
C.push(new Paragraph({ children: [new PageBreak()] }));

// 1 summary
C.push(h1("1. Summary"));
C.push(para("On 21 November 2024 a storm cut SFO's landing rate for 17 hours. This study replays that day under five rules for which held flight lands first. One is Shu's weighted rule, which puts first the flights whose delay hurts the most passengers. Section 2 explains the terms."));
C.push(callout([b("Reading the numbers. "), b("Passenger-hours"), run(" add up every passenger's lateness at their final destination. "), b("Current practice"), run(" is how programs run today: schedule order, airline swaps and compression. Unless marked "), i("single run"), run(", figures are averages of 100 simulated versions of the day, with the 5 to 95% range in brackets. That range covers day-to-day noise only; larger unknowns are tested in Section 9.")]));
C.push(num([b(`Shu's rule cut passenger delay by ${f1(-pc("weighted"))}% and won on all ${R.n} simulated days. `), run(`Against current practice it saved ${f0(STORM_SAVE)} passenger-hours (${f0(-vs("weighted", "paxH")[2])} to ${f0(-vs("weighted", "paxH")[1])}), ${f0(-vs("weighted", "misconnect")[0])} missed connections (${Math.round(-100 * vs("weighted", "misconnect")[0] / MC.today.abs.misconnect[0])}%), ${f0(-vs("weighted", "stranded")[0])} overnight strandings and $${f1(-vs("weighted", "cost")[0] / 1e6)} million. Only the order changed.`)]));
C.push(num([b("That is about half of the ceiling. "), run(`A cost-optimal assignment with perfect information saved ${f0(-vs("optimal", "paxH")[0])} passenger-hours (${f1(-pc("optimal"))}%) but missed slightly more connections than current practice.`)]));
C.push(num([b("As implemented, the rule starves small flights. "), run(`Its waiting credit stops growing after two hours (a modelling choice, not part of Shu's rule), so a small regional jet can be passed over all day. In a single run Alaska's held flights waited ${H.weighted.by.AS[1]} minutes on average instead of ${H.today.by.AS[1]}, the worst about 17 hours. A 60-minute cap cuts Alaska's loss by more than half and keeps ${Math.round(100 * vs("wcap", "paxH")[0] / vs("weighted", "paxH")[0])}% of the saving.`)]));
C.push(num([b("Real ticket data shrank the gain by a quarter. "), run(`Only ${Math.round(100 * D.db1b.connShareByFamily.UA)}% of United's domestic passengers into SFO change planes there, not the estimated 33%, and under 1% for Delta, American and Southwest. The saving fell from ${f0(-EST.mc_vsToday_paxH.weighted[0])} to ${f0(STORM_SAVE)} passenger-hours; the direction held.`)]));
C.push(num([b("Other levers are as large "), run(`(single run). Airline swaps already in use are worth ${f0(dCF("noSubstitution"))} passenger-hours, empty seats for rebooking ${f0(dCF("noEmptySeats"))}, and running the program at all ${f0(dCF("noProgram"))}, along with about ${f0(CF.noProgram.diverted)} avoided diversions.`)]));
C.push(callout([b("Bottom line. "), run(`On a long program, putting the most-affected flights first pays: about ${f0(perStorm)} passenger-hours saved per held flight, against about ${f1(perFog)} on the fog day. It needs a guard against starving small flights. The capped version is the one worth proposing.`)]));

// 2 background
C.push(h1("2. Background in one minute"));
C.push(bullet([b("Ground delay program. "), run("When weather cuts how many planes an airport can land, the FAA holds inbound flights at their departure airports, where waiting is cheaper and safer than circling.")]));
C.push(bullet([b("Slots. "), run("The reduced rate becomes a list of landing times. Each held flight gets one, and a departure time it must meet within 5 minutes (its EDCT).")]));
C.push(bullet([b("Exempt flights. "), run("Flights already airborne, or departing from outside the program's area, keep their times and land first.")]));
C.push(bullet([b("Schedule order. "), run("The FAA's base rule (ration by schedule): held flights get slots in scheduled-arrival order, whatever their size.")]));
C.push(bullet([b("Airline swaps and compression. "), run("Airlines may swap their own flights within their own slots. When flights cancel, the FAA moves later flights up into the freed slots (compression). All three together are "), b("current practice"), run(".")]));
C.push(bullet([b("Revisions and ground stops. "), run("The FAA can change the rate mid-program, or halt all departures to the airport for a while.")]));

// 3 why this day
C.push(h1("3. Why this day"));
C.push(para("Study 1's fog morning, rerun against current practice, gave a gain of about 0.6%. Reordering a queue only matters when the queue is long, so this study tests a very long program."));
C.push(table(["", "Study 1: fog day", "Study 2: storm day"], [
  ["Date", "Tue 26 Sep 2023", "Thu 21 Nov 2024, the week before Thanksgiving"],
  ["Cause", "Low cloud: SFO lands one plane at a time instead of two side by side", "Atmospheric river (a long band of heavy rain) and south-east gales"],
  ["Program", "36 an hour, 08:30 to 11:13", "28 an hour, 07:00 to 23:51; 22 from 14:00; re-issued 19:34"],
  ["Ground stop", "none", "18:43 to 20:15, western US departures"],
  ["FAA's expected average delay", "41 min", "172 min, later 205"],
  ["Flights held (model)", `${FOG_HELD}`, `${STORM_HELD}`],
  ["SFO delays (FlightAware)", "", "564, second only to 22 Nov (599) in 2024"],
], [2600, 2900, 3860]));
C.push(note("Sources: FAA advisories; San Francisco Chronicle analysis of FlightAware data; Crisis24. The 22 November program ran across three days, which makes it harder to bound."));

// 4 case
C.push(h1("4. The day"));
C.push(para([run("South-easterly winds pushed arrivals off SFO's usual west-facing runways onto runway 19, which handles fewer planes: 28 an hour with both 19L and 19R "), tagH("FAA SFO rate table via NBAA"), run(", fewer with one. Gusts reached 31 knots and rain came and went all day "), tagH("KSFO weather reports, Iowa Environmental Mesonet"), run(".")]));
C.push(h2("4.1 Timeline"));
C.push(para([run("Each step is an FAA advisory, the public notice that issues or changes a program. \"Average\" and \"max\" are the FAA's expected delay per held flight, in minutes.", { size: 20, color: MUTED })]));
C.push(table(["Time (Pacific)", "Advisory", "Event"], [
  ["20 Nov 18:13", "009", "Previous day's program revised: 28 an hour, average 184, max 909; cancelled 22:48"],
  ["05:20", "025", "Program issued, 07:00 to 23:59 at 28 an hour; average 172, max 309. Landing 19L and 19R, departing 10L and 10R. Covers all US departures plus Edmonton, Vancouver and Calgary"],
  ["12:50", "074", "Extension proposed; average 193, max 1,118"],
  ["13:22", "077", "Revised: 22 an hour from 14:00, landing on 19L only; average 178"],
  ["18:35", "013", "Planes may hold in the air near SFO for up to 30 minutes"],
  ["18:53", "014", "Ground stop 18:43 to 20:15 for departures from the Los Angeles, Salt Lake City, Oakland and Seattle control regions"],
  ["19:34", "017", "Program re-issued 18:00 to 23:59 at 28 an hour; ground stop ended; average 205"],
  ["23:51", "025 (22 Nov)", "Program cancelled"],
], [1400, 1300, 6660]));
C.push(...img("figures/fig1_day.png", 6.4, "Figure 1. Wind, gusts and rain (top). The FAA's landing rate, the rate the model found the runway managed, and real landings by the airlines in the data (bottom). Shaded: ground stop."));
C.push(h2("4.2 Traffic"));
C.push(para([run(`${R.counts.hubArr} SFO arrivals and ${R.counts.hubDep} departures (about ${f0(R.counts.paxCore)} passengers), plus every other flight by the 811 aircraft involved, from the evening before to the morning after: ${f0(R.counts.legs)} flights `), tagH("BTS on-time data, Nov 2024"), run(`. ${V.cxl.arr} arrivals and ${V.cxl.dep} departures were cancelled; ${V.divObs} arrivals diverted.`)]));
C.push(table(["Airline (brand)", "SFO flights", "Held (model)", "Passengers per held flight"], [
  ["United (incl. SkyWest as United Express)", "473", `${H.today.by.UA[0]}`, "regional 46 to 65; mainline 105 to 205"],
  ["Alaska (incl. Horizon, SkyWest)", "140", `${H.today.by.AS[0]}`, "regional 55 to 68; mainline 114 to 144"],
  ["Delta", "85", `${H.today.by.DL[0]}`, "60 to 171"], ["American", "73", `${H.today.by.AA[0]}`, "64 to 167"],
  ["Southwest", "46", `${H.today.by.WN[0]}`, "116 to 150"], ["Frontier", "29", `${H.today.by.F9[0]}`, "134 to 177"], ["JetBlue", "28", `${H.today.by.B6[0]}`, "124 to 129"],
], [3460, 1500, 2100, 2300]));
C.push(note("Passengers = seats × share of seats filled, route averages for November 2024. Regional: small jets up to about 76 seats. Mainline: larger single-aisle jets."));

// 5 data
C.push(h1("5. Data"));
C.push(table(["Input", "Status", "Source"], [
  [b("Flights, times, cancellations, diversions, aircraft"), "Real [H]", "BTS on-time data, the government record of every flight by the large US airlines"],
  [b("Program timeline and rates"), "Real [H]", "FAA advisories 009 to 025, replayed at the times issued"],
  [b("Weather"), "Real [H]", "Hourly SFO weather reports (METARs)"],
  [b("Seats, share filled"), "Real [H], new", `BTS T-100, monthly seats and passengers per route: ${f0(D.t100.matchedLegs)} of ${f0(D.t100.legs)} flights. SFO flights average ${D.t100.coreSeatsMean} seats, ${f1(100 * D.t100.coreLF)}% full`],
  [b("Connections"), "Real tickets [H], new", `BTS DB1B, a 10% sample of airline tickets, Oct to Dec 2024: ${f0(D.db1b.sfoMarkets)} trips through SFO, giving each airline's share of passengers from each city continuing to each destination`],
  [b("Which arriving flight feeds which departure"), "Estimated [E]", "Each share spread over the same airline's departures 35 to 240 minutes later"],
  [b("Runway rate achieved; traffic missing from the data"), "Fitted [C]", "Section 7"],
  [b("Airline behaviour, costs"), "Estimated [E]", "Airlines swap to cut their own costs; cancellations known 2 h ahead; FAA cost guidance"],
], [2700, 1500, 5160]));
C.push(h2("5.1 Real data against the first estimates"));
C.push(table(["Quantity", "Estimated", "Real", "Change"], [
  ["Share of seats filled, SFO flights", "83.5%", `${f1(100 * D.t100.coreLF)}%`, "emptier"],
  ["United passengers changing planes at SFO", "33%", `${f1(100 * D.db1b.connShareByFamily.UA)}%`, "a third lower"],
  ["Alaska / Delta / American / Southwest", "8 / 7 / 7 / 5%", `${f1(100 * D.db1b.connShareByFamily.AS)} / ${f1(100 * D.db1b.connShareByFamily.DL)} / ${f1(100 * D.db1b.connShareByFamily.AA)} / ${f1(100 * D.db1b.connShareByFamily.WN)}%`, "almost none"],
  [["Missed connections, current practice", single], f0(EST.base_misconnect.today), f0(S.today.mis), "−70%"],
  [["Passenger-hours, current practice", single], f0(EST.base_paxH.today), f0(S.today.paxH), "−21%"],
  ["Saving from Shu's rule", f0(-EST.mc_vsToday_paxH.weighted[0]), f0(STORM_SAVE), "−25%"],
  ["Saving from the cost-optimal benchmark", f0(-EST.mc_vsToday_paxH.optimal[0]), f0(-vs("optimal", "paxH")[0]), "about the same"],
], [3300, 1900, 2100, 2060]));
C.push(para([run(`Only ${f1(100 * D.db1b.crossAirlineShareOfConnections)}% of SFO connections switch airline, so the model links connections within one airline. The ticket sample is domestic, so connections onto international flights are missing `), tagE("Section 12")], { spacing: { before: 140, after: 140 } }));

// 6 model
C.push(h1("6. The model"));
C.push(para("Study 1's simulator was rebuilt so the program, airlines and passengers behave as on a real day. The same code runs the interactive replays."));
C.push(table(["Study 1 (simulator v1)", "Study 2 (simulator v2)"], [
  ["Program planned once", "Every advisory replayed at its real time; re-plans move only flights still on the ground"],
  ["Cancelled flights simply absent", "Cancellations known 2 h ahead; compression every 30 minutes, moving flights earlier only"],
  ["Baseline: schedule order", "Baseline: current practice"],
  ["Flights leave exactly on time for their slot", "Flights leave within 5 minutes either way [H: FAA, NBAA]"],
  ["Fixed runway rate", "Runway rate fitted to the real day, with random variation"],
  ["Planes may circle indefinitely", "Divert after 50 minutes of circling, return 95 minutes later"],
  ["A missed connection costs a fixed delay", "Stranded passengers rebooked onto real empty seats, else overnight"],
  ["Estimated passengers and connections", "Real seats (T-100) and tickets (DB1B)"],
  ["One run", `${R.n} simulated versions; every rule sees the same ones, so differences between rules are not luck`],
], [3000, 6360]));
C.push(h2("6.1 Five rules"));
C.push(bullet([b("Schedule order. "), run("Held flights in scheduled-arrival order, each taking the earliest slot it can reach. Reference only.")]));
C.push(bullet([b("Current practice. "), run("Schedule order, then each airline reassigns its own slots to cut its costs, and compression refills freed slots. The model's airlines use the benchmark's cost estimates, a best case for airline swaps.")]));
C.push(bullet([b("Shu's weighted rule. "), run("Slots are filled in time order, each going to the waiting flight with the highest score (study 1's weights):")]));
C.push(eqImg("figures/eq_score.png", 5.2));
C.push(para([i("s"), run(" marks a special flight (medical, military; none in the data). The rest are scaled 0 to 1 against the day's largest held flight: connections at risk "), i("ĉ"), run(", the aircraft's later flights "), i("d̂"), run(", passengers on board "), i("p̂"), run(", and a "), b("waiting credit"), run(" "), i("ŵ"), run(" that grows for two hours, then stops. Connections count more the less spare time they have:")]));
C.push(eqImg("figures/eq_conn.png", 4.6));
C.push(para("with connecting passengers taken from tickets:"));
C.push(eqImg("figures/eq_share.png", 5.6));
C.push(bullet([b("Shu's rule + 60-minute cap. "), run("As above, but no flight lands more than 60 minutes after its current-practice slot; a flight at the limit takes the next slot:")]));
C.push(eqImg("figures/eq_cap.png", 3.6));
C.push(para([run("The cap is relative to current practice, so a flight current practice holds for hours can still wait hours.", { size: 20, color: MUTED })]));
C.push(bullet([b("Cost-optimal benchmark. "), run("The lowest-cost assignment, solved exactly: "), i("L"), run(" lateness at the gate, "), i("G"), run(" time held on the ground, "), i("n"), run(" connecting passengers with spare time "), i("σ"), run(", plus later flights' lateness. It assumes perfect information: a ceiling, not a proposal.")]));
C.push(eqImg("figures/eq_cost.png", 6.2));
C.push(h2("6.2 Planes and passengers"));
C.push(para([run("Every aircraft moves minute by minute through gate, taxi, flight, holding and turnaround, with at least 30, 40 or 75 minutes on the ground for regional, single-aisle and twin-aisle jets "), tagE("industry typical"), run(". Delays airlines reported as their own fault are kept "), tagH("BTS"), run(". Passengers who miss a connection or lose a flight are rebooked in order onto empty seats; if none are left, they fly next morning "), tagE("rebooking rule"), run(".")]));

// 7 validation
C.push(h1("7. Does the model match the real day?"));
C.push(para([run(`Two things cannot be observed: the landing rate the runway actually achieved, and traffic missing from the data (foreign airlines, cargo, business jets). Both were fitted in ${CAL.evals} runs so that current practice reproduces the day `), tagE("calibration"), run(".")]));
C.push(table(["Fitted value", "FAA rate", "Fitted"], [
  ["Landings per hour to 14:00, two runways", "28", `${CAL.rates[0]}`], ["14:00 to 18:00, one runway", "22", `${CAL.rates[1]}`],
  ["18:00 to 20:15, circling allowed", "28", `${CAL.rates[2]}`], ["After 20:15", "28", `${CAL.rates[3]}`],
  ["Arrivals missing from the data", "n/a", `${CAL.bg} an hour, 06:00 to 24:00 (about ${CAL.bg * 18} a day)`],
], [4360, 2500, 2500]));
C.push(para(`The late rate (${CAL.rates[3]}) exceeds the FAA's 28; plausible once the backlog cleared, but unconfirmed. The missing traffic could be checked against the FAA's OPSNET counts; it was not.`));
C.push(table(["Check", "Used to fit?", "Real", "Model"], [
  ["Hourly landings, airlines in the data: typical gap", "yes", "", `${f1(CAL.rmse)} flights an hour`],
  ["SFO arrivals: mean delay, min", "yes", f1(V.arr[0]), f1(V.arr[1])],
  ["Held flights: mean departure delay, min", "yes", f1(V.ctrl[0]), f1(V.ctrl[1])],
  ["SFO arrivals: median / 90th percentile delay, min", b("no"), `${V.arr[2]} / ${V.arr[4]}`, `${V.arr[3]} / ${V.arr[5]}`],
  ["Held flights leaving more than 4 h late", b("no"), `${HO.over4h}`, `${H.today.over4h}`],
  ["SFO departures: mean delay, min", b("no"), f1(V.hubDep[0]), f1(V.hubDep[1])],
  ["Diversions of SFO arrivals", b("no"), `${V.divObs}`, `${V.divSim} single run; ${f1(MC.today.abs.diverted[0])} average`],
  ["Single flights: average arrival delay error, min", b("no"), "", f1(V.arr[6])],
], [4300, 1200, 1700, 2160]));
C.push(...img("figures/fig2_landings.png", 6.3, "Figure 2. Hourly landings by the airlines in the data: real (bars) and model, current practice (line)."));
C.push(...img("figures/fig9_valid.png", 6.3, "Figure 3. Mean arrival delay by scheduled hour, and three averages."));
C.push(para([b("Verdict. "), run("The first three checks were fitting targets, so only the rest test the model. Delay percentiles, the hourly pattern and the long-hold tail match. Departure delays at SFO run "), run(`${Math.round(V.hubDep[0] - V.hubDep[1])} minutes low and diversions are too rare. Single flights are off by about ${Math.round(V.arr[6])} minutes, so flight stories here are illustrations, not predictions.`)]));
C.push(para([b("The FAA's 172 minutes. "), run(`That figure is a planning estimate made at issue, before cancellations, swaps and compression. The model's ${f1(S.today.avg)} minutes is the delay in the final plan. The fair check is what held flights experienced: ${f1(V.ctrl[0])} minutes real, ${f1(V.ctrl[1])} modelled. Crisis24's 172 repeats the advisory `), tagH("Crisis24"), run(", so it is not an independent source.")]));

// 8 results
C.push(h1("8. Results"));
C.push(h2(`8.1 Five rules, ${R.n} versions of the day`));
const rows71 = ["rbs", "today", "weighted", "wcap", "optimal"].map(s => [NAMES[s], f0(MC[s].abs.paxH[0]), s === "today" ? "baseline" : `${sgn(vs(s, "paxH")[0])} (${rng(s, "paxH")})`, f0(MC[s].abs.misconnect[0]), f0(MC[s].abs.stranded[0]), f1(MC[s].abs.cost[0] / 1e6), s === "today" ? "" : `${Math.round(100 * vs(s, "paxH")[3])}%`]);
C.push(table(["Rule", "Passenger-hours", "Change vs current practice (5 to 95%)", "Missed conn.", "Stranded overnight", "Cost, $M", "Days better"], rows71, [1650, 1150, 2500, 1050, 1050, 850, 1110], { numeric: true, highlight: [2] }));
C.push(note(`Includes about ${k1(S.today.cxl)} hours from cancelled flights' passengers, the same under every rule.`));
C.push(...img("figures/fig4_compare.png", 6.5, "Figure 4. Change against current practice: averages, with 5 to 95% ranges."));
C.push(para(`Schedule order alone is ${f0(vs("rbs", "paxH")[0])} passenger-hours worse than current practice: that is what airline swaps are worth. Shu's rule saves ${f0(STORM_SAVE)} more, the cap ${f0(-vs("wcap", "paxH")[0])}, the benchmark ${f0(-vs("optimal", "paxH")[0])}. Shu's rule cuts missed connections (${sgn(vs("weighted", "misconnect")[0])}); the benchmark adds some (${sgn(vs("optimal", "misconnect")[0])}), trading them for fuller flights landing earlier.`));
C.push(h2("8.2 Where the queue waited"));
C.push(...img("figures/fig3_state.png", 6.3, "Figure 5. SFO-bound flights held at origin, flying, and circling near SFO; current practice, single run."));
C.push(para(`From 14:00 to 23:00, 30 to 40 flights sat held at any moment. Circling near SFO peaked at about 17 planes around 19:00, after holding was allowed and the ground stop began. Shu's rule cut circling by about ${f0(-vs("weighted", "airHoldH")[0])} aircraft-hours on average.`));
C.push(h2("8.3 Who pays"));
C.push(...img("figures/fig5_fair.png", 6.4, `Figure 6. Time held at the gate, ${H.today.n} held flights that flew (single run). Left: wait at each percentile; dotted, real departure delay. Right: flights held over 4 hours.`));
C.push(para(`Shu's rule shortens short waits and lengthens long ones. The 25th percentile falls from ${H.today.holdQ[5]} to ${H.weighted.holdQ[5]} minutes, the median barely moves (${H.today.holdQ[10]} to ${H.weighted.holdQ[10]}), and ${H.weighted.over8h} flights wait over 8 hours, against ${H.today.over8h} under current practice and ${H.wcap.over8h} with the cap.`));
C.push(para([b("Why. "), run("Once the waiting credit stops growing, a small flight with few connections scores about 0.45, and in a queue that never empties there is always a fuller flight scoring higher. Current practice also holds flights over 4 hours, because airlines move their own small flights back; only schedule order does not.")]));
C.push(...img("figures/fig6_airlines.png", 6.4, "Figure 7. Average time held at the gate by airline (single run)."));
C.push(table(["Airline", "Held flights", "Avg hold, min: current", "Shu's rule", "With cap", "Cost-optimal", "Passenger-hours: current → Shu"], ["UA", "AS", "DL", "AA", "WN", "F9", "B6"].map(c => [({ UA: "United", AS: "Alaska", DL: "Delta", AA: "American", WN: "Southwest", F9: "Frontier", B6: "JetBlue" })[c], `${H.today.by[c][0]}`, `${H.today.by[c][1]}`, `${H.weighted.by[c][1]}`, `${H.wcap.by[c][1]}`, `${H.optimal.by[c][1]}`, `${f0(S.today.carPaxH[c])} → ${f0(S.weighted.carPaxH[c])}`]), [1300, 1000, 1500, 1050, 1050, 1100, 2360], { numeric: true, highlight: [1] }));
C.push(para(`Alaska, with many small regional jets, loses: its passengers' delay roughly doubles (${f0(AS("today"))} to ${f0(AS("weighted"))} passenger-hours; ${f0(AS("wcap"))} with the cap). Southwest, Frontier and American, flying full single-aisle jets, gain most. United's mainline gains offset its regional losses.`, { spacing: { before: 140, after: 140 } }));
C.push(h2("8.4 Flight by flight"));
const FC = R.flightCols, fi = n => FC.indexOf(n);
const flRows = R.flights.map(r => [`${r[fi("fn")]} from ${r[fi("org")]}`, `${r[fi("pax")]}`, `${r[fi("connPax")]}`, `${r[fi("today_late")] ?? "cxl"}`, `${r[fi("weighted_late")] ?? "cxl"}`, `${r[fi("wcap_late")] ?? "cxl"}`, `${r[fi("obs_dep_delay")]}`]);
C.push(table(["Flight (single run)", "Passengers", "Connecting", "Minutes late: current", "Shu's rule", "With cap", "Real departure delay"], flRows, [1900, 1100, 1100, 1700, 1100, 1060, 1400], { numeric: true }));
C.push(note("Minutes late at the gate, including time held, circling and knock-on from the aircraft's earlier flights."));
C.push(para(`United Express 5401 from Redding (46 passengers, 29 connecting) lands about five hours earlier under Shu's rule; under current practice United moved it behind its larger flights. Alaska 3380 from Palm Springs (55 passengers, 4 connecting), due 08:35, waits until the program ends at 23:51. The cap lands it 101 minutes late.`));
C.push(h2("8.5 What else could have been done"));
C.push(...img("figures/fig8_counterfactual.png", 6.3, "Figure 8. Passenger-hours under other programs and assumptions, against current practice (single runs)."));
C.push(table(["What-if (current practice unless stated)", "Passenger-hours vs current practice", "Diversions", "Circling, aircraft-h", "Stranded"], [
  ["As run", "0", `${S.today.diverted}`, `${S.today.airH}`, f0(S.today.stranded)],
  ["Shu's weighted rule", sgn(dT("weighted")), `${S.weighted.diverted}`, `${S.weighted.airH}`, f0(S.weighted.stranded)],
  ["No ground stop", sgn(dCF("noGroundStop")), `${CF.noGroundStop.diverted}`, `${CF.noGroundStop.airH}`, f0(CF.noGroundStop.stranded)],
  ["Program as first issued", sgn(dCF("issuedOnly")), `${CF.issuedOnly.diverted}`, `${CF.issuedOnly.airH}`, f0(CF.issuedOnly.stranded)],
  ["No compression", sgn(dCF("noCompression")), `${CF.noCompression.diverted}`, `${CF.noCompression.airH}`, f0(CF.noCompression.stranded)],
  ["No airline swaps", sgn(dCF("noSubstitution")), `${CF.noSubstitution.diverted}`, `${CF.noSubstitution.airH}`, f0(CF.noSubstitution.stranded)],
  ["No empty seats for rebooking", sgn(dCF("noEmptySeats")), `${CF.noEmptySeats.diverted}`, `${CF.noEmptySeats.airH}`, f0(CF.noEmptySeats.stranded)],
  ["No program (all flights queue in the air)", sgn(dCF("noProgram")), `${CF.noProgram.diverted}`, `${CF.noProgram.airH}`, f0(CF.noProgram.stranded)],
], [3960, 1700, 1100, 1300, 1300], { numeric: true }));
C.push(sp());
C.push(bullet([b("The program and its revision paid off. "), run(`Without a program: ${sgn(dCF("noProgram"))} passenger-hours and about ${CF.noProgram.diverted} diversions. Keeping the first plan all day: ${sgn(dCF("issuedOnly"))} and ${CF.issuedOnly.diverted} diversions.`)]));
C.push(bullet([b("Rebooking seats matter most. "), run(`With no empty seats, overnight strandings rise from ${f0(S.today.stranded)} to ${f0(CF.noEmptySeats.stranded)}.`)]));
C.push(bullet([b("The ground stop result is unreliable. "), run(`Removing it barely changes the outcome (${sgn(dCF("noGroundStop"))}), but the model diverts too few flights, which is what ground stops prevent.`)]));
C.push(bullet([b("Compression may add circling: a hypothesis. "), run(`The runway landed fewer than planned (${CAL.rates[0]} and ${CAL.rates[1]} against 28 and 22), so refilled slots turned into circling: ${S.today.airH} aircraft-hours with compression, ${CF.noCompression.airH} without. The rates were fitted with compression on, so this needs checking against real holding data.`)]));

// 9 sensitivity
C.push(h1("9. Sensitivity"));
C.push(para("Passenger-hours saved against current practice when one larger assumption changes (single runs).", { keepNext: true }));
const sRows = R.sens.map(r => [r[0].replace("No airline substitution in today", "No airline swaps in current practice").replace("Weights: no aging term", "Weights: no waiting credit"), f0(r[1][0] - r[2][0]), f0(r[1][0] - r[3][0]), f0(r[1][0] - r[4][0]), `${f0(r[1][1] - r[2][1])}`, `${f0(r[1][5])} / ${f0(r[2][5])}`]);
C.push(table(["Case", "Shu's rule saves, pax-h", "With cap", "Cost-optimal", "Fewer missed conn., Shu", "Worst assigned delay, current / Shu"], sRows, [3060, 1200, 1100, 1200, 1300, 1500], { numeric: true }));
C.push(sp());
C.push(bullet([b("Robust. "), run(`Shu's saving stays between ${f0(Math.min(...["Connections 25% fewer than tickets show", "Fuller planes: 10% fewer resellable seats", "Diversion after 35 min holding", "Compression every 15 min", "Cancellations known 4 h ahead"].map(n => sv(n, 2))))} and ${f0(Math.max(...["Connections 35% more than tickets show", "Cancellations known 4 h ahead"].map(n => sv(n, 2))))} passenger-hours across connections, rebooking seats, holding fuel, compression and cancellation notice.`)]));
C.push(bullet([b("Airline swaps set the baseline. "), run(`Without them, Shu's rule would save ${f0(sv("No airline substitution in today", 2))}, three times as much.`)]));
C.push(bullet([b("Connections alone backfires. "), run(`It prevents the most missed connections but costs ${f0(-sv("Weights: connections only", 2))} passenger-hours, as in study 1.`)]));
C.push(bullet([b("The weights are untuned. "), run(`Passengers only, or no waiting credit, save slightly more (${f0(sv("Weights: passengers only", 2))}, ${f0(sv("Weights: no aging term", 2))}) with longer worst waits. Capped, passengers only saves ${f0(sv("Weights: passengers only", 3))}, the best capped result.`)]));
C.push(bullet([b("The cap is cheap. "), run(`A 120-minute cap keeps ${f0(sv("Fairness cap 120 min", 3))} of the saving, 60 minutes ${f0(sv("Base case", 3))}, 30 minutes ${f0(sv("Fairness cap 30 min", 3))}.`)]));

// 10 fog vs storm
C.push(h1("10. Fog day against storm day"));
C.push(...img("figures/fig10_fogstorm.png", 6.2, `Figure 9. Passenger-hours saved per held flight against current practice, same simulator: fog day (${FOG_HELD} held flights, 30 versions) and storm day (${STORM_HELD} held flights, ${R.n} versions).`));
C.push(para(`Per held flight, Shu's rule saved about ${f1(perFog)} passenger-hours on the fog day and ${f0(perStorm)} on the storm day. A long program keeps a long queue, mixing many airlines' flights; airlines can already reorder their own, but only a cross-airline rule can put a full flight ahead of another airline's near-empty one. The same length exposes the starvation problem, which never showed in a 2.7-hour program.`));

// 11 practice
C.push(h1("11. Toward practice"));
C.push(bullet([b("Data. "), run("The FAA does not see passenger counts or itineraries. Airlines already share flight plans and cancellations during programs; they would also need to share passenger and connection counts.")]));
C.push(bullet([b("Trust. "), run("A score airlines can raise invites gaming, so counts would need auditing afterwards.")]));
C.push(bullet([b("Equity. "), run("Delay moves from small aircraft and small communities to everyone else. A cap limits this, but the argument over who waits is the main obstacle.")]));
C.push(bullet([b("Who decides. "), run("Schedule order is the agreed basis for sharing delay between airlines; changing it needs the FAA and airlines to agree.")]));
C.push(para("The order is not the only lever. On this day airline swaps, the program itself and rebooking capacity each mattered as much or more."));

// 12 weak
C.push(h1("12. Where the evidence is weak"));
for (const t of [
  "One extreme day at one airport.",
  "Ranges cover day-to-day noise only; bigger unknowns were tested one at a time (Section 9), so \"better on 100% of days\" overstates certainty about the size of the gain.",
  "Three validation checks were fitting targets (Section 7).",
  "Which flight feeds which is estimated from three-month ticket shares; international connections are missing.",
  "Airline swaps use the model's own costs, a best case. Cancellations do not react to the rule; a real airline would likely cancel a flight facing a 17-hour wait.",
  `The runway rates and the ${CAL.bg} missing arrivals an hour are fitted, not observed; the compression result depends on them.`,
  "SFO departure delays run about 14 minutes low and diversions too rare, understating knock-on effects for every rule.",
  "Scores are scaled to the day's largest held flight, so a flight can rank differently on another day.",
  "The 28-an-hour rate comes from an FAA table quoted by NBAA. Dollar costs are estimates; passenger-hours do not depend on them.",
]) C.push(bullet(t));

// 13 next
C.push(h1("13. What to test next"));
for (const t of [
  "A waiting credit that keeps growing, and an absolute cap on any flight's wait.",
  "Airlines cancelling flights past a delay threshold.",
  "Weights fitted for long programs, with the cap in place.",
  "Missing traffic against OPSNET; runway rates refitted without compression; circling against real flight tracks.",
  "All big unknowns varied together in the simulated versions.",
  "The 22 November program and a long East Coast thunderstorm program.",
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
C.push(note("Also used, without a stable link: the FAA's SFO runway 19 rate table (quoted by NBAA) and Xiong & Hansen (2013) on airline cancellations during programs. Study 1's reading list also applies."));

// appendix
C.push(new Paragraph({ children: [new PageBreak()] }));
C.push(h1("Appendix A. Parameters"));
C.push(table(["Module", "Parameter", "Value", "Tag"], [
  ["Capacity", "Runway rate achieved, by setup", `${CAL.rates.join(", ")} an hour`, "C"], ["Capacity", "Arrivals missing from the data", `${CAL.bg} an hour, 06:00 to 24:00`, "C"], ["Capacity", "Departure rate", "30 an hour", "E"],
  ["Program", "Advisories replayed", "025, 077, 013, 014, 017, cancellation", "H"], ["Program", "Departure time window", "±5 min", "H"], ["Program", "Compression", "every 30 min, 06:00 to 23:30, earlier only", "E"],
  ["Program", "Cancellation known before departure", "120 min", "E"], ["Program", "Release after cancellation", "15 min", "E"],
  ["Physics", "Typical taxi out / in", "15 / 7 min (flight's own when known)", "E"], ["Physics", "Minimum turnaround", "30 / 40 / 75 min", "E"], ["Physics", "Diversion", "after 50 min circling, back 95 min later", "E"],
  ["Simulated versions", "Number; spreads", `${R.n}; flight time ±4%, taxi ±3 min, runway rate ±8% (1 s.d.)`, "E"],
  ["Passengers", "Seats, share filled", "T-100 route values, Nov 2024", "H"], ["Passengers", "Connections", "DB1B Q4 2024 shares by airline, origin, destination", "H"],
  ["Passengers", "Connection window; missed if", "35 to 240 min; under 15 min left", "H"], ["Passengers", "Rebooking", "empty seats, same airline, else overnight", "E"],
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
