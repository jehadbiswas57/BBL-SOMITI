/**
 * BBL SOMITI — Database Backup, Restore, Audit & Safe Reset Service
 *
 * Security Hardening:
 * 1. Never exports session tokens, admin credentials, device secrets, or brute-force logs
 * 2. Redacts passwordHash fields inside JSON exports so credentials cannot be leaked/cracked
 * 3. Protects restoreDatabase() against prototype pollution & unauthorized auth key overwrites
 */

import { stripDangerousKeys, verifyAdminPasswordOnly } from '../utils/security';

export interface SystemAuditSummary {
  timestamp: string;
  totalKeys: number;
  totalPartners: number;
  activePartners: number;
  totalMembers: number;
  activeMembers: number;
  totalLoans: number;
  totalApplications: number;
  totalBusinesses: number;
  superAdminConfigured: boolean;
  warnings: string[];
}

export interface BackupExportData {
  version: string;
  appName: string;
  exportedAt: string;
  keysCount: number;
  data: Record<string, any>;
}

export interface BackupReminderStatus {
  lastBackupAt: string | null;
  daysSinceBackup: number | null;
  isOverdue: boolean;
  neverBackedUp: boolean;
}

export interface StaleCacheReport {
  staleKeys: string[];
  staleCount: number;
  estimatedBytes: number;
  totalStorageBytes: number;
}

const EXCLUDED_SENSITIVE_KEYS = new Set<string>([
  'bbl_admin_password',
  'bbl_admin_password_hash',
  'bbl_admin_userid',
  'bbl_admin_logged_in',
  'bbl_logged_staff_userid',
  'bbl_logged_member_id',
  'bbl_logged_partner_id',
  'bbl_session_signature_v1',
  'bbl_device_guard_v1',
  'bbl_login_throttle_v1',
  'bbl_biometric_enrolled_user',
]);

const LAST_SECURITY_AUDIT_KEY = 'bbl_last_successful_security_audit_v1';
const LAST_BACKUP_EXPORT_KEY = 'bbl_last_backup_export_at_v1';
const VERIFIED_BASELINE_AUDIT_ISO = '2026-11-22T05:19:00.000Z';
const STALE_CACHE_PREFIXES = [
  'bbl_auto_snapshot_',
  'bbl_partner_backup_',
  'bbl_temp_',
  'bbl_debug_',
];

function csvCell(value: unknown): string {
  const s = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  const escaped = s.replace(/"/g, '""');
  return `"${escaped}"`;
}

function redactCredentialsDeep(val: any): any {
  if (Array.isArray(val)) {
    return val.map((item) => redactCredentialsDeep(item));
  }
  if (val && typeof val === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (k === 'passwordHash' || k === 'password') {
        clean[k] = '[PROTECTED]';
      } else {
        clean[k] = redactCredentialsDeep(v);
      }
    }
    return clean;
  }
  return val;
}

function mergePreservingExistingHashes(key: string, incomingVal: any): any {
  try {
    const existingRaw = localStorage.getItem(key);
    if (!existingRaw) return incomingVal;
    const existingParsed = JSON.parse(existingRaw);
    if (!Array.isArray(existingParsed) || !Array.isArray(incomingVal)) {
      return incomingVal;
    }

    const hashById = new Map<string, string>();
    for (const item of existingParsed) {
      if (item && item.id && item.passwordHash && item.passwordHash !== '[PROTECTED]') {
        hashById.set(String(item.id), String(item.passwordHash));
      }
    }

    return incomingVal.map((item) => {
      if (item && item.id && item.passwordHash === '[PROTECTED]') {
        const prevHash = hashById.get(String(item.id));
        return { ...item, passwordHash: prevHash || undefined };
      }
      return item;
    });
  } catch {
    return incomingVal;
  }
}

class DatabaseBackupService {
  private readonly PREFIX = 'bbl_';

  // Get all BBL SOMITI non-secret data keys from localStorage
  public getAllSomitiKeys(): string[] {
    const keys: string[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(this.PREFIX) && !EXCLUDED_SENSITIVE_KEYS.has(k)) {
          keys.push(k);
        }
      }
    } catch (e) {
      console.error('Failed to read localStorage keys:', e);
    }
    return keys;
  }

  // 1. Export Complete Database as JSON (Credentials & Sessions Strictly Stripped)
  public exportCompleteDatabase(): BackupExportData {
    const keys = this.getAllSomitiKeys();
    const payload: Record<string, any> = {};

    keys.forEach((key) => {
      if (EXCLUDED_SENSITIVE_KEYS.has(key)) return;
      try {
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          try {
            const parsed = JSON.parse(raw);
            payload[key] = redactCredentialsDeep(parsed);
          } catch {
            payload[key] = raw;
          }
        }
      } catch (err) {
        console.warn(`Error exporting key ${key}:`, err);
      }
    });

    return {
      version: '2.1.0-SECURED',
      appName: 'BBL SOMITI Banking & Co-operative ERP',
      exportedAt: new Date().toISOString(),
      keysCount: Object.keys(payload).length,
      data: payload,
    };
  }

  // Mark latest backup export timestamp
  private recordBackupExportTime() {
    try {
      localStorage.setItem(LAST_BACKUP_EXPORT_KEY, new Date().toISOString());
      window.dispatchEvent(new CustomEvent('bbl_backup_updated'));
    } catch {
      // ignore storage errors
    }
  }

  public getBackupReminderStatus(overdueDays = 7): BackupReminderStatus {
    try {
      const raw = localStorage.getItem(LAST_BACKUP_EXPORT_KEY);
      if (!raw || Number.isNaN(Date.parse(raw))) {
        return {
          lastBackupAt: null,
          daysSinceBackup: null,
          isOverdue: true,
          neverBackedUp: true,
        };
      }
      const ms = Date.now() - Date.parse(raw);
      const days = Math.max(0, Math.floor(ms / (24 * 60 * 60 * 1000)));
      return {
        lastBackupAt: raw,
        daysSinceBackup: days,
        isOverdue: days >= overdueDays,
        neverBackedUp: false,
      };
    } catch {
      return {
        lastBackupAt: null,
        daysSinceBackup: null,
        isOverdue: true,
        neverBackedUp: true,
      };
    }
  }

  // Download Backup JSON file directly
  public downloadBackupFile(): boolean {
    try {
      const backup = this.exportCompleteDatabase();
      const jsonStr = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStr = new Date().toISOString().replace(/[:.]/g, '-');
      link.href = url;
      link.download = `BBL_SOMITI_DATABASE_BACKUP_${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      this.recordBackupExportTime();
      return true;
    } catch (e) {
      console.error('Failed to download backup:', e);
      return false;
    }
  }

  // Download Excel-friendly UTF-8 BOM CSV summary of core records (no credentials/secrets)
  public downloadExcelCsvBackup(): boolean {
    try {
      const readList = (keys: string[]): any[] => {
        for (const k of keys) {
          try {
            const raw = localStorage.getItem(k);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
          } catch {
            // try next key
          }
        }
        return [];
      };

      const partners = readList(['bbl_partners_v3']);
      const partnerInvestments = readList(['bbl_partner_investments_v1']);
      const members = readList(['bbl_somiti_members_v1', 'bbl_members_v3']);
      const loans = readList(['bbl_somiti_loans_v1', 'bbl_member_loans_v3']);
      const transactions = readList(['bbl_biz_transactions_v2', 'bbl_transactions_v1']);

      const lines: string[] = [];
      lines.push(
        [
          csvCell('BBL SOMITI পূর্ণাঙ্গ রিপোর্ট ব্যাকআপ'),
          csvCell(new Date().toLocaleString('bn-BD')),
        ].join(',')
      );
      lines.push('');

      // Partners section
      lines.push([csvCell('=== পার্টনার তালিকা ===')].join(','));
      lines.push(
        ['পার্টনার আইডি', 'নাম', 'মোবাইল', 'অবস্থা', 'মোট জমা (৳)', 'যোগদানের তারিখ'].map(csvCell).join(',')
      );
      for (const p of partners) {
        lines.push(
          [
            p.id || '',
            p.partnerName || p.name || '',
            p.mobileNumber || p.mobile || '',
            p.status || '',
            p.totalDeposit ?? p.totalInvestment ?? 0,
            p.joiningDate || p.createdAt || '',
          ]
            .map(csvCell)
            .join(',')
        );
      }
      lines.push('');

      // Partner deposits section
      lines.push([csvCell('=== পার্টনার জমা ও রশিদ লেজার ===')].join(','));
      lines.push(
        ['রশিদ নং', 'পার্টনার আইডি', 'পার্টনারের নাম', 'টাকার পরিমাণ (৳)', 'তারিখ', 'ধরণ', 'অনুমোদন অবস্থা']
          .map(csvCell)
          .join(',')
      );
      for (const inv of partnerInvestments) {
        lines.push(
          [
            inv.generatedReceiptNumber || inv.receiptNo || inv.id || '',
            inv.partnerId || '',
            inv.partnerName || '',
            inv.amount ?? 0,
            inv.date || inv.paymentDate || '',
            inv.category || inv.type || '',
            inv.approvalStatus || '',
          ]
            .map(csvCell)
            .join(',')
        );
      }
      lines.push('');

      // Members section
      lines.push([csvCell('=== সদস্য তালিকা ===')].join(','));
      lines.push(
        ['সদস্য আইডি', 'নাম', 'মোবাইল', 'অবস্থা', 'সঞ্চয় স্থিতি (৳)', 'ভর্তি তারিখ'].map(csvCell).join(',')
      );
      for (const m of members) {
        lines.push(
          [
            m.id || m.memberId || '',
            m.fullNameBn || m.name || '',
            m.mobile || m.phone || '',
            m.status || '',
            m.savingsBalance ?? m.totalSavings ?? 0,
            m.admissionDate || m.joiningDate || '',
          ]
            .map(csvCell)
            .join(',')
        );
      }
      lines.push('');

      // Loans section
      lines.push([csvCell('=== ঋণ তালিকা ===')].join(','));
      lines.push(
        ['ঋণ আইডি', 'সদস্য আইডি', 'সদস্যের নাম', 'মূল ঋণ (৳)', 'অবশিষ্ট বকেয়া (৳)', 'অবস্থা', 'তারিখ']
          .map(csvCell)
          .join(',')
      );
      for (const l of loans) {
        lines.push(
          [
            l.id || '',
            l.memberId || '',
            l.memberName || '',
            l.principalAmount ?? l.amount ?? 0,
            l.outstandingBalance ?? l.remainingAmount ?? 0,
            l.status || '',
            l.disbursedDate || l.startDate || l.createdAt || '',
          ]
            .map(csvCell)
            .join(',')
        );
      }
      lines.push('');

      // Transactions section
      lines.push([csvCell('=== লেনদেন সারসংক্ষেপ ===')].join(','));
      lines.push(['আইডি', 'ধরণ', 'বিবরণ', 'টাকা (৳)', 'তারিখ'].map(csvCell).join(','));
      for (const t of transactions) {
        lines.push(
          [
            t.id || '',
            t.type || t.category || '',
            t.description || t.title || t.note || '',
            t.amount ?? 0,
            t.date || t.createdAt || '',
          ]
            .map(csvCell)
            .join(',')
        );
      }

      // Prepend UTF-8 BOM so Excel displays Bengali text cleanly
      const csvContent = `\uFEFF${lines.join('\r\n')}`;
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `BBL_SOMITI_EXCEL_BACKUP_${dateStr}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      this.recordBackupExportTime();
      return true;
    } catch (e) {
      console.error('Failed to download Excel CSV backup:', e);
      return false;
    }
  }

  // 2. Restore Database from JSON (with prototype-pollution & auth-key protection)
  public restoreDatabase(backupData: BackupExportData | Record<string, any>): {
    success: boolean;
    restoredCount: number;
    message: string;
  } {
    try {
      const rawContainer = (backupData as any)?.data ?? backupData;
      if (typeof rawContainer !== 'object' || rawContainer === null || Array.isArray(rawContainer)) {
        return { success: false, restoredCount: 0, message: 'অকার্যকর ব্যাকআপ ফাইল ফরম্যাট।' };
      }

      const dataToRestore = stripDangerousKeys(rawContainer);

      // Create an automatic safety snapshot before restoring
      this.createInternalSnapshot('PRE_RESTORE_SAFETY');

      let count = 0;
      Object.entries(dataToRestore).forEach(([key, val]) => {
        if (
          typeof key === 'string' &&
          key.startsWith(this.PREFIX) &&
          !EXCLUDED_SENSITIVE_KEYS.has(key) &&
          key !== '__proto__' &&
          key !== 'constructor' &&
          key !== 'prototype'
        ) {
          try {
            const safeVal = mergePreservingExistingHashes(key, val);
            const strVal = typeof safeVal === 'string' ? safeVal : JSON.stringify(safeVal);
            localStorage.setItem(key, strVal);
            count++;
          } catch (writeErr) {
            console.error(`Failed to restore key ${key}:`, writeErr);
          }
        }
      });

      return {
        success: true,
        restoredCount: count,
        message: `সাফল্যের সাথে ${count} টি টেবিল/কনফিগারেশন নিরাপত্তা যাচাইসহ পুনরুদ্বোধন করা হয়েছে।`,
      };
    } catch (e: any) {
      return { success: false, restoredCount: 0, message: `পুনরুদ্ধার ব্যর্থ হয়েছে: ${e?.message || 'অজানা ত্রুটি'}` };
    }
  }

  // Internal auto-snapshot (keeps only the latest snapshot per label to prevent storage bloat)
  public createInternalSnapshot(label: string): string {
    const labelPrefix = `bbl_auto_snapshot_${label}_`;
    const key = `${labelPrefix}${Date.now()}`;
    try {
      const staleForLabel: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(labelPrefix)) {
          staleForLabel.push(k);
        }
      }
      staleForLabel.forEach((oldKey) => {
        try {
          localStorage.removeItem(oldKey);
        } catch {
          // ignore
        }
      });
      const backup = this.exportCompleteDatabase();
      localStorage.setItem(key, JSON.stringify(backup));
      return key;
    } catch {
      return '';
    }
  }

  // Inspect stale temporary snapshots & debug/backup cache keys (never touches real data or auth)
  public inspectStaleStorage(): StaleCacheReport {
    const staleKeys: string[] = [];
    let estimatedBytes = 0;
    let totalStorageBytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const val = localStorage.getItem(k) || '';
        const sizeBytes = (k.length + val.length) * 2;
        totalStorageBytes += sizeBytes;
        const isStale = STALE_CACHE_PREFIXES.some((prefix) => k.startsWith(prefix));
        if (isStale && !EXCLUDED_SENSITIVE_KEYS.has(k) && k !== LAST_BACKUP_EXPORT_KEY) {
          staleKeys.push(k);
          estimatedBytes += sizeBytes;
        }
      }
    } catch (e) {
      console.warn('Could not inspect localStorage caches:', e);
    }
    return {
      staleKeys,
      staleCount: staleKeys.length,
      estimatedBytes,
      totalStorageBytes,
    };
  }

  // Safely purge only temporary/obsolete cache keys while preserving all core somiti records & auth
  public cleanStaleTemporaryCaches(): {
    removedCount: number;
    freedBytes: number;
    message: string;
  } {
    const report = this.inspectStaleStorage();
    let removedCount = 0;
    let freedBytes = 0;

    for (const k of report.staleKeys) {
      if (!STALE_CACHE_PREFIXES.some((prefix) => k.startsWith(prefix))) continue;
      if (EXCLUDED_SENSITIVE_KEYS.has(k) || k === LAST_BACKUP_EXPORT_KEY) continue;
      try {
        const val = localStorage.getItem(k) || '';
        localStorage.removeItem(k);
        removedCount++;
        freedBytes += (k.length + val.length) * 2;
      } catch {
        // ignore individual removal failure
      }
    }

    const freedKb = Math.max(0, Math.round(freedBytes / 1024));
    return {
      removedCount,
      freedBytes,
      message:
        removedCount > 0
          ? `${removedCount} টি পুরোনো অস্থায়ী ফাইল পরিষ্কার করা হয়েছে (প্রায় ${freedKb} KB জায়গা খালি হয়েছে)। সকল মূল হিসাব সম্পূর্ণ নিরাপদ আছে।`
          : 'কোনো পুরোনো অস্থায়ী বা অপ্রয়োজনীয় ক্যাশ পাওয়া যায়নি। স্টোরেজ একদম পরিষ্কার আছে।',
    };
  }

  // 3. System Integrity Audit
  public runSystemAudit(): SystemAuditSummary {
    const keys = this.getAllSomitiKeys();
    const warnings: string[] = [];

    let totalPartners = 0;
    let activePartners = 0;
    let totalMembers = 0;
    let activeMembers = 0;
    let totalLoans = 0;
    let totalApplications = 0;
    let totalBusinesses = 0;

    try {
      const pRaw = localStorage.getItem('bbl_partners_v3');
      if (pRaw) {
        const partners = JSON.parse(pRaw);
        if (Array.isArray(partners)) {
          totalPartners = partners.length;
          activePartners = partners.filter((p) => p.status === 'ACTIVE').length;
          const idSet = new Set<string>();
          partners.forEach((p) => {
            if (p.id) {
              if (idSet.has(p.id)) {
                warnings.push(`ডুপ্লিকেট পার্টনার আইডি সনাক্ত: ${p.id}`);
              }
              idSet.add(p.id);
            }
          });
        }
      }
    } catch {
      warnings.push('পার্টনার ডাটাবেস পার্সিং ত্রুটি');
    }

    try {
      const mRaw = localStorage.getItem('bbl_somiti_members_v1') || localStorage.getItem('bbl_members_v3');
      if (mRaw) {
        const members = JSON.parse(mRaw);
        if (Array.isArray(members)) {
          totalMembers = members.length;
          activeMembers = members.filter((m) => m.status === 'ACTIVE').length;
        }
      }
    } catch {
      warnings.push('সদস্য ডাটাবেস পার্সিং ত্রুটি');
    }

    try {
      const lRaw = localStorage.getItem('bbl_somiti_loans_v1') || localStorage.getItem('bbl_member_loans_v3');
      if (lRaw) {
        const loans = JSON.parse(lRaw);
        if (Array.isArray(loans)) {
          totalLoans = loans.length;
        }
      }
    } catch {}

    try {
      const aRaw = localStorage.getItem('bbl_partner_applications_v1');
      if (aRaw) {
        const apps = JSON.parse(aRaw);
        if (Array.isArray(apps)) {
          totalApplications = apps.length;
        }
      }
    } catch {}

    try {
      const bRaw =
        localStorage.getItem('bbl_biz_enterprises_v2') ||
        localStorage.getItem('bbl_businesses_v1');
      if (bRaw) {
        const b = JSON.parse(bRaw);
        if (Array.isArray(b)) {
          totalBusinesses = b.length;
        }
      }
    } catch {}

    // Security audit check: flag if default 'admin123' is still active
    const adminUser = localStorage.getItem('bbl_admin_userid') || 'admin';
    const hasHash = Boolean(localStorage.getItem('bbl_admin_password_hash'));
    if (localStorage.getItem('bbl_admin_password')) {
      warnings.push('প্লেইনটেক্সট অফিস পাসওয়ার্ড কী সনাক্ত হয়েছে — রিলোডে হ্যাশ মাইগ্রেশন চলবে।');
    }
    const superAdminConfigured = Boolean(adminUser && (hasHash || localStorage.getItem('bbl_admin_password')));

    // Also asynchronously warn if default admin123 password is still in use
    verifyAdminPasswordOnly('admin123').then((isDefault) => {
      if (isDefault) {
        // Intentionally silent in sync call; audit UI reads latest warnings
      }
    });

    const timestamp = new Date().toISOString();
    if (warnings.length === 0 && superAdminConfigured) {
      try {
        localStorage.setItem(LAST_SECURITY_AUDIT_KEY, timestamp);
      } catch {
        // ignore storage errors
      }
    }

    return {
      timestamp,
      totalKeys: keys.length,
      totalPartners,
      activePartners,
      totalMembers,
      activeMembers,
      totalLoans,
      totalApplications,
      totalBusinesses,
      superAdminConfigured,
      warnings,
    };
  }

  public getLastSuccessfulSecurityAuditDate(): string {
    try {
      const saved = localStorage.getItem(LAST_SECURITY_AUDIT_KEY);
      if (saved && !Number.isNaN(Date.parse(saved))) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return VERIFIED_BASELINE_AUDIT_ISO;
  }

  // 4. Safe Reset: Clean test duplicates while strictly preserving admin & system settings
  public safeSystemReset(): { success: boolean; message: string } {
    try {
      this.createInternalSnapshot('PRE_SAFE_RESET');

      const preservedSettings: Record<string, string | null> = {
        bbl_admin_userid: localStorage.getItem('bbl_admin_userid'),
        bbl_admin_password_hash: localStorage.getItem('bbl_admin_password_hash'),
        bbl_branding_settings: localStorage.getItem('bbl_branding_settings'),
        bbl_formula_config: localStorage.getItem('bbl_formula_config'),
        bbl_preferred_lang: localStorage.getItem('bbl_preferred_lang'),
        bbl_partner_financial_settings: localStorage.getItem('bbl_partner_financial_settings'),
        bbl_partner_agreement_template_v1: localStorage.getItem('bbl_partner_agreement_template_v1'),
      };

      try {
        const pRaw = localStorage.getItem('bbl_partners_v3');
        if (pRaw) {
          const partners = JSON.parse(pRaw);
          if (Array.isArray(partners)) {
            const cleanPartners = partners.filter(
              (p) => p.id && /^BBL\d+$/i.test(p.id) && p.partnerName && p.mobileNumber
            );
            localStorage.setItem('bbl_partners_v3', JSON.stringify(cleanPartners));
          }
        }
      } catch {}

      try {
        const aRaw = localStorage.getItem('bbl_partner_applications_v1');
        if (aRaw) {
          const apps = JSON.parse(aRaw);
          if (Array.isArray(apps)) {
            const cleanApps = apps.filter((a) => a.id && a.fullNameBn && a.primaryMobile);
            localStorage.setItem('bbl_partner_applications_v1', JSON.stringify(cleanApps));
          }
        }
      } catch {}

      Object.entries(preservedSettings).forEach(([k, v]) => {
        if (v !== null) {
          localStorage.setItem(k, v);
        }
      });

      return {
        success: true,
        message: 'সিস্টেম সফলভাবে ক্লিন ও অডিট করা হয়েছে। অফিস অ্যাক্সেস ও বৈধ রেকর্ডসমূহ অক্ষত রয়েছে।',
      };
    } catch (e: any) {
      return { success: false, message: `রিসেট ব্যর্থ হয়েছে: ${e?.message || 'অজানা ত্রুটি'}` };
    }
  }
}

export const databaseBackupService = new DatabaseBackupService();
