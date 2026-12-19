import React from 'react';
import {
  MousePointer2,
  Type,
  ArrowUpRight,
  Ruler,
  SplitSquareHorizontal,
  Tags,
  Undo2,
  Redo2,
  RotateCcw,
  Save,
  Code2,
} from 'lucide-react';
import { ToolMode } from '../core/types';

interface ToolRailProps {
  tool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  onAutoLabel: () => void;
  canUndo: boolean;
  canRedo: boolean;
  canReset: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  hasUnsavedChanges: boolean;
  onSaveScript: () => void;
  codeDrawerOpen: boolean;
  onToggleCodeDrawer: () => void;
  disabled?: boolean;
}

export const ToolRail: React.FC<ToolRailProps> = ({
  tool,
  onSelectTool,
  onAutoLabel,
  canUndo,
  canRedo,
  canReset,
  onUndo,
  onRedo,
  onReset,
  hasUnsavedChanges,
  onSaveScript,
  codeDrawerOpen,
  onToggleCodeDrawer,
  disabled,
}) => {
  const modeButtons: { id: ToolMode; label: string; keyHint: string; icon: React.ReactNode }[] = [
    { id: 'select', label: 'Select & Move', keyHint: 'V', icon: <MousePointer2 className="w-4 h-4" /> },
    { id: 'text', label: 'Add Text / Panel Label', keyHint: 'T', icon: <Type className="w-4 h-4" /> },
    { id: 'annotate', label: 'Add Arrow Annotation', keyHint: 'A', icon: <ArrowUpRight className="w-4 h-4" /> },
    { id: 'tick', label: 'Interactive Tick Editor', keyHint: 'K', icon: <Ruler className="w-4 h-4" /> },
    {
      id: 'refline',
      label: 'Reference Lines & Shaded Regions',
      keyHint: 'R',
      icon: <SplitSquareHorizontal className="w-4 h-4" />,
    },
  ];

  return (
    <aside
      aria-label="Canvas tools"
      className="w-13 bg-white border-r border-slate-200 flex flex-col items-center py-3 gap-1.5 shrink-0 select-none z-20"
    >
      {modeButtons.map((btn) => {
        const active = tool === btn.id;
        return (
          <button
            key={btn.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectTool(btn.id)}
            title={`${btn.label} (${btn.keyHint})`}
            aria-label={btn.label}
            aria-pressed={active}
            className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              active
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {btn.icon}
          </button>
        );
      })}

      <div className="w-6 h-px bg-slate-200 my-1.5" />

      <button
        type="button"
        disabled={disabled}
        onClick={onAutoLabel}
        title="Auto-Label Primary Panels (Ctrl+L)"
        aria-label="Auto-Label Primary Panels"
        className="w-9 h-9 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <Tags className="w-4 h-4" />
      </button>

      <div className="w-6 h-px bg-slate-200 my-1.5" />

      <button
        type="button"
        disabled={disabled || !canUndo}
        onClick={onUndo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className="w-9 h-9 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <Undo2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        disabled={disabled || !canRedo}
        onClick={onRedo}
        title="Redo (Ctrl+Y)"
        aria-label="Redo"
        className="w-9 h-9 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <Redo2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        disabled={disabled || !canReset}
        onClick={onReset}
        title="Reset all edits to original script"
        aria-label="Reset all edits"
        className="w-9 h-9 rounded-md flex items-center justify-center text-slate-600 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <RotateCcw className="w-4 h-4" />
      </button>

      <div className="flex-1" />

      <button
        type="button"
        disabled={disabled}
        onClick={onSaveScript}
        title="Save Synced Block to Script (Ctrl+S)"
        aria-label="Save Synced Block to Script"
        className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          hasUnsavedChanges
            ? 'bg-slate-900 text-white hover:bg-slate-800'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Save className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onToggleCodeDrawer}
        title="Toggle Code & Diff Drawer"
        aria-label="Toggle Code and Diff Drawer"
        aria-pressed={codeDrawerOpen}
        className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          codeDrawerOpen
            ? 'bg-slate-100 text-blue-600'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <Code2 className="w-4 h-4" />
      </button>
    </aside>
  );
};
