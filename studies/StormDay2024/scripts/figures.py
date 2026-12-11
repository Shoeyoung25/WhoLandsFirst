"""Figures for the storm-day report. Run from StormDay2024/: python3 scripts/figures.py
Reads data/build/results.json (storm, real seats and connections), data/build/metar_storm.json,
data/build/results_fog2023_v2.json (fog day on the same engine)."""
import json
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

R = json.load(open("data/build/results.json"))
FOG = json.load(open("data/build/results_fog2023_v2.json"))
MET = json.load(open("data/build/metar_storm.json"))
OUT = "figures/"
plt.rcParams.update({"font.family": "Carlito", "font.size": 10.5, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.edgecolor": "#9aa0a6", "axes.labelcolor": "#33393f", "xtick.color": "#4b5258", "ytick.color": "#4b5258",
                     "axes.titleweight": "bold", "axes.titlesize": 12, "axes.titlelocation": "left", "figure.dpi": 200})
C = {"rbs": "#c4c9ce", "today": "#6b7680", "weighted": "#b3126a", "wcap": "#e07fb0", "optimal": "#1d5fa6",
     "ink": "#1d252c", "muted": "#5b6873", "grid": "#e4e6e8", "obs": "#1d252c", "cap": "#33393f", "gs": "#f2c14e"}
NAMES = {"rbs": "Schedule order", "today": "Current practice", "weighted": "Shu's weighted rule",
         "wcap": "Shu's rule + cap", "optimal": "Cost-optimal"}
hh = lambda m: f"{int(m) // 60 % 24:02d}:{int(m) % 60:02d}"
T0, T1 = 300, 1560   # 05:00 to 02:00 next day


def save(fig, name):
    fig.savefig(OUT + name, bbox_inches="tight", facecolor="white")
    plt.close(fig)


def xaxis(ax, step=120):
    ax.set_xlim(T0, T1)
    ax.set_xticks(range(T0 + 60, T1 + 1, step)); ax.set_xticklabels([hh(t) for t in range(T0 + 60, T1 + 1, step)])


def gs_span(ax):
    ax.axvspan(18 * 60 + 43, 20 * 60 + 15, color=C["gs"], alpha=.25, zorder=0, lw=0)


# 1. The day: wind, rain, program and landings
def fig_day():
    V = R["validation"]["onObs"]
    fig, (a1, a2) = plt.subplots(2, 1, figsize=(7.3, 4.6), sharex=True, gridspec_kw={"height_ratios": [1, 1.5], "hspace": .12})
    t = np.array([m["t"] for m in MET]); kt = np.array([m["kt"] or 0 for m in MET], float)
    gust = np.array([m["gust"] if m["gust"] else np.nan for m in MET], float)
    pr = np.array([float(m["precip"]) if m["precip"] not in (None, "", "M", "T") else 0 for m in MET])
    a1.bar(t - 30, pr * 100, width=55, color="#9ecae1", align="edge", label="rain in the hour, hundredths of an inch")
    a1.plot(t, kt, "-o", color=C["ink"], ms=3, lw=1.2, label="wind, kt")
    a1.plot(t, gust, "^", color=C["weighted"], ms=4, label="gust, kt")
    a1.set_ylim(0, 40); a1.grid(axis="y", color=C["grid"]); a1.legend(frameon=False, fontsize=8, ncol=3, loc="upper left")
    a1.set_title("South-east gales and rain all day; the program ran from 07:00 to 23:51")
    hrs = sorted(int(h) for h in V if int(h) >= 5)
    a2.bar([h * 60 + 3 for h in hrs], [V[str(h)] for h in hrs], width=54, align="edge", color="#c4c9ce", label="real landings per hour (airlines in the data)")
    # program rate as advised
    a2.step([420, 840, 1080, 1440], [28, 22, 28, 28], where="post", color=C["weighted"], lw=1.8, label="landing rate set by the FAA")
    cal = R["cal"]
    xs = [f if f > 0 else T0 for f in cal["from"]] + [T1]
    a2.step(xs, cal["rates"] + [cal["rates"][-1]], where="post", color=C["cap"], lw=1.4, ls="--", label="rate the runway managed (fitted)")
    gs_span(a2); a2.text(18 * 60 + 45, 36, "ground stop", fontsize=8.5, color="#8a6d00")
    for tt, lab in [(320, "05:20 issued"), (802, "13:22 revised to 22/h"), (1174, "19:34 re-issued"), (1431, "23:51 cancelled")]:
        a2.axvline(tt, color=C["muted"], lw=.7, ls=":"); a2.text(tt + 4, 41, lab, fontsize=7.8, color=C["muted"], rotation=0)
    a2.set_ylim(0, 45); a2.set_ylabel("Arrivals per hour"); a2.grid(axis="y", color=C["grid"])
    a2.legend(frameon=False, fontsize=8, ncol=3, loc="upper center", bbox_to_anchor=(.5, -.16))
    xaxis(a2); save(fig, "fig1_day.png")


# 2. Landings per hour: real vs model (airlines in the BTS data only, background traffic excluded)
def fig_landings():
    V = R["validation"]; O, M = V["onObs"], V["onSim"]
    hs = list(range(6, 27))
    fig, ax = plt.subplots(figsize=(7.3, 2.7))
    ax.bar([h * 60 for h in hs], [O.get(str(h), 0) for h in hs], width=52, align="edge", color="#d5d9dd", label="real")
    ax.plot([h * 60 + 26 for h in hs], [M.get(str(h), 0) for h in hs], "o-", color=C["today"], ms=3.5, lw=1.3, label="model, current practice")
    gs_span(ax); xaxis(ax); ax.set_xlim(330, 1640)
    ax.set_ylabel("Landings per hour"); ax.grid(axis="y", color=C["grid"])
    ax.legend(frameon=False, fontsize=8.5, ncol=2, loc="upper left")
    ax.set_title(f"Hourly landings by the airlines in the data: typical gap {R['cal']['rmse']:.1f} flights an hour")
    save(fig, "fig2_landings.png")


# 3. Where the delayed flights were
def fig_state():
    st = np.array(R["series"]["state"]); t = R["series"]["bins0"] + 15 * np.arange(len(st))
    rows = np.column_stack([t, st])
    fig, ax = plt.subplots(figsize=(7.3, 2.7))
    ax.stackplot(rows[:, 0], rows[:, 1], rows[:, 3], colors=["#c4c9ce", C["weighted"]], labels=["held on the ground at origin", "holding near SFO"], alpha=.9)
    ax.plot(rows[:, 0], rows[:, 2], color=C["ink"], lw=1, label="en route to SFO")
    gs_span(ax); xaxis(ax); ax.set_ylabel("SFO-bound flights"); ax.grid(axis="y", color=C["grid"])
    ax.legend(frameon=False, fontsize=8.5, ncol=3, loc="upper center", bbox_to_anchor=(.5, -.14))
    ax.set_title("Most of the queue waited at the origin airports; up to 17 flights at once held near SFO")
    save(fig, "fig3_state.png")


# 4. Headline: Monte Carlo vs today's practice
def fig_compare():
    mc = R["mc"]; keys = ["rbs", "weighted", "wcap", "optimal"]
    mets = [("paxH", "Passenger-hours", 1), ("misconnect", "Missed connections", 1), ("stranded", "Stranded overnight", 1), ("cost", "Cost, $ thousands", 1e-3)]
    G = lambda s, k: dict(zip(["mean", "p5", "p95"], mc[s]["vs"][k][:3]))
    fig, axes = plt.subplots(1, 4, figsize=(7.6, 2.8))
    for ax, (k, title, sc) in zip(axes, mets):
        y = np.arange(len(keys))[::-1]
        for yi, s in zip(y, keys):
            d = G(s, k); m, lo, hi = d["mean"] * sc, d["p5"] * sc, d["p95"] * sc
            ax.barh(yi, m, color=C[s], height=.6)
            ax.plot([lo, hi], [yi, yi], color=C["ink"], lw=1)
        ax.axvline(0, color=C["ink"], lw=.8)
        ax.set_yticks(y); ax.set_yticklabels([NAMES[s] for s in keys] if ax is axes[0] else [], fontsize=9)
        ax.set_title(title, fontsize=10); ax.tick_params(axis="x", labelsize=8); ax.grid(axis="x", color=C["grid"])
        lim = max(abs(G(s, k)[q]) * sc for s in keys for q in ("p5", "p95")) * 1.15
        ax.set_xlim(-lim, lim)
    fig.suptitle("Change against current practice, 100 simulated versions of the storm day (bar: average; line: 5 to 95%)", x=0.01, ha="left", fontweight="bold", fontsize=11.5)
    fig.tight_layout(); save(fig, "fig4_compare.png")


# 5. Fairness: actual time held at the gate
def fig_fair():
    H = R["hold"]; O = R["holdObs"]
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(7.3, 3.0), gridspec_kw={"width_ratios": [1.4, 1]})
    pq = np.linspace(0, 100, 21)
    a1.plot(pq, O["q"], color=C["obs"], lw=1, ls=":", label="real departure delay")
    for s in ["rbs", "today", "weighted", "wcap", "optimal"]:
        a1.plot(pq, H[s]["holdQ"], color=C[s], lw=1.5, label=NAMES[s])
    a1.set_yscale("symlog", linthresh=60); a1.set_yticks([0, 30, 60, 120, 240, 480, 960]); a1.set_yticklabels(["0", "30", "60", "120", "240", "480", "960"])
    a1.set_xlabel("Percentile of held flights"); a1.set_ylabel("Time held at the gate, min"); a1.grid(color=C["grid"])
    a1.legend(frameon=False, fontsize=7.6, loc="upper left"); a1.set_title("Short waits shrink; the longest waits grow", fontsize=10.5)
    keys = ["rbs", "today", "weighted", "wcap", "optimal"]
    a2.bar(range(5), [H[s]["over4h"] for s in keys], color=[C[s] for s in keys])
    for i, s in enumerate(keys): a2.text(i, H[s]["over4h"] + .6, str(H[s]["over4h"]), ha="center", fontsize=8.5)
    a2.axhline(O["over4h"], color=C["obs"], ls=":", lw=1); a2.text(4.45, O["over4h"] + .6, f'real: {O["over4h"]}', ha="right", fontsize=8, color=C["obs"])
    a2.set_xticks(range(5)); a2.set_xticklabels(["Schedule", "Current", "Shu", "Shu+cap", "Optimal"], fontsize=8.5)
    a2.set_ylabel("Held flights waiting over 4 h"); a2.grid(axis="y", color=C["grid"]); a2.set_ylim(0, 42); a2.set_title("Flights held over 4 hours", fontsize=10.5)
    fig.tight_layout(); save(fig, "fig5_fair.png")


# 6. Airlines
def fig_airlines():
    order = ["UA", "AS", "DL", "AA", "WN", "F9", "B6"]
    names = {"UA": "United", "AS": "Alaska", "WN": "Southwest", "DL": "Delta", "AA": "American", "B6": "JetBlue", "F9": "Frontier"}
    keys = ["today", "weighted", "wcap", "optimal"]
    fig, ax = plt.subplots(figsize=(7.3, 2.8))
    x = np.arange(len(order)); w = .2
    for j, k in enumerate(keys):
        by = R["hold"][k]["by"]
        v = [by[c][1] if c in by else 0 for c in order]
        ax.bar(x + (j - 1.5) * w, v, width=w * .92, color=C[k], label=NAMES[k])
    ns = [R["hold"]["today"]["by"].get(c, [0])[0] for c in order]
    ax.set_xticks(x); ax.set_xticklabels([f"{names[c]}\n{n} held" for c, n in zip(order, ns)], fontsize=9)
    ax.set_ylabel("Avg time held at gate, min"); ax.grid(axis="y", color=C["grid"])
    ax.legend(frameon=False, fontsize=8, ncol=4, loc="upper center", bbox_to_anchor=(.5, 1.13))
    save(fig, "fig6_airlines.png")


# 7. Sensitivity
def fig_sens():
    IDX = {"today": 1, "weighted": 2, "wcap": 3, "optimal": 4}
    REN = {"No airline substitution in today": "No airline swaps in current practice", "Weights: no aging term": "Weights: no waiting credit"}
    S = [{"name": REN.get(r[0], r[0]), **{k: {"paxH": r[i][0]} for k, i in IDX.items()}} for r in R["sens"]]
    fig, ax = plt.subplots(figsize=(7.3, 4.2))
    y = np.arange(len(S))[::-1]
    for off, k in [(.27, "optimal"), (0, "wcap"), (-.27, "weighted")]:
        v = [-(s[k]["paxH"] - s["today"]["paxH"]) / 1000 for s in S]
        ax.barh(y + off, v, height=.25, color=C[k], label=NAMES[k])
    ax.axvline(0, color=C["ink"], lw=.8)
    ax.set_yticks(y); ax.set_yticklabels([s["name"] for s in S], fontsize=8.8)
    ax.set_xlabel("Thousand passenger-hours saved against current practice"); ax.grid(axis="x", color=C["grid"])
    ax.legend(frameon=False, fontsize=8.5, loc="upper left")
    ax.set_title("Savings hold under every assumption except ranking on connections alone")
    save(fig, "fig7_sens.png")


# 8. Counterfactuals: is the order or the program the bigger lever?
def fig_cf():
    cf = R["cf"]; base = R["schemes"]["today"]["paxH"]
    rows = [("Current practice (as run)", base, C["today"]), ("Shu's weighted rule", R["schemes"]["weighted"]["paxH"], C["weighted"]),
            ("No ground stop", cf["noGroundStop"]["paxH"], "#8fa3b5"), ("Program as first issued only", cf["issuedOnly"]["paxH"], "#8fa3b5"),
            ("No compression", cf["noCompression"]["paxH"], "#8fa3b5"), ("No airline swaps", cf["noSubstitution"]["paxH"], "#8fa3b5"),
            ("No empty seats for rebooking", cf["noEmptySeats"]["paxH"], "#8fa3b5"), ("No program at all (air queue)", cf["noProgram"]["paxH"], "#8fa3b5")]
    fig, ax = plt.subplots(figsize=(7.3, 3.0))
    y = np.arange(len(rows))[::-1]
    for yi, (n, v, c) in zip(y, rows):
        d = (v - base) / 1000
        ax.barh(yi, d, color=c, height=.6); ax.text(d + (1 if d >= 0 else -1), yi, f"{d:+.1f}k", va="center", ha="left" if d >= 0 else "right", fontsize=8.5)
    ax.axvline(0, color=C["ink"], lw=.8); ax.set_yticks(y); ax.set_yticklabels([r[0] for r in rows], fontsize=9)
    ax.set_xlabel("Change in passenger-hours against current practice, thousands"); ax.grid(axis="x", color=C["grid"])
    lim = max(abs(r[1] - base) for r in rows) / 1000 * 1.3; ax.set_xlim(-lim, lim)
    save(fig, "fig8_counterfactual.png")


# 9. Validation
def fig_valid():
    V = R["validation"]; H = V["byHour"]
    hs = sorted(int(h) for h in H if H[h][2] >= 5)
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(7.3, 2.9), gridspec_kw={"width_ratios": [1.6, 1]})
    a1.plot([h for h in hs], [H[str(h)][0] for h in hs], "o-", color=C["obs"], ms=3.5, lw=1.2, label="real")
    a1.plot([h for h in hs], [H[str(h)][1] for h in hs], "s--", color=C["today"], ms=3.5, lw=1.2, label="model, current practice")
    a1.set_xticks(hs[::2]); a1.set_xticklabels([f"{h % 24:02d}" for h in hs[::2]])
    a1.set_xlabel("Scheduled arrival hour"); a1.set_ylabel("Mean arrival delay, min"); a1.grid(color=C["grid"]); a1.legend(frameon=False, fontsize=8.5)
    a1.set_title("Arrival delay by hour", fontsize=10.5)
    lab = ["Arrivals:\narrival delay", "Held flights:\ndep. delay", "SFO departures:\ndep. delay"]
    ob = [V["arr"][0], V["ctrl"][0], V["hubDep"][0]]
    sm = [V["arr"][1], V["ctrl"][1], V["hubDep"][1]]
    x = np.arange(3)
    a2.bar(x - .18, ob, width=.34, color="#c4c9ce", label="real"); a2.bar(x + .18, sm, width=.34, color=C["today"], label="model")
    for xi, v in zip(list(x - .18) + list(x + .18), ob + sm): a2.text(xi, v + 2, f"{v:.0f}", ha="center", fontsize=8.5)
    a2.set_xticks(x); a2.set_xticklabels(lab, fontsize=8); a2.set_ylabel("Mean, min"); a2.legend(frameon=False, fontsize=8)
    a2.grid(axis="y", color=C["grid"]); a2.set_title("Averages", fontsize=10.5)
    fig.tight_layout(); save(fig, "fig9_valid.png")


# 10. Fog day vs storm day
def fig_fogstorm():
    keys = ["weighted", "wcap", "optimal"]
    fh, sh = FOG["schemes"]["today"]["controlled"], R["schemes"]["today"]["controlled"]
    fv = [-FOG["mc"][k]["vsToday"]["paxH"]["mean"] / fh for k in keys]
    sv = [-R["mc"][k]["vs"]["paxH"][0] / sh for k in keys]
    fig, ax = plt.subplots(figsize=(7.3, 2.7))
    x = np.arange(len(keys)); w = .36
    ax.bar(x - w / 2, fv, width=w * .92, color="#c4c9ce", label=f"fog day, 26 Sep 2023 ({fh} held flights, 2.7 h program)")
    ax.bar(x + w / 2, sv, width=w * .92, color=C["weighted"], label=f"storm day, 21 Nov 2024 ({sh} held flights, 17 h program)")
    for xi, v in zip(list(x - w / 2) + list(x + w / 2), fv + sv): ax.text(xi, v + 1, f"{v:.1f}" if v < 10 else f"{v:.0f}", ha="center", va="bottom", fontsize=9)
    ax.set_xticks(x); ax.set_xticklabels([NAMES[k] for k in keys])
    ax.set_ylabel("Passenger-hours saved\nper held flight"); ax.set_ylim(0, max(sv) * 1.25); ax.grid(axis="y", color=C["grid"]); ax.legend(frameon=False, fontsize=8.5, loc="upper left")
    save(fig, "fig10_fogstorm.png")


# Equations
def eqs():
    def eq(tex, name, w=6.0, h=0.55, fs=15):
        fig = plt.figure(figsize=(w, h)); fig.text(0.5, 0.5, tex, ha="center", va="center", fontsize=fs, family="DejaVu Serif", math_fontfamily="cm")
        save(fig, name)
    eq(r"$\mathrm{score}_f = 3\,s_f + 1.0\,\hat{c}_f + 1.0\,\hat{d}_f + 0.6\,\hat{p}_f + 0.3\,\hat{w}_f$", "eq_score.png")
    eq(r"$c_f = \sum_{j} n_{fj}\,\exp\!\left(-\,\frac{\max(0,\ \sigma_{fj})}{\tau}\right),\qquad \tau = 60\ \mathrm{min}$", "eq_conn.png", 6.2)
    eq(r"$\mathrm{slot}^{\,\mathrm{cap}}_f \;\leq\; \mathrm{slot}^{\,\mathrm{current}}_f + 60\ \mathrm{min}$", "eq_cap.png", 5.0)
    eq(r"$\min_{x}\ \sum_{f}\sum_{k} x_{fk}\left[\,v\,p_f\,L_{fk} + c^{g}_f\,G_{fk} + \sum_{j} n_{fj}\,\mathbf{1}[L_{fk} > \sigma_{fj}]\,(m + v\,r)\right]$", "eq_cost.png", 7.4, 0.6, 14)
    eq(r"$\mathrm{share}_{o\to d} = \frac{\mathrm{passengers\ ticketed}\ o \to \mathrm{SFO} \to d}{\mathrm{all\ passengers\ on}\ o \to \mathrm{SFO}}\quad(\mathrm{DB1B},\ \mathrm{same\ airline})$", "eq_share.png", 7.0, 0.7, 14)


if __name__ == "__main__":
    import os; os.makedirs(OUT, exist_ok=True)
    for f in [fig_day, fig_landings, fig_state, fig_compare, fig_fair, fig_airlines, fig_sens, fig_cf, fig_valid, fig_fogstorm, eqs]:
        f()
    print("ok")
