import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { ToolRail } from './components/ToolRail';
import { CanvasStage } from './components/CanvasStage';
import { InspectorPanel } from './components/InspectorPanel';
import { CodeDrawer } from './components/CodeDrawer';
import { ScriptLibraryDrawer } from './components/ScriptLibraryDrawer';
import {
  DataFilesDrawer,
  buildStarterScriptForDataFile,
  formatBytes,
} from './components/DataFilesDrawer';
import {
  AutoLabelModal,
  ConflictModal,
  ExportModal,
  ParityModal,
  ShortcutsModal,
} from './components/StudioModals';
import { compactCommands } from './core/compactor';
import { emitFencedBlock, parseFencedBlock, spliceFencedBlock } from './core/codegen';
import {
  BLANK_TEMPLATE_SCRIPT,
  loadWorkspaceScripts,
  saveWorkspaceScripts,
} from './core/fixtures';
import {
  ArtistTarget,
  ConflictInfo,
  EditCommand,
  ExportOptions,
  FigureInfo,
  MountedDataFile,
  ParityResult,
  SavedScript,
  SceneGraph,
  SeriesInfo,
  ToolMode,
  VisionMode,
} from './core/types';
import {
  deleteStoredDataFile,
  loadAllStoredDataFiles,
  saveStoredDataFile,
} from './core/dataFileStore';
import { pyodideClient } from './worker/pyodideClient';

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const MIME_BY_FORMAT: Record<ExportOptions['format'], string> = {
  pdf: 'application/pdf',
  svg: 'image/svg+xml',
  eps: 'application/postscript',
  png: 'image/png',
  tiff: 'image/tiff',
};

export default function App() {
  // Workspace script library (localStorage persisted)
  const [scripts, setScripts] = useState<SavedScript[]>(() => loadWorkspaceScripts());
  const [activeScriptId, setActiveScriptId] = useState<string>(() => loadWorkspaceScripts()[0].id);

  // Clean baseline (fenced block stripped) & saved snapshot for diffing
  const [baseScript, setBaseScript] = useState<string>('');
  const [savedSource, setSavedSource] = useState<string>('');

  // Pyodide runtime & scene state
  const [bootProgress, setBootProgress] = useState({
    ready: false,
    stage: 'Preparing WebAssembly Python runtime...',
    percent: 5,
  });
  const [scene, setScene] = useState<SceneGraph | null>(null);
  const [baselineFigures, setBaselineFigures] = useState<FigureInfo[]>([]);
  const [activeFigIndex, setActiveFigIndex] = useState<number>(0);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [runtimeStatus, setRuntimeStatus] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  // Mounted workspace data files (in Pyodide virtual filesystem)
  const [dataFiles, setDataFiles] = useState<MountedDataFile[]>([]);
  const [dataFilesOpen, setDataFilesOpen] = useState<boolean>(false);
  const [isUploadingData, setIsUploadingData] = useState<boolean>(false);

  // Command stack (Undo / Redo)
  const [undoStack, setUndoStack] = useState<EditCommand[]>([]);
  const [redoStack, setRedoStack] = useState<EditCommand[]>([]);

  // UI & interaction state
  const [tool, setTool] = useState<ToolMode>('select');
  const [visionMode, setVisionMode] = useState<VisionMode>('normal');
  const [selectedTarget, setSelectedTarget] = useState<ArtistTarget | null>(null);
  const [codeDrawerOpen, setCodeDrawerOpen] = useState<boolean>(true);
  const [requestedDrawerTab, setRequestedDrawerTab] = useState<'block' | 'script' | 'diff' | null>(null);

  // Modals & drawers
  const [scriptsOpen, setScriptsOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [parityOpen, setParityOpen] = useState<boolean>(false);
  const [isVerifyingParity, setIsVerifyingParity] = useState<boolean>(false);
  const [parityResult, setParityResult] = useState<ParityResult | null>(null);
  const [parityError, setParityError] = useState<string | null>(null);
  const [autoLabelOpen, setAutoLabelOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [conflict, setConflict] = useState<ConflictInfo | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const renderSeqRef = useRef(0);
  const undoStackRef = useRef<EditCommand[]>(undoStack);
  undoStackRef.current = undoStack;
  const lastCommitMetaRef = useRef<{ key: string; at: number } | null>(null);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === activeScriptId) ?? scripts[0],
    [scripts, activeScriptId]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Persist workspace library to localStorage
  useEffect(() => {
    saveWorkspaceScripts(scripts);
  }, [scripts]);

  // Compacted commands, live fenced block, and full patched script
  const compacted = useMemo(
    () => compactCommands(undoStack, baselineFigures),
    [undoStack, baselineFigures]
  );

  const { block: fencedBlock } = useMemo(
    () =>
      emitFencedBlock(compacted, scene?.figures ?? baselineFigures, scene?.insertionIndent ?? ''),
    [compacted, scene?.figures, scene?.insertionIndent, baselineFigures]
  );

  const patchedScript = useMemo(() => {
    if (!baseScript) return activeScript?.source ?? '';
    return spliceFencedBlock(baseScript, fencedBlock, scene?.insertionLine ?? 999999);
  }, [baseScript, fencedBlock, scene?.insertionLine, activeScript?.source]);

  const hasUnsavedChanges = patchedScript !== savedSource;

  // Execute a clean baseline script + hydrated commands in the Pyodide worker
  const executeScriptInWorker = useCallback(
    async (
      cleanBase: string,
      initialCommands: EditCommand[],
      rawFullSource: string,
      scriptName?: string
    ) => {
      const seq = ++renderSeqRef.current;
      setIsRendering(true);
      setRuntimeError(null);
      setBaseScript(cleanBase);
      setSavedSource(rawFullSource);
      setUndoStack(initialCommands);
      undoStackRef.current = initialCommands;
      lastCommitMetaRef.current = null;
      setRedoStack([]);
      setSelectedTarget(null);
      setActiveFigIndex(0);

      try {
        const res = await pyodideClient.loadScript(cleanBase, initialCommands, scriptName);
        if (seq !== renderSeqRef.current) return;
        setScene(res.scene);
        setBaselineFigures(res.baselineFigures);
        if (res.scene.figures.length > 0) {
          setSelectedTarget({ figIndex: 0, axesIndex: null, kind: 'figure' });
        }
      } catch (err) {
        if (seq !== renderSeqRef.current) return;
        setRuntimeError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === renderSeqRef.current) setIsRendering(false);
      }
    },
    []
  );

  // Open any script source (with multi-session fenced block parsing & hash conflict check)
  const openScriptSource = useCallback(
    async (scriptName: string, fullSource: string) => {
      const parsed = parseFencedBlock(fullSource);
      if (parsed.hasManualConflict) {
        setConflict({
          scriptName,
          baseScript: parsed.baseScript,
          fullSource,
          storedHash: parsed.storedHash ?? '',
          computedHash: parsed.computedHash ?? '',
          hydratedCommands: parsed.hydratedCommands,
        });
        return;
      }
      await executeScriptInWorker(parsed.baseScript, parsed.hydratedCommands, fullSource, scriptName);
      if (parsed.hasBlock && parsed.hydratedCommands.length > 0) {
        showToast(
          `Hydrated ${parsed.hydratedCommands.length} studio ${
            parsed.hydratedCommands.length === 1 ? 'command' : 'commands'
          } from ${scriptName}`
        );
      }
    },
    [executeScriptInWorker, showToast]
  );

  // Boot Pyodide once on mount & auto-load initial fixture
  useEffect(() => {
    const unsubProgress = pyodideClient.onProgress((stage, percent) => {
      setBootProgress({ ready: percent >= 100, stage, percent });
    });
    const unsubStatus = pyodideClient.onStatus((message) => {
      setRuntimeStatus(message);
    });

    let cancelled = false;
    pyodideClient
      .init()
      .then(async () => {
        if (cancelled) return;
        // Re-mount any previously uploaded data files from IndexedDB before running the active script
        const storedFiles = await loadAllStoredDataFiles();
        if (cancelled) return;
        if (storedFiles.length > 0) {
          setBootProgress({
            ready: false,
            stage: `Mounting ${storedFiles.length} saved workspace data ${
              storedFiles.length === 1 ? 'file' : 'files'
            }...`,
            percent: 92,
          });
          const restored: MountedDataFile[] = [];
          for (const rec of storedFiles) {
            try {
              const res = await pyodideClient.mountDataFile(rec.name, rec.buffer.slice(0));
              restored.push({ name: res.name, size: res.size, uploadedAt: rec.uploadedAt });
            } catch {
              // Skip unreadable cached entry
            }
          }
          if (!cancelled && restored.length > 0) {
            setDataFiles(restored);
          }
        }
        if (cancelled) return;
        setBootProgress({ ready: true, stage: 'Ready', percent: 100 });
        if (activeScript) {
          openScriptSource(activeScript.name, activeScript.source);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setBootProgress({ ready: true, stage: 'Failed', percent: 100 });
        setRuntimeError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
      unsubProgress();
      unsubStatus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Replay commands into worker whenever undoStack changes after initial load
  const replayCommands = useCallback(
    async (nextStack: EditCommand[]) => {
      const seq = ++renderSeqRef.current;
      const nextCompacted = compactCommands(nextStack, baselineFigures);
      setIsRendering(true);
      try {
        const updatedScene = await pyodideClient.applyCommands(nextCompacted);
        if (seq !== renderSeqRef.current) return;
        setScene(updatedScene);
        setRuntimeError(null);
      } catch (err) {
        if (seq !== renderSeqRef.current) return;
        setRuntimeError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === renderSeqRef.current) setIsRendering(false);
      }
    },
    [baselineFigures]
  );

  const handleCommitCommand = useCallback(
    (cmd: EditCommand) => {
      const coalesceKey =
        cmd.type === 'StyleSeries' ||
        cmd.type === 'StyleLegend' ||
        cmd.type === 'StyleMappable' ||
        cmd.type === 'SetText' ||
        cmd.type === 'EditScriptText' ||
        cmd.type === 'UpsertTextTag' ||
        cmd.type === 'UpsertAnnotation' ||
        cmd.type === 'UpsertRefMarker'
          ? `${cmd.type}|${cmd.target.figIndex}|${cmd.target.axesIndex ?? 'f'}|${cmd.target.kind}|${cmd.target.elementId ?? ''}`
          : null;

      const now = Date.now();
      const prevStack = undoStackRef.current;
      const canCoalesce =
        coalesceKey !== null &&
        prevStack.length > 0 &&
        lastCommitMetaRef.current !== null &&
        lastCommitMetaRef.current.key === coalesceKey &&
        now - lastCommitMetaRef.current.at < 1200;

      const nextStack = canCoalesce
        ? [...prevStack.slice(0, -1), cmd]
        : [...prevStack, cmd];

      lastCommitMetaRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
      undoStackRef.current = nextStack;
      setUndoStack(nextStack);
      setRedoStack([]);
      replayCommands(nextStack);
    },
    [replayCommands]
  );

  const handleCommitBatch = useCallback(
    (cmds: EditCommand[]) => {
      if (cmds.length === 0) return;
      const nextStack = [...undoStackRef.current, ...cmds];
      lastCommitMetaRef.current = null;
      undoStackRef.current = nextStack;
      setUndoStack(nextStack);
      setRedoStack([]);
      replayCommands(nextStack);
    },
    [replayCommands]
  );

  const handleUndo = useCallback(() => {
    const cur = undoStackRef.current;
    if (cur.length === 0) return;
    const popped = cur[cur.length - 1];
    const nextUndo = cur.slice(0, -1);
    lastCommitMetaRef.current = null;
    undoStackRef.current = nextUndo;
    setUndoStack(nextUndo);
    setRedoStack((r) => [...r, popped]);
    replayCommands(nextUndo);
  }, [replayCommands]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const restored = redoStack[redoStack.length - 1];
    const nextRedo = redoStack.slice(0, -1);
    const nextUndo = [...undoStackRef.current, restored];
    lastCommitMetaRef.current = null;
    undoStackRef.current = nextUndo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    replayCommands(nextUndo);
  }, [redoStack, replayCommands]);

  const handleResetAll = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    lastCommitMetaRef.current = null;
    undoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setSelectedTarget({ figIndex: activeFigIndex, axesIndex: null, kind: 'figure' });
    replayCommands([]);
    showToast('Reset figure to original script baseline');
  }, [activeFigIndex, replayCommands, showToast]);

  const handleRemoveAxes = useCallback(
    (axesIndex: number) => {
      const fig = scene?.figures[activeFigIndex] ?? scene?.figures[0];
      if (!fig) return;
      const ax = fig.axes[axesIndex];
      if (!ax || ax.visible === false) return;

      const cmds: EditCommand[] = [
        {
          type: 'RemoveAxes',
          target: { figIndex: fig.figIndex, axesIndex, kind: 'axes' },
          removed: true,
        },
      ];

      // Also hide any overlaid TWIN axes sharing the exact same bounding box
      if (ax.role === 'PRIMARY') {
        for (const other of fig.axes) {
          if (
            other.axesIndex !== axesIndex &&
            other.visible !== false &&
            other.role === 'TWIN' &&
            Math.abs(other.bbox.x - ax.bbox.x) < 0.02 &&
            Math.abs(other.bbox.y - ax.bbox.y) < 0.02 &&
            Math.abs(other.bbox.w - ax.bbox.w) < 0.02 &&
            Math.abs(other.bbox.h - ax.bbox.h) < 0.02
          ) {
            cmds.push({
              type: 'RemoveAxes',
              target: { figIndex: fig.figIndex, axesIndex: other.axesIndex, kind: 'axes' },
              removed: true,
            });
          }
        }
      }

      handleCommitBatch(cmds);
      setSelectedTarget({ figIndex: fig.figIndex, axesIndex: null, kind: 'figure' });
      showToast(
        `Removed ${ax.role === 'INSET' ? 'inset plot' : `subplot (Axes ${axesIndex})`} · Ctrl+Z to undo`
      );
    },
    [scene, activeFigIndex, handleCommitBatch, showToast]
  );

  const handleDeleteSeries = useCallback(
    (axesIndex: number, series: SeriesInfo) => {
      const fig = scene?.figures[activeFigIndex] ?? scene?.figures[0];
      if (!fig) return;
      const ax = fig.axes[axesIndex];
      if (!ax) return;

      handleCommitCommand({
        type: 'DeleteSeries',
        target: {
          figIndex: fig.figIndex,
          axesIndex,
          kind: 'series',
          elementId: series.elementId,
        },
        seriesKind: series.seriesKind,
        artistIndex: series.artistIndex,
        deleted: true,
      });

      const remaining = (ax.series ?? []).filter(
        (s) => !s.deleted && s.elementId !== series.elementId
      );
      if (remaining.length > 0) {
        setSelectedTarget({
          figIndex: fig.figIndex,
          axesIndex,
          kind: 'series',
          elementId: remaining[0].elementId,
        });
      } else {
        setSelectedTarget({ figIndex: fig.figIndex, axesIndex, kind: 'axes' });
      }
      showToast(`Deleted plot "${series.label}" · Ctrl+Z to undo`);
    },
    [scene, activeFigIndex, handleCommitCommand, showToast]
  );

  const handleSaveScript = useCallback(() => {
    if (!activeScript) return;
    const updatedSource = patchedScript;
    setScripts((prev) =>
      prev.map((s) =>
        s.id === activeScript.id ? { ...s, source: updatedSource, updatedAt: Date.now() } : s
      )
    );
    setSavedSource(updatedSource);
    showToast(`Saved synced block to ${activeScript.name}`);
  }, [activeScript, patchedScript, showToast]);

  const handleDownloadScript = useCallback(() => {
    const filename = activeScript?.name ?? 'plot_synced.py';
    const blob = new Blob([patchedScript], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filename}`);
  }, [activeScript?.name, patchedScript, showToast]);

  const handleUploadFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result ?? '');
        const newScript: SavedScript = {
          id: `user-${Date.now()}`,
          name: file.name,
          description: 'Uploaded Matplotlib Python script.',
          source: text,
          isBuiltin: false,
          updatedAt: Date.now(),
        };
        setScripts((prev) => [newScript, ...prev]);
        setActiveScriptId(newScript.id);
        openScriptSource(newScript.name, newScript.source);
      };
      reader.readAsText(file);
    },
    [openScriptSource]
  );

  const handleUploadDataFiles = useCallback(
    async (filesToUpload: File[], autoRerunIfError = true) => {
      if (filesToUpload.length === 0) return;
      setIsUploadingData(true);
      try {
        const mounted: MountedDataFile[] = [];
        for (const file of filesToUpload) {
          const buffer = await file.arrayBuffer();
          const bufferCopy = buffer.slice(0);
          const now = Date.now();
          const res = await pyodideClient.mountDataFile(file.name, buffer);
          // Persist under the canonical sanitized name returned by the worker so removal stays in sync
          await saveStoredDataFile({
            name: res.name,
            size: res.size,
            uploadedAt: now,
            buffer: bufferCopy,
          });
          mounted.push({ name: res.name, size: res.size, uploadedAt: now });
        }
        setDataFiles((prev) => {
          const map = new Map<string, MountedDataFile>();
          for (const f of prev) map.set(f.name, f);
          for (const f of mounted) map.set(f.name, f);
          return Array.from(map.values()).sort((a, b) => b.uploadedAt - a.uploadedAt);
        });
        if (mounted.length === 1) {
          showToast(`Mounted ${mounted[0].name} (${formatBytes(mounted[0].size)})`);
        } else {
          showToast(`Mounted ${mounted.length} data files into Python workspace`);
        }

        // If the active script previously failed (e.g. FileNotFoundError), automatically re-run it now
        if (autoRerunIfError && runtimeError && activeScript) {
          openScriptSource(activeScript.name, activeScript.source);
        }
      } catch (err) {
        showToast(`Failed to mount file: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setIsUploadingData(false);
      }
    },
    [activeScript, openScriptSource, runtimeError, showToast]
  );

  const handleDropCanvasFiles = useCallback(
    async (droppedFiles: File[]) => {
      const pyFiles = droppedFiles.filter((f) => f.name.toLowerCase().endsWith('.py'));
      const nonPyFiles = droppedFiles.filter((f) => !f.name.toLowerCase().endsWith('.py'));

      // Always mount data files first so any dropped .py script finds them immediately
      if (nonPyFiles.length > 0) {
        await handleUploadDataFiles(nonPyFiles, pyFiles.length === 0);
      }
      if (pyFiles.length > 0) {
        handleUploadFile(pyFiles[0]);
      }
    },
    [handleUploadDataFiles, handleUploadFile]
  );

  const handleRemoveDataFile = useCallback(
    async (name: string) => {
      try {
        await pyodideClient.removeDataFile(name);
        await deleteStoredDataFile(name);
        setDataFiles((prev) => prev.filter((f) => f.name !== name));
        showToast(`Removed ${name} from workspace`);
      } catch (err) {
        showToast(`Failed to remove ${name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [showToast]
  );

  const handleCreateStarterPlot = useCallback(
    (file: MountedDataFile) => {
      const stem = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const newScript: SavedScript = {
        id: `data-plot-${Date.now()}`,
        name: `plot_${stem}.py`,
        description: `Starter plot generated for ${file.name}.`,
        source: buildStarterScriptForDataFile(file.name),
        isBuiltin: false,
        updatedAt: Date.now(),
      };
      setScripts((prev) => [newScript, ...prev]);
      setActiveScriptId(newScript.id);
      openScriptSource(newScript.name, newScript.source);
      setCodeDrawerOpen(true);
      setRequestedDrawerTab('script');
    },
    [openScriptSource]
  );

  const handleRerunActiveScript = useCallback(() => {
    if (!activeScript) return;
    openScriptSource(activeScript.name, activeScript.source);
  }, [activeScript, openScriptSource]);

  const handleCreateBlankScript = useCallback(() => {
    const num = scripts.filter((s) => !s.isBuiltin).length + 1;
    const newScript: SavedScript = {
      id: `user-${Date.now()}`,
      name: `custom_plot_${num}.py`,
      description: 'Custom Matplotlib script created in PlotSmith.',
      source: BLANK_TEMPLATE_SCRIPT,
      isBuiltin: false,
      updatedAt: Date.now(),
    };
    setScripts((prev) => [newScript, ...prev]);
    setActiveScriptId(newScript.id);
    openScriptSource(newScript.name, newScript.source);
    setCodeDrawerOpen(true);
    setRequestedDrawerTab('script');
  }, [scripts, openScriptSource]);

  const handleDeleteScript = useCallback(
    (id: string) => {
      const remaining = scripts.filter((s) => s.id !== id);
      if (remaining.length === 0) return;
      setScripts(remaining);
      if (id === activeScriptId) {
        const next = remaining[0];
        setActiveScriptId(next.id);
        openScriptSource(next.name, next.source);
      }
    },
    [scripts, activeScriptId, openScriptSource]
  );

  const handleSelectScript = useCallback(
    (script: SavedScript) => {
      setActiveScriptId(script.id);
      openScriptSource(script.name, script.source);
    },
    [openScriptSource]
  );

  // One-click Auto-Label Primary Panels (skipping colorbars, twins, insets)
  const handleApplyAutoLabel = useCallback(
    (cfg: {
      style: '(a)' | 'a' | '(A)' | 'A';
      placement: 'inside-tl' | 'outside-tl' | 'inside-tr';
      fontsize: number;
      bold: boolean;
    }) => {
      const fig = scene?.figures[activeFigIndex];
      if (!fig) return;
      const primaries = fig.axes
        .filter((a) => a.role === 'PRIMARY' && a.visible !== false)
        .sort((a, b) => {
          // Top-to-bottom (smaller bbox.y), then left-to-right (smaller bbox.x)
          if (Math.abs(a.bbox.y - b.bbox.y) > 0.05) return a.bbox.y - b.bbox.y;
          return a.bbox.x - b.bbox.x;
        });

      const coords =
        cfg.placement === 'inside-tl'
          ? { x: 0.02, y: 0.96, ha: 'left' as const, va: 'top' as const }
          : cfg.placement === 'outside-tl'
            ? { x: -0.12, y: 1.08, ha: 'left' as const, va: 'bottom' as const }
            : { x: 0.96, y: 0.96, ha: 'right' as const, va: 'top' as const };

      const newCmds: EditCommand[] = primaries.map((ax, idx) => {
        const letter = String.fromCharCode(97 + (idx % 26));
        const text =
          cfg.style === '(a)'
            ? `(${letter})`
            : cfg.style === 'a'
              ? letter
              : cfg.style === '(A)'
                ? `(${letter.toUpperCase()})`
                : letter.toUpperCase();
        const elId = `autolabel_ax_${ax.axesIndex}`;
        return {
          type: 'UpsertTextTag',
          target: {
            figIndex: fig.figIndex,
            axesIndex: ax.axesIndex,
            kind: 'added_text',
            elementId: elId,
          },
          elementId: elId,
          text,
          x: coords.x,
          y: coords.y,
          coordSpace: 'axes',
          fontsize: cfg.fontsize,
          fontweight: cfg.bold ? 'bold' : 'normal',
          color: '#0F172A',
          ha: coords.ha,
          va: coords.va,
          bboxEnabled: cfg.placement !== 'outside-tl',
          bboxColor: '#FFFFFF',
        };
      });

      const nextStack = [...undoStackRef.current, ...newCmds];
      lastCommitMetaRef.current = null;
      undoStackRef.current = nextStack;
      setUndoStack(nextStack);
      setRedoStack([]);
      replayCommands(nextStack);
      showToast(`Auto-labeled ${primaries.length} primary subplots`);
    },
    [scene, activeFigIndex, replayCommands, showToast]
  );

  // High-fidelity multi-format export
  const handleExport = useCallback(
    async (opts: ExportOptions) => {
      setIsExporting(true);
      try {
        if (opts.syncToScript) {
          handleCommitCommand({
            type: 'SetManagedSavefig',
            target: { figIndex: activeFigIndex, axesIndex: null, kind: 'figure' },
            filename: opts.filename,
            dpi: opts.dpi,
            bboxInches: opts.bboxInches,
            padInches: opts.padInches,
            transparent: opts.transparent,
            enabled: true,
          });
        }
        const { base64 } = await pyodideClient.exportFigure(activeFigIndex, opts);
        const bytes = base64ToUint8Array(base64);
        const blob = new Blob([bytes], { type: MIME_BY_FORMAT[opts.format] });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = opts.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setExportOpen(false);
        showToast(`Exported ${opts.filename} (${opts.dpi} DPI)`);
      } catch (err) {
        showToast(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setIsExporting(false);
      }
    },
    [activeFigIndex, handleCommitCommand, showToast]
  );

  // Visual Parity Verification against standalone patched script
  const runParityVerification = useCallback(async () => {
    setParityOpen(true);
    setIsVerifyingParity(true);
    setParityError(null);
    try {
      const res = await pyodideClient.verifyParity(activeFigIndex, patchedScript, compacted);
      setParityResult(res);
    } catch (err) {
      setParityError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsVerifyingParity(false);
    }
  }, [activeFigIndex, patchedScript, compacted]);

  // Global keyboard shortcuts (V, T, A, K, Delete, Ctrl+Z/Y/S/E/L)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveScript();
        return;
      }
      if (mod && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (bootProgress.ready && scene) setExportOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (bootProgress.ready && scene) setAutoLabelOpen(true);
        return;
      }

      if (inInput) return;

      const lower = e.key.toLowerCase();
      if (lower === 'v') setTool('select');
      else if (lower === 't') setTool('text');
      else if (lower === 'a') setTool('annotate');
      else if (lower === 'k') setTool('tick');
      else if (lower === 'r') setTool('refline');
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedTarget) {
        if (selectedTarget.kind === 'added_text' && selectedTarget.elementId) {
          e.preventDefault();
          handleCommitCommand({
            type: 'DeleteTextTag',
            target: selectedTarget,
            elementId: selectedTarget.elementId,
          });
          setSelectedTarget({
            figIndex: selectedTarget.figIndex,
            axesIndex: selectedTarget.axesIndex,
            kind: selectedTarget.axesIndex !== null ? 'axes' : 'figure',
          });
        } else if (selectedTarget.kind === 'added_annotation' && selectedTarget.elementId) {
          e.preventDefault();
          handleCommitCommand({
            type: 'DeleteAnnotation',
            target: selectedTarget,
            elementId: selectedTarget.elementId,
          });
          setSelectedTarget({
            figIndex: selectedTarget.figIndex,
            axesIndex: selectedTarget.axesIndex,
            kind: 'axes',
          });
        } else if (selectedTarget.kind === 'reference_marker' && selectedTarget.elementId) {
          e.preventDefault();
          handleCommitCommand({
            type: 'DeleteRefMarker',
            target: selectedTarget,
            elementId: selectedTarget.elementId,
          });
          setSelectedTarget({
            figIndex: selectedTarget.figIndex,
            axesIndex: selectedTarget.axesIndex,
            kind: 'axes',
          });
        } else if (
          selectedTarget.kind === 'series' &&
          selectedTarget.axesIndex !== null &&
          selectedTarget.elementId
        ) {
          const fig = scene?.figures[selectedTarget.figIndex];
          const ax = fig?.axes[selectedTarget.axesIndex];
          const s = ax?.series?.find((item) => item.elementId === selectedTarget.elementId);
          if (s && !s.deleted) {
            e.preventDefault();
            handleDeleteSeries(selectedTarget.axesIndex, s);
          }
        } else if (selectedTarget.kind === 'axes' && selectedTarget.axesIndex !== null) {
          e.preventDefault();
          handleRemoveAxes(selectedTarget.axesIndex);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bootProgress.ready,
    scene,
    selectedTarget,
    handleUndo,
    handleRedo,
    handleSaveScript,
    handleCommitCommand,
    handleDeleteSeries,
    handleRemoveAxes,
  ]);

  const activeFig = scene?.figures[activeFigIndex] ?? scene?.figures[0];

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F8FAFC]">
      <TopBar
        onOpenScripts={() => setScriptsOpen(true)}
        onOpenDataFiles={() => setDataFilesOpen(true)}
        dataFileCount={dataFiles.length}
        onOpenAutoLabel={() => setAutoLabelOpen(true)}
        onOpenParity={runParityVerification}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        disabled={!bootProgress.ready || !scene}
      />

      <div className="flex-1 flex min-h-0 min-w-0">
        <ToolRail
          tool={tool}
          onSelectTool={setTool}
          onAutoLabel={() => setAutoLabelOpen(true)}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          canReset={undoStack.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onReset={handleResetAll}
          hasUnsavedChanges={hasUnsavedChanges}
          onSaveScript={handleSaveScript}
          codeDrawerOpen={codeDrawerOpen}
          onToggleCodeDrawer={() => setCodeDrawerOpen((o) => !o)}
          disabled={!bootProgress.ready || !scene}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <CanvasStage
            scriptName={activeScript?.name ?? 'script.py'}
            figures={scene?.figures ?? []}
            activeFigIndex={activeFigIndex}
            onSelectFigure={(idx) => {
              setActiveFigIndex(idx);
              setSelectedTarget({ figIndex: idx, axesIndex: null, kind: 'figure' });
            }}
            tool={tool}
            visionMode={visionMode}
            onChangeVisionMode={setVisionMode}
            selectedTarget={selectedTarget}
            onSelectTarget={setSelectedTarget}
            onCommitCommand={handleCommitCommand}
            onRemoveAxes={handleRemoveAxes}
            onDeleteSeries={handleDeleteSeries}
            onUploadFile={handleUploadFile}
            onDropFiles={handleDropCanvasFiles}
            onOpenDataFiles={() => setDataFilesOpen(true)}
            mountedFileNames={dataFiles.map((f) => f.name)}
            canReset={undoStack.length > 0}
            onReset={handleResetAll}
            compactedCount={compacted.length}
            bootProgress={bootProgress}
            isRendering={isRendering}
            runtimeStatus={runtimeStatus}
            runtimeError={runtimeError}
            onOpenCodeEditor={() => {
              setCodeDrawerOpen(true);
              setRequestedDrawerTab('script');
            }}
          />

          <CodeDrawer
            open={codeDrawerOpen}
            onToggle={() => setCodeDrawerOpen((o) => !o)}
            scriptName={activeScript?.name ?? 'script.py'}
            originalSource={savedSource || activeScript?.source || ''}
            fencedBlock={fencedBlock}
            patchedScript={patchedScript}
            compactedCount={compacted.length}
            hasUnsavedChanges={hasUnsavedChanges}
            onSaveScript={handleSaveScript}
            onDownloadScript={handleDownloadScript}
            onRunCustomSource={(source) => {
              if (activeScript) {
                setScripts((prev) =>
                  prev.map((s) =>
                    s.id === activeScript.id ? { ...s, source, updatedAt: Date.now() } : s
                  )
                );
                openScriptSource(activeScript.name, source);
              }
            }}
            requestedTab={requestedDrawerTab}
          />
        </div>

        <InspectorPanel
          figure={activeFig}
          baselineFigure={baselineFigures[activeFigIndex]}
          selectedTarget={selectedTarget}
          visionMode={visionMode}
          onChangeVisionMode={setVisionMode}
          onSelectTarget={setSelectedTarget}
          onCommitCommand={handleCommitCommand}
          onCommitBatch={handleCommitBatch}
          onRemoveAxes={handleRemoveAxes}
          onDeleteSeries={handleDeleteSeries}
        />
      </div>

      {/* Drawers & Modals */}
      <ScriptLibraryDrawer
        open={scriptsOpen}
        onClose={() => setScriptsOpen(false)}
        scripts={scripts}
        activeScriptId={activeScript?.id ?? ''}
        onSelectScript={handleSelectScript}
        onCreateBlankScript={handleCreateBlankScript}
        onUploadFile={handleUploadFile}
        onDeleteScript={handleDeleteScript}
      />

      <DataFilesDrawer
        open={dataFilesOpen}
        onClose={() => setDataFilesOpen(false)}
        files={dataFiles}
        isUploading={isUploadingData}
        onUploadDataFiles={(files) => handleUploadDataFiles(files, true)}
        onRemoveDataFile={handleRemoveDataFile}
        onCreateStarterPlot={handleCreateStarterPlot}
        onRerunActiveScript={handleRerunActiveScript}
        disabled={!bootProgress.ready}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        scriptName={activeScript?.name ?? 'figure.py'}
        recordedExports={scene?.recordedExports ?? []}
        isExporting={isExporting}
        onExport={handleExport}
      />

      <ParityModal
        open={parityOpen}
        onClose={() => setParityOpen(false)}
        isVerifying={isVerifyingParity}
        result={parityResult}
        error={parityError}
        onRerun={runParityVerification}
      />

      <AutoLabelModal
        open={autoLabelOpen}
        onClose={() => setAutoLabelOpen(false)}
        figure={activeFig}
        onApply={handleApplyAutoLabel}
      />

      <ConflictModal
        conflict={conflict}
        onFreezeManual={() => {
          if (!conflict) return;
          // Strip PlotSmith/legacy markers only so the user's hand-edited code becomes part of the base script
          const unfenced = conflict.fullSource
            .split(/\r?\n/)
            .filter(
              (l) =>
                !/# >>> (?:PLOTSMITH|BYMATPLOT|MPLSTUDIO):BEGIN/.test(l) &&
                !/# <<< (?:PLOTSMITH|BYMATPLOT|MPLSTUDIO):END/.test(l) &&
                !/# @(?:plotsmith|bymatplot|mplstudio):(?:hash|state)/.test(l)
            )
            .join('\n');
          const c = conflict;
          setConflict(null);
          executeScriptInWorker(unfenced, [], c.fullSource, c.scriptName);
          showToast('Manual edits frozen into base script');
        }}
        onRestoreStudio={() => {
          if (!conflict) return;
          const c = conflict;
          setConflict(null);
          executeScriptInWorker(c.baseScript, c.hydratedCommands, c.fullSource, c.scriptName);
          showToast(`Restored ${c.hydratedCommands.length} studio commands`);
        }}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* Quiet Completion Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white px-3.5 py-2 rounded-md text-xs font-medium shadow-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
