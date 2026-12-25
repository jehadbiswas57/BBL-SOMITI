import { PartnerApplicationRecord } from '../types/partnerApplication';

const DB_NAME = 'bbl_somiti_idb_v1';
const DB_VERSION = 1;
const STORE_APPLICATIONS = 'partner_applications';

let dbPromise: Promise<IDBDatabase> | null = null;

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_APPLICATIONS)) {
        db.createObjectStore(STORE_APPLICATIONS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error || new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

export async function idbGetAllApplications(): Promise<PartnerApplicationRecord[]> {
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_APPLICATIONS, 'readonly');
      const store = tx.objectStore(STORE_APPLICATIONS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as PartnerApplicationRecord[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function idbSaveApplication(app: PartnerApplicationRecord): Promise<void> {
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_APPLICATIONS, 'readwrite');
      const store = tx.objectStore(STORE_APPLICATIONS);
      store.put(app);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function idbSaveAllApplications(apps: PartnerApplicationRecord[]): Promise<void> {
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_APPLICATIONS, 'readwrite');
      const store = tx.objectStore(STORE_APPLICATIONS);
      for (const app of apps) {
        store.put(app);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function idbDeleteApplication(id: string): Promise<void> {
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_APPLICATIONS, 'readwrite');
      const store = tx.objectStore(STORE_APPLICATIONS);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function idbClearAllApplications(): Promise<void> {
  try {
    const db = await getDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_APPLICATIONS, 'readwrite');
      const store = tx.objectStore(STORE_APPLICATIONS);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal fallback
  }
}
