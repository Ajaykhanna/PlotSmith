# PlotSmith — Complete Architecture & Implementation Specification

```python
__app__       = "PlotSmith — Interactive Matplotlib Studio"
__developer__ = "Ajay Khanna + Neon (High)"
__place__     = "California"
__date__      = "Dec.16.2026"
__license__   = "MIT"
```

---

## 1. Executive Summary & Core Design Philosophy

**PlotSmith** is a 100% client-side, browser-based interactive visual studio for crafting publication-ready **Matplotlib** figures while keeping the user's `.py` script clean, standalone, human-readable, and pixel-reproducible in standard local Python.

### Core Architectural Invariants
1. **Zero-Backend Local Execution:** All Python code executes entirely inside the user's browser via WebAssembly (**Pyodide**) running inside a dedicated Web Worker. No user scripts, datasets, or rendered figures are transmitted to any server.
2. **Real Matplotlib as Single Source of Truth:** Every preview, bounding box, legend anchor, tick coordinate, series polyline, and publication export is produced by real `matplotlib` + `numpy` + `pillow` (with on-demand Pyodide packages like `pandas`, `scipy`, `scikit-learn`, `openpyxl`, `pyarrow`).
3. **60 FPS Direct Manipulation + Deterministic Replay:** Pointer dragging/resizing runs at 60 FPS on a lightweight DOM/SVG overlay above the rendered figure image; on drop/commit, an atomic `EditCommand` is appended, compacted, replayed into Matplotlib, and compiled into standalone Python code.
4. **Non-Destructive Fenced Code Synchronization:** Visual edits never rewrite or corrupt the user's original plotting logic. Instead, all overrides compile into a deterministic `# >>> PLOTSMITH:BEGIN ... # <<< PLOTSMITH:END` block spliced automatically before the earliest `savefig()` or `show()` statement via Python AST analysis.
5. **Multi-Session Round-Trip Hydration & Tamper Detection:** Each generated block embeds a synchronous SHA-256 hash of the generated Python code and a Base64-encoded JSON command payload so reopening a saved `.py` script restores every visual edit cleanly—or alerts the user via a Conflict Modal if the fenced block was manually edited outside PlotSmith.
6. **Pixel-Exact Standalone Parity Verification:** A built-in verification engine runs the complete patched `.py` script in a clean Python namespace (with zero studio replay) and computes pixel-level MAE, match percentage, and a visual diff map against the live studio canvas.

---

## 2. Technology Stack & Dependency Manifest

### 2.1 Runtime & Build Dependencies (`package.json`)
- **Package name:** `plotsmith` (`v1.0.0`, `"type": "module"`, MIT License)
- **Framework:** React `^19.0.1`, `react-dom` `^19.0.1`
- **Bundler & Dev Server:** Vite `^8.3.0`, `@vitejs/plugin-react` `^6.1.1`
- **Styling:** Tailwind CSS v4 (`tailwindcss` `^4.3.3`, `@tailwindcss/vite` `^4.3.3`, `autoprefixer` `^10.4.21`)
- **Icons:** `lucide-react` `^0.546.0`
- **TypeScript & Tooling:** `typescript` `^7.0.2`, `esbuild` `^0.25.0`, `tsx` `^4.21.0`, `@types/react` `^19.3.0`, `@types/react-dom` `^19.3.0`, `@types/node` `^22.14.0`
- **Template packages present in `package.json` (unused by PlotSmith's pure-SPA client runtime):** `@google/genai`, `express`, `dotenv`, `@types/express` (PlotSmith requires zero backend routes and zero API keys).

### 2.2 NPM Scripts
```json
{
  "dev": "vite --port=3000 --host=0.0.0.0",
  "build": "vite build",
  "preview": "vite preview --port=3000 --host=0.0.0.0",
  "start": "vite preview --port=3000 --host=0.0.0.0",
  "clean": "rm -rf dist",
  "lint": "tsc --noEmit"
}
```

### 2.3 Vite & TypeScript Configuration
- **`vite.config.ts`:**
  - Plugins: `react()`, `tailwindcss()`, and a `copy-unbundled-src-assets` build hook.
  - `optimizeDeps.include`: `['react', 'react-dom', 'react-dom/client', 'lucide-react']` + `resolve.dedupe: ['react', 'react-dom']` to prevent duplicate React instances when HMR is disabled.
  - `server`: respects `DISABLE_HMR === 'true'` (`hmr: false`, `watch: null`), and sets `allowedHosts: true as const`.
  - `preview`: sets `allowedHosts: true as const` so deployed/proxied hostnames (e.g., `*.ai.studio`) are never blocked by Vite preview host checks.
- **`tsconfig.json`:** `target: "ES2022"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `isolatedModules: true`, `noEmit: true`, `exclude: ["dist"]`.

### 2.4 In-Browser Python Runtime (Pyodide CDN Failover)
Loaded dynamically inside `src/worker/pyodideWorker.ts` via ES module import (`/* @vite-ignore */`):
1. `https://cdn.jsdelivr.net/pyodide/v0.27.5/full/` (primary)
2. `https://cdn.jsdelivr.net/pyodide/v0.27.0/full/` (fallback 1)
3. `https://cdn.jsdelivr.net/pyodide/v0.26.4/full/` (fallback 2)

Preloaded core packages: `['numpy', 'matplotlib', 'pillow']`.
On-demand auto-loaded packages via `pyodide.loadPackagesFromImports(script)` (e.g., `pandas`, `scipy`, `scikit-learn`) plus proactive loading of `openpyxl` when `.read_excel(` is detected and `pyarrow` when `.read_parquet(` is detected.

---

## 3. Complete Repository & Module Map

Total source size: ~16,100 lines across 21 TypeScript/TSX modules + static configuration.

```text
/
├── index.html                           # HTML shell, Google Fonts (Plus Jakarta Sans, IBM Plex Sans, JetBrains Mono), SEO/OG meta
├── package.json                         # Dependencies, scripts, author/license metadata
├── tsconfig.json                        # Strict ES2022 + bundler TypeScript configuration
├── vite.config.ts                       # Vite 8 + React + Tailwind v4 + allowedHosts config
├── LICENSE                              # MIT License (Copyright 2026 Ajay Khanna)
├── README.md                            # User guide, local run instructions, developer details
├── PLOTSMITH_ARCHITECTURE_IMPLEMENTATION_SPEC.md  # This specification
├── metadata.json                        # Host workspace metadata
├── public/
│   └── favicon.ico                      # App favicon
└── src/
    ├── main.tsx                         # React 19 StrictMode root mount
    ├── index.css                        # Tailwind v4 @import, @theme font tokens, .stage-mat dot grid, .studio-slider, scrollbars
    ├── App.tsx                  (1087L) # Top-level studio orchestrator, undo/redo + coalescing, worker lifecycle, shortcuts, modals
    ├── core/
    │   ├── types.ts              (590L) # Complete SceneGraph, Figure/Axes/Legend/Series/Marker models & 22 EditCommand types
    │   ├── compactor.ts          (360L) # Deterministic last-write-wins folding, cancellation, baseline no-op pruning & canonical sort
    │   ├── codegen.ts           (1415L) # Synchronous SHA-256, fenced block emitter/parser/sanitizer, splicer & unified line diff
    │   ├── fixtures.ts           (393L) # Default script (multi_panel_custom_legend.py), 5 synthetic examples, localStorage v2 store
    │   ├── presets.ts            (150L) # Colorblind-safe palettes, 10 colormaps, 5 vision matrices, 14 MathText symbols
    │   └── dataFileStore.ts       (90L) # IndexedDB persistence (plotsmith_workspace_files_v2) for uploaded local datasets
    ├── worker/
    │   ├── pyodideClient.ts      (197L) # Main-thread RPC client with single-flight latest-wins coalescing for applyCommands
    │   ├── pyodideWorker.ts      (305L) # Web Worker host with strict FIFO queue, back-to-back apply coalescing, Pyodide boot
    │   └── pythonRuntime.ts     (2178L) # Embedded Python engine: AST locator, exec harness, command replay, introspector, export, parity
    └── components/
        ├── TopBar.tsx             (90L) # 3-zone header: PlotSmith wordmark, navigation (Scripts, Data Files, Auto-Label, Verify Parity, Shortcuts), Export CTA
        ├── ToolRail.tsx          (171L) # Left vertical tool rail (V/T/A/K/R, Auto-Label, Undo/Redo/Reset, Save, Code Drawer toggle)
        ├── CanvasStage.tsx      (2754L) # Interactive figure canvas: 5-tier hit-testing, 60 FPS drag/resize/snap, inline text editor, tick/refline tools, CVD filters
        ├── InspectorPanel.tsx   (2785L) # Context-sensitive right inspector (Figure Layout, Titles, Legends [Axes & Figure], Axes, Ticks, Added/Script Text, Annotations)
        ├── SeriesInspector.tsx   (807L) # Per-axes and figure-wide plot series styling, palette application, hide/delete/restore
        ├── PublicationControls.tsx(1124L)# MathTextBar, FigureDimensionsSection (in/cm/mm), FigureFontSection, MultiSubplotSyncControls, TwinAxisBanner, ColorbarMappableSection, ReferenceMarker UI
        ├── ColorInput.tsx         (92L) # Debounced native <input type="color"> (160ms trailing debounce + immediate blur flush)
        ├── CodeDrawer.tsx        (220L) # Bottom collapsible drawer: Generated Block, editable Full Script + Run, Unified Diff, Copy/Save/Download
        ├── ScriptLibraryDrawer.tsx(137L)# Left slide-over drawer: built-in & uploaded .py scripts, Upload .py, New blank script, Delete
        ├── DataFilesDrawer.tsx   (442L) # Left slide-over drawer: upload/mount CSV/TSV/NPY/NPZ/JSON/Parquet/Excel, copy snippet, starter plot generator
        └── StudioModals.tsx      (721L) # ExportModal, ParityModal, AutoLabelModal, ConflictModal, ShortcutsModal
```

---

## 4. Data Model & Command Architecture (`src/core/types.ts`)

### 4.1 Target Addressing (`ArtistTarget`)
Every interactive element on the figure is addressed deterministically by:
```ts
export type ArtistKind =
  | 'figure' | 'suptitle' | 'axes' | 'title' | 'xlabel' | 'ylabel'
  | 'legend' | 'xticks' | 'yticks' | 'series' | 'script_text'
  | 'added_text' | 'added_annotation' | 'reference_marker';

export interface ArtistTarget {
  figIndex: number;
  axesIndex: number | null; // null = figure-level (figure, suptitle, fig.legend, fig.texts, fig added_text)
  kind: ArtistKind;
  elementId?: string;       // e.g. "fig_legend_0", "line_0", "bar_0", "stext_1", "tag_...", "ref_..."
}
```
Canonical identity key: `targetKey(t) = "${t.figIndex}:${t.axesIndex ?? 'fig'}:${t.kind}:${t.elementId ?? ''}"`.

### 4.2 Scene Graph (`SceneGraph`)
Returned by Pyodide after every script load or command replay:
- `figures: FigureInfo[]`
  - Dimensions & DPI: `figIndex`, `figNumber`, `widthPx`, `heightPx`, `dpi`, `figsize: [w, h]`, `fontFamily`, `layoutEngine`, `margins: MarginsInfo`
  - Preview: `imageBase64` (PNG encoded from Agg buffer, capped at 1600px max dimension for fast interactive refresh while preserving exact aspect ratio so all normalized `[0..1]` overlay coordinates map 1:1)
  - Figure-level artists: `suptitle: TextArtistInfo`, `figureLegends?: FigureLegendInfo[]`, `scriptTexts: ScriptTextInfo[]`, `addedTexts: AddedTextInfo[]`
  - Subplots: `axes: AxesInfo[]` (ordered recursively including nested `child_axes` / `inset_axes`)
    - `axesIndex`, `role: 'PRIMARY' | 'COLORBAR' | 'TWIN' | 'INSET'`, `visible`, `bbox: NormRect` (top-left origin `[0..1]`), `posBounds: [left, bottom, w, h]` (Matplotlib bottom-left figure fraction), `xlim`, `ylim`, `xscale`, `yscale`, `xIsDate`, `yIsDate`, `pairedAxesIndex`
    - Artists: `title`, `xlabel`, `ylabel`, `legend: LegendInfo`, `xticks: AxisTickInfo`, `yticks: AxisTickInfo`, `spinesGrid: SpinesGridInfo`, `series: SeriesInfo[]` (with `polylines` for precise line hit-testing and `barRects` for bar hit-testing), `scriptTexts`, `addedTexts`, `addedAnnotations`, `referenceMarkers`, `mappable: MappableInfo | null`
- `recordedExports: RecordedExport[]` (captured from original script's `savefig()` calls)
- `insertionLine: number`, `insertionIndent: string`, `stdout: string`

### 4.3 Complete Atomic `EditCommand` Catalog (22 Commands)
| # | Command `type` | Scope | Purpose |
|---|---|---|---|
| 1 | `SetFigureSize` | Figure | Set `widthInches`, `heightInches` via `fig.set_size_inches(..., forward=True)` |
| 2 | `SetMargins` | Figure | Clear layout engine if needed and apply `fig.subplots_adjust(left, right, top, bottom, wspace, hspace)` |
| 3 | `SetFontFamily` | Figure | Set global font family (`sans-serif`, `serif`, `monospace`) across all text artists in the figure |
| 4 | `SetText` | Figure / Axes | Edit `suptitle`, `title`, `xlabel`, or `ylabel` (`text`, `fontsize`, `fontweight`, `color`, `pad`) |
| 5 | `MoveAxes` | Axes / Inset / Colorbar | Detach layout engine & locator, apply `ax.set_position([x, y, w, h])` |
| 6 | `RemoveAxes` | Axes | Hide/restore subplot via `ax.set_visible(False/True)` |
| 7 | `SetAxisLimits` | Axes | Apply `ax.set_xlim(min, max)` or `ax.set_ylim(min, max)` |
| 8 | `SetTicks` | Axes | Configure `mode` (`auto`/`interval`/`count`/`manual`), `values`, `labels`, `interval`, `count`, `minorTicks`, `rotation`, `fontsize`, `direction` (`in`/`out`/`inout`), with Log Scale Guard |
| 9 | `SetSpinesGrid` | Axes | Toggle `top`/`right`/`bottom`/`left` spines and configure grid (`gridVisible`, `gridLinestyle`, `gridAlpha`) |
| 10 | `StyleSeries` | Series (`line`/`collection`/`bar`/`image`) | Update `color`, `linestyle`, `linewidth`, `marker`, `markersize`, `alpha`, `visible` + sync matching legend handle |
| 11 | `StyleMappable` | Colorbar / Host Axes | Update colormap (`cmap`) and color limits (`vmin`, `vmax`) on `imshow` or scalar `collection` |
| 12 | `DeleteSeries` | Series | Hide plot artist, set `_nolegend_`, and cleanly refresh subplot legend |
| 13 | `EditScriptText` | Figure / Axes | Reposition, edit text, restyle, or hide native `ax.text()` / `fig.text()` boxes (preserving or converting to `transAxes`) |
| 14 | `MoveLegend` | Axes / Figure (`legendIndex`) | Reposition `ax.get_legend()` (`transAxes`) or `fig.legends[legendIndex]` (`transFigure`) via `set_loc` + `set_bbox_to_anchor` |
| 15 | `StyleLegend` | Axes / Figure (`legendIndex`) | Update `ncol`, `frameOn`, `fontsize`, `title`, `visible` (preserving custom handles/labels & moved anchor position) |
| 16 | `UpsertTextTag` | Figure / Axes | Add or move/edit studio text tag / panel label (`x`, `y`, `coordSpace`, `fontsize`, `fontweight`, `color`, `ha`, `va`, `bboxEnabled`, `bboxColor`) |
| 17 | `DeleteTextTag` | Figure / Axes | Cancel a studio-created `UpsertTextTag` by `elementId` |
| 18 | `UpsertRefMarker` | Axes | Add/move/style `axvline`, `axhline`, `axvspan`, `axhspan` (`value`, `valueEnd`, `color`, `linestyle`, `linewidth`, `alpha`, `label`, `labelPos`) |
| 19 | `DeleteRefMarker` | Axes | Cancel a studio-created `UpsertRefMarker` by `elementId` |
| 20 | `UpsertAnnotation` | Axes | Add/move/style two-point arrow callout (`text`, `xy`, `xytext`, `fontsize`, `color`, `arrowStyle`, `arrowColor`, `bboxEnabled`) |
| 21 | `DeleteAnnotation` | Axes | Cancel a studio-created `UpsertAnnotation` by `elementId` |
| 22 | `SetManagedSavefig` | Figure | Optional managed `fig.savefig(...)` statement appended inside the fenced block (`filename`, `format`, `dpi`, `bboxInches`, `padInches`, `transparent`) |

---

## 5. Deterministic Compactor & Fenced Code Sync

### 5.1 Compactor Pipeline (`src/core/compactor.ts`)
`compactCommands(commands, baselineFigures)` transforms the raw undo stack into a minimal, canonical command list:
1. **Last-Write-Wins Folding:** Deduplicates repeated edits to the same `(type, targetKey)` (plus axis suffix for `SetAxisLimits`/`SetTicks`, and dedicated keys for `StyleMappable`, `SetFigureSize`, `SetFontFamily`, `SetManagedSavefig`).
2. **Creation-Deletion Cancellation:** `DeleteTextTag`, `DeleteAnnotation`, and `DeleteRefMarker` remove the matching `Upsert*` entry completely so deleted elements leave zero trace in generated code.
3. **Baseline No-Op Pruning:** Compares commands (`SetFigureSize`, `SetMargins`, `SetText`, `SetAxisLimits`, `SetSpinesGrid`, `StyleSeries`, `MoveAxes`, `EditScriptText`, `DeleteSeries`, `RemoveAxes`) against `baselineFigures` and drops any edit that matches the original script within floating-point tolerance.
4. **Dead-Edit Pruning:** Drops edits targeting axes marked `RemoveAxes` or series marked `DeleteSeries`.
5. **Canonical Deterministic Ordering:**
   - Sorted by `figIndex`, then figure-level pre-axes (`SetFigureSize` [5], `SetMargins` [10], `suptitle` [15]), then per-axes (`axesIndex` ascending: `MoveAxes` [25] → `SetAxisLimits` [30] → `SetTicks` [40] → `SetSpinesGrid` [50] → `StyleSeries` [52] → `StyleMappable` [53] → `DeleteSeries` [54] → `SetText` [55] → `EditScriptText` [58] → `MoveLegend` [60] → `StyleLegend` [65] → `UpsertTextTag` [70] → `UpsertRefMarker` [75] → `UpsertAnnotation` [80] → `RemoveAxes` [88]), then figure-level post-axes (`MoveLegend`, `StyleLegend`, `UpsertTextTag`, `SetFontFamily` [90]), and finally `SetManagedSavefig` [95].

### 5.2 Fenced Block Format & Hydration (`src/core/codegen.ts`)
- **Markers:** `# >>> PLOTSMITH:BEGIN` and `# <<< PLOTSMITH:END` (parser remains backward-compatible with legacy `BYMATPLOT` and `MPLSTUDIO` markers).
- **Header Metadata Comments:**
  - `# @plotsmith:hash sha256:<64-hex>` — computed synchronously by pure-JS `sha256Hex()` over the normalized generated Python body.
  - `# @plotsmith:state <base64-utf8-json>` — serialized compacted command array for instant session re-hydration.
- **Standalone Python Emission:**
  - Imports `matplotlib.pyplot as _bymp_plt` and `matplotlib.ticker as _bymp_ticker` only when needed; never modifies user variables; accesses figures via `_bymp_figs = [_bymp_plt.figure(_n) for _n in _bymp_plt.get_fignums()]` and nested axes via an inline recursive `_bymp_collect_axes()` helper so `inset_axes` indices match Pyodide 1:1.
  - All string literals pass through `JSON.stringify`, numbers through finite rounding (`pyNum`), and indices through bounded integer clamping (`pyInt`).
- **Security Sanitization on Hydration (`parseFencedBlock`):**
  - Decodes Base64 state, validates every command against strict type guards and enum allowlists (`VALID_TARGET_KINDS`, `VALID_SERIES_KINDS`, `VALID_FONT_FAMILIES`, `VALID_REF_KINDS`, `VALID_LINE_STYLES`, `VALID_MARKERS`, etc.), caps array length at 500 commands, and detects manual edits by comparing `storedHash` vs. `sha256Hex(body)` (triggering `ConflictModal` if mismatched).
- **Splicing (`spliceFencedBlock`):** Inserts at the AST-detected `insertionLine` (1-indexed) with exact `insertionIndent` preservation (including inside `if __name__ == "__main__":` or helper functions).
- **Diffing (`computeUnifiedDiff`):** LCS-based line diff with context collapsing for the Code Drawer's **Diff** tab.

---

## 6. Web Worker & Pyodide Python Runtime (`src/worker/`)

### 6.1 Main-Thread RPC Client (`src/worker/pyodideClient.ts`)
- Manages a single module Web Worker (`new Worker(new URL('./pyodideWorker.ts', import.meta.url), { type: 'module' })`).
- **Methods:** `init()`, `mountDataFile(name, buffer)` (uses `Transferable` `[buffer]` for zero-copy transfer), `removeDataFile(name)`, `loadScript(baseScript, commands, scriptName)`, `applyCommands(commands)`, `exportFigure(figIndex, options)`, `verifyParity(figIndex, patchedScript, commands)`.
- **Single-Flight Latest-Wins Coalescing for `applyCommands`:**
  - At most **1** `applyCommands` request is ever in flight to the worker.
  - Any rapid burst of edits (e.g., color wheel drags or slider moves) replaces `queuedApply.commands` and appends callers to `queuedApply.waiters`. When the active render completes, a single follow-up render runs for the latest state and resolves all waiting promises—preventing backlog pileups and ensuring `isRendering` always clears.
  - Calling `loadScript()` automatically cancels any queued stale `applyCommands` from the previous script.

### 6.2 Worker Host (`src/worker/pyodideWorker.ts`)
- **Strict FIFO Execution Queue (`requestQueue` + `pumpQueue`):** Eliminates concurrent `py.runPythonAsync` re-entrancy and shared-global corruption (`_bymp_arg_cmds`).
- **Back-to-Back Coalescing:** If consecutive `applyCommands` messages sit at the tail of `requestQueue`, their payloads merge and all coalesced request IDs receive the single final rendered result.
- **Data File Mounting:** `sanitizeDataFileName()` strips directory traversal and control characters before writing bytes into `py.FS` at `${os.getcwd()}/${safeName}` and registering with `bymp_register_data_file`.

### 6.3 Embedded Python Engine (`src/worker/pythonRuntime.ts`)
Configured with `matplotlib.use("Agg")` and persistent `_BYMP_SESSION` state dictionary.
- **AST Insertion Locator (`find_insertion_point`):** Parses user Python with `ast.parse`, locates the earliest `savefig()` or `show()` call (descending into `if __name__ == "__main__":` blocks when top-level output isn't found), and returns `(line_no, indent)`.
- **Deterministic Execution Harness (`_exec_script_harness`):**
  - Resets `matplotlib.rcdefaults()`, sets crisp white figure/axes facecolor defaults, and restores snapshotted `random` and `numpy.random` RNG states so random synthetic scripts produce identical data on every replay.
  - Monkey-patches (and cleanly restores in `finally:`):
    - `plt.show` → no-op
    - `plt.close` → no-op (keeps figures alive even when scripts call `plt.close(fig)` after `savefig()`, as in the default script)
    - `plt.savefig` & `Figure.savefig` → records export metadata (`filename`, `format`, `dpi`, `bboxInches`, `transparent`) without writing files
    - `sys.argv` → `[script_path]` (enables scripts using `argparse` defaults)
    - `os.path.exists`, `os.path.isfile`, `builtins.open`, `io.open`, `np.load`, `np.loadtxt`, `np.genfromtxt`, `pathlib.Path.{exists,is_file,open}` → transparent fallback resolution by basename (exact or case-insensitive) to mounted workspace data files so nested relative paths like `../data/file.npz` work out of the box.
- **Memory Management (`_close_session_figures`):** Explicitly closes every figure in `_BYMP_SESSION["figures"]`, calls `plt.close("all")`, clears references, and runs `gc.collect()` before every fresh script execution to prevent Matplotlib reference-cycle leaks in WASM linear memory.
- **In-Place Fast Path (`_can_fast_apply_style`):** In `bymp_apply_commands`, when the command delta consists solely of additive or same-target `StyleSeries` visual changes with no subsequent overriding commands, applies ONLY the delta `StyleSeries` commands directly onto live figures without re-executing the user script. Any Undo, Reset, deletion, layout change, or structural edit triggers a full clean deterministic replay.
- **Scene Introspector (`_introspect_figures`):**
  - Calls `fig.canvas.draw()` **once** (no duplicate `fig.savefig()` draw).
  - Extracts preview PNG directly from `fig.canvas.buffer_rgba()` via `PIL.Image`, downscaling smoothly with `BILINEAR` only if `max(w, h) > 1600`, and saving with `compress_level=1`.
  - Classifies axes (`PRIMARY`, `COLORBAR`, `TWIN`, `INSET`) via `_classify_axes` and pairs co-located `PRIMARY` ↔ `TWIN` axes.
  - Extracts both subplot legends (`ax.get_legend()`) and figure-level legends (`fig.legends`), computing `borderaxespad`-compensated `lower left` anchors so dragging lands pixel-exact with zero jump/drift.
  - Extracts series polylines (downsampled to <=120 screen points for sub-millisecond hover/hit-testing), bar patch bounding rects, mappable metadata (`cmap`, `vmin`, `vmax`, `colorbarAxesIndex`), script text boxes, studio tags, annotations, reference markers, and ticks (including date-axis detection via `matplotlib.dates`).
- **High-DPI Export (`bymp_export_figure`):** Exports live `figures[fig_index]` directly at full requested DPI (`72–1200`) to `pdf`, `svg`, `eps`, `png`, or `tiff` with configurable `bbox_inches`, `pad_inches`, and `transparent`.
- **Parity Verifier (`bymp_verify_parity`):** Captures the live studio RGBA buffer, executes the complete standalone patched script in a clean namespace, computes MAE, max pixel delta, match percentage (`delta <= 1`), and generates a faded-grayscale + crimson-highlight diff PNG.

---

## 7. Built-In Fixtures, Presets & Local Storage

### 7.1 Default Script & Built-In Examples (`src/core/fixtures.ts`)
- **Storage Key:** `localStorage` key `'plotsmith_workspace_scripts_v2'` (automatically cleans up legacy `'bymatplot_workspace_scripts_v1'`).
- **Default Script (index 0, loaded automatically on boot):** `multi_panel_custom_legend.py` — a self-contained `figsize=(11, 7), dpi=300` 2×2 `GridSpec` figure featuring:
  - Top-left (`ax1`): Oscillatory `sin`/`cos` line comparison
  - Top-right (`ax2`): 4-model accuracy bar chart with threshold `axhline(0.90)` and custom `Patch`/`Line2D` subplot legend
  - Bottom spanning (`ax3`): Damped trajectory with `fill_between` uncertainty band
  - Figure-level `fig.legend(...)` positioned at `(0.5, 0.95)` + `fig.suptitle(...)` + `plt.savefig(...)` + `plt.close(fig)`
- **Additional Built-In Synthetic Examples (zero external data dependencies):**
  1. `catalyst_kinetics_inset.py` — Main line plot + nested `ax.inset_axes()` bar chart
  2. `thermal_response_2x2.py` — 2×2 grid with `imshow` heatmap + `colorbar`, error bars, and grouped bars
  3. `damped_resonance_decay.py` — Envelope fill + scatter + `fig.savefig()` before `plt.show()`
  4. `bode_constrained_log.py` — Log-frequency Bode plot with `layout="constrained"` (demonstrates Log Scale Guard & layout engine protection)
  5. `multi_figure_battery_suite.py` — Two independent figures (`num=1`, `num=2`) demonstrating multi-figure switching
- **`BLANK_TEMPLATE_SCRIPT`:** Minimal `sin`/`cos` starter template for creating new scripts.

### 7.2 Local Dataset Storage (`src/core/dataFileStore.ts`)
- **IndexedDB Database:** `'plotsmith_workspace_files_v2'`, object store `'files'` (`keyPath: 'name'`), automatically deletes legacy `'bymatplot_workspace_files_v1'`.
- Stores uploaded datasets (`.csv`, `.tsv`, `.txt`, `.dat`, `.json`, `.npy`, `.npz`, `.parquet`, `.xlsx`, `.xls`) as `ArrayBuffer` records locally in the browser and auto-remounts them into Pyodide on page reload.
- `DataFilesDrawer.tsx` provides drag-and-drop upload, copyable Python loader snippets, and an automatic starter-plot generator (`buildStarterScriptForDataFile`, using safe `allow_pickle=False` for `.npy`/`.npz` files).

### 7.3 Scientific Presets (`src/core/presets.ts`)
- **Colorblind-Safe Palettes (`COLORBLIND_PALETTES`):** `Okabe-Ito`, `Paul Tol`, `Viridis`, `Cividis`, `Journal Lab`, `Monochrome` — applicable per subplot or across the entire figure via `buildFigurePaletteCommands()`.
- **Colormaps (`COLORMAP_OPTIONS`):** `viridis`, `cividis`, `plasma`, `inferno`, `magma`, `coolwarm`, `RdBu_r`, `Spectral_r`, `gray`, `turbo`.
- **Live Color Vision Simulation (`VISION_MODES`):** SVG `<feColorMatrix>` filters applied strictly to the preview image (never mutating exported files): `Normal`, `Deuteranopia`, `Protanopia`, `Tritanopia`, `Grayscale`.
- **LaTeX / MathText Quick Helper (`MATHTEXT_SYMBOLS`):** `α`, `β`, `γ`, `Δ`, `λ`, `μ`, `σ`, `±`, `°`, `Å`, `cm⁻¹` (`cm$^{-1}$`), `×10ⁿ` (`$\times 10^{n}$`), `x²` (`$^{2}$`), `x₀` (`$_{0}$`).

---

## 8. UI Design System & Component Reference

### 8.1 Visual Language (`index.html`, `src/index.css`)
- **Typography:** Display headings in `Plus Jakarta Sans`, UI controls in `IBM Plex Sans`, numeric readouts (`tabular-nums`) and code in `JetBrains Mono`.
- **Palette:** Clean technical light studio — white panels (`#FFFFFF`), slate borders (`#E2E8F0`), drafting-mat canvas stage (`#F8FAFC` with radial dot grid `.stage-mat`), crisp cobalt primary accent (`#2563EB`), slate-900 ink (`#0F172A`).
- **Workbench Layout (5-Zone Shell in `src/App.tsx`):**
  1. **TopBar (`h-12`):** Brand wordmark | `Scripts`, `Data Files (N)`, `Auto-Label`, `Verify Parity`, `Shortcuts` | `Export Figure` primary CTA.
  2. **ToolRail (`w-13`):** Mode buttons (`Select V`, `Text T`, `Annotate A`, `Ticks K`, `Reference Line R`), `Auto-Label`, `Undo`/`Redo`/`Reset`, `Save`, `Code Drawer` toggle.
  3. **CanvasStage (`flex-1`):** Workspace sub-header (script name, figure inches, DPI, edit count, live `Updating…`/package status, multi-figure switcher, live Vision Preview selector, zoom controls `50%–250%` + Fit, Reset) + interactive SVG/DOM figure stage.
  4. **InspectorPanel (`w-80`):** Hierarchical scene jump dropdown (`Figure N` + every `Axes i · ROLE`) + context sub-tabs + specialized property editors.
  5. **CodeDrawer (`h-56` collapsible):** `Generated Block (N)`, editable `Full Script` with `Run Script`, `Diff`, `Copy`, `Save`, and `.py` Download.

### 8.2 State Orchestration & History (`src/App.tsx`)
- **`undoStackRef` + Rapid Edit Coalescing:** Synchronizes `undoStack` with a ref to eliminate stale closures during fast input events, and coalesces consecutive edits within `1200ms` targeting the same `(type, target)` (`StyleSeries`, `StyleLegend`, `StyleMappable`, `SetText`, `EditScriptText`, `UpsertTextTag`, `UpsertAnnotation`, `UpsertRefMarker`) into a single Undo entry.
- **`renderSeqRef` Stale-Response Guard:** Increments on every `loadScript` or `replayCommands` call so out-of-order responses never overwrite newer state.
- **Global Keyboard Shortcuts:**
  - `V` Select & Move · `T` Add Text · `A` Arrow Annotation · `K` Interactive Ticks · `R` Reference Lines/Spans
  - `Delete` / `Backspace` Delete selected studio tag, annotation, reference marker, plot series, or subplot
  - `Ctrl/Cmd + Z` Undo · `Ctrl/Cmd + Y` / `Ctrl/Cmd + Shift + Z` Redo · `Ctrl/Cmd + S` Save · `Ctrl/Cmd + E` Export · `Ctrl/Cmd + L` Auto-Label

### 8.3 Interactive Canvas Engine (`src/components/CanvasStage.tsx`)
- **5-Tier Hit-Testing (`findHit`):**
  1. `high` priority: Annotations (`tip` & `text` handles), studio text tags, native script text boxes, **figure-level legends (`fig.legends`)**, subplot legends (`ax.legend`), draggable reference lines/spans, non-empty suptitle/title/xlabel/ylabel, tick strips.
  2. `precise` series hit: Point-to-segment distance against plotted line `polylines` and exact hit against `barRects`.
  3. `empty_label` zones: Clickable/double-clickable drop zones to add missing Figure Title (`suptitle`), Subplot Title, X-Label, or Y-Label.
  4. `area` series hit: Interior hit on filled `collection` (`fill_between`, scatter) and `image` (`imshow`) artists.
  5. `axes` frame hit: Subplot / inset / colorbar frames (with 4 corner resize handles when selected).
- **60 FPS Direct Manipulation:**
  - Draggable artists: Subplots/insets/colorbars (move + 4-corner resize with magnetic alignment guides to neighbor edges & centers; hold `Alt` to bypass snapping), subplot legends (`transAxes`), figure legends (`transFigure`), native script text boxes, studio text tags, arrow annotation tips & labels, and reference lines/spans (dragged smoothly in data coordinates!).
  - Live floating coordinate HUD shows exact coordinates and snap state during drags.
- **Inline Editing:** Double-clicking any title, suptitle, axis label, script text box, or studio tag opens a floating inline text editor with the embedded `MathTextBar` symbol bar (`Enter` commits, `Escape` cancels).
- **Tool Modes:**
  - `T` (Text): Click anywhere on figure or subplot to drop a new editable text tag.
  - `A` (Annotate): Two-click workflow (click 1 = arrow tip in data coords, click 2 = text box position).
  - `K` (Tick Editor): Click along X/Y axis spine to insert a custom tick; `Alt+Click` an existing tick mark to remove it.
  - `R` (Reference Markers): Mode bar lets user choose `axvline`, `axhline`, `axvspan`, or `axhspan` and click inside any subplot to place a draggable marker.
- **Drag-and-Drop Ingestion:** Dropping `.py` scripts and/or data files onto the canvas mounts data files first, then runs the dropped `.py` script automatically.

### 8.4 Inspector & Precision Controls
- **`ColorInput.tsx`:** Reusable debounced `<input type="color">` wrapper (`debounceMs = 160ms`, immediate 60 FPS local preview callback `onPreviewChange`, guaranteed flush on `onBlur`) used across `SeriesInspector`, `InspectorPanel` (`ColorPickerRow`), and `PublicationControls` (`ReferenceMarkerInspector`).
- **`InspectorPanel.tsx`:**
  - **Figure Level (`Layout | Titles | Plots | Legend`):** `FigureDimensionsSection` (width × height in `in`/`cm`/`mm` with aspect-ratio lock), `FigureFontSection`, Margin/Spacing sliders (`left`, `right`, `top`, `bottom`, `wspace`, `hspace`), active/removed subplot manager, quick Figure/Subplot Title editor, Figure-wide Series Overview, and Figure Legend inspector (`transFigure` presets: Top/Bottom Center, 4 corners, Anchor X/Y, `ncol`, fontsize, title, frame, visibility).
  - **Axes Level (`Axes | Plots | Text | Legend | Ticks`):** `TwinAxisBanner` (one-click switch between paired `PRIMARY` ↔ `TWIN` axes), `ColorbarMappableSection` (one-click colorbar side presets Right/Left/Top/Bottom + colormap gallery + `vmin`/`vmax` bounds), Axis Position & Size (`x`, `y`, `w`, `h`), X/Y Limits with Reset, Spines & Grid toggles, `MultiSubplotSyncControls` ("Apply to All Panels" for spines, grid, ticks, font, or shared xlim/ylim), `ReferenceMarkerListSection`, Subplot Legend inspector (`transAxes`), and Ticks inspector (`auto`/`interval`/`count`/`manual`, rotation, fontsize, tick direction, minor ticks, Log Scale Guard).
  - **Element Inspectors:** `SeriesInspector` (line/bar/collection/image styling, swatches, line styles, markers, opacity, visibility, delete/restore, one-click colorblind palettes), `TextArtistInspector` (with `MathTextBar`), `ScriptTextInspector`, `AddedTextInspector`, `AnnotationInspector`, `ReferenceMarkerInspector`.
- **`StudioModals.tsx`:**
  - `ExportModal`: Format (`PDF`, `SVG`, `EPS`, `PNG`, `TIFF`), DPI (`150`/`300`/`600`/custom), `bbox_inches`, `pad_inches`, transparent background, and optional "Sync savefig() to script".
  - `ParityModal`: Runs `verifyParity`, displays PASS/FAIL badge, MAE, match %, and side-by-side Live Studio / Standalone Script / Pixel Diff views.
  - `AutoLabelModal`: Batch-labels all visible `PRIMARY` subplots (`(a)`, `a`, `(A)`, `A`, placement `inside-tl` / `outside-tl` / `inside-tr`, font size, bold), automatically skipping `COLORBAR` and `INSET` axes.
  - `ConflictModal`: Shown when reopening a `.py` script whose fenced block SHA-256 hash no longer matches; lets user choose **Keep Manual Code** (treat block as immutable baseline) or **Re-hydrate Studio Commands**.
  - `ShortcutsModal`: Complete keyboard & mouse interaction reference.

---

## 9. Security, Privacy & Performance Guarantees

- **100% Local Data Privacy:** Zero network uploads; datasets live strictly in browser RAM (`py.FS`) and local IndexedDB (`plotsmith_workspace_files_v2`). Scripts live in local `localStorage` (`plotsmith_workspace_scripts_v2`). The only external network requests are CDN fetches for Google Fonts and the static Pyodide WebAssembly distribution.
- **Input & Codegen Safety:** No `eval()`, no `dangerouslySetInnerHTML`, no `window.alert`/`window.open`. All hydrated command fields are strictly schema-validated against allowlists; all generated Python strings use JSON escaping (`pyStr`) and bounded numeric formatting (`pyNum`/`pyInt`); uploaded filenames are stripped of path traversal and control bytes; NumPy starter templates enforce `allow_pickle=False`.
- **Responsiveness & Memory Stability:** Debounced color inputs (`160ms`), single-flight client coalescing, strict FIFO worker serialization, fast in-place `StyleSeries` updates, single-pass Pillow preview encoding (`<=1600px`, `compress_level=1`), and explicit `plt.close()` + `gc.collect()` prevent worker hangs and WASM memory creep across extended editing sessions.

---

## 10. Reproduction & Verification Commands

To build, verify, and run PlotSmith locally from a clean checkout:

```bash
# 1. Install dependencies
npm install

# 2. Strict TypeScript verification (zero unused locals/params)
npx tsc --noEmit --strict --noUnusedLocals --noUnusedParameters

# 3. Verify embedded Python runtime syntax (extract PYTHON_RUNTIME_SOURCE and py_compile)
node -e '
const fs = require("fs");
const rt = fs.readFileSync("src/worker/pythonRuntime.ts", "utf8");
const m = rt.match(/export const PYTHON_RUNTIME_SOURCE = `([\s\S]*?)`;/);
if (!m) process.exit(1);
fs.writeFileSync("/tmp/plotsmith_rt.py", m[1].replace(/\\\\/g, "\\").replace(/\\`/g, "`").replace(/\\\$/g, "$"));
' && python3 -m py_compile /tmp/plotsmith_rt.py && rm -f /tmp/plotsmith_rt.py

# 4. Production build & local preview on port 3000
npm run build
npm run preview
```
