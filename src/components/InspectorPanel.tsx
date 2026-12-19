import React, { useEffect, useRef, useState } from 'react';
import { Trash2, AlertTriangle, Plus, X, ChevronRight, RotateCcw } from 'lucide-react';
import {
  ArtistTarget,
  AxesInfo,
  EditCommand,
  FigureInfo,
  FigureLegendInfo,
  SeriesInfo,
  SetTicksCommand,
  VisionMode,
} from '../core/types';
import { FigureSeriesOverview, SeriesGlyph, SeriesInspector } from './SeriesInspector';
import {
  ColorbarMappableSection,
  FigureDimensionsSection,
  FigureFontSection,
  MathTextBar,
  MultiSubplotSyncControls,
  ReferenceMarkerInspector,
  ReferenceMarkerListSection,
  TwinAxisBanner,
  insertTokenAtCursor,
} from './PublicationControls';
import { ColorInput } from './ColorInput';

interface InspectorPanelProps {
  figure: FigureInfo | undefined;
  baselineFigure?: FigureInfo;
  selectedTarget: ArtistTarget | null;
  visionMode?: VisionMode;
  onChangeVisionMode?: (mode: VisionMode) => void;
  onSelectTarget: (target: ArtistTarget) => void;
  onCommitCommand: (cmd: EditCommand) => void;
  onCommitBatch: (cmds: EditCommand[]) => void;
  onRemoveAxes: (axesIndex: number) => void;
  onDeleteSeries: (axesIndex: number, series: SeriesInfo) => void;
}

const SWATCHES = ['#0F172A', '#334155', '#2563EB', '#0F766E', '#DC2626', '#D97706'];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  figure,
  baselineFigure,
  selectedTarget,
  visionMode = 'normal',
  onChangeVisionMode,
  onSelectTarget,
  onCommitCommand,
  onCommitBatch,
  onRemoveAxes,
  onDeleteSeries,
}) => {
  if (!figure) {
    return (
      <aside className="w-80 bg-white border-l border-slate-200 p-5 shrink-0 overflow-y-auto">
        <h2 className="font-display text-sm font-semibold text-slate-900">Inspector</h2>
        <p className="text-xs text-slate-500 mt-2">
          Load or run a Matplotlib script to inspect and edit figure elements.
        </p>
      </aside>
    );
  }

  const target: ArtistTarget = selectedTarget ?? {
    figIndex: figure.figIndex,
    axesIndex: null,
    kind: 'figure',
  };

  const activeAx: AxesInfo | undefined =
    target.axesIndex !== null ? figure.axes[target.axesIndex] : undefined;

  return (
    <aside
      aria-label="Property inspector"
      className="w-80 bg-white border-l border-slate-200 flex flex-col shrink-0 min-h-0"
    >
      {/* Scene Hierarchy Quick Selector */}
      <div className="p-4 border-b border-slate-200 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">Inspector</h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {figure.axes.filter((a) => a.role === 'PRIMARY' && a.visible !== false).length} primary axes
          </span>
        </div>

        {/* Element Jump Selector */}
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Select figure or axes"
            value={target.axesIndex === null ? 'figure' : String(target.axesIndex)}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'figure') {
                onSelectTarget({ figIndex: figure.figIndex, axesIndex: null, kind: 'figure' });
              } else {
                onSelectTarget({
                  figIndex: figure.figIndex,
                  axesIndex: Number(v),
                  kind: 'axes',
                });
              }
            }}
            className="flex-1 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 outline-none focus:border-blue-600"
          >
            <option value="figure">Figure {figure.figNumber} (Layout, Titles &amp; Subplots)</option>
            {figure.axes.map((ax) => (
              <option key={ax.axesIndex} value={String(ax.axesIndex)}>
                Axes {ax.axesIndex} · {ax.role}
                {ax.visible === false ? ' (Removed)' : ''}
                {ax.title.text ? ` — ${ax.title.text.slice(0, 22)}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Context sub-tabs for selected Figure or Axes */}
        {target.axesIndex === null ? (
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                ['figure', 'Layout'],
                ['suptitle', 'Titles'],
                ['series', 'Plots'],
                ...((figure.figureLegends?.length ?? 0) > 0 ? ([['legend', 'Legend']] as const) : []),
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() =>
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: null,
                    kind: k,
                    ...(k === 'legend'
                      ? { elementId: figure.figureLegends?.[0]?.elementId ?? 'fig_legend_0' }
                      : {}),
                  })
                }
                className={`flex-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  target.kind === k
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                ['axes', 'Axes'],
                ['series', 'Series'],
                ['title', 'Title'],
                ['legend', 'Legend'],
                ['xlabel', 'X-Label'],
                ['ylabel', 'Y-Label'],
                ['xticks', 'Ticks'],
              ] as const
            ).map(([k, lbl]) => {
              const isTickTab = k === 'xticks' && (target.kind === 'xticks' || target.kind === 'yticks');
              const active = target.kind === k || isTickTab;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() =>
                    onSelectTarget({
                      figIndex: figure.figIndex,
                      axesIndex: target.axesIndex,
                      kind: k,
                    })
                  }
                  className={`py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {target.kind === 'figure' && (
          <MarginsInspector
            figure={figure}
            baselineFigure={baselineFigure}
            onCommitCommand={onCommitCommand}
            onCommitBatch={onCommitBatch}
            onSelectTarget={onSelectTarget}
            onRemoveAxes={onRemoveAxes}
          />
        )}

        {target.kind === 'series' && target.axesIndex === null && (
          <FigureSeriesOverview
            figure={figure}
            visionMode={visionMode}
            onChangeVisionMode={onChangeVisionMode}
            onSelectTarget={onSelectTarget}
            onCommitCommand={onCommitCommand}
            onCommitBatch={onCommitBatch}
            onDeleteSeries={onDeleteSeries}
          />
        )}

        {target.kind === 'series' && activeAx && (
          <SeriesInspector
            figure={figure}
            axes={activeAx}
            selectedElementId={target.elementId}
            onSelectTarget={onSelectTarget}
            onCommitCommand={onCommitCommand}
            onCommitBatch={onCommitBatch}
            onDeleteSeries={onDeleteSeries}
          />
        )}

        {(target.kind === 'suptitle' ||
          target.kind === 'title' ||
          target.kind === 'xlabel' ||
          target.kind === 'ylabel') && (
          <TextArtistInspector
            figure={figure}
            axes={activeAx}
            target={target}
            onCommitCommand={onCommitCommand}
            onSelectTarget={onSelectTarget}
          />
        )}

        {target.kind === 'legend' && activeAx && (
          <LegendInspector
            figure={figure}
            axes={activeAx}
            target={target}
            onCommitCommand={onCommitCommand}
            onSelectTarget={onSelectTarget}
          />
        )}

        {target.kind === 'legend' && !activeAx && (
          <LegendInspector
            figure={figure}
            figureLegend={
              (figure.figureLegends ?? []).find((l) => l.elementId === target.elementId) ??
              figure.figureLegends?.[0]
            }
            target={target}
            onCommitCommand={onCommitCommand}
            onSelectTarget={onSelectTarget}
          />
        )}

        {target.kind === 'axes' && activeAx && (
          <AxesInspector
            figure={figure}
            baselineAxes={baselineFigure?.axes[activeAx.axesIndex]}
            axes={activeAx}
            target={target}
            onCommitCommand={onCommitCommand}
            onCommitBatch={onCommitBatch}
            onSelectTarget={onSelectTarget}
            onRemoveAxes={onRemoveAxes}
            onDeleteSeries={onDeleteSeries}
          />
        )}

        {(target.kind === 'xticks' || target.kind === 'yticks') && activeAx && (
          <TicksInspector
            figure={figure}
            axes={activeAx}
            axis={target.kind === 'xticks' ? 'x' : 'y'}
            onSwitchAxis={(axis) =>
              onSelectTarget({
                figIndex: figure.figIndex,
                axesIndex: activeAx.axesIndex,
                kind: axis === 'x' ? 'xticks' : 'yticks',
              })
            }
            onCommitCommand={onCommitCommand}
          />
        )}

        {target.kind === 'script_text' && (
          <ScriptTextInspector
            figure={figure}
            baselineFigure={baselineFigure}
            axes={activeAx}
            target={target}
            onCommitCommand={onCommitCommand}
            onCommitBatch={onCommitBatch}
          />
        )}

        {target.kind === 'added_text' && (
          <AddedTextInspector
            figure={figure}
            axes={activeAx}
            target={target}
            onCommitCommand={onCommitCommand}
            onSelectTarget={onSelectTarget}
          />
        )}

        {target.kind === 'added_annotation' && activeAx && (
          <AnnotationInspector
            figure={figure}
            axes={activeAx}
            target={target}
            onCommitCommand={onCommitCommand}
            onSelectTarget={onSelectTarget}
          />
        )}

        {target.kind === 'reference_marker' &&
          activeAx &&
          (() => {
            const marker = (activeAx.referenceMarkers ?? []).find(
              (m) => m.elementId === target.elementId
            );
            if (!marker) return null;
            return (
              <ReferenceMarkerInspector
                figure={figure}
                axes={activeAx}
                marker={marker}
                onCommitCommand={onCommitCommand}
                onDelete={() => {
                  onCommitCommand({
                    type: 'DeleteRefMarker',
                    target,
                    elementId: marker.elementId,
                  });
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: activeAx.axesIndex,
                    kind: 'axes',
                  });
                }}
              />
            );
          })()}
      </div>
    </aside>
  );
};

/* ==================== Margins Inspector ==================== */

const MarginsInspector: React.FC<{
  figure: FigureInfo;
  baselineFigure?: FigureInfo;
  onCommitCommand: (cmd: EditCommand) => void;
  onCommitBatch: (cmds: EditCommand[]) => void;
  onSelectTarget: (t: ArtistTarget) => void;
  onRemoveAxes: (axesIndex: number) => void;
}> = ({
  figure,
  baselineFigure,
  onCommitCommand,
  onCommitBatch,
  onSelectTarget,
  onRemoveAxes,
}) => {
  const [m, setM] = useState(figure.margins);

  useEffect(() => {
    setM(figure.margins);
  }, [figure.margins]);

  const commit = (next: typeof m) => {
    setM(next);
    // Keep left < right and bottom < top
    const safeLeft = Math.min(next.left, next.right - 0.05);
    const safeRight = Math.max(next.right, safeLeft + 0.05);
    const safeBottom = Math.min(next.bottom, next.top - 0.05);
    const safeTop = Math.max(next.top, safeBottom + 0.05);
    onCommitCommand({
      type: 'SetMargins',
      target: { figIndex: figure.figIndex, axesIndex: null, kind: 'figure' },
      left: Number(safeLeft.toFixed(3)),
      right: Number(safeRight.toFixed(3)),
      top: Number(safeTop.toFixed(3)),
      bottom: Number(safeBottom.toFixed(3)),
      wspace: Number(next.wspace.toFixed(3)),
      hspace: Number(next.hspace.toFixed(3)),
    });
  };

  const fields: { key: keyof typeof m; label: string; min: number; max: number }[] = [
    { key: 'left', label: 'Left Margin', min: 0.02, max: 0.45 },
    { key: 'right', label: 'Right Margin', min: 0.55, max: 0.99 },
    { key: 'top', label: 'Top Margin', min: 0.55, max: 0.99 },
    { key: 'bottom', label: 'Bottom Margin', min: 0.02, max: 0.45 },
    { key: 'wspace', label: 'Horizontal Gap (wspace)', min: 0.0, max: 0.9 },
    { key: 'hspace', label: 'Vertical Gap (hspace)', min: 0.0, max: 0.9 },
  ];

  const visibleSubplots = figure.axes.filter((a) => a.visible !== false);
  const removedSubplots = figure.axes.filter((a) => a.visible === false);
  const firstPrimary = visibleSubplots.find((a) => a.role === 'PRIMARY');

  return (
    <div className="space-y-5">
      <FigureDimensionsSection
        figure={figure}
        baselineFigure={baselineFigure}
        onCommitCommand={onCommitCommand}
      />

      <FigureFontSection figure={figure} onCommitCommand={onCommitCommand} />

      <div className="space-y-4">
        <div>
          <h3 className="text-xs font-semibold text-slate-900">Subplot Margins &amp; Spacing</h3>
          <p className="text-xs text-slate-500 mt-1">
            Adjust normalized figure margins. Auto-layout stays active until margins are modified.
          </p>
        </div>

        {figure.layoutEngine && (
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600">
            Active engine:{' '}
            <span className="font-mono font-medium text-slate-900">{figure.layoutEngine}</span>.
            Adjusting sliders switches cleanly to{' '}
            <span className="font-mono">subplots_adjust()</span>.
          </div>
        )}

        <div className="space-y-3">
          {fields.map((f) => (
            <div key={f.key} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={`margin-${f.key}`} className="text-slate-600">
                  {f.label}
                </label>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {m[f.key].toFixed(3)}
                </span>
              </div>
              <input
                id={`margin-${f.key}`}
                type="range"
                min={f.min}
                max={f.max}
                step={0.005}
                value={m[f.key]}
                onChange={(e) => setM({ ...m, [f.key]: Number(e.target.value) })}
                onMouseUp={(e) =>
                  commit({ ...m, [f.key]: Number((e.target as HTMLInputElement).value) })
                }
                onTouchEnd={(e) =>
                  commit({ ...m, [f.key]: Number((e.target as HTMLInputElement).value) })
                }
                className="w-full studio-slider"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Subplots Overview (Select, Remove, or Restore Subplots) */}
      <div className="space-y-2 pt-3 border-t border-slate-200">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-900">Subplots</h4>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {visibleSubplots.length} active
          </span>
        </div>

        <div className="space-y-1">
          {visibleSubplots.map((ax) => (
            <div
              key={ax.axesIndex}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-md"
            >
              <button
                type="button"
                onClick={() =>
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: ax.axesIndex,
                    kind: 'axes',
                  })
                }
                className="flex-1 min-w-0 text-left flex items-center gap-1.5 cursor-pointer"
              >
                <span className="text-xs font-medium text-slate-800 whitespace-nowrap">
                  Axes {ax.axesIndex}
                </span>
                <span className="text-[11px] font-mono text-slate-400">{ax.role}</span>
                {ax.title.text && (
                  <span className="text-[11px] text-slate-500 truncate">· {ax.title.text}</span>
                )}
              </button>
              <button
                type="button"
                title={`Remove Axes ${ax.axesIndex}`}
                aria-label={`Remove Axes ${ax.axesIndex}`}
                onClick={() => onRemoveAxes(ax.axesIndex)}
                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {removedSubplots.length > 0 && (
          <div className="space-y-1 pt-2">
            <p className="text-[11px] font-medium text-slate-500">
              Removed Subplots ({removedSubplots.length})
            </p>
            {removedSubplots.map((ax) => (
              <div
                key={ax.axesIndex}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs"
              >
                <span className="text-slate-400 line-through truncate">
                  Axes {ax.axesIndex} · {ax.role}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onCommitCommand({
                      type: 'RemoveAxes',
                      target: {
                        figIndex: figure.figIndex,
                        axesIndex: ax.axesIndex,
                        kind: 'axes',
                      },
                      removed: false,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {firstPrimary && (
        <MultiSubplotSyncControls
          figure={figure}
          sourceAxes={firstPrimary}
          onCommitBatch={onCommitBatch}
        />
      )}
    </div>
  );
};

/* ==================== Text Artist Inspector ==================== */

const SubplotTitleQuickRow: React.FC<{
  figure: FigureInfo;
  axes: AxesInfo;
  onCommitCommand: (cmd: EditCommand) => void;
  onSelectTarget: (t: ArtistTarget) => void;
}> = ({ figure, axes, onCommitCommand, onSelectTarget }) => {
  const [val, setVal] = useState(axes.title.text);

  useEffect(() => {
    setVal(axes.title.text);
  }, [axes.title.text, axes.axesIndex]);

  const commit = () => {
    if (val === axes.title.text) return;
    onCommitCommand({
      type: 'SetText',
      target: { figIndex: figure.figIndex, axesIndex: axes.axesIndex, kind: 'title' },
      text: val,
      fontsize: axes.title.fontsize || 11,
      fontweight: axes.title.fontweight === 'bold' ? 'bold' : 'normal',
      color: axes.title.color || '#0F172A',
      pad: axes.title.pad ?? 6,
      ...(axes.title.hasCustomPos &&
      axes.title.posX !== undefined &&
      axes.title.posY !== undefined
        ? { posX: axes.title.posX, posY: axes.title.posY }
        : {}),
    });
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-slate-600">
          {axes.role === 'INSET' ? `Inset (Axes ${axes.axesIndex})` : `Axes ${axes.axesIndex}`}
        </span>
        <button
          type="button"
          onClick={() =>
            onSelectTarget({
              figIndex: figure.figIndex,
              axesIndex: axes.axesIndex,
              kind: 'title',
            })
          }
          className="text-blue-600 hover:underline cursor-pointer"
        >
          Style
        </button>
      </div>
      <input
        type="text"
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        placeholder={`Add title for Axes ${axes.axesIndex}...`}
        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
      />
    </div>
  );
};

const TextArtistInspector: React.FC<{
  figure: FigureInfo;
  axes?: AxesInfo;
  target: ArtistTarget;
  onCommitCommand: (cmd: EditCommand) => void;
  onSelectTarget: (t: ArtistTarget) => void;
}> = ({ figure, axes, target, onCommitCommand, onSelectTarget }) => {
  const info =
    target.kind === 'suptitle'
      ? figure.suptitle
      : target.kind === 'title'
        ? axes?.title
        : target.kind === 'xlabel'
          ? axes?.xlabel
          : axes?.ylabel;

  const defaultPosX = target.kind === 'ylabel' ? -0.1 : 0.5;
  const defaultPosY =
    target.kind === 'suptitle'
      ? 0.98
      : target.kind === 'title'
        ? 1.05
        : target.kind === 'xlabel'
          ? -0.1
          : 0.5;

  const [text, setText] = useState(info?.text ?? '');
  const [fontsize, setFontsize] = useState(info?.fontsize ?? 11);
  const [fontweight, setFontweight] = useState<'normal' | 'bold'>(
    info?.fontweight === 'bold' ? 'bold' : 'normal'
  );
  const [color, setColor] = useState(info?.color ?? '#0F172A');
  const [pad, setPad] = useState(info?.pad ?? 6);
  const [posX, setPosX] = useState(info?.posX ?? defaultPosX);
  const [posY, setPosY] = useState(info?.posY ?? defaultPosY);
  const textInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!info) return;
    setText(info.text);
    setFontsize(info.fontsize);
    setFontweight(info.fontweight === 'bold' ? 'bold' : 'normal');
    setColor(info.color);
    setPad(info.pad ?? 6);
    setPosX(info.posX ?? defaultPosX);
    setPosY(info.posY ?? defaultPosY);
  }, [info, target.kind, target.axesIndex, defaultPosX, defaultPosY]);

  const emit = (
    overrides?: Partial<{
      text: string;
      fontsize: number;
      fontweight: 'normal' | 'bold';
      color: string;
      pad: number;
      posX: number;
      posY: number;
      resetPos: boolean;
    }>
  ) => {
    const useCustomPos =
      !overrides?.resetPos &&
      (overrides?.posX !== undefined ||
        overrides?.posY !== undefined ||
        Boolean(info?.hasCustomPos));

    const finalPosX = overrides?.posX ?? posX;
    const finalPosY = overrides?.posY ?? posY;

    onCommitCommand({
      type: 'SetText',
      target,
      text: overrides?.text ?? text,
      fontsize: overrides?.fontsize ?? fontsize,
      fontweight: overrides?.fontweight ?? fontweight,
      color: overrides?.color ?? color,
      pad:
        target.kind === 'suptitle' || overrides?.resetPos
          ? undefined
          : overrides?.pad ?? pad,
      ...(useCustomPos
        ? {
            posX: Number(finalPosX.toFixed(4)),
            posY: Number(finalPosY.toFixed(4)),
          }
        : {}),
    });
  };

  const commitPadChange = (nextPad: number) => {
    if (info?.hasCustomPos && axes && target.kind !== 'suptitle') {
      const prevPad = info.pad ?? pad;
      const deltaPt = nextPad - prevPad;
      const axWidthPt = Math.max(12, axes.bbox.w * figure.figsize[0] * 72);
      const axHeightPt = Math.max(12, axes.bbox.h * figure.figsize[1] * 72);
      let nextX = posX;
      let nextY = posY;
      if (target.kind === 'title') {
        nextY = posY + deltaPt / axHeightPt;
      } else if (target.kind === 'xlabel') {
        nextY = posY - deltaPt / axHeightPt;
      } else if (target.kind === 'ylabel') {
        nextX = posX - deltaPt / axWidthPt;
      }
      setPosX(nextX);
      setPosY(nextY);
      emit({ pad: nextPad, posX: nextX, posY: nextY });
      return;
    }
    emit({ pad: nextPad });
  };

  const labelTitle =
    target.kind === 'suptitle'
      ? 'Main Figure Title (suptitle)'
      : target.kind === 'title'
        ? `Axes ${target.axesIndex} Title`
        : target.kind === 'xlabel'
          ? `Axes ${target.axesIndex} X-Axis Label`
          : `Axes ${target.axesIndex} Y-Axis Label`;

  const titledSubplots =
    target.kind === 'suptitle'
      ? figure.axes.filter(
          (a) => a.visible !== false && (a.role === 'PRIMARY' || a.role === 'INSET')
        )
      : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">{labelTitle}</h3>
        {text.trim().length > 0 && (
          <button
            type="button"
            onClick={() => {
              setText('');
              emit({ text: '' });
            }}
            className="text-[11px] text-slate-500 hover:text-red-600 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Text Content</label>
        <input
          ref={textInputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => emit()}
          onKeyDown={(e) => e.key === 'Enter' && emit()}
          placeholder={
            target.kind === 'suptitle'
              ? 'Add main figure title...'
              : target.kind === 'title'
                ? 'Add subplot title...'
                : 'Enter label text...'
          }
          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
        />
        <MathTextBar
          onInsert={(tok) =>
            insertTokenAtCursor(textInputRef.current, text, tok, (next) => {
              setText(next);
              emit({ text: next });
            })
          }
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600">Font Size (pt)</label>
          <input
            type="number"
            min={6}
            max={36}
            step={0.5}
            value={fontsize}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFontsize(v);
              emit({ fontsize: v });
            }}
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600">Weight</label>
          <div className="flex p-0.5 bg-slate-100 rounded-md">
            {(['normal', 'bold'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setFontweight(w);
                  emit({ fontweight: w });
                }}
                className={`flex-1 py-1 text-xs capitalize rounded cursor-pointer ${
                  fontweight === w ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2D Position (Drag on canvas or enter exact coordinates) */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-700">
            Position{' '}
            <span className="font-mono font-normal text-[11px] text-slate-400">
              ({target.kind === 'suptitle' ? 'transFigure' : 'transAxes'})
            </span>
          </span>
          {info?.hasCustomPos && (
            <button
              type="button"
              onClick={() => emit({ resetPos: true })}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Pos
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-xs text-slate-600">X</label>
            <input
              type="number"
              step={0.02}
              value={Number(posX.toFixed(3))}
              onChange={(e) => setPosX(Number(e.target.value))}
              onBlur={() => emit({ posX, posY })}
              onKeyDown={(e) => e.key === 'Enter' && emit({ posX, posY })}
              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-slate-600">Y</label>
            <input
              type="number"
              step={0.02}
              value={Number(posY.toFixed(3))}
              onChange={(e) => setPosY(Number(e.target.value))}
              onBlur={() => emit({ posX, posY })}
              onKeyDown={(e) => e.key === 'Enter' && emit({ posX, posY })}
              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-400">
          Drag directly on the canvas to reposition (hold Alt to disable center snapping).
        </p>
      </div>

      {target.kind !== 'suptitle' && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600">Padding (pt)</span>
            <span className="font-mono tabular-nums text-slate-900">{pad.toFixed(1)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={28}
            step={0.5}
            value={pad}
            onChange={(e) => setPad(Number(e.target.value))}
            onMouseUp={(e) => commitPadChange(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => commitPadChange(Number((e.target as HTMLInputElement).value))}
            className="w-full studio-slider"
          />
        </div>
      )}

      <ColorPickerRow
        value={color}
        onChange={(c) => {
          setColor(c);
          emit({ color: c });
        }}
      />

      {/* Quick Subplot Titles editor when editing Figure Titles */}
      {target.kind === 'suptitle' && titledSubplots.length > 0 && (
        <div className="space-y-2.5 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900">Subplot Titles</h4>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {titledSubplots.length} {titledSubplots.length === 1 ? 'subplot' : 'subplots'}
            </span>
          </div>
          <div className="space-y-2.5">
            {titledSubplots.map((ax) => (
              <SubplotTitleQuickRow
                key={ax.axesIndex}
                figure={figure}
                axes={ax}
                onCommitCommand={onCommitCommand}
                onSelectTarget={onSelectTarget}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== Legend Inspector ==================== */

const LegendInspector: React.FC<{
  figure: FigureInfo;
  axes?: AxesInfo;
  figureLegend?: FigureLegendInfo;
  target: ArtistTarget;
  onCommitCommand: (cmd: EditCommand) => void;
  onSelectTarget: (target: ArtistTarget) => void;
}> = ({ figure, axes, figureLegend, target, onCommitCommand, onSelectTarget }) => {
  const isFigureLegend = !axes;
  const leg = isFigureLegend ? figureLegend : axes.legend;
  const [anchorX, setAnchorX] = useState(leg?.anchorX ?? 0.5);
  const [anchorY, setAnchorY] = useState(leg?.anchorY ?? 0.9);
  const [ncol, setNcol] = useState(leg?.ncol ?? 1);
  const [fontsize, setFontsize] = useState(leg?.fontsize ?? 9.5);
  const [frameOn, setFrameOn] = useState(leg?.frameOn ?? true);
  const [visible, setVisible] = useState(leg?.visible ?? true);
  const [title, setTitle] = useState(leg?.title ?? '');

  useEffect(() => {
    if (!leg) return;
    setAnchorX(leg.anchorX);
    setAnchorY(leg.anchorY);
    setNcol(leg.ncol);
    setFontsize(leg.fontsize);
    setFrameOn(leg.frameOn);
    setVisible(leg.visible);
    setTitle(leg.title);
  }, [leg]);

  if (!leg || !leg.exists) {
    const boxes = axes?.scriptTexts ?? [];
    return (
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-slate-900">
          {axes ? `Legend (Axes ${axes.axesIndex})` : 'Figure Legend'}
        </h3>
        <p className="text-xs text-slate-500">
          {axes ? (
            <>
              This subplot does not have an <code className="font-mono">ax.legend()</code>.
            </>
          ) : (
            <>
              This figure does not have a <code className="font-mono">fig.legend()</code>.
            </>
          )}
        </p>
        {axes && boxes.length > 0 && (
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-700">
              In-plot Text Boxes ({boxes.length})
            </p>
            <div className="space-y-1.5">
              {boxes.map((st) => (
                <button
                  key={st.elementId}
                  type="button"
                  onClick={() =>
                    onSelectTarget({
                      figIndex: figure.figIndex,
                      axesIndex: axes.axesIndex,
                      kind: 'script_text',
                      elementId: st.elementId,
                    })
                  }
                  className="w-full text-left px-2.5 py-2 text-xs bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-md flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-mono text-slate-800 truncate">
                    {st.text.split('\n')[0]}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const legendIndexProp =
    isFigureLegend && figureLegend ? { legendIndex: figureLegend.legendIndex } : {};

  const commitStyle = (
    overrides?: Partial<{ frameOn: boolean; ncol: number; fontsize: number; title: string; visible: boolean }>
  ) => {
    onCommitCommand({
      type: 'StyleLegend',
      target,
      ...legendIndexProp,
      frameOn: overrides?.frameOn ?? frameOn,
      ncol: overrides?.ncol ?? ncol,
      fontsize: overrides?.fontsize ?? fontsize,
      title: overrides?.title ?? title,
      visible: overrides?.visible ?? visible,
    });
  };

  const commitMove = (x: number, y: number, loc = 'lower left') => {
    setAnchorX(x);
    setAnchorY(y);
    onCommitCommand({
      type: 'MoveLegend',
      target,
      ...legendIndexProp,
      bboxX: Number(x.toFixed(4)),
      bboxY: Number(y.toFixed(4)),
      loc,
    });
  };

  const presets = isFigureLegend
    ? [
        { label: 'Top Center', x: 0.5, y: 0.96, loc: 'upper center' },
        { label: 'Bottom Center', x: 0.5, y: 0.02, loc: 'lower center' },
        { label: 'Upper Right', x: 0.98, y: 0.96, loc: 'upper right' },
        { label: 'Upper Left', x: 0.02, y: 0.96, loc: 'upper left' },
        { label: 'Lower Right', x: 0.98, y: 0.02, loc: 'lower right' },
        { label: 'Lower Left', x: 0.02, y: 0.02, loc: 'lower left' },
      ]
    : [
        { label: 'Upper Right', x: 0.98, y: 0.98, loc: 'upper right' },
        { label: 'Upper Left', x: 0.02, y: 0.98, loc: 'upper left' },
        { label: 'Lower Right', x: 0.98, y: 0.02, loc: 'lower right' },
        { label: 'Lower Left', x: 0.02, y: 0.02, loc: 'lower left' },
      ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">
          {isFigureLegend
            ? (figure.figureLegends?.length ?? 0) > 1
              ? `Figure Legend #${(figureLegend?.legendIndex ?? 0) + 1}`
              : 'Figure Legend'
            : `Legend (Axes ${axes.axesIndex})`}
        </h3>
        <span className="text-xs font-mono text-slate-400">
          {isFigureLegend ? 'transFigure' : 'transAxes'}
        </span>
      </div>

      {isFigureLegend && (figure.figureLegends?.length ?? 0) > 1 && (
        <div className="flex flex-wrap gap-1">
          {(figure.figureLegends ?? []).map((fl) => (
            <button
              key={fl.elementId}
              type="button"
              onClick={() =>
                onSelectTarget({
                  figIndex: figure.figIndex,
                  axesIndex: null,
                  kind: 'legend',
                  elementId: fl.elementId,
                })
              }
              className={`px-2 py-1 text-xs rounded border cursor-pointer ${
                fl.elementId === figureLegend?.elementId
                  ? 'bg-blue-50 border-blue-300 text-blue-700 font-medium'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Legend #{fl.legendIndex + 1}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Quick Placement Presets</label>
        <div className="grid grid-cols-2 gap-1.5">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => commitMove(p.x, p.y, p.loc)}
              className="px-2 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs text-slate-600">Anchor X</label>
          <input
            type="number"
            step={0.02}
            value={Number(anchorX.toFixed(3))}
            onChange={(e) => setAnchorX(Number(e.target.value))}
            onBlur={() => commitMove(anchorX, anchorY)}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs text-slate-600">Anchor Y</label>
          <input
            type="number"
            step={0.02}
            value={Number(anchorY.toFixed(3))}
            onChange={(e) => setAnchorY(Number(e.target.value))}
            onBlur={() => commitMove(anchorX, anchorY)}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="block text-xs text-slate-600">Columns (ncol)</label>
          <input
            type="number"
            min={1}
            max={6}
            value={ncol}
            onChange={(e) => {
              const v = Math.max(1, Number(e.target.value));
              setNcol(v);
              commitStyle({ ncol: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-xs text-slate-600">Font Size (pt)</label>
          <input
            type="number"
            min={5}
            max={24}
            step={0.5}
            value={fontsize}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFontsize(v);
              commitStyle({ fontsize: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Legend Title</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => commitStyle()}
          onKeyDown={(e) => e.key === 'Enter' && commitStyle()}
          placeholder="Optional title..."
          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md outline-none focus:border-blue-600"
        />
      </div>

      <div className="space-y-2 pt-1 border-t border-slate-100">
        <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
          <span>Show Frame Border</span>
          <input
            type="checkbox"
            checked={frameOn}
            onChange={(e) => {
              setFrameOn(e.target.checked);
              commitStyle({ frameOn: e.target.checked });
            }}
            className="accent-blue-600"
          />
        </label>
        <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
          <span>Legend Visible</span>
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => {
              setVisible(e.target.checked);
              commitStyle({ visible: e.target.checked });
            }}
            className="accent-blue-600"
          />
        </label>
      </div>
    </div>
  );
};

/* ==================== Axes Limits, Spines & Grid Inspector ==================== */

const AxesInspector: React.FC<{
  figure: FigureInfo;
  baselineAxes?: AxesInfo;
  axes: AxesInfo;
  target: ArtistTarget;
  onCommitCommand: (cmd: EditCommand) => void;
  onCommitBatch: (cmds: EditCommand[]) => void;
  onSelectTarget: (t: ArtistTarget) => void;
  onRemoveAxes: (axesIndex: number) => void;
  onDeleteSeries: (axesIndex: number, series: SeriesInfo) => void;
}> = ({
  figure,
  baselineAxes,
  axes,
  target,
  onCommitCommand,
  onCommitBatch,
  onSelectTarget,
  onRemoveAxes,
  onDeleteSeries,
}) => {
  const [titleText, setTitleText] = useState(axes.title.text);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [xmin, setXmin] = useState(axes.xlim[0]);
  const [xmax, setXmax] = useState(axes.xlim[1]);
  const [ymin, setYmin] = useState(axes.ylim[0]);
  const [ymax, setYmax] = useState(axes.ylim[1]);
  const [sg, setSg] = useState(axes.spinesGrid);
  const [pos, setPos] = useState<[number, number, number, number]>(
    axes.posBounds ?? [axes.bbox.x, 1 - (axes.bbox.y + axes.bbox.h), axes.bbox.w, axes.bbox.h]
  );

  useEffect(() => {
    setTitleText(axes.title.text);
    setXmin(axes.xlim[0]);
    setXmax(axes.xlim[1]);
    setYmin(axes.ylim[0]);
    setYmax(axes.ylim[1]);
    setSg(axes.spinesGrid);
    setPos(
      axes.posBounds ?? [axes.bbox.x, 1 - (axes.bbox.y + axes.bbox.h), axes.bbox.w, axes.bbox.h]
    );
  }, [axes]);

  if (axes.visible === false) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900">Axes {axes.axesIndex}</h3>
          <span className="text-xs font-mono text-slate-400">Removed</span>
        </div>
        <p className="text-xs text-slate-500">
          This subplot is currently hidden from the figure and standalone script output.
        </p>
        <button
          type="button"
          onClick={() =>
            onCommitCommand({
              type: 'RemoveAxes',
              target,
              removed: false,
            })
          }
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restore Subplot
        </button>
      </div>
    );
  }

  const commitTitle = () => {
    if (titleText === axes.title.text) return;
    onCommitCommand({
      type: 'SetText',
      target: { figIndex: figure.figIndex, axesIndex: axes.axesIndex, kind: 'title' },
      text: titleText,
      fontsize: axes.title.fontsize || 11,
      fontweight: axes.title.fontweight === 'bold' ? 'bold' : 'normal',
      color: axes.title.color || '#0F172A',
      pad: axes.title.pad ?? 6,
      ...(axes.title.hasCustomPos &&
      axes.title.posX !== undefined &&
      axes.title.posY !== undefined
        ? { posX: axes.title.posX, posY: axes.title.posY }
        : {}),
    });
  };

  const commitPos = (next: [number, number, number, number]) => {
    const safeW = Math.max(0.08, Math.min(0.96, next[2]));
    const safeH = Math.max(0.08, Math.min(0.96, next[3]));
    const safeX = Math.max(0.01, Math.min(0.99 - safeW, next[0]));
    const safeY = Math.max(0.01, Math.min(0.99 - safeH, next[1]));
    const clamped: [number, number, number, number] = [
      Number(safeX.toFixed(4)),
      Number(safeY.toFixed(4)),
      Number(safeW.toFixed(4)),
      Number(safeH.toFixed(4)),
    ];
    setPos(clamped);
    onCommitCommand({
      type: 'MoveAxes',
      target,
      x: clamped[0],
      y: clamped[1],
      w: clamped[2],
      h: clamped[3],
    });
  };

  const commitSG = (next: typeof sg) => {
    setSg(next);
    onCommitCommand({
      type: 'SetSpinesGrid',
      target,
      ...next,
    });
  };

  const parentPrimary =
    axes.role === 'INSET'
      ? figure.axes.find((a) => a.role === 'PRIMARY' && a.visible !== false)
      : undefined;

  const activeSeries = (axes.series ?? []).filter((s) => !s.deleted);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">
          {axes.role === 'INSET'
            ? `Inset Plot (Axes ${axes.axesIndex})`
            : axes.role === 'COLORBAR'
              ? `Colorbar (Axes ${axes.axesIndex})`
              : axes.role === 'TWIN'
                ? `Twin Axes (Axes ${axes.axesIndex})`
                : `Axes ${axes.axesIndex}`}
        </h3>
        <span className="text-xs font-mono text-slate-500">{axes.role}</span>
      </div>

      {/* Twin-Axis Switcher Banner */}
      <TwinAxisBanner figure={figure} axes={axes} onSelectTarget={onSelectTarget} />

      {/* Quick Subplot Title Add/Edit */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-slate-700">Subplot Title</label>
          <button
            type="button"
            onClick={() =>
              onSelectTarget({
                figIndex: figure.figIndex,
                axesIndex: axes.axesIndex,
                kind: 'title',
              })
            }
            className="text-[11px] text-blue-600 hover:underline cursor-pointer"
          >
            Style title
          </button>
        </div>
        <input
          ref={titleInputRef}
          type="text"
          value={titleText}
          onChange={(e) => setTitleText(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && commitTitle()}
          placeholder="Add subplot title..."
          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:border-blue-600 outline-none"
        />
        <MathTextBar
          compact
          onInsert={(tok) =>
            insertTokenAtCursor(titleInputRef.current, titleText, tok, (next) => {
              setTitleText(next);
              onCommitCommand({
                type: 'SetText',
                target: { figIndex: figure.figIndex, axesIndex: axes.axesIndex, kind: 'title' },
                text: next,
                fontsize: axes.title.fontsize || 11,
                fontweight: axes.title.fontweight === 'bold' ? 'bold' : 'normal',
                color: axes.title.color || '#0F172A',
                pad: axes.title.pad ?? 6,
                ...(axes.title.hasCustomPos &&
                axes.title.posX !== undefined &&
                axes.title.posY !== undefined
                  ? { posX: axes.title.posX, posY: axes.title.posY }
                  : {}),
              });
            })
          }
        />
      </div>

      {/* Colorbar & Colormap Inspector (when axes is a colorbar or owns a mappable) */}
      <ColorbarMappableSection
        figure={figure}
        axes={axes}
        onSelectTarget={onSelectTarget}
        onCommitCommand={onCommitCommand}
      />

      {/* Quick Plot Series Colors, Styles & Deletion */}
      {activeSeries.length > 0 && (
        <div className="space-y-1.5 pt-3 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-700">Plots on Axes {axes.axesIndex}</p>
            <button
              type="button"
              onClick={() =>
                onSelectTarget({
                  figIndex: figure.figIndex,
                  axesIndex: axes.axesIndex,
                  kind: 'series',
                  elementId: activeSeries[0]?.elementId,
                })
              }
              className="text-[11px] text-blue-600 hover:underline cursor-pointer"
            >
              Edit series
            </button>
          </div>
          <div className="space-y-1">
            {activeSeries.map((s) => (
              <div
                key={s.elementId}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md"
              >
                <button
                  type="button"
                  onClick={() =>
                    onSelectTarget({
                      figIndex: figure.figIndex,
                      axesIndex: axes.axesIndex,
                      kind: 'series',
                      elementId: s.elementId,
                    })
                  }
                  className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <SeriesGlyph series={s} />
                  <span className="truncate flex-1 font-medium text-slate-800">{s.label}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                <button
                  type="button"
                  title={`Delete ${s.label}`}
                  aria-label={`Delete ${s.label}`}
                  onClick={() => onDeleteSeries(axes.axesIndex, s)}
                  className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subplot / Inset Position & Size (Move / Resize) */}
      <div className="space-y-2.5 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-700">Position &amp; Size (transFigure)</p>
          {baselineAxes?.posBounds && (
            <button
              type="button"
              onClick={() => commitPos(baselineAxes.posBounds)}
              className="text-[11px] text-blue-600 hover:underline cursor-pointer"
            >
              Reset Position
            </button>
          )}
        </div>

        {axes.role === 'INSET' && parentPrimary?.posBounds && (
          <div className="grid grid-cols-2 gap-1.5">
            {(() => {
              const [px, py, pw, ph] = parentPrimary.posBounds;
              const padX = pw * 0.06;
              const padY = ph * 0.08;
              const iw = pos[2];
              const ih = pos[3];
              return [
                { label: 'Top-Left', next: [px + padX, py + ph - ih - padY, iw, ih] as const },
                { label: 'Top-Right', next: [px + pw - iw - padX, py + ph - ih - padY, iw, ih] as const },
                { label: 'Bottom-Left', next: [px + padX, py + padY, iw, ih] as const },
                { label: 'Bottom-Right', next: [px + pw - iw - padX, py + padY, iw, ih] as const },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => commitPos([...preset.next])}
                  className="px-2 py-1 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                >
                  {preset.label}
                </button>
              ));
            })()}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              [0, 'Left (X)'],
              [1, 'Bottom (Y)'],
              [2, 'Width (W)'],
              [3, 'Height (H)'],
            ] as const
          ).map(([idx, lbl]) => (
            <div key={lbl}>
              <label className="block text-[11px] text-slate-500 mb-1">{lbl}</label>
              <input
                type="number"
                step={0.01}
                min={0.01}
                max={0.98}
                value={Number(pos[idx].toFixed(3))}
                onChange={(e) => {
                  const next: [number, number, number, number] = [...pos];
                  next[idx] = Number(e.target.value);
                  setPos(next);
                }}
                onBlur={() => commitPos(pos)}
                onKeyDown={(e) => e.key === 'Enter' && commitPos(pos)}
                className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
              />
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-400">
          Tip: Drag this {axes.role === 'INSET' ? 'inset' : 'subplot'} directly on the canvas or drag any corner handle to resize.
        </p>
      </div>

      {/* Axis Limits */}
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-slate-700">Axis Limits</p>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">X Min</label>
            <input
              type="number"
              step="any"
              value={Number(xmin.toPrecision(5))}
              onChange={(e) => setXmin(Number(e.target.value))}
              onBlur={() =>
                onCommitCommand({ type: 'SetAxisLimits', target, axis: 'x', min: xmin, max: xmax })
              }
              className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">X Max</label>
            <input
              type="number"
              step="any"
              value={Number(xmax.toPrecision(5))}
              onChange={(e) => setXmax(Number(e.target.value))}
              onBlur={() =>
                onCommitCommand({ type: 'SetAxisLimits', target, axis: 'x', min: xmin, max: xmax })
              }
              className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Y Min</label>
            <input
              type="number"
              step="any"
              value={Number(ymin.toPrecision(5))}
              onChange={(e) => setYmin(Number(e.target.value))}
              onBlur={() =>
                onCommitCommand({ type: 'SetAxisLimits', target, axis: 'y', min: ymin, max: ymax })
              }
              className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Y Max</label>
            <input
              type="number"
              step="any"
              value={Number(ymax.toPrecision(5))}
              onChange={(e) => setYmax(Number(e.target.value))}
              onBlur={() =>
                onCommitCommand({ type: 'SetAxisLimits', target, axis: 'y', min: ymin, max: ymax })
              }
              className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
            />
          </div>
        </div>
      </div>

      {/* Spines */}
      <div className="space-y-2.5 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-700">Spines</p>
          <button
            type="button"
            onClick={() => commitSG({ ...sg, top: false, right: false, bottom: true, left: true })}
            className="text-[11px] text-blue-600 hover:underline cursor-pointer"
          >
            Hide Top & Right
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
            <label
              key={side}
              className="flex items-center justify-between px-2.5 py-1.5 border border-slate-200 rounded-md text-xs text-slate-700 capitalize cursor-pointer"
            >
              <span>{side}</span>
              <input
                type="checkbox"
                checked={sg[side]}
                onChange={(e) => commitSG({ ...sg, [side]: e.target.checked })}
                className="accent-blue-600"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div className="space-y-2.5 pt-3 border-t border-slate-100">
        <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
          <span>Show Gridlines</span>
          <input
            type="checkbox"
            checked={sg.gridVisible}
            onChange={(e) => commitSG({ ...sg, gridVisible: e.target.checked })}
            className="accent-blue-600"
          />
        </label>

        {sg.gridVisible && (
          <div className="space-y-3">
            <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md">
              {[
                { val: '-', lbl: 'Solid' },
                { val: '--', lbl: 'Dash' },
                { val: ':', lbl: 'Dot' },
                { val: '-.', lbl: 'Dash-Dot' },
              ].map((s) => (
                <button
                  key={s.val}
                  type="button"
                  onClick={() => commitSG({ ...sg, gridLinestyle: s.val })}
                  className={`flex-1 py-1 text-[11px] rounded cursor-pointer ${
                    sg.gridLinestyle === s.val
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {s.lbl}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600">Grid Opacity</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {sg.gridAlpha.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={sg.gridAlpha}
                onChange={(e) => setSg({ ...sg, gridAlpha: Number(e.target.value) })}
                onMouseUp={(e) =>
                  commitSG({ ...sg, gridAlpha: Number((e.target as HTMLInputElement).value) })
                }
                className="w-full studio-slider"
              />
            </div>
          </div>
        )}
      </div>

      {/* Studio elements attached to this axes */}
      {(axes.addedTexts.length > 0 || axes.addedAnnotations.length > 0) && (
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-700">Studio Elements on Axes {axes.axesIndex}</p>
          <div className="space-y-1">
            {axes.addedTexts.map((t) => (
              <button
                key={t.elementId}
                type="button"
                onClick={() =>
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: axes.axesIndex,
                    kind: 'added_text',
                    elementId: t.elementId,
                  })
                }
                className="w-full text-left px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md flex items-center justify-between cursor-pointer"
              >
                <span className="font-medium truncate">Tag: {t.text}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  ({t.x.toFixed(2)}, {t.y.toFixed(2)})
                </span>
              </button>
            ))}
            {axes.addedAnnotations.map((a) => (
              <button
                key={a.elementId}
                type="button"
                onClick={() =>
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: axes.axesIndex,
                    kind: 'added_annotation',
                    elementId: a.elementId,
                  })
                }
                className="w-full text-left px-2.5 py-1.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md flex items-center justify-between cursor-pointer"
              >
                <span className="font-medium truncate">Arrow: {a.text}</span>
                <span className="font-mono text-[11px] text-slate-400">data</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Reference Lines & Shaded Regions */}
      {axes.role !== 'COLORBAR' && (
        <ReferenceMarkerListSection
          figure={figure}
          axes={axes}
          onSelectTarget={onSelectTarget}
          onCommitCommand={onCommitCommand}
        />
      )}

      {/* Multi-Subplot Style Sync */}
      {axes.role === 'PRIMARY' && (
        <MultiSubplotSyncControls
          figure={figure}
          sourceAxes={axes}
          onCommitBatch={onCommitBatch}
        />
      )}

      {/* Remove Subplot */}
      <div className="pt-3 border-t border-slate-200">
        <button
          type="button"
          onClick={() => onRemoveAxes(axes.axesIndex)}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Remove {axes.role === 'INSET' ? 'Inset Plot' : 'Subplot'}
        </button>
      </div>
    </div>
  );
};

/* ==================== Ticks Inspector (with Log/Date Scale Guard) ==================== */

const TicksInspector: React.FC<{
  figure: FigureInfo;
  axes: AxesInfo;
  axis: 'x' | 'y';
  onSwitchAxis: (axis: 'x' | 'y') => void;
  onCommitCommand: (cmd: EditCommand) => void;
}> = ({ figure, axes, axis, onSwitchAxis, onCommitCommand }) => {
  const info = axis === 'x' ? axes.xticks : axes.yticks;
  const isGuarded = info.scale === 'log' || info.isDate;

  const [mode, setMode] = useState<'auto' | 'interval' | 'count' | 'manual'>(info.mode);
  const [interval, setIntervalVal] = useState<number>(() => {
    if (info.values.length >= 2) {
      return Number(Math.abs(info.values[1] - info.values[0]).toPrecision(3)) || 1;
    }
    return 1;
  });
  const [count, setCount] = useState<number>(Math.max(3, info.values.length || 5));
  const [manualVals, setManualVals] = useState<number[]>(info.values);
  const [newTickInput, setNewTickInput] = useState<string>('');
  const [minorTicks, setMinorTicks] = useState<boolean>(info.minorTicks);
  const [rotation, setRotation] = useState<number>(info.rotation);
  const [fontsize, setFontsize] = useState<number>(info.fontsize);
  const [direction, setDirection] = useState<'in' | 'out' | 'inout'>(info.direction);

  useEffect(() => {
    setMode(info.mode);
    setManualVals(info.values);
    setMinorTicks(info.minorTicks);
    setRotation(info.rotation);
    setFontsize(info.fontsize);
    setDirection(info.direction);
    if (info.values.length >= 2) {
      const diff = Math.abs(info.values[1] - info.values[0]);
      if (diff > 0) setIntervalVal(Number(diff.toPrecision(3)));
    }
  }, [info, axis, axes.axesIndex]);

  const emitTicks = (overrides?: Partial<SetTicksCommand>) => {
    const m = overrides?.mode ?? mode;
    onCommitCommand({
      type: 'SetTicks',
      target: {
        figIndex: figure.figIndex,
        axesIndex: axes.axesIndex,
        kind: axis === 'x' ? 'xticks' : 'yticks',
      },
      axis,
      mode: m,
      interval: m === 'interval' ? overrides?.interval ?? interval : undefined,
      count: m === 'count' ? overrides?.count ?? count : undefined,
      manualValues: m === 'manual' ? overrides?.manualValues ?? manualVals : undefined,
      minorTicks: overrides?.minorTicks ?? minorTicks,
      rotation: overrides?.rotation ?? rotation,
      fontsize: overrides?.fontsize ?? fontsize,
      direction: overrides?.direction ?? direction,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">Tick Editor (Axes {axes.axesIndex})</h3>
        <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md">
          {(['x', 'y'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onSwitchAxis(a)}
              className={`px-2.5 py-0.5 text-xs font-mono uppercase rounded cursor-pointer ${
                axis === a ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600'
              }`}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      {/* Automatic Log / Date Scale Guard */}
      {isGuarded && (
        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Scale Guard Active ({info.isDate ? 'Date Axis' : `${info.scale} scale`})</p>
            <p className="text-amber-800 mt-0.5">
              Linear interval locators are disabled to preserve logarithmic/date spacing. Formatting and minor ticks remain editable.
            </p>
          </div>
        </div>
      )}

      {/* Locator Mode */}
      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Locator Mode</label>
        <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 rounded-md">
          {(
            [
              ['auto', 'Auto'],
              ['interval', 'Step'],
              ['count', 'Count'],
              ['manual', 'Manual'],
            ] as const
          ).map(([m, lbl]) => {
            const dis = isGuarded && (m === 'interval' || m === 'count');
            return (
              <button
                key={m}
                type="button"
                disabled={dis}
                onClick={() => {
                  setMode(m);
                  emitTicks({ mode: m });
                }}
                className={`py-1 text-xs rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  mode === m ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                }`}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      </div>

      {mode === 'interval' && !isGuarded && (
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600">Step Interval (MultipleLocator)</label>
          <input
            type="number"
            min={0.0001}
            step="any"
            value={interval}
            onChange={(e) => {
              const v = Number(e.target.value);
              setIntervalVal(v);
              if (v > 0) emitTicks({ mode: 'interval', interval: v });
            }}
            className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
      )}

      {mode === 'count' && !isGuarded && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600">Max Tick Bins (MaxNLocator)</span>
            <span className="font-mono tabular-nums font-medium">{count}</span>
          </div>
          <input
            type="range"
            min={2}
            max={15}
            step={1}
            value={count}
            onChange={(e) => {
              const v = Number(e.target.value);
              setCount(v);
              emitTicks({ mode: 'count', count: v });
            }}
            className="w-full studio-slider"
          />
        </div>
      )}

      {mode === 'manual' && (
        <div className="space-y-2">
          <label className="block text-xs text-slate-600">Manual Tick Values</label>
          <div className="flex gap-1.5">
            <input
              type="number"
              step="any"
              value={newTickInput}
              onChange={(e) => setNewTickInput(e.target.value)}
              placeholder="Add value..."
              className="flex-1 px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
            />
            <button
              type="button"
              onClick={() => {
                const v = Number(newTickInput);
                if (!Number.isFinite(v) || newTickInput.trim() === '') return;
                const next = Array.from(new Set([...manualVals, v])).sort((a, b) => a - b);
                setManualVals(next);
                setNewTickInput('');
                emitTicks({ mode: 'manual', manualValues: next });
              }}
              className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
            {manualVals.map((v, idx) => (
              <span
                key={`${v}-${idx}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono tabular-nums bg-slate-100 text-slate-800 rounded"
              >
                {v}
                <button
                  type="button"
                  aria-label={`Remove tick ${v}`}
                  onClick={() => {
                    const next = manualVals.filter((_, i) => i !== idx);
                    setManualVals(next);
                    emitTicks({ mode: 'manual', manualValues: next });
                  }}
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Formatting Controls */}
      <div className="space-y-3 pt-3 border-t border-slate-100">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-xs text-slate-600">Font Size (pt)</label>
            <input
              type="number"
              min={5}
              max={24}
              step={0.5}
              value={fontsize}
              onChange={(e) => {
                const v = Number(e.target.value);
                setFontsize(v);
                emitTicks({ fontsize: v });
              }}
              className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs text-slate-600">Rotation</label>
            <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md">
              {[0, 45, 90].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => {
                    setRotation(deg);
                    emitTicks({ rotation: deg });
                  }}
                  className={`flex-1 py-1 text-xs font-mono rounded cursor-pointer ${
                    rotation === deg ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-600">Tick Direction</label>
          <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
            {(['out', 'in', 'inout'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => {
                  setDirection(dir);
                  emitTicks({ direction: dir });
                }}
                className={`py-1 text-xs font-mono rounded cursor-pointer ${
                  direction === dir ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                }`}
              >
                {dir}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer pt-1">
          <span>Show Minor Ticks</span>
          <input
            type="checkbox"
            checked={minorTicks}
            onChange={(e) => {
              setMinorTicks(e.target.checked);
              emitTicks({ minorTicks: e.target.checked });
            }}
            className="accent-blue-600"
          />
        </label>
      </div>
    </div>
  );
};

/* ==================== Added Text / Panel Tag Inspector ==================== */

const AddedTextInspector: React.FC<{
  figure: FigureInfo;
  axes?: AxesInfo;
  target: ArtistTarget;
  onCommitCommand: (cmd: EditCommand) => void;
  onSelectTarget: (t: ArtistTarget) => void;
}> = ({ figure, axes, target, onCommitCommand, onSelectTarget }) => {
  const tag = axes
    ? axes.addedTexts.find((t) => t.elementId === target.elementId)
    : figure.addedTexts.find((t) => t.elementId === target.elementId);

  const [text, setText] = useState(tag?.text ?? '');
  const [x, setX] = useState(tag?.x ?? 0.02);
  const [y, setY] = useState(tag?.y ?? 0.96);
  const [fontsize, setFontsize] = useState(tag?.fontsize ?? 12);
  const [fontweight, setFontweight] = useState<'normal' | 'bold'>(
    tag?.fontweight === 'bold' ? 'bold' : 'normal'
  );
  const [color, setColor] = useState(tag?.color ?? '#0F172A');
  const [ha, setHa] = useState<'left' | 'center' | 'right'>(tag?.ha ?? 'left');
  const [va, setVa] = useState<'top' | 'center' | 'bottom'>(tag?.va ?? 'top');
  const [bboxEnabled, setBboxEnabled] = useState(tag?.bboxEnabled ?? false);

  useEffect(() => {
    if (!tag) return;
    setText(tag.text);
    setX(tag.x);
    setY(tag.y);
    setFontsize(tag.fontsize);
    setFontweight(tag.fontweight === 'bold' ? 'bold' : 'normal');
    setColor(tag.color);
    setHa(tag.ha);
    setVa(tag.va);
    setBboxEnabled(tag.bboxEnabled);
  }, [tag]);

  if (!tag) return null;

  const emit = (
    ov?: Partial<{
      text: string;
      x: number;
      y: number;
      fontsize: number;
      fontweight: 'normal' | 'bold';
      color: string;
      ha: 'left' | 'center' | 'right';
      va: 'top' | 'center' | 'bottom';
      bboxEnabled: boolean;
    }>
  ) => {
    onCommitCommand({
      type: 'UpsertTextTag',
      target,
      elementId: tag.elementId,
      text: ov?.text ?? text,
      x: Number((ov?.x ?? x).toFixed(4)),
      y: Number((ov?.y ?? y).toFixed(4)),
      coordSpace: tag.coordSpace,
      fontsize: ov?.fontsize ?? fontsize,
      fontweight: ov?.fontweight ?? fontweight,
      color: ov?.color ?? color,
      ha: ov?.ha ?? ha,
      va: ov?.va ?? va,
      bboxEnabled: ov?.bboxEnabled ?? bboxEnabled,
      bboxColor: '#FFFFFF',
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">Panel Label / Text</h3>
        <span className="text-xs font-mono text-slate-400">
          {tag.coordSpace === 'axes' ? 'transAxes' : 'transFigure'}
        </span>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Text</label>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => emit()}
          onKeyDown={(e) => e.key === 'Enter' && emit()}
          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-blue-600 outline-none"
        />
        <MathTextBar
          compact
          onInsert={(tok) => {
            const next = text + tok;
            setText(next);
            emit({ text: next });
          }}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">X Coord</label>
          <input
            type="number"
            step={0.02}
            value={Number(x.toFixed(3))}
            onChange={(e) => setX(Number(e.target.value))}
            onBlur={() => emit()}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Y Coord</label>
          <input
            type="number"
            step={0.02}
            value={Number(y.toFixed(3))}
            onChange={(e) => setY(Number(e.target.value))}
            onBlur={() => emit()}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Font Size</label>
          <input
            type="number"
            min={6}
            max={32}
            step={0.5}
            value={fontsize}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFontsize(v);
              emit({ fontsize: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Weight</label>
          <div className="flex p-0.5 bg-slate-100 rounded-md">
            {(['normal', 'bold'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setFontweight(w);
                  emit({ fontweight: w });
                }}
                className={`flex-1 py-1 text-xs capitalize rounded cursor-pointer ${
                  fontweight === w ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ColorPickerRow
        value={color}
        onChange={(c) => {
          setColor(c);
          emit({ color: c });
        }}
      />

      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
        <span>White Label Box Background</span>
        <input
          type="checkbox"
          checked={bboxEnabled}
          onChange={(e) => {
            setBboxEnabled(e.target.checked);
            emit({ bboxEnabled: e.target.checked });
          }}
          className="accent-blue-600"
        />
      </label>

      <div className="pt-3 border-t border-slate-100">
        <button
          type="button"
          onClick={() => {
            onCommitCommand({
              type: 'DeleteTextTag',
              target,
              elementId: tag.elementId,
            });
            onSelectTarget({
              figIndex: figure.figIndex,
              axesIndex: target.axesIndex,
              kind: target.axesIndex !== null ? 'axes' : 'figure',
            });
          }}
          className="w-full py-1.5 px-3 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Text Tag
        </button>
      </div>
    </div>
  );
};

/* ==================== Arrow Annotation Inspector ==================== */

const AnnotationInspector: React.FC<{
  figure: FigureInfo;
  axes: AxesInfo;
  target: ArtistTarget;
  onCommitCommand: (cmd: EditCommand) => void;
  onSelectTarget: (t: ArtistTarget) => void;
}> = ({ figure, axes, target, onCommitCommand, onSelectTarget }) => {
  const ann = axes.addedAnnotations.find((a) => a.elementId === target.elementId);

  const [text, setText] = useState(ann?.text ?? 'Peak');
  const [fontsize, setFontsize] = useState(ann?.fontsize ?? 10);
  const [fontweight, setFontweight] = useState<'normal' | 'bold'>(
    ann?.fontweight === 'bold' ? 'bold' : 'normal'
  );
  const [color, setColor] = useState(ann?.color ?? '#0F172A');
  const [arrowstyle, setArrowstyle] = useState(ann?.arrowstyle ?? '->');
  const [arrowColor, setArrowColor] = useState(ann?.arrowColor ?? '#0F172A');
  const [linewidth, setLinewidth] = useState(ann?.linewidth ?? 1.5);

  useEffect(() => {
    if (!ann) return;
    setText(ann.text);
    setFontsize(ann.fontsize);
    setFontweight(ann.fontweight === 'bold' ? 'bold' : 'normal');
    setColor(ann.color);
    setArrowstyle(ann.arrowstyle);
    setArrowColor(ann.arrowColor);
    setLinewidth(ann.linewidth);
  }, [ann]);

  if (!ann) return null;

  const emit = (
    ov?: Partial<{
      text: string;
      fontsize: number;
      fontweight: 'normal' | 'bold';
      color: string;
      arrowstyle: string;
      arrowColor: string;
      linewidth: number;
    }>
  ) => {
    onCommitCommand({
      type: 'UpsertAnnotation',
      target,
      elementId: ann.elementId,
      text: ov?.text ?? text,
      xy: ann.xy,
      xytext: ann.xytext,
      fontsize: ov?.fontsize ?? fontsize,
      fontweight: ov?.fontweight ?? fontweight,
      color: ov?.color ?? color,
      arrowstyle: ov?.arrowstyle ?? arrowstyle,
      arrowColor: ov?.arrowColor ?? arrowColor,
      linewidth: ov?.linewidth ?? linewidth,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">Arrow Callout</h3>
        <span className="text-xs font-mono text-slate-400">data → axes</span>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Callout Text</label>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => emit()}
          onKeyDown={(e) => e.key === 'Enter' && emit()}
          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:border-blue-600 outline-none"
        />
        <MathTextBar
          compact
          onInsert={(tok) => {
            const next = text + tok;
            setText(next);
            emit({ text: next });
          }}
        />
      </div>

      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono tabular-nums text-slate-700 space-y-1">
        <div>
          Tip (data): ({ann.xy[0].toPrecision(4)}, {ann.xy[1].toPrecision(4)})
        </div>
        <div>
          Text (axes): ({ann.xytext[0].toFixed(2)}, {ann.xytext[1].toFixed(2)})
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Arrow Style</label>
          <select
            value={arrowstyle}
            onChange={(e) => {
              setArrowstyle(e.target.value);
              emit({ arrowstyle: e.target.value });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-md bg-white"
          >
            <option value="->">{'->'} Classic</option>
            <option value="-|>">{'-|>'} Solid Head</option>
            <option value="<->">{'<->'} Double</option>
            <option value="fancy">fancy</option>
            <option value="simple">simple</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Line Width</label>
          <input
            type="number"
            min={0.5}
            max={5}
            step={0.25}
            value={linewidth}
            onChange={(e) => {
              const v = Number(e.target.value);
              setLinewidth(v);
              emit({ linewidth: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Font Size</label>
          <input
            type="number"
            min={6}
            max={28}
            step={0.5}
            value={fontsize}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFontsize(v);
              emit({ fontsize: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Weight</label>
          <div className="flex p-0.5 bg-slate-100 rounded-md">
            {(['normal', 'bold'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setFontweight(w);
                  emit({ fontweight: w });
                }}
                className={`flex-1 py-1 text-xs capitalize rounded cursor-pointer ${
                  fontweight === w ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ColorPickerRow
        label="Text & Arrow Color"
        value={color}
        onChange={(c) => {
          setColor(c);
          setArrowColor(c);
          emit({ color: c, arrowColor: c });
        }}
      />

      <div className="pt-3 border-t border-slate-100">
        <button
          type="button"
          onClick={() => {
            onCommitCommand({
              type: 'DeleteAnnotation',
              target,
              elementId: ann.elementId,
            });
            onSelectTarget({
              figIndex: figure.figIndex,
              axesIndex: axes.axesIndex,
              kind: 'axes',
            });
          }}
          className="w-full py-1.5 px-3 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Annotation
        </button>
      </div>
    </div>
  );
};

/* ==================== Script Text Box Inspector ==================== */

const ScriptTextInspector: React.FC<{
  figure: FigureInfo;
  baselineFigure?: FigureInfo;
  axes?: AxesInfo;
  target: ArtistTarget;
  onCommitCommand: (cmd: EditCommand) => void;
  onCommitBatch: (cmds: EditCommand[]) => void;
}> = ({ figure, baselineFigure, axes, target, onCommitCommand, onCommitBatch }) => {
  const st = axes
    ? (axes.scriptTexts ?? []).find((t) => t.elementId === target.elementId)
    : (figure.scriptTexts ?? []).find((t) => t.elementId === target.elementId);

  const baselineSt = axes
    ? (baselineFigure?.axes[axes.axesIndex]?.scriptTexts ?? []).find(
        (t) => t.textIndex === st?.textIndex
      )
    : (baselineFigure?.scriptTexts ?? []).find((t) => t.textIndex === st?.textIndex);

  const [text, setText] = useState(st?.text ?? '');
  const [x, setX] = useState(st?.x ?? 0.04);
  const [y, setY] = useState(st?.y ?? 0.96);
  const [fontsize, setFontsize] = useState(st?.fontsize ?? 11);
  const [fontweight, setFontweight] = useState<'normal' | 'bold'>(
    st?.fontweight === 'bold' ? 'bold' : 'normal'
  );
  const [color, setColor] = useState(st?.color ?? '#0F172A');
  const [ha, setHa] = useState<'left' | 'center' | 'right'>(st?.ha ?? 'left');
  const [va, setVa] = useState<'top' | 'center' | 'bottom'>(st?.va ?? 'top');
  const [visible, setVisible] = useState(st?.visible ?? true);

  useEffect(() => {
    if (!st) return;
    setText(st.text);
    setX(st.x);
    setY(st.y);
    setFontsize(st.fontsize);
    setFontweight(st.fontweight === 'bold' ? 'bold' : 'normal');
    setColor(st.color);
    setHa(st.ha);
    setVa(st.va);
    setVisible(st.visible);
  }, [st]);

  if (!st) return null;

  const emit = (
    ov?: Partial<{
      text: string;
      x: number;
      y: number;
      fontsize: number;
      fontweight: 'normal' | 'bold';
      color: string;
      ha: 'left' | 'center' | 'right';
      va: 'top' | 'center' | 'bottom';
      visible: boolean;
    }>
  ) => {
    const nextText = ov?.text ?? text;
    const textModified = baselineSt ? nextText !== baselineSt.text : nextText !== st.text;
    onCommitCommand({
      type: 'EditScriptText',
      target,
      textIndex: st.textIndex,
      coordSpace: st.coordSpace,
      x: Number((ov?.x ?? x).toFixed(4)),
      y: Number((ov?.y ?? y).toFixed(4)),
      needsAxesTransform: st.needsAxesTransform,
      ...(textModified ? { text: nextText } : {}),
      fontsize: ov?.fontsize ?? fontsize,
      fontweight: ov?.fontweight ?? fontweight,
      color: ov?.color ?? color,
      ha: ov?.ha ?? ha,
      va: ov?.va ?? va,
      visible: ov?.visible ?? visible,
    });
  };

  // Sibling subplots that also have a script text box at this same textIndex
  const matchingSubplots = axes
    ? figure.axes.filter((a) =>
        (a.scriptTexts ?? []).some((item) => item.textIndex === st.textIndex)
      )
    : [];

  const applyPositionToAllSubplots = () => {
    if (matchingSubplots.length < 2) return;
    const cmds: EditCommand[] = [];
    for (const axItem of matchingSubplots) {
      const peer = (axItem.scriptTexts ?? []).find((item) => item.textIndex === st.textIndex);
      if (!peer) continue;
      cmds.push({
        type: 'EditScriptText',
        target: {
          figIndex: figure.figIndex,
          axesIndex: axItem.axesIndex,
          kind: 'script_text',
          elementId: peer.elementId,
        },
        textIndex: peer.textIndex,
        coordSpace: 'axes',
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        needsAxesTransform: peer.needsAxesTransform,
        fontsize: peer.fontsize,
        fontweight: peer.fontweight === 'bold' ? 'bold' : 'normal',
        color: peer.color,
        ha,
        va,
        visible: peer.visible,
      });
    }
    if (cmds.length > 0) {
      onCommitBatch(cmds);
    }
  };

  const corners: Array<{
    label: string;
    x: number;
    y: number;
    ha: 'left' | 'right';
    va: 'top' | 'bottom';
  }> = [
    { label: 'Upper Left', x: 0.04, y: 0.96, ha: 'left', va: 'top' },
    { label: 'Upper Right', x: 0.96, y: 0.96, ha: 'right', va: 'top' },
    { label: 'Lower Left', x: 0.04, y: 0.04, ha: 'left', va: 'bottom' },
    { label: 'Lower Right', x: 0.96, y: 0.04, ha: 'right', va: 'bottom' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">
          Text Box {axes ? `(Axes ${axes.axesIndex})` : '(Figure)'}
        </h3>
        <span className="text-xs font-mono text-slate-400">
          {st.coordSpace === 'axes' ? 'transAxes' : 'transFigure'}
        </span>
      </div>

      {/* Quick Corner Presets */}
      <div className="space-y-1.5">
        <label className="block text-xs text-slate-600">Quick Placement Presets</label>
        <div className="grid grid-cols-2 gap-1.5">
          {corners.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => {
                setX(c.x);
                setY(c.y);
                setHa(c.ha);
                setVa(c.va);
                emit({ x: c.x, y: c.y, ha: c.ha, va: c.va });
              }}
              className="px-2 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Position X / Y */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">X Position</label>
          <input
            type="number"
            step={0.02}
            value={Number(x.toFixed(3))}
            onChange={(e) => {
              const v = Number(e.target.value);
              setX(v);
              emit({ x: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Y Position</label>
          <input
            type="number"
            step={0.02}
            value={Number(y.toFixed(3))}
            onChange={(e) => {
              const v = Number(e.target.value);
              setY(v);
              emit({ y: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
      </div>

      {/* Horizontal / Vertical Anchor */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Horizontal Align</label>
          <select
            value={ha}
            onChange={(e) => {
              const v = e.target.value as 'left' | 'center' | 'right';
              setHa(v);
              emit({ ha: v });
            }}
            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Vertical Align</label>
          <select
            value={va}
            onChange={(e) => {
              const v = e.target.value as 'top' | 'center' | 'bottom';
              setVa(v);
              emit({ va: v });
            }}
            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
          >
            <option value="top">Top</option>
            <option value="center">Center</option>
            <option value="bottom">Bottom</option>
          </select>
        </div>
      </div>

      {matchingSubplots.length > 1 && (
        <button
          type="button"
          onClick={applyPositionToAllSubplots}
          className="w-full py-1.5 px-3 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
        >
          Apply Position to All {matchingSubplots.length} Subplots
        </button>
      )}

      {/* Multi-line Text Content */}
      <div className="space-y-1.5 pt-2 border-t border-slate-100">
        <label className="block text-xs text-slate-600">Text Content</label>
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => emit()}
          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none resize-y"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-slate-600 mb-1">Font Size</label>
          <input
            type="number"
            min={6}
            max={36}
            step={0.5}
            value={fontsize}
            onChange={(e) => {
              const v = Number(e.target.value);
              setFontsize(v);
              emit({ fontsize: v });
            }}
            className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-600 mb-1">Weight</label>
          <div className="flex p-0.5 bg-slate-100 rounded-md">
            {(['normal', 'bold'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setFontweight(w);
                  emit({ fontweight: w });
                }}
                className={`flex-1 py-1 text-xs capitalize rounded cursor-pointer ${
                  fontweight === w ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'text-slate-600'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ColorPickerRow
        value={color}
        onChange={(c) => {
          setColor(c);
          emit({ color: c });
        }}
      />

      <label className="flex items-center justify-between text-xs text-slate-700 pt-2 border-t border-slate-100 cursor-pointer">
        <span>Visible</span>
        <input
          type="checkbox"
          checked={visible}
          onChange={(e) => {
            setVisible(e.target.checked);
            emit({ visible: e.target.checked });
          }}
          className="accent-blue-600"
        />
      </label>

      {baselineSt && (
        <button
          type="button"
          onClick={() => {
            const bw: 'normal' | 'bold' = baselineSt.fontweight === 'bold' ? 'bold' : 'normal';
            setText(baselineSt.text);
            setX(baselineSt.x);
            setY(baselineSt.y);
            setFontsize(baselineSt.fontsize);
            setFontweight(bw);
            setColor(baselineSt.color);
            setHa(baselineSt.ha);
            setVa(baselineSt.va);
            setVisible(baselineSt.visible);
            onCommitCommand({
              type: 'EditScriptText',
              target,
              textIndex: st.textIndex,
              coordSpace: st.coordSpace,
              x: baselineSt.x,
              y: baselineSt.y,
              needsAxesTransform: st.needsAxesTransform,
              fontsize: baselineSt.fontsize,
              fontweight: bw,
              color: baselineSt.color,
              ha: baselineSt.ha,
              va: baselineSt.va,
              visible: baselineSt.visible,
            });
          }}
          className="w-full py-1.5 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-md cursor-pointer"
        >
          Reset Text Box
        </button>
      )}
    </div>
  );
};

/* ==================== Shared Color Picker Row ==================== */

const ColorPickerRow: React.FC<{
  label?: string;
  value: string;
  onChange: (hex: string) => void;
}> = ({ label = 'Color', value, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-600">{label}</span>
      <span className="font-mono text-slate-500 uppercase">{value}</span>
    </div>
    <div className="flex items-center gap-1.5">
      {SWATCHES.map((hex) => (
        <button
          key={hex}
          type="button"
          onClick={() => onChange(hex)}
          aria-label={`Color ${hex}`}
          className={`w-6 h-6 rounded border cursor-pointer ${
            value.toLowerCase() === hex.toLowerCase()
              ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
              : 'border-slate-300'
          }`}
          style={{ backgroundColor: hex }}
        />
      ))}
      <ColorInput
        ariaLabel="Custom color"
        value={value}
        fallback="#0F172A"
        onCommit={onChange}
        className="w-7 h-6 p-0 border border-slate-200 rounded cursor-pointer bg-white ml-auto"
      />
    </div>
  </div>
);
