import type { ParsedWorkbook } from './spreadsheet';

export interface StoredWorkbookRecord {
  id: 'active';
  fileName: string;
  mimeType: string;
  workbook: ParsedWorkbook;
  savedAt: string;
  importedAt: string;
}

const DB_NAME = 'harshini-expense-app-db';
const DB_VERSION = 1;
const STORE_NAME = 'workbooks';
const RECORD_KEY = 'active';
const FALLBACK_LS_KEY = 'harshini-expense-app-workbook-v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open local database.'));
  });
}

function readFallback(): StoredWorkbookRecord | null {
  try {
    const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredWorkbookRecord;
    if (!parsed?.workbook?.sheetNames?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeFallback(record: StoredWorkbookRecord): void {
  try {
    window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(record));
  } catch {
    // ignore storage quota errors on fallback
  }
}

function clearFallback(): void {
  try {
    window.localStorage.removeItem(FALLBACK_LS_KEY);
  } catch {
    // ignore
  }
}

export async function loadLocalWorkbook(): Promise<StoredWorkbookRecord | null> {
  try {
    const db = await openDb();
    try {
      return await new Promise<StoredWorkbookRecord | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(RECORD_KEY);
        req.onsuccess = () => {
          const val = req.result as StoredWorkbookRecord | undefined;
          resolve(val?.workbook?.sheetNames?.length ? val : null);
        };
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to read local data.'));
      });
    } finally {
      db.close();
    }
  } catch {
    return readFallback();
  }
}

export async function saveLocalWorkbook(
  record: StoredWorkbookRecord
): Promise<void> {
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(record);
        req.onsuccess = () => resolve();
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to save data on this device.'));
      });
    } finally {
      db.close();
    }
    // Keep localStorage clean if IndexedDB succeeds
    clearFallback();
  } catch {
    writeFallback(record);
  }
}

export async function clearLocalWorkbook(): Promise<void> {
  clearFallback();
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(RECORD_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to clear local data.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // fallback already cleared
  }
}
