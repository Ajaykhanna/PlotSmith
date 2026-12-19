import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CopyCheck,
  Link2,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  COLORMAP_OPTIONS,
  MATHTEXT_SYMBOLS,
} from '../core/presets';
import { ColorInput } from './ColorInput';
import {
  ArtistTarget,
  AxesInfo,
  EditCommand,
  FigureInfo,
  FontFamilyValue,
  LineStyleValue,
  ReferenceMarkerInfo,
  ReferenceMarkerKind,
} from '../core/types';

/* ==================== Helper: Insert text at cursor ==================== */

export function insertTokenAtCursor(
  input: HTMLInputElement | HTMLTextAreaElement | null,
  currentValue: string,
  token: string,
  onChange: (next: string) => void
): void {
  if (!input) {
    onChange(currentValue + token);
    return;
  }
  const start = input.selectionStart ?? currentValue.length;
  const end = input.selectionEnd ?? currentValue.length;
  const next = currentValue.slice(0, start) + token + currentValue.slice(end);
  onChange(next);
  requestAnimationFrame(() => {
    input.focus();
    const pos = start + token.length;
    input.setSelectionRange(pos, pos);
  });
}

/* ==================== 1. LaTeX / MathText Quick Helper ==================== */

interface MathTextBarProps {
  onInsert: (token: string) => void;
  compact?: boolean;
}

export const MathTextBar: React.FC<MathTextBarProps> = ({ onInsert, compact }) => {
  return (
    <div
      className={`flex flex-wrap items-center gap-1 ${compact ? 'pt-1' : 'pt-1.5'}`}
      aria-label="Insert scientific or MathText symbol"
    >
      {MATHTEXT_SYMBOLS.map((sym) => (
        <button
          key={sym.label}
          type="button"
          title={sym.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onInsert(sym.insert)}
          className={`font-mono border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-700 rounded transition-colors cursor-pointer ${
            compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[11px]'
          }`}
        >
          {sym.label}
        </button>
      ))}
    </div>
  );
};

/* ==================== 2. Figure Dimensions & Aspect Ratio ==================== */

type SizeUnit = 'in' | 'cm' | 'mm';

const UNIT_FACTORS: Record<SizeUnit, number> = {
  in: 1,
  cm: 2.54,
  mm: 25.4,
};

interface FigureDimensionsSectionProps {
  figure: FigureInfo;
  baselineFigure?: FigureInfo | null;
  onCommitCommand: (cmd: EditCommand) => void;
}

export const FigureDimensionsSection: React.FC<FigureDimensionsSectionProps> = ({
  figure,
  baselineFigure,
  onCommitCommand,
}) => {
  const [unit, setUnit] = useState<SizeUnit>('in');
  const [lockAspect, setLockAspect] = useState(false);
  const [widthStr, setWidthStr] = useState('');
  const [heightStr, setHeightStr] = useState('');

  const curW = figure.figsize[0];
  const curH = figure.figsize[1];
  const factor = UNIT_FACTORS[unit];
  const decimals = unit === 'mm' ? 1 : 2;

  useEffect(() => {
    setWidthStr((curW * factor).toFixed(decimals));
    setHeightStr((curH * factor).toFixed(decimals));
  }, [curW, curH, factor, decimals]);

  const commitSize = (wIn: number, hIn: number) => {
    const safeW = Number(Math.max(1.2, Math.min(24, wIn)).toFixed(3));
    const safeH = Number(Math.max(1.0, Math.min(24, hIn)).toFixed(3));
    onCommitCommand({
      type: 'SetFigureSize',
      target: { figIndex: figure.figIndex, axesIndex: null, kind: 'figure' },
      widthInches: safeW,
      heightInches: safeH,
    });
  };

  const applyInputs = (changed: 'w' | 'h', rawW: string, rawH: string) => {
    const parsedW = parseFloat(rawW);
    const parsedH = parseFloat(rawH);
    if (!Number.isFinite(parsedW) || !Number.isFinite(parsedH) || parsedW <= 0 || parsedH <= 0) {
      return;
    }
    let nextW = parsedW / factor;
    let nextH = parsedH / factor;
    if (lockAspect && curW > 0 && curH > 0) {
      const ratio = curW / curH;
      if (changed === 'w') {
        nextH = nextW / ratio;
      } else {
        nextW = nextH * ratio;
      }
    }
    commitSize(nextW, nextH);
  };

  const hasBaselineDiff =
    baselineFigure != null &&
    (Math.abs(baselineFigure.figsize[0] - curW) > 0.02 ||
      Math.abs(baselineFigure.figsize[1] - curH) > 0.02);

  return (
    <div className="space-y-2.5 pb-4 border-b border-slate-200">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">Figure Dimensions</h3>
        <div className="flex items-center gap-1">
          <div className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5">
            {(['in', 'cm', 'mm'] as SizeUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={`px-1.5 py-0.5 text-[10px] font-mono rounded-xs transition-colors cursor-pointer ${
                  unit === u
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setLockAspect((v) => !v)}
            title={lockAspect ? 'Aspect ratio locked' : 'Lock aspect ratio'}
            aria-pressed={lockAspect}
            className={`p-1 rounded border transition-colors cursor-pointer ${
              lockAspect
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
            }`}
          >
            {lockAspect ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-500 mb-0.5">Width ({unit})</label>
          <input
            type="number"
            step={unit === 'mm' ? 1 : 0.1}
            value={widthStr}
            onChange={(e) => setWidthStr(e.target.value)}
            onBlur={() => applyInputs('w', widthStr, heightStr)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyInputs('w', widthStr, heightStr);
            }}
            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-0.5">Height ({unit})</label>
          <input
            type="number"
            step={unit === 'mm' ? 1 : 0.1}
            value={heightStr}
            onChange={(e) => setHeightStr(e.target.value)}
            onBlur={() => applyInputs('h', widthStr, heightStr)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyInputs('h', widthStr, heightStr);
            }}
            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
        <span>
          {curW.toFixed(2)}&Prime; × {curH.toFixed(2)}&Prime; ({(curW * 25.4).toFixed(0)} ×{' '}
          {(curH * 25.4).toFixed(0)} mm)
        </span>
        {hasBaselineDiff && baselineFigure && (
          <button
            type="button"
            onClick={() => commitSize(baselineFigure.figsize[0], baselineFigure.figsize[1])}
            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-sans cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        )}
      </div>
    </div>
  );
};

/* ==================== 4. Font Family & Multi-Subplot Style Sync ==================== */

interface FigureFontSectionProps {
  figure: FigureInfo;
  onCommitCommand: (cmd: EditCommand) => void;
}

export const FigureFontSection: React.FC<FigureFontSectionProps> = ({
  figure,
  onCommitCommand,
}) => {
  const activeFont: FontFamilyValue = figure.fontFamily ?? 'sans-serif';
  const fonts: { id: FontFamilyValue; label: string; sample: string }[] = [
    { id: 'sans-serif', label: 'Sans-Serif', sample: 'Aa' },
    { id: 'serif', label: 'Serif', sample: 'Aa' },
    { id: 'monospace', label: 'Mono', sample: 'Aa' },
  ];

  return (
    <div className="space-y-1.5 pb-4 border-b border-slate-200">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">Figure Font Family</h3>
        <span className="text-[11px] font-mono text-slate-400">{activeFont}</span>
      </div>
      <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
        {fonts.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() =>
              onCommitCommand({
                type: 'SetFontFamily',
                target: { figIndex: figure.figIndex, axesIndex: null, kind: 'figure' },
                fontFamily: f.id,
              })
            }
            className={`py-1.5 px-2 text-xs rounded transition-colors cursor-pointer ${
              activeFont === f.id
                ? 'bg-white text-slate-900 shadow-xs font-medium'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>
  );
};

interface MultiSubplotSyncProps {
  figure: FigureInfo;
  sourceAxes: AxesInfo;
  onCommitBatch: (cmds: EditCommand[]) => void;
}

export const MultiSubplotSyncControls: React.FC<MultiSubplotSyncProps> = ({
  figure,
  sourceAxes,
  onCommitBatch,
}) => {
  const peers = figure.axes.filter(
    (a) => a.visible !== false && a.role === 'PRIMARY' && a.axesIndex !== sourceAxes.axesIndex
  );
  if (peers.length === 0) return null;

  const syncSpinesGrid = () => {
    const sg = sourceAxes.spinesGrid;
    const cmds: EditCommand[] = peers.map((ax) => ({
      type: 'SetSpinesGrid',
      target: { figIndex: figure.figIndex, axesIndex: ax.axesIndex, kind: 'axes' },
      top: sg.top,
      right: sg.right,
      bottom: sg.bottom,
      left: sg.left,
      gridVisible: sg.gridVisible,
      gridLinestyle: sg.gridLinestyle,
      gridAlpha: sg.gridAlpha,
    }));
    onCommitBatch(cmds);
  };

  const syncTicks = () => {
    const cmds: EditCommand[] = [];
    for (const ax of peers) {
      cmds.push({
        type: 'SetTicks',
        target: { figIndex: figure.figIndex, axesIndex: ax.axesIndex, kind: 'xticks' },
        axis: 'x',
        mode: ax.xticks.mode,
        minorTicks: sourceAxes.xticks.minorTicks,
        rotation: sourceAxes.xticks.rotation,
        fontsize: sourceAxes.xticks.fontsize,
        direction: sourceAxes.xticks.direction,
      });
      cmds.push({
        type: 'SetTicks',
        target: { figIndex: figure.figIndex, axesIndex: ax.axesIndex, kind: 'yticks' },
        axis: 'y',
        mode: ax.yticks.mode,
        minorTicks: sourceAxes.yticks.minorTicks,
        rotation: sourceAxes.yticks.rotation,
        fontsize: sourceAxes.yticks.fontsize,
        direction: sourceAxes.yticks.direction,
      });
    }
    onCommitBatch(cmds);
  };

  const syncXLim = () => {
    const cmds: EditCommand[] = peers.map((ax) => ({
      type: 'SetAxisLimits',
      target: { figIndex: figure.figIndex, axesIndex: ax.axesIndex, kind: 'axes' },
      axis: 'x',
      min: sourceAxes.xlim[0],
      max: sourceAxes.xlim[1],
    }));
    onCommitBatch(cmds);
  };

  const syncYLim = () => {
    const cmds: EditCommand[] = peers.map((ax) => ({
      type: 'SetAxisLimits',
      target: { figIndex: figure.figIndex, axesIndex: ax.axesIndex, kind: 'axes' },
      axis: 'y',
      min: sourceAxes.ylim[0],
      max: sourceAxes.ylim[1],
    }));
    onCommitBatch(cmds);
  };

  return (
    <div className="space-y-2 pt-3 border-t border-slate-200">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <CopyCheck className="w-3.5 h-3.5 text-blue-600" />
          Apply to All {peers.length + 1} Panels
        </span>
        <span className="text-[11px] font-mono text-slate-400">from Ax {sourceAxes.axesIndex}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={syncSpinesGrid}
          className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-md transition-colors cursor-pointer"
        >
          Sync Spines &amp; Grid
        </button>
        <button
          type="button"
          onClick={syncTicks}
          className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-md transition-colors cursor-pointer"
        >
          Sync Tick Style
        </button>
        <button
          type="button"
          onClick={syncXLim}
          className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-md transition-colors cursor-pointer"
        >
          Share X-Limits
        </button>
        <button
          type="button"
          onClick={syncYLim}
          className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-md transition-colors cursor-pointer"
        >
          Share Y-Limits
        </button>
      </div>
    </div>
  );
};

/* ==================== 5. Twin-Axis Inspector Banner ==================== */

interface TwinAxisBannerProps {
  figure: FigureInfo;
  axes: AxesInfo;
  onSelectTarget: (target: ArtistTarget) => void;
}

export const TwinAxisBanner: React.FC<TwinAxisBannerProps> = ({
  figure,
  axes,
  onSelectTarget,
}) => {
  const pairedIdx = axes.pairedAxesIndex;
  if (pairedIdx == null && axes.role !== 'TWIN') return null;

  const pairedAxes = pairedIdx != null ? figure.axes.find((a) => a.axesIndex === pairedIdx) : null;
  if (!pairedAxes) return null;

  const isTwin = axes.role === 'TWIN';

  return (
    <div className="p-2.5 rounded-md border border-blue-200 bg-blue-50/50 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900">
          <Link2 className="w-3.5 h-3.5 text-blue-600" />
          {isTwin ? `Secondary Twin Axes (Ax ${axes.axesIndex})` : `Paired Twin Axes (Ax ${pairedAxes.axesIndex})`}
        </span>
        <button
          type="button"
          onClick={() =>
            onSelectTarget({
              figIndex: figure.figIndex,
              axesIndex: pairedAxes.axesIndex,
              kind: 'axes',
            })
          }
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-100 rounded transition-colors cursor-pointer"
        >
          <ArrowLeftRight className="w-3 h-3" />
          {isTwin ? `Primary Ax ${pairedAxes.axesIndex}` : `Twin Ax ${pairedAxes.axesIndex}`}
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            onSelectTarget({
              figIndex: figure.figIndex,
              axesIndex: isTwin ? axes.axesIndex : pairedAxes.axesIndex,
              kind: 'ylabel',
            })
          }
          className="flex-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded transition-colors cursor-pointer"
        >
          Edit Twin Y-Label
        </button>
        <button
          type="button"
          onClick={() =>
            onSelectTarget({
              figIndex: figure.figIndex,
              axesIndex: isTwin ? axes.axesIndex : pairedAxes.axesIndex,
              kind: 'yticks',
            })
          }
          className="flex-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded transition-colors cursor-pointer"
        >
          Edit Twin Ticks
        </button>
      </div>
    </div>
  );
};

/* ==================== 6. Colorbar & Mappable Inspector ==================== */

interface ColorbarMappableSectionProps {
  figure: FigureInfo;
  axes: AxesInfo;
  onSelectTarget: (target: ArtistTarget) => void;
  onCommitCommand: (cmd: EditCommand) => void;
}

export const ColorbarMappableSection: React.FC<ColorbarMappableSectionProps> = ({
  figure,
  axes,
  onSelectTarget,
  onCommitCommand,
}) => {
  const mappable = axes.mappable;
  const [vminStr, setVminStr] = useState(mappable ? String(Number(mappable.vmin.toPrecision(5))) : '0');
  const [vmaxStr, setVmaxStr] = useState(mappable ? String(Number(mappable.vmax.toPrecision(5))) : '1');

  useEffect(() => {
    if (!mappable) return;
    setVminStr(String(Number(mappable.vmin.toPrecision(5))));
    setVmaxStr(String(Number(mappable.vmax.toPrecision(5))));
  }, [mappable]);

  if (!mappable) return null;

  const commitMappable = (cmap: string, vmin: number, vmax: number) => {
    if (!Number.isFinite(vmin) || !Number.isFinite(vmax) || vmin >= vmax) return;
    onCommitCommand({
      type: 'StyleMappable',
      target: {
        figIndex: figure.figIndex,
        axesIndex: mappable.hostAxesIndex,
        kind: 'axes',
      },
      hostAxesIndex: mappable.hostAxesIndex,
      mappableKind: mappable.mappableKind,
      artistIndex: mappable.artistIndex,
      cmap,
      vmin,
      vmax,
    });
  };

  const applyClim = () => {
    const lo = parseFloat(vminStr);
    const hi = parseFloat(vmaxStr);
    commitMappable(mappable.cmap, lo, hi);
  };

  const hostAxes = figure.axes.find((a) => a.axesIndex === mappable.hostAxesIndex);
  const placeColorbar = (side: 'right' | 'left' | 'top' | 'bottom') => {
    if (!hostAxes || axes.role !== 'COLORBAR') return;
    const [hx, hy, hw, hh] = hostAxes.posBounds;
    const gap = 0.018;
    const thicknessV = 0.025;
    const thicknessH = 0.03;
    let x = hx + hw + gap;
    let y = hy;
    let w = thicknessV;
    let h = hh;
    if (side === 'left') {
      x = Math.max(0.02, hx - gap - thicknessV);
      y = hy;
      w = thicknessV;
      h = hh;
    } else if (side === 'top') {
      x = hx;
      y = Math.min(0.95 - thicknessH, hy + hh + gap);
      w = hw;
      h = thicknessH;
    } else if (side === 'bottom') {
      x = hx;
      y = Math.max(0.02, hy - gap - thicknessH - 0.05);
      w = hw;
      h = thicknessH;
    } else {
      x = Math.min(0.96 - thicknessV, hx + hw + gap);
    }
    onCommitCommand({
      type: 'MoveAxes',
      target: { figIndex: figure.figIndex, axesIndex: axes.axesIndex, kind: 'axes' },
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
    });
  };

  return (
    <div className="space-y-3 pt-3 border-t border-slate-200">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <Palette className="w-3.5 h-3.5 text-blue-600" />
          {axes.role === 'COLORBAR' ? 'Colorbar & Colormap' : 'Colormap & Scale'}
        </span>
        {axes.role === 'COLORBAR' && hostAxes ? (
          <button
            type="button"
            onClick={() =>
              onSelectTarget({
                figIndex: figure.figIndex,
                axesIndex: hostAxes.axesIndex,
                kind: 'axes',
              })
            }
            className="text-[11px] text-blue-600 hover:underline cursor-pointer"
          >
            Host Ax {hostAxes.axesIndex}
          </button>
        ) : mappable.colorbarAxesIndex != null ? (
          <button
            type="button"
            onClick={() =>
              onSelectTarget({
                figIndex: figure.figIndex,
                axesIndex: mappable.colorbarAxesIndex!,
                kind: 'axes',
              })
            }
            className="text-[11px] text-blue-600 hover:underline cursor-pointer"
          >
            Colorbar Ax {mappable.colorbarAxesIndex}
          </button>
        ) : null}
      </div>

      {/* Colormap Picker */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-600">Colormap (cmap)</span>
          <span className="font-mono text-[11px] text-slate-500">{mappable.cmap}</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {COLORMAP_OPTIONS.map((cm) => {
            const active = mappable.cmap.toLowerCase() === cm.name.toLowerCase();
            return (
              <button
                key={cm.name}
                type="button"
                onClick={() => commitMappable(cm.name, mappable.vmin, mappable.vmax)}
                className={`px-2 py-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div
                  className="h-2.5 w-full rounded-xs border border-black/10"
                  style={{ background: cm.gradient }}
                />
                <span className="block text-[10px] font-mono text-slate-700 mt-1 truncate">
                  {cm.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* vmin / vmax */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] text-slate-500 mb-0.5">vmin</label>
          <input
            type="number"
            step="any"
            value={vminStr}
            onChange={(e) => setVminStr(e.target.value)}
            onBlur={applyClim}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyClim();
            }}
            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-0.5">vmax</label>
          <input
            type="number"
            step="any"
            value={vmaxStr}
            onChange={(e) => setVmaxStr(e.target.value)}
            onBlur={applyClim}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyClim();
            }}
            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {/* Colorbar Side Placement Presets */}
      {axes.role === 'COLORBAR' && hostAxes && (
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600">Snap Colorbar Side</label>
          <div className="grid grid-cols-4 gap-1">
            {(['right', 'left', 'top', 'bottom'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => placeColorbar(side)}
                className="py-1 text-[11px] font-medium capitalize text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors cursor-pointer"
              >
                {side}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            Drag the colorbar frame or corner handles on the canvas to fine-tune width and length.
          </p>
        </div>
      )}
    </div>
  );
};

/* ==================== 7. Reference Lines & Shaded Regions ==================== */

const REF_SWATCHES = ['#DC2626', '#2563EB', '#0F766E', '#D97706', '#7C3AED', '#0F172A'];

function computeMidpoint(lim: [number, number], scale: string): [number, number, number] {
  const [lo, hi] = lim;
  if (scale === 'log' && lo > 0 && hi > 0) {
    const logLo = Math.log10(lo);
    const logHi = Math.log10(hi);
    const mid = Math.pow(10, (logLo + logHi) / 2);
    const b1 = Math.pow(10, logLo + (logHi - logLo) * 0.35);
    const b2 = Math.pow(10, logLo + (logHi - logLo) * 0.65);
    return [Number(mid.toPrecision(4)), Number(b1.toPrecision(4)), Number(b2.toPrecision(4))];
  }
  const mid = (lo + hi) / 2;
  const span = (hi - lo) * 0.15;
  return [
    Number(mid.toPrecision(4)),
    Number((mid - span).toPrecision(4)),
    Number((mid + span).toPrecision(4)),
  ];
}

interface ReferenceMarkerListSectionProps {
  figure: FigureInfo;
  axes: AxesInfo;
  onSelectTarget: (target: ArtistTarget) => void;
  onCommitCommand: (cmd: EditCommand) => void;
}

export const ReferenceMarkerListSection: React.FC<ReferenceMarkerListSectionProps> = ({
  figure,
  axes,
  onSelectTarget,
  onCommitCommand,
}) => {
  const markers = axes.referenceMarkers ?? [];

  const addMarker = (markerKind: ReferenceMarkerKind) => {
    const id = `ref_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`;
    const isX = markerKind === 'axvline' || markerKind === 'axvspan';
    const [mid, b1, b2] = computeMidpoint(
      isX ? axes.xlim : axes.ylim,
      isX ? axes.xscale : axes.yscale
    );
    const isSpan = markerKind === 'axvspan' || markerKind === 'axhspan';
    onCommitCommand({
      type: 'UpsertRefMarker',
      target: {
        figIndex: figure.figIndex,
        axesIndex: axes.axesIndex,
        kind: 'reference_marker',
        elementId: id,
      },
      elementId: id,
      markerKind,
      value: isSpan ? b1 : mid,
      value2: isSpan ? b2 : undefined,
      label: '',
      color: isSpan ? '#2563EB' : '#DC2626',
      linestyle: isSpan ? '-' : '--',
      linewidth: 1.5,
      alpha: isSpan ? 0.16 : 0.9,
    });
    onSelectTarget({
      figIndex: figure.figIndex,
      axesIndex: axes.axesIndex,
      kind: 'reference_marker',
      elementId: id,
    });
  };

  return (
    <div className="space-y-2 pt-3 border-t border-slate-200">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">Reference Lines &amp; Regions</h3>
        <span className="text-[11px] font-mono text-slate-400 tabular-nums">{markers.length}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            { kind: 'axvline', label: 'V-Line' },
            { kind: 'axhline', label: 'H-Line' },
            { kind: 'axvspan', label: 'V-Band' },
            { kind: 'axhspan', label: 'H-Band' },
          ] as { kind: ReferenceMarkerKind; label: string }[]
        ).map((item) => (
          <button
            key={item.kind}
            type="button"
            onClick={() => addMarker(item.kind)}
            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 border border-slate-200 rounded-md transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            {item.label}
          </button>
        ))}
      </div>

      {markers.length > 0 && (
        <div className="space-y-1 pt-1">
          {markers.map((m) => (
            <div
              key={m.elementId}
              className="flex items-center gap-2 px-2 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50"
            >
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: m.color, opacity: Math.max(0.45, m.alpha) }}
              />
              <button
                type="button"
                onClick={() =>
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: axes.axesIndex,
                    kind: 'reference_marker',
                    elementId: m.elementId,
                  })
                }
                className="flex-1 text-left min-w-0 cursor-pointer"
              >
                <div className="text-xs font-medium text-slate-800 truncate">
                  {m.label || m.markerKind}
                </div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {m.value2 != null
                    ? `[${Number(m.value.toPrecision(4))}, ${Number(m.value2.toPrecision(4))}]`
                    : Number(m.value.toPrecision(4))}
                </div>
              </button>
              <button
                type="button"
                aria-label="Delete reference marker"
                onClick={() =>
                  onCommitCommand({
                    type: 'DeleteRefMarker',
                    target: {
                      figIndex: figure.figIndex,
                      axesIndex: axes.axesIndex,
                      kind: 'reference_marker',
                      elementId: m.elementId,
                    },
                    elementId: m.elementId,
                  })
                }
                className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface ReferenceMarkerInspectorProps {
  figure: FigureInfo;
  axes: AxesInfo;
  marker: ReferenceMarkerInfo;
  onCommitCommand: (cmd: EditCommand) => void;
  onDelete: () => void;
}

export const ReferenceMarkerInspector: React.FC<ReferenceMarkerInspectorProps> = ({
  figure,
  axes,
  marker,
  onCommitCommand,
  onDelete,
}) => {
  const isSpan = marker.markerKind === 'axvspan' || marker.markerKind === 'axhspan';
  const axisLabel =
    marker.markerKind === 'axvline' || marker.markerKind === 'axvspan' ? 'X' : 'Y';

  const [valStr, setValStr] = useState(String(Number(marker.value.toPrecision(5))));
  const [val2Str, setVal2Str] = useState(
    marker.value2 != null ? String(Number(marker.value2.toPrecision(5))) : ''
  );
  const [label, setLabel] = useState(marker.label);
  const [color, setColor] = useState(marker.color);
  const [linestyle, setLinestyle] = useState<LineStyleValue>(marker.linestyle);
  const [linewidth, setLinewidth] = useState(marker.linewidth);
  const [alpha, setAlpha] = useState(marker.alpha);
  const labelInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setValStr(String(Number(marker.value.toPrecision(5))));
    setVal2Str(marker.value2 != null ? String(Number(marker.value2.toPrecision(5))) : '');
    setLabel(marker.label);
    setColor(marker.color);
    setLinestyle(marker.linestyle);
    setLinewidth(marker.linewidth);
    setAlpha(marker.alpha);
  }, [marker]);

  const commit = (overrides?: Partial<ReferenceMarkerInfo>) => {
    const parsedV1 = overrides?.value ?? parseFloat(valStr);
    const parsedV2 =
      overrides?.value2 !== undefined
        ? overrides.value2
        : isSpan
          ? parseFloat(val2Str)
          : undefined;
    if (!Number.isFinite(parsedV1)) return;
    if (isSpan && (parsedV2 == null || !Number.isFinite(parsedV2))) return;

    onCommitCommand({
      type: 'UpsertRefMarker',
      target: {
        figIndex: figure.figIndex,
        axesIndex: axes.axesIndex,
        kind: 'reference_marker',
        elementId: marker.elementId,
      },
      elementId: marker.elementId,
      markerKind: marker.markerKind,
      value: parsedV1,
      value2: parsedV2,
      label: overrides?.label ?? label,
      color: overrides?.color ?? color,
      linestyle: overrides?.linestyle ?? linestyle,
      linewidth: overrides?.linewidth ?? linewidth,
      alpha: overrides?.alpha ?? alpha,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">
          {marker.markerKind} (Axes {axes.axesIndex})
        </h3>
        <span className="text-[11px] font-mono text-slate-400">Drag on canvas</span>
      </div>

      <div className={`grid gap-2 ${isSpan ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <div>
          <label className="block text-xs text-slate-600 mb-1">
            {isSpan ? `${axisLabel} Start` : `${axisLabel} Position`}
          </label>
          <input
            type="number"
            step="any"
            value={valStr}
            onChange={(e) => setValStr(e.target.value)}
            onBlur={() => commit()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>
        {isSpan && (
          <div>
            <label className="block text-xs text-slate-600 mb-1">{axisLabel} End</label>
            <input
              type="number"
              step="any"
              value={val2Str}
              onChange={(e) => setVal2Str(e.target.value)}
              onBlur={() => commit()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>
        )}
      </div>

      {/* Label + MathText bar */}
      <div className="space-y-1">
        <label className="block text-xs text-slate-600">Callout Label</label>
        <input
          ref={labelInputRef}
          type="text"
          value={label}
          placeholder="e.g. Threshold, T = 300 K"
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => commit({ label })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit({ label });
          }}
          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
        />
        <MathTextBar
          compact
          onInsert={(tok) =>
            insertTokenAtCursor(labelInputRef.current, label, tok, (next) => {
              setLabel(next);
              commit({ label: next });
            })
          }
        />
      </div>

      {/* Color */}
      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Color</label>
        <div className="flex items-center gap-1.5">
          {REF_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => {
                setColor(hex);
                commit({ color: hex });
              }}
              className={`w-6 h-6 rounded border cursor-pointer ${
                color.toLowerCase() === hex.toLowerCase()
                  ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                  : 'border-slate-300'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <ColorInput
            ariaLabel="Custom reference marker color"
            value={color}
            fallback="#DC2626"
            onPreviewChange={(nextColor) => setColor(nextColor)}
            onCommit={(nextColor) => {
              setColor(nextColor);
              commit({ color: nextColor });
            }}
            className="w-7 h-6 p-0 border border-slate-200 rounded cursor-pointer bg-white ml-auto"
          />
        </div>
      </div>

      {/* Line style & width (for lines) */}
      {!isSpan && (
        <>
          <div className="space-y-1.5">
            <label className="block text-xs text-slate-600">Line Style</label>
            <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  { v: '-', label: 'Solid' },
                  { v: '--', label: 'Dash' },
                  { v: ':', label: 'Dot' },
                  { v: '-.', label: 'Dash-Dot' },
                ] as { v: LineStyleValue; label: string }[]
              ).map((st) => (
                <button
                  key={st.v}
                  type="button"
                  onClick={() => {
                    setLinestyle(st.v);
                    commit({ linestyle: st.v });
                  }}
                  className={`py-1 text-[11px] rounded transition-colors cursor-pointer ${
                    linestyle === st.v
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Line Width (pt)</span>
              <span className="font-mono tabular-nums text-slate-900">{linewidth.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={5}
              step={0.25}
              value={linewidth}
              onChange={(e) => setLinewidth(Number(e.target.value))}
              onMouseUp={(e) =>
                commit({ linewidth: Number((e.target as HTMLInputElement).value) })
              }
              className="w-full studio-slider"
            />
          </div>
        </>
      )}

      {/* Opacity */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-600">Opacity</span>
          <span className="font-mono tabular-nums text-slate-900">{alpha.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={0.05}
          max={1}
          step={0.05}
          value={alpha}
          onChange={(e) => setAlpha(Number(e.target.value))}
          onMouseUp={(e) => commit({ alpha: Number((e.target as HTMLInputElement).value) })}
          className="w-full studio-slider"
        />
      </div>

      <button
        type="button"
        onClick={onDelete}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" />
        Delete Reference Marker
      </button>
    </div>
  );
};
