/**
 * Lightweight IndexedDB persistence for user-uploaded workspace data files
 * (.npz, .npy, .csv, .tsv, .json, .parquet, etc.) so datasets survive page reloads
 * and automatically re-mount into Pyodide's virtual filesystem on boot.
 */

export interface StoredDataFile {
  name: string;
  size: number;
  uploadedAt: number;
  buffer: ArrayBuffer;
}

const DB_NAME = 'plotsmith_workspace_files_v2';
const LEGACY_DB_NAME = 'bymatplot_workspace_files_v1';
const STORE_NAME = 'files';
const DB_VERSION = 1;
let legacyCleaned = false;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    if (!legacyCleaned) {
      legacyCleaned = true;
      try {
        indexedDB.deleteDatabase(LEGACY_DB_NAME);
      } catch {
        // Ignore legacy DB cleanup errors
      }
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveStoredDataFile(record: StoredDataFile): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    // Graceful fallback if IndexedDB quota is exceeded or unavailable in private mode
  }
}

export async function loadAllStoredDataFiles(): Promise<StoredDataFile[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<StoredDataFile[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredDataFile[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
    return rows.sort((a, b) => b.uploadedAt - a.uploadedAt);
  } catch {
    return [];
  }
}

export async function deleteStoredDataFile(name: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(name);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}
