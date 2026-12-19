import { EditCommand, ExportOptions, FigureInfo, ParityResult, SceneGraph } from '../core/types';

export interface LoadScriptResponse {
  scene: SceneGraph;
  baselineFigures: FigureInfo[];
}

type ProgressListener = (stage: string, percent: number) => void;
type StatusListener = (message: string | null) => void;

interface QueuedApply {
  commands: EditCommand[];
  waiters: Array<{
    resolve: (scene: SceneGraph) => void;
    reject: (err: Error) => void;
  }>;
}

class PyodideStudioClient {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (err: Error) => void }
  >();
  private progressListeners = new Set<ProgressListener>();
  private statusListeners = new Set<StatusListener>();

  // Single-flight coalescing state for applyCommands:
  // At most ONE applyCommands request is ever in flight to the worker, and
  // any rapid bursts (e.g. dragging inside a native color picker) collapse
  // into a single follow-up render with the latest commands.
  private applyInFlight = false;
  private queuedApply: QueuedApply | null = null;

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./pyodideWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent) => {
        const msg = event.data;
        if (msg?.type === 'progress') {
          this.progressListeners.forEach((fn) => fn(msg.stage, msg.percent));
          return;
        }
        if (msg?.type === 'status') {
          this.statusListeners.forEach((fn) => fn(msg.message ?? null));
          return;
        }
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.ok) {
          entry.resolve(msg.result);
        } else {
          entry.reject(new Error(msg.error || 'Python execution error'));
        }
      };
      this.worker.onerror = (err) => {
        const error = new Error(err.message || 'Pyodide worker crashed');
        this.pending.forEach((p) => p.reject(error));
        this.pending.clear();
        this.applyInFlight = false;
        if (this.queuedApply) {
          const queued = this.queuedApply;
          this.queuedApply = null;
          queued.waiters.forEach((w) => w.reject(error));
        }
      };
    }
    return this.worker;
  }

  public onProgress(listener: ProgressListener): () => void {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  public onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private call<T>(action: string, payload?: unknown, transfer?: Transferable[]): Promise<T> {
    const worker = this.ensureWorker();
    const id = ++this.reqId;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      if (transfer && transfer.length > 0) {
        worker.postMessage({ id, action, payload }, transfer);
      } else {
        worker.postMessage({ id, action, payload });
      }
    });
  }

  public async init(): Promise<void> {
    await this.call('init');
  }

  public async mountDataFile(
    name: string,
    buffer: ArrayBuffer
  ): Promise<{ name: string; size: number }> {
    return this.call<{ name: string; size: number }>(
      'mountDataFile',
      { name, buffer },
      [buffer]
    );
  }

  public async removeDataFile(name: string): Promise<void> {
    await this.call('removeDataFile', { name });
  }

  public async loadScript(
    baseScript: string,
    commands: EditCommand[] = [],
    scriptName?: string
  ): Promise<LoadScriptResponse> {
    // Drop any queued edits from the previous script before loading a new one
    if (this.queuedApply) {
      const stale = this.queuedApply;
      this.queuedApply = null;
      const err = new Error('Superseded by script reload');
      stale.waiters.forEach((w) => w.reject(err));
    }
    return this.call<LoadScriptResponse>('loadScript', { baseScript, commands, scriptName });
  }

  private drainApplyQueue(): void {
    if (this.applyInFlight || !this.queuedApply) return;
    const batch = this.queuedApply;
    this.queuedApply = null;
    this.applyInFlight = true;

    this.call<SceneGraph>('applyCommands', { commands: batch.commands })
      .then((scene) => {
        batch.waiters.forEach((w) => w.resolve(scene));
      })
      .catch((err) => {
        const error = err instanceof Error ? err : new Error(String(err));
        batch.waiters.forEach((w) => w.reject(error));
      })
      .finally(() => {
        this.applyInFlight = false;
        this.drainApplyQueue();
      });
  }

  public applyCommands(commands: EditCommand[]): Promise<SceneGraph> {
    return new Promise<SceneGraph>((resolve, reject) => {
      if (this.queuedApply) {
        this.queuedApply.commands = commands;
        this.queuedApply.waiters.push({ resolve, reject });
      } else {
        this.queuedApply = {
          commands,
          waiters: [{ resolve, reject }],
        };
      }
      this.drainApplyQueue();
    });
  }

  public async exportFigure(
    figIndex: number,
    options: ExportOptions
  ): Promise<{ base64: string }> {
    return this.call<{ base64: string }>('exportFigure', {
      figIndex,
      format: options.format,
      dpi: options.dpi,
      bboxInches: options.bboxInches,
      padInches: options.padInches,
      transparent: options.transparent,
    });
  }

  public async verifyParity(
    figIndex: number,
    patchedScript: string,
    commands: EditCommand[]
  ): Promise<ParityResult> {
    return this.call<ParityResult>('verifyParity', {
      figIndex,
      patchedScript,
      commands,
    });
  }
}

export const pyodideClient = new PyodideStudioClient();
