import { MemberRecord, MemberLoan, OfficialReceipt, MemberDocument } from '../types/member';

const DB_NAME = 'bbl_somiti_members_db_v1';
const DB_VERSION = 1;
const STORE_MEMBERS = 'members';
const STORE_LOANS = 'loans';
const STORE_RECEIPTS = 'receipts';

const TOMBSTONE_STORAGE_KEY = 'bbl_cloud_deleted_tombstones_v1';
export const IDB_IMAGE_PLACEHOLDER = '__IDB_IMG__';

let dbPromise: Promise<IDBDatabase> | null = null;
const idbMembersCache = new Map<string, MemberRecord>();

function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_MEMBERS)) {
        db.createObjectStore(STORE_MEMBERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LOANS)) {
        db.createObjectStore(STORE_LOANS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_RECEIPTS)) {
        db.createObjectStore(STORE_RECEIPTS, { keyPath: 'receiptNumber' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open member IndexedDB'));
    };
  });

  return dbPromise;
}

async function idbGetAllFromStore<T>(storeName: string): Promise<T[]> {
  try {
    const db = await getDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbReplaceAllInStore<T extends { id: string }>(storeName: string, items: T[]): Promise<void> {
  try {
    const db = await getDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const item of items) {
        if (item && item.id) {
          store.put(item);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal fallback: RAM and localStorage hold metadata
  }
}

let idbQueue: Promise<any> = Promise.resolve();

function enqueueIdb<T>(fn: () => Promise<T>): Promise<T> {
  const next = idbQueue.then(fn, fn);
  idbQueue = next.catch(() => undefined);
  return next;
}

function cacheIdbMembers(list: MemberRecord[]): void {
  for (const m of list) {
    if (m?.id) {
      idbMembersCache.set(m.id, m);
    }
  }
}

export function getCachedIdbMemberById(memberId: string): MemberRecord | undefined {
  return idbMembersCache.get(memberId);
}

export function clearCachedIdbMembers(): void {
  idbMembersCache.clear();
}

export function idbClearAllMemberData(): Promise<void> {
  idbMembersCache.clear();
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction([STORE_MEMBERS, STORE_LOANS, STORE_RECEIPTS], 'readwrite');
        tx.objectStore(STORE_MEMBERS).clear();
        tx.objectStore(STORE_LOANS).clear();
        tx.objectStore(STORE_RECEIPTS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Non-fatal fallback
    }
  });
}

export function idbGetAllMembers(): Promise<MemberRecord[]> {
  return enqueueIdb(async () => {
    const list = await idbGetAllFromStore<MemberRecord>(STORE_MEMBERS);
    cacheIdbMembers(list);
    return list;
  });
}

/**
 * Atomically merges existing IndexedDB images/documents before writing STORE_MEMBERS so
 * unhydrated localStorage compaction (`__IDB_IMG__` / `documents: []`) or stripped cloud docs
 * can NEVER erase already-stored IndexedDB documents or photos.
 */
export function idbReplaceAllMembers(members: MemberRecord[]): Promise<void> {
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_MEMBERS, 'readwrite');
        const store = tx.objectStore(STORE_MEMBERS);
        const existingReq = store.getAll();
        existingReq.onsuccess = () => {
          const existingRows = (existingReq.result as MemberRecord[]) || [];
          const existingById = new Map<string, MemberRecord>();
          for (const ex of existingRows) {
            if (ex?.id) existingById.set(ex.id, ex);
          }

          const deletedDocs = getDeletedDocTombstones('member_documents');
          const mergedItems = members
            .filter((m) => Boolean(m && m.id))
            .map((m) => mergeMemberImagesFromExisting(m, existingById.get(m.id) || idbMembersCache.get(m.id), deletedDocs));

          cacheIdbMembers(mergedItems);
          store.clear();
          for (const item of mergedItems) {
            store.put(item);
          }
        };
        existingReq.onerror = () => {
          store.clear();
          for (const item of members) {
            if (item && item.id) {
              store.put(item);
            }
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

export function idbGetAllLoans(): Promise<MemberLoan[]> {
  return enqueueIdb(() => idbGetAllFromStore<MemberLoan>(STORE_LOANS));
}

export function idbReplaceAllLoans(loans: MemberLoan[]): Promise<void> {
  return enqueueIdb(() => idbReplaceAllInStore<MemberLoan>(STORE_LOANS, loans));
}

export function idbGetAllReceipts(): Promise<OfficialReceipt[]> {
  return enqueueIdb(() => idbGetAllFromStore<OfficialReceipt>(STORE_RECEIPTS));
}

export function idbReplaceAllReceipts(receipts: OfficialReceipt[]): Promise<void> {
  return enqueueIdb(async () => {
    try {
      const db = await getDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_RECEIPTS, 'readwrite');
        const store = tx.objectStore(STORE_RECEIPTS);
        store.clear();
        for (const r of receipts) {
          const key = r?.receiptNumber || (r as any)?.id;
          if (r && key) {
            store.put({ ...r, receiptNumber: key });
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Non-fatal fallback
    }
  });
}

// ---------------------------------------------------------------------------
// Live RAM entity reader registry (avoids stale localStorage during cloud push)
// ---------------------------------------------------------------------------
const entityReaders = new Map<string, () => any[]>();

export function registerCloudEntityReader(colName: string, reader: () => any[]): void {
  entityReaders.set(colName, reader);
}

export function getCloudEntitySnapshot(colName: string, localStorageKey: string): any[] {
  const reader = entityReaders.get(colName);
  if (reader) {
    try {
      const live = reader();
      if (Array.isArray(live)) {
        return live;
      }
    } catch {
      // Fallback to localStorage below
    }
  }
  try {
    const raw = localStorage.getItem(localStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Deleted document tombstones (prevents stale cache from wiping cloud docs)
// ---------------------------------------------------------------------------
const memoryTombstones = new Map<string, Set<string>>();
let tombstonesLoaded = false;

function ensureTombstonesLoaded() {
  if (tombstonesLoaded) return;
  tombstonesLoaded = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(TOMBSTONE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    if (parsed && typeof parsed === 'object') {
      for (const [col, ids] of Object.entries(parsed)) {
        if (Array.isArray(ids)) {
          memoryTombstones.set(col, new Set(ids.map((x) => String(x))));
        }
      }
    }
  } catch {
    // ignore
  }
}

function persistTombstones() {
  if (typeof window === 'undefined') return;
  try {
    const out: Record<string, string[]> = {};
    for (const [col, set] of memoryTombstones.entries()) {
      if (set.size > 0) {
        out[col] = Array.from(set);
      }
    }
    localStorage.setItem(TOMBSTONE_STORAGE_KEY, JSON.stringify(out));
  } catch {
    // In-memory map still preserves tombstones for this session
  }
}

export function markDocDeletedTombstones(colName: string, docIds: string[]): void {
  ensureTombstonesLoaded();
  if (!docIds || docIds.length === 0) return;
  let set = memoryTombstones.get(colName);
  if (!set) {
    set = new Set<string>();
    memoryTombstones.set(colName, set);
  }
  let changed = false;
  for (const id of docIds) {
    const clean = String(id || '').trim();
    if (clean && !set.has(clean)) {
      set.add(clean);
      changed = true;
    }
  }
  if (changed) persistTombstones();
}

export function unmarkDocDeletedTombstone(colName: string, docId: string): void {
  ensureTombstonesLoaded();
  const set = memoryTombstones.get(colName);
  if (!set) return;
  if (set.delete(String(docId || '').trim())) {
    persistTombstones();
  }
}

export function getDeletedDocTombstones(colName: string): Set<string> {
  ensureTombstonesLoaded();
  return new Set(memoryTombstones.get(colName) || []);
}

export function clearDocDeletedTombstones(colName: string, docIds: string[]): void {
  ensureTombstonesLoaded();
  const set = memoryTombstones.get(colName);
  if (!set || docIds.length === 0) return;
  let changed = false;
  for (const id of docIds) {
    if (set.delete(String(id || '').trim())) {
      changed = true;
    }
  }
  if (changed) persistTombstones();
}

// ---------------------------------------------------------------------------
// Image preservation & quota-safe localStorage compaction
// ---------------------------------------------------------------------------
export function isValidImageValue(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed === IDB_IMAGE_PLACEHOLDER) return false;
  if (trimmed.endsWith('...') && trimmed.length < 250) return false;
  return trimmed.length > 10;
}

function compactImageField(val: string | undefined, maxLen: number): string | undefined {
  if (!val || typeof val !== 'string') return val;
  if (val === IDB_IMAGE_PLACEHOLDER) return IDB_IMAGE_PLACEHOLDER;
  if (val.length > maxLen && val.startsWith('data:')) {
    return IDB_IMAGE_PLACEHOLDER;
  }
  return val;
}

export function sanitizeMemberForLocalStorage(member: MemberRecord, maxImageLen = 2048): MemberRecord {
  const sanitizedDocs = Array.isArray(member.documents)
    ? member.documents.map((doc) => ({
        ...doc,
        fileUrl: compactImageField(doc.fileUrl, maxImageLen) || '',
      }))
    : [];

  return {
    ...member,
    photoUrl: compactImageField(member.photoUrl, maxImageLen),
    nidFrontUrl: compactImageField(member.nidFrontUrl, maxImageLen),
    nidBackUrl: compactImageField(member.nidBackUrl, maxImageLen),
    agreementDocUrl: compactImageField(member.agreementDocUrl, maxImageLen),
    nominee: member.nominee
      ? {
          ...member.nominee,
          photoUrl: compactImageField(member.nominee.photoUrl, maxImageLen),
          nidFrontUrl: compactImageField(member.nominee.nidFrontUrl, maxImageLen),
          nidBackUrl: compactImageField(member.nominee.nidBackUrl, maxImageLen),
        }
      : undefined,
    guarantor: member.guarantor
      ? {
          ...member.guarantor,
          photoUrl: compactImageField(member.guarantor.photoUrl, maxImageLen),
          nidFrontUrl: compactImageField(member.guarantor.nidFrontUrl, maxImageLen),
          nidBackUrl: compactImageField(member.guarantor.nidBackUrl, maxImageLen),
        }
      : undefined,
    documents: sanitizedDocs,
  };
}

export function sanitizeMembersForLocalStorage(members: MemberRecord[], maxImageLen = 2048): MemberRecord[] {
  return members.map((m) => sanitizeMemberForLocalStorage(m, maxImageLen));
}

export function sanitizeLoanForLocalStorage(loan: MemberLoan): MemberLoan {
  const clean = { ...loan } as any;
  for (const [k, v] of Object.entries(clean)) {
    if (typeof v === 'string' && v.startsWith('data:') && v.length > 2048) {
      clean[k] = IDB_IMAGE_PLACEHOLDER;
    }
  }
  return clean as MemberLoan;
}

/**
 * Ensures direct fields (`photoUrl`, `nidFrontUrl`, etc.) and `documents[]` are mutually consistent
 * so a document present in either place is never silently invisible.
 */
function crossHydrateMemberAssetFields(member: MemberRecord): MemberRecord {
  const docs = Array.isArray(member.documents) ? [...member.documents] : [];
  const docByType = new Map<string, MemberDocument>();
  for (const d of docs) {
    if (d && isValidImageValue(d.fileUrl) && d.type && !docByType.has(d.type)) {
      docByType.set(d.type, d);
    }
  }

  const pickOrFromDoc = (current: string | undefined, docType: MemberDocument['type']): string | undefined => {
    if (isValidImageValue(current)) return current;
    const fromDoc = docByType.get(docType)?.fileUrl;
    if (isValidImageValue(fromDoc)) return fromDoc;
    return current;
  };

  const photoUrl = pickOrFromDoc(member.photoUrl, 'MEMBER_PHOTO');
  const nidFrontUrl = pickOrFromDoc(member.nidFrontUrl, 'MEMBER_NID_FRONT');
  const nidBackUrl = pickOrFromDoc(member.nidBackUrl, 'MEMBER_NID_BACK');
  const agreementDocUrl = pickOrFromDoc(member.agreementDocUrl, 'MEMBER_AGREEMENT');

  const nominee = member.nominee
    ? {
        ...member.nominee,
        photoUrl: pickOrFromDoc(member.nominee.photoUrl, 'NOMINEE_PHOTO'),
        nidFrontUrl: pickOrFromDoc(member.nominee.nidFrontUrl, 'NOMINEE_NID_FRONT'),
        nidBackUrl: pickOrFromDoc(member.nominee.nidBackUrl, 'NOMINEE_NID_BACK'),
      }
    : undefined;

  const guarantor = member.guarantor
    ? {
        ...member.guarantor,
        photoUrl: pickOrFromDoc(member.guarantor.photoUrl, 'GUARANTOR_PHOTO'),
        nidFrontUrl: pickOrFromDoc(member.guarantor.nidFrontUrl, 'GUARANTOR_NID_FRONT'),
        nidBackUrl: pickOrFromDoc(member.guarantor.nidBackUrl, 'GUARANTOR_NID_BACK'),
      }
    : undefined;

  // Backfill documents[] if direct field has a valid image that isn't listed in documents[] yet
  const today = (member.updatedAt || member.admissionDate || new Date().toISOString()).slice(0, 10);
  const ensureDocEntry = (
    url: string | undefined,
    type: MemberDocument['type'],
    category: MemberDocument['category'],
    title: string
  ) => {
    if (!isValidImageValue(url)) return;
    const existingIdx = docs.findIndex((d) => d?.type === type);
    if (existingIdx >= 0) {
      if (!isValidImageValue(docs[existingIdx].fileUrl)) {
        docs[existingIdx] = { ...docs[existingIdx], fileUrl: url! };
      }
      return;
    }
    docs.push({
      id: `DOC-AUTO-${type}`,
      type,
      category,
      title,
      fileUrl: url!,
      uploadedAt: today,
      uploadedBy: 'সিস্টেম রেকর্ড',
    });
  };

  ensureDocEntry(photoUrl, 'MEMBER_PHOTO', 'MEMBER', 'সদস্যের ছবি (প্রোফাইল)');
  ensureDocEntry(agreementDocUrl, 'MEMBER_AGREEMENT', 'MEMBER', 'চুক্তিপত্র / এগ্রিমেন্ট পেপার');
  ensureDocEntry(nidFrontUrl, 'MEMBER_NID_FRONT', 'MEMBER', 'ভোটার আইডি (সামনের অংশ)');
  ensureDocEntry(nidBackUrl, 'MEMBER_NID_BACK', 'MEMBER', 'ভোটার আইডি (পেছনের অংশ)');
  if (nominee) {
    ensureDocEntry(nominee.photoUrl, 'NOMINEE_PHOTO', 'NOMINEE', `নমিনীর ছবি (${nominee.name || 'নমিনী'})`);
    ensureDocEntry(nominee.nidFrontUrl, 'NOMINEE_NID_FRONT', 'NOMINEE', 'নমিনীর ভোটার আইডি (সামনে)');
    ensureDocEntry(nominee.nidBackUrl, 'NOMINEE_NID_BACK', 'NOMINEE', 'নমিনীর ভোটার আইডি (পেছনে)');
  }
  if (guarantor) {
    ensureDocEntry(guarantor.photoUrl, 'GUARANTOR_PHOTO', 'GUARANTOR', `জামিনদারের ছবি (${guarantor.name || 'জামিনদার'})`);
    ensureDocEntry(guarantor.nidFrontUrl, 'GUARANTOR_NID_FRONT', 'GUARANTOR', 'জামিনদারের NID (সামনের অংশ)');
    ensureDocEntry(guarantor.nidBackUrl, 'GUARANTOR_NID_BACK', 'GUARANTOR', 'জামিনদারের NID (পেছনের অংশ)');
  }

  return {
    ...member,
    photoUrl,
    nidFrontUrl,
    nidBackUrl,
    agreementDocUrl,
    nominee,
    guarantor,
    documents: docs,
  };
}

/**
 * Preserves full-resolution locally cached / IDB images and document arrays when incoming records
 * from localStorage or Firestore have empty strings, omitted documents, or `__IDB_IMG__` placeholders.
 */
export function mergeMemberImagesFromExisting(
  incoming: MemberRecord,
  existing?: MemberRecord,
  deletedDocTombstones?: Set<string>
): MemberRecord {
  const deletedSet = deletedDocTombstones || getDeletedDocTombstones('member_documents');
  const memberCleanId = String(incoming.id || existing?.id || '').trim();
  const isDocTombstoned = (docId?: string, assetKey?: string): boolean => {
    if (docId && deletedSet.has(`${memberCleanId}__${docId}`)) return true;
    if (assetKey && deletedSet.has(`${memberCleanId}__${assetKey}`)) return true;
    return false;
  };

  const pickImg = (inc?: string, ex?: string, assetKey?: string): string | undefined => {
    if (assetKey && isDocTombstoned(undefined, assetKey)) return undefined;
    if (isValidImageValue(inc)) return inc;
    if (isValidImageValue(ex)) return ex;
    // Never turn __IDB_IMG__ into undefined/empty prematurely while waiting for IDB
    if (inc === IDB_IMAGE_PLACEHOLDER) return IDB_IMAGE_PLACEHOLDER;
    if (ex === IDB_IMAGE_PLACEHOLDER) return IDB_IMAGE_PLACEHOLDER;
    return inc ?? ex;
  };

  const existingDocById = new Map<string, MemberDocument>();
  const existingDocByType = new Map<string, MemberDocument>();
  if (existing && Array.isArray(existing.documents)) {
    for (const d of existing.documents) {
      if (!d) continue;
      if (d.id && (!existingDocById.has(d.id) || isValidImageValue(d.fileUrl))) {
        existingDocById.set(d.id, d);
      }
      if (d.type && (!existingDocByType.has(d.type) || isValidImageValue(d.fileUrl))) {
        existingDocByType.set(d.type, d);
      }
    }
  }

  const incomingDocs = Array.isArray(incoming.documents) ? incoming.documents : [];
  const mergedDocsMap = new Map<string, MemberDocument>();
  const seenContentKeys = new Set<string>();
  const STANDARD_UNIQUE_TYPES = new Set([
    'MEMBER_PHOTO',
    'MEMBER_AGREEMENT',
    'MEMBER_NID_FRONT',
    'MEMBER_NID_BACK',
    'NOMINEE_PHOTO',
    'NOMINEE_NID_FRONT',
    'NOMINEE_NID_BACK',
    'GUARANTOR_PHOTO',
    'GUARANTOR_NID_FRONT',
    'GUARANTOR_NID_BACK',
  ]);
  const getDocKey = (d: MemberDocument): string => {
    if (d.type && STANDARD_UNIQUE_TYPES.has(d.type)) return `TYPE:${d.type}`;
    if (d.id) return `ID:${d.id}`;
    return `META:${d.type || ''}|${(d.title || '').trim().toLowerCase()}`;
  };
  const getContentKey = (d: MemberDocument): string | null => {
    const url = typeof d.fileUrl === 'string' ? d.fileUrl.trim() : '';
    if (!url || url === IDB_IMAGE_PLACEHOLDER || url.length < 32) return null;
    return `${d.type || ''}|${(d.title || '').trim().toLowerCase()}|${url.length}|${url.slice(0, 64)}|${url.slice(-32)}`;
  };

  for (const d of incomingDocs) {
    if (!d) continue;
    if (d.id && isDocTombstoned(d.id)) continue;
    const key = getDocKey(d);
    let resolvedDoc = d;
    if (!isValidImageValue(d.fileUrl)) {
      const matchById = d.id ? existingDocById.get(d.id) : undefined;
      const matchByType = d.type ? existingDocByType.get(d.type) : undefined;
      const fallbackUrl =
        (matchById && isValidImageValue(matchById.fileUrl) ? matchById.fileUrl : undefined) ||
        (matchByType && isValidImageValue(matchByType.fileUrl) ? matchByType.fileUrl : undefined);
      if (fallbackUrl) {
        resolvedDoc = { ...d, fileUrl: fallbackUrl };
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

  // Union any valid documents from existing IDB/RAM copy that incoming stripped or omitted
  if (existing && Array.isArray(existing.documents)) {
    for (const exDoc of existing.documents) {
      if (!exDoc || !isValidImageValue(exDoc.fileUrl)) continue;
      if (exDoc.id && isDocTombstoned(exDoc.id)) continue;
      const key = getDocKey(exDoc);
      if (mergedDocsMap.has(key)) continue;
      const contentKey = getContentKey(exDoc);
      if (contentKey && seenContentKeys.has(contentKey)) continue;
      const normTitle = (exDoc.title || '').trim().toLowerCase();
      const hasSameMeta = normTitle && Array.from(mergedDocsMap.values()).some(
        (m) =>
          m.type === exDoc.type &&
          (m.title || '').trim().toLowerCase() === normTitle &&
          isValidImageValue(m.fileUrl)
      );
      if (hasSameMeta) continue;
      mergedDocsMap.set(key, exDoc);
      if (contentKey) seenContentKeys.add(contentKey);
    }
  }

  const mergedBase: MemberRecord = {
    ...incoming,
    photoUrl: pickImg(incoming.photoUrl, existing?.photoUrl, 'photoUrl'),
    nidFrontUrl: pickImg(incoming.nidFrontUrl, existing?.nidFrontUrl, 'nidFrontUrl'),
    nidBackUrl: pickImg(incoming.nidBackUrl, existing?.nidBackUrl, 'nidBackUrl'),
    agreementDocUrl: pickImg(incoming.agreementDocUrl, existing?.agreementDocUrl, 'agreementDocUrl'),
    nominee: incoming.nominee
      ? {
          ...incoming.nominee,
          photoUrl: pickImg(incoming.nominee.photoUrl, existing?.nominee?.photoUrl, 'nomineePhoto'),
          nidFrontUrl: pickImg(incoming.nominee.nidFrontUrl, existing?.nominee?.nidFrontUrl, 'nomineeNidFront'),
          nidBackUrl: pickImg(incoming.nominee.nidBackUrl, existing?.nominee?.nidBackUrl, 'nomineeNidBack'),
        }
      : existing?.nominee,
    guarantor: incoming.guarantor
      ? {
          ...incoming.guarantor,
          photoUrl: pickImg(incoming.guarantor.photoUrl, existing?.guarantor?.photoUrl, 'guarantorPhoto'),
          nidFrontUrl: pickImg(incoming.guarantor.nidFrontUrl, existing?.guarantor?.nidFrontUrl, 'guarantorNidFront'),
          nidBackUrl: pickImg(incoming.guarantor.nidBackUrl, existing?.guarantor?.nidBackUrl, 'guarantorNidBack'),
        }
      : existing?.guarantor,
    documents: Array.from(mergedDocsMap.values()),
  };

  return crossHydrateMemberAssetFields(mergedBase);
}

const SOFT_LOCAL_STORAGE_BUDGET_BYTES = 850_000;

export function persistMembersLocalAndIdb(storageKey: string, members: MemberRecord[]): void {
  // 1. Always save complete member records (with atomic IDB image protection) to IndexedDB
  cacheIdbMembers(members);
  void idbReplaceAllMembers(members);

  // 2. Save to localStorage, automatically compacting oversized base64 images so
  //    origin localStorage NEVER fills up or starves loans/transactions/dirty-flags,
  //    while ALWAYS keeping document metadata (never dropping documents to []).
  if (typeof window === 'undefined') return;
  try {
    const fullJson = JSON.stringify(members);
    if (fullJson.length <= SOFT_LOCAL_STORAGE_BUDGET_BYTES) {
      localStorage.setItem(storageKey, fullJson);
      return;
    }
  } catch {
    // Fall through to compacted persistence
  }

  try {
    const compacted = sanitizeMembersForLocalStorage(members, 2048);
    localStorage.setItem(storageKey, JSON.stringify(compacted));
  } catch {
    try {
      const ultraCompact = sanitizeMembersForLocalStorage(members, 0).map((m) => ({
        ...m,
        documents: Array.isArray(m.documents)
          ? m.documents.map((d) => ({
              id: d.id,
              type: d.type,
              category: d.category,
              title: String(d.title || '').slice(0, 80),
              fileUrl: d.fileUrl ? IDB_IMAGE_PLACEHOLDER : '',
              uploadedAt: d.uploadedAt,
              uploadedBy: d.uploadedBy,
            }))
          : [],
      }));
      localStorage.setItem(storageKey, JSON.stringify(ultraCompact));
    } catch {
      // Full data remains preserved in RAM & IndexedDB
    }
  }
}

export function persistLoansLocalAndIdb(storageKey: string, loans: MemberLoan[]): void {
  void idbReplaceAllLoans(loans);

  if (typeof window === 'undefined') return;
  try {
    const fullJson = JSON.stringify(loans);
    if (fullJson.length <= 1_500_000) {
      localStorage.setItem(storageKey, fullJson);
      return;
    }
  } catch {
    // Fall through to sanitized fallback
  }

  try {
    const compacted = loans.map(sanitizeLoanForLocalStorage);
    localStorage.setItem(storageKey, JSON.stringify(compacted));
  } catch {
    // Full data remains preserved in RAM & IndexedDB
  }
}

export function persistReceiptsLocalAndIdb(storageKey: string, receipts: OfficialReceipt[]): void {
  void idbReplaceAllReceipts(receipts);

  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(receipts));
  } catch {
    // Full data remains preserved in RAM & IndexedDB
  }
}

export function applyRemoteMembersPreservingImagesAndIdb(
  storageKey: string,
  remoteMembers: MemberRecord[]
): MemberRecord[] {
  const existingList = getCloudEntitySnapshot('members', storageKey) as MemberRecord[];
  const existingById = new Map<string, MemberRecord>();
  for (const [id, idbM] of idbMembersCache.entries()) {
    if (id && idbM) existingById.set(id, idbM);
  }
  for (const m of existingList) {
    if (!m?.id) continue;
    const prev = existingById.get(m.id);
    existingById.set(m.id, prev ? mergeMemberImagesFromExisting(m, prev) : m);
  }
  const merged = remoteMembers.map((rm) =>
    rm?.id ? mergeMemberImagesFromExisting(rm, existingById.get(rm.id)) : rm
  );
  persistMembersLocalAndIdb(storageKey, merged);
  return merged;
}

export function applyRemoteLoansAndIdb(
  storageKey: string,
  remoteLoans: MemberLoan[]
): MemberLoan[] {
  persistLoansLocalAndIdb(storageKey, remoteLoans);
  return remoteLoans;
}

export function applyRemoteReceiptsAndIdb(
  storageKey: string,
  remoteReceipts: OfficialReceipt[]
): OfficialReceipt[] {
  persistReceiptsLocalAndIdb(storageKey, remoteReceipts);
  return remoteReceipts;
}
