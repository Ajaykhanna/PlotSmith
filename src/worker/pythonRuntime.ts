/**
 * Self-contained Python runtime executed inside the Pyodide Web Worker.
 * Implements:
 * - AST-based earliest-output (savefig/show) insertion locator
 * - Deterministic RNG snapshot for reproducible baseline replays
 * - Monkey-patched plt.show / savefig capture harness
 * - Full EditCommand replay engine matching codegen.ts 1:1
 * - Scene Graph Introspector (PRIMARY/COLORBAR/TWIN/INSET + exact normalized bboxes)
 * - High-DPI multi-format export (PDF, SVG, EPS, PNG, TIFF)
 * - Isolated standalone-script pixel-exact parity verifier (MAE + diff map)
 */
export const PYTHON_RUNTIME_SOURCE = `
__developer__ = "Ajay Khanna + Neon (High)"
__place__ = "California"
__date__ = "Dec.16.2026"
__license__ = "MIT"

import ast
import base64
import builtins
import contextlib
import gc
import io
import json
import math
import os
import pathlib
import random
import sys
import traceback

import matplotlib
matplotlib.use("Agg")
import matplotlib.colors as mcolors
import matplotlib.container as mcontainer
import matplotlib.dates as mdates
import matplotlib.figure as mfigure
import matplotlib.pyplot as plt
import matplotlib.text as mtext
import matplotlib.ticker as mticker
import numpy as np
from PIL import Image

# Persistent worker session state
_BYMP_SESSION = {
    "base_script": "",
    "script_name": "user_script.py",
    "mounted_files": {},
    "rng_py": None,
    "rng_np": None,
    "figures": [],
    "applied_commands": None,
    "recorded_exports": [],
    "insertion_line": 1,
    "insertion_indent": "",
    "stdout": "",
}


def _close_session_figures():
    prev_figs = _BYMP_SESSION.get("figures") or []
    for _f in prev_figs:
        try:
            plt.close(_f)
        except Exception:
            pass
    _BYMP_SESSION["figures"] = []
    _BYMP_SESSION["applied_commands"] = None
    try:
        plt.close("all")
    except Exception:
        pass
    gc.collect()


def bymp_register_data_file(name, full_path):
    _BYMP_SESSION["mounted_files"][name] = full_path
    return True


def bymp_unregister_data_file(name):
    _BYMP_SESSION["mounted_files"].pop(name, None)
    return True


def _color_to_hex(col, default="#0F172A"):
    if col is None:
        return default
    try:
        return mcolors.to_hex(col)
    except Exception:
        return default


def _weight_to_simple(w):
    if isinstance(w, (int, float)):
        return "bold" if w >= 600 else "normal"
    s = str(w).lower()
    if s in ("bold", "heavy", "black", "semibold", "demibold", "demi"):
        return "bold"
    return "normal"


def _norm_linestyle(ls):
    mapping = {
        "solid": "-",
        "-": "-",
        "dashed": "--",
        "--": "--",
        "dotted": ":",
        ":": ":",
        "dashdot": "-.",
        "-.": "-.",
        "none": "None",
        "None": "None",
        "": "None",
        " ": "None",
    }
    if isinstance(ls, str):
        return mapping.get(ls, "-")
    return "-"


def _norm_marker(mk):
    if mk is None:
        return ""
    s = str(mk)
    if s in ("", "None", "none", " "):
        return ""
    if s in ("o", "s", "^", "D", "x", "+"):
        return s
    return ""


def _clip_norm_rect(rect, bounds):
    x0 = max(bounds["x"], rect["x"])
    y0 = max(bounds["y"], rect["y"])
    x1 = min(bounds["x"] + bounds["w"], rect["x"] + rect["w"])
    y1 = min(bounds["y"] + bounds["h"], rect["y"] + rect["h"])
    if x1 <= x0 or y1 <= y0:
        return dict(bounds)
    return {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}


def _extract_series(ax, renderer=None, fig_w=1.0, fig_h=1.0, ax_norm=None):
    series = []
    if ax_norm is None:
        ax_norm = {"x": 0.0, "y": 0.0, "w": 1.0, "h": 1.0}
    ax_x0 = ax_norm["x"] - 0.015
    ax_x1 = ax_norm["x"] + ax_norm["w"] + 0.015
    ax_y0 = ax_norm["y"] - 0.015
    ax_y1 = ax_norm["y"] + ax_norm["h"] + 0.015

    # 1. Line2D plots
    for idx, ln in enumerate(ax.get_lines()):
        deleted = bool(getattr(ln, "_bymp_deleted", False))
        orig_lbl = getattr(ln, "_bymp_orig_label", None)
        raw_lbl = str(orig_lbl if orig_lbl is not None else (ln.get_label() or ""))
        # Skip internal errorbar cap lines (zero-length or single-point caps with _child label and '_' marker)
        mk_raw = str(ln.get_marker() or "")
        if not deleted and raw_lbl.startswith("_") and mk_raw in ("_", "|"):
            continue
        disp_lbl = f"Line {idx + 1}" if (not raw_lbl or raw_lbl.startswith("_")) else raw_lbl
        alpha = ln.get_alpha()

        pts = []
        s_bbox = dict(ax_norm)
        if not deleted and fig_w > 0 and fig_h > 0:
            try:
                xy = np.asarray(ln.get_xydata(), dtype=float)
                if xy.ndim == 2 and xy.shape[0] > 0 and xy.shape[1] >= 2:
                    finite_mask = np.isfinite(xy[:, 0]) & np.isfinite(xy[:, 1])
                    xy = xy[finite_mask]
                    n_pts = xy.shape[0]
                    if n_pts > 120:
                        sel = np.linspace(0, n_pts - 1, 120, dtype=int)
                        xy = xy[sel]
                    if xy.shape[0] > 0:
                        disp = ln.get_transform().transform(xy)
                        xs = disp[:, 0] / float(fig_w)
                        ys = 1.0 - (disp[:, 1] / float(fig_h))
                        in_pts = []
                        for px, py in zip(xs, ys):
                            if math.isfinite(px) and math.isfinite(py):
                                cx = max(ax_norm["x"], min(ax_norm["x"] + ax_norm["w"], float(px)))
                                cy = max(ax_norm["y"], min(ax_norm["y"] + ax_norm["h"], float(py)))
                                if ax_x0 <= float(px) <= ax_x1 and ax_y0 <= float(py) <= ax_y1:
                                    in_pts.append([round(cx, 5), round(cy, 5)])
                        if in_pts:
                            pts = in_pts
                            min_x = min(p[0] for p in in_pts)
                            max_x = max(p[0] for p in in_pts)
                            min_y = min(p[1] for p in in_pts)
                            max_y = max(p[1] for p in in_pts)
                            s_bbox = {
                                "x": min_x,
                                "y": min_y,
                                "w": max(0.012, max_x - min_x),
                                "h": max(0.012, max_y - min_y),
                            }
            except Exception:
                pass

        series.append({
            "elementId": f"line:{idx}",
            "seriesKind": "line",
            "artistIndex": idx,
            "label": disp_lbl,
            "color": _color_to_hex(ln.get_color(), "#2563EB"),
            "linestyle": _norm_linestyle(ln.get_linestyle()),
            "linewidth": float(ln.get_linewidth()),
            "marker": _norm_marker(ln.get_marker()),
            "markersize": float(ln.get_markersize()),
            "alpha": float(alpha if alpha is not None else 1.0),
            "visible": bool(ln.get_visible()),
            "deleted": deleted,
            "bbox": s_bbox,
            "points": pts,
        })

    # 2. BarContainer series
    for idx, cont in enumerate(ax.containers):
        if isinstance(cont, mcontainer.BarContainer) and len(cont.patches) > 0:
            deleted = bool(getattr(cont, "_bymp_deleted", False))
            orig_lbl = getattr(cont, "_bymp_orig_label", None)
            raw_lbl = str(orig_lbl if orig_lbl is not None else (cont.get_label() or ""))
            disp_lbl = f"Bars {idx + 1}" if (not raw_lbl or raw_lbl.startswith("_")) else raw_lbl
            p0 = cont.patches[0]
            alpha = p0.get_alpha()

            bar_rects = []
            s_bbox = dict(ax_norm)
            if not deleted and renderer is not None and fig_w > 0 and fig_h > 0:
                try:
                    patches = list(cont.patches)
                    step = max(1, len(patches) // 64)
                    for patch in patches[::step]:
                        bb = patch.get_window_extent(renderer)
                        if bb is not None and bb.width > 0 and bb.height > 0:
                            nr = _bbox_to_norm(bb, fig_w, fig_h)
                            bar_rects.append({
                                "x": round(nr["x"], 5),
                                "y": round(nr["y"], 5),
                                "w": round(nr["w"], 5),
                                "h": round(nr["h"], 5),
                            })
                    if bar_rects:
                        min_x = min(r["x"] for r in bar_rects)
                        min_y = min(r["y"] for r in bar_rects)
                        max_x = max(r["x"] + r["w"] for r in bar_rects)
                        max_y = max(r["y"] + r["h"] for r in bar_rects)
                        s_bbox = {
                            "x": min_x,
                            "y": min_y,
                            "w": max(0.01, max_x - min_x),
                            "h": max(0.01, max_y - min_y),
                        }
                except Exception:
                    pass

            series.append({
                "elementId": f"bar:{idx}",
                "seriesKind": "bar",
                "artistIndex": idx,
                "label": disp_lbl,
                "color": _color_to_hex(p0.get_facecolor(), "#3B82F6"),
                "alpha": float(alpha if alpha is not None else 1.0),
                "visible": bool(p0.get_visible()),
                "deleted": deleted,
                "bbox": s_bbox,
                "rects": bar_rects,
            })

    # 3. Collections (scatter PathCollection, fill_between PolyCollection, hexbin, QuadMesh)
    for idx, col in enumerate(ax.collections):
        deleted = bool(getattr(col, "_bymp_deleted", False))
        orig_lbl = getattr(col, "_bymp_orig_label", None)
        raw_lbl = str(orig_lbl if orig_lbl is not None else (col.get_label() or ""))
        fc = col.get_facecolor()
        ec = col.get_edgecolor()
        if not deleted and raw_lbl.startswith("_") and (fc is None or len(fc) == 0):
            continue
        col_hex = "#2563EB"
        if fc is not None and len(fc) > 0:
            col_hex = _color_to_hex(fc[0], "#2563EB")
        elif ec is not None and len(ec) > 0:
            col_hex = _color_to_hex(ec[0], "#2563EB")
        disp_lbl = f"Series {idx + 1}" if (not raw_lbl or raw_lbl.startswith("_")) else raw_lbl
        alpha = col.get_alpha()

        pts = []
        s_bbox = dict(ax_norm)
        if not deleted and renderer is not None and fig_w > 0 and fig_h > 0:
            try:
                offs = col.get_offsets()
                if offs is not None and len(offs) > 0:
                    offs_arr = np.asarray(offs, dtype=float)
                    if offs_arr.ndim == 2 and offs_arr.shape[1] >= 2:
                        fmask = np.isfinite(offs_arr[:, 0]) & np.isfinite(offs_arr[:, 1])
                        offs_arr = offs_arr[fmask]
                        # Only treat as scatter point cloud if offsets are real (not a single [0, 0] dummy offset)
                        if offs_arr.shape[0] > 1 or (offs_arr.shape[0] == 1 and (offs_arr[0, 0] != 0.0 or offs_arr[0, 1] != 0.0)):
                            if offs_arr.shape[0] > 160:
                                sel = np.linspace(0, offs_arr.shape[0] - 1, 160, dtype=int)
                                offs_arr = offs_arr[sel]
                            otf = col.get_offset_transform()
                            disp = otf.transform(offs_arr)
                            xs = disp[:, 0] / float(fig_w)
                            ys = 1.0 - (disp[:, 1] / float(fig_h))
                            in_pts = []
                            for px, py in zip(xs, ys):
                                if math.isfinite(px) and math.isfinite(py) and ax_x0 <= float(px) <= ax_x1 and ax_y0 <= float(py) <= ax_y1:
                                    in_pts.append([round(float(px), 5), round(float(py), 5)])
                            if in_pts:
                                pts = in_pts
                bb = col.get_window_extent(renderer)
                if bb is not None and bb.width > 0 and bb.height > 0:
                    s_bbox = _clip_norm_rect(_bbox_to_norm(bb, fig_w, fig_h), ax_norm)
            except Exception:
                pass

        series.append({
            "elementId": f"collection:{idx}",
            "seriesKind": "collection",
            "artistIndex": idx,
            "label": disp_lbl,
            "color": col_hex,
            "alpha": float(alpha if alpha is not None else 1.0),
            "visible": bool(col.get_visible()),
            "deleted": deleted,
            "bbox": s_bbox,
            "points": pts if pts else None,
        })

    # 4. AxesImage (imshow heatmaps)
    for idx, img in enumerate(ax.images):
        deleted = bool(getattr(img, "_bymp_deleted", False))
        orig_lbl = getattr(img, "_bymp_orig_label", None)
        raw_lbl = str(orig_lbl if orig_lbl is not None else (img.get_label() or ""))
        disp_lbl = f"Image {idx + 1}" if (not raw_lbl or raw_lbl.startswith("_")) else raw_lbl
        alpha = img.get_alpha()
        s_bbox = dict(ax_norm)
        if not deleted and renderer is not None and fig_w > 0 and fig_h > 0:
            try:
                bb = img.get_window_extent(renderer)
                if bb is not None and bb.width > 0 and bb.height > 0:
                    s_bbox = _clip_norm_rect(_bbox_to_norm(bb, fig_w, fig_h), ax_norm)
            except Exception:
                pass
        series.append({
            "elementId": f"image:{idx}",
            "seriesKind": "image",
            "artistIndex": idx,
            "label": disp_lbl,
            "color": "#64748B",
            "alpha": float(alpha if alpha is not None else 1.0),
            "visible": bool(img.get_visible()),
            "deleted": deleted,
            "bbox": s_bbox,
        })

    return series


def _stmt_contains_output_call(node):
    for sub in ast.walk(node):
        if isinstance(sub, ast.Call):
            func = sub.func
            name = None
            if isinstance(func, ast.Attribute):
                name = func.attr
            elif isinstance(func, ast.Name):
                name = func.id
            if name in ("savefig", "show"):
                return True
    return False


def _is_main_guard(node):
    if not isinstance(node, ast.If):
        return False
    test = node.test
    if isinstance(test, ast.Compare) and len(test.ops) == 1 and isinstance(test.ops[0], ast.Eq):
        left = test.left
        right = test.comparators[0]
        names = []
        consts = []
        for part in (left, right):
            if isinstance(part, ast.Name):
                names.append(part.id)
            elif isinstance(part, ast.Constant) and isinstance(part.value, str):
                consts.append(part.value)
        return "__name__" in names and "__main__" in consts
    return False


def find_insertion_point(source):
    """Locate earliest savefig() or show() statement using Python AST."""
    lines = source.splitlines()
    if not lines:
        return 1, ""
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return len(lines) + 1, ""

    def line_indent(lineno):
        if 1 <= lineno <= len(lines):
            raw = lines[lineno - 1]
            return raw[: len(raw) - len(raw.lstrip(" \\t"))]
        return ""

    def _find_in_stmts(stmts, skip_defs=True):
        for stmt in stmts:
            if skip_defs and isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                continue
            if isinstance(stmt, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.With, ast.AsyncWith, ast.Try)):
                sub_lists = [stmt.body]
                if hasattr(stmt, "handlers"):
                    sub_lists.extend(h.body for h in stmt.handlers)
                if hasattr(stmt, "orelse") and stmt.orelse:
                    sub_lists.append(stmt.orelse)
                if hasattr(stmt, "finalbody") and stmt.finalbody:
                    sub_lists.append(stmt.finalbody)
                for sub_list in sub_lists:
                    found = _find_in_stmts(sub_list, skip_defs=True)
                    if found is not None:
                        return found
            elif not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                if _stmt_contains_output_call(stmt):
                    return stmt.lineno, line_indent(stmt.lineno)
        return None

    # Pass 1: Top-level statements & inside if __name__ == "__main__": (skipping def/class definitions)
    main_body = None
    for stmt in tree.body:
        if _is_main_guard(stmt):
            main_body = stmt.body
            found = _find_in_stmts(stmt.body, skip_defs=True)
            if found is not None:
                return found
        elif not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            found = _find_in_stmts([stmt], skip_defs=True)
            if found is not None:
                return found

    # Pass 2: Search inside top-level function definitions (e.g. create_plot() called from main())
    for stmt in tree.body:
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            found = _find_in_stmts(stmt.body, skip_defs=True)
            if found is not None:
                return found

    if main_body:
        last_stmt = main_body[-1]
        end_line = getattr(last_stmt, "end_lineno", last_stmt.lineno)
        return end_line + 1, line_indent(last_stmt.lineno)

    return len(lines) + 1, ""


def _exec_script_harness(source, rng_py, rng_np, script_name="user_script.py"):
    """Execute user script cleanly while intercepting show(), savefig(), close(), and mounted data paths."""
    plt.close("all")
    matplotlib.rcdefaults()
    matplotlib.rcParams["figure.facecolor"] = "#FFFFFF"
    matplotlib.rcParams["axes.facecolor"] = "#FFFFFF"

    random.setstate(rng_py)
    np.random.set_state(rng_np)

    cwd = os.getcwd()
    raw_sname = str(script_name or "user_script.py").replace("\\\\", "/")
    safe_script_name = os.path.basename(raw_sname).strip()
    if not safe_script_name or safe_script_name in (".", ".."):
        safe_script_name = "user_script.py"
    script_path = os.path.join(cwd, safe_script_name)

    # Build authoritative lookup of mounted files (registered + CWD files) for path fallback
    mounted_map = dict(_BYMP_SESSION.get("mounted_files", {}))
    try:
        for fname in os.listdir(cwd):
            fpath = os.path.join(cwd, fname)
            if os.path.isfile(fpath) and fname not in mounted_map:
                mounted_map[fname] = fpath
    except Exception:
        pass
    mounted_lower = {k.lower(): v for k, v in mounted_map.items()}

    recorded_exports = []
    orig_plt_show = plt.show
    orig_plt_savefig = plt.savefig
    orig_plt_close = plt.close
    orig_fig_savefig = mfigure.Figure.savefig
    orig_argv = list(sys.argv)

    orig_exists = os.path.exists
    orig_isfile = os.path.isfile
    orig_open = builtins.open
    orig_io_open = io.open
    orig_np_load = np.load
    orig_np_loadtxt = np.loadtxt
    orig_np_genfromtxt = np.genfromtxt
    orig_path_exists = pathlib.Path.exists
    orig_path_isfile = pathlib.Path.is_file
    orig_path_open = pathlib.Path.open

    def _resolve_mounted(p):
        if isinstance(p, (str, os.PathLike)):
            try:
                sp = os.fspath(p)
            except Exception:
                return p
            if isinstance(sp, str) and not orig_exists(sp):
                base = os.path.basename(sp.replace("\\\\", "/"))
                if base:
                    if base in mounted_map and orig_exists(mounted_map[base]):
                        return mounted_map[base]
                    low = base.lower()
                    if low in mounted_lower and orig_exists(mounted_lower[low]):
                        return mounted_lower[low]
        return p

    def _wrapped_exists(path):
        if orig_exists(path):
            return True
        resolved = _resolve_mounted(path)
        return orig_exists(resolved) if resolved != path else False

    def _wrapped_isfile(path):
        if orig_isfile(path):
            return True
        resolved = _resolve_mounted(path)
        return orig_isfile(resolved) if resolved != path else False

    def _is_read_mode(mode):
        if not isinstance(mode, str):
            return True
        return ("r" in mode or mode == "") and not any(ch in mode for ch in ("w", "a", "x"))

    def _wrapped_open(file, mode="r", *args, **kwargs):
        if _is_read_mode(mode):
            file = _resolve_mounted(file)
        return orig_open(file, mode, *args, **kwargs)

    def _wrapped_io_open(file, mode="r", *args, **kwargs):
        if _is_read_mode(mode):
            file = _resolve_mounted(file)
        return orig_io_open(file, mode, *args, **kwargs)

    def _wrapped_np_load(file, *args, **kwargs):
        return orig_np_load(_resolve_mounted(file), *args, **kwargs)

    def _wrapped_np_loadtxt(fname, *args, **kwargs):
        return orig_np_loadtxt(_resolve_mounted(fname), *args, **kwargs)

    def _wrapped_np_genfromtxt(fname, *args, **kwargs):
        return orig_np_genfromtxt(_resolve_mounted(fname), *args, **kwargs)

    def _wrapped_path_exists(self):
        if orig_path_exists(self):
            return True
        resolved = _resolve_mounted(self)
        return orig_exists(resolved) if resolved != self else False

    def _wrapped_path_isfile(self):
        if orig_path_isfile(self):
            return True
        resolved = _resolve_mounted(self)
        return orig_isfile(resolved) if resolved != self else False

    def _wrapped_path_open(self, mode="r", *args, **kwargs):
        if _is_read_mode(mode):
            resolved = _resolve_mounted(self)
            if resolved != self:
                return orig_open(resolved, mode, *args, **kwargs)
        return orig_path_open(self, mode, *args, **kwargs)

    def _noop_show(*args, **kwargs):
        return None

    def _noop_close(*args, **kwargs):
        # Keep figures alive during studio capture even if script calls plt.close(fig) after savefig()
        return None

    def _capture_savefig(fname, *args, **kwargs):
        if isinstance(fname, (str, os.PathLike)):
            fname_str = os.fspath(fname)
            recorded_exports.append({
                "filename": os.path.basename(fname_str) or fname_str,
                "format": kwargs.get("format"),
                "dpi": int(kwargs["dpi"]) if "dpi" in kwargs and kwargs["dpi"] is not None else None,
                "bboxInches": kwargs.get("bbox_inches"),
                "transparent": bool(kwargs.get("transparent", False)),
            })
        return None

    def _capture_fig_savefig(self, fname, *args, **kwargs):
        return _capture_savefig(fname, *args, **kwargs)

    plt.show = _noop_show
    plt.savefig = _capture_savefig
    plt.close = _noop_close
    mfigure.Figure.savefig = _capture_fig_savefig
    sys.argv = [script_path]

    os.path.exists = _wrapped_exists
    os.path.isfile = _wrapped_isfile
    builtins.open = _wrapped_open
    io.open = _wrapped_io_open
    np.load = _wrapped_np_load
    np.loadtxt = _wrapped_np_loadtxt
    np.genfromtxt = _wrapped_np_genfromtxt
    pathlib.Path.exists = _wrapped_path_exists
    pathlib.Path.is_file = _wrapped_path_isfile
    pathlib.Path.open = _wrapped_path_open

    stdout_buf = io.StringIO()
    ns = {
        "__name__": "__main__",
        "__file__": script_path,
        "__package__": None,
    }
    try:
        with contextlib.redirect_stdout(stdout_buf):
            code_obj = compile(source, script_path, "exec")
            exec(code_obj, ns)
    finally:
        plt.show = orig_plt_show
        plt.savefig = orig_plt_savefig
        plt.close = orig_plt_close
        mfigure.Figure.savefig = orig_fig_savefig
        sys.argv = orig_argv
        os.path.exists = orig_exists
        os.path.isfile = orig_isfile
        builtins.open = orig_open
        io.open = orig_io_open
        np.load = orig_np_load
        np.loadtxt = orig_np_loadtxt
        np.genfromtxt = orig_np_genfromtxt
        pathlib.Path.exists = orig_path_exists
        pathlib.Path.is_file = orig_path_isfile
        pathlib.Path.open = orig_path_open

    fignums = plt.get_fignums()
    figures = [plt.figure(n) for n in fignums]
    return figures, recorded_exports, stdout_buf.getvalue()


def _get_all_axes(fig):
    """Collect top-level figure axes plus any child inset_axes in deterministic order."""
    out = []
    seen = set()

    def _visit(ax, is_child=False):
        if id(ax) in seen:
            return
        seen.add(id(ax))
        out.append((ax, is_child))
        for child in getattr(ax, "child_axes", []):
            _visit(child, True)

    for top_ax in fig.get_axes():
        _visit(top_ax, False)
    return out


def _apply_commands_to_figures(figures, commands):
    """Replay compacted EditCommands onto live figures matching codegen.ts 1:1."""
    # Pre-index MoveLegend per (figIdx, axesIdx, legendIdx) in case StyleLegend recreates legend
    move_map = {}
    for cmd in commands:
        if cmd.get("type") == "MoveLegend":
            t = cmd["target"]
            l_idx = int(cmd.get("legendIndex", 0)) if t.get("axesIndex") is None else 0
            move_map[(t["figIndex"], t.get("axesIndex"), l_idx)] = cmd

    for cmd in commands:
        ctype = cmd.get("type")
        target = cmd.get("target", {})
        fig_idx = target.get("figIndex", 0)
        if fig_idx < 0 or fig_idx >= len(figures):
            continue
        fig = figures[fig_idx]
        axes_list = [a for a, _ in _get_all_axes(fig)]
        ax_idx = target.get("axesIndex")
        ax = axes_list[ax_idx] if (ax_idx is not None and 0 <= ax_idx < len(axes_list)) else None

        if ctype == "SetFigureSize":
            w_in = max(1.5, min(24.0, float(cmd["widthInches"])))
            h_in = max(1.0, min(24.0, float(cmd["heightInches"])))
            fig.set_size_inches(w_in, h_in, forward=True)

        elif ctype == "SetFontFamily":
            ff = str(cmd.get("fontFamily", "sans-serif"))
            setattr(fig, "_bymp_font_family", ff)
            for _t_obj in fig.findobj(match=lambda _o: hasattr(_o, "set_fontfamily")):
                try:
                    _t_obj.set_fontfamily(ff)
                except Exception:
                    pass

        elif ctype == "SetMargins":
            try:
                fig.set_layout_engine(None)
            except Exception:
                pass
            fig.subplots_adjust(
                left=float(cmd["left"]),
                right=float(cmd["right"]),
                top=float(cmd["top"]),
                bottom=float(cmd["bottom"]),
                wspace=float(cmd["wspace"]),
                hspace=float(cmd["hspace"]),
            )

        elif ctype == "MoveAxes" and ax is not None:
            try:
                if fig.get_layout_engine() is not None:
                    fig.draw_without_rendering()
                    fig.set_layout_engine(None)
            except Exception:
                pass
            try:
                ax.set_axes_locator(None)
            except Exception:
                pass
            ax.set_position([
                float(cmd["x"]),
                float(cmd["y"]),
                float(cmd["w"]),
                float(cmd["h"]),
            ])

        elif ctype == "SetText":
            kind = target.get("kind")
            text = str(cmd.get("text", ""))
            fs = float(cmd.get("fontsize", 11))
            fw = str(cmd.get("fontweight", "normal"))
            col = str(cmd.get("color", "#0F172A"))
            pad = cmd.get("pad")
            has_pos = cmd.get("posX") is not None and cmd.get("posY") is not None
            px = float(cmd["posX"]) if has_pos else None
            py = float(cmd["posY"]) if has_pos else None
            if kind == "suptitle":
                kw = {"fontsize": fs, "fontweight": fw, "color": col}
                if has_pos:
                    kw["x"] = px
                    kw["y"] = py
                sup_art = fig.suptitle(text, **kw)
                if has_pos and sup_art is not None:
                    setattr(sup_art, "_bymp_custom_pos", True)
            elif ax is not None:
                if kind == "title":
                    kw = {"fontsize": fs, "fontweight": fw, "color": col}
                    if has_pos:
                        kw["x"] = px
                        kw["y"] = py
                        kw["pad"] = 0.0
                    elif pad is not None:
                        kw["pad"] = float(pad)
                    t_art = ax.set_title(text, **kw)
                    if has_pos and t_art is not None:
                        setattr(t_art, "_bymp_custom_pos", True)
                elif kind == "xlabel":
                    kw = {"fontsize": fs, "fontweight": fw, "color": col}
                    if not has_pos and pad is not None:
                        kw["labelpad"] = float(pad)
                    ax.set_xlabel(text, **kw)
                    if has_pos:
                        ax.xaxis.set_label_coords(px, py)
                        setattr(ax.xaxis.label, "_bymp_custom_pos", True)
                elif kind == "ylabel":
                    kw = {"fontsize": fs, "fontweight": fw, "color": col}
                    if not has_pos and pad is not None:
                        kw["labelpad"] = float(pad)
                    ax.set_ylabel(text, **kw)
                    if has_pos:
                        ax.yaxis.set_label_coords(px, py)
                        setattr(ax.yaxis.label, "_bymp_custom_pos", True)

        elif ctype == "SetAxisLimits" and ax is not None:
            mn, mx = float(cmd["min"]), float(cmd["max"])
            if mn != mx:
                if cmd["axis"] == "x":
                    ax.set_xlim(mn, mx)
                else:
                    ax.set_ylim(mn, mx)

        elif ctype == "SetTicks" and ax is not None:
            axis_name = cmd["axis"]
            axis_obj = ax.xaxis if axis_name == "x" else ax.yaxis
            mode = cmd.get("mode", "auto")
            if mode == "interval" and cmd.get("interval") and float(cmd["interval"]) > 0:
                axis_obj.set_major_locator(mticker.MultipleLocator(float(cmd["interval"])))
            elif mode == "count" and cmd.get("count") and int(cmd["count"]) >= 2:
                axis_obj.set_major_locator(mticker.MaxNLocator(nbins=int(cmd["count"])))
            elif mode == "manual" and cmd.get("manualValues") is not None:
                vals = [float(v) for v in cmd["manualValues"]]
                lbls = cmd.get("manualLabels")
                if axis_name == "x":
                    if lbls and len(lbls) == len(vals):
                        ax.set_xticks(vals, labels=[str(l) for l in lbls])
                    else:
                        ax.set_xticks(vals)
                else:
                    if lbls and len(lbls) == len(vals):
                        ax.set_yticks(vals, labels=[str(l) for l in lbls])
                    else:
                        ax.set_yticks(vals)

            ax.tick_params(
                axis=axis_name,
                labelsize=float(cmd.get("fontsize", 9.5)),
                labelrotation=float(cmd.get("rotation", 0)),
                direction=str(cmd.get("direction", "out")),
            )
            if cmd.get("minorTicks"):
                ax.minorticks_on()
            else:
                axis_obj.set_minor_locator(mticker.NullLocator())
            setattr(axis_obj, "_bymp_tick_meta", {
                "mode": mode,
                "minorTicks": bool(cmd.get("minorTicks", False)),
                "rotation": float(cmd.get("rotation", 0)),
                "fontsize": float(cmd.get("fontsize", 9.5)),
                "direction": str(cmd.get("direction", "out")),
            })

        elif ctype == "SetSpinesGrid" and ax is not None:
            ax.spines["top"].set_visible(bool(cmd["top"]))
            ax.spines["right"].set_visible(bool(cmd["right"]))
            ax.spines["bottom"].set_visible(bool(cmd["bottom"]))
            ax.spines["left"].set_visible(bool(cmd["left"]))
            if cmd.get("gridVisible"):
                ax.grid(
                    True,
                    linestyle=str(cmd.get("gridLinestyle", "--")),
                    alpha=float(cmd.get("gridAlpha", 0.35)),
                )
            else:
                ax.grid(False)
            setattr(ax, "_bymp_grid_meta", {
                "gridVisible": bool(cmd.get("gridVisible", False)),
                "gridLinestyle": str(cmd.get("gridLinestyle", "--")),
                "gridAlpha": float(cmd.get("gridAlpha", 0.35)),
            })

        elif ctype == "EditScriptText":
            tidx = int(cmd.get("textIndex", 0))
            container = ax if (cmd.get("coordSpace") == "axes" and ax is not None) else fig
            texts_list = container.texts
            if 0 <= tidx < len(texts_list):
                st = texts_list[tidx]
                if cmd.get("needsAxesTransform") and cmd.get("coordSpace") == "axes" and ax is not None:
                    st.set_transform(ax.transAxes)
                st.set_position((float(cmd["x"]), float(cmd["y"])))
                if cmd.get("text") is not None:
                    st.set_text(str(cmd["text"]))
                st.set_fontsize(float(cmd.get("fontsize", st.get_fontsize())))
                st.set_fontweight(str(cmd.get("fontweight", "normal")))
                st.set_color(str(cmd.get("color", "#0F172A")))
                st.set_ha(str(cmd.get("ha", "left")))
                st.set_va(str(cmd.get("va", "top")))
                st.set_visible(bool(cmd.get("visible", True)))

        elif ctype == "StyleSeries" and ax is not None:
            skind = cmd.get("seriesKind", "line")
            sidx = int(cmd.get("artistIndex", 0))
            col = str(cmd.get("color", "#2563EB"))
            alpha = float(cmd.get("alpha", 1.0))
            vis = bool(cmd.get("visible", True))
            leg = ax.get_legend()

            if skind == "line":
                lines = ax.get_lines()
                if 0 <= sidx < len(lines):
                    ln = lines[sidx]
                    ln.set_color(col)
                    if cmd.get("linestyle") is not None:
                        ln.set_linestyle(str(cmd["linestyle"]))
                    if cmd.get("linewidth") is not None:
                        ln.set_linewidth(float(cmd["linewidth"]))
                    if cmd.get("marker") is not None:
                        ln.set_marker(str(cmd["marker"]))
                    if cmd.get("markersize") is not None:
                        ln.set_markersize(float(cmd["markersize"]))
                    ln.set_alpha(alpha)
                    ln.set_visible(vis)
                    if leg is not None:
                        for _h, _t in zip(leg.legend_handles, leg.get_texts()):
                            if _t.get_text() == ln.get_label() and hasattr(_h, "set_linestyle"):
                                _h.set_color(col)
                                if cmd.get("linestyle") is not None:
                                    _h.set_linestyle(str(cmd["linestyle"]))
                                if cmd.get("linewidth") is not None:
                                    _h.set_linewidth(float(cmd["linewidth"]))
                                if cmd.get("marker") is not None:
                                    _h.set_marker(str(cmd["marker"]))
                                _h.set_alpha(alpha)
            elif skind == "collection":
                if 0 <= sidx < len(ax.collections):
                    c_art = ax.collections[sidx]
                    c_art.set_facecolor(col)
                    c_art.set_edgecolor(col)
                    c_art.set_alpha(alpha)
                    c_art.set_visible(vis)
                    if leg is not None:
                        for _h, _t in zip(leg.legend_handles, leg.get_texts()):
                            if _t.get_text() == c_art.get_label():
                                if hasattr(_h, "set_facecolor"):
                                    _h.set_facecolor(col)
                                if hasattr(_h, "set_edgecolor"):
                                    _h.set_edgecolor(col)
                                _h.set_alpha(alpha)
            elif skind == "bar":
                if 0 <= sidx < len(ax.containers):
                    cont = ax.containers[sidx]
                    for _p in getattr(cont, "patches", []):
                        _p.set_facecolor(col)
                        _p.set_alpha(alpha)
                        _p.set_visible(vis)
                    if leg is not None:
                        for _h, _t in zip(leg.legend_handles, leg.get_texts()):
                            if _t.get_text() == cont.get_label():
                                for _p in (getattr(_h, "patches", None) or [_h]):
                                    if hasattr(_p, "set_facecolor"):
                                        _p.set_facecolor(col)
                                    _p.set_alpha(alpha)
            elif skind == "image":
                if 0 <= sidx < len(ax.images):
                    img_art = ax.images[sidx]
                    img_art.set_alpha(alpha)
                    img_art.set_visible(vis)

        elif ctype == "StyleMappable":
            host_idx = int(cmd.get("hostAxesIndex", ax_idx if ax_idx is not None else 0))
            if 0 <= host_idx < len(axes_list):
                host_ax = axes_list[host_idx]
                mkind = str(cmd.get("mappableKind", "image"))
                sidx = int(cmd.get("artistIndex", 0))
                m_art = None
                if mkind == "image" and 0 <= sidx < len(host_ax.images):
                    m_art = host_ax.images[sidx]
                elif mkind == "collection" and 0 <= sidx < len(host_ax.collections):
                    m_art = host_ax.collections[sidx]
                if m_art is not None:
                    try:
                        m_art.set_cmap(str(cmd.get("cmap", "viridis")))
                    except Exception:
                        pass
                    vmin = float(cmd.get("vmin", 0.0))
                    vmax = float(cmd.get("vmax", 1.0))
                    if vmin != vmax:
                        try:
                            m_art.set_clim(vmin, vmax)
                        except Exception:
                            pass

        elif ctype == "DeleteSeries" and ax is not None:
            if cmd.get("deleted"):
                skind = cmd.get("seriesKind", "line")
                sidx = int(cmd.get("artistIndex", 0))
                if skind == "line":
                    lines = ax.get_lines()
                    if 0 <= sidx < len(lines):
                        ln = lines[sidx]
                        setattr(ln, "_bymp_orig_label", ln.get_label())
                        setattr(ln, "_bymp_deleted", True)
                        ln.set_visible(False)
                        ln.set_label("_nolegend_")
                elif skind == "collection":
                    if 0 <= sidx < len(ax.collections):
                        c_art = ax.collections[sidx]
                        setattr(c_art, "_bymp_orig_label", c_art.get_label())
                        setattr(c_art, "_bymp_deleted", True)
                        c_art.set_visible(False)
                        c_art.set_label("_nolegend_")
                elif skind == "bar":
                    if 0 <= sidx < len(ax.containers):
                        cont = ax.containers[sidx]
                        setattr(cont, "_bymp_orig_label", cont.get_label())
                        setattr(cont, "_bymp_deleted", True)
                        for _p in getattr(cont, "patches", []):
                            _p.set_visible(False)
                        cont.set_label("_nolegend_")
                elif skind == "image":
                    if 0 <= sidx < len(ax.images):
                        img_art = ax.images[sidx]
                        setattr(img_art, "_bymp_orig_label", img_art.get_label())
                        setattr(img_art, "_bymp_deleted", True)
                        img_art.set_visible(False)

                leg = ax.get_legend()
                if leg is not None:
                    handles, labels = ax.get_legend_handles_labels()
                    if handles:
                        leg_txts = leg.get_texts()
                        leg_fs = leg_txts[0].get_fontsize() if leg_txts else None
                        leg_ttl = leg.get_title().get_text() if leg.get_title() is not None else ""
                        ax.legend(
                            handles,
                            labels,
                            ncol=getattr(leg, "_ncols", getattr(leg, "_ncol", 1)),
                            frameon=leg.get_frame_on(),
                            fontsize=leg_fs,
                            title=leg_ttl if leg_ttl else None,
                            loc=getattr(leg, "_loc", "best"),
                        )
                    else:
                        leg.set_visible(False)

        elif ctype == "RemoveAxes" and ax is not None:
            if cmd.get("removed"):
                ax.set_visible(False)

        elif ctype == "MoveLegend":
            if ax is None:
                leg_idx = int(cmd.get("legendIndex", 0))
                fig_legs = list(getattr(fig, "legends", []))
                if 0 <= leg_idx < len(fig_legs):
                    leg = fig_legs[leg_idx]
                    leg.set_loc(str(cmd.get("loc", "lower left")))
                    leg.set_bbox_to_anchor(
                        (float(cmd["bboxX"]), float(cmd["bboxY"])),
                        transform=fig.transFigure,
                    )
            else:
                leg = ax.get_legend()
                if leg is not None:
                    leg.set_loc(str(cmd.get("loc", "lower left")))
                    leg.set_bbox_to_anchor(
                        (float(cmd["bboxX"]), float(cmd["bboxY"])),
                        transform=ax.transAxes,
                    )

        elif ctype == "StyleLegend":
            ncol = max(1, int(cmd.get("ncol", 1)))
            frame_on = bool(cmd.get("frameOn", True))
            fs = float(cmd.get("fontsize", 9))
            title = str(cmd.get("title", ""))
            vis = bool(cmd.get("visible", True))
            if ax is None:
                leg_idx = int(cmd.get("legendIndex", 0))
                fig_legs = list(getattr(fig, "legends", []))
                if 0 <= leg_idx < len(fig_legs):
                    old_leg = fig_legs[leg_idx]
                    old_h = list(getattr(old_leg, "legend_handles", []))
                    old_l = [_t.get_text() for _t in old_leg.get_texts()]
                    old_bbox = old_leg.get_bbox_to_anchor()
                    old_loc = getattr(old_leg, "_loc", "upper center")
                    if old_h and old_l:
                        old_leg.remove()
                        if old_leg in fig.legends:
                            fig.legends.remove(old_leg)
                        leg = fig.legend(
                            old_h,
                            old_l,
                            ncol=ncol,
                            frameon=frame_on,
                            fontsize=fs,
                            title=title if title else None,
                            loc=(old_loc if not isinstance(old_loc, tuple) else "lower left"),
                        )
                        if old_bbox is not None:
                            leg.set_bbox_to_anchor(old_bbox)
                        if leg_idx < len(fig.legends) - 1:
                            fig.legends.pop()
                            fig.legends.insert(leg_idx, leg)
                    else:
                        leg = old_leg
                        leg.set_frame_on(frame_on)
                        leg.set_title(title)
                        for _t in leg.get_texts():
                            _t.set_fontsize(fs)
                    leg.set_visible(vis)
                    mv = move_map.get((fig_idx, None, leg_idx))
                    if mv is not None:
                        leg.set_loc(str(mv.get("loc", "lower left")))
                        leg.set_bbox_to_anchor(
                            (float(mv["bboxX"]), float(mv["bboxY"])),
                            transform=fig.transFigure,
                        )
            else:
                leg = ax.get_legend()
                if leg is not None:
                    handles, labels = ax.get_legend_handles_labels()
                    if not handles:
                        handles = list(getattr(leg, "legend_handles", []))
                        labels = [_t.get_text() for _t in leg.get_texts()]
                    old_bbox = leg.get_bbox_to_anchor()
                    old_loc = getattr(leg, "_loc", "best")
                    if handles:
                        leg = ax.legend(
                            handles,
                            labels,
                            ncol=ncol,
                            frameon=frame_on,
                            fontsize=fs,
                            title=title if title else None,
                            loc=(old_loc if not isinstance(old_loc, tuple) else "lower left"),
                        )
                        if old_bbox is not None:
                            leg.set_bbox_to_anchor(old_bbox)
                    else:
                        leg.set_frame_on(frame_on)
                        leg.set_title(title)
                    leg.set_visible(vis)
                    mv = move_map.get((fig_idx, ax_idx, 0))
                    if mv is not None:
                        leg.set_loc(str(mv.get("loc", "lower left")))
                        leg.set_bbox_to_anchor(
                            (float(mv["bboxX"]), float(mv["bboxY"])),
                            transform=ax.transAxes,
                        )

        elif ctype == "UpsertTextTag":
            bbox_kw = None
            if cmd.get("bboxEnabled"):
                bbox_kw = dict(
                    boxstyle="round,pad=0.25",
                    facecolor=str(cmd.get("bboxColor", "#FFFFFF")),
                    edgecolor="#CBD5E1",
                    alpha=0.92,
                )
            coord_space = cmd.get("coordSpace", "axes")
            if coord_space == "axes" and ax is not None:
                artist = ax.text(
                    float(cmd["x"]),
                    float(cmd["y"]),
                    str(cmd["text"]),
                    transform=ax.transAxes,
                    fontsize=float(cmd.get("fontsize", 12)),
                    fontweight=str(cmd.get("fontweight", "bold")),
                    color=str(cmd.get("color", "#0F172A")),
                    ha=str(cmd.get("ha", "left")),
                    va=str(cmd.get("va", "top")),
                    bbox=bbox_kw,
                )
            else:
                artist = fig.text(
                    float(cmd["x"]),
                    float(cmd["y"]),
                    str(cmd["text"]),
                    transform=fig.transFigure,
                    fontsize=float(cmd.get("fontsize", 12)),
                    fontweight=str(cmd.get("fontweight", "bold")),
                    color=str(cmd.get("color", "#0F172A")),
                    ha=str(cmd.get("ha", "left")),
                    va=str(cmd.get("va", "top")),
                    bbox=bbox_kw,
                )
            setattr(artist, "_bymp_text_meta", {
                "elementId": str(cmd["elementId"]),
                "text": str(cmd["text"]),
                "x": float(cmd["x"]),
                "y": float(cmd["y"]),
                "coordSpace": coord_space,
                "fontsize": float(cmd.get("fontsize", 12)),
                "fontweight": str(cmd.get("fontweight", "bold")),
                "color": str(cmd.get("color", "#0F172A")),
                "ha": str(cmd.get("ha", "left")),
                "va": str(cmd.get("va", "top")),
                "bboxEnabled": bool(cmd.get("bboxEnabled", False)),
                "bboxColor": str(cmd.get("bboxColor", "#FFFFFF")),
            })

        elif ctype == "UpsertRefMarker" and ax is not None:
            mk = str(cmd.get("markerKind", "axvline"))
            val = float(cmd.get("value", 0.0))
            val2 = float(cmd.get("value2", val)) if cmd.get("value2") is not None else val
            lbl = str(cmd.get("label", ""))
            col = str(cmd.get("color", "#DC2626"))
            ls = str(cmd.get("linestyle", "--"))
            lw = float(cmd.get("linewidth", 1.5))
            alpha = float(cmd.get("alpha", 0.85))
            lbl_art = None
            if mk == "axvline":
                art = ax.axvline(val, color=col, linestyle=ls, linewidth=lw, alpha=alpha)
                if lbl.strip():
                    lbl_art = ax.text(
                        val, 0.96, lbl, transform=ax.get_xaxis_transform(),
                        color=col, fontsize=8.5, fontweight="bold", ha="left", va="top",
                        bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=col, alpha=0.88),
                    )
            elif mk == "axhline":
                art = ax.axhline(val, color=col, linestyle=ls, linewidth=lw, alpha=alpha)
                if lbl.strip():
                    lbl_art = ax.text(
                        0.98, val, lbl, transform=ax.get_yaxis_transform(),
                        color=col, fontsize=8.5, fontweight="bold", ha="right", va="bottom",
                        bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=col, alpha=0.88),
                    )
            elif mk == "axvspan":
                lo, hi = min(val, val2), max(val, val2)
                art = ax.axvspan(lo, hi, color=col, alpha=alpha)
                if lbl.strip():
                    lbl_art = ax.text(
                        (lo + hi) / 2.0, 0.96, lbl, transform=ax.get_xaxis_transform(),
                        color=col, fontsize=8.5, fontweight="bold", ha="center", va="top",
                        bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=col, alpha=0.88),
                    )
            else:
                lo, hi = min(val, val2), max(val, val2)
                art = ax.axhspan(lo, hi, color=col, alpha=alpha)
                if lbl.strip():
                    lbl_art = ax.text(
                        0.98, (lo + hi) / 2.0, lbl, transform=ax.get_yaxis_transform(),
                        color=col, fontsize=8.5, fontweight="bold", ha="right", va="center",
                        bbox=dict(boxstyle="round,pad=0.2", facecolor="#FFFFFF", edgecolor=col, alpha=0.88),
                    )
            if lbl_art is not None:
                setattr(lbl_art, "_bymp_internal_ref_label", True)
            setattr(art, "_bymp_ref_meta", {
                "elementId": str(cmd["elementId"]),
                "markerKind": mk,
                "value": val,
                "value2": val2 if mk in ("axvspan", "axhspan") else None,
                "label": lbl,
                "color": col,
                "linestyle": ls,
                "linewidth": lw,
                "alpha": alpha,
            })
            ref_list = getattr(ax, "_bymp_ref_markers", None)
            if ref_list is None:
                ref_list = []
                setattr(ax, "_bymp_ref_markers", ref_list)
            ref_list.append(art)

        elif ctype == "UpsertAnnotation" and ax is not None:
            xy = cmd["xy"]
            xytext = cmd["xytext"]
            artist = ax.annotate(
                str(cmd["text"]),
                xy=(float(xy[0]), float(xy[1])),
                xycoords="data",
                xytext=(float(xytext[0]), float(xytext[1])),
                textcoords="axes fraction",
                fontsize=float(cmd.get("fontsize", 10)),
                fontweight=str(cmd.get("fontweight", "normal")),
                color=str(cmd.get("color", "#0F172A")),
                arrowprops=dict(
                    arrowstyle=str(cmd.get("arrowstyle", "->")),
                    color=str(cmd.get("arrowColor", "#0F172A")),
                    lw=float(cmd.get("linewidth", 1.5)),
                ),
            )
            setattr(artist, "_bymp_ann_meta", {
                "elementId": str(cmd["elementId"]),
                "text": str(cmd["text"]),
                "xy": [float(xy[0]), float(xy[1])],
                "xytext": [float(xytext[0]), float(xytext[1])],
                "fontsize": float(cmd.get("fontsize", 10)),
                "fontweight": str(cmd.get("fontweight", "normal")),
                "color": str(cmd.get("color", "#0F172A")),
                "arrowstyle": str(cmd.get("arrowstyle", "->")),
                "arrowColor": str(cmd.get("arrowColor", "#0F172A")),
                "linewidth": float(cmd.get("linewidth", 1.5)),
            })


def _bbox_to_norm(bbox, fig_w, fig_h):
    if bbox is None or fig_w <= 0 or fig_h <= 0:
        return {"x": 0.0, "y": 0.0, "w": 0.0, "h": 0.0}
    x = float(bbox.x0) / fig_w
    y = 1.0 - (float(bbox.y1) / fig_h)
    w = float(bbox.width) / fig_w
    h = float(bbox.height) / fig_h
    return {"x": x, "y": y, "w": max(0.0, w), "h": max(0.0, h)}


def _classify_axes(axes_pairs, renderer):
    roles = []
    primary_boxes = []
    for ax, is_child in axes_pairs:
        if getattr(ax, "_colorbar", None) is not None or ax.get_label() == "<colorbar>":
            roles.append("COLORBAR")
            continue
        if is_child or ax.get_axes_locator() is not None:
            roles.append("INSET")
            continue
        bb = ax.get_window_extent(renderer)
        is_twin = False
        is_contained = False
        for ob in primary_boxes:
            if (
                abs(bb.x0 - ob.x0) < 4.0
                and abs(bb.y0 - ob.y0) < 4.0
                and abs(bb.width - ob.width) < 4.0
                and abs(bb.height - ob.height) < 4.0
            ):
                is_twin = True
                break
            if (
                bb.x0 >= ob.x0 - 2.0
                and bb.y0 >= ob.y0 - 2.0
                and bb.x1 <= ob.x1 + 2.0
                and bb.y1 <= ob.y1 + 2.0
                and bb.width < ob.width * 0.9
            ):
                is_contained = True
                break
        if is_twin:
            roles.append("TWIN")
        elif is_contained:
            roles.append("INSET")
        else:
            roles.append("PRIMARY")
            primary_boxes.append(bb)
    return roles


def _extract_tick_info(ax, axis_name, renderer, fig_w, fig_h, ax_norm):
    axis_obj = ax.xaxis if axis_name == "x" else ax.yaxis
    scale = ax.get_xscale() if axis_name == "x" else ax.get_yscale()
    fmt = axis_obj.get_major_formatter()
    loc = axis_obj.get_major_locator()
    is_date = isinstance(fmt, (mdates.DateFormatter, mdates.ConciseDateFormatter)) or isinstance(
        loc, (mdates.DateLocator, mdates.AutoDateLocator)
    )

    lim = ax.get_xlim() if axis_name == "x" else ax.get_ylim()
    lo, hi = min(lim[0], lim[1]), max(lim[0], lim[1])
    raw_ticks = ax.get_xticks() if axis_name == "x" else ax.get_yticks()
    vis_vals = [float(v) for v in raw_ticks if lo - 1e-9 <= float(v) <= hi + 1e-9]

    marks = []
    labels = []
    for v in vis_vals:
        try:
            lbl = fmt.format_data_short(v) if hasattr(fmt, "format_data_short") else f"{v:g}"
            lbl = str(lbl).strip()
        except Exception:
            lbl = f"{v:g}"
        labels.append(lbl)
        if axis_name == "x":
            pt_disp = ax.transData.transform((v, lim[0] if axis_name == "y" else ax.get_ylim()[0]))
        else:
            pt_disp = ax.transData.transform((ax.get_xlim()[0], v))
        nx = float(pt_disp[0]) / fig_w
        ny = 1.0 - (float(pt_disp[1]) / fig_h)
        marks.append({"value": v, "label": lbl, "normX": nx, "normY": ny})

    meta = getattr(axis_obj, "_bymp_tick_meta", None)
    if meta is not None:
        mode = meta["mode"]
        minor_ticks = meta["minorTicks"]
        rotation = meta["rotation"]
        fontsize = meta["fontsize"]
        direction = meta["direction"]
    else:
        if isinstance(loc, mticker.MultipleLocator):
            mode = "interval"
        elif isinstance(loc, mticker.FixedLocator):
            mode = "manual"
        else:
            mode = "auto"
        minor_loc = axis_obj.get_minor_locator()
        minor_ticks = not isinstance(minor_loc, mticker.NullLocator)
        tick_lbls = ax.get_xticklabels() if axis_name == "x" else ax.get_yticklabels()
        fontsize = float(tick_lbls[0].get_fontsize()) if tick_lbls else 9.5
        rotation = float(tick_lbls[0].get_rotation()) if tick_lbls else 0.0
        direction = "out"

    if axis_name == "x":
        strip_bbox = {
            "x": ax_norm["x"],
            "y": min(0.98, ax_norm["y"] + ax_norm["h"] - 0.006),
            "w": ax_norm["w"],
            "h": 0.042,
        }
    else:
        strip_bbox = {
            "x": max(0.0, ax_norm["x"] - 0.048),
            "y": ax_norm["y"],
            "w": 0.054,
            "h": ax_norm["h"],
        }

    return {
        "mode": mode,
        "values": vis_vals,
        "labels": labels,
        "marks": marks,
        "stripBbox": strip_bbox,
        "minorTicks": bool(minor_ticks),
        "rotation": rotation,
        "fontsize": fontsize,
        "direction": direction,
        "scale": str(scale),
        "isDate": bool(is_date),
    }


def _introspect_figures(figures):
    out_figures = []
    for fig_idx, fig in enumerate(figures):
        fig.canvas.draw()
        renderer = fig.canvas.get_renderer()
        fig_w, fig_h = fig.canvas.get_width_height()

        # Encode crisp preview PNG directly from the already-drawn Agg buffer
        # (avoids a redundant second full canvas draw on every edit, and caps
        # interactive preview width/height at 1600px while preserving exact aspect ratio
        # so normalized [0..1] overlay bboxes map 1:1; Export & Verify Parity still use full DPI).
        rgba = np.asarray(fig.canvas.buffer_rgba(), dtype=np.uint8)
        pil_img = Image.fromarray(rgba, mode="RGBA")
        max_dim = max(pil_img.width, pil_img.height)
        if max_dim > 1600:
            scale = 1600.0 / float(max_dim)
            new_w = max(1, int(round(pil_img.width * scale)))
            new_h = max(1, int(round(pil_img.height * scale)))
            resample = getattr(Image, "Resampling", Image).BILINEAR
            pil_img = pil_img.resize((new_w, new_h), resample)
        buf = io.BytesIO()
        pil_img.save(buf, format="PNG", compress_level=1)
        buf.seek(0)
        img_b64 = base64.b64encode(buf.read()).decode("ascii")
        buf.close()
        pil_img.close()

        def _get_text_anchor_in(t_obj, target_tf, fallback):
            try:
                pos = t_obj.get_position()
                disp_pt = t_obj.get_transform().transform((float(pos[0]), float(pos[1])))
                inv_pt = target_tf.inverted().transform(disp_pt)
                px_val, py_val = float(inv_pt[0]), float(inv_pt[1])
                if math.isfinite(px_val) and math.isfinite(py_val):
                    return px_val, py_val
            except Exception:
                pass
            return fallback

        # Suptitle
        sup = getattr(fig, "_suptitle", None)
        if sup is not None and sup.get_text().strip():
            sup_bb = _bbox_to_norm(sup.get_window_extent(renderer), fig_w, fig_h)
            sup_px, sup_py = _get_text_anchor_in(sup, fig.transFigure, (0.5, 0.98))
            sup_info = {
                "text": sup.get_text(),
                "fontsize": float(sup.get_fontsize()),
                "fontweight": _weight_to_simple(sup.get_fontweight()),
                "color": _color_to_hex(sup.get_color()),
                "posX": sup_px,
                "posY": sup_py,
                "hasCustomPos": bool(getattr(sup, "_bymp_custom_pos", False)),
                "bbox": sup_bb,
                "isEmpty": False,
            }
        else:
            sup_info = {
                "text": "",
                "fontsize": 13.0,
                "fontweight": "bold",
                "color": "#0F172A",
                "posX": 0.5,
                "posY": 0.98,
                "hasCustomPos": False,
                "bbox": {"x": 0.25, "y": 0.01, "w": 0.5, "h": 0.045},
                "isEmpty": True,
            }

        # Figure margins & layout engine
        le = None
        try:
            eng = fig.get_layout_engine()
            if eng is not None:
                le = type(eng).__name__
        except Exception:
            le = None

        sp = fig.subplotpars
        margins = {
            "left": float(sp.left),
            "right": float(sp.right),
            "top": float(sp.top),
            "bottom": float(sp.bottom),
            "wspace": float(sp.wspace),
            "hspace": float(sp.hspace),
        }

        def _norm_ha(v):
            s = str(v or "left").lower()
            return s if s in ("left", "center", "right") else "left"

        def _norm_va(v):
            s = str(v or "top").lower()
            if s in ("top", "center", "bottom"):
                return s
            if s in ("baseline", "center_baseline"):
                return "bottom"
            return "top"

        def _text_ext_norm(t_obj):
            patch = t_obj.get_bbox_patch()
            try:
                ext = patch.get_window_extent(renderer) if patch is not None else t_obj.get_window_extent(renderer)
            except Exception:
                ext = t_obj.get_window_extent(renderer)
            return _bbox_to_norm(ext, fig_w, fig_h)

        # Figure-level script texts & studio-added texts
        fig_script_texts = []
        fig_added_texts = []
        sup_objs = {
            getattr(fig, "_suptitle", None),
            getattr(fig, "_supxlabel", None),
            getattr(fig, "_supylabel", None),
        }
        for t_idx, t_art in enumerate(fig.texts):
            meta = getattr(t_art, "_bymp_text_meta", None)
            if meta is not None:
                t_bb = _text_ext_norm(t_art)
                fig_added_texts.append({**meta, "bbox": t_bb})
            elif t_art not in sup_objs and not isinstance(t_art, mtext.Annotation):
                txt_val = str(t_art.get_text() or "")
                if txt_val.strip():
                    try:
                        pos = t_art.get_position()
                        tx, ty = float(pos[0]), float(pos[1])
                        if t_art.get_transform() != fig.transFigure:
                            disp_pt = t_art.get_transform().transform((tx, ty))
                            fpt = fig.transFigure.inverted().transform(disp_pt)
                            tx, ty = float(fpt[0]), float(fpt[1])
                    except Exception:
                        tx, ty = 0.5, 0.5
                    fig_script_texts.append({
                        "elementId": f"stext_{t_idx}",
                        "textIndex": t_idx,
                        "text": txt_val,
                        "x": tx,
                        "y": ty,
                        "coordSpace": "figure",
                        "needsAxesTransform": False,
                        "fontsize": float(t_art.get_fontsize()),
                        "fontweight": _weight_to_simple(t_art.get_fontweight()),
                        "color": _color_to_hex(t_art.get_color()),
                        "ha": _norm_ha(t_art.get_ha()),
                        "va": _norm_va(t_art.get_va()),
                        "visible": bool(t_art.get_visible()),
                        "hasBbox": t_art.get_bbox_patch() is not None,
                        "bbox": _text_ext_norm(t_art),
                    })

        # Axes (including nested child inset_axes)
        axes_pairs = _get_all_axes(fig)
        axes_list = [a for a, _ in axes_pairs]
        roles = _classify_axes(axes_pairs, renderer)
        out_axes = []

        for ax_idx, ax in enumerate(axes_list):
            ax_bb_disp = ax.get_window_extent(renderer)
            ax_norm = _bbox_to_norm(ax_bb_disp, fig_w, fig_h)

            # Title
            t_art = ax.title
            try:
                title_pad_pt = round(float(ax.titleOffsetTrans._t[1]) * 72.0, 1)
                if not math.isfinite(title_pad_pt):
                    title_pad_pt = 6.0
            except Exception:
                title_pad_pt = 6.0
            if t_art.get_text().strip():
                t_norm = _bbox_to_norm(t_art.get_window_extent(renderer), fig_w, fig_h)
                t_px, t_py = _get_text_anchor_in(t_art, ax.transAxes, (0.5, 1.05))
                title_info = {
                    "text": t_art.get_text(),
                    "fontsize": float(t_art.get_fontsize()),
                    "fontweight": _weight_to_simple(t_art.get_fontweight()),
                    "color": _color_to_hex(t_art.get_color()),
                    "pad": title_pad_pt,
                    "posX": t_px,
                    "posY": t_py,
                    "hasCustomPos": bool(getattr(t_art, "_bymp_custom_pos", False)),
                    "bbox": t_norm,
                    "isEmpty": False,
                }
            else:
                title_info = {
                    "text": "",
                    "fontsize": float(t_art.get_fontsize()),
                    "fontweight": "normal",
                    "color": _color_to_hex(t_art.get_color()),
                    "pad": title_pad_pt,
                    "posX": 0.5,
                    "posY": 1.05,
                    "hasCustomPos": False,
                    "bbox": {
                        "x": ax_norm["x"] + ax_norm["w"] * 0.2,
                        "y": max(0.0, ax_norm["y"] - 0.04),
                        "w": ax_norm["w"] * 0.6,
                        "h": 0.036,
                    },
                    "isEmpty": True,
                }

            # XLabel
            xl_art = ax.xaxis.label
            if xl_art.get_text().strip():
                xl_norm = _bbox_to_norm(xl_art.get_window_extent(renderer), fig_w, fig_h)
                xl_px, xl_py = _get_text_anchor_in(xl_art, ax.transAxes, (0.5, -0.1))
                xlabel_info = {
                    "text": xl_art.get_text(),
                    "fontsize": float(xl_art.get_fontsize()),
                    "fontweight": _weight_to_simple(xl_art.get_fontweight()),
                    "color": _color_to_hex(xl_art.get_color()),
                    "pad": float(ax.xaxis.labelpad),
                    "posX": xl_px,
                    "posY": xl_py,
                    "hasCustomPos": bool(getattr(xl_art, "_bymp_custom_pos", False)),
                    "bbox": xl_norm,
                    "isEmpty": False,
                }
            else:
                xlabel_info = {
                    "text": "",
                    "fontsize": float(xl_art.get_fontsize()),
                    "fontweight": "normal",
                    "color": _color_to_hex(xl_art.get_color()),
                    "pad": float(ax.xaxis.labelpad),
                    "posX": 0.5,
                    "posY": -0.1,
                    "hasCustomPos": False,
                    "bbox": {
                        "x": ax_norm["x"] + ax_norm["w"] * 0.25,
                        "y": min(0.96, ax_norm["y"] + ax_norm["h"] + 0.032),
                        "w": ax_norm["w"] * 0.5,
                        "h": 0.034,
                    },
                    "isEmpty": True,
                }

            # YLabel
            yl_art = ax.yaxis.label
            if yl_art.get_text().strip():
                yl_norm = _bbox_to_norm(yl_art.get_window_extent(renderer), fig_w, fig_h)
                yl_px, yl_py = _get_text_anchor_in(yl_art, ax.transAxes, (-0.1, 0.5))
                ylabel_info = {
                    "text": yl_art.get_text(),
                    "fontsize": float(yl_art.get_fontsize()),
                    "fontweight": _weight_to_simple(yl_art.get_fontweight()),
                    "color": _color_to_hex(yl_art.get_color()),
                    "pad": float(ax.yaxis.labelpad),
                    "posX": yl_px,
                    "posY": yl_py,
                    "hasCustomPos": bool(getattr(yl_art, "_bymp_custom_pos", False)),
                    "bbox": yl_norm,
                    "isEmpty": False,
                }
            else:
                ylabel_info = {
                    "text": "",
                    "fontsize": float(yl_art.get_fontsize()),
                    "fontweight": "normal",
                    "color": _color_to_hex(yl_art.get_color()),
                    "pad": float(ax.yaxis.labelpad),
                    "posX": -0.1,
                    "posY": 0.5,
                    "hasCustomPos": False,
                    "bbox": {
                        "x": max(0.0, ax_norm["x"] - 0.075),
                        "y": ax_norm["y"] + ax_norm["h"] * 0.25,
                        "w": 0.032,
                        "h": ax_norm["h"] * 0.5,
                    },
                    "isEmpty": True,
                }

            # Legend
            leg = ax.get_legend()
            if leg is not None:
                leg_bb_disp = leg.get_window_extent(renderer)
                leg_norm = _bbox_to_norm(leg_bb_disp, fig_w, fig_h)
                leg_texts = leg.get_texts()
                leg_fs = float(leg_texts[0].get_fontsize()) if leg_texts else float(getattr(leg, "_fontsize", 9.0))
                pad_px = float(getattr(leg, "borderaxespad", 0.5)) * float(getattr(leg, "_fontsize", leg_fs)) * (float(fig.get_dpi()) / 72.0)
                try:
                    anch = ax.transAxes.inverted().transform((leg_bb_disp.x0 - pad_px, leg_bb_disp.y0 - pad_px))
                    anch_x, anch_y = float(anch[0]), float(anch[1])
                except Exception:
                    anch_x, anch_y = 0.05, 0.80
                leg_ncol = int(getattr(leg, "_ncols", getattr(leg, "_ncol", 1)))
                leg_title = leg.get_title().get_text() if leg.get_title() is not None else ""
                legend_info = {
                    "exists": True,
                    "visible": bool(leg.get_visible()),
                    "bbox": leg_norm,
                    "anchorX": anch_x,
                    "anchorY": anch_y,
                    "loc": "lower left",
                    "frameOn": bool(leg.get_frame_on()),
                    "ncol": max(1, leg_ncol),
                    "fontsize": leg_fs,
                    "title": leg_title,
                }
            else:
                legend_info = {
                    "exists": False,
                    "visible": False,
                    "bbox": {"x": 0, "y": 0, "w": 0, "h": 0},
                    "anchorX": 0.6,
                    "anchorY": 0.75,
                    "loc": "lower left",
                    "frameOn": True,
                    "ncol": 1,
                    "fontsize": 9.0,
                    "title": "",
                }

            # Spines & Grid
            grid_meta = getattr(ax, "_bymp_grid_meta", None)
            if grid_meta is not None:
                g_vis = grid_meta["gridVisible"]
                g_ls = grid_meta["gridLinestyle"]
                g_alpha = grid_meta["gridAlpha"]
            else:
                g_lines = ax.get_xgridlines() + ax.get_ygridlines()
                g_vis = any(gl.get_visible() for gl in g_lines)
                g_ls = "--"
                g_alpha = 0.4
                for gl in g_lines:
                    if gl.get_visible():
                        g_ls = str(gl.get_linestyle() or ":")
                        g_alpha = float(gl.get_alpha() if gl.get_alpha() is not None else 0.4)
                        break

            spines_grid = {
                "top": bool(ax.spines["top"].get_visible()) if "top" in ax.spines else False,
                "right": bool(ax.spines["right"].get_visible()) if "right" in ax.spines else False,
                "bottom": bool(ax.spines["bottom"].get_visible()) if "bottom" in ax.spines else True,
                "left": bool(ax.spines["left"].get_visible()) if "left" in ax.spines else True,
                "gridVisible": bool(g_vis),
                "gridLinestyle": g_ls if g_ls in ("-", "--", ":", "-.") else ":",
                "gridAlpha": g_alpha,
            }

            # Script-native texts & studio-added texts/annotations on this axes
            script_texts = []
            added_texts = []
            added_anns = []
            for t_idx, t_art in enumerate(ax.texts):
                t_meta = getattr(t_art, "_bymp_text_meta", None)
                a_meta = getattr(t_art, "_bymp_ann_meta", None)
                if t_meta is not None:
                    tb = _text_ext_norm(t_art)
                    added_texts.append({**t_meta, "bbox": tb})
                elif a_meta is not None:
                    tb = _text_ext_norm(t_art)
                    tip_disp = ax.transData.transform((a_meta["xy"][0], a_meta["xy"][1]))
                    tip_norm = [float(tip_disp[0]) / fig_w, 1.0 - (float(tip_disp[1]) / fig_h)]
                    added_anns.append({**a_meta, "tipNorm": tip_norm, "textBbox": tb})
                elif getattr(t_art, "_bymp_internal_ref_label", False):
                    continue
                elif not isinstance(t_art, mtext.Annotation):
                    txt_val = str(t_art.get_text() or "")
                    if txt_val.strip():
                        tf = t_art.get_transform()
                        pos = t_art.get_position()
                        needs_ax_tf = False
                        if tf == ax.transAxes:
                            tx, ty = float(pos[0]), float(pos[1])
                        else:
                            needs_ax_tf = True
                            try:
                                disp_pt = tf.transform((float(pos[0]), float(pos[1])))
                                ax_pt = ax.transAxes.inverted().transform(disp_pt)
                                tx, ty = float(ax_pt[0]), float(ax_pt[1])
                            except Exception:
                                tx, ty = 0.05, 0.95
                        script_texts.append({
                            "elementId": f"stext_{t_idx}",
                            "textIndex": t_idx,
                            "text": txt_val,
                            "x": tx,
                            "y": ty,
                            "coordSpace": "axes",
                            "needsAxesTransform": needs_ax_tf,
                            "fontsize": float(t_art.get_fontsize()),
                            "fontweight": _weight_to_simple(t_art.get_fontweight()),
                            "color": _color_to_hex(t_art.get_color()),
                            "ha": _norm_ha(t_art.get_ha()),
                            "va": _norm_va(t_art.get_va()),
                            "visible": bool(t_art.get_visible()),
                            "hasBbox": t_art.get_bbox_patch() is not None,
                            "bbox": _text_ext_norm(t_art),
                        })

            # Reference markers (axvline, axhline, axvspan, axhspan)
            ref_markers_out = []
            for rm_art in getattr(ax, "_bymp_ref_markers", []):
                rm = getattr(rm_art, "_bymp_ref_meta", None)
                if rm is None:
                    continue
                mk = rm["markerKind"]
                v1 = float(rm["value"])
                v2 = float(rm["value2"]) if rm.get("value2") is not None else v1
                try:
                    if mk == "axvline":
                        pt = ax.transData.transform((v1, ax.get_ylim()[0]))
                        nx = max(ax_norm["x"], min(ax_norm["x"] + ax_norm["w"], float(pt[0]) / fig_w))
                        n_rect = {"x": max(0.0, nx - 0.006), "y": ax_norm["y"], "w": 0.012, "h": ax_norm["h"]}
                        n_center = [nx, ax_norm["y"] + ax_norm["h"] * 0.5]
                    elif mk == "axhline":
                        pt = ax.transData.transform((ax.get_xlim()[0], v1))
                        ny = max(ax_norm["y"], min(ax_norm["y"] + ax_norm["h"], 1.0 - float(pt[1]) / fig_h))
                        n_rect = {"x": ax_norm["x"], "y": max(0.0, ny - 0.006), "w": ax_norm["w"], "h": 0.012}
                        n_center = [ax_norm["x"] + ax_norm["w"] * 0.5, ny]
                    elif mk == "axvspan":
                        p1 = ax.transData.transform((min(v1, v2), ax.get_ylim()[0]))
                        p2 = ax.transData.transform((max(v1, v2), ax.get_ylim()[0]))
                        nx1 = max(ax_norm["x"], min(ax_norm["x"] + ax_norm["w"], float(p1[0]) / fig_w))
                        nx2 = max(ax_norm["x"], min(ax_norm["x"] + ax_norm["w"], float(p2[0]) / fig_w))
                        lo_x, hi_x = min(nx1, nx2), max(nx1, nx2)
                        n_rect = {"x": lo_x, "y": ax_norm["y"], "w": max(0.008, hi_x - lo_x), "h": ax_norm["h"]}
                        n_center = [(lo_x + hi_x) * 0.5, ax_norm["y"] + ax_norm["h"] * 0.5]
                    else:
                        p1 = ax.transData.transform((ax.get_xlim()[0], min(v1, v2)))
                        p2 = ax.transData.transform((ax.get_xlim()[0], max(v1, v2)))
                        ny1 = max(ax_norm["y"], min(ax_norm["y"] + ax_norm["h"], 1.0 - float(p1[1]) / fig_h))
                        ny2 = max(ax_norm["y"], min(ax_norm["y"] + ax_norm["h"], 1.0 - float(p2[1]) / fig_h))
                        lo_y, hi_y = min(ny1, ny2), max(ny1, ny2)
                        n_rect = {"x": ax_norm["x"], "y": lo_y, "w": ax_norm["w"], "h": max(0.008, hi_y - lo_y)}
                        n_center = [ax_norm["x"] + ax_norm["w"] * 0.5, (lo_y + hi_y) * 0.5]
                except Exception:
                    n_rect = dict(ax_norm)
                    n_center = [ax_norm["x"] + ax_norm["w"] * 0.5, ax_norm["y"] + ax_norm["h"] * 0.5]

                ref_markers_out.append({
                    **rm,
                    "normRect": n_rect,
                    "normCenter": n_center,
                })

            # Detect mappable (imshow or colormapped collection) for Colorbar & Colormap inspector
            mappable_info = None
            if roles[ax_idx] == "COLORBAR":
                cb_obj = getattr(ax, "_colorbar", None)
                cb_map = getattr(cb_obj, "mappable", None) if cb_obj is not None else None
                if cb_map is not None:
                    for h_idx, h_ax in enumerate(axes_list):
                        if cb_map in h_ax.images:
                            i_idx = list(h_ax.images).index(cb_map)
                            clim = cb_map.get_clim()
                            mappable_info = {
                                "hostAxesIndex": h_idx,
                                "mappableKind": "image",
                                "artistIndex": i_idx,
                                "cmap": str(cb_map.get_cmap().name),
                                "vmin": float(clim[0]) if clim and clim[0] is not None else 0.0,
                                "vmax": float(clim[1]) if clim and clim[1] is not None else 1.0,
                                "colorbarAxesIndex": ax_idx,
                            }
                            break
                        if cb_map in h_ax.collections:
                            c_idx = list(h_ax.collections).index(cb_map)
                            clim = cb_map.get_clim()
                            mappable_info = {
                                "hostAxesIndex": h_idx,
                                "mappableKind": "collection",
                                "artistIndex": c_idx,
                                "cmap": str(cb_map.get_cmap().name),
                                "vmin": float(clim[0]) if clim and clim[0] is not None else 0.0,
                                "vmax": float(clim[1]) if clim and clim[1] is not None else 1.0,
                                "colorbarAxesIndex": ax_idx,
                            }
                            break
            else:
                if len(ax.images) > 0:
                    m0 = ax.images[0]
                    clim = m0.get_clim()
                    cb_idx = None
                    for c_ax_idx, c_ax in enumerate(axes_list):
                        cb_obj = getattr(c_ax, "_colorbar", None)
                        if cb_obj is not None and getattr(cb_obj, "mappable", None) is m0:
                            cb_idx = c_ax_idx
                            break
                    mappable_info = {
                        "hostAxesIndex": ax_idx,
                        "mappableKind": "image",
                        "artistIndex": 0,
                        "cmap": str(m0.get_cmap().name),
                        "vmin": float(clim[0]) if clim and clim[0] is not None else 0.0,
                        "vmax": float(clim[1]) if clim and clim[1] is not None else 1.0,
                        "colorbarAxesIndex": cb_idx,
                    }
                else:
                    for c_idx, c_art in enumerate(ax.collections):
                        if c_art.get_array() is not None:
                            clim = c_art.get_clim()
                            cb_idx = None
                            for c_ax_idx, c_ax in enumerate(axes_list):
                                cb_obj = getattr(c_ax, "_colorbar", None)
                                if cb_obj is not None and getattr(cb_obj, "mappable", None) is c_art:
                                    cb_idx = c_ax_idx
                                    break
                            mappable_info = {
                                "hostAxesIndex": ax_idx,
                                "mappableKind": "collection",
                                "artistIndex": c_idx,
                                "cmap": str(c_art.get_cmap().name),
                                "vmin": float(clim[0]) if clim and clim[0] is not None else 0.0,
                                "vmax": float(clim[1]) if clim and clim[1] is not None else 1.0,
                                "colorbarAxesIndex": cb_idx,
                            }
                            break

            pos_bounds = [
                float(ax_bb_disp.x0) / fig_w,
                float(ax_bb_disp.y0) / fig_h,
                float(ax_bb_disp.width) / fig_w,
                float(ax_bb_disp.height) / fig_h,
            ]

            out_axes.append({
                "axesIndex": ax_idx,
                "role": roles[ax_idx],
                "visible": bool(ax.get_visible()),
                "bbox": ax_norm,
                "posBounds": pos_bounds,
                "xlim": [float(ax.get_xlim()[0]), float(ax.get_xlim()[1])],
                "ylim": [float(ax.get_ylim()[0]), float(ax.get_ylim()[1])],
                "xscale": str(ax.get_xscale()),
                "yscale": str(ax.get_yscale()),
                "xIsDate": False,
                "yIsDate": False,
                "title": title_info,
                "xlabel": xlabel_info,
                "ylabel": ylabel_info,
                "legend": legend_info,
                "xticks": _extract_tick_info(ax, "x", renderer, fig_w, fig_h, ax_norm),
                "yticks": _extract_tick_info(ax, "y", renderer, fig_w, fig_h, ax_norm),
                "spinesGrid": spines_grid,
                "series": _extract_series(ax, renderer, fig_w, fig_h, ax_norm),
                "scriptTexts": script_texts,
                "addedTexts": added_texts,
                "addedAnnotations": added_anns,
                "referenceMarkers": ref_markers_out,
                "mappable": mappable_info,
                "pairedAxesIndex": None,
            })
            out_axes[-1]["xIsDate"] = out_axes[-1]["xticks"]["isDate"]
            out_axes[-1]["yIsDate"] = out_axes[-1]["yticks"]["isDate"]

        # Pair co-located PRIMARY <-> TWIN axes for Twin-Axis Inspector navigation
        for oa in out_axes:
            if oa["role"] == "TWIN":
                for cand in out_axes:
                    if (
                        cand["role"] == "PRIMARY"
                        and abs(cand["bbox"]["x"] - oa["bbox"]["x"]) < 0.02
                        and abs(cand["bbox"]["y"] - oa["bbox"]["y"]) < 0.02
                        and abs(cand["bbox"]["w"] - oa["bbox"]["w"]) < 0.02
                        and abs(cand["bbox"]["h"] - oa["bbox"]["h"]) < 0.02
                    ):
                        oa["pairedAxesIndex"] = cand["axesIndex"]
                        cand["pairedAxesIndex"] = oa["axesIndex"]
                        break

        # Figure-level legends (created via fig.legend(...))
        figure_legends = []
        for fleg_idx, fleg in enumerate(getattr(fig, "legends", [])):
            try:
                fleg_bb_disp = fleg.get_window_extent(renderer)
                fleg_norm = _bbox_to_norm(fleg_bb_disp, fig_w, fig_h)
                fleg_texts = fleg.get_texts()
                fleg_fs = float(fleg_texts[0].get_fontsize()) if fleg_texts else float(getattr(fleg, "_fontsize", 9.5))
                fpad_px = float(getattr(fleg, "borderaxespad", 0.5)) * float(getattr(fleg, "_fontsize", fleg_fs)) * (float(fig.get_dpi()) / 72.0)
                try:
                    fanch = fig.transFigure.inverted().transform((fleg_bb_disp.x0 - fpad_px, fleg_bb_disp.y0 - fpad_px))
                    fanch_x, fanch_y = float(fanch[0]), float(fanch[1])
                except Exception:
                    fanch_x, fanch_y = 0.1, 0.9
                fleg_ncol = int(getattr(fleg, "_ncols", getattr(fleg, "_ncol", 1)))
                fleg_title = fleg.get_title().get_text() if fleg.get_title() is not None else ""
                figure_legends.append({
                    "legendIndex": fleg_idx,
                    "elementId": f"fig_legend_{fleg_idx}",
                    "exists": True,
                    "visible": bool(fleg.get_visible()),
                    "bbox": fleg_norm,
                    "anchorX": fanch_x,
                    "anchorY": fanch_y,
                    "loc": "lower left",
                    "frameOn": bool(fleg.get_frame_on()),
                    "ncol": max(1, fleg_ncol),
                    "fontsize": fleg_fs,
                    "title": fleg_title,
                })
            except Exception:
                pass

        out_figures.append({
            "figIndex": fig_idx,
            "figNumber": int(fig.number),
            "widthPx": int(fig_w),
            "heightPx": int(fig_h),
            "dpi": float(fig.get_dpi()),
            "figsize": [float(fig.get_figwidth()), float(fig.get_figheight())],
            "fontFamily": getattr(fig, "_bymp_font_family", "sans-serif"),
            "layoutEngine": le,
            "margins": margins,
            "suptitle": sup_info,
            "axes": out_axes,
            "figureLegends": figure_legends,
            "scriptTexts": fig_script_texts,
            "addedTexts": fig_added_texts,
            "imageBase64": img_b64,
        })

    return out_figures


def _can_fast_apply_style(prev_cmds, new_cmds):
    """
    Return delta StyleSeries commands if new_cmds can be applied 100% identically
    in place onto live figures without re-executing the full user script.
    Returns None whenever a full deterministic replay is required (e.g. Undo/Reset,
    layout changes, deletions, or unsetting a previously set style field).
    """
    if prev_cmds is None or not _BYMP_SESSION.get("figures"):
        return None
    if len(new_cmds) == len(prev_cmds) + 1:
        if new_cmds[:-1] == prev_cmds and new_cmds[-1].get("type") == "StyleSeries":
            return [new_cmds[-1]]
        return None
    if len(new_cmds) == len(prev_cmds):
        diffs = []
        for idx, (old_c, new_c) in enumerate(zip(prev_cmds, new_cmds)):
            if old_c == new_c:
                continue
            if old_c.get("type") != "StyleSeries" or new_c.get("type") != "StyleSeries":
                return None
            if (
                old_c.get("target") != new_c.get("target")
                or old_c.get("seriesKind") != new_c.get("seriesKind")
                or old_c.get("artistIndex") != new_c.get("artistIndex")
            ):
                return None
            # Ensure no previously set key was removed/unset back to baseline
            for k, v in old_c.items():
                if v is not None and new_c.get(k) is None:
                    return None
            # Ensure no subsequent command depends on or overrides this series
            for later in new_cmds[idx + 1 :]:
                if later.get("type") in (
                    "StyleSeries",
                    "StyleLegend",
                    "DeleteSeries",
                    "RemoveAxes",
                    "SyncAllAxes",
                ):
                    return None
            diffs.append(new_c)
        return diffs if diffs else []
    return None


def bymp_load_script(base_script, commands_json, script_name="user_script.py"):
    commands = json.loads(commands_json) if commands_json else []
    rng_py = random.getstate()
    rng_np = np.random.get_state()
    ins_line, ins_indent = find_insertion_point(base_script)

    _close_session_figures()
    figures, recorded_exports, stdout_txt = _exec_script_harness(
        base_script, rng_py, rng_np, script_name
    )
    _BYMP_SESSION["base_script"] = base_script
    _BYMP_SESSION["script_name"] = script_name or "user_script.py"
    _BYMP_SESSION["rng_py"] = rng_py
    _BYMP_SESSION["rng_np"] = rng_np
    _BYMP_SESSION["recorded_exports"] = recorded_exports
    _BYMP_SESSION["insertion_line"] = ins_line
    _BYMP_SESSION["insertion_indent"] = ins_indent
    _BYMP_SESSION["stdout"] = stdout_txt

    # Snapshot pristine baseline scene graph before commands
    baseline_figures = _introspect_figures(figures)

    if commands:
        _apply_commands_to_figures(figures, commands)
        current_figures = _introspect_figures(figures)
    else:
        current_figures = baseline_figures

    _BYMP_SESSION["figures"] = figures
    _BYMP_SESSION["applied_commands"] = commands

    return json.dumps({
        "scene": {
            "figures": current_figures,
            "recordedExports": recorded_exports,
            "insertionLine": ins_line,
            "insertionIndent": ins_indent,
            "stdout": stdout_txt,
        },
        "baselineFigures": [
            {k: v for k, v in f.items() if k != "imageBase64"} for f in baseline_figures
        ],
    })


def bymp_apply_commands(commands_json):
    commands = json.loads(commands_json) if commands_json else []
    delta_style = _can_fast_apply_style(_BYMP_SESSION.get("applied_commands"), commands)
    if delta_style is not None:
        figures = _BYMP_SESSION["figures"]
        if delta_style:
            _apply_commands_to_figures(figures, delta_style)
        _BYMP_SESSION["applied_commands"] = commands
        current_figures = _introspect_figures(figures)
    else:
        _close_session_figures()
        figures, _, _ = _exec_script_harness(
            _BYMP_SESSION["base_script"],
            _BYMP_SESSION["rng_py"],
            _BYMP_SESSION["rng_np"],
            _BYMP_SESSION.get("script_name", "user_script.py"),
        )
        if commands:
            _apply_commands_to_figures(figures, commands)
        _BYMP_SESSION["figures"] = figures
        _BYMP_SESSION["applied_commands"] = commands
        current_figures = _introspect_figures(figures)

    return json.dumps({
        "figures": current_figures,
        "recordedExports": _BYMP_SESSION["recorded_exports"],
        "insertionLine": _BYMP_SESSION["insertion_line"],
        "insertionIndent": _BYMP_SESSION["insertion_indent"],
        "stdout": _BYMP_SESSION["stdout"],
    })


def bymp_export_figure(fig_index, fmt, dpi, bbox_inches, pad_inches, transparent):
    figures = _BYMP_SESSION["figures"]
    if fig_index < 0 or fig_index >= len(figures):
        raise ValueError(f"Figure index {fig_index} out of range")
    allowed_formats = {"pdf", "svg", "eps", "png", "tiff"}
    safe_fmt = str(fmt or "png").lower()
    if safe_fmt not in allowed_formats:
        raise ValueError(f"Unsupported export format: {safe_fmt}")
    safe_dpi = max(72.0, min(1200.0, float(dpi)))
    safe_pad = max(0.0, min(5.0, float(pad_inches)))
    fig = figures[fig_index]
    buf = io.BytesIO()
    save_kw = {
        "format": safe_fmt,
        "dpi": safe_dpi,
        "pad_inches": safe_pad,
        "transparent": bool(transparent),
    }
    if bbox_inches == "tight":
        save_kw["bbox_inches"] = "tight"
    fig.savefig(buf, **save_kw)
    buf.seek(0)
    return base64.b64encode(buf.read()).decode("ascii")


def bymp_verify_parity(fig_index, patched_script):
    """Run the complete standalone patched script in isolation and pixel-diff vs live studio figure."""
    studio_figs = _BYMP_SESSION["figures"]
    if fig_index < 0 or fig_index >= len(studio_figs):
        raise ValueError("No active figure to verify.")

    studio_fig = studio_figs[fig_index]
    studio_fig.canvas.draw()
    studio_rgba = np.asarray(studio_fig.canvas.buffer_rgba(), dtype=np.uint8).copy()
    s_buf = io.BytesIO()
    studio_fig.savefig(s_buf, format="png", dpi=studio_fig.get_dpi())
    s_buf.seek(0)
    studio_png = base64.b64encode(s_buf.read()).decode("ascii")

    # Execute standalone patched script in a completely fresh namespace (no PlotSmith command replay)
    _BYMP_SESSION["applied_commands"] = None
    standalone_figs, _, _ = _exec_script_harness(
        patched_script,
        _BYMP_SESSION["rng_py"],
        _BYMP_SESSION["rng_np"],
        _BYMP_SESSION.get("script_name", "user_script.py"),
    )
    if fig_index >= len(standalone_figs):
        raise ValueError("Standalone script produced fewer figures than expected.")

    sa_fig = standalone_figs[fig_index]
    sa_fig.canvas.draw()
    sa_rgba = np.asarray(sa_fig.canvas.buffer_rgba(), dtype=np.uint8).copy()
    sa_buf = io.BytesIO()
    sa_fig.savefig(sa_buf, format="png", dpi=sa_fig.get_dpi())
    sa_buf.seek(0)
    standalone_png = base64.b64encode(sa_buf.read()).decode("ascii")

    # Restore studio figures so worker stays on studio state
    # (Re-assigning standalone_figs is actually identical if parity passes, but keep session clean)
    if studio_rgba.shape != sa_rgba.shape:
        return json.dumps({
            "passed": False,
            "mae": 1.0,
            "maxDelta": 255,
            "matchPercent": 0.0,
            "studioPng": studio_png,
            "standalonePng": standalone_png,
            "diffPng": standalone_png,
            "error": f"Dimension mismatch: studio {studio_rgba.shape[:2]} vs standalone {sa_rgba.shape[:2]}",
        })

    diff = np.abs(studio_rgba.astype(np.float32) - sa_rgba.astype(np.float32))
    mae = float(np.mean(diff) / 255.0)
    max_delta = int(np.max(diff))
    pixel_delta = np.max(diff[:, :, :3], axis=2)
    match_pct = float(np.mean(pixel_delta <= 1.0) * 100.0)

    # Render clear diff visualization (soft grayscale background + vivid crimson highlights for deltas)
    gray = (0.299 * studio_rgba[:, :, 0] + 0.587 * studio_rgba[:, :, 1] + 0.114 * studio_rgba[:, :, 2])
    vis = np.zeros_like(studio_rgba)
    faded = np.clip(225 + (gray - 225) * 0.22, 0, 255).astype(np.uint8)
    vis[:, :, 0] = faded
    vis[:, :, 1] = faded
    vis[:, :, 2] = faded
    vis[:, :, 3] = 255

    mask = pixel_delta > 1.0
    if np.any(mask):
        intensity = np.clip(pixel_delta[mask] * 4.0, 90, 255).astype(np.uint8)
        vis[mask, 0] = 220
        vis[mask, 1] = np.clip(255 - intensity, 20, 180).astype(np.uint8)
        vis[mask, 2] = 38

    # Encode diff visualization via matplotlib imsave
    diff_buf = io.BytesIO()
    plt.imsave(diff_buf, vis, format="png")
    diff_buf.seek(0)
    diff_png = base64.b64encode(diff_buf.read()).decode("ascii")

    return json.dumps({
        "passed": mae < 1e-3,
        "mae": mae,
        "maxDelta": max_delta,
        "matchPercent": match_pct,
        "studioPng": studio_png,
        "standalonePng": standalone_png,
        "diffPng": diff_png,
    })
`;
