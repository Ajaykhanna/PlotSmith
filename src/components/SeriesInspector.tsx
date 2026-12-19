import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, ChevronRight, Trash2, RotateCcw } from 'lucide-react';
import {
  ArtistTarget,
  AxesInfo,
  EditCommand,
  FigureInfo,
  LineStyleValue,
  MarkerValue,
  SeriesInfo,
  StyleSeriesCommand,
  VisionMode,
} from '../core/types';
import {
  COLORBLIND_PALETTES,
  VISION_MODES,
  buildFigurePaletteCommands,
} from '../core/presets';
import { ColorInput } from './ColorInput';

const PLOT_SWATCHES = [
  '#2563EB', // Cobalt
  '#0F766E', // Teal
  '#DC2626', // Crimson
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#0F172A', // Ink Slate
  '#0284C7', // Cerulean
  '#DB2777', // Rose
];

const LINE_STYLES: { value: LineStyleValue; label: string; dashArray?: string }[] = [
  { value: '-', label: 'Solid', dashArray: '' },
  { value: '--', label: 'Dash', dashArray: '6 3' },
  { value: ':', label: 'Dot', dashArray: '2 2.5' },
  { value: '-.', label: 'Dash-Dot', dashArray: '6 2.5 1.5 2.5' },
  { value: 'None', label: 'None' },
];

const MARKERS: { value: MarkerValue; glyph: string; title: string }[] = [
  { value: '', glyph: '—', title: 'No marker' },
  { value: 'o', glyph: '○', title: 'Circle' },
  { value: 's', glyph: '□', title: 'Square' },
  { value: '^', glyph: '△', title: 'Triangle' },
  { value: 'D', glyph: '◇', title: 'Diamond' },
  { value: 'x', glyph: '×', title: 'Cross' },
  { value: '+', glyph: '+', title: 'Plus' },
];

function buildSeriesCommand(
  figIndex: number,
  axesIndex: number,
  s: SeriesInfo,
  overrides: Partial<StyleSeriesCommand>
): StyleSeriesCommand {
  return {
    type: 'StyleSeries',
    target: {
      figIndex,
      axesIndex,
      kind: 'series',
      elementId: s.elementId,
    },
    seriesKind: s.seriesKind,
    artistIndex: s.artistIndex,
    color: overrides.color ?? s.color,
    linestyle: s.seriesKind === 'line' ? overrides.linestyle ?? s.linestyle ?? '-' : undefined,
    linewidth: s.seriesKind === 'line' ? overrides.linewidth ?? s.linewidth ?? 1.5 : undefined,
    marker: s.seriesKind === 'line' ? overrides.marker ?? s.marker ?? '' : undefined,
    markersize: s.seriesKind === 'line' ? overrides.markersize ?? s.markersize ?? 6 : undefined,
    alpha: overrides.alpha ?? s.alpha,
    visible: overrides.visible ?? s.visible,
  };
}

export const SeriesGlyph: React.FC<{ series: SeriesInfo }> = ({ series }) => {
  if (series.seriesKind === 'bar') {
    return (
      <svg width="24" height="14" viewBox="0 0 24 14" className="shrink-0" aria-hidden="true">
        <rect x="2" y="5" width="5" height="8" rx="1" fill={series.color} opacity={series.alpha} />
        <rect x="9.5" y="2" width="5" height="11" rx="1" fill={series.color} opacity={series.alpha} />
        <rect x="17" y="7" width="5" height="6" rx="1" fill={series.color} opacity={series.alpha} />
      </svg>
    );
  }
  if (series.seriesKind === 'image') {
    return (
      <svg width="24" height="14" viewBox="0 0 24 14" className="shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="6.5" height="5" fill="#1E3A8A" opacity={series.alpha} />
        <rect x="8.5" y="2" width="6.5" height="5" fill="#2563EB" opacity={series.alpha} />
        <rect x="15" y="2" width="7" height="5" fill="#38BDF8" opacity={series.alpha} />
        <rect x="2" y="7" width="6.5" height="5" fill="#0F766E" opacity={series.alpha} />
        <rect x="8.5" y="7" width="6.5" height="5" fill="#F59E0B" opacity={series.alpha} />
        <rect x="15" y="7" width="7" height="5" fill="#FDE047" opacity={series.alpha} />
      </svg>
    );
  }
  if (series.seriesKind === 'collection') {
    return (
      <svg width="24" height="14" viewBox="0 0 24 14" className="shrink-0" aria-hidden="true">
        <circle cx="5" cy="9" r="2.3" fill={series.color} opacity={Math.max(0.45, series.alpha)} />
        <circle cx="12" cy="4.5" r="2.3" fill={series.color} opacity={Math.max(0.45, series.alpha)} />
        <circle cx="19" cy="7.5" r="2.3" fill={series.color} opacity={Math.max(0.45, series.alpha)} />
      </svg>
    );
  }
  const dash =
    series.linestyle === '--'
      ? '5 2.5'
      : series.linestyle === ':'
        ? '1.8 2.2'
        : series.linestyle === '-.'
          ? '5 2 1.4 2'
          : undefined;
  return (
    <svg width="24" height="14" viewBox="0 0 24 14" className="shrink-0" aria-hidden="true">
      {series.linestyle !== 'None' && (
        <line
          x1="1"
          y1="7"
          x2="23"
          y2="7"
          stroke={series.color}
          strokeWidth={Math.min(3.2, Math.max(1.4, series.linewidth ?? 2))}
          strokeDasharray={dash}
          opacity={series.alpha}
        />
      )}
      {series.marker && (
        <circle cx="12" cy="7" r="2.6" fill={series.color} stroke="#FFFFFF" strokeWidth="0.8" />
      )}
    </svg>
  );
};

/* ==================== Subplot Series Inspector ==================== */

interface SeriesInspectorProps {
  figure: FigureInfo;
  axes: AxesInfo;
  selectedElementId?: string;
  onSelectTarget: (target: ArtistTarget) => void;
  onCommitCommand: (cmd: EditCommand) => void;
  onCommitBatch: (cmds: EditCommand[]) => void;
  onDeleteSeries: (axesIndex: number, series: SeriesInfo) => void;
}

export const SeriesInspector: React.FC<SeriesInspectorProps> = ({
  figure,
  axes,
  selectedElementId,
  onSelectTarget,
  onCommitCommand,
  onCommitBatch,
  onDeleteSeries,
}) => {
  const allSeries = axes.series ?? [];
  const seriesList = allSeries.filter((s) => !s.deleted);
  const deletedSeriesList = allSeries.filter((s) => s.deleted);
  const activeSeries =
    seriesList.find((s) => s.elementId === selectedElementId) ?? seriesList[0] ?? null;

  const [color, setColor] = useState(activeSeries?.color ?? '#2563EB');
  const [linestyle, setLinestyle] = useState<LineStyleValue>(activeSeries?.linestyle ?? '-');
  const [linewidth, setLinewidth] = useState<number>(activeSeries?.linewidth ?? 2.0);
  const [marker, setMarker] = useState<MarkerValue>(activeSeries?.marker ?? '');
  const [markersize, setMarkersize] = useState<number>(activeSeries?.markersize ?? 6.0);
  const [alpha, setAlpha] = useState<number>(activeSeries?.alpha ?? 1.0);
  const [visible, setVisible] = useState<boolean>(activeSeries?.visible ?? true);

  useEffect(() => {
    if (!activeSeries) return;
    setColor(activeSeries.color);
    setLinestyle(activeSeries.linestyle ?? '-');
    setLinewidth(activeSeries.linewidth ?? 2.0);
    setMarker(activeSeries.marker ?? '');
    setMarkersize(activeSeries.markersize ?? 6.0);
    setAlpha(activeSeries.alpha);
    setVisible(activeSeries.visible);
  }, [activeSeries]);

  const restoreSeries = (s: SeriesInfo) => {
    onCommitCommand({
      type: 'DeleteSeries',
      target: {
        figIndex: figure.figIndex,
        axesIndex: axes.axesIndex,
        kind: 'series',
        elementId: s.elementId,
      },
      seriesKind: s.seriesKind,
      artistIndex: s.artistIndex,
      deleted: false,
    });
    onSelectTarget({
      figIndex: figure.figIndex,
      axesIndex: axes.axesIndex,
      kind: 'series',
      elementId: s.elementId,
    });
  };

  if (allSeries.length === 0) {
    return (
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-900">
          Plot Series (Axes {axes.axesIndex})
        </h3>
        <p className="text-xs text-slate-500 leading-relaxed">
          No selectable line, bar, scatter, or image plots detected on this subplot.
        </p>
      </div>
    );
  }

  const commit = (overrides: Partial<StyleSeriesCommand>) => {
    if (!activeSeries) return;
    onCommitCommand(
      buildSeriesCommand(figure.figIndex, axes.axesIndex, activeSeries, {
        color,
        linestyle,
        linewidth,
        marker,
        markersize,
        alpha,
        visible,
        ...overrides,
      })
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-900">
          Plot Series (Axes {axes.axesIndex})
        </h3>
        <span className="text-xs font-mono text-slate-400 tabular-nums">
          {seriesList.length} {seriesList.length === 1 ? 'plot' : 'plots'}
        </span>
      </div>

      {/* Series Selector List */}
      <div className="space-y-1">
        {seriesList.map((s) => {
          const isSelected = activeSeries?.elementId === s.elementId;
          return (
            <div
              key={s.elementId}
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md border transition-colors ${
                isSelected
                  ? 'border-blue-600 bg-blue-50/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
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
                className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                <SeriesGlyph series={s} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-900 truncate">{s.label}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {s.seriesKind === 'line'
                      ? `line · ${s.linestyle ?? '-'} · ${(s.linewidth ?? 1.5).toFixed(1)}pt`
                      : s.seriesKind}
                  </div>
                </div>
              </button>

              {s.seriesKind !== 'image' && (
                <ColorInput
                  ariaLabel={`Quick color for ${s.label}`}
                  value={s.color}
                  fallback="#2563EB"
                  onPreviewChange={(nextColor) => {
                    if (isSelected) setColor(nextColor);
                  }}
                  onCommit={(nextColor) => {
                    if (isSelected) setColor(nextColor);
                    onCommitCommand(
                      buildSeriesCommand(figure.figIndex, axes.axesIndex, s, { color: nextColor })
                    );
                  }}
                  className="w-5 h-5 p-0 border border-slate-200 rounded cursor-pointer bg-white shrink-0"
                />
              )}

              <button
                type="button"
                aria-label={s.visible ? `Hide ${s.label}` : `Show ${s.label}`}
                title={s.visible ? 'Hide plot' : 'Show plot'}
                onClick={() => {
                  const nextVis = !s.visible;
                  if (isSelected) setVisible(nextVis);
                  onCommitCommand(
                    buildSeriesCommand(figure.figIndex, axes.axesIndex, s, { visible: nextVis })
                  );
                }}
                className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                {s.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                aria-label={`Delete ${s.label}`}
                title="Delete plot"
                onClick={() => onDeleteSeries(axes.axesIndex, s)}
                className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Selected Series Precision Controls */}
      {activeSeries && (
        <div className="space-y-4 pt-3 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 truncate">
              {activeSeries.label}
            </span>
            <span className="text-[11px] font-mono text-slate-500 uppercase">{color}</span>
          </div>

          {/* Plot Color Swatches + Custom Hex */}
          {activeSeries.seriesKind !== 'image' && (
            <div className="space-y-1.5">
              <label className="block text-xs text-slate-600">Plot Color</label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {PLOT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setColor(hex);
                      commit({ color: hex });
                    }}
                    aria-label={`Set color ${hex}`}
                    className={`w-6 h-6 rounded border cursor-pointer ${
                      color.toLowerCase() === hex.toLowerCase()
                        ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <ColorInput
                  ariaLabel="Custom plot color"
                  value={color}
                  fallback="#2563EB"
                  onPreviewChange={(nextColor) => setColor(nextColor)}
                  onCommit={(nextColor) => {
                    setColor(nextColor);
                    commit({ color: nextColor });
                  }}
                  className="w-7 h-6 p-0 border border-slate-200 rounded cursor-pointer bg-white ml-auto"
                />
              </div>
            </div>
          )}

          {/* Line-specific styling controls */}
          {activeSeries.seriesKind === 'line' && (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs text-slate-600">Line Style</label>
                <div className="grid grid-cols-5 gap-1 p-0.5 bg-slate-100 rounded-md">
                  {LINE_STYLES.map((st) => (
                    <button
                      key={st.value}
                      type="button"
                      title={st.label}
                      onClick={() => {
                        setLinestyle(st.value);
                        commit({ linestyle: st.value });
                      }}
                      className={`py-1.5 px-1 rounded flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                        linestyle === st.value
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st.value === 'None' ? (
                        <span className="text-[10px] font-mono leading-3">None</span>
                      ) : (
                        <svg width="26" height="8" viewBox="0 0 26 8" aria-hidden="true">
                          <line
                            x1="1"
                            y1="4"
                            x2="25"
                            y2="4"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeDasharray={st.dashArray}
                          />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Line Width (pt)</span>
                  <span className="font-mono tabular-nums text-slate-900 font-medium">
                    {linewidth.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={6}
                  step={0.25}
                  value={linewidth}
                  onChange={(e) => setLinewidth(Number(e.target.value))}
                  onMouseUp={(e) =>
                    commit({ linewidth: Number((e.target as HTMLInputElement).value) })
                  }
                  onTouchEnd={(e) =>
                    commit({ linewidth: Number((e.target as HTMLInputElement).value) })
                  }
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Marker Style</span>
                  {marker && (
                    <span className="text-[11px] font-mono text-slate-500">
                      size {markersize.toFixed(1)}pt
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-7 gap-1 p-0.5 bg-slate-100 rounded-md">
                  {MARKERS.map((mk) => (
                    <button
                      key={mk.value || 'none'}
                      type="button"
                      title={mk.title}
                      onClick={() => {
                        setMarker(mk.value);
                        commit({ marker: mk.value });
                      }}
                      className={`py-1 text-xs rounded transition-colors cursor-pointer ${
                        marker === mk.value
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mk.glyph}
                    </button>
                  ))}
                </div>
                {marker && (
                  <input
                    type="range"
                    min={2}
                    max={14}
                    step={0.5}
                    value={markersize}
                    onChange={(e) => setMarkersize(Number(e.target.value))}
                    onMouseUp={(e) =>
                      commit({ markersize: Number((e.target as HTMLInputElement).value) })
                    }
                    className="w-full studio-slider mt-1"
                  />
                )}
              </div>
            </>
          )}

          {/* Opacity Slider */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Opacity (alpha)</span>
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {alpha.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={alpha}
              onChange={(e) => setAlpha(Number(e.target.value))}
              onMouseUp={(e) => commit({ alpha: Number((e.target as HTMLInputElement).value) })}
              onTouchEnd={(e) => commit({ alpha: Number((e.target as HTMLInputElement).value) })}
              className="w-full studio-slider"
            />
          </div>

          <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
            <span>Series Visible</span>
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => {
                setVisible(e.target.checked);
                commit({ visible: e.target.checked });
              }}
              className="accent-blue-600"
            />
          </label>

          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onDeleteSeries(axes.axesIndex, activeSeries)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Plot
            </button>
          </div>
        </div>
      )}

      {/* One-Click Colorblind-Safe Palette Recoloring for Subplot */}
      {seriesList.filter((s) => s.seriesKind !== 'image').length > 0 && (
        <div className="space-y-1.5 pt-3 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-700">Colorblind-Safe Palettes (Subplot)</p>
          <div className="grid grid-cols-2 gap-1.5">
            {COLORBLIND_PALETTES.map((pal) => (
              <button
                key={pal.id}
                type="button"
                onClick={() => {
                  const batch = buildFigurePaletteCommands(figure, pal, axes);
                  if (batch.length > 0) onCommitBatch(batch);
                }}
                className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 border border-slate-200 rounded-md cursor-pointer flex flex-col items-start gap-1 transition-colors"
              >
                <div className="flex items-center justify-between w-full gap-1">
                  <span className="truncate font-semibold text-slate-800">{pal.name}</span>
                </div>
                <div className="flex gap-0.5">
                  {pal.colors.slice(0, 5).map((hex) => (
                    <span
                      key={hex}
                      className="w-3 h-2 rounded-xs"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Restore Deleted Plots */}
      {deletedSeriesList.length > 0 && (
        <div className="space-y-1.5 pt-3 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-500">
            Deleted Plots ({deletedSeriesList.length})
          </p>
          <div className="space-y-1">
            {deletedSeriesList.map((s) => (
              <div
                key={s.elementId}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs"
              >
                <span className="text-slate-500 line-through truncate">{s.label}</span>
                <button
                  type="button"
                  onClick={() => restoreSeries(s)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restore
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== Figure-Wide Plots & Colors Overview ==================== */

interface FigureSeriesOverviewProps {
  figure: FigureInfo;
  visionMode?: VisionMode;
  onChangeVisionMode?: (mode: VisionMode) => void;
  onSelectTarget: (target: ArtistTarget) => void;
  onCommitCommand: (cmd: EditCommand) => void;
  onCommitBatch: (cmds: EditCommand[]) => void;
  onDeleteSeries: (axesIndex: number, series: SeriesInfo) => void;
}

export const FigureSeriesOverview: React.FC<FigureSeriesOverviewProps> = ({
  figure,
  visionMode = 'normal',
  onChangeVisionMode,
  onSelectTarget,
  onCommitCommand,
  onCommitBatch,
  onDeleteSeries,
}) => {
  const axesWithSeries = figure.axes.filter(
    (a) => a.visible !== false && (a.series?.length ?? 0) > 0
  );

  if (axesWithSeries.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        No line, scatter, bar, or image plots detected across visible subplots in this figure.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Live Colorblind & Print Vision Preview */}
      {onChangeVisionMode && (
        <div className="space-y-1.5 pb-3 border-b border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">Color Vision Preview</h3>
            <span className="text-[11px] font-mono text-slate-400">Preview only</span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-md">
            {VISION_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.label}
                onClick={() => onChangeVisionMode(m.id)}
                className={`py-1 px-1.5 text-[11px] rounded transition-colors cursor-pointer truncate ${
                  visionMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs font-medium'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* One-Click Colorblind-Safe Palettes (Entire Figure) */}
      <div className="space-y-1.5 pb-3 border-b border-slate-200">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-900">Apply Palette to All Panels</h3>
          <span className="text-[11px] font-mono text-slate-400">CVD-safe</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {COLORBLIND_PALETTES.map((pal) => (
            <button
              key={pal.id}
              type="button"
              onClick={() => {
                const batch = buildFigurePaletteCommands(figure, pal);
                if (batch.length > 0) onCommitBatch(batch);
              }}
              className="px-2 py-1.5 text-left border border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 rounded-md transition-colors cursor-pointer"
            >
              <div className="text-[11px] font-semibold text-slate-800 truncate">{pal.name}</div>
              <div className="flex gap-0.5 mt-1">
                {pal.colors.slice(0, 6).map((hex) => (
                  <span
                    key={hex}
                    className="h-2 flex-1 rounded-xs"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-slate-900">All Subplots · Plots &amp; Styles</h3>
        <p className="text-xs text-slate-500 mt-1">
          Select any plot to style or delete it, or click a curve or bar directly on the canvas.
        </p>
      </div>

      {axesWithSeries.map((ax) => {
        const activeList = ax.series.filter((s) => !s.deleted);
        const deletedList = ax.series.filter((s) => s.deleted);
        return (
          <div key={ax.axesIndex} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800 truncate">
                Axes {ax.axesIndex}
                {ax.title.text ? ` · ${ax.title.text}` : ''}
              </span>
              <button
                type="button"
                onClick={() =>
                  onSelectTarget({
                    figIndex: figure.figIndex,
                    axesIndex: ax.axesIndex,
                    kind: 'series',
                    elementId: activeList[0]?.elementId,
                  })
                }
                className="text-[11px] text-blue-600 hover:underline cursor-pointer shrink-0"
              >
                Edit all
              </button>
            </div>

            <div className="space-y-1">
              {activeList.map((s) => (
                <div
                  key={s.elementId}
                  className="flex items-center gap-2 px-2.5 py-1.5 border border-slate-200 rounded-md bg-white hover:bg-slate-50 transition-colors"
                >
                  {s.seriesKind !== 'image' && (
                    <ColorInput
                      ariaLabel={`Color for ${s.label} in Axes ${ax.axesIndex}`}
                      value={s.color}
                      fallback="#2563EB"
                      onCommit={(nextColor) =>
                        onCommitCommand(
                          buildSeriesCommand(figure.figIndex, ax.axesIndex, s, {
                            color: nextColor,
                          })
                        )
                      }
                      className="w-5 h-5 p-0 border border-slate-200 rounded cursor-pointer bg-white shrink-0"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTarget({
                        figIndex: figure.figIndex,
                        axesIndex: ax.axesIndex,
                        kind: 'series',
                        elementId: s.elementId,
                      })
                    }
                    className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    <SeriesGlyph series={s} />
                    <span className="text-xs text-slate-800 truncate flex-1">{s.label}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${s.label}`}
                    title="Delete plot"
                    onClick={() => onDeleteSeries(ax.axesIndex, s)}
                    className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {deletedList.map((s) => (
                <div
                  key={s.elementId}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
                >
                  <span className="text-slate-400 line-through truncate">{s.label}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onCommitCommand({
                        type: 'DeleteSeries',
                        target: {
                          figIndex: figure.figIndex,
                          axesIndex: ax.axesIndex,
                          kind: 'series',
                          elementId: s.elementId,
                        },
                        seriesKind: s.seriesKind,
                        artistIndex: s.artistIndex,
                        deleted: false,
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
          </div>
        );
      })}
    </div>
  );
};
