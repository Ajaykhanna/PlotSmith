import React, { useRef } from 'react';
import { X, Upload, FileCode2, Plus, Trash2 } from 'lucide-react';
import { SavedScript } from '../core/types';

interface ScriptLibraryDrawerProps {
  open: boolean;
  onClose: () => void;
  scripts: SavedScript[];
  activeScriptId: string;
  onSelectScript: (script: SavedScript) => void;
  onCreateBlankScript: () => void;
  onUploadFile: (file: File) => void;
  onDeleteScript: (id: string) => void;
}

export const ScriptLibraryDrawer: React.FC<ScriptLibraryDrawerProps> = ({
  open,
  onClose,
  scripts,
  activeScriptId,
  onSelectScript,
  onCreateBlankScript,
  onUploadFile,
  onDeleteScript,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="fixed inset-0 bg-slate-900/25" onClick={onClose} />
      <aside className="relative w-96 max-w-full bg-white border-r border-slate-200 h-full flex flex-col z-10">
        <div className="h-12 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h2 className="font-display text-sm font-semibold text-slate-900">Workspace Scripts</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scripts drawer"
            className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100 flex gap-2 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept=".py"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onUploadFile(f);
                onClose();
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload .py Script
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateBlankScript();
              onClose();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {scripts.map((s) => {
            const active = s.id === activeScriptId;
            return (
              <div
                key={s.id}
                className={`p-4 transition-colors flex items-start gap-3 ${
                  active ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                }`}
              >
                <FileCode2
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    active ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    onSelectScript(s);
                    onClose();
                  }}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900 truncate">
                      {s.name}
                    </span>
                    {active && (
                      <span className="text-[11px] font-medium text-blue-700 whitespace-nowrap">
                        · Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{s.description}</p>
                </button>
                {!s.isBuiltin && scripts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteScript(s.id)}
                    aria-label={`Delete ${s.name}`}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
          Saved locally in browser storage. Previously synced PlotSmith scripts automatically hydrate all Session 1 edits on reopen.
        </div>
      </aside>
    </div>
  );
};
