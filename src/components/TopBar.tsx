import React from 'react';

interface TopBarProps {
  onOpenScripts: () => void;
  onOpenDataFiles: () => void;
  dataFileCount: number;
  onOpenAutoLabel: () => void;
  onOpenParity: () => void;
  onOpenShortcuts: () => void;
  onOpenExport: () => void;
  disabled?: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenScripts,
  onOpenDataFiles,
  dataFileCount,
  onOpenAutoLabel,
  onOpenParity,
  onOpenShortcuts,
  onOpenExport,
  disabled,
}) => {
  return (
    <header className="h-12 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-8 shrink-0 z-30">
      {/* Zone 1: Single-line brand wordmark */}
      <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
        PlotSmith
      </span>

      {/* Zone 2: Clean single-line navigation controls */}
      <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
        <button
          type="button"
          onClick={onOpenScripts}
          className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm py-1"
        >
          Scripts
        </button>
        <button
          type="button"
          onClick={onOpenDataFiles}
          className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm py-1"
        >
          Data Files
          {dataFileCount > 0 && (
            <span className="ml-1 font-mono text-xs tabular-nums text-blue-600">
              ({dataFileCount})
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenAutoLabel}
          disabled={disabled}
          className="hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm py-1"
        >
          Auto-Label
        </button>
        <button
          type="button"
          onClick={onOpenParity}
          disabled={disabled}
          className="hover:text-slate-900 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm py-1"
        >
          Verify Parity
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm py-1"
        >
          Shortcuts
        </button>
      </nav>

      {/* Zone 3: Single primary CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          disabled={disabled}
          className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
        >
          Export Figure
        </button>
      </div>
    </header>
  );
};
