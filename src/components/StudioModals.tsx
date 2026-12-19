import React, { useEffect, useState } from 'react';
import { X, Download, CheckCircle2, XCircle, AlertTriangle, Loader2 } from 'lucide-react';
import {
  ConflictInfo,
  ExportOptions,
  FigureInfo,
  ParityResult,
  RecordedExport,
} from '../core/types';

/* ==================== Export Figure Modal (Ctrl+E) ==================== */

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  scriptName: string;
  recordedExports: RecordedExport[];
  isExporting: boolean;
  onExport: (opts: ExportOptions) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  scriptName,
  recordedExports,
  isExporting,
  onExport,
}) => {
  const defaultBase = scriptName.replace(/\.py$/i, '');
  const recorded = recordedExports[0];

  const [format, setFormat] = useState<ExportOptions['format']>('pdf');
  const [filename, setFilename] = useState(`${defaultBase}.pdf`);
  const [dpi, setDpi] = useState<number>(300);
  const [bboxInches, setBboxInches] = useState<'tight' | null>('tight');
  const [padInches, setPadInches] = useState<number>(0.1);
  const [transparent, setTransparent] = useState<boolean>(false);
  const [syncToScript, setSyncToScript] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    if (recorded?.filename) {
      const extMatch = recorded.filename.match(/\.(pdf|svg|eps|png|tiff|tif)$/i);
      const detectedFmt = extMatch
        ? (extMatch[1].toLowerCase().replace('tif', 'tiff') as ExportOptions['format'])
        : 'pdf';
      setFormat(detectedFmt);
      setFilename(recorded.filename);
      setDpi(recorded.dpi ?? 300);
      setBboxInches(recorded.bboxInches === 'tight' ? 'tight' : null);
      setTransparent(Boolean(recorded.transparent));
    } else {
      setFormat('pdf');
      setFilename(`${defaultBase}.pdf`);
      setDpi(300);
      setBboxInches('tight');
      setTransparent(false);
    }
    setSyncToScript(false);
  }, [open, recorded, defaultBase]);

  if (!open) return null;

  const handleFormatChange = (nextFmt: ExportOptions['format']) => {
    setFormat(nextFmt);
    setFilename((prev) => {
      const stripped = prev.replace(/\.(pdf|svg|eps|png|tiff|tif)$/i, '');
      return `${stripped || defaultBase}.${nextFmt}`;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 rounded-lg w-full max-w-md z-10 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Export Publication Figure
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {recorded?.filename && (
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600">
              Pre-filled from intercepted <code className="font-mono text-slate-900">savefig("{recorded.filename}")</code> call in your script.
            </div>
          )}

          {/* Format selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Output Format</label>
            <div className="grid grid-cols-5 gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  ['pdf', 'PDF'],
                  ['svg', 'SVG'],
                  ['eps', 'EPS'],
                  ['png', 'PNG'],
                  ['tiff', 'TIFF'],
                ] as const
              ).map(([fmt, lbl]) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => handleFormatChange(fmt)}
                  className={`py-1.5 text-xs font-mono font-medium rounded cursor-pointer ${
                    format === fmt
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              {format === 'pdf' || format === 'svg' || format === 'eps'
                ? 'Vector publication format — infinite sharpness for journals & LaTeX.'
                : 'High-resolution raster output rendered cleanly with zero UI overlays.'}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Filename</label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-md focus:border-blue-600 outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Resolution (DPI)</label>
              <div className="flex gap-1">
                {[150, 300, 600].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDpi(d)}
                    className={`flex-1 py-1 text-xs font-mono rounded border cursor-pointer ${
                      dpi === d
                        ? 'bg-blue-50 border-blue-600 text-blue-700 font-semibold'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={72}
                max={1200}
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
                className="w-full px-2.5 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md mt-1"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Bounding Box</label>
              <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setBboxInches('tight')}
                  className={`flex-1 py-1 text-xs rounded cursor-pointer ${
                    bboxInches === 'tight' ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                  }`}
                >
                  Tight
                </button>
                <button
                  type="button"
                  onClick={() => setBboxInches(null)}
                  className={`flex-1 py-1 text-xs rounded cursor-pointer ${
                    bboxInches === null ? 'bg-white text-slate-900 shadow-xs font-medium' : 'text-slate-600'
                  }`}
                >
                  Standard
                </button>
              </div>
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-600">Pad (in)</span>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={padInches}
                  onChange={(e) => setPadInches(Number(e.target.value))}
                  className="w-20 px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span>Transparent Background</span>
              <input
                type="checkbox"
                checked={transparent}
                onChange={(e) => setTransparent(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span>Also sync this savefig() call into the script</span>
              <input
                type="checkbox"
                checked={syncToScript}
                onChange={(e) => setSyncToScript(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() =>
              onExport({
                format,
                filename: filename.trim() || `${defaultBase}.${format}`,
                dpi: Math.max(72, Math.min(1200, dpi || 300)),
                bboxInches,
                padInches,
                transparent,
                syncToScript,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md cursor-pointer"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {isExporting ? 'Rendering...' : `Download ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== Visual Parity Verification Modal ==================== */

interface ParityModalProps {
  open: boolean;
  onClose: () => void;
  isVerifying: boolean;
  result: ParityResult | null;
  error: string | null;
  onRerun: () => void;
}

export const ParityModal: React.FC<ParityModalProps> = ({
  open,
  onClose,
  isVerifying,
  result,
  error,
  onRerun,
}) => {
  const [viewMode, setViewMode] = useState<'side' | 'diff'>('side');
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/35" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col z-10 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Standalone Script Visual Parity Verification
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Executes your complete patched .py script in an isolated Python namespace without PlotSmith replay and pixel-diffs against the live canvas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close parity dialog"
            className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {isVerifying ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-600 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <p className="text-xs font-medium">
                Executing standalone patched script in clean Python namespace...
              </p>
            </div>
          ) : error ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 font-mono whitespace-pre-wrap">
              {error}
            </div>
          ) : result ? (
            <>
              {/* Metrics Summary Strip */}
              <div className="grid grid-cols-4 gap-3 border border-slate-200 rounded-md p-3.5 bg-slate-50">
                <div className="flex items-center gap-2">
                  {result.passed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                  )}
                  <div>
                    <div className="text-[11px] text-slate-500">Verification</div>
                    <div
                      className={`text-xs font-semibold ${
                        result.passed ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {result.passed ? 'Exact Parity Pass' : 'Mismatch Detected'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500">Mean Abs Error</div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {result.mae.toExponential(2)}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500">Pixel Match</div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {result.matchPercent.toFixed(3)}%
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500">Max Channel Delta</div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {result.maxDelta} / 255
                  </div>
                </div>
              </div>

              {/* View Mode Switch */}
              <div className="flex items-center justify-between">
                <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setViewMode('side')}
                    className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                      viewMode === 'side' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Side-by-Side
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('diff')}
                    className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                      viewMode === 'diff' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Pixel Difference Map
                  </button>
                </div>
                <span className="text-xs text-slate-500">Threshold: MAE &lt; 1.00e-3</span>
              </div>

              {viewMode === 'side' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                    <div className="px-3 py-1.5 border-b border-slate-100 text-xs font-medium text-slate-700 bg-slate-50">
                      Live Studio Figure
                    </div>
                    <img
                      src={`data:image/png;base64,${result.studioPng}`}
                      alt="Live Studio Figure"
                      className="w-full block"
                    />
                  </div>
                  <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                    <div className="px-3 py-1.5 border-b border-slate-100 text-xs font-medium text-slate-700 bg-slate-50">
                      Standalone Patched Script Output
                    </div>
                    <img
                      src={`data:image/png;base64,${result.standalonePng}`}
                      alt="Standalone Script Output"
                      className="w-full block"
                    />
                  </div>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-md overflow-hidden bg-white max-w-2xl mx-auto">
                  <div className="px-3 py-1.5 border-b border-slate-100 text-xs font-medium text-slate-700 bg-slate-50">
                    Pixel Delta Heatmap (crimson marks any pixel delta &gt; 1/255)
                  </div>
                  <img
                    src={`data:image/png;base64,${result.diffPng}`}
                    alt="Pixel difference map"
                    className="w-full block"
                  />
                </div>
              )}
            </>
          ) : null}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onRerun}
            disabled={isVerifying}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Re-Verify
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== Auto-Label Panels Modal (Ctrl+L) ==================== */

interface AutoLabelModalProps {
  open: boolean;
  onClose: () => void;
  figure: FigureInfo | undefined;
  onApply: (config: {
    style: '(a)' | 'a' | '(A)' | 'A';
    placement: 'inside-tl' | 'outside-tl' | 'inside-tr';
    fontsize: number;
    bold: boolean;
  }) => void;
}

export const AutoLabelModal: React.FC<AutoLabelModalProps> = ({
  open,
  onClose,
  figure,
  onApply,
}) => {
  const [style, setStyle] = useState<'(a)' | 'a' | '(A)' | 'A'>('(a)');
  const [placement, setPlacement] = useState<'inside-tl' | 'outside-tl' | 'inside-tr'>('inside-tl');
  const [fontsize, setFontsize] = useState<number>(12);
  const [bold, setBold] = useState<boolean>(true);

  if (!open || !figure) return null;

  const visibleAxes = figure.axes.filter((a) => a.visible !== false);
  const primaryCount = visibleAxes.filter((a) => a.role === 'PRIMARY').length;
  const skippedCount = visibleAxes.length - primaryCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 rounded-lg w-full max-w-sm z-10 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Auto-Label Primary Panels
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auto-label dialog"
            className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Labels <strong className="text-slate-900">{primaryCount} primary</strong> subplot
            {primaryCount === 1 ? '' : 's'} in top-to-bottom, left-to-right reading order
            {skippedCount > 0
              ? ` (automatically skipping ${skippedCount} colorbar/twin/inset axes).`
              : '.'}
          </p>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Label Format</label>
            <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-100 rounded-md">
              {(['(a)', 'a', '(A)', 'A'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStyle(s)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded cursor-pointer ${
                    style === s ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Corner Anchor (transAxes)</label>
            <div className="space-y-1.5">
              {(
                [
                  ['inside-tl', 'Inside Top-Left (0.02, 0.96)'],
                  ['outside-tl', 'Outside Top-Left (-0.12, 1.08)'],
                  ['inside-tr', 'Inside Top-Right (0.96, 0.96)'],
                ] as const
              ).map(([p, lbl]) => (
                <label
                  key={p}
                  className={`flex items-center gap-2.5 px-3 py-2 border rounded-md text-xs cursor-pointer ${
                    placement === p
                      ? 'border-blue-600 bg-blue-50/50 text-slate-900 font-medium'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="autolabel-pos"
                    checked={placement === p}
                    onChange={() => setPlacement(p)}
                    className="accent-blue-600"
                  />
                  <span>{lbl}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs text-slate-600 mb-1">Font Size (pt)</label>
              <input
                type="number"
                min={8}
                max={24}
                step={0.5}
                value={fontsize}
                onChange={(e) => setFontsize(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
              />
            </div>
            <label className="flex items-center justify-between text-xs text-slate-700 pt-4 cursor-pointer">
              <span>Bold Weight</span>
              <input
                type="checkbox"
                checked={bold}
                onChange={(e) => setBold(e.target.checked)}
                className="accent-blue-600"
              />
            </label>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply({ style, placement, fontsize, bold });
              onClose();
            }}
            className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
          >
            Apply Panel Labels
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== Manual Edit Hash Conflict Modal ==================== */

interface ConflictModalProps {
  conflict: ConflictInfo | null;
  onFreezeManual: () => void;
  onRestoreStudio: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflict,
  onFreezeManual,
  onRestoreStudio,
}) => {
  if (!conflict) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/40" />
      <div className="relative bg-white border border-amber-300 rounded-lg w-full max-w-md z-10 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-amber-200 bg-amber-50 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <h2 className="font-display text-sm font-semibold text-amber-950">
            Manual Edits Detected Inside Managed Block
          </h2>
        </div>

        <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
          <p>
            The Python lines inside <code className="font-mono text-slate-900"># &gt;&gt;&gt; PLOTSMITH:BEGIN</code> in{' '}
            <strong className="font-mono text-slate-900">{conflict.scriptName}</strong> were modified outside PlotSmith.
          </p>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-700 space-y-0.5">
            <div>Expected hash: sha256:{conflict.storedHash}</div>
            <div>Current hash:  sha256:{conflict.computedHash}</div>
          </div>
          <p>Choose how you want to continue without losing work:</p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col gap-2">
          <button
            type="button"
            onClick={onFreezeManual}
            className="w-full py-2 px-3.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer text-left"
          >
            Freeze manual edits into base script &amp; start fresh studio block
          </button>
          <button
            type="button"
            onClick={onRestoreStudio}
            className="w-full py-2 px-3.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer text-left"
          >
            Discard manual block edits &amp; restore last PlotSmith studio state ({conflict.hydratedCommands.length} commands)
          </button>
        </div>
      </div>
    </div>
  );
};

/* ==================== Keyboard Shortcuts Modal ==================== */

export const ShortcutsModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  if (!open) return null;
  const rows: [string, string][] = [
    ['V', 'Select & Move artists (drag legends, tags, annotations, ref lines)'],
    ['T', 'Add Text / Panel Label anchored in transAxes or transFigure'],
    ['A', 'Add Arrow Annotation (Click 1 = data tip, Click 2 = label)'],
    ['K', 'Interactive Tick Editor (Click spine to add, Alt+Click to remove)'],
    ['R', 'Add & Drag Reference Lines / Shaded Regions (axvline/axhline/axvspan)'],
    ['Double-Click', 'Inline edit any title, suptitle, axis label, or tag (with MathText bar)'],
    ['Alt + Drag', 'Temporarily bypass cyan smart-snap alignment guides'],
    ['Delete / Backspace', 'Delete selected plot, subplot, tag, annotation, or ref marker'],
    ['Ctrl/Cmd + L', 'Open Auto-Label Primary Panels tool'],
    ['Ctrl/Cmd + Z / Y', 'Undo / Redo edits'],
    ['Ctrl/Cmd + S', 'Save synced fenced block to workspace script'],
    ['Ctrl/Cmd + E', 'Open Export Publication Figure dialog'],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative bg-white border border-slate-200 rounded-lg w-full max-w-md z-10 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Studio Shortcuts &amp; Interactions
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
          {rows.map(([k, desc]) => (
            <div key={k} className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs">
              <span className="text-slate-600">{desc}</span>
              <kbd className="font-mono text-[11px] font-medium px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-slate-800 whitespace-nowrap shrink-0">
                {k}
              </kbd>
            </div>
          ))}
        </div>
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-3">
          <span>Ajay Khanna + Neon (High) · California · Dec.16.2026</span>
          <span className="font-mono text-slate-600 shrink-0">MIT License</span>
        </div>
      </div>
    </div>
  );
};
