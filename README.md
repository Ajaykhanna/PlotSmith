# PlotSmith

**Live App:** [https://plot-smith.ai.studio](https://plot-smith.ai.studio)

An interactive, browser-based visual studio for crafting publication-ready **Matplotlib** figures while keeping your `.py` script clean, standalone, and reproducible.

All Python execution runs 100% locally in your browser via WebAssembly (Pyodide) with real `matplotlib`, `numpy`, and `pillow` (plus on-demand `pandas`, `scipy`, `scikit-learn`, and other Pyodide scientific packages)—no backend server, no API keys, and your datasets never leave your machine.

![PlotSmith Interactive Matplotlib Studio Dashboard Preview](./docs/plotsmith-dashboard-preview.jpg)

---

## Features

- **Real Matplotlib Execution in Browser:** Runs your existing `.py` scripts locally (including multi-panel `GridSpec` layouts, `twinx()`, `inset_axes()`, `fig.legend()`, `symlog`/log scales, `argparse` defaults, and `plt.close(fig)`).
- **Figure Dimensions, Auto-Fit & Aspect Ratio Controls:** Automatic viewport Auto-Fit for large multi-row/multi-column figures, plus direct width/height controls in inches, cm, or mm with optional aspect-ratio lock.
- **Colorblind-Safe Palettes & Live Vision Preview:** Apply Okabe-Ito, Paul Tol, Viridis, Cividis, or Monochrome palettes per subplot or across the entire figure, and toggle live Deuteranopia, Protanopia, Tritanopia, or Grayscale Print simulation.
- **Colorbar & Twin-Axis Inspector:** Reposition/resize colorbars with one-click side presets, switch colormaps (`viridis`, `cividis`, `plasma`, `coolwarm`, `RdBu_r`, etc.), tune `vmin`/`vmax`, and edit `twinx()`/`twiny()` axes independently.
- **Direct 60 FPS Visual Editing:**
  - Drag subplots, insets, subplot and figure-level legends (`ax.legend` & `fig.legend`), figure/subplot titles, X/Y axis labels, panel tags, arrow callouts, and **reference lines/shaded regions** (`axvline`, `axhline`, `axvspan`, `axhspan`) directly on the canvas with smart alignment snapping.
  - Click any line, bar, scatter, filled area, or image plot directly to style or delete it, or remove subplots/insets cleanly.
  - Add or double-click figure/subplot titles and axis labels inline with an integrated **LaTeX / MathText Quick Helper** (`α, β, γ, Δ, λ, μ, ±, °, Å, cm⁻¹, ×10ⁿ`).
  - Sync spines, grid style, tick formatting, font family, or shared `xlim`/`ylim` across all subplots in one click.
- **Workspace Data Files:** Upload `.csv`, `.tsv`, `.npy`, `.npz`, `.json`, `.txt`, `.parquet`, or Excel files directly into Python's working directory (persisted locally in IndexedDB). Relative/nested script paths like `../data/dataset.npz` automatically resolve to matching uploaded files.
- **Clean Standalone Code Sync:** Every edit compiles into a deterministic, human-readable `# >>> PLOTSMITH:BEGIN ... # <<< PLOTSMITH:END` block inserted right before `savefig()` / `show()`. Downloaded `.py` files run anywhere in standard local Python with zero external dependencies and re-hydrate all edits if reopened in PlotSmith.
- **Publication-Grade Export & Parity Check:** Export directly to `PDF`, `SVG`, `EPS`, `PNG`, or `TIFF` at custom DPI and verify pixel-exact parity against the standalone `.py` script.

---

## Prerequisites

- **Node.js** `20.x` or newer (includes `npm`)
- A modern desktop browser (Chrome, Edge, Firefox, or Safari) with WebAssembly enabled
- Internet access on first load to fetch the Pyodide WebAssembly Python runtime from CDN (cached by the browser afterward)

> No local Python installation or environment variables are required to run PlotSmith.

---

## Installation & Running Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start the development server:**
   ```bash
   npm run dev
   ```

3. **Open the app in your browser:**
   Visit `http://localhost:3000`

---

## Production Build & Self-Hosting

```bash
npm run build
npm run preview
```

Because PlotSmith is a 100% client-side SPA, you can deploy `dist/` to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages, S3, or Nginx).

### Type Checking

```bash
npm run lint
```

---

## Quick Start Workflow

1. **Upload datasets (optional):** Click **Data Files** in the top bar (or drag and drop `.npz`, `.npy`, `.csv`, `.tsv`, `.json`, `.parquet`, or Excel files onto the canvas). Uploaded files stay in browser storage and never leave your machine.
2. **Load your Matplotlib script:** Click **Scripts** or drag and drop your `.py` script onto the canvas.
3. **Edit visually:**
   - `V` — Select, move, and resize subplots/insets/legends/plots; double-click text to edit inline with the MathText symbol bar
   - `T` — Add panel tags or text labels
   - `A` — Two-click arrow annotation callouts
   - `K` — Interactive tick editor (click axis spine to add, `Alt+Click` to remove)
   - `R` — Drop draggable reference lines (`axvline`/`axhline`) or shaded regions (`axvspan`/`axhspan`)
   - `Ctrl/Cmd + Z` / `Y` — Undo / Redo, or click **Reset** to restore the original script baseline
4. **Save & export:**
   - Download your synced standalone `.py` script from the Code Drawer.
   - Click **Verify Parity** to verify pixel-exact fidelity against the standalone script.
   - Click **Export Figure** to save publication-ready PDF, SVG, EPS, PNG, or TIFF output.

---

## Developer Details

```python
__developer__ = "Ajay Khanna + Neon (High)"
__place__ = "California"
__date__ = "Dec.16.2026"
```

---

## License

This project is open-source software licensed under the **MIT License**. See the [LICENSE](./LICENSE) file for full details.
