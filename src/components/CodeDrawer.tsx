import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Check, Download, Play, ChevronDown, ChevronUp, Save } from 'lucide-react';
import { computeUnifiedDiff } from '../core/codegen';

interface CodeDrawerProps {
  open: boolean;
  onToggle: () => void;
  scriptName: string;
  originalSource: string;
  fencedBlock: string;
  patchedScript: string;
  compactedCount: number;
  hasUnsavedChanges: boolean;
  onSaveScript: () => void;
  onDownloadScript: () => void;
  onRunCustomSource: (source: string) => void;
  requestedTab?: 'block' | 'script' | 'diff' | null;
}

export const CodeDrawer: React.FC<CodeDrawerProps> = ({
  open,
  onToggle,
  scriptName,
  originalSource,
  fencedBlock,
  patchedScript,
  compactedCount,
  hasUnsavedChanges,
  onSaveScript,
  onDownloadScript,
  onRunCustomSource,
  requestedTab,
}) => {
  const [tab, setTab] = useState<'block' | 'script' | 'diff'>('block');
  const [draftScript, setDraftScript] = useState(patchedScript);
  const [isEditingScript, setIsEditingScript] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
  }, [requestedTab]);

  useEffect(() => {
    if (!isEditingScript) {
      setDraftScript(patchedScript);
    }
  }, [patchedScript, isEditingScript]);

  const diffLines = useMemo(
    () => computeUnifiedDiff(originalSource, patchedScript),
    [originalSource, patchedScript]
  );

  const handleCopy = async () => {
    const text = tab === 'block' ? fencedBlock || '# No studio overrides yet' : patchedScript;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <div className="bg-white border-t border-slate-200 flex flex-col shrink-0 z-20">
      {/* Drawer Header Bar */}
      <div className="h-9 px-4 flex items-center justify-between gap-4 border-b border-slate-100 select-none">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-slate-950 cursor-pointer"
          >
            {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            Code Sync
          </button>

          {open && (
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  ['block', `Generated Block (${compactedCount})`],
                  ['script', 'Full Script'],
                  ['diff', 'Diff'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    if (id !== 'script') setIsEditingScript(false);
                  }}
                  className={`px-2.5 py-0.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    tab === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {open && tab === 'script' && (
            <button
              type="button"
              onClick={() => {
                setIsEditingScript(false);
                onRunCustomSource(draftScript);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3" />
              Run Script
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={onSaveScript}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              hasUnsavedChanges
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Save className="w-3 h-3" />
            Save
          </button>
          <button
            type="button"
            onClick={onDownloadScript}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            {scriptName}
          </button>
        </div>
      </div>

      {/* Drawer Content */}
      {open && (
        <div className="h-56 overflow-auto bg-[#F8FAFC] font-mono text-xs">
          {tab === 'block' && (
            <div className="p-3.5">
              {fencedBlock ? (
                <pre className="text-slate-800 leading-5 whitespace-pre">{fencedBlock}</pre>
              ) : (
                <p className="text-slate-500 font-sans text-xs py-6 text-center">
                  No visual edits yet. Drag a legend, double-click a title, add a panel tag, or adjust ticks to generate standalone Matplotlib code here.
                </p>
              )}
            </div>
          )}

          {tab === 'script' && (
            <textarea
              value={draftScript}
              onChange={(e) => {
                setIsEditingScript(true);
                setDraftScript(e.target.value);
              }}
              spellCheck={false}
              aria-label="Full Python script editor"
              className="w-full h-full p-3.5 bg-[#F8FAFC] text-slate-800 font-mono text-xs leading-5 outline-none resize-none"
            />
          )}

          {tab === 'diff' && (
            <div className="py-2">
              {diffLines.map((line, idx) => (
                <div
                  key={idx}
                  className={`px-3 py-0.5 flex items-start gap-3 leading-5 whitespace-pre ${
                    line.kind === 'add'
                      ? 'bg-emerald-50 text-emerald-950'
                      : line.kind === 'remove'
                        ? 'bg-red-50 text-red-950'
                        : 'text-slate-600'
                  }`}
                >
                  <span className="w-8 text-right text-slate-400 select-none tabular-nums shrink-0">
                    {line.oldLine ?? ''}
                  </span>
                  <span className="w-8 text-right text-slate-400 select-none tabular-nums shrink-0">
                    {line.newLine ?? ''}
                  </span>
                  <span
                    className={`w-3 select-none font-semibold shrink-0 ${
                      line.kind === 'add'
                        ? 'text-emerald-600'
                        : line.kind === 'remove'
                          ? 'text-red-600'
                          : 'text-slate-300'
                    }`}
                  >
                    {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
                  </span>
                  <span className="flex-1">{line.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
