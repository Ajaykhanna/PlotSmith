import { SavedScript } from './types';

export const BUILTIN_FIXTURES: SavedScript[] = [
  {
    id: 'fixture-multi-panel-custom-legend',
    name: 'multi_panel_custom_legend.py',
    description: '2x2 GridSpec multi-panel figure with custom subplot & figure-level legends, bar benchmark, and damped uncertainty band.',
    isBuiltin: true,
    updatedAt: 1734220000000,
    source: `import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import Patch
import numpy as np

# 1. Generate sample data
x = np.linspace(0, 10, 200)
y1 = np.sin(x)
y2 = np.cos(x)
y3 = np.exp(-0.2 * x) * np.sin(2 * x)
categories = ["Model A", "Model B", "Model C", "Model D"]
values = [0.85, 0.92, 0.78, 0.95]

# 2. Create the main figure and layout
fig = plt.figure(figsize=(11, 7), dpi=300)
gs = fig.add_gridspec(2, 2, height_ratios=[1, 1.1], hspace=0.35, wspace=0.25)

ax1 = fig.add_subplot(gs[0, 0])  # Top-left
ax2 = fig.add_subplot(gs[0, 1])  # Top-right
ax3 = fig.add_subplot(gs[1, :])  # Bottom (spans both columns)

# 3. Plot data on each subplot
# Subplot 1: Line comparison
ax1.plot(x, y1, color="#1f77b4", lw=2, linestyle="-")
ax1.plot(x, y2, color="#ff7f0e", lw=2, linestyle="--")
ax1.set_title("Oscillatory Signals", fontsize=11, fontweight="bold")
ax1.set_xlabel("Time (s)")
ax1.set_ylabel("Amplitude")
ax1.grid(True, linestyle=":", alpha=0.6)

# Subplot 2: Bar chart with threshold line
colors = ["#4c72b0", "#55a868", "#c44e52", "#8172b3"]
ax2.bar(categories, values, color=colors, edgecolor="black", width=0.55)
ax2.axhline(0.90, color="crimson", linestyle="-.", linewidth=1.5)
ax2.set_ylim(0, 1.1)
ax2.set_title("Accuracy Benchmark", fontsize=11, fontweight="bold")
ax2.set_ylabel("Score")
ax2.grid(axis="y", linestyle=":", alpha=0.6)

# Subplot 3: Damped oscillation with shaded confidence region
ax3.plot(x, y3, color="#2ca02c", lw=2)
ax3.fill_between(x, y3 - 0.15, y3 + 0.15, color="#2ca02c", alpha=0.2)
ax3.axhline(0, color="black", lw=0.8, alpha=0.5)
ax3.set_title("Damped Trajectory with Uncertainty Band", fontsize=11, fontweight="bold")
ax3.set_xlabel("Time (s)")
ax3.set_ylabel("Response")
ax3.grid(True, linestyle=":", alpha=0.6)

# 4. Create Custom Legends
# A) Custom legend inside Subplot 2
custom_ax2_handles = [
    Patch(facecolor="#55a868", edgecolor="black", label="Above Target"),
    Patch(facecolor="#4c72b0", edgecolor="black", label="Below Target"),
    Line2D([0], [0], color="crimson", lw=1.5, linestyle="-.", label="Target (0.90)"),
]
ax2.legend(handles=custom_ax2_handles, loc="lower right", frameon=True, fontsize=8.5)

# B) Unified custom legend for the entire main figure (placed at the top)
global_handles = [
    Line2D([0], [0], color="#1f77b4", lw=2, linestyle="-", label="Primary Wave (sin)"),
    Line2D([0], [0], color="#ff7f0e", lw=2, linestyle="--", label="Phase-Shifted (cos)"),
    Line2D([0], [0], color="#2ca02c", lw=2, linestyle="-", label="Damped Signal"),
    Patch(facecolor="#2ca02c", alpha=0.2, edgecolor="none", label="±0.15 Uncertainty"),
]

fig.legend(
    handles=global_handles,
    loc="upper center",
    bbox_to_anchor=(0.5, 0.95),
    ncol=4,
    frameon=True,
    fancybox=True,
    shadow=False,
    fontsize=9.5,
)

# 5. Main Title and Save
fig.suptitle("Multi-Panel Analysis Overview", fontsize=14, fontweight="bold", y=0.99)
plt.savefig("multi_panel_custom_legend.png", bbox_inches="tight", dpi=300)
plt.close(fig)
`,
  },
  {
    id: 'fixture-kinetics-inset',
    name: 'catalyst_kinetics_inset.py',
    description: 'Single main line plot with an inset bar subplot comparing peak turnover frequency.',
    isBuiltin: true,
    updatedAt: 1734210000000,
    source: `import numpy as np
import matplotlib.pyplot as plt

time_min = np.linspace(0, 60, 240)
conv_pt = 92.0 * (1.0 - np.exp(-time_min / 24.0))
conv_ir = 97.5 * (1.0 - np.exp(-time_min / 13.5))
conv_ru = 84.0 * (1.0 - np.exp(-time_min / 31.0))

fig, ax = plt.subplots(figsize=(8.6, 5.4), dpi=130)

# Main Line Plot
ax.plot(time_min, conv_ir, color="#2563EB", lw=2.3, ls="-", label="Ir-Ni Alloy")
ax.plot(time_min, conv_pt, color="#0F766E", lw=2.1, ls="--", label="Pt/C Baseline")
ax.plot(time_min, conv_ru, color="#D97706", lw=2.0, ls=":", label="Ru-Co Core-Shell")

ax.set_title("Catalytic Hydrogenation Kinetics", fontsize=13, fontweight="bold")
ax.set_xlabel("Reaction Time (min)", fontsize=11)
ax.set_ylabel("Product Conversion (%)", fontsize=11)
ax.set_xlim(0, 60)
ax.set_ylim(0, 106)
ax.spines["top"].set_visible(False)
ax.spines["right"].set_visible(False)
ax.grid(True, linestyle=":", alpha=0.45)
ax.legend(loc="upper left", frameon=True, fontsize=9.5)

# Inset Bar Subplot
ax_ins = ax.inset_axes([0.54, 0.14, 0.42, 0.42])
ax_ins.set_facecolor("#FFFFFF")
catalysts = ["Ir-Ni", "Pt/C", "Ru-Co"]
tof_vals = [4.85, 2.90, 1.95]
bar_colors = ["#2563EB", "#0F766E", "#D97706"]

x_pos = np.arange(len(catalysts))
ax_ins.bar(x_pos[0], tof_vals[0], width=0.55, color=bar_colors[0], label="Ir-Ni TOF")
ax_ins.bar(x_pos[1], tof_vals[1], width=0.55, color=bar_colors[1], label="Pt/C TOF")
ax_ins.bar(x_pos[2], tof_vals[2], width=0.55, color=bar_colors[2], label="Ru-Co TOF")

ax_ins.set_title("Peak Turnover Frequency", fontsize=9.5, fontweight="bold", pad=5)
ax_ins.set_xticks(x_pos, labels=catalysts)
ax_ins.set_ylabel("TOF (s⁻¹)", fontsize=8.5)
ax_ins.set_ylim(0, 6.0)
ax_ins.tick_params(labelsize=8.5)
ax_ins.spines["top"].set_visible(False)
ax_ins.spines["right"].set_visible(False)
ax_ins.grid(True, axis="y", linestyle=":", alpha=0.45)

plt.show()
`,
  },
  {
    id: 'fixture-thermal-2x2',
    name: 'thermal_response_2x2.py',
    description: '2x2 multi-panel study with shared Viridis heatmap & colorbar (auto-label skips colorbar).',
    isBuiltin: true,
    updatedAt: 1734200000000,
    source: `import numpy as np
import matplotlib.pyplot as plt

np.random.seed(42)

t = np.linspace(0, 12, 240)
tau1, tau2 = 2.4, 4.1
temp_a = 22.0 + 58.0 * (1 - np.exp(-t / tau1)) + 1.4 * np.sin(1.8 * t)
temp_b = 22.0 + 49.0 * (1 - np.exp(-t / tau2)) + 0.9 * np.cos(1.3 * t)

fig, axes = plt.subplots(2, 2, figsize=(9.2, 6.2), dpi=130)
fig.suptitle("Normalized Thermal Response Characterization", fontsize=13, fontweight="bold")

# Panel 1: Step Heating Curves
ax0 = axes[0, 0]
ax0.plot(t, temp_a, color="#2563EB", lw=2.0, label="Alloy Ti-6Al-4V")
ax0.plot(t, temp_b, color="#0F766E", lw=2.0, ls="--", label="Inconel 718")
ax0.set_title("Step Heating Transient", fontsize=11)
ax0.set_xlabel("Time (s)")
ax0.set_ylabel("Temperature (°C)")
ax0.legend(loc="lower right", frameon=True, fontsize=8.5)
ax0.grid(True, linestyle=":", alpha=0.45)

# Panel 2: Spatial Thermal Field + Colorbar
ax1 = axes[0, 1]
gx, gy = np.meshgrid(np.linspace(-2, 2, 80), np.linspace(-2, 2, 80))
field = 85.0 * np.exp(-(gx**2 + 1.4 * gy**2) / 1.5) + 20.0
im = ax1.imshow(field, extent=[-2, 2, -2, 2], origin="lower", cmap="viridis", aspect="auto")
cbar = fig.colorbar(im, ax=ax1, fraction=0.046, pad=0.04)
cbar.set_label("Peak Temp (°C)", fontsize=8.5)
ax1.set_title("Steady-State Surface Map", fontsize=11)
ax1.set_xlabel("x (mm)")
ax1.set_ylabel("y (mm)")

# Panel 3: Cooling Rate Distribution
ax2 = axes[1, 0]
flux = np.linspace(0.5, 4.5, 16)
err = 0.08 + 0.04 * np.random.rand(len(flux))
rate = 1.9 * flux**0.72 + np.random.normal(0, 0.12, len(flux))
ax2.errorbar(flux, rate, yerr=err, fmt="o-", color="#1E293B", ecolor="#64748B", capsize=3, label="Measured")
ax2.plot(flux, 1.9 * flux**0.72, color="#DC2626", lw=1.6, ls="--", label="Power Fit")
ax2.set_title("Cooling Rate vs. Flux", fontsize=11)
ax2.set_xlabel("Heat Flux (W/cm²)")
ax2.set_ylabel("dT/dt (°C/s)")
ax2.legend(loc="upper left", fontsize=8.5)
ax2.grid(True, linestyle="--", alpha=0.35)

# Panel 4: Residual Spectrum
ax3 = axes[1, 1]
cycles = np.arange(1, 11)
drift_a = 0.12 + 0.03 * cycles + 0.04 * np.sin(cycles)
drift_b = 0.08 + 0.018 * cycles
ax3.bar(cycles - 0.18, drift_a, width=0.34, color="#3B82F6", label="Unshielded")
ax3.bar(cycles + 0.18, drift_b, width=0.34, color="#94A3B8", label="Ceramic Coat")
ax3.set_title("Cyclic Drift Residual", fontsize=11)
ax3.set_xlabel("Thermal Cycle #")
ax3.set_ylabel("Drift (K)")
ax3.legend(loc="upper left", fontsize=8.5)
ax3.grid(True, axis="y", linestyle=":", alpha=0.45)

fig.tight_layout(rect=[0, 0, 1, 0.95])
plt.show()
`,
  },
  {
    id: 'fixture-resonance-savefig',
    name: 'damped_resonance_decay.py',
    description: 'Single-panel empirical vs. theoretical decay with savefig() before plt.show().',
    isBuiltin: true,
    updatedAt: 1734190000000,
    source: `import numpy as np
import matplotlib.pyplot as plt

np.random.seed(7)

x = np.linspace(0, 10, 350)
y_model = np.exp(-0.26 * x) * np.cos(2.35 * x)
x_exp = np.linspace(0.2, 9.6, 28)
y_exp = np.exp(-0.26 * x_exp) * np.cos(2.35 * x_exp) + np.random.normal(0, 0.035, len(x_exp))
envelope = np.exp(-0.26 * x)

fig, ax = plt.subplots(figsize=(8.0, 4.9), dpi=130)

ax.fill_between(x, -envelope, envelope, color="#DBEAFE", alpha=0.45, label="Decay Envelope (±e⁻⁰·²⁶ᵗ)")
ax.plot(x, y_model, color="#1D4ED8", lw=2.1, label="Theoretical Model")
ax.scatter(x_exp, y_exp, color="#0F172A", s=26, zorder=4, label="Empirical Trial (n=28)")

ax.set_title("Underdamped Harmonic Oscillator Decay", fontsize=13, fontweight="bold")
ax.set_xlabel("Elapsed Time t (ms)", fontsize=11)
ax.set_ylabel("Normalized Amplitude A(t)", fontsize=11)
ax.set_xlim(0, 10)
ax.set_ylim(-1.15, 1.18)
ax.axhline(0, color="#94A3B8", lw=0.9, ls="--")
ax.grid(True, linestyle=":", alpha=0.5)
ax.legend(loc="upper right", frameon=True, fontsize=9.5)

fig.savefig("resonance_fig1.pdf", dpi=300, bbox_inches="tight")
plt.show()
`,
  },
  {
    id: 'fixture-bode-log',
    name: 'bode_constrained_log.py',
    description: 'Log-frequency Bode plot using constrained_layout (triggers Log Scale Guard & layout protection).',
    isBuiltin: true,
    updatedAt: 1734180000000,
    source: `import numpy as np
import matplotlib.pyplot as plt

freq = np.logspace(1, 5, 400)
w = 2 * np.pi * freq
w0 = 2 * np.pi * 1200.0
zeta = 0.28

H = 1.0 / (1.0 - (w / w0)**2 + 1j * 2 * zeta * (w / w0))
mag_db = 20 * np.log10(np.abs(H))
phase_deg = np.angle(H, deg=True)

fig, (ax_mag, ax_ph) = plt.subplots(
    2, 1, figsize=(8.2, 5.8), dpi=130, sharex=True, layout="constrained"
)

ax_mag.semilogx(freq, mag_db, color="#2563EB", lw=2.2, label="2nd-Order Filter (ζ = 0.28)")
ax_mag.axvline(1200.0, color="#DC2626", lw=1.1, ls="--", label="Cutoff f₀ = 1.2 kHz")
ax_mag.set_title("Active Low-Pass Filter Frequency Response", fontsize=12.5, fontweight="bold")
ax_mag.set_ylabel("Magnitude (dB)", fontsize=10.5)
ax_mag.grid(True, which="both", linestyle=":", alpha=0.45)
ax_mag.legend(loc="lower left", fontsize=9)

ax_ph.semilogx(freq, phase_deg, color="#0F766E", lw=2.0, label="Phase Lag")
ax_ph.axvline(1200.0, color="#DC2626", lw=1.1, ls="--")
ax_ph.set_xlabel("Frequency (Hz)", fontsize=10.5)
ax_ph.set_ylabel("Phase (deg)", fontsize=10.5)
ax_ph.set_yticks([0, -45, -90, -135, -180])
ax_ph.grid(True, which="both", linestyle=":", alpha=0.45)
ax_ph.legend(loc="upper right", fontsize=9)

plt.show()
`,
  },
  {
    id: 'fixture-multifig-battery',
    name: 'multi_figure_battery_suite.py',
    description: 'Two independent figures (Figure 1 + Figure 2) testing multi-figure switching & codegen.',
    isBuiltin: true,
    updatedAt: 1734170000000,
    source: `import numpy as np
import matplotlib.pyplot as plt

cycles = np.arange(1, 201)
cap_lfp = 100.0 - 0.042 * cycles - 1.4 * (1 - np.exp(-cycles / 18.0))
cap_nmc = 100.0 - 0.088 * cycles - 2.2 * (1 - np.exp(-cycles / 24.0))

# Figure 1: Capacity Retention
fig1, ax1 = plt.subplots(num=1, figsize=(7.8, 4.8), dpi=130)
ax1.plot(cycles, cap_lfp, color="#059669", lw=2.2, label="LiFePO₄ Cell (1C)")
ax1.plot(cycles, cap_nmc, color="#2563EB", lw=2.2, ls="-.", label="NMC-811 Cell (1C)")
ax1.set_title("Cycle-Life Capacity Retention", fontsize=12.5, fontweight="bold")
ax1.set_xlabel("Charge-Discharge Cycle")
ax1.set_ylabel("Capacity Retention (%)")
ax1.set_ylim(76, 102)
ax1.grid(True, linestyle="--", alpha=0.4)
ax1.legend(loc="lower left", fontsize=9.5)

# Figure 2: Voltage Hysteresis Loop
soc = np.linspace(0, 100, 200)
v_chg = 3.22 + 0.0045 * soc + 0.14 * np.tanh((soc - 88) / 8.0) - 0.12 * np.tanh((10 - soc) / 6.0)
v_dis = v_chg - 0.095 - 0.025 * np.sin(np.pi * soc / 100.0)

fig2, ax2 = plt.subplots(num=2, figsize=(7.8, 4.8), dpi=130)
ax2.plot(soc, v_chg, color="#DC2626", lw=2.0, label="Charge Profile")
ax2.plot(soc, v_dis, color="#1E293B", lw=2.0, label="Discharge Profile")
ax2.fill_between(soc, v_dis, v_chg, color="#FEE2E2", alpha=0.4, label="Hysteresis Band")
ax2.set_title("Open-Circuit Voltage Hysteresis", fontsize=12.5, fontweight="bold")
ax2.set_xlabel("State of Charge (%)")
ax2.set_ylabel("Cell Voltage (V)")
ax2.grid(True, linestyle=":", alpha=0.45)
ax2.legend(loc="upper left", fontsize=9.5)

plt.show()
`,
  },
];

export const BLANK_TEMPLATE_SCRIPT = `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 2 * np.pi, 200)
fig, ax = plt.subplots(figsize=(7.6, 4.8), dpi=130)
ax.plot(x, np.sin(x), color="#2563EB", lw=2.0, label="sin(x)")
ax.plot(x, np.cos(x), color="#0F766E", lw=2.0, ls="--", label="cos(x)")
ax.set_title("Custom Matplotlib Script")
ax.set_xlabel("Angle (rad)")
ax.set_ylabel("Value")
ax.legend(loc="upper right")
ax.grid(True, linestyle=":", alpha=0.45)
plt.show()
`;

const STORAGE_KEY = 'plotsmith_workspace_scripts_v2';

export function loadWorkspaceScripts(): SavedScript[] {
  try {
    try {
      localStorage.removeItem('bymatplot_workspace_scripts_v1');
    } catch {
      // ignore legacy cleanup errors
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...BUILTIN_FIXTURES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [...BUILTIN_FIXTURES];
    }
    const stored = parsed.filter(
      (s): s is SavedScript =>
        Boolean(s) &&
        typeof s === 'object' &&
        typeof s.id === 'string' &&
        typeof s.name === 'string' &&
        typeof s.source === 'string'
    );
    if (stored.length === 0) {
      return [...BUILTIN_FIXTURES];
    }
    const storedIds = new Set(stored.map((s) => s.id));
    // Prepend any newly added built-in fixtures so users immediately get new examples
    const missingBuiltins = BUILTIN_FIXTURES.filter((f) => !storedIds.has(f.id));
    return missingBuiltins.length > 0 ? [...missingBuiltins, ...stored] : stored;
  } catch {
    return [...BUILTIN_FIXTURES];
  }
}

export function saveWorkspaceScripts(scripts: SavedScript[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scripts));
  } catch {
    // ignore storage quota errors
  }
}
