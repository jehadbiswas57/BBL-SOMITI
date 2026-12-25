import { PartnerRecord, PartnerDocument } from '../types/partner';
import { emitLocalStorageMutation } from './cloudSyncBus';
import {
  IDB_IMAGE_PLACEHOLDER,
  getDeletedDocTombstones,
  isValidImageValue,
} from './memberIdbStorage';
import {
  deduplicatePartnerList,
  findMatchingExistingPartner,
} from './partnerIdentityHelper';

const DB_NAME = 'bbl_somiti_partners_db_v1';
const DB_VERSION = 2;
const STORE_PARTNERS = 'partners';
const STORE_LEDGERS = 'partner_ledgers';

export const PARTNER_LEDGER_STORAGE_KEYS = [
  'bbl_partner_investments_v1',
  'bbl_partner_withdrawals_v1',
  'bbl_partner_distributions_v1',
  'bbl_partner_payments_v3',
  'bbl_partner_profit_allocations_v1',
  'bbl_partner_profit_payments_v1',
  'bbl_partner_profile_requests_v1',
  'bbl_partner_support_tickets_v1',
  'bbl_partner_society_notices_v1',
  'bbl_partner_monthly_contributions',
  'bbl_partner_share_snapshots_v1',
  'bbl_partner_receipts_v1',
  'bbl_partner_applications_v1',
  'bbl_transactions_v1',
] as const;

let dbPromise: Promise<IDBDatabase> | null = null;
const idbPartnersCache = new Map<string, PartnerRecord>();
const idbLedgerCache = new Map<string, any[]>();
let idbQueue: Promise<any> = Promise.resolve();

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev: IDBVersionChangeEvent) => {
      const db = (ev.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_PARTNERS)) {
        db.createObjectStore(STORE_PARTNERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LEDGERS)) {
        db.createObjectStore(STORE_LEDGERS, { keyPath: 'storageKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Failed to open partner IndexedDB'));
    };
  });
  return dbPromise;
}

function enqueueIdb<T>(fn: () => Promise<T>): Promise<T> {
  const next = idbQueue.then(fn, fn);
  idbQueue = next.catch(() => undefined);
  return next;
}

function cacheIdbPartners(list: PartnerRecord[], replaceAll = false): void {
  if (replaceAll) {
    idbPartnersCache.clear();
  }
  for (const p of list) {
    if (p?.id) idbPartnersCache.set(p.id, p);
  }
}

export function getCachedIdbPartnerById(partnerId: string): PartnerRecord | undefined {
  return idbPartnersCache.get(partnerId);
}

export function mergePartnerImagesFromExisting(
  incoming: PartnerRecord,
  existing?: PartnerRecord,
  deletedDocTombstones?: Set<string>
): PartnerRecord {
  const deletedSet = deletedDocTombstones || getDeletedDocTombstones('partner_documents');
  const partnerCleanId = String(incoming.id || existing?.id || '').trim();
  const isDocTombstoned = (docId?: string, assetKey?: string, slotKey?: string): boolean => {
    if (docId && (deletedSet.has(`${partnerCleanId}__${docId}`) || deletedSet.has(`${partnerCleanId}::${docId}`))) return true;
    if (assetKey && (deletedSet.has(`${partnerCleanId}__${assetKey}`) || deletedSet.has(`${partnerCleanId}::${assetKey}`))) return true;
    if (slotKey && (deletedSet.has(`${partnerCleanId}__${slotKey}`) || deletedSet.has(`${partnerCleanId}::${slotKey}`))) return true;
    return false;
  };

  let photoUrl = incoming.photoUrl;
  if (isDocTombstoned(undefined, 'photoUrl', 'PROFILE_PHOTO')) {
    photoUrl = undefined;
  } else if (!isValidImageValue(photoUrl) && isValidImageValue(existing?.photoUrl)) {
    photoUrl = existing!.photoUrl;
  } else if (photoUrl === IDB_IMAGE_PLACEHOLDER && existing?.photoUrl === IDB_IMAGE_PLACEHOLDER) {
    photoUrl = IDB_IMAGE_PLACEHOLDER;
  }

  const existingDocsById = new Map<string, PartnerDocument>();
  const existingDocsBySlot = new Map<string, PartnerDocument>();
  if (existing && Array.isArray(existing.documents)) {
    for (const d of existing.documents) {
      if (!d) continue;
      if (d.id && (!existingDocsById.has(d.id) || isValidImageValue(d.fileUrl))) {
        existingDocsById.set(d.id, d);
      }
      if (d.slotKey && (!existingDocsBySlot.has(d.slotKey) || isValidImageValue(d.fileUrl))) {
        existingDocsBySlot.set(d.slotKey, d);
      }
    }
  }

  const docDedupKey = (d: PartnerDocument): string => {
    if (d.slotKey) return `SLOT:${d.slotKey}`;
    if (d.id) return `ID:${d.id}`;
    return `META:${(d.category || '').trim()}|${(d.title || '').trim().toLowerCase()}`;
  };

  const mergedDocsMap = new Map<string, PartnerDocument>();
  const seenContentKeys = new Set<string>();
  const getContentKey = (d: PartnerDocument): string | null => {
    const url = typeof d.fileUrl === 'string' ? d.fileUrl.trim() : '';
    if (!url || url === IDB_IMAGE_PLACEHOLDER || url.length < 32) return null;
    const head = url.slice(0, 64);
    const tail = url.slice(-32);
    return `${d.slotKey || d.category || ''}|${(d.title || '').trim().toLowerCase()}|${url.length}|${head}|${tail}`;
  };

  for (const d of Array.isArray(incoming.documents) ? incoming.documents : []) {
    if (!d) continue;
    if (isDocTombstoned(d.id, undefined, d.slotKey)) continue;
    const key = docDedupKey(d);
    let resolvedDoc = d;
    if (!isValidImageValue(d.fileUrl)) {
      const exMatch =
        (d.id ? existingDocsById.get(d.id) : undefined) ||
        (d.slotKey ? existingDocsBySlot.get(d.slotKey) : undefined);
      if (exMatch && isValidImageValue(exMatch.fileUrl)) {
        resolvedDoc = { ...d, fileUrl: exMatch.fileUrl };
      }
    }
    const contentKey = getContentKey(resolvedDoc);
    if (mergedDocsMap.has(key)) {
      const prev = mergedDocsMap.get(key)!;
      if (!isValidImageValue(prev.fileUrl) && isValidImageValue(resolvedDoc.fileUrl)) {
        mergedDocsMap.set(key, resolvedDoc);
      }
      continue;
    }
    if (contentKey && seenContentKeys.has(contentKey)) continue;
    mergedDocsMap.set(key, resolvedDoc);
    if (contentKey) seenContentKeys.add(contentKey);
  }

  if (existing && Array.isArray(existing.documents)) {
    for (const exDoc of existing.documents) {
      if (!exDoc || !isValidImageValue(exDoc.fileUrl)) continue;
      if (isDocTombstoned(exDoc.id, undefined, exDoc.slotKey)) continue;
      const key = docDedupKey(exDoc);
      if (mergedDocsMap.has(key)) continue;
      const contentKey = getContentKey(exDoc);
      if (contentKey && seenContentKeys.has(contentKey)) continue;
      // Avoid resurrecting a doc with the same title+category as an already merged doc
      const normTitle = (exDoc.title || '').trim().toLowerCase();
      const hasSameMeta = normTitle && Array.from(mergedDocsMap.values()).some(
        (m) =>
          (m.category || '') === (exDoc.category || '') &&
          (m.title || '').trim().toLowerCase() === normTitle &&
          isValidImageValue(m.fileUrl)
      );
      if (hasSameMeta) continue;
      mergedDocsMap.set(key, exDoc);
      if (contentKey) seenContentKeys.add(contentKey);
    }
  }

  return {
    ...incoming,
    photoUrl,
    documents: Array.from(mergedDocsMap.values()),
  };
}

function compactPartnerForLocalStorage(partner: PartnerRecord, maxImageLen = 4096): PartnerRecord {
  const compactStr = (val?: string) => {
    if (!val || typeof val !== 'string') return val;
    if (val === IDB_IMAGE_PLACEHOLDER) return IDB_IMAGE_PLACEHOLDER;
    if (val.length > maxImageLen && val.startsWith('data:')) return IDB_IMAGE_PLACEHOLDER;
    return val;
  };
  return {
    ...partner,
    photoUrl: compactStr(partner.photoUrl),
    documents: Array.isArray(partner.documents)
      ? partner.documents.map((d) => ({ ...d, fileUrl: compactStr(d.fileUrl) || '' }))
      : [],
  };
}

function compactLedgerItemsForLocalStorage(items: any[], maxStrLen = 8192): any[] {
  return items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const copy: any = { ...item };
    if (Array.isArray(copy.supportingDocuments)) {
      copy.supportingDocuments = copy.supportingDocuments
        .map((d: any) =>
          typeof d === 'string' && d.startsWith('data:') && d.length > maxStrLen
            ? IDB_IMAGE_PLACEHOLDER
            : d
        )
        .filter(Boolean);
    }
    if (
      typeof copy.paymentEvidenceUrl === 'string' &&
      copy.paymentEvidenceUrl.startsWith('data:') &&
      copy.paymentEvidenceUrl.length > maxStrLen
    ) {
      copy.paymentEvidenceUrl = IDB_IMAGE_PLACEHOLDER;
    }
    return copy;
  });
}

export function idbGetAllPartners(): Promise<PartnerRecord[]> {
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      const rows = await new Promise<PartnerRecord[]>((resolve) => {
        const tx = db.transaction(STORE_PARTNERS, 'readonly');
        const store = tx.objectStore(STORE_PARTNERS);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as PartnerRecord[]) || []);
        req.onerror = () => resolve([]);
      });
      cacheIdbPartners(rows);
      return rows;
    } catch {
      return [];
    }
  });
}

export function idbReplaceAllPartners(partners: PartnerRecord[]): Promise<void> {
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_PARTNERS, 'readwrite');
        const store = tx.objectStore(STORE_PARTNERS);
        const existingReq = store.getAll();
        existingReq.onsuccess = () => {
          const existingRows = (existingReq.result as PartnerRecord[]) || [];
          const existingById = new Map<string, PartnerRecord>();
          for (const ex of existingRows) {
            if (ex?.id) existingById.set(ex.id, ex);
          }
          const deletedDocs = getDeletedDocTombstones('partner_documents');
          const merged = partners
            .filter((p) => Boolean(p && p.id))
            .map((p) =>
              mergePartnerImagesFromExisting(p, existingById.get(p.id) || idbPartnersCache.get(p.id), deletedDocs)
            );
          cacheIdbPartners(merged, true);
          store.clear();
          for (const item of merged) {
            store.put(item);
          }
        };
        existingReq.onerror = () => {
          store.clear();
          for (const item of partners) {
            if (item && item.id) store.put(item);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Non-fatal fallback
    }
  });
}

export function idbSavePartnerLedger(storageKey: string, items: any[]): Promise<void> {
  const safeItems = Array.isArray(items) ? items : [];
  idbLedgerCache.set(storageKey, safeItems);
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_LEDGERS, 'readwrite');
        const store = tx.objectStore(STORE_LEDGERS);
        store.put({
          storageKey,
          items: safeItems,
          updatedAt: new Date().toISOString(),
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Non-fatal fallback
    }
  });
}

export function idbGetPartnerLedger(storageKey: string): Promise<any[]> {
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      const row = await new Promise<any>((resolve) => {
        const tx = db.transaction(STORE_LEDGERS, 'readonly');
        const store = tx.objectStore(STORE_LEDGERS);
        const req = store.get(storageKey);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      const items = Array.isArray(row?.items) ? row.items : [];
      if (items.length > 0) {
        idbLedgerCache.set(storageKey, items);
      }
      return items;
    } catch {
      return idbLedgerCache.get(storageKey) || [];
    }
  });
}

export function getCachedIdbPartnerLedger(storageKey: string): any[] {
  return idbLedgerCache.get(storageKey) || [];
}

export function idbClearAllPartners(): Promise<void> {
  return enqueueIdb(async () => {
    idbPartnersCache.clear();
    idbLedgerCache.clear();
    try {
      const db = await getDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction([STORE_PARTNERS, STORE_LEDGERS], 'readwrite');
        tx.objectStore(STORE_PARTNERS).clear();
        tx.objectStore(STORE_LEDGERS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {}
  });
}

const SOFT_LOCAL_STORAGE_BUDGET_BYTES = 750_000;

export function persistPartnersLocalAndIdb(storageKey: string, partners: PartnerRecord[]): void {
  cacheIdbPartners(partners, true);
  void idbReplaceAllPartners(partners);

  if (typeof window === 'undefined') return;
  try {
    const fullJson = JSON.stringify(partners);
    if (fullJson.length <= SOFT_LOCAL_STORAGE_BUDGET_BYTES) {
      localStorage.setItem(storageKey, fullJson);
      return;
    }
  } catch {
    // Fallback below
  }

  for (const limit of [4096, 512, 0]) {
    try {
      const compacted = partners.map((p) => compactPartnerForLocalStorage(p, limit));
      localStorage.setItem(storageKey, JSON.stringify(compacted));
      return;
    } catch {
      // Try tighter limit
    }
  }
}

export function persistLedgerJsonLocalAndIdb(
  storageKey: string,
  items: any[],
  options?: { skipEmit?: boolean }
): void {
  const safeItems = Array.isArray(items) ? items : [];
  void idbSavePartnerLedger(storageKey, safeItems);

  if (typeof window === 'undefined') return;
  let wrote = false;
  try {
    const json = JSON.stringify(safeItems);
    if (json.length <= SOFT_LOCAL_STORAGE_BUDGET_BYTES) {
      localStorage.setItem(storageKey, json);
      wrote = true;
    }
  } catch {
    // Fallback below
  }

  if (!wrote) {
    for (const limit of [8192, 1024, 0]) {
      try {
        const compacted = compactLedgerItemsForLocalStorage(safeItems, limit);
        localStorage.setItem(storageKey, JSON.stringify(compacted));
        wrote = true;
        break;
      } catch {
        // Try tighter budget
      }
    }
  }

  if (wrote && !options?.skipEmit) {
    emitLocalStorageMutation(storageKey);
  }
}

export async function hydrateMissingPartnerLedgersFromIdb(): Promise<string[]> {
  if (typeof window === 'undefined') return [];
  const restoredKeys: string[] = [];
  const partnerRecTombstones = getDeletedDocTombstones('partner_records');
  const trxTombstones = getDeletedDocTombstones('transactions');
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('bbl_purge_sajal_12860_v1');
      localStorage.removeItem('bbl_purge_jehad_alamin_full_v1');
      localStorage.removeItem('bbl_purge_jehad_alamin_full_v1_ts');
      localStorage.removeItem('bbl_purge_alamin_10k_v1');
      localStorage.removeItem('bbl_partner_ledger_wipe_2026_v1');
      localStorage.removeItem('bbl_partner_ledger_wipe_2026_ts_v1');
    }
  } catch {}
  const isPurgedSajal12860 = (_item: any): boolean => false;
  const isPurgedJehadAlaminPreCutoff = (_item: any, _storageKey: string): boolean => false;
  const isPreFullWipeIdbItem = (_item: any, _storageKey: string): boolean => false;

  const kindMap: Record<string, string> = {
    bbl_partner_investments_v1: 'INVESTMENT',
    bbl_partner_withdrawals_v1: 'WITHDRAWAL',
    bbl_partner_distributions_v1: 'DISTRIBUTION',
    bbl_partner_payments_v3: 'PARTNER_REQUEST',
    bbl_partner_profit_allocations_v1: 'PROFIT_ALLOCATION',
    bbl_partner_profit_payments_v1: 'PROFIT_PAYMENT',
    bbl_partner_profile_requests_v1: 'PROFILE_REQUEST',
    bbl_partner_support_tickets_v1: 'SUPPORT_TICKET',
    bbl_partner_society_notices_v1: 'SOCIETY_NOTICE',
    bbl_partner_applications_v1: 'APPLICATION',
    bbl_partner_monthly_contributions: 'MONTHLY_CONTRIBUTION',
    bbl_partner_share_snapshots_v1: 'SHARE_SNAPSHOT',
  };

  for (const key of PARTNER_LEDGER_STORAGE_KEYS) {
    try {
      const idbItems = await idbGetPartnerLedger(key);
      if (!Array.isArray(idbItems) || idbItems.length === 0) continue;

      let localItems: any[] = [];
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localItems = parsed;
        }
      } catch {}

      const kind = kindMap[key];
      const filteredIdb = idbItems.filter((item) => {
        if (!item) return false;
        if (isPreFullWipeIdbItem(item, key)) return false;
        if (isPurgedSajal12860(item)) return false;
        if (isPurgedJehadAlaminPreCutoff(item, key)) return false;
        if (key === 'bbl_transactions_v1' && item.id) {
          return !trxTombstones.has(String(item.id));
        }
        if (kind && item.id) {
          const sanitizedDocId = `${kind}_${String(item.id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
          return !partnerRecTombstones.has(sanitizedDocId) && !partnerRecTombstones.has(`${kind}_${item.id}`);
        }
        return true;
      });

      if (localItems.length === 0 && filteredIdb.length > 0) {
        persistLedgerJsonLocalAndIdb(key, filteredIdb, { skipEmit: true });
        restoredKeys.push(key);
      } else if (filteredIdb.length > localItems.length) {
        const getItemKey = (item: any): string =>
          String(item?.id || item?.receiptNumber || item?.monthKey || '');
        const existingKeys = new Set(localItems.map(getItemKey).filter(Boolean));
        const missingFromLocal = filteredIdb.filter((item) => {
          const ik = getItemKey(item);
          return ik && !existingKeys.has(ik);
        });
        if (missingFromLocal.length > 0) {
          const merged = [...localItems, ...missingFromLocal];
          persistLedgerJsonLocalAndIdb(key, merged, { skipEmit: true });
          restoredKeys.push(key);
        }
      }
    } catch {
      // Non-fatal fallback per ledger
    }
  }

  return restoredKeys;
}

export function applyRemotePartnersPreservingImagesAndIdb(
  storageKey: string,
  remotePartners: PartnerRecord[],
  options?: { preserveMissingLocal?: boolean }
): PartnerRecord[] {
  let existingLocal: PartnerRecord[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existingLocal = parsed;
      }
    } catch {}
  }

  const existingById = new Map<string, PartnerRecord>();
  for (const ex of existingLocal) {
    if (ex?.id) existingById.set(ex.id, ex);
  }
  const deletedDocs = getDeletedDocTombstones('partner_documents');
  const deletedPartners = getDeletedDocTombstones('partners');

  const mergedRaw = remotePartners.map((rp) => {
    const existing = existingById.get(rp.id) || idbPartnersCache.get(rp.id);
    return mergePartnerImagesFromExisting(rp, existing, deletedDocs);
  });

  // Collect all IDs already superseded via previousIds so renamed/merged zombie docs are never resurrected
  const supersededIds = new Set<string>();
  for (const p of mergedRaw) {
    for (const prev of p.previousIds || []) {
      const oldId = String(typeof prev === 'string' ? prev : prev?.oldId || '').trim().toUpperCase();
      if (oldId) supersededIds.add(oldId);
    }
  }

  if (options?.preserveMissingLocal) {
    const mergedIds = new Set(mergedRaw.map((p) => p.id));
    for (const ex of existingLocal) {
      if (
        ex?.id &&
        !mergedIds.has(ex.id) &&
        !deletedPartners.has(ex.id) &&
        !supersededIds.has(ex.id.trim().toUpperCase()) &&
        !findMatchingExistingPartner(mergedRaw, ex)
      ) {
        mergedRaw.push(mergePartnerImagesFromExisting(ex, idbPartnersCache.get(ex.id), deletedDocs));
        mergedIds.add(ex.id);
      }
    }
    for (const cached of idbPartnersCache.values()) {
      if (
        cached?.id &&
        !mergedIds.has(cached.id) &&
        !deletedPartners.has(cached.id) &&
        !supersededIds.has(cached.id.trim().toUpperCase()) &&
        !findMatchingExistingPartner(mergedRaw, cached)
      ) {
        mergedRaw.push(cached);
        mergedIds.add(cached.id);
      }
    }
  }

  let invHint: any[] = [];
  let rcpHint: any[] = [];
  if (typeof window !== 'undefined') {
    try {
      const rawInv = localStorage.getItem('bbl_partner_investments_v1');
      if (rawInv) invHint = JSON.parse(rawInv);
      const rawRcp = localStorage.getItem('bbl_partner_receipts_v1');
      if (rawRcp) rcpHint = JSON.parse(rawRcp);
    } catch {}
  }
  const merged = deduplicatePartnerList(
    mergedRaw.filter((p) => p?.id && !deletedPartners.has(p.id) && !supersededIds.has(p.id.trim().toUpperCase())),
    Array.isArray(invHint) ? invHint : [],
    Array.isArray(rcpHint) ? rcpHint : []
  ).partners;

  persistPartnersLocalAndIdb(storageKey, merged);
  return merged;
}

export function emitPartnersUpdatedEvent(storageKey: string): void {
  emitLocalStorageMutation(storageKey);
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
    } catch {}
  }
}

export function appendTransactionIfMissingLocal(trx: any): boolean {
  if (typeof window === 'undefined' || !trx || !trx.id) return false;
  try {
    const raw = localStorage.getItem('bbl_transactions_v1');
    const list: any[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    const trxId = String(trx.id).trim();
    const rcp = String(trx.receiptNumber || '').trim();
    const exists = safeList.some(
      (t) =>
        t &&
        (String(t.id || '').trim() === trxId ||
          (rcp &&
            t.referenceType === trx.referenceType &&
            t.referenceId === trx.referenceId &&
            String(t.receiptNumber || '').trim() === rcp &&
            Number(t.amount) === Number(trx.amount)))
    );
    if (exists) return false;
    const next = [trx, ...safeList];
    persistLedgerJsonLocalAndIdb('bbl_transactions_v1', next);
    window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    return true;
  } catch {
    return false;
  }
}

