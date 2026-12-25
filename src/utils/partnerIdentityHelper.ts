import { PartnerRecord } from '../types/partner';

const BENGALI_DIGITS_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toAsciiDigits(val: unknown): string {
  return String(val ?? '').replace(/[০-৯]/g, (ch) => BENGALI_DIGITS_MAP[ch] ?? ch);
}

export function normalizePartnerMobile(raw?: string | null): string {
  const digits = toAsciiDigits(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function normalizePartnerNid(raw?: string | null): string {
  const clean = toAsciiDigits(raw || '')
    .trim()
    .replace(/[\s\-_]/g, '');
  return clean.length >= 5 ? clean : '';
}

export function normalizePartnerName(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s.\-_'"`]+/g, ' ')
    .trim();
}

export function normalizePartnerCode(raw?: string | null): string {
  return toAsciiDigits(raw || '')
    .trim()
    .toUpperCase();
}

/**
 * Unified deterministic chronological comparator for Partner deposits/investments.
 * Never relies on unstable array insertion index (which flips between local unshift and Firestore doc-ID order).
 */
export function compareInvestmentsChronological(a: any, b: any): number {
  const dA = String(a?.date || '');
  const dB = String(b?.date || '');
  if (dA !== dB) return dA.localeCompare(dB);

  const tA = String(a?.createdAt || a?.approvedAt || '');
  const tB = String(b?.createdAt || b?.approvedAt || '');
  if (tA && tB && tA !== tB) return tA.localeCompare(tB);

  const rA = String(a?.generatedReceiptNumber || '').trim();
  const rB = String(b?.generatedReceiptNumber || '').trim();
  const nA = /^\d{1,9}$/.test(rA) ? parseInt(rA, 10) : Number.MAX_SAFE_INTEGER;
  const nB = /^\d{1,9}$/.test(rB) ? parseInt(rB, 10) : Number.MAX_SAFE_INTEGER;
  if (nA !== nB) return nA - nB;
  if (rA !== rB) return rA.localeCompare(rB);

  return String(a?.id || '').localeCompare(String(b?.id || ''));
}

export function getPartnerStrongIdentityKeys(p: Partial<PartnerRecord> | null | undefined): string[] {
  if (!p) return [];
  const keys = new Set<string>();
  const idClean = String(p.id || '').trim().toUpperCase();
  if (idClean) keys.add(`ID:${idClean}`);

  if (Array.isArray(p.previousIds)) {
    for (const prev of p.previousIds) {
      const oldId = String(typeof prev === 'string' ? prev : prev?.oldId || '')
        .trim()
        .toUpperCase();
      if (oldId) keys.add(`ID:${oldId}`);
    }
  }

  const code = normalizePartnerCode(p.partnerCode);
  if (code) keys.add(`CODE:${code}`);

  const mob = normalizePartnerMobile(p.mobileNumber);
  if (mob && mob.length >= 10) keys.add(`MOB:${mob}`);

  const nid = normalizePartnerNid(p.nid);
  if (nid) keys.add(`NID:${nid}`);

  const portalUid = String(p.portalUid || '').trim();
  if (portalUid) keys.add(`UID:${portalUid}`);

  const loginUserId = String(p.loginUserId || '').trim().toLowerCase();
  if (loginUserId && loginUserId.length >= 4) keys.add(`LOGIN:${loginUserId}`);

  const normName = normalizePartnerName(p.partnerName || p.partnerNameEn);
  const joined = String(p.joinedDate || '').trim();
  if (normName && joined) {
    keys.add(`NAME_JOIN:${normName}|${joined}`);
  }
  const acct = toAsciiDigits(p.accountNumber || '').replace(/\s+/g, '');
  if (normName && acct && acct.length >= 6) {
    keys.add(`NAME_ACCT:${normName}|${acct}`);
  }

  return Array.from(keys);
}

export function partnersShareIdentity(a: Partial<PartnerRecord>, b: Partial<PartnerRecord>): boolean {
  const keysA = getPartnerStrongIdentityKeys(a);
  if (keysA.length === 0) return false;
  const setB = new Set(getPartnerStrongIdentityKeys(b));
  for (const k of keysA) {
    if (setB.has(k)) return true;
  }
  const nameA = normalizePartnerName(a.partnerName || a.partnerNameEn);
  const nameB = normalizePartnerName(b.partnerName || b.partnerNameEn);
  if (nameA && nameB && nameA === nameB) {
    const mobA = normalizePartnerMobile(a.mobileNumber);
    const mobB = normalizePartnerMobile(b.mobileNumber);
    const nidA = normalizePartnerNid(a.nid);
    const nidB = normalizePartnerNid(b.nid);
    const mobCompat = !mobA || !mobB || mobA === mobB;
    const nidCompat = !nidA || !nidB || nidA === nidB;
    if (mobCompat && nidCompat && (!mobA || !mobB || !nidA || !nidB)) {
      return true;
    }
    const nomA = normalizePartnerName(a.nominee);
    const nomB = normalizePartnerName(b.nominee);
    if (mobCompat && nidCompat && nomA && nomB && nomA === nomB) {
      return true;
    }
  }
  return false;
}

export function findMatchingExistingPartner(
  partners: PartnerRecord[],
  candidate: Partial<PartnerRecord>,
  excludeId?: string
): PartnerRecord | undefined {
  const exUpper = String(excludeId || '').trim().toUpperCase();
  for (const p of partners) {
    if (!p?.id) continue;
    if (exUpper && p.id.trim().toUpperCase() === exUpper) continue;
    if (partnersShareIdentity(p, candidate)) {
      return p;
    }
  }
  return undefined;
}

function mergeSinglePartnerCluster(
  cluster: PartnerRecord[],
  approvedInvCountByPartner: Map<string, number>,
  receiptCountByPartner: Map<string, number>
): { winner: PartnerRecord; mergedLoserIds: string[] } {
  const supersededIds = new Set<string>();
  for (const p of cluster) {
    for (const prev of p.previousIds || []) {
      const oldId = String(typeof prev === 'string' ? prev : prev?.oldId || '').trim().toUpperCase();
      if (oldId) supersededIds.add(oldId);
    }
  }

  const scorePartner = (p: PartnerRecord): number => {
    let s = 0;
    const idClean = String(p.id || '').trim();
    const idUpper = idClean.toUpperCase();
    if (p.status === 'ACTIVE') s += 300;
    if (!supersededIds.has(idUpper) && Array.isArray(p.previousIds) && p.previousIds.length > 0) {
      s += 450;
    } else if (supersededIds.has(idUpper)) {
      s -= 400;
    }
    s += (approvedInvCountByPartner.get(idClean) || 0) * 60;
    s += (receiptCountByPartner.get(idClean) || 0) * 30;
    if (p.portalUid) s += 120;
    if (p.photoUrl && p.photoUrl !== '__IDB_IMG__') s += 30;
    if (Array.isArray(p.documents)) s += p.documents.length * 10;
    if (normalizePartnerNid(p.nid)) s += 15;
    if (normalizePartnerMobile(p.mobileNumber)) s += 15;
    if (p.bankName || p.accountNumber) s += 10;
    if (p.nominee) s += 10;
    if (p.passwordHash) s += 10;
    if (p.partnerCode) s += 10;
    return s;
  };

  const sorted = [...cluster].sort((a, b) => {
    const diff = scorePartner(b) - scorePartner(a);
    if (diff !== 0) return diff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });

  const primary = sorted[0];
  const merged: PartnerRecord = {
    ...primary,
    previousIds: Array.isArray(primary.previousIds) ? [...primary.previousIds] : [],
    documents: Array.isArray(primary.documents) ? [...primary.documents] : [],
    profileAuditLogs: Array.isArray(primary.profileAuditLogs) ? [...primary.profileAuditLogs] : [],
    monthlyDeposits: primary.monthlyDeposits ? { ...primary.monthlyDeposits } : {},
  };

  const seenPrevOldIds = new Set(
    merged.previousIds!.map((x) => String(typeof x === 'string' ? x : x?.oldId || '').trim().toUpperCase()).filter(Boolean)
  );
  const docsMap = new Map<string, any>();
  for (const d of merged.documents!) {
    if (!d) continue;
    const key = String(d.slotKey || d.id || `${d.title}|${d.uploadedAt || ''}`);
    docsMap.set(key, d);
  }
  const seenAuditIds = new Set((merged.profileAuditLogs || []).map((l) => l?.id).filter(Boolean));
  const mergedLoserIds: string[] = [];

  for (let i = 1; i < sorted.length; i++) {
    const loser = sorted[i];
    if (loser.id && loser.id !== merged.id) {
      mergedLoserIds.push(loser.id);
      const loserIdUp = loser.id.trim().toUpperCase();
      if (!seenPrevOldIds.has(loserIdUp)) {
        seenPrevOldIds.add(loserIdUp);
        merged.previousIds!.push({
          oldId: loser.id,
          newId: merged.id,
          changedBy: 'System Deduplication',
          changedAt: new Date().toISOString(),
          reason: 'ডুপ্লিকেট পার্টনার রেকর্ড স্বয়ংক্রিয়ভাবে একীভূত',
        });
      }
    }

    for (const prev of loser.previousIds || []) {
      const oldId = String(typeof prev === 'string' ? prev : prev?.oldId || '').trim();
      const oldUp = oldId.toUpperCase();
      if (oldId && oldUp !== merged.id.trim().toUpperCase() && !seenPrevOldIds.has(oldUp)) {
        seenPrevOldIds.add(oldUp);
        merged.previousIds!.push(prev);
      }
    }

    if (!merged.partnerCode && loser.partnerCode) merged.partnerCode = loser.partnerCode;
    if (!merged.partnerName && loser.partnerName) merged.partnerName = loser.partnerName;
    if (!merged.partnerNameEn && loser.partnerNameEn) merged.partnerNameEn = loser.partnerNameEn;
    if (!merged.mobileNumber && loser.mobileNumber) merged.mobileNumber = loser.mobileNumber;
    if (!merged.nid && loser.nid) merged.nid = loser.nid;
    if (!merged.fatherName && loser.fatherName) merged.fatherName = loser.fatherName;
    if (!merged.motherName && loser.motherName) merged.motherName = loser.motherName;
    if (!merged.address && loser.address) merged.address = loser.address;
    if (!merged.joinedDate && loser.joinedDate) merged.joinedDate = loser.joinedDate;
    if ((!merged.email || merged.email.endsWith('@somiti.org')) && loser.email) merged.email = loser.email;
    if (!merged.linkedGoogleEmail && loser.linkedGoogleEmail) merged.linkedGoogleEmail = loser.linkedGoogleEmail;
    if (!merged.portalUid && loser.portalUid) merged.portalUid = loser.portalUid;
    if (!merged.portalAuthEmail && loser.portalAuthEmail) merged.portalAuthEmail = loser.portalAuthEmail;
    if (!merged.passwordHash && loser.passwordHash) merged.passwordHash = loser.passwordHash;
    if (!merged.loginUserId && loser.loginUserId) merged.loginUserId = loser.loginUserId;
    if ((!merged.photoUrl || merged.photoUrl === '__IDB_IMG__') && loser.photoUrl && loser.photoUrl !== '__IDB_IMG__') {
      merged.photoUrl = loser.photoUrl;
    }
    if (!merged.nominee && loser.nominee) merged.nominee = loser.nominee;
    if (!merged.nomineePhone && loser.nomineePhone) merged.nomineePhone = loser.nomineePhone;
    if (!merged.nomineeNid && loser.nomineeNid) merged.nomineeNid = loser.nomineeNid;
    if (!merged.bankName && loser.bankName) merged.bankName = loser.bankName;
    if (!merged.accountNumber && loser.accountNumber) merged.accountNumber = loser.accountNumber;
    if (!merged.bankBranch && loser.bankBranch) merged.bankBranch = loser.bankBranch;
    if (!merged.bkashNumber && loser.bkashNumber) merged.bkashNumber = loser.bkashNumber;
    if (!merged.nagadNumber && loser.nagadNumber) merged.nagadNumber = loser.nagadNumber;
    if (!merged.permissions && loser.permissions) merged.permissions = loser.permissions;

    for (const d of loser.documents || []) {
      if (!d) continue;
      const key = String(d.slotKey || d.id || `${d.title}|${d.uploadedAt || ''}`);
      const existing = docsMap.get(key);
      if (!existing || ((!existing.fileUrl || existing.fileUrl === '__IDB_IMG__') && d.fileUrl && d.fileUrl !== '__IDB_IMG__')) {
        docsMap.set(key, d);
      }
    }

    for (const l of loser.profileAuditLogs || []) {
      if (l?.id && !seenAuditIds.has(l.id)) {
        seenAuditIds.add(l.id);
        merged.profileAuditLogs!.push(l);
      }
    }

    if (loser.monthlyDeposits) {
      for (const [mKey, val] of Object.entries(loser.monthlyDeposits)) {
        const cur = merged.monthlyDeposits![mKey];
        if (!cur || (val?.status === 'PAID' && cur.status !== 'PAID')) {
          merged.monthlyDeposits![mKey] = val;
        }
      }
    }
  }

  merged.documents = Array.from(docsMap.values());
  return { winner: merged, mergedLoserIds };
}

/**
 * Pure read/merge deduplication of a PartnerRecord list (safe in any context including cloud pull / IDB hydrate).
 */
export function deduplicatePartnerList(
  partners: PartnerRecord[],
  investmentsHint: any[] = [],
  receiptsHint: any[] = []
): {
  partners: PartnerRecord[];
  remapIdMap: Map<string, string>;
  removedPartnerIds: string[];
  changed: boolean;
} {
  if (!Array.isArray(partners) || partners.length <= 1) {
    return {
      partners: Array.isArray(partners) ? partners : [],
      remapIdMap: new Map(),
      removedPartnerIds: [],
      changed: false,
    };
  }

  const invCounts = new Map<string, number>();
  for (const inv of investmentsHint) {
    if (inv?.partnerId && inv?.approvalStatus === 'APPROVED') {
      const pid = String(inv.partnerId).trim();
      invCounts.set(pid, (invCounts.get(pid) || 0) + 1);
    }
  }
  const rcpCounts = new Map<string, number>();
  for (const r of receiptsHint) {
    if (r?.memberId && r?.postedStatus !== 'REVERSED') {
      const pid = String(r.memberId).trim();
      rcpCounts.set(pid, (rcpCounts.get(pid) || 0) + 1);
    }
  }

  const n = partners.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (partnersShareIdentity(partners[i], partners[j])) {
        union(i, j);
      }
    }
  }

  const clusters = new Map<number, PartnerRecord[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root)!.push(partners[i]);
  }

  const deduped: PartnerRecord[] = [];
  const remapIdMap = new Map<string, string>();
  const removedPartnerIds: string[] = [];
  let changed = false;

  for (const cluster of clusters.values()) {
    if (cluster.length === 1) {
      deduped.push(cluster[0]);
      continue;
    }
    changed = true;
    const { winner, mergedLoserIds } = mergeSinglePartnerCluster(cluster, invCounts, rcpCounts);
    deduped.push(winner);
    for (const lid of mergedLoserIds) {
      remapIdMap.set(lid, winner.id);
      remapIdMap.set(lid.toUpperCase(), winner.id);
      removedPartnerIds.push(lid);
    }
    for (const p of cluster) {
      if (p.id && p.id !== winner.id) {
        remapIdMap.set(p.id, winner.id);
        remapIdMap.set(p.id.toUpperCase(), winner.id);
      }
      for (const prev of p.previousIds || []) {
        const oldId = String(typeof prev === 'string' ? prev : prev?.oldId || '').trim();
        if (oldId) {
          remapIdMap.set(oldId, winner.id);
          remapIdMap.set(oldId.toUpperCase(), winner.id);
        }
      }
    }
  }

  return {
    partners: deduped,
    remapIdMap,
    removedPartnerIds: Array.from(new Set(removedPartnerIds)),
    changed,
  };
}
