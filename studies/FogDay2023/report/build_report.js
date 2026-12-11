// Builds the Word research report. Run from the project root: node report/build_report.js
const fs = require("fs");
const d = require("docx");
const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  HeadingLevel, BorderStyle, LevelFormat, ExternalHyperlink, Footer, PageNumber, TabStopType, PageBreak,
  Math: OMath, MathRun, MathSubScript, MathSuperScript, MathSum, MathFraction, MathSubSuperScript } = d;

const R = JSON.parse(fs.readFileSync("data/build/results.json"));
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
const subsup = (base, s, p) => new MathSubSuperScript({ children: [mr(base)], subScript: [mr(s)], superScript: [mr(p)] });
function eqImg(file, wIn) { const buf = fs.readFileSync(file); const { width, height } = pngSize(buf); const wpx = wIn * 96; return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 100, after: 180 }, children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: wpx * height / width }, altText: { title: "equation", description: "equation", name: file } })] }); }
const eq = (children) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80, after: 160 }, children: [new OMath({ children })] });

// ---------- numbers ----------
const S = R.schemes, NW = R.noWeather, NG = R.noGdpWeather;
const fogPH = k => ((k === "nogdp" ? NG : S[k]).paxMin - NW.paxMin) / 60;
const fogMis = k => (k === "nogdp" ? NG : S[k]).misconnectPax - NW.misconnectPax;
const fogCost = k => ((k === "nogdp" ? NG : S[k]).cost.total - NW.cost.total) / 1000;
const savePH = fogPH("rbs") - fogPH("weighted"), saveOptPH = fogPH("rbs") - fogPH("optimal");
const pct = (a, bb) => Math.round(100 * (a - bb) / a);
const sens = Object.fromEntries(R.sens.map(s => [s.name, s]));

// ---------- content ----------
const C = [];
// cover block
C.push(new Paragraph({ spacing: { before: 600, after: 120 }, children: [run("RESEARCH REPORT · DECEMBER 2026", { size: 18, color: MUTED, characterSpacing: 20 })] }));
C.push(new Paragraph({ spacing: { after: 160 }, children: [run("Who Lands First?", { size: 60, bold: true, color: NAVY })] }));
C.push(new Paragraph({ spacing: { after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: MAG, space: 8 } },
  children: [run("Re-ranking arrival slots in a real San Francisco fog ground delay program: the FAA's schedule order against a weighted passenger priority", { size: 28, color: "33393F" })] }));
C.push(para([b("Author: "), run("Shu, with analysis and simulation by Claude")]));
C.push(para([b("Case: "), run("San Francisco International (SFO), Tuesday 26 September 2023, marine stratus ground delay program, 08:30 to 11:13 PDT")]));
C.push(para([b("Code, data and interactive replay: "), link("github.com/Shoeyoung25/WhoLandsFirst", "https://github.com/Shoeyoung25/WhoLandsFirst")]));
C.push(para([run("Tags used throughout: ", { color: MUTED, size: 19 }), run("[H: source]", { color: BLUE, size: 19 }), run(" hard data read from a cited source; ", { color: MUTED, size: 19 }), run("[E: reasoning]", { color: MAG, size: 19 }), run(" estimate, assumption or model output.", { color: MUTED, size: 19 })]));
C.push(para([b("Update, December 2026. "), run("This study compares Shu's rule with schedule order alone. Real programs also let airlines swap their own flights and refill freed slots (compression). Study 2 rebuilt the simulator with both and reran this day: against that current practice, Shu's rule saved about 106 passenger-hours, roughly 0.6% of passenger delay, rather than a quarter of the fog's added delay. The results below remain valid as a comparison with schedule order, but schedule order is not what happens today. See study 2, \"Who Lands First in a Storm?\", in the same repository.")], { spacing: { before: 120, after: 200, line: 300 }, keepLines: true, shading: { type: ShadingType.CLEAR, color: "auto", fill: TINT }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: MAG, space: 8 } }, indent: { left: 200, right: 200 } }));
C.push(sp(200));
C.push(new Paragraph({ spacing: { after: 100 }, children: [b("Contents")] }));
for (const t of ["1. Summary of findings", "2. Background: how a ground delay program hands out slots", "3. The case: SFO, 26 September 2023", "4. Data", "5. The model", "6. Does the model reproduce the real day?", "7. Results", "8. Sensitivity", "9. Discussion", "10. Where the evidence is weak", "11. What to test next", "12. Sources", "Appendix A. Parameter register"])
  C.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 240 }, children: [run(t, { size: 21 })] }));
C.push(new Paragraph({ children: [new PageBreak()] }));

// 1 summary
C.push(h1("1. Summary of findings"));
C.push(para([run("Read with the update on the cover: the comparison below is with schedule order, not with current practice.", { color: MUTED, size: 19, italics: true })]));
C.push(para([run("The question: in a weather ground delay program, would ranking flights by who is hurt most by waiting (special flights, connecting passengers and later legs of the same aircraft, then passengers on board, then schedule order) beat the FAA's base rule, schedule order (first scheduled, first served)? We replayed one real, typical day flight by flight under both rules and under a cost-optimal benchmark. All figures below are model outputs calibrated to the real day "), tagE("Section 6")]));
C.push(num([b(`Shu's weighted rule cut the delay the fog day caused by about a quarter. `), run(`Measured against the same day without fog, passenger delay fell from ${f0(fogPH("rbs"))} to ${f0(fogPH("weighted"))} passenger-hours (${pct(fogPH("rbs"), fogPH("weighted"))}%), missed connections from ${f0(fogMis("rbs"))} to ${f0(fogMis("weighted"))} (${pct(fogMis("rbs"), fogMis("weighted"))}%) and the cost of delay from $${f0(fogCost("rbs"))}k to $${f0(fogCost("weighted"))}k (${pct(fogCost("rbs"), fogCost("weighted"))}%). The program and the arrival rate were identical; only the order of the 52 held flights changed.`)]));
C.push(num([b(`It captured ${Math.round(100 * savePH / saveOptPH)}% of what a perfect allocation could save. `), run(`A cost-optimal assignment solved exactly saved ${f0(saveOptPH)} passenger-hours against ${f0(savePH)} for the weighted rule. The simple score is close to the ceiling for this day.`)]));
C.push(num([b("The price is fairness for small flights. "), run(`The worst-held flight waited ${f0(S.weighted.gdpMax)} minutes instead of ${f0(S.rbs.gdpMax)}. Flights under 90 passengers waited about 10 minutes longer on average while larger ones gained about 10. Alaska's held flights, mostly 76-seat regional jets, averaged 29 minutes instead of 21.`)]));
C.push(num([b("The bigger loss on this day was the size and length of the program, not the order. "), run(`If the same flights had simply queued in the air at the real runway rate with no ground program, the fog would have cost about ${f0(fogPH("nogdp"))} passenger-hours. The program as issued cost ${f0(fogPH("rbs"))}: it was planned to 11:59, the deck broke near 11:00, and it was cancelled at 11:13. This idealised comparison ignores the safety and workload limits on airborne holding, but the direction matches published findings that roughly half of SFO's program delay is excess.`)]));
C.push(num([b("Gains grow on harder days, and one weighting backfires. "), run(`With four more arrivals an hour the weighted rule saved ${f0((sens["Tougher day (+4 background arrivals/h)"].rbs.paxMin - sens["Tougher day (+4 background arrivals/h)"].weighted.paxMin) / 60)} passenger-hours; at a 30 per hour program rate, ${f0((sens["Program rate 30/h"].rbs.paxMin - sens["Program rate 30/h"].weighted.paxMin) / 60)}. Ranking on connections alone prevented the most missed connections but lost ${f0(-(sens["Weights: connections only"].rbs.paxMin - sens["Weights: connections only"].weighted.paxMin) / 60)} passenger-hours overall.`)]));
C.push(para([b("Bottom line. "), run("A weighted priority is worth pursuing, but it is a second-order lever. It needs a fairness guard (a cap on any flight's extra delay) and passenger data that only airlines hold. Shorter, forecast-driven programs would save more on a day like this one.")], { spacing: { before: 120, after: 200, line: 300 }, shading: { type: ShadingType.CLEAR, color: "auto", fill: TINT }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: MAG, space: 8 } }, indent: { left: 200, right: 200 } }));

// 2 background
C.push(h1("2. Background: how a ground delay program hands out slots"));
C.push(para([run("When an airport's arrival capacity drops below demand, the FAA's Command Center can issue a ground delay program (GDP). Instead of letting aircraft circle, it holds them at their departure airports with an expected departure clearance time (EDCT) so that they arrive at the reduced rate "), tagH("FAA JO 7210.3, 18-10")]));
C.push(bullet([b("Slots. "), run("The program rate (for example 36 arrivals an hour) is turned into a grid of arrival slots across the program window.")]));
C.push(bullet([b("Exemptions first. "), run("Flights already airborne, flights departing beyond a distance scope, international flights and flights departing very soon after issue are exempt; they keep their times and take slots first "), tagH("MITRE 2012; FSM guide")]));
C.push(bullet([b("Schedule order. "), run("Formally ration by schedule (RBS). Every other flight, in order of originally scheduled arrival, takes the earliest free slot it can physically reach. Its EDCT is the slot time minus its flying time "), tagH("Ball, Vossen & Hoffman")]));
C.push(bullet([b("Airline swaps and compression. "), run("Airlines may swap or cancel within their own slots; the FAA periodically compresses the schedule, giving vacated slots first to the airline that released them "), tagH("Schummer & Vohra 2013")]));
C.push(bullet([b("Cancellation. "), run("When weather improves the program is cancelled and held flights are released.")]));
C.push(para([run("RBS is defended because it is simple and equitable: it treats a 50-seat regional jet and a 300-seat widebody the same and gives each airline delay in proportion to its schedule. Its known weakness is that it ignores what a minute of delay costs on each flight. Studies of passenger-weighted rules report passenger-delay reductions of 15 to 23% at New York airports "), tagH("Manley 2008"), run(", and passenger-centric optimisation of 20 to 60% in poor weather "), tagH("Jacquillat 2022"), run(". Compression can erode up to about 30% of the apparent gains of such rules "), tagH("Fearing & Barnhart 2010"), run(".")]));

// 3 case
C.push(h1("3. The case: SFO, 26 September 2023"));
C.push(para([run("SFO lands on two parallel runways only 750 ft apart. In clear weather aircraft land in side-by-side pairs; when marine stratus sits below about 3,500 ft, pairs stop and the arrival rate roughly halves "), tagH("MIT Lincoln Lab, Clark 2009"), run(". Stratus threatens 75 to 100 days a year and is the cause of close to 90% of SFO ground delay programs "), tagH("NASA Ames, Wang & Kulkarni"), run(". This is the most common kind of program at the US airport that runs among the most programs (181 in 2019) "), tagH("Liu & Hansen 2022"), run(".")]));
C.push(para([run("A 2023 day was chosen deliberately: on 30 March 2026 the FAA withdrew SFO's waiver for side-by-side visual approaches, cutting its clear-weather rate from 54 to 36 an hour, so 2026 days are not typical "), tagH("Travelers Today, Aug 2026"), run(".")]));
C.push(h2("3.1 Timeline"));
C.push(para([run("KSFO METAR is SFO's routine weather report; ADVZY is an FAA advisory, the public notice that issues or changes a program. Ceiling is the height of the lowest cloud layer covering more than half the sky.", { size: 20, color: MUTED })]));
C.push(table(["Time (PDT)", "Source", "Event"], [
  ["Overnight", "KSFO METAR", "Ceiling 2,200 to 2,800 ft broken or overcast"],
  ["05:46", "ADVZY 035", "Proposed program: arrivals 08:30 to 10:59 at 36/h, average delay 37, max 88 min"],
  ["05:58", "ADVZY 036", "Program issued after the planning call, extended to 11:59: 36/h, average 41, max 104 min; scope 1,000 nm plus Vancouver and Calgary; arrivals 28L/28R, departures 1L/1R"],
  ["07:56", "KSFO METAR", "Broken at 1,500 ft"],
  ["09:56", "KSFO METAR", "Broken at 1,300 ft"],
  ["10:43", "ADVZY 062", "National operations plan still lists the program until 11:59"],
  ["10:56", "KSFO METAR", "Scattered at 1,300 ft: no ceiling"],
  ["11:13", "ADVZY 069", "Program cancelled, 46 minutes before its planned end"],
], [1300, 1400, 6660]));
C.push(...img("figures/fig1_day.png", 6.4, "Figure 1. Cloud ceiling from hourly KSFO reports and the program as issued. Shaded band: the program window as it actually ran."));
C.push(h2("3.2 Traffic and airlines"));
C.push(para([run(`The case covers ${R.counts.sfoArr} SFO arrivals scheduled 04:00 to 16:00 and ${R.counts.sfoDep} departures 05:00 to 18:00 (${R.counts.core} flights, about ${f0(R.counts.paxCore)} passengers), plus every other leg those ${363} aircraft flew from the evening before to the next morning: ${f0(R.counts.legs)} legs in all `), tagH("BTS on-time data"), run(". United-branded flights (United and United Express) are 50% of SFO flights in the data; Alaska 17%, Delta 10%, American 8%, Southwest 7%, JetBlue 4%, Frontier 3%. Across all SFO traffic, including foreign carriers not in the US data, United carries about 45% of passengers "), tagH("DWU Consulting")]));
C.push(table(["Airline (brand)", "SFO flights in case", "Share", "Held by program"], [
  ["United (incl. SkyWest United Express)", "247", "50%", "30"], ["Alaska (incl. SkyWest, Horizon)", "85", "17%", "10"], ["Delta", "51", "10%", "3"],
  ["American", "40", "8%", "2"], ["Southwest", "34", "7%", "5"], ["JetBlue", "18", "4%", "1"], ["Frontier", "16", "3%", "1"], ["Hawaiian", "2", "<1%", "0"],
], [4060, 1900, 1400, 2000], { numeric: true }));
C.push(sp());

// 4 data
C.push(h1("4. Data"));
C.push(table(["Dataset", "What it gives", "How it was obtained"], [
  [[b("BTS On-Time, Marketing Carrier"), run(" Sep 2023", { size: 19 })], "Every flight by the large US carriers: brand and operating carrier, tail number, scheduled and actual times, taxi and air times, delay causes", "31.5 MB monthly file downloaded and unzipped inside a browser on the BTS site, then filtered to SFO on 25 to 27 Sep and every leg of the 383 aircraft that touched SFO (1,538 legs)"],
  [[b("BTS T-100 Segment"), run(" Sep 2023", { size: 19 })], "Seats, passengers and departures by carrier and route for the month", "Download form replayed in the browser; 947 matching routes. Gives seats per flight and route load factor"],
  [b("FAA ATCSCC advisories"), "Program parameters, revisions and cancellation", "Advisory database, advisories 035, 036, 062 and 069 of 26 Sep 2023"],
  [b("KSFO METAR"), "Hourly ceiling and visibility", "Iowa Environmental Mesonet ASOS archive"],
  [b("Literature"), "Program rules, connection rates, costs, value of time", "Published FAA rules, academic studies and FAA cost guidance; see Section 12"],
], [2200, 3400, 3760]));
C.push(para([b("Not in any public dataset: "), run("how many passengers were on each flight, how many were connecting and to which flight, and whether anyone aboard was a priority traveller. These are estimated (Section 5.5). No special flights (medical, military, team charters) appear in the data; the simulation lets a user mark any flight as special.")], { spacing: { before: 140, after: 140 } }));

// 5 model
C.push(h1("5. The model"));
C.push(para("The simulation is written as separate rule modules that read a single parameter file; no value is embedded in the logic. The same engine runs in the interactive page and in the analysis scripts that produced every number in this report."));
C.push(h2("5.1 Weather and runway capacity"));
C.push(para([run("Side-by-side landings need a ceiling of 3,500 ft or more: 54 arrivals an hour "), tagH("Travelers Today"), run(". Below it, one stream: 36 an hour, the program rate the FAA used "), tagH("ADVZY 036"), run(". A clear report restores pairs only if the next hourly report is also clear, then after a 15-minute reconfiguration "), tagE("filters the brief break at 08:56"), run(". Departures run at 42 an hour "), tagE("FAA capacity profile, 78 operations less 36 arrivals"), run(".")]));
C.push(h2("5.2 The program planner"));
C.push(para([run("At 05:58 the planner builds slots at 36 an hour from 08:30 to 11:59 and 54 an hour after. A flight's earliest runway time of arrival (ERTA) is its scheduled departure plus 15 minutes of taxi plus its en-route time. Flights whose ERTA falls in the window are exempt if airborne, departing within 45 minutes of issue "), tagE("our reading of the comment TIME +45"), run(", or more than 1,000 nm away (Vancouver and Calgary included). Of 105 flights in the window, 53 were exempt (35 airborne, 11 departing soon, 7 beyond scope) and 52 were held. Exempt flights and a background stream of 3 arrivals an hour representing traffic missing from the US data take their slots first "), tagE("calibrated, Section 6"), run(". The allocation rule then hands out the remaining slots, and EDCT = slot minus en-route time minus taxi. At 11:13 the program is cancelled; held flights still at the gate push back 15 minutes later.")]));
C.push(h2("5.3 Three allocation rules"));
C.push(bullet([b("Schedule order (RBS). "), run("Held flights in order of original scheduled arrival, each taking the earliest free slot at or after its ERTA.")]));
C.push(bullet([b("Shu's weighted rule. "), run("Slots are filled in time order. Each slot goes to the eligible flight (ERTA at or before the slot) with the highest score:")]));
C.push(eqImg("figures/eq_score.png", 5.6))
C.push(para([run("where each feature is scaled to 0 to 1 across the held flights. "), i("Special"), run(" is 0 or 1. "), i("Connections at risk"), run(" weights each group of connecting passengers by how little slack their connection has, with τ = 60 min:")]));
C.push(eqImg("figures/eq_conn.png", 2.9))
C.push(para([run("where "), i("n"), run(" is the number of passengers connecting to outbound flight "), i("j"), run(" and "), i("s"), run(" the inbound delay that connection can absorb. "), i("Downstream"), run(" does the same for later legs of the same aircraft, weighted by their passengers and cumulative turn slack. "), i("Passengers on board"), run(" is seats times load factor. The last term is Shu's fourth tier, schedule order, expressed as time already waited so that no flight waits indefinitely. Default weights follow Shu's ranking: special 3.0, connections 1.0, downstream 1.0, passengers 0.6, time waited 0.3.")]));
C.push(bullet([b("Cost-optimal benchmark. "), run("Minimises the expected cost of all held flights over all slots, solved exactly with the Hungarian algorithm, using:")]));
C.push(eqImg("figures/eq_cost.png", 6.2))
C.push(para([run("with "), i("v"), run(" the value of passenger time, "), i("c"), run(" the airline's cost per minute at the gate, "), i("m"), run(" the handling cost of a misconnection and "), i("r"), run(" the extra delay of a misconnected passenger. It is a benchmark of what is achievable with perfect information, not a proposal.")]));
C.push(h2("5.4 Flight physics"));
C.push(para([run("A minute-by-minute replay moves every aircraft through gate, taxi, flight, runway queue and turn. En-route time is each flight's own observed air time, or for SFO arrivals during the disturbed period the median air time on that route from undisturbed flights. Runways are token-bucket servers at the weather-driven rate. Each aircraft's next leg leaves at the later of its schedule and its arrival plus a minimum turn (30, 40 or 75 minutes for regional, narrowbody and widebody "), tagE("industry typical"), run("). Delays from airline causes reported to BTS are carried as given "), tagH("BTS carrier delay field"), run(".")]));
C.push(h2("5.5 Passengers, connections and costs"));
C.push(table(["Quantity", "Value used", "Basis"], [
  ["Seats per flight", "T-100 route average for the operating carrier", "[H] BTS T-100, Sep 2023"],
  ["Load factor", "T-100 route passengers ÷ seats (81.6% if missing)", "[H] BTS T-100; FRED LOADFACTORD"],
  ["Connecting share", "United 33%, Alaska 8%, Delta and American 7%, others 5%", "[E] DWU ranges: United 27 to 40%, SFO about 13%"],
  ["Connection built if layover", "35 to 240 min, same airline family, weighted to shorter layovers", "[H] United SFO minimum connect 35 min (secondary)"],
  ["Connection missed if", "under 15 min remain at actual times", "[H] Barnhart, Fearing & Vaze"],
  ["Rebooked passenger", "next same-airline flight to the destination + 30 min, else 320 min", "[H] 320 min, morning disrupted passengers (NEXTOR)"],
  ["Value of passenger time", "$60.5 per hour", "[E] FAA/DOT $47.10 (2015$) moved to 2023$ by CPI-U"],
  ["Airline cost per minute", "Airborne 51 / 85 / 175; at gate about half", "[H] FAA variable cost per block hour; [E] gate ratio from Westminster"],
  ["Misconnection handling", "$50 per passenger", "[E] no US source found"],
], [2300, 3700, 3360]));
C.push(para([run(`Built this way, ${f0(R.counts.connPax)} of the day's SFO arrivals are connecting passengers spread over ${f0(R.counts.conns)} inbound-outbound pairs; the 52 held flights carried about 5,250 passengers, about 1,100 of them connecting `), tagE("model")], { spacing: { before: 140, after: 140 } }));

// 6 validation
C.push(h1("6. Does the model reproduce the real day?"));
C.push(para([run("Before comparing rules, the model was run with schedule order and checked against what actually happened. One quantity cannot be observed: traffic missing from the US data (foreign airlines, cargo, general aviation). A sweep of seven variants showed it is the decisive calibration knob. With 3 extra arrivals an hour the model reproduces both checks at once "), tagE("calibration")]));
C.push(table(["Check", "Real", "Model"], [
  ["Held flights: mean departure delay, min", f1(R.validationCtrl.reduce((a, v) => a + v.act, 0) / R.validationCtrl.length), f1(R.validationCtrl.reduce((a, v) => a + v.sim, 0) / R.validationCtrl.length)],
  ["SFO arrivals 07:00 to 13:00: mean arrival delay, min", f1(R.validation.reduce((a, v) => a + v.act, 0) / R.validation.length), f1(R.validation.reduce((a, v) => a + v.sim, 0) / R.validation.length)],
  ["Per-flight arrival delay: mean absolute error, min", "", f1(R.validation.reduce((a, v) => a + Math.abs(v.act - v.sim), 0) / R.validation.length)],
], [5560, 1900, 1900], { numeric: true }));
C.push(...img("figures/fig7_valid.png", 6.3, "Figure 2. Schedule order in the model against the real day. Averages agree; individual flights scatter by about 12 minutes, reflecting EDCT compliance, swaps and compression that the model does not reproduce."));
C.push(para([run(`One mismatch remains: with this calibration the planned average delay of held flights is ${f1(S.rbs.gdpAvg)} minutes, below the 41 minutes the FAA's tool predicted at issue. The FAA's figure includes reserve slots held back for unscheduled flights ("MED POP-UPS") that are later compressed away; the model calibrates to what flights actually experienced instead `), tagE("interpretation")]));

// 7 results
C.push(h1("7. Results"));
C.push(...img("figures/fig2_demand.png", 6.4, "Figure 3. Scheduled arrivals, runway capacity and landings in 15-minute bins. The 09:00 bank exceeded the single-stream rate; the program spread it out until 11:13."));
C.push(h2("7.1 The three rules on the real day"));
C.push(table(["Measure", "No program (ideal air queue)", "Schedule order", "Shu's weighted", "Cost-optimal"], [
  ["Passenger-hours caused by the fog day", f0(fogPH("nogdp")), f0(fogPH("rbs")), f0(fogPH("weighted")), f0(fogPH("optimal"))],
  ["Missed connections caused", f0(fogMis("nogdp")), f0(fogMis("rbs")), f0(fogMis("weighted")), f0(fogMis("optimal"))],
  ["Cost caused, $ thousands", f0(fogCost("nogdp")), f0(fogCost("rbs")), f0(fogCost("weighted")), f0(fogCost("optimal"))],
  ["Held flights: average ground delay, min", "0", f1(S.rbs.gdpAvg), f1(S.weighted.gdpAvg), f1(S.optimal.gdpAvg)],
  ["Held flights: 90th percentile, min", "0", f0(S.rbs.gdpP90), f0(S.weighted.gdpP90), f0(S.optimal.gdpP90)],
  ["Held flights: worst, min", "0", f0(S.rbs.gdpMax), f0(S.weighted.gdpMax), f0(S.optimal.gdpMax)],
  ["Airborne holding, plane-minutes", f0(NG.airborneHoldMin), f0(S.rbs.airborneHoldMin), f0(S.weighted.airborneHoldMin), f0(S.optimal.airborneHoldMin)],
], [2960, 1700, 1500, 1600, 1600], { numeric: true, highlight: [] }));
C.push(para([run(`"Caused by the fog day" subtracts a run of the same day with side-by-side landings all morning and no program (${f0(NW.paxMin / 60)} passenger-hours, ${f0(NW.misconnectPax)} missed connections, $${f0(NW.cost.total / 1000)}k), so normal delays from other causes cancel out. Whole-day totals, which include them, are on the interactive page.`, { size: 19, color: MUTED })], { spacing: { before: 100, after: 160 } }));
C.push(...img("figures/fig3_compare.png", 6.5, "Figure 4. Delay, missed connections and cost attributable to the fog day under each regime."));
C.push(para([run("The average ground delay of held flights is identical under all three rules: the same slots are handed out, so the same total flight-minutes of waiting exist. What changes is "), i("who"), run(" waits. Moving 27 flights earlier and 19 later lowers passenger-minutes because the flights moved up carry more people, more connecting passengers and more later legs. Airborne holding rises slightly (301 to 343 plane-minutes) because the reordering lands some flights at times when exempt traffic is bunched.")]));
C.push(h2("7.2 Flight by flight"));
C.push(...img("figures/fig4_flights.png", 6.0, "Figure 5. Assigned ground delay for each of the 52 held flights under schedule order (grey) and Shu's rule (magenta), sorted by the change."));
C.push(para([run("The largest winner was United 1734 from San Diego (133 passengers, about 44 connecting): 50 minutes under schedule order, 0 under Shu's. The largest loser was United Express 4797 from Eugene, a 64-passenger regional jet that the schedule rule held only 1 minute; under the weighted rule larger flights kept outranking it until the time-waited term lifted it, at 81 minutes. That single case is the fairness cost in miniature.")]));
C.push(h2("7.3 Airlines"));
C.push(...img("figures/fig5_airlines.png", 6.4, "Figure 6. Average ground delay of each airline's held flights."));
C.push(para([run("United's average is unchanged because its gains on mainline flights offset losses on its regional flights. Southwest, JetBlue, Frontier and Delta, whose held flights were larger aircraft, gain. Alaska loses because 7 of its 10 held flights were regional jets. Under today's equity norm, an airline's share of delay roughly follows its share of the schedule; a weighted rule breaks that link, which is the main political obstacle.")]));

// 8 sensitivity
C.push(h1("8. Sensitivity"));
C.push(...img("figures/fig6_sens.png", 6.4, "Figure 7. Passenger-hours saved against schedule order when one assumption is changed at a time."));
const sRows = R.sens.map(s => [s.name, f0((s.rbs.paxMin - s.weighted.paxMin) / 60), f0((s.rbs.paxMin - s.optimal.paxMin) / 60), f0(s.rbs.mis - s.weighted.mis), f0((s.rbs.cost - s.weighted.cost) / 1000), f0(s.rbs.max) + " / " + f0(s.weighted.max)]);
C.push(table(["Case", "Shu saves, pax-h", "Optimal saves, pax-h", "Fewer misconnects", "Shu saves, $k", "Worst delay, schedule order / Shu"], sRows, [2860, 1200, 1300, 1200, 1100, 1700], { numeric: true }));
C.push(sp());
C.push(bullet([b("Robust: "), run("the saving stays between about 520 and 590 passenger-hours across connection shares and with no waiting credit.")]));
C.push(bullet([b("Scales with severity: "), run("roughly doubles on a tougher day and nearly triples at 30 an hour. The worst-case delay rises faster, to 147 to 158 minutes, so a fairness cap matters more on bad days.")]));
C.push(bullet([b("Connections alone is a trap: "), run("it prevents the most missed connections (32) but loses passenger time overall, because it promotes flights with a few tight connections over full aircraft.")]));
C.push(bullet([b("The weighted rule beats the optimum in one case: "), run("when misconnects are judged at 35 minutes, because the optimiser's cost model still assumes 15. Optimal is only as good as its inputs.")]));

// 9 discussion
C.push(h1("9. Discussion"));
C.push(h3("Why the simple score does so well"));
C.push(para("Within one program, the cost of delaying a flight is dominated by how many people are on it and how many of them have somewhere to be next. A score built on those quantities approximates the optimiser's marginal cost closely, which is why it reached about 95% of the optimum. The waiting credit (a small score for time already waited) is what keeps it from starving small flights entirely."));
C.push(h3("What would stop this from working in practice"));
C.push(bullet([b("Data. "), run("The FAA does not know passenger counts or connections. Airlines do, and already exchange data with the FAA under Collaborative Decision Making, but they would have to share it in time for each program.")]));
C.push(bullet([b("Gaming. "), run("Any score an airline can influence invites inflation. Counts would need auditing against reported traffic after the fact.")]));
C.push(bullet([b("Equity. "), run("Small communities served by regional jets would wait longer on every bad day. A cap such as \"no flight more than 30 minutes worse than its schedule-order slot\" would limit this at some cost in savings; this was not tested here.")]));
C.push(bullet([b("Airlines can already do part of it. "), run("Inside its own slots an airline may swap flights, so United can already move a full connecting flight ahead of its own regional jet. The new value of a cross-airline rule comes from trades between airlines.")]));
C.push(bullet([b("Special flights. "), run("Air ambulances already get priority when they declare MEDEVAC "), tagH("FAA JO 7110.65, 2-1-4"), run(". Pro sports charters have no such status, and giving it to them across airlines would be hard to defend; no charter appears in this day's data.")]));
C.push(h3("The larger lever"));
C.push(para([run("The gap between an ideal airborne queue (about 500 passenger-hours) and the program as run (about 2,300) is larger than anything reordering achieves. It comes from planning the program to 11:59 when the deck broke near 11:00, from cancelling at 11:13, and from the time it takes released flights to reach SFO. Research on probabilistic stratus forecasts at SFO found that shorter programs could remove about a third of avoidable delay "), tagH("Clark 2009"), run(". A practical design would combine a shorter, forecast-driven program with a capped weighted priority.")]));

// 10 weak
C.push(h1("10. Where the evidence is weak"));
for (const t of [
  "One day. Results come from a single, typical program. Other days, airports and causes (thunderstorms, wind) may differ.",
  "Passengers are estimated. Load factors are monthly route averages; connecting shares are estimates from published ranges; actual itineraries are unknown.",
  "Background traffic is calibrated, not observed. Foreign carriers and general aviation are not in the data; 3 arrivals an hour was chosen to match the real day. The 'tougher day' case shows that results depend on it.",
  "Program mechanics are simplified. No compression, airline swaps, reserve slots for unscheduled flights or EDCT compliance noise; published work suggests compression alone could erode up to 30% of apparent gains.",
  "Two advisory comments were interpreted, not verified: 'TIME +45' (read as exempting flights departing within 45 minutes) and 'MED POP-UPS' (medium reserve for unscheduled flights).",
  "The no-program comparison is idealised. Unlimited, perfectly sequenced airborne holding is not safe or practical at scale; it is a lower bound, not an option.",
  "Costs. The misconnection handling cost ($50) has no US source; the gate cost ratio is European. Passenger-time results do not depend on either.",
  "Per-flight fit is loose (about 12 minutes mean error), so individual flight stories in the simulation are illustrative.",
]) C.push(bullet(t));

// 11 next
C.push(h1("11. What to test next"));
for (const t of [
  "Add a fairness cap to the weighted rule and measure how much saving it keeps (done in study 2).",
  "Add compression and airline swaps, then rerun the comparison to see how much of the gain survives (done in study 2: about 0.6% remains on this day).",
  "Run more days: other stratus days at SFO, and wind and thunderstorm programs at Newark or Chicago.",
  "Test a shorter, forecast-driven program with schedule order and with the weighted rule.",
]) C.push(num(t, "num2"));

// 12 sources
C.push(h1("12. Sources"));
const SRC = [
  ["Case data", [
    ["BTS On-Time Marketing Carrier On-Time Performance, Sep 2023 (TranStats)", "https://www.transtats.bts.gov/"],
    ["BTS T-100 Segment, all carriers (TranStats)", "https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FIM"],
    ["FAA ATCSCC Advisory 036, 26 Sep 2023 (program issued)", "https://www.fly.faa.gov/adv/adv_otherdis.jsp?advn=036&adv_date=09262023&facId=*&title=*&titleDate=09/26/23"],
    ["FAA ATCSCC Advisory 035 (proposal)", "https://www.fly.faa.gov/adv/adv_otherdis.jsp?advn=035&adv_date=09262023&facId=*&title=*&titleDate=09/26/23"],
    ["FAA ATCSCC Advisory 062 (operations plan)", "https://www.fly.faa.gov/adv/adv_otherdis.jsp?advn=062&adv_date=09262023&facId=*&title=*&titleDate=09/26/23"],
    ["FAA ATCSCC Advisory 069 (cancellation)", "https://www.fly.faa.gov/adv/adv_otherdis.jsp?advn=069&adv_date=09262023&facId=*&title=*&titleDate=09/26/23"],
    ["Iowa Environmental Mesonet, ASOS/METAR archive", "https://mesonet.agron.iastate.edu/request/download.phtml"],
    ["DWU Consulting, SFO airline shares", "https://dwuconsulting.com/airline-risk/sfo"],
    ["Travelers Today, SFO landing restriction (Aug 2026)", "https://www.travelerstoday.com/articles/60829/20260813/sfo-adds-six-more-arrivals-per-hour-faa-partially-reverses-landing-restriction.htm"],
  ]],
  ["How programs work", [
    ["FAA JO 7210.3, Ground Delay Programs (18-10)", "https://www.faa.gov/air_traffic/publications/atpubs/foa_html/chap18_section_10.html"],
    ["FAA FSM Integrated Program Modeling guide", "https://tfmlearning.faa.gov/tfm-training/IPM.pdf"],
    ["NBAA, Ground Delay Program", "https://nbaa.org/aircraft-operations/airspace/tfm/tools-used-for-traffic-flow-management/ground-delay-program-gdp/"],
    ["Ball, Vossen & Hoffman, Resource rationing methods for CDM", "https://bpb-us-e1.wpmucdn.com/blog.umd.edu/dist/9/604/files/2019/02/2003_JPO_UMD_CDM-Resource-Rationing-23vtzau.pdf"],
    ["Schummer & Vohra, Assignment of Arrival Slots (2013)", "https://www.kellogg.northwestern.edu/faculty/schummer/ftp/research/slots/slots-AEJM.pdf"],
    ["FAA JO 7110.65, Operational priority (2-1-4)", "https://www.faa.gov/air_traffic/publications/atpubs/atc_html/chap2_section_1.html"],
    ["FAA SFO Airport Capacity Profile 2019", "https://www.faa.gov/sites/faa.gov/files/airports/planning_capacity/profiles/SFO-Airport-Capacity-Profile-2019.pdf"],
  ]],
  ["SFO stratus and program performance", [
    ["Clark et al., MIT Lincoln Lab (2009)", "https://archive.ll.mit.edu/mission/aviation/publications/publication-files/ms-papers/Clark_2009_ARAM_MS-36299_WW-16559.pdf"],
    ["Wang & Kulkarni, NASA Ames, Weather impact on GDPs", "https://ntrs.nasa.gov/api/citations/20110018181/downloads/20110018181.pdf"],
    ["Liu & Hansen, ICRAT 2022", "https://arxiv.org/pdf/2405.11211"],
    ["K. Liu, UC Berkeley dissertation (2024)", "https://escholarship.org/content/qt21t5p1kt/qt21t5p1kt.pdf"],
    ["Y. Liu, UC Berkeley dissertation (2015)", "https://www.escholarship.org/content/qt3g29030r/qt3g29030r.pdf"],
  ]],
  ["Alternative allocation rules", [
    ["Manley, GMU dissertation (2008)", "https://mars.gmu.edu/handle/1920/3218"],
    ["Jacquillat, passenger-centric GDP (2022)", "https://dspace.mit.edu/bitstream/1721.1/144176/2/SSRN-id3734008.pdf"],
    ["Fearing & Barnhart (2010)", "https://core.ac.uk/download/10128821.pdf"],
    ["Barnhart, Bertsimas, Caramanis & Fearing (2012)", "https://www.mit.edu/~dbertsim/papers/AirTransportation/Equitable%20and%20Efficient%20Coordination%20in%20Air%20traffc%20Flow%20Management.pdf"],
  ]],
  ["Passengers and costs", [
    ["Barnhart, Fearing & Vaze, passenger delay modelling", "https://dspace.mit.edu/bitstream/handle/1721.1/89059/Barnhart_Modeling%20passenger.pdf"],
    ["NEXTOR, Total Delay Impact Study (2010)", "https://rosap.ntl.bts.gov/view/dot/6234/dot_6234_DS1.pdf"],
    ["FAA economic values: value of travel time", "https://www.faa.gov/regulations_policies/policy_guidance/benefit_cost/econ-value-section-1-tx-time.pdf"],
    ["FAA economic values: aircraft operating costs", "https://www.faa.gov/regulations_policies/policy_guidance/benefit_cost/econ-value-section-4-op-costs.pdf"],
    ["University of Westminster, airline delay cost reference values", "https://core.ac.uk/download/161105125.pdf"],
    ["FRED, US domestic load factor", "https://fred.stlouisfed.org/data/LOADFACTORD"],
    ["United minimum connection times at SFO (secondary, citing OAG)", "https://travelvient.com/guides/minimum-connection-time-sfo-2026/"],
  ]],
];
for (const [grp, list] of SRC) { C.push(h3(grp)); for (const [t, u] of list) C.push(bullet([link(t, u)])); }

// appendix
C.push(new Paragraph({ children: [new PageBreak()] }));
C.push(h1("Appendix A. Parameter register"));
C.push(table(["Module", "Parameter", "Value", "Tag"], [
  ["Capacity", "Ceiling for side-by-side landings", "3,500 ft", "H"], ["Capacity", "Arrival rate, pairs / one stream", "54 / 36 per h", "H"], ["Capacity", "Departure rate", "42 per h", "E"],
  ["Capacity", "Clear-report persistence, reconfiguration", "next report clear, 15 min", "E"],
  ["Program", "Issue, window, rate", "05:58, 08:30 to 11:59, 36/h", "H"], ["Program", "Scope", "1,000 nm + YVR, YYC", "H"], ["Program", "Departing-soon exemption", "45 min", "E"],
  ["Program", "Cancellation, release delay", "11:13, 15 min", "H, E"], ["Program", "Background arrivals", "3 per h, 06:00 to 23:00", "E"],
  ["Physics", "Nominal taxi out / in", "15 / 7 min (own BTS times when known)", "E"], ["Physics", "Minimum turn", "30 / 40 / 75 min", "E"],
  ["Passengers", "Seats, load factor", "T-100 route values", "H"], ["Passengers", "Connecting share", "UA 33%, AS 8%, DL/AA 7%, others 5%", "E"],
  ["Passengers", "Connection window, misconnect threshold", "35 to 240 min, 15 min", "H"], ["Passengers", "Rebooking fallback", "320 min", "H"],
  ["Costs", "Value of time", "$60.5/h", "E"], ["Costs", "Airborne $/min (regional, narrow, wide)", "51, 85, 175", "H"], ["Costs", "At-gate $/min", "25, 43, 88", "E"], ["Costs", "Misconnect handling", "$50", "E"],
  ["Weights", "Special, connections, downstream, passengers, waiting credit", "3.0, 1.0, 1.0, 0.6, 0.3", "Shu"], ["Weights", "Tightness τ, waiting credit horizon", "60 min, 120 min", "E"],
], [1500, 3900, 2960, 1000]));

// ---------- document ----------
const doc = new Document({
  creator: "Shu", title: "Who Lands First?", description: "SFO GDP slot allocation study",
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
    footers: { default: new Footer({ children: [new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9360 }], children: [run("Who Lands First? · SFO ground delay program study", { size: 17, color: MUTED }), run("\t", { size: 17 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 17, color: MUTED })] })] }) },
    children: C,
  }],
});
Packer.toBuffer(doc).then(buf => { fs.writeFileSync("report/Who Lands First - SFO GDP slot study.docx", buf); console.log("written", buf.length); });
