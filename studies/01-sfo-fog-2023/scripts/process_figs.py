import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch
plt.rcParams.update({"font.family": "Carlito", "font.size": 10.5, "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False})
def m(s): h, mm = s.split(":"); return int(h) * 60 + float(mm)
PH = {"Intake": "#9aa5ae", "Research": "#1d5fa6", "Data": "#c9831a", "Build": "#b3126a", "Check": "#1f7a4d", "Report": "#5b3a8c"}
lanes = ["Claude (main)", "Research agent A:\nslot rules", "Research agent B:\npassengers and costs", "Shu's Chrome\n(remote browser)"]
bars = [
 (0, "22:23", "22:30", "Intake", "questions"),
 (0, "22:30", "22:35", "Research", "find day"),
 (0, "22:35", "22:41", "Build", "engine"),
 (0, "22:41", "22:59", "Data", "drive Chrome, move data"),
 (0, "22:59", "23:03", "Build", "calib."),
 (0, "23:03", "23:05", "Build", ""),
 (0, "23:05", "23:06", "Check", ""),
 (0, "23:06", "23:12", "Report", "report"),
 (0, "23:13", "23:25", "Report", "this document"),
 (1, "22:34.75", "22:44.5", "Research", "97 calls"),
 (2, "22:34.75", "22:42.45", "Research", "99 calls"),
 (3, "22:42", "22:50", "Data", "on-time file"),
 (3, "22:52", "22:59", "Data", "T-100 form"),
]
fig, ax = plt.subplots(figsize=(7.4, 3.0))
for lane, a, b, ph, lab in bars:
    y = len(lanes) - 1 - lane
    ax.barh(y, m(b) - m(a), left=m(a), height=.56, color=PH[ph], edgecolor="white", lw=1.5)
    if lab and m(b) - m(a) >= 4:
        ax.text(m(a) + (m(b) - m(a)) / 2, y, lab, ha="center", va="center", color="white", fontsize=8)
ax.set_yticks(range(len(lanes))); ax.set_yticklabels(lanes[::-1], fontsize=9)
ticks = range(int(m("22:20")), int(m("23:31")), 10)
ax.set_xticks(list(ticks)); ax.set_xticklabels([f"{t//60}:{t%60:02d}" for t in ticks]); ax.set_xlim(m("22:20"), m("23:27"))
ax.grid(axis="x", color="#e4e6e8"); ax.set_axisbelow(True)
from matplotlib.patches import Patch
ax.legend(handles=[Patch(color=c, label=k) for k, c in PH.items()], frameon=False, ncol=6, fontsize=8.5, loc="lower center", bbox_to_anchor=(0.5, -0.32))
ax.set_title("About an hour end to end; four lanes overlapped from 22:42 to 22:44", loc="left", fontweight="bold")
fig.savefig("figures/proc_timeline.png", dpi=220, bbox_inches="tight", facecolor="white"); plt.close(fig)

# pipeline diagram
fig, ax = plt.subplots(figsize=(7.4, 3.6)); ax.set_xlim(0, 100); ax.set_ylim(0, 50); ax.axis("off")
def box(x, y, w, h, t, c, tc="white", fs=8.6):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.4,rounding_size=1.2", fc=c, ec="none"))
    ax.text(x + w / 2, y + h / 2, t, ha="center", va="center", color=tc, fontsize=fs, wrap=True)
def arrow(x1, y1, x2, y2):
    ax.annotate("", xy=(x2, y2), xytext=(x1, y1), arrowprops=dict(arrowstyle="-|>", color="#5b6873", lw=1.1))
src = [("BTS on-time file\n604,716 rows", 42), ("BTS T-100 form\n37,290 rows", 32), ("FAA advisories\n4 of 20 probed", 22), ("KSFO METARs\n24 reports", 12), ("Literature\n125 pages, 59 sites", 2)]
for t, y in src: box(1, y, 17, 7, t, "#c9831a" if "BTS" in t else "#1d5fa6", fs=8)
box(24, 32, 17, 17, "Filter in Shu's browser\nto SFO + 383 aircraft\n\nchecksummed chunks\nto workspace", "#c9831a", fs=8)
for y in (45.5, 35.5): arrow(18.4, y, 23.6, y + (40 - y) * .2)
box(46, 32, 16, 17, "build_case.py\n1,538 legs\nseats per route\nrotations linked", "#b3126a", fs=8)
arrow(41.4, 40.5, 45.6, 40.5)
box(46, 6, 16, 20, "params.js\nevery rule value\nwith [H]/[E] tag", "#b3126a", fs=8)
for y in (25.5, 15.5, 5.5): arrow(18.4, y, 45.6, 16)
box(67, 19, 15, 17, "engine.js\nweather → slots →\n3 allocators →\nphysics → scoring", "#b3126a", fs=8)
arrow(62.4, 40.5, 66.6, 32); arrow(62.4, 16, 66.6, 24)
box(86, 38, 13, 9, "Interactive\npage", "#1f7a4d", fs=8.5)
box(86, 22, 13, 9, "analyze.js\nfigures", "#1f7a4d", fs=8.5)
box(86, 6, 13, 9, "Word\nreport", "#5b3a8c", fs=8.5)
arrow(82.4, 30, 85.6, 42); arrow(82.4, 27.5, 85.6, 26.5); arrow(92.5, 21.6, 92.5, 15.4)
ax.text(0, 50.5, "One engine feeds both the page and the report, so their numbers cannot drift apart", fontweight="bold", fontsize=11.5)
fig.savefig("figures/proc_pipeline.png", dpi=220, bbox_inches="tight", facecolor="white"); plt.close(fig)

# what the agents read
import json, collections
A = json.load(open("data/build/agent_stats.json"))
fig, axs = plt.subplots(1, 2, figsize=(7.6, 3.4))
for ax, key, col, ttl in [(axs[0], "A", "#1d5fa6", "Agent A: slot rules"), (axs[1], "B", "#c9831a", "Agent B: passengers and costs")]:
    d = A[key]["domains"][:9][::-1]
    ax.barh(range(len(d)), [x[1] for x in d], color=col, height=.6)
    ax.set_yticks(range(len(d))); ax.set_yticklabels([x[0].replace("www.", "").replace("bpb-us-e1.wpmucdn.com", "UMD NEXTOR PDFs").replace("westminsterresearch.westminster.ac.uk", "westminster.ac.uk") for x in d], fontsize=8)
    for k, x in enumerate(d): ax.text(x[1] + .2, k, str(x[1]), va="center", fontsize=8)
    ax.set_xticks([]); ax.set_title(f"{ttl}\n{A[key]['fetch']} page reads across {A[key]['ndom']} sites", loc="left", fontsize=9.5, fontweight="bold")
fig.suptitle("Agent A leaned on FAA and academic papers; Agent B on fleet tables and DOT guidance", x=0.01, ha="left", fontweight="bold", fontsize=11)
fig.tight_layout()
fig.savefig("figures/proc_sources.png", dpi=220, bbox_inches="tight", facecolor="white"); plt.close(fig)
print("ok")
