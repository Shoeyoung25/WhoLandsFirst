// Builds the Word process record. Run from the project root: node report/build_process.js
const fs = require("fs");
const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  HeadingLevel, BorderStyle, LevelFormat, Footer, PageNumber, TabStopType, PageBreak, ExternalHyperlink } = require("docx");

const AG = JSON.parse(fs.readFileSync("data/build/agent_stats.json"));
const NAVY = "1F3A5F", MAG = "B3126A", BLUE = "1D5FA6", AMBER = "A8670F", MUTED = "5B6873", RULE = "C9CDD2", TINT = "F3F4F6";
const FONT = "Calibri";

const run = (t, o = {}) => new TextRun({ text: t, font: FONT, ...o });
const link = (t, url) => new ExternalHyperlink({ link: url, children: [run(t, { color: BLUE, underline: {} })] });
function para(parts, o = {}) {
  const children = (Array.isArray(parts) ? parts : [parts]).map(p => typeof p === "string" ? run(p) : p);
  return new Paragraph({ children, spacing: { after: 140, line: 300 }, ...o });
}
const h1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [run(t)] });
const h2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [run(t)] });
const b = t => run(t, { bold: true });
const tagL = s => run(` [Log${s ? ": " + s : ""}]`, { color: BLUE, size: 18 });
const tagE = s => run(` [Est${s ? ": " + s : ""}]`, { color: MAG, size: 18 });
const bl = (parts, lvl = 0) => para(parts, { numbering: { reference: "bul", level: lvl }, spacing: { after: lvl ? 50 : 80, line: 280 } });
const when = t => run(t + "  ", { bold: true, color: AMBER, size: 20 });
function pngSize(buf) { return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }; }
function img(file, wIn, caption) {
  const buf = fs.readFileSync(file); const { width, height } = pngSize(buf);
  const wpx = wIn * 96;
  return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
    children: [new ImageRun({ type: "png", data: buf, transformation: { width: wpx, height: wpx * height / width }, altText: { title: caption, description: caption, name: file } })] }),
  new Paragraph({ spacing: { after: 220 }, children: [run(caption, { size: 18, color: MUTED, italics: true })] })];
}
const border = { style: BorderStyle.SINGLE, size: 4, color: RULE };
const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
function table(head, rows, widths, opts = {}) {
  const mk = (cells, isHead) => new TableRow({ cantSplit: true, tableHeader: isHead, children: cells.map((c, k) => new TableCell({
    width: { size: widths[k], type: WidthType.DXA },
    shading: isHead ? { type: ShadingType.CLEAR, color: "auto", fill: "E8ECF1" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    borders: { top: border, bottom: border, left: none, right: none },
    children: (Array.isArray(c) && Array.isArray(c[0]) ? c : [c]).map(pp => new Paragraph({ spacing: { after: 0, line: 260 },
      children: (Array.isArray(pp) ? pp : [pp]).map(x => typeof x === "string" ? run(x, { size: opts.size || 19, bold: isHead || (opts.boldFirst && k === 0), color: isHead ? NAVY : undefined }) : x) })),
  })) });
  return new Table({ width: { size: widths.reduce((a, x) => a + x, 0), type: WidthType.DXA }, columnWidths: widths, rows: [mk(head, true), ...rows.map(r => mk(r, false))] });
}
const sp = (n = 120) => new Paragraph({ spacing: { after: n }, children: [] });
const callout = parts => para(parts, { spacing: { before: 120, after: 200, line: 300 }, shading: { type: ShadingType.CLEAR, color: "auto", fill: TINT }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: MAG, space: 8 } }, indent: { left: 200, right: 200 } });

const A = AG.A, B = AG.B;
const calls = x => x.search + x.fetch + x.shell;
const nSites = A.ndom + B.ndom - AG.overlap_domains;

const C = [];
// ---------- cover ----------
C.push(new Paragraph({ spacing: { before: 600, after: 120 }, children: [run("PROCESS RECORD · 10 DECEMBER 2026", { size: 18, color: MUTED, characterSpacing: 20 })] }));
C.push(new Paragraph({ spacing: { after: 160 }, children: [run("How This Was Built", { size: 60, bold: true, color: NAVY })] }));
C.push(new Paragraph({ spacing: { after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: MAG, space: 8 } },
  children: [run("A chronological, task-level account of the SFO fog-day slot study: what ran when, what each research agent was asked and found, and every dead end along the way", { size: 28, color: "33393F" })] }));
C.push(para([b("Companion to: "), run("study 1, \"Who Lands First?\", and its interactive replay at "), link("shoeyoung25.github.io/WhoLandsFirst", "https://shoeyoung25.github.io/WhoLandsFirst/")]));
C.push(para([b("Who is writing: "), run("Claude, the AI that did the analysis, for anyone curious how an AI-assisted study is put together. \"I\" is Claude; Shu set the question, the priority rule and the brief. This record covers study 1 only.")]));
C.push(para([b("Times: "), run("Central time (Chicago), evening of Thursday 10 December 2026")]));
C.push(para([run("Tags: ", { color: MUTED, size: 19 }), run("[Log]", { color: BLUE, size: 19 }), run(" counted from a tool log or the work journal; ", { color: MUTED, size: 19 }), run("[Est]", { color: MAG, size: 19 }), run(" my estimate, with the reason given.", { color: MUTED, size: 19 })]));
C.push(sp(160));
C.push(new Paragraph({ spacing: { after: 100 }, children: [b("Contents")] }));
for (const t of ["1. At a glance", "2. Phase 1, 22:23: agreeing the brief", "3. Phase 2, 22:30: finding the real day", "4. Phase 3, 22:35: two research agents in parallel", "5. Phase 4, 22:35: building the engine while they read", "6. Phase 5, 22:41: getting the data through Shu's browser", "7. Phase 6, 22:59: calibrating against the real day", "8. Phase 7, 23:03: the interactive page", "9. Phase 8, 23:06: the Word report", "10. Phase 9, 23:13: this document", "11. Dead ends and how each was solved", "12. What is counted and what is not", "Appendix. The full work journal"])
  C.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 240 }, children: [run(t, { size: 21 })] }));
C.push(new Paragraph({ children: [new PageBreak()] }));

// ---------- 1 at a glance ----------
C.push(h1("1. At a glance"));
C.push(callout([b("In one line: "), run(`about an hour of wall-clock time, with up to four things running at once: me, two research agents that made ${calls(A) + calls(B)} tool calls between them, and a data job inside Chrome on Shu's laptop. Nothing was read from books; the research was ${A.fetch + B.fetch} web page reads and ${A.search + B.search} web searches by the agents, plus about 30 lookups of my own.`)]));
C.push(table(["Measure", "Value", "Basis"], [
  ["Wall-clock time", "About 62 minutes, 22:23 to about 23:25", [tagL("journal")]],
  ["Most lanes at once", "4, from 22:42 to 22:44: me, agent A, agent B, the Chrome job", [tagL("journal, agent logs")]],
  ["Research agents", `2, both launched 22:34:45; A ran ${9.8} min, B ran ${7.7} min`, [tagL("agent logs")]],
  ["Agent tool calls", `${calls(A) + calls(B)}: ${A.search + B.search} web searches, ${A.fetch + B.fetch} page reads, ${A.shell + B.shell} shell command`, [tagL("agent logs")]],
  ["Pages and sites the agents read", `${A.urls + B.urls} distinct page addresses across ${nSites} websites (${AG.overlap_domains} sites used by both)`, [tagL("agent logs")]],
  ["What the agents handed back", "Two written briefs of about 3,700 words each, every fact tagged hard data or estimate, with a list of what they could not find", [tagL("agent logs")]],
  ["My own research", "About 30 searches and page reads, including 20 FAA advisories probed and 24 hourly weather reports", [tagE("counted from the journal, not a tool log")]],
  ["Data handled", "604,716 flight rows streamed and filtered to 1,538; 37,290 route rows filtered to 947", [tagL("journal")]],
  ["Code written", "About 1,900 lines: engine 550, page 421, report builder 343, parameters 95, rest in scripts", [tagL("line count")]],
  ["Delivered", "Interactive simulation, 16-page Word report, this record", [tagL("")]],
], [2400, 4700, 2260]));
C.push(sp());
C.push(...img("figures/proc_timeline.png", 6.5, "Figure 1. Timeline of the work. Each bar is a phase; the lower three lanes ran alongside my own work. Phase colours: grey intake, blue research, amber data, magenta build, green checks, purple writing."));

// ---------- 2 intake ----------
C.push(h1("2. Phase 1, 22:23: agreeing the brief"));
C.push(para([when("22:23 to 22:30"), run("Main lane only. Shu asked for a simulation comparing his slot priority with schedule order, on a real day, backed by serious research.")]));
C.push(bl([b("Loaded Shu's deep-research workflow "), run("(a saved set of instructions). It requires clarifying questions before any research, so research waited.")]));
C.push(bl([b("Asked seven scoping questions. "), run("Shu answered them one at a time by voice, which took about seven minutes.")]));
C.push(bl([b("Set up a task list "), run("of six items so progress was visible while Shu was away.")]));
C.push(para("What was settled, and later additions Shu made while I worked:"));
C.push(table(["Question", "Decision"], [
  ["Strict tiers or a score", "Weighted score"],
  ["Which day", "A common kind of event, my pick, with good real data"],
  ["Scope", "Every flight in and out of one airport across the whole event with margin, plus gate holds at origin airports and knock-on delays downstream"],
  ["Missing data", "Estimate loads, connections and special passengers, backed by research and flagged"],
  ["Measures", "Passenger-minutes, missed connections, dollar cost"],
  ["Airline mix", "One airline at about 40 to 50%, the rest spread out"],
  ["Presentation", "Whatever is most presentable and interactive; rules and physics written as explicit models, not hard-coded"],
  ["Added later", "A polished Word report; use of Shu's Chrome browser for downloads (22:41); this record in Word with task-level detail and visuals; solve problems autonomously"],
], [2400, 6960], { boldFirst: true }));

// ---------- 3 case ----------
C.push(h1("3. Phase 2, 22:30: finding the real day"));
C.push(para([when("22:30 to 22:35"), run("Main lane only. I did this research myself because each finding decided the next search.")]));
C.push(bl([b("Checked data access first. ")]));
C.push(bl("A shell test showed the US flight-data site (BTS TranStats) is blocked from my workspace, so I asked Shu to allow it or attach the file. He later let me use his Chrome browser, which solved it (Phase 5).", 1));
C.push(bl([b("Picked the airport. ")]));
C.push(bl("Three web searches in parallel (SFO ground delay news, SFO airline shares, SFO fog capacity), then four pages read in parallel.", 1));
C.push(bl("Result: San Francisco. United carries about 45% of passengers, the rest spread across many airlines, matching the 40 to 50% brief. Marine fog programs are the most common kind there.", 1));
C.push(bl("Read the MIT Lincoln Laboratory paper on SFO fog: below about 3,500 ft, side-by-side landings on the two parallel runways stop, cutting arrivals from about 54 to 36 an hour.", 1));
C.push(bl([b("Ruled out 2026. ")]));
C.push(bl("SFO lost its side-by-side approach waiver on 30 March 2026 and had a runway closed for repaving, so any 2026 day is unusual.", 1));
C.push(bl([b("Found candidate days in the FAA advisory database. ")]));
C.push(bl("Two found: 14 Oct 2024 (short program) and 26 Sep 2023. Chose 26 Sep 2023: a typical length and a full paper trail.", 1));
C.push(bl([b("Rebuilt the day's timeline. ")]));
C.push(bl("Probed 20 advisory numbers in batches of 4 to 6. Four mattered: the proposal (05:46), the issued program (05:58), the operations plan (10:43) and the cancellation (11:13).", 1));
C.push(bl("Pulled 24 hourly weather reports for SFO to see when the cloud deck lifted (between about 10:00 and 11:00).", 1));

// ---------- 4 agents ----------
C.push(h1("4. Phase 3, 22:35: two research agents in parallel"));
C.push(para([when("22:34:45 to 22:44:30"), run("Two separate research questions were long and independent of each other, so I handed each to its own agent running in the background. That freed me to write the engine at the same time (Phase 4). Each agent got a written brief with numbered sub-questions, suggested sources, the hard data versus estimate tagging rule, and an instruction to list what it could not find.")]));
C.push(table(["", "Agent A: slot rules", "Agent B: passengers and costs"], [
  ["Question", "How today's ground delay programs hand out slots, precisely enough to code, plus published alternatives", "Every number the model needs that flight data lacks: seats, loads, connections, costs, special flights"],
  ["Sub-questions", "9", "9"],
  ["Started, finished", "22:34:45, 22:44:30", "22:34:45, 22:42:27"],
  ["Run time", "9.8 min", "7.7 min"],
  ["Web searches", String(A.search), String(B.search)],
  ["Page reads", String(A.fetch), String(B.fetch)],
  ["Other", `${A.shell} shell command (download blocked)`, "1 failed page read"],
  ["Distinct pages, sites", `${A.urls} pages, ${A.ndom} sites`, `${B.urls} pages, ${B.ndom} sites`],
  ["Handed back", "3,737-word brief, 9 sections, an 8-step coding recipe", "3,714-word brief, 9 sections, a plug-in parameter table"],
], [1800, 3780, 3780], { boldFirst: true }));
C.push(sp());
C.push(...img("figures/proc_sources.png", 6.5, "Figure 2. Where each agent read, by number of page reads per website (top nine sites each). Counted from the agents' own tool logs."));

C.push(h2("Agent A: task tree and findings"));
const treeA = [
  ["Ration-by-schedule mechanics", "Flights are ordered by their original scheduled arrival; each takes the earliest free slot not before its own time; departure time is the slot minus flying time, and it means wheels-off. (FAA order JO 7210.3, FAA training material, University of Maryland papers)"],
  ["Exemptions", "Exempt and already-airborne flights take capacity first; the rest are rationed behind them."],
  ["Delay modes and pop-ups", "The SFO program used the Unified Delay Program, which holds reserve slots for unscheduled flights with a delay cap. The advisory shorthands \"TIME +45\" and \"MED POP-UPS\" were not defined anywhere it could find; it gave an inference, tagged as one."],
  ["Swaps, cancellations, compression", "A vacated slot goes to the airline that released it first, then to others."],
  ["Departure window", "Flights must leave within 5 minutes either side of their assigned time."],
  ["Cancelling a program", "All assigned times are dropped, held flights released, and the arrival rate goes back up to 54 to 60."],
  ["Critiques and alternatives", "Manley (2008): ranking by passengers cut passenger delay 15 to 23% at the New York airports. Jacquillat (2022): passenger-centred programs cut passenger delay 20 to 60% in bad weather. Barnhart and co-authors (2012): 4 to 6% less total delay with fairness kept."],
  ["Medical and other priority", "Air ambulances get priority only when they call MEDEVAC on the radio; programs have no written lifeguard exemption."],
  ["SFO specifics", "MIT Lincoln Laboratory fog-forecast work; programs tend to be planned conservatively."],
];
treeA.forEach(([t, f], k) => { C.push(bl([b(`${k + 1}. ${t}`)])); C.push(bl(f, 1)); });
C.push(para([b("Could not get: "), run("the FAA scheduling software guide (returned a loading page), one paywalled paper beyond its abstract, the 2023 advisory text itself (the database keeps 15 days of text; I got the advisories through another route), and any SFO holding or metering parameters.")]));

C.push(h2("Agent B: task tree and findings"));
const treeB = [
  ["Seats by aircraft type", "Seat maps for United, SkyWest, Alaska, Delta, American, Southwest, JetBlue and others, with a warning that the fleet tables show 2026 layouts. I later replaced these with real September 2023 seats per route from the T-100 data."],
  ["Load factors, September 2023", "81.6% for US domestic flights (BTS via the St. Louis Fed's FRED)."],
  ["Connecting share", "SFO about 13% domestic overall; United about 27 to 40%; other airlines too uncertain to pin down."],
  ["Connection times", "United's minimum at SFO 35 minutes domestic; a passenger counts as misconnected below 15 minutes of real connection time (Barnhart and co-authors)."],
  ["Cost of a misconnect", "About 7 to 7.5 extra hours per misconnected passenger (2007 data)."],
  ["Value of time", "$47.10 an hour in 2015 dollars (US DOT), about $60.5 in 2023 dollars."],
  ["Airline delay cost", "About $96 a minute for a narrowbody (FAA, year to June 2023); waiting at the gate costs about half of waiting in the air (University of Westminster)."],
  ["Knock-on and turn times", "Each minute of initial delay grows to about 2.3 minutes across the network (Kondo, 2010)."],
  ["Special flights", "The 49ers and Warriors flew from San Jose and Oakland, not SFO; Coast Guard helicopters at SFO do not use runway slots; no data on how often medical flights meet a program."],
];
treeB.forEach(([t, f], k) => { C.push(bl([b(`${k + 1}. ${t}`)])); C.push(bl(f, 1)); });
C.push(para([b("Could not get: "), run("the 2023 Airlines for America delay-cost page, a United-specific 2023 connecting share, United's official connection times, and the route-level T-100 data (I fetched that myself through Shu's browser).")]));

C.push(h2("How their findings became model settings"));
C.push(table(["Setting in the parameter file", "Value used", "From"], [
  ["Load factor", "81.6%", "Agent B"],
  ["Connecting share, United", "33%", "Agent B range 27 to 40%, midpoint [Est]"],
  ["Shortest sellable connection; misconnect line", "35 min; 15 min", "Agent B"],
  ["Value of passenger time", "$60.50 per hour", "Agent B"],
  ["Airline cost per minute, airborne / at gate", "$51 to 175 / $25 to 88 by aircraft size", "Agent B, split by the Westminster ratio [Est]"],
  ["Exemptions, airborne first, departing within 45 min", "As in the advisory", "Agent A plus my reading of \"TIME +45\" [Est]"],
  ["Release held flights when cancelled", "15 min after 11:13", "Agent A, response time mine [Est]"],
  ["Reserve slots explain lower planned delay than FAA's 41 min", "Noted, not modelled", "Agent A"],
], [3700, 2900, 2760]));

// ---------- 5 engine ----------
C.push(h1("5. Phase 4, 22:35: building the engine while they read"));
C.push(para([when("22:35 to 22:41"), run("Main lane, overlapping both agents. The point of the parallel set-up: by the time research came back, there was code ready to receive it.")]));
C.push(bl([b("Project set-up: "), run("folders, a work journal, Python data tools.")]));
C.push(bl([b("Data build script, "), run("written against the expected column layout of the federal flight file before I had the file.")]));
C.push(bl([b("A small made-up test day, "), run("used only to test the engine until real data arrived.")]));
C.push(bl([b("Simulation engine, version 1, in five stages:")]));
for (const t of ["Weather to capacity: cloud height decides whether side-by-side landings work, which sets arrivals per hour.", "Program planner: builds the slots, applies exemptions, computes each held flight's priority features.", "Three allocators: schedule order, Shu's weighted score, and an exact cost-optimal assignment as a ceiling.", "Minute-by-minute physics: runway queues, taxi times, turnarounds, and each aircraft's later flights.", "Scoring: passenger-minutes split into local, connecting and knock-on; missed connections; dollar cost."]) C.push(bl(t, 1));
C.push(bl([b("Parameter file: "), run("every rule value in one place, each tagged as sourced or estimated. This is what \"not hard-coded\" means here: change a number there and the page, the report and the analysis all follow.")]));
C.push(...img("figures/proc_pipeline.png", 6.5, "Figure 3. How data, research and code fit together. Amber: data obtained through Shu's browser. Blue: research inputs. Magenta: code. Green and purple: outputs."));

// ---------- 6 data ----------
C.push(h1("6. Phase 5, 22:41: getting the data through Shu's browser"));
C.push(para([when("22:41 to 22:59"), run("Main lane driving a fourth lane, a job running inside Chrome on Shu's laptop. My own workspace could not reach the federal statistics site, so the download and filtering ran in his browser. This was the longest phase and had the most problems.")]));
C.push(bl([b("On-time flight file (every flight, with tail numbers and times)")]));
C.push(bl("Opened the federal statistics site in that browser and found the September 2023 file (31.5 MB zipped).", 1));
C.push(bl("Ran a job inside the page: download, unzip with the browser's own decompressor, and stream through 604,716 rows keeping 25 to 27 September (60,895 rows).", 1));
C.push(bl("Filtered again to SFO flights plus every other flight of the 383 aircraft that touched SFO: 2,089 rows, trimmed to 1,538 for the case window.", 1));
C.push(bl([b("Moving it to my workspace")]));
C.push(bl("Problem: the channel from the browser back to me cuts long output short.", 1));
C.push(bl("Fix: show the rows as page text in 400-row chunks and read each chunk, with a checksum computed in the browser and checked on my side. All four chunks matched first time.", 1));
C.push(bl([b("Seats and passengers per route (T-100)")]));
C.push(bl("That site has no simple download link, so I replayed its download form from inside the page: 37,290 route rows, of which 947 match the case.", 1));
C.push(bl("Checksum verified.", 1));
C.push(bl([b("A joining bug"), run(": gluing the chunks with a shell command merged lines (1,535 rows instead of 1,538), because chunks had no final line break. Re-joined in Python.")]));

// ---------- 7 calibrate ----------
C.push(h1("7. Phase 6, 22:59: calibrating against the real day"));
C.push(para([when("22:59 to 23:03"), run("Main lane.")]));
C.push(bl("Rebuilt the case from real data: 1,538 flights, 493 at SFO, 363 aircraft, 1,145 links between one aircraft's flights, real seats on every flight."));
C.push(bl("First full run of all three rules, compared with what actually happened that day."));
C.push(bl([run("Calibration sweep of 7 variants. The key unknown was traffic the data does not show (foreign airlines, private jets). With 7 such arrivals an hour, held flights left 40.6 minutes late against a real 27.7. With 3 an hour: 27.0 against 27.7, and arrivals 7.2 against 7.1 minutes late.")]));
C.push(bl("Added two comparison runs (no fog; fog without a program) and 9 sensitivity cases."));
C.push(bl("Checked one gap: the model's planned average delay (19.9 min) is lower than the FAA's announced 41, which fits the reserve slots and early cancellation Agent A described."));

// ---------- 8 page ----------
C.push(h1("8. Phase 7, 23:03: the interactive page"));
C.push(para([when("23:03 to 23:06"), run("Main lane.")]));
C.push(bl("Built the page: map of the western US with held, airborne and circling flights; fog overlay and live weather card; scoreboard; landings per 15 minutes; weight sliders and presets; the 52 held flights with a story for each; event log; and the rules written out from the parameter file."));
C.push(bl("Screenshots in a headless browser at laptop size, phone size and dark mode, then four fixes: garbled characters, SFO sitting at the map edge, overlays hidden on phones, and the weather card reading \"ceiling none\" at 09:00 (now shows the raw report)."));
C.push(bl("Published it and sent Shu the first results at 23:06."));

// ---------- 9 report ----------
C.push(h1("9. Phase 8, 23:06: the Word report"));
C.push(para([when("23:06 to 23:12"), run("Main lane.")]));
C.push(bl("Seven figures, with the colours run through a colour-blindness checker. The grey for schedule order failed against magenta, so the figures use a lighter grey."));
C.push(bl("Three equations. Native Word equations did not display in my page check, so they are rendered as images."));
C.push(bl("Wrote and built 16 pages, rendered every page to check layout, fixed a numbered list that kept counting from an earlier list and a legend covering data, validated the file, and sent it."));

// ---------- 10 this doc ----------
C.push(h1("10. Phase 9, 23:13: this document"));
C.push(bl("Read both agents' own logs to get exact counts instead of the rounded ones I quoted earlier. This also corrected the agents' start time in my journal (22:35, not 22:36) and their finish times (22:42 and 22:44, not 22:44 and 22:46: the later times were when I read their results)."));
C.push(bl("Drew the timeline, the source chart and the pipeline diagram; wrote and checked this file."));

// ---------- 11 dead ends ----------
C.push(h1("11. Dead ends and how each was solved"));
C.push(table(["Problem", "First attempt", "What worked"], [
  ["Federal flight data blocked from my workspace", "Asked Shu to allow it or attach it", "Downloaded and filtered it inside Shu's browser"],
  ["Browser output cut short on the way back", "Return data from a script", "Show it as page text in checksummed chunks"],
  ["Route data site has no direct link", "Look for a file link", "Replay the site's own download form in the page"],
  ["Chunks merged into 1,535 rows", "Join with a shell command", "Join in Python with explicit line breaks"],
  ["Model too congested (40.6 vs 27.7 min)", "7 hidden arrivals an hour", "Calibration sweep settled on 3 an hour"],
  ["Page colours blank on the map", "Theme colour functions", "Resolve each colour through a hidden test element"],
  ["Word equations not displaying", "Native equation objects", "Rendered equation images"],
  ["Grey and magenta hard to tell apart for colour-blind readers", "Darker slate grey", "Lighter grey in figures, plus direct labels"],
  ["Journal times written ahead of the clock", "Estimated times", "Corrected from the system clock, then from agent logs"],
], [3000, 2700, 3660], { size: 18 }));

// ---------- 12 honesty ----------
C.push(h1("12. What is counted and what is not"));
C.push(bl([b("Exact: "), run("everything about the two agents (start, finish, searches, page reads, sites) comes from their own tool logs.")]));
C.push(bl([b("From my journal, to the minute: "), run("the timing of my own phases. Phase boundaries are rounded.")]));
C.push(bl([b("Not available: "), run("an exact count of my own tool calls. My earlier working context was compressed partway through the session, and the full record of my own calls did not survive in a form I can count. I give no number rather than a guess.")]));
C.push(bl([b("A correction: "), run(`I had earlier told Shu about 85 sources. That was the number of sources the agents cited in their briefs. They actually read ${A.urls + B.urls} distinct pages across ${nSites} sites; not every page read ended up cited.`)]));
C.push(bl([b("On scale: "), run("Shu asked whether an agent reads hundreds of websites and dozens of books. Here it was far fewer: about 130 page reads, no books, and a handful of full academic papers. What made the research useful was targeting, not volume: each brief had nine exact questions, and each agent reported what it could not find.")]));

// ---------- appendix journal ----------
C.push(new Paragraph({ children: [new PageBreak()] }));
C.push(h1("Appendix. The full work journal"));
C.push(para([run("Every entry as logged, in order. Lane: who did the work.", { color: MUTED })]));
const lane = { user: "Shu", skill: "Me", chat: "Me", plan: "Me", tool: "Me", research: "Me", agents: "Agents", build: "Me", browser: "Chrome", check: "Me", deliver: "Me", report: "Me", process: "Me" };
const J = fs.readFileSync("journal.tsv", "utf8").trim().split("\n").slice(1).map(l => l.split("\t"));
C.push(table(["Time", "Lane", "Event"], J.map(([t, k, e]) => [t, lane[k] || k, e]), [800, 1000, 7560], { size: 17 }));

const doc = new Document({
  creator: "Shu", title: "How This Was Built", description: "Process record for the SFO GDP slot study",
  styles: {
    default: { document: { run: { font: FONT, size: 22, color: "1D252C" } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 32, bold: true, color: NAVY }, paragraph: { spacing: { before: 360, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 26, bold: true, color: NAVY }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [
      { level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } },
      { level: 1, format: LevelFormat.BULLET, text: "–", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 760, hanging: 240 } } } },
    ] },
  ] },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1300, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ tabStops: [{ type: TabStopType.RIGHT, position: 9360 }], children: [run("How This Was Built · process record", { size: 17, color: MUTED }), run("\t", { size: 17 }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 17, color: MUTED })] })] }) },
    children: C,
  }],
});
Packer.toBuffer(doc).then(buf => { fs.writeFileSync("report/How This Was Built - process record.docx", buf); console.log("written", buf.length); });
