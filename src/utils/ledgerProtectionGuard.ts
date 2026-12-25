/**
 * HARD LEDGER PROTECTION GUARD (Permanent Anti-Auto-Delete System)
 *
 * Guarantees that NO financial record, deposit, receipt, loan, member, partner,
 * approval, or transaction can EVER be deleted automatically by startup scripts,
 * migrations, background syncs, listeners, or IDB hydration.
 *
 * Deletions on protected collections are strictly blocked unless invoked inside
 * an explicit, user-confirmed Admin action via `runWithExplicitAdminDeleteAuth`.
 */

export const PROTECTED_LEDGER_COLLECTIONS = new Set<string>([
  'members',
  'loans',
  'partners',
  'partner_records',
  'member_receipts',
  'member_requests',
  'transactions',
  'approvals',
  'partner_documents',
  'member_documents',
]);

const DELETE_AUDIT_STORAGE_KEY = 'bbl_admin_delete_audit_v1';
const MAX_AUDIT_ENTRIES = 100;

export interface ExplicitAdminDeleteAuditEntry {
  id: string;
  at: string;
  actor: string;
  reason: string;
  collection?: string;
  docCount: number;
}

interface ActiveAdminDeleteContext {
  reason: string;
  actor: string;
  expiresAtMs: number;
}

let activeAdminDeleteDepth = 0;
let activeAdminDeleteContext: ActiveAdminDeleteContext | null = null;
const blockedAttemptListeners = new Set<(entry: { colName: string; reason: string; at: string }) => void>();

export function isProtectedLedgerCollection(colName: string): boolean {
  return PROTECTED_LEDGER_COLLECTIONS.has(String(colName || '').trim());
}

export function isExplicitAdminDeleteAuthorized(): boolean {
  if (activeAdminDeleteDepth > 0 && activeAdminDeleteContext) {
    if (Date.now() <= activeAdminDeleteContext.expiresAtMs) {
      return true;
    }
  }
  return false;
}

export function getActiveAdminDeleteReason(): string | null {
  if (!isExplicitAdminDeleteAuthorized()) return null;
  return activeAdminDeleteContext?.reason || null;
}

function readAuditLog(): ExplicitAdminDeleteAuditEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DELETE_AUDIT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordExplicitAdminDeleteAudit(params: {
  actor: string;
  reason: string;
  collection?: string;
  docCount: number;
}): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (params.docCount <= 0) return;
    const prev = readAuditLog();
    const entry: ExplicitAdminDeleteAuditEntry = {
      id: `DEL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      at: new Date().toISOString(),
      actor: String(params.actor || 'ADMIN').slice(0, 100),
      reason: String(params.reason || 'Admin explicit action').slice(0, 180),
      collection: params.collection,
      docCount: params.docCount,
    };
    const next = [entry, ...prev].slice(0, MAX_AUDIT_ENTRIES);
    localStorage.setItem(DELETE_AUDIT_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

export function getExplicitAdminDeleteAuditLog(): ExplicitAdminDeleteAuditEntry[] {
  return readAuditLog();
}

export function subscribeBlockedAutoDeletes(
  cb: (entry: { colName: string; reason: string; at: string }) => void
): () => void {
  blockedAttemptListeners.add(cb);
  return () => {
    blockedAttemptListeners.delete(cb);
  };
}

export function notifyBlockedAutoDelete(colName: string, reason: string): void {
  const payload = { colName, reason, at: new Date().toISOString() };
  blockedAttemptListeners.forEach((cb) => {
    try {
      cb(payload);
    } catch {}
  });
}

/**
 * Runs a function inside a short-lived explicit Admin deletion authorization window.
 * ONLY call this from direct, user-confirmed Admin button handlers (e.g., manual delete,
 * reversal, or explicit reset confirmation). NEVER call from startup, sync, or listeners.
 */
export async function runWithExplicitAdminDeleteAuth<T>(
  reason: string,
  actor: string,
  fn: () => Promise<T> | T
): Promise<T> {
  const prevContext = activeAdminDeleteContext;
  activeAdminDeleteDepth += 1;
  activeAdminDeleteContext = {
    reason: String(reason || 'Manual Admin action').slice(0, 180),
    actor: String(actor || 'ADMIN').slice(0, 100),
    expiresAtMs: Date.now() + 60_000, // 60s max window for multi-chunk cloud deletes
  };
  try {
    return await fn();
  } finally {
    activeAdminDeleteDepth = Math.max(0, activeAdminDeleteDepth - 1);
    activeAdminDeleteContext = activeAdminDeleteDepth > 0 ? prevContext : null;
  }
}

export function getLedgerProtectionStatus(): {
  lockEnabled: boolean;
  protectedCollectionCount: number;
  protectedCollections: string[];
  recentManualDeletes: ExplicitAdminDeleteAuditEntry[];
} {
  const list = Array.from(PROTECTED_LEDGER_COLLECTIONS);
  return {
    lockEnabled: true,
    protectedCollectionCount: list.length,
    protectedCollections: list,
    recentManualDeletes: readAuditLog().slice(0, 10),
  };
}
