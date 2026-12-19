import numpy as np
import matplotlib.pyplot as plt
import matplotlib.gridspec as gridspec

np.random.seed(42)
x = np.random.normal(0, 1, 500)
y = 0.7 * x + np.random.normal(0, 0.6, 500)

fig = plt.figure(figsize=(7, 7), dpi=150)
gs = gridspec.GridSpec(
    2, 2,
    width_ratios=[4, 1],
    height_ratios=[1, 4],
    wspace=0.08,
    hspace=0.08
)

ax_main = fig.add_subplot(gs[1, 0])
ax_top = fig.add_subplot(gs[0, 0], sharex=ax_main)
ax_right = fig.add_subplot(gs[1, 1], sharey=ax_main)

# Main scatter plot
ax_main.scatter(x, y, alpha=0.6, c="#1f77b4", edgecolors="none", s=25, label="Samples")
ax_main.set_xlabel("Feature X")
ax_main.set_ylabel("Feature Y")
ax_main.grid(True, linestyle=":", alpha=0.5)

# Top & Right marginal histograms
ax_top.hist(x, bins=25, color="#1f77b4", alpha=0.75, edgecolor="white")
ax_right.hist(y, bins=25, orientation="horizontal", color="#ff7f0e", alpha=0.75, edgecolor="white")

# Hide redundant tick labels on marginals
ax_top.tick_params(labelbottom=False)
ax_right.tick_params(labelleft=False)
ax_top.set_title("Joint GridSpec Multipanel with Inset", pad=12, fontweight="bold")

# Embed a mini residual inset inside the main scatter panel
ax_inset = ax_main.inset_axes([0.06, 0.70, 0.32, 0.25])
residuals = y - 0.7 * x
ax_inset.hist(residuals, bins=15, color="#2ca02c", alpha=0.8)
ax_inset.set_title("Residuals", fontsize=8)
ax_inset.tick_params(labelsize=7)

plt.savefig("5_gridspec_joint_inset.png", bbox_inches="tight")
plt.close()
