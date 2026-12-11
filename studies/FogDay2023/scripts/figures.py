"""Figures for the report. Reads data/build/results.json and the case file."""
import json, sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
import numpy as np

sys.path.insert(0, "scripts")
R = json.load(open("data/build/results.json"))
OUT = "figures/"
FONT = "Carlito"
plt.rcParams.update({"font.family": FONT, "font.size": 10.5, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.edgecolor": "#9aa0a6", "axes.labelcolor": "#33393f", "xtick.color": "#4b5258", "ytick.color": "#4b5258",
                     "axes.titleweight": "bold", "axes.titlesize": 12.5, "axes.titlelocation": "left", "figure.dpi": 200})
C = {"rbs": "#9aa5ae", "weighted": "#b3126a", "optimal": "#1d5fa6", "ink": "#1d252c", "muted": "#5b6873", "grid": "#e4e6e8", "fog": "#c9ced3", "cap": "#33393f"}
NAMES = {"rbs": "Schedule order", "weighted": "Shu's weighted priority", "optimal": "Cost-optimal benchmark"}
hh = lambda m: f"{int(m)//60:02d}:{int(m)%60:02d}"


def save(fig, name):
    fig.savefig(OUT + name, bbox_inches="tight", facecolor="white")
    plt.close(fig)


# 1. The day: ceiling, runway capacity, program window
def fig_day():
    obs = [(56, 4200), (116, 2800), (176, 2200), (236, 2400), (296, 2200), (356, 1700), (416, 1700), (476, 1500), (536, None), (596, 1300), (656, None), (716, None), (776, None), (836, None)]
    fig, ax = plt.subplots(figsize=(7.2, 2.9))
    ax.axhspan(0, 3500, color="#eef0f2", zorder=0)
    ax.text(30, 3300, "below 3,500 ft: one landing stream", color=C["muted"], fontsize=9, va="top")
    xs = [t for t, c in obs if c]; ys = [c for t, c in obs if c]
    ax.plot(xs, ys, "o", color=C["ink"], ms=4, zorder=3)
    for t, c in obs:
        if c is None:
            ax.plot(t, 4800, marker="^", color=C["muted"], ms=5)
    ax.text(536, 5050, "no ceiling", ha="center", fontsize=8.5, color=C["muted"])
    ax.axvspan(510, 673, color=C["weighted"], alpha=.10, zorder=0)
    ax.axvline(358, color=C["weighted"], lw=1, ls="--"); ax.text(362, 5400, "05:58 program issued", fontsize=9, color=C["weighted"])
    ax.axvline(673, color=C["weighted"], lw=1, ls="--"); ax.text(677, 5400, "11:13 cancelled", fontsize=9, color=C["weighted"])
    ax.axvline(719, color=C["weighted"], lw=1, ls=":"); ax.text(723, 3900, "planned end 11:59", fontsize=9, color=C["weighted"])
    ax.text(515, 250, "arrivals metered 36/h", fontsize=9, color=C["weighted"])
    ax.set_xlim(0, 900); ax.set_ylim(0, 5800)
    ax.set_xticks(range(0, 901, 120)); ax.set_xticklabels([hh(t) for t in range(0, 901, 120)])
    ax.set_ylabel("Cloud ceiling, ft (KSFO METAR)")
    ax.set_title("The stratus deck sat below 3,500 ft until about 11:00; the program ran until 11:13")
    ax.grid(axis="y", color=C["grid"]); save(fig, "fig1_day.png")


# 2. Demand vs capacity vs landings
def fig_demand():
    case = json.load(open("data/build/case.json"))
    t0, t1, b = 360, 900, 15
    bins = np.arange(t0, t1, b)
    sched = np.zeros(len(bins))
    for f in case["flights"]:
        if f["dst"] == "SFO" and not f["cxl"] and t0 <= f["s_arr"] < t1:
            sched[(f["s_arr"] - t0) // b] += 1
    sched += 3 / 4  # background
    def land(key):
        d = R[key]["landings15"] if key in R else R["schemes"][key]["landings15"]
        return np.array([d.get(str(int(x // 15)), 0) for x in bins])
    fig, ax = plt.subplots(figsize=(7.2, 3.0))
    w = 15 * 0.42
    ax.bar(bins + 1, land("noGdpWeather"), width=w, color="#d5d9dd", label="weather, no program (planes queue in the air)", align="edge")
    ax.bar(bins + 1 + w, R and land_s("rbs", bins), width=w, color=C["rbs"], label="schedule order", align="edge")
    ax.plot(bins + 7.5, sched, "o", color=C["ink"], ms=3.2, label="scheduled arrivals")
    cap = [36 / 4 if t < 671 else 54 / 4 for t in bins]
    ax.step(bins, cap, where="post", color=C["cap"], lw=1.6, label="runway capacity")
    ax.axvspan(510, 673, color=C["weighted"], alpha=.08)
    ax.set_xticks(range(t0, t1 + 1, 60)); ax.set_xticklabels([hh(t) for t in range(t0, t1 + 1, 60)])
    ax.set_ylabel("Landings per 15 min"); ax.grid(axis="y", color=C["grid"])
    ax.set_title("48 arrivals were scheduled between 09:00 and 10:00; the runway could take 36")
    ax.legend(frameon=False, fontsize=8.5, ncol=2, loc="upper center", bbox_to_anchor=(0.5, -0.14)); ax.set_ylim(0, 19)
    save(fig, "fig2_demand.png")


def land_s(key, bins):
    d = R["schemes"][key]["landings15"]
    return np.array([d.get(str(int(x // 15)), 0) for x in bins])


# 3. Outcomes: delay caused by the fog day
def fig_compare():
    nw = R["noWeather"]
    keys = [("noGdpWeather", "No program (ideal air queue)"), ("rbs", "Schedule order"), ("weighted", "Shu's weighted"), ("optimal", "Cost-optimal")]
    def g(k):
        return R[k] if k in R else R["schemes"][k]
    cols = [C["fog"], C["rbs"], C["weighted"], C["optimal"]]
    metrics = [("Passenger-hours of delay\ncaused by the fog day", lambda m: (m["paxMin"] - nw["paxMin"]) / 60),
               ("Missed connections\ncaused", lambda m: m["misconnectPax"] - nw["misconnectPax"]),
               ("Cost caused,\n$ thousands", lambda m: (m["cost"]["total"] - nw["cost"]["total"]) / 1000)]
    fig, axes = plt.subplots(1, 3, figsize=(7.4, 2.9))
    for ax, (title, fn) in zip(axes, metrics):
        vals = [fn(g(k)) for k, _ in keys]
        y = np.arange(len(keys))[::-1]
        ax.barh(y, vals, color=cols, height=.62)
        for yi, v in zip(y, vals):
            ax.text(v + max(vals) * .02, yi, f"{v:,.0f}", va="center", fontsize=9, color=C["ink"])
        ax.set_yticks(y); ax.set_yticklabels([n for _, n in keys] if ax is axes[0] else [])
        ax.set_title(title, fontsize=10.5); ax.set_xlim(0, max(vals) * 1.28)
        ax.tick_params(axis="x", labelsize=8.5); ax.grid(axis="x", color=C["grid"])
    fig.suptitle("Relative to the same day with no fog, Shu's rule removes about a quarter of the program's extra delay", x=0.01, ha="left", fontweight="bold", fontsize=12)
    fig.tight_layout(); save(fig, "fig3_compare.png")


# 4. Flight by flight dumbbell
def fig_flights():
    F = sorted(R["flights"], key=lambda f: f["weighted"]["delay"] - f["rbs"]["delay"])
    fig, ax = plt.subplots(figsize=(7.2, 7.6))
    for i, f in enumerate(F):
        a, b = f["rbs"]["delay"], f["weighted"]["delay"]
        ax.plot([a, b], [i, i], color="#d0d4d8", lw=1.6, zorder=1)
        ax.plot(a, i, "o", color=C["rbs"], ms=4.5, zorder=2)
        ax.plot(b, i, "o", color=C["weighted"], ms=4.5, zorder=3)
    ax.set_yticks(range(len(F)))
    ax.set_yticklabels([f'{f["fn"]} {f["org"]} ({f["pax"]} pax, {f["connPax"]:.0f} conn.)' for f in F], fontsize=7.2)
    ax.set_xlabel("Assigned ground delay, minutes"); ax.grid(axis="x", color=C["grid"])
    ax.plot([], [], "o", color=C["rbs"], label="schedule order"); ax.plot([], [], "o", color=C["weighted"], label="Shu's weighted")
    ax.legend(frameon=False, loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=2)
    ax.set_title("Big, well-connected flights move up; small regional flights wait longer", pad=26)
    ax.invert_yaxis(); save(fig, "fig4_flights.png")


# 5. Airlines
def fig_airlines():
    order = ["UA", "AS", "WN", "DL", "AA", "B6", "F9"]
    names = {"UA": "United", "AS": "Alaska", "WN": "Southwest", "DL": "Delta", "AA": "American", "B6": "JetBlue", "F9": "Frontier"}
    fig, ax = plt.subplots(figsize=(7.2, 2.8))
    x = np.arange(len(order)); w = .27
    for j, k in enumerate(["rbs", "weighted", "optimal"]):
        bc = R["schemes"][k]["byCarrier"]
        v = [bc[c]["gdp"] / bc[c]["n"] if c in bc else 0 for c in order]
        ax.bar(x + (j - 1) * w, v, width=w * .92, color=C[k], label=NAMES[k])
    ns = [R["schemes"]["rbs"]["byCarrier"].get(c, {"n": 0})["n"] for c in order]
    ax.set_xticks(x); ax.set_xticklabels([f"{names[c]}\n{n} held" for c, n in zip(order, ns)], fontsize=9)
    ax.set_ylabel("Average ground delay, min"); ax.grid(axis="y", color=C["grid"])
    ax.legend(frameon=False, fontsize=8.5, ncol=3, loc="upper right"); ax.set_ylim(0, 36)
    ax.set_title("United's average is unchanged; Alaska's regional flights pay, smaller carriers gain")
    save(fig, "fig5_airlines.png")


# 6. Sensitivity
def fig_sens():
    S = R["sens"]
    fig, ax = plt.subplots(figsize=(7.2, 3.4))
    y = np.arange(len(S))[::-1]
    w_ = [-(s["weighted"]["paxMin"] - s["rbs"]["paxMin"]) / 60 for s in S]
    o_ = [-(s["optimal"]["paxMin"] - s["rbs"]["paxMin"]) / 60 for s in S]
    ax.barh(y + .18, o_, height=.34, color=C["optimal"], label="cost-optimal")
    ax.barh(y - .18, w_, height=.34, color=C["weighted"], label="Shu's weighted")
    for yi, v in zip(y, w_):
        ax.text(v + (25 if v >= 0 else -25), yi - .18, f"{v:,.0f}", va="center", ha="left" if v >= 0 else "right", fontsize=8.5)
    ax.axvline(0, color=C["ink"], lw=.8)
    ax.set_yticks(y); ax.set_yticklabels([s["name"].replace("no aging term", "no waiting credit") for s in S], fontsize=9)
    ax.set_xlabel("Passenger-hours saved vs schedule order"); ax.grid(axis="x", color=C["grid"])
    ax.legend(frameon=False, fontsize=8.5, loc="lower right")
    ax.set_title("Savings hold across assumptions and grow on harder days")
    save(fig, "fig6_sens.png")


# 7. Validation
def fig_valid():
    V = R["validation"]
    fig, axes = plt.subplots(1, 2, figsize=(7.2, 3.0))
    ax = axes[0]
    a = np.array([v["act"] for v in V]); s = np.array([v["sim"] for v in V]); c = np.array([v["ctrl"] for v in V])
    ax.scatter(a[~c], s[~c], s=12, color="#c4c9ce", label="other arrivals")
    ax.scatter(a[c], s[c], s=14, color=C["rbs"], edgecolor=C["ink"], lw=.4, label="held by the program")
    lim = [-40, 160]; ax.plot(lim, lim, color=C["ink"], lw=.8); ax.set_xlim(lim); ax.set_ylim(lim)
    ax.set_xlabel("Real arrival delay, min"); ax.set_ylabel("Model, schedule order, min"); ax.legend(frameon=False, fontsize=8)
    ax.set_title("Per flight, 07:00 to 13:00", fontsize=10.5); ax.grid(color=C["grid"])
    ax = axes[1]
    VC = R["validationCtrl"]
    ma, ms_ = np.mean([v["act"] for v in VC]), np.mean([v["sim"] for v in VC])
    ma2, ms2 = np.mean(a), np.mean(s)
    lab = ["Held flights:\ndeparture delay", "All arrivals:\narrival delay"]
    ax.bar([0 - .18, 1 - .18], [ma, ma2], width=.34, color="#c4c9ce", label="real")
    ax.bar([0 + .18, 1 + .18], [ms_, ms2], width=.34, color=C["rbs"], label="model")
    for x0, v in zip([-.18, .82, .18, 1.18], [ma, ma2, ms_, ms2]):
        ax.text(x0, v + .6, f"{v:.1f}", ha="center", fontsize=9)
    ax.set_xticks([0, 1]); ax.set_xticklabels(lab, fontsize=9); ax.set_ylabel("Mean, minutes"); ax.legend(frameon=False, fontsize=8.5)
    ax.set_title("Averages match; single flights scatter", fontsize=10.5); ax.grid(axis="y", color=C["grid"])
    fig.tight_layout(); save(fig, "fig7_valid.png")


if __name__ == "__main__":
    for f in [fig_day, fig_demand, fig_compare, fig_flights, fig_airlines, fig_sens, fig_valid]:
        f()
    print("ok")
