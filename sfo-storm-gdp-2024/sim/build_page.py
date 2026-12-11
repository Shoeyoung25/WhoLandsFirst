"""Build the interactive page and its data files.

For each case that has a built case file: add map positions (sim/tools/geo.mjs),
trim the flight records, attach the precomputed Monte Carlo and validation
results, and write sim/dist/case_<id>.json. Then inline params.js, engine.js
and the case registry into sim/src/page.html -> sim/dist/index.html.

Run from the study folder: python3 sim/build_page.py
"""
import json, os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
STUDY = os.path.dirname(HERE)
DIST = os.path.join(HERE, "dist")
os.makedirs(DIST, exist_ok=True)

CASES = [
    {"id": "storm2024", "scenario": "storm2024", "label": "Storm · 21 Nov 2024",
     "case": os.path.join(STUDY, "data/build/case.json"), "results": os.path.join(STUDY, "data/build/results.json"),
     "kicker": "KSFO · Thursday 21 November 2024 · bomb cyclone, southeast gales, arrivals on runway 19",
     "headline": "Who should land first when a storm shuts half of SFO all day?",
     "lede": "Every flight from the US on-time database on the worst day of the November 2024 storm. The FAA held SFO to 28 arrivals an hour from 07:00 to midnight, cut it to 22 on a single runway, stopped departures to SFO across the West for 90 minutes and re-issued the program. Replay it under five slot rules.",
     "startT": 17 * 60,
     "events": [[0, "Atmospheric river and southeast gales; arrivals on 19L/19R, departures 10L/10R"], [1 * 60 + 56, "Rain, ceilings 1,500 to 1,800 ft"],
                [13 * 60 + 56, "Gusts to 31 kt from the south; peak 35 kt"], [18 * 60 + 35, "FAA: airborne holding up to 30 min into SFO, compacted demand"]]},
    {"id": "fog2023", "scenario": "fog2023", "label": "Fog · 26 Sep 2023",
     "case": os.path.join(STUDY, "../sfo-fog-gdp-2023/data/build/case.json"), "results": os.path.join(STUDY, "data/build/results_fog2023_v2.json"),
     "kicker": "KSFO · Tuesday 26 September 2023 · marine stratus ground delay program",
     "headline": "Who should land first when fog closes SFO's second runway?",
     "lede": "The common case: morning stratus stops side-by-side landings, the FAA holds SFO to 36 arrivals an hour from 08:30 and cancels the program at 11:13. The same engine as the storm day, for comparison.",
     "startT": 9 * 60,
     "events": [[7 * 60 + 56, "Ceiling 1,500 ft broken"], [10 * 60 + 56, "Deck breaks: scattered at 1,300 ft"]]},
]

KEEP = ["id", "mkt", "op", "fn", "tail", "org", "dst", "dist", "s_dep", "s_arr", "s_block", "a_dep", "a_arr", "taxi_out", "taxi_in", "air", "cxl", "div",
        "dly_carrier", "dly_security", "seats", "lf", "core", "next", "prev"]
registry = {}
for c in CASES:
    if not os.path.exists(c["case"]):
        print("skip", c["id"], "(no case file yet)")
        continue
    geo_path = os.path.join(DIST, f"geo_{c['id']}.json")
    subprocess.run(["node", "geo.mjs", c["case"], geo_path], cwd=os.path.join(HERE, "tools"), check=True)
    geo = json.load(open(geo_path)); os.remove(geo_path)
    case = json.load(open(c["case"]))
    for k, a in case["airports"].items():
        a["xy"] = geo["ap"].get(k)
    case["flights"] = [{k: f[k] for k in KEEP if k in f and f[k] is not None} for f in case["flights"]]
    for f in case["flights"]:
        f.setdefault("cxl", False); f.setdefault("core", False)
    case["geo"] = {"nation": geo["nation"], "states": geo["states"]}
    out = {"case": case}
    if os.path.exists(c["results"]):
        r = json.load(open(c["results"]))
        out["results"] = {k: r[k] for k in ("nMonteCarlo", "mc", "validation", "counterfactual") if k in r}
        if "calibrated" in r:
            out["capacity"] = r["calibrated"].get("capacity")
            out["background"] = r["calibrated"].get("background")
    fn = f"case_{c['id']}.json"
    json.dump(out, open(os.path.join(DIST, fn), "w"), separators=(",", ":"))
    registry[c["id"]] = {k: c[k] for k in ("scenario", "label", "kicker", "headline", "lede", "startT", "events")}
    registry[c["id"]]["url"] = fn
    print("wrote", fn, os.path.getsize(os.path.join(DIST, fn)) // 1024, "KB")

src = open(os.path.join(HERE, "src/page.html")).read()
src = src.replace("/*PARAMS*/", open(os.path.join(HERE, "src/params.js")).read())
src = src.replace("/*ENGINE*/", open(os.path.join(HERE, "src/engine.js")).read())
src = src.replace("/*CASES*/", "window.GDPCases = " + json.dumps(registry) + ";")
open(os.path.join(DIST, "index.html"), "w").write(src)
print("index.html", len(src) // 1024, "KB, cases:", ", ".join(registry))
