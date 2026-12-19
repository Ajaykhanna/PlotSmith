import React, { useRef, useState } from 'react';
import {
  X,
  Upload,
  Database,
  Copy,
  Check,
  Trash2,
  Play,
  LineChart,
} from 'lucide-react';
import { MountedDataFile } from '../core/types';

interface DataFilesDrawerProps {
  open: boolean;
  onClose: () => void;
  files: MountedDataFile[];
  isUploading: boolean;
  onUploadDataFiles: (files: File[]) => void;
  onRemoveDataFile: (name: string) => void;
  onCreateStarterPlot: (file: MountedDataFile) => void;
  onRerunActiveScript: () => void;
  disabled?: boolean;
}

export const ACCEPTED_DATA_EXTENSIONS =
  '.csv,.tsv,.txt,.dat,.json,.npy,.npz,.parquet,.xlsx,.xls';

export function isSupportedDataFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return /\.(csv|tsv|txt|dat|json|npy|npz|parquet|xlsx|xls)$/.test(lower);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getPythonLoaderSnippet(filename: string): string {
  const lower = filename.toLowerCase();
  const q = JSON.stringify(filename);
  if (lower.endsWith('.csv')) return `df = pd.read_csv(${q})`;
  if (lower.endsWith('.tsv')) return `df = pd.read_csv(${q}, sep="\\t")`;
  if (lower.endsWith('.npy') || lower.endsWith('.npz')) return `data = np.load(${q})`;
  if (lower.endsWith('.json')) return `with open(${q}) as f: data = json.load(f)`;
  if (lower.endsWith('.parquet')) return `df = pd.read_parquet(${q})`;
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return `df = pd.read_excel(${q})`;
  return `arr = np.loadtxt(${q})`;
}

export function buildStarterScriptForDataFile(filename: string): string {
  const lower = filename.toLowerCase();
  const q = JSON.stringify(filename);
  const stem = filename.replace(/\.[^.]+$/, '');

  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.parquet') || lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const readCall = lower.endsWith('.tsv')
      ? `pd.read_csv(${q}, sep="\\t")`
      : lower.endsWith('.parquet')
        ? `pd.read_parquet(${q})`
        : lower.endsWith('.xlsx') || lower.endsWith('.xls')
          ? `pd.read_excel(${q})`
          : `pd.read_csv(${q})`;

    return `import matplotlib.pyplot as plt
import pandas as pd
import numpy as np

df = ${readCall}
num_cols = df.select_dtypes(include=[np.number]).columns.tolist()

fig, ax = plt.subplots(figsize=(7.6, 4.6), dpi=150)

if len(num_cols) >= 2:
    x_col = num_cols[0]
    y_cols = num_cols[1:6]
    # Downsample very large tables for crisp interactive rendering if needed
    step = max(1, len(df) // 50000)
    sub = df.iloc[::step]
    for col in y_cols:
        ax.plot(sub[x_col], sub[col], linewidth=1.6, label=str(col))
    ax.set_xlabel(str(x_col))
    ax.set_ylabel(str(y_cols[0]) if len(y_cols) == 1 else "Value")
elif len(num_cols) == 1:
    col = num_cols[0]
    step = max(1, len(df) // 50000)
    ax.plot(df[col].iloc[::step].values, linewidth=1.6, label=str(col))
    ax.set_xlabel("Sample Index")
    ax.set_ylabel(str(col))
else:
    ax.text(0.5, 0.5, f"Loaded {len(df)} rows with columns: {list(df.columns)}", ha="center", va="center")

ax.set_title(${JSON.stringify(stem)})
ax.grid(True, linestyle="--", alpha=0.35)
if ax.get_legend_handles_labels()[0]:
    ax.legend(frameon=False)

fig.tight_layout()
plt.savefig(${JSON.stringify(`${stem}.png`)}, dpi=300)
plt.show()
`;
  }

  if (lower.endsWith('.npy') || lower.endsWith('.npz')) {
    return `import matplotlib.pyplot as plt
import numpy as np

loaded = np.load(${q}, allow_pickle=False)

fig, ax = plt.subplots(figsize=(7.6, 4.6), dpi=150)

if hasattr(loaded, "files"):
    keys = list(loaded.files)
    if len(keys) >= 2 and loaded[keys[0]].ndim == 1 and loaded[keys[1]].ndim == 1 and len(loaded[keys[0]]) == len(loaded[keys[1]]):
        x = loaded[keys[0]]
        step = max(1, len(x) // 50000)
        for k in keys[1:6]:
            y = loaded[k]
            if y.ndim == 1 and len(y) == len(x):
                ax.plot(x[::step], y[::step], linewidth=1.6, label=k)
        ax.set_xlabel(keys[0])
        ax.set_ylabel("Amplitude")
    else:
        for k in keys[:5]:
            arr = np.ravel(loaded[k])
            step = max(1, len(arr) // 50000)
            ax.plot(arr[::step], linewidth=1.6, label=k)
        ax.set_xlabel("Index")
        ax.set_ylabel("Value")
else:
    arr = np.asarray(loaded)
    if arr.ndim == 2 and arr.shape[1] >= 2:
        step = max(1, arr.shape[0] // 50000)
        for j in range(1, min(arr.shape[1], 6)):
            ax.plot(arr[::step, 0], arr[::step, j], linewidth=1.6, label=f"Series {j}")
        ax.set_xlabel("Column 0")
        ax.set_ylabel("Value")
    else:
        flat = np.ravel(arr)
        step = max(1, len(flat) // 50000)
        ax.plot(flat[::step], linewidth=1.6, label=${JSON.stringify(stem)})
        ax.set_xlabel("Index")
        ax.set_ylabel("Value")

ax.set_title(${JSON.stringify(stem)})
ax.grid(True, linestyle="--", alpha=0.35)
if ax.get_legend_handles_labels()[0]:
    ax.legend(frameon=False)

fig.tight_layout()
plt.savefig(${JSON.stringify(`${stem}.png`)}, dpi=300)
plt.show()
`;
  }

  if (lower.endsWith('.json')) {
    return `import json
import matplotlib.pyplot as plt
import numpy as np

with open(${q}) as f:
    raw = json.load(f)

fig, ax = plt.subplots(figsize=(7.6, 4.6), dpi=150)

if isinstance(raw, dict):
    keys = [k for k, v in raw.items() if isinstance(v, list)]
    if len(keys) >= 2 and len(raw[keys[0]]) == len(raw[keys[1]]):
        x = np.asarray(raw[keys[0]])
        for k in keys[1:6]:
            ax.plot(x, np.asarray(raw[k]), linewidth=1.6, label=k)
        ax.set_xlabel(keys[0])
    elif keys:
        for k in keys[:5]:
            ax.plot(np.asarray(raw[k]), linewidth=1.6, label=k)
        ax.set_xlabel("Index")
elif isinstance(raw, list) and raw and isinstance(raw[0], dict):
    cols = [k for k, v in raw[0].items() if isinstance(v, (int, float))]
    if len(cols) >= 2:
        x = [row[cols[0]] for row in raw]
        for c in cols[1:6]:
            ax.plot(x, [row[c] for row in raw], linewidth=1.6, label=c)
        ax.set_xlabel(cols[0])
else:
    ax.plot(np.ravel(np.asarray(raw)), linewidth=1.6, label=${JSON.stringify(stem)})
    ax.set_xlabel("Index")

ax.set_title(${JSON.stringify(stem)})
ax.set_ylabel("Value")
ax.grid(True, linestyle="--", alpha=0.35)
if ax.get_legend_handles_labels()[0]:
    ax.legend(frameon=False)

fig.tight_layout()
plt.savefig(${JSON.stringify(`${stem}.png`)}, dpi=300)
plt.show()
`;
  }

  return `import matplotlib.pyplot as plt
import numpy as np

arr = np.loadtxt(${q})

fig, ax = plt.subplots(figsize=(7.6, 4.6), dpi=150)

if arr.ndim == 2 and arr.shape[1] >= 2:
    step = max(1, arr.shape[0] // 50000)
    for j in range(1, min(arr.shape[1], 6)):
        ax.plot(arr[::step, 0], arr[::step, j], linewidth=1.6, label=f"Col {j}")
    ax.set_xlabel("Col 0")
else:
    flat = np.ravel(arr)
    step = max(1, len(flat) // 50000)
    ax.plot(flat[::step], linewidth=1.6, label=${JSON.stringify(stem)})
    ax.set_xlabel("Index")

ax.set_title(${JSON.stringify(stem)})
ax.set_ylabel("Value")
ax.grid(True, linestyle="--", alpha=0.35)
ax.legend(frameon=False)

fig.tight_layout()
plt.savefig(${JSON.stringify(`${stem}.png`)}, dpi=300)
plt.show()
`;
}

export const DataFilesDrawer: React.FC<DataFilesDrawerProps> = ({
  open,
  onClose,
  files,
  isUploading,
  onUploadDataFiles,
  onRemoveDataFile,
  onCreateStarterPlot,
  onRerunActiveScript,
  disabled,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  if (!open) return null;

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const handleCopy = async (filename: string) => {
    try {
      await navigator.clipboard.writeText(getPythonLoaderSnippet(filename));
      setCopiedName(filename);
      setTimeout(() => setCopiedName((prev) => (prev === filename ? null : prev)), 1800);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-slate-900/25" onClick={onClose} />
      <aside
        className="relative w-[420px] max-w-full bg-white border-r border-slate-200 h-full flex flex-col z-10"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const dropped = Array.from(e.dataTransfer.files ?? []);
          if (dropped.length > 0) {
            onUploadDataFiles(dropped);
          }
        }}
      >
        {/* Header */}
        <div className="h-12 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900">Workspace Data Files</h2>
            {files.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {files.length} · {formatBytes(totalBytes)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close data files drawer"
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Upload Actions */}
        <div className="p-4 border-b border-slate-100 space-y-2.5 shrink-0">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED_DATA_EXTENSIONS}
            className="hidden"
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              if (selected.length > 0) {
                onUploadDataFiles(selected);
              }
              e.target.value = '';
            }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={disabled || isUploading}
              onClick={() => inputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-md cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {isUploading ? 'Mounting…' : 'Upload Data Files'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onRerunActiveScript();
                onClose();
              }}
              title="Re-run the active Matplotlib script with mounted files"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-md cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Re-run
            </button>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Mounted directly in Python&apos;s working directory. Use{' '}
            <code className="font-mono text-slate-700">pd.read_csv(&quot;file.csv&quot;)</code>,{' '}
            <code className="font-mono text-slate-700">np.load(&quot;data.npz&quot;)</code>, or{' '}
            <code className="font-mono text-slate-700">open(&quot;file.json&quot;)</code> as usual.
          </p>
        </div>

        {/* File List */}
        <div
          className={`flex-1 overflow-y-auto divide-y divide-slate-100 ${
            isDragOver ? 'bg-blue-50/50' : ''
          }`}
        >
          {files.length === 0 ? (
            <div className="p-8 text-center">
              <Database className="w-6 h-6 text-slate-300 mx-auto" />
              <p className="text-xs font-medium text-slate-700 mt-3">
                No data files mounted yet
              </p>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Drop or upload <span className="font-mono">.csv</span>,{' '}
                <span className="font-mono">.tsv</span>, <span className="font-mono">.npy</span>,{' '}
                <span className="font-mono">.npz</span>, <span className="font-mono">.json</span>,{' '}
                <span className="font-mono">.txt</span>, or{' '}
                <span className="font-mono">.parquet</span> files here.
              </p>
            </div>
          ) : (
            files.map((file) => {
              const snippet = getPythonLoaderSnippet(file.name);
              const isCopied = copiedName === file.name;
              return (
                <div key={file.name} className="p-4 space-y-2 hover:bg-slate-50/60 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                          {file.name}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                          {formatBytes(file.size)}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <code className="flex-1 text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1 truncate">
                          {snippet}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(file.name)}
                          title="Copy Python load snippet"
                          className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 bg-white rounded cursor-pointer shrink-0"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onCreateStarterPlot(file);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      Create Starter Plot
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveDataFile(file.name)}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 text-xs text-slate-500 leading-relaxed shrink-0">
          Files stay in local browser memory only (never sent to a server). Importing{' '}
          <span className="font-mono text-slate-700">pandas</span>,{' '}
          <span className="font-mono text-slate-700">scipy</span>, or{' '}
          <span className="font-mono text-slate-700">scikit-learn</span> automatically loads the
          package on demand. For multi-million-point datasets, binary{' '}
          <span className="font-mono text-slate-700">.npy/.npz</span> loads fastest.
        </div>
      </aside>
    </div>
  );
};
