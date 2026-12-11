import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
plt.rcParams.update({"mathtext.fontset": "cm", "font.size": 15})
EQ = {
 "eq_score": r"$S_f(t)=w_s\,x_f^{\mathrm{sp}}+w_c\,x_f^{\mathrm{con}}+w_d\,x_f^{\mathrm{down}}+w_p\,x_f^{\mathrm{pax}}+w_a\,\min\!\left(1,\ \frac{t-\mathrm{ERTA}_f}{120}\right)$",
 "eq_conn": r"$x_f^{\mathrm{con}}\ \propto\ \sum_j\, n_{fj}\; e^{-s_{fj}/\tau},\qquad \tau=60\ \mathrm{min}$",
 "eq_cost": r"$C_f(d)=p_f\,v\,\frac{d}{60}+c_g\,d+\sum_j n_{fj}\left(m+v\,\frac{r}{60}\right)\mathbf{1}[d>s_{fj}]+\sum_k p_k\,v\,\frac{\max(0,\,d-\sigma_k)}{60}$",
}
for k, t in EQ.items():
    fig = plt.figure(figsize=(0.01, 0.01))
    fig.text(0, 0, t, color="#1d252c")
    fig.savefig(f"figures/{k}.png", dpi=300, bbox_inches="tight", pad_inches=0.04, transparent=False, facecolor="white")
    plt.close(fig)
print("ok")
