import { PYTHON_RUNTIME_SOURCE } from './pythonRuntime';

interface PyodideFS {
  writeFile: (path: string, data: Uint8Array) => void;
  unlink: (path: string) => void;
  analyzePath: (path: string) => { exists: boolean };
  cwd: () => string;
}

interface PyodideInstance {
  loadPackage: (pkgs: string | string[]) => Promise<void>;
  loadPackagesFromImports: (
    code: string,
    options?: {
      messageCallback?: (msg: string) => void;
      errorCallback?: (msg: string) => void;
    }
  ) => Promise<void>;
  runPython: (code: string) => unknown;
  runPythonAsync: (code: string) => Promise<unknown>;
  FS: PyodideFS;
  globals: {
    get: (name: string) => unknown;
    set: (name: string, value: unknown) => void;
  };
}

interface WorkerRequest {
  id: number;
  action: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
}

let pyodide: PyodideInstance | null = null;
const loadedExtraPackages = new Set<string>(['numpy', 'matplotlib', 'pillow']);

const PYODIDE_CDNS = [
  'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/',
  'https://cdn.jsdelivr.net/pyodide/v0.27.0/full/',
  'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
];

function postProgress(stage: string, percent: number) {
  self.postMessage({ type: 'progress', stage, percent });
}

function postStatus(message: string | null) {
  self.postMessage({ type: 'status', message });
}

function sanitizeDataFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop()?.trim() ?? '';
  const cleaned = base.replace(/[\x00-\x1f]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(`Invalid file name: "${raw}"`);
  }
  return cleaned;
}

async function ensureScriptPackages(py: PyodideInstance, script: string): Promise<void> {
  if (!script || !script.trim()) return;
  try {
    await py.loadPackagesFromImports(script, {
      messageCallback: (msg) => {
        const match = msg.match(/Loading\s+([a-zA-Z0-9_,\s-]+)/i);
        if (match) {
          postStatus(`Loading ${match[1].trim()}…`);
        }
      },
      errorCallback: () => {
        // Ignore unknown local/custom modules so Python raises its normal traceback
      },
    });

    // Proactively load optional pandas I/O engines if referenced in the script
    if (/\.read_excel\s*\(/.test(script) && !loadedExtraPackages.has('openpyxl')) {
      postStatus('Loading openpyxl…');
      try {
        await py.loadPackage('openpyxl');
        loadedExtraPackages.add('openpyxl');
      } catch {
        // Optional engine
      }
    }
    if (/\.read_parquet\s*\(/.test(script) && !loadedExtraPackages.has('pyarrow')) {
      postStatus('Loading pyarrow…');
      try {
        await py.loadPackage('pyarrow');
        loadedExtraPackages.add('pyarrow');
      } catch {
        // Optional engine
      }
    }
  } catch {
    // Allow script execution to proceed and report any real Python ImportError cleanly
  } finally {
    postStatus(null);
  }
}

async function initPyodide() {
  if (pyodide) return pyodide;

  let loadedModule: { loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInstance> } | null = null;
  let chosenBase = PYODIDE_CDNS[0];
  let lastError: unknown = null;

  postProgress('Loading WebAssembly Python runtime...', 15);

  for (const base of PYODIDE_CDNS) {
    try {
      loadedModule = await import(/* @vite-ignore */ `${base}pyodide.mjs`);
      chosenBase = base;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!loadedModule) {
    throw new Error(`Unable to load Pyodide from CDN: ${String(lastError)}`);
  }

  pyodide = await loadedModule.loadPyodide({ indexURL: chosenBase });

  postProgress('Loading NumPy, Matplotlib & Pillow...', 55);
  await pyodide.loadPackage(['numpy', 'matplotlib', 'pillow']);

  postProgress('Initializing PlotSmith inspection engine...', 85);
  await pyodide.runPythonAsync(PYTHON_RUNTIME_SOURCE);

  postProgress('Matplotlib runtime ready', 100);
  return pyodide;
}

function formatPythonError(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

/**
 * Strict FIFO execution queue so Pyodide globals and Matplotlib figures are
 * NEVER accessed concurrently by overlapping async message handlers.
 * Consecutive queued `applyCommands` requests are coalesced so only the
 * latest state executes, while all coalesced callers receive the final result.
 */
const requestQueue: Array<WorkerRequest & { coalescedIds?: number[] }> = [];
let isProcessingQueue = false;

async function handleRequest(req: WorkerRequest & { coalescedIds?: number[] }) {
  const { id, action, payload } = req;
  const replyIds = req.coalescedIds && req.coalescedIds.length > 0 ? req.coalescedIds : [id];

  const replyOk = (result: unknown) => {
    for (const rid of replyIds) {
      self.postMessage({ id: rid, ok: true, result });
    }
  };

  const replyErr = (err: unknown) => {
    postStatus(null);
    const errorMsg = formatPythonError(err);
    for (const rid of replyIds) {
      self.postMessage({ id: rid, ok: false, error: errorMsg });
    }
  };

  try {
    if (action === 'init') {
      await initPyodide();
      replyOk({ ready: true });
      return;
    }

    const py = await initPyodide();

    if (action === 'mountDataFile') {
      const { name, buffer } = payload as { name: string; buffer: ArrayBuffer };
      const safeName = sanitizeDataFileName(name);
      const pyCwd = String(py.runPython('os.getcwd()')).replace(/\/+$/, '');
      const fullPath = `${pyCwd}/${safeName}`;
      const bytes = new Uint8Array(buffer);
      py.FS.writeFile(fullPath, bytes);
      py.globals.set('_bymp_df_name', safeName);
      py.globals.set('_bymp_df_path', fullPath);
      py.runPython('bymp_register_data_file(_bymp_df_name, _bymp_df_path)');
      replyOk({ name: safeName, size: bytes.byteLength });
      return;
    }

    if (action === 'removeDataFile') {
      const { name } = payload as { name: string };
      const safeName = sanitizeDataFileName(name);
      const pyCwd = String(py.runPython('os.getcwd()')).replace(/\/+$/, '');
      const fullPath = `${pyCwd}/${safeName}`;
      if (py.FS.analyzePath(fullPath).exists) {
        py.FS.unlink(fullPath);
      }
      py.globals.set('_bymp_df_name', safeName);
      py.runPython('bymp_unregister_data_file(_bymp_df_name)');
      replyOk({ removed: safeName });
      return;
    }

    if (action === 'loadScript') {
      const { baseScript, commands, scriptName } = payload;
      await ensureScriptPackages(py, baseScript);
      py.globals.set('_bymp_arg_script', baseScript);
      py.globals.set('_bymp_arg_cmds', JSON.stringify(commands ?? []));
      py.globals.set('_bymp_arg_name', scriptName ?? 'user_script.py');
      const raw = (await py.runPythonAsync(
        'bymp_load_script(_bymp_arg_script, _bymp_arg_cmds, _bymp_arg_name)'
      )) as string;
      replyOk(JSON.parse(raw));
      return;
    }

    if (action === 'applyCommands') {
      const { commands } = payload;
      py.globals.set('_bymp_arg_cmds', JSON.stringify(commands ?? []));
      const raw = (await py.runPythonAsync('bymp_apply_commands(_bymp_arg_cmds)')) as string;
      replyOk(JSON.parse(raw));
      return;
    }

    if (action === 'exportFigure') {
      const { figIndex, format, dpi, bboxInches, padInches, transparent } = payload;
      py.globals.set('_bymp_exp_idx', figIndex);
      py.globals.set('_bymp_exp_fmt', format);
      py.globals.set('_bymp_exp_dpi', dpi);
      py.globals.set('_bymp_exp_bbox', bboxInches ?? null);
      py.globals.set('_bymp_exp_pad', padInches);
      py.globals.set('_bymp_exp_trans', transparent);
      const b64 = (await py.runPythonAsync(
        'bymp_export_figure(_bymp_exp_idx, _bymp_exp_fmt, _bymp_exp_dpi, _bymp_exp_bbox, _bymp_exp_pad, _bymp_exp_trans)'
      )) as string;
      replyOk({ base64: b64 });
      return;
    }

    if (action === 'verifyParity') {
      const { figIndex, patchedScript, commands } = payload;
      await ensureScriptPackages(py, patchedScript);
      // Ensure studio state matches latest commands before verifying
      py.globals.set('_bymp_arg_cmds', JSON.stringify(commands ?? []));
      await py.runPythonAsync('bymp_apply_commands(_bymp_arg_cmds)');
      py.globals.set('_bymp_par_idx', figIndex);
      py.globals.set('_bymp_par_script', patchedScript);
      const raw = (await py.runPythonAsync(
        'bymp_verify_parity(_bymp_par_idx, _bymp_par_script)'
      )) as string;
      // Restore studio state after standalone test run
      await py.runPythonAsync('bymp_apply_commands(_bymp_arg_cmds)');
      replyOk(JSON.parse(raw));
      return;
    }

    throw new Error(`Unknown worker action: ${action}`);
  } catch (err) {
    replyErr(err);
  }
}

async function pumpQueue() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;
  try {
    while (requestQueue.length > 0) {
      const next = requestQueue.shift()!;
      await handleRequest(next);
    }
  } finally {
    isProcessingQueue = false;
    if (requestQueue.length > 0) {
      void pumpQueue();
    }
  }
}

self.onmessage = (event: MessageEvent) => {
  const { id, action, payload } = (event.data ?? {}) as WorkerRequest;

  // Coalesce consecutive pending applyCommands so a burst of rapid UI edits
  // only renders the most recent command list once.
  if (action === 'applyCommands' && requestQueue.length > 0) {
    const tail = requestQueue[requestQueue.length - 1];
    if (tail.action === 'applyCommands') {
      tail.payload = payload;
      tail.id = id;
      if (!tail.coalescedIds) {
        tail.coalescedIds = [tail.id];
      }
      if (!tail.coalescedIds.includes(id)) {
        tail.coalescedIds.push(id);
      }
      return;
    }
  }

  requestQueue.push({ id, action, payload, coalescedIds: [id] });
  void pumpQueue();
};
