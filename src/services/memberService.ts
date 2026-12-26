import {
  MemberRecord,
  MemberLoan,
  PaymentRequest,
  ProfileUpdateRequest,
  LoanRequest,
  OfficialReceipt,
  PaymentMethod,
  LoanScheduleInstallment,
  NomineeInfo,
  GuarantorInfo,
  MemberLoanVerificationReport,
  CreditPerformanceGrade,
  RepaymentFrequency,
  LoanDueDayRule,
  MemberAdmissionRequest,
} from '../types/member';
import { TransactionRecord } from '../types/dashboard';
import {
  calculateLoan,
  toBnNumber,
  getLocalTodayDateISO,
  computeFirstInstallmentDateFromDisbursement,
  getInstallmentDueDateForStep,
  getRuleTargetDay,
  getDueWindowLabelBn,
  formatLoanDurationLabelBn,
} from './loanCalculator';
import { broadcastNotificationEvent } from '../utils/notificationSound';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { cloudSyncService } from './cloudSyncService';
import {
  idbGetAllMembers,
  idbGetAllLoans,
  idbGetAllReceipts,
  persistMembersLocalAndIdb,
  persistLoansLocalAndIdb,
  persistReceiptsLocalAndIdb,
  mergeMemberImagesFromExisting,
  registerCloudEntityReader,
  markDocDeletedTombstones,
  unmarkDocDeletedTombstone,
  getDeletedDocTombstones,
  isValidImageValue,
} from '../utils/memberIdbStorage';
import {
  retireMemberReceiptNumber,
  retireMemberReceiptNumbers,
  isMemberReceiptNumberRetired,
  getMemberReceiptSerialFloor,
  getMemberReceiptCloudDocIds,
  purgeMatchingTransactionsAndApprovals,
  sanitizeCloudDocId,
} from '../utils/receiptDeletionRegistry';

export interface SomitiFundCheckSnapshot {
  availableFundBalance: number;
  totalFundBalance: number;
  partnerDeposits: number;
  partnerWithdrawals: number;
  memberInflows: number;
  loanDisbursed: number;
  generalExpenses: number;
  businessNetImpact: number;
}

let registeredSomitiFundProvider: (() => SomitiFundCheckSnapshot) | null = null;

export function registerSomitiFundProvider(provider: () => SomitiFundCheckSnapshot) {
  registeredSomitiFundProvider = provider;
}

// Storage keys
const STORAGE_MEMBERS = 'bbl_somiti_members_v1';
const STORAGE_LOANS = 'bbl_somiti_loans_v1';
const STORAGE_PAYMENT_REQUESTS = 'bbl_somiti_payment_requests_v1';
const STORAGE_PROFILE_REQUESTS = 'bbl_somiti_profile_requests_v1';
const STORAGE_LOAN_REQUESTS = 'bbl_somiti_loan_requests_v1';
const STORAGE_ADMISSION_REQUESTS = 'bbl_somiti_admission_requests_v1';
const STORAGE_RECEIPTS = 'bbl_somiti_receipts_v1';
const STORAGE_AUDIT_LOGS = 'bbl_somiti_member_audits_v1';

export interface MemberAuditLog {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  targetId: string;
  details: string;
}

/**
 * SHA-256 Secure Password Hash
 * Plaintext passwords are never stored or logged.
 */
export async function hashPassword(plainText: string): Promise<string> {
  const input = plainText + '_bbl_somiti_salt_secure_2026';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const enc = new TextEncoder();
      const data = enc.encode(input);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below if crypto.subtle is blocked in insecure context
  }
  // Deterministic 64-char hex fallback
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return (part1 + part2).repeat(4);
}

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

function toAsciiDigits(val: unknown): string {
  return String(val ?? '').replace(/[০-৯]/g, (ch) => BENGALI_DIGITS_MAP[ch] ?? ch);
}

// Memory cache with localStorage sync
class MemberRepository {
  private members: MemberRecord[] = [];
  private loans: MemberLoan[] = [];
  private paymentRequests: PaymentRequest[] = [];
  private profileRequests: ProfileUpdateRequest[] = [];
  private loanRequests: LoanRequest[] = [];
  private admissionRequests: MemberAdmissionRequest[] = [];
  private receipts: OfficialReceipt[] = [];
  private auditLogs: MemberAuditLog[] = [];
  private suppressMutationEmit = false;
  private hasCloudSynced = false;
  private recentActionLocks = new Map<string, number>();

  constructor() {
    registerCloudEntityReader('members', () => this.members);
    registerCloudEntityReader('loans', () => this.loans);
    registerCloudEntityReader('member_receipts', () => this.receipts);
    this.loadFromStorage(false);
    void this.hydrateFromIndexedDb();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.loadFromStorage(true);
      });
    }
  }

  private isDisbursementReceiptRecord(r: OfficialReceipt): boolean {
    const rNo = String(r.receiptNumber || '').trim();
    if (/^LV-\d+$/i.test(rNo)) return true;
    const isInst =
      Boolean(r.installmentNumber) ||
      Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
      Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
      Boolean(r.detailsNote?.includes('Installment'));
    if (isInst) return false;
    return Boolean(
      r.detailsNote?.includes('বিতরণ ভাউচার') ||
        r.detailsNote?.includes('Principal Disbursed') ||
        r.detailsNote?.includes('ঋণ বিতরণ') ||
        r.detailsNote?.includes('বিতরণ') ||
        r.detailsNote?.includes('Disbursed') ||
        r.detailsNote?.includes('Disbursement')
    );
  }

  private deduplicateReceiptsList(list: OfficialReceipt[]): { list: OfficialReceipt[]; changed: boolean } {
    if (!Array.isArray(list) || list.length === 0) {
      return { list: [], changed: false };
    }
    const scoreReceipt = (r: OfficialReceipt): number => {
      let score = 0;
      if (r.postedStatus !== 'REVERSED') score += 1000;
      const rNo = String(r.receiptNumber || '').trim();
      if (!/^RCP-.*-K\d+$/i.test(rNo)) score += 300;
      if (/^\d{1,7}$/.test(rNo) || /^LV-\d+$/i.test(rNo)) score += 100;
      if (r.metadataEdited) score += 120;
      if (Array.isArray(r.itemizedLines) && r.itemizedLines.length > 0) score += 50;
      if (r.paymentTime) score += 20;
      if (r.transactionReference) score += 15;
      if (r.detailsNote) score += Math.min(20, r.detailsNote.length);
      if (typeof r.previousInstallmentPaid === 'number') score += 10;
      if (r.authoritySignatureUrl || r.customerSignatureUrl) score += 25;
      return score;
    };

    const byKey = new Map<string, OfficialReceipt>();
    let changed = false;

    for (const raw of list) {
      if (!raw || (Number(raw.amount) || 0) <= 0 || raw.type === 'SAVINGS_DEPOSIT') {
        changed = true;
        continue;
      }
      const cleanNo = String(raw.receiptNumber || '').trim();
      if (raw.postedStatus === 'REVERSED') {
        if (cleanNo) retireMemberReceiptNumber(cleanNo, { skipEmit: true });
        changed = true;
        continue;
      }
      if (cleanNo && isMemberReceiptNumberRetired(cleanNo)) {
        changed = true;
        continue;
      }
      const key = cleanNo || String(raw.transactionId || (raw as any).id || '');
      if (!key) {
        changed = true;
        continue;
      }
      const normalized: OfficialReceipt = cleanNo && cleanNo !== raw.receiptNumber
        ? { ...raw, receiptNumber: cleanNo }
        : raw;

      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, normalized);
      } else {
        changed = true;
        if (scoreReceipt(normalized) > scoreReceipt(existing)) {
          byKey.set(key, normalized);
        }
      }
    }

    // Also guard against multiple installment receipts in the same YYYY-MM for monthly loans
    // AND strictly allow at most ONE Loan Disbursement Voucher per loan.
    const stage1 = Array.from(byKey.values());
    const loanById = new Map(this.loans.map((l) => [l.id, l]));
    const monthWinners = new Map<string, OfficialReceipt>();
    const disbWinners = new Map<string, OfficialReceipt>();
    const droppedDuplicateDisbNos: string[] = [];
    const out: OfficialReceipt[] = [];

    for (const r of stage1) {
      if (r.type === 'LOAN_INSTALLMENT' && this.isDisbursementReceiptRecord(r)) {
        const matchedLoan =
          (r.loanId && loanById.get(r.loanId)) ||
          this.loans.find(
            (l) =>
              l.memberId === r.memberId &&
              Math.abs((l.approvedAmount || 0) - (Number(r.amount) || 0)) < 1 &&
              (!l.disbursementDate || !r.paymentDate || l.disbursementDate === r.paymentDate)
          );
        const disbKey =
          matchedLoan?.id ||
          r.loanId ||
          `${r.memberId}|${Math.round(Number(r.amount) || 0)}|${String(r.paymentDate || '').trim()}`;
        const normalizedDisb =
          matchedLoan && !r.loanId ? { ...r, loanId: matchedLoan.id } : r;
        if (normalizedDisb !== r) changed = true;

        const existingDisb = disbWinners.get(disbKey);
        if (!existingDisb) {
          disbWinners.set(disbKey, normalizedDisb);
          out.push(normalizedDisb);
        } else {
          changed = true;
          const scoreDisb = (item: OfficialReceipt) =>
            scoreReceipt(item) + (/^LV-\d+$/i.test(String(item.receiptNumber || '').trim()) ? 250 : 0);
          if (scoreDisb(normalizedDisb) > scoreDisb(existingDisb)) {
            const dropNo = String(existingDisb.receiptNumber || '').trim();
            if (dropNo) droppedDuplicateDisbNos.push(dropNo);
            const idx = out.indexOf(existingDisb);
            if (idx >= 0) out[idx] = normalizedDisb;
            disbWinners.set(disbKey, normalizedDisb);
          } else {
            const dropNo = String(normalizedDisb.receiptNumber || '').trim();
            if (dropNo) droppedDuplicateDisbNos.push(dropNo);
          }
        }
        continue;
      }

      if (r.type !== 'LOAN_INSTALLMENT') {
        out.push(r);
        continue;
      }
      const mk = String(r.paymentDate || '').trim().slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(mk)) {
        out.push(r);
        continue;
      }
      const loan = r.loanId
        ? loanById.get(r.loanId)
        : this.loans.find((l) => l.memberId === r.memberId && (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'));
      if (loan?.repaymentFrequency === 'WEEKLY') {
        out.push(r);
        continue;
      }
      const groupKey = `${loan?.id || r.memberId}|${mk}`;
      const existingWinner = monthWinners.get(groupKey);
      if (!existingWinner) {
        monthWinners.set(groupKey, r);
        out.push(r);
      } else {
        changed = true;
        if (scoreReceipt(r) > scoreReceipt(existingWinner)) {
          const idx = out.indexOf(existingWinner);
          if (idx >= 0) out[idx] = r;
          monthWinners.set(groupKey, r);
        }
      }
    }

    if (droppedDuplicateDisbNos.length > 0 && typeof window !== 'undefined') {
      const winnerNos = new Set(out.map((r) => String(r.receiptNumber || '').trim()));
      const safeToRetire = droppedDuplicateDisbNos.filter((no) => no && !winnerNos.has(no));
      if (safeToRetire.length > 0) {
        retireMemberReceiptNumbers(safeToRetire, { skipEmit: true });
        markDocDeletedTombstones(
          'member_receipts',
          safeToRetire.map((no) => sanitizeCloudDocId(no, 'RCP'))
        );
      }
    }

    return { list: out, changed };
  }

  private async hydrateFromIndexedDb(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const [idbMembers, idbLoans, idbReceipts] = await Promise.all([
        idbGetAllMembers(),
        idbGetAllLoans(),
        idbGetAllReceipts(),
      ]);

      const deletedMembers = getDeletedDocTombstones('members');
      const deletedLoans = getDeletedDocTombstones('loans');
      const deletedReceipts = getDeletedDocTombstones('member_receipts');

      const hasCloudAdminHint = Boolean(localStorage.getItem('bbl_cloud_admin_uid_hint_v1'));
      const activeView = localStorage.getItem('bbl_active_view');
      const isPortalActive =
        activeView === 'MEMBER_PORTAL' ||
        activeView === 'PARTNER_PORTAL' ||
        this.isReadOnlyPortalContext() ||
        Boolean(cloudSyncService?.getState?.()?.userUid);
      const allowPreCloudIdbRestore = !this.hasCloudSynced && !hasCloudAdminHint && !isPortalActive;

      let membersUpdated = false;
      if (idbMembers.length > 0) {
        const cleanIdbMembers = idbMembers.filter((m) => m?.id && !deletedMembers.has(m.id));
        if (allowPreCloudIdbRestore && this.members.length === 0 && cleanIdbMembers.length > 0) {
          this.members = cleanIdbMembers;
          membersUpdated = true;
        } else if (this.members.length > 0) {
          const idbById = new Map(cleanIdbMembers.map((m) => [m.id, m]));
          this.members = this.members.map((cur) => {
            const idbItem = idbById.get(cur.id);
            if (!idbItem) return cur;
            const merged = mergeMemberImagesFromExisting(cur, idbItem);
            if (
              (!isValidImageValue(cur.photoUrl) && isValidImageValue(merged.photoUrl)) ||
              (!isValidImageValue(cur.nidFrontUrl) && isValidImageValue(merged.nidFrontUrl)) ||
              (!isValidImageValue(cur.nidBackUrl) && isValidImageValue(merged.nidBackUrl)) ||
              (!isValidImageValue(cur.agreementDocUrl) && isValidImageValue(merged.agreementDocUrl)) ||
              (merged.documents?.length || 0) !== (cur.documents?.length || 0)
            ) {
              membersUpdated = true;
            } else if (
              Array.isArray(merged.documents) &&
              Array.isArray(cur.documents) &&
              merged.documents.some((d, i) => d?.fileUrl !== cur.documents[i]?.fileUrl)
            ) {
              membersUpdated = true;
            }
            return merged;
          });
          // If localStorage had fewer members due to extreme quota truncation before cloud hydrated, recover missing non-deleted members
          if (allowPreCloudIdbRestore && cleanIdbMembers.length > this.members.length) {
            const curIds = new Set(this.members.map((m) => m.id));
            for (const idbItem of cleanIdbMembers) {
              if (!curIds.has(idbItem.id)) {
                this.members.push(idbItem);
                membersUpdated = true;
              }
            }
          }
        }
      }

      let loansUpdated = false;
      if (allowPreCloudIdbRestore && this.loans.length === 0 && idbLoans.length > 0) {
        const cleanIdbLoans = idbLoans.filter((l) => l?.id && !deletedLoans.has(l.id));
        if (cleanIdbLoans.length > 0) {
          this.loans = cleanIdbLoans;
          loansUpdated = true;
        }
      }

      let receiptsUpdated = false;
      if (allowPreCloudIdbRestore && this.receipts.length === 0 && idbReceipts.length > 0) {
        const cleanIdbReceipts = idbReceipts.filter((r) => {
          const rNo = String(r?.receiptNumber || '').trim();
          if (!rNo) return false;
          if (r.postedStatus === 'REVERSED') {
            retireMemberReceiptNumber(rNo, { skipEmit: true });
            return false;
          }
          if (isMemberReceiptNumberRetired(rNo)) return false;
          if (
            deletedReceipts.has(rNo) ||
            deletedReceipts.has(sanitizeCloudDocId(`RCP_${rNo}`, 'RCP'))
          ) {
            return false;
          }
          return true;
        });
        if (cleanIdbReceipts.length > 0) {
          this.receipts = this.deduplicateReceiptsList(cleanIdbReceipts).list;
          receiptsUpdated = true;
        }
      }

      if ((loansUpdated || receiptsUpdated) && !this.isReadOnlyPortalContext()) {
        const prevSuppress = this.suppressMutationEmit;
        this.suppressMutationEmit = true;
        try {
          this.reconcileLoansFromReceipts();
        } finally {
          this.suppressMutationEmit = prevSuppress;
        }
      }

      if (membersUpdated && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bbl_members_updated'));
      }
      if (loansUpdated && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bbl_loans_updated'));
      }
      if (receiptsUpdated && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      }
    } catch {
      // Non-fatal fallback
    }
  }

  private isMemberPortalSessionActive(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const activeView = localStorage.getItem('bbl_active_view');
      const isAdminLoggedIn = localStorage.getItem('bbl_admin_logged_in') === 'true';
      const hasLoggedMember = Boolean(localStorage.getItem('bbl_logged_member_id'));
      return activeView === 'MEMBER_PORTAL' || (hasLoggedMember && !isAdminLoggedIn);
    } catch {
      return false;
    }
  }

  private isReadOnlyPortalContext(): boolean {
    if (this.isMemberPortalSessionActive()) return true;
    if (typeof window === 'undefined') return false;
    try {
      const activeView = localStorage.getItem('bbl_active_view');
      const isAdminLoggedIn = localStorage.getItem('bbl_admin_logged_in') === 'true';
      const hasLoggedPartner = Boolean(localStorage.getItem('bbl_logged_partner_id'));
      if (activeView === 'PARTNER_PORTAL' || (hasLoggedPartner && !isAdminLoggedIn)) {
        return true;
      }
      const cloudState = typeof cloudSyncService?.getState === 'function' ? cloudSyncService.getState() : null;
      if (cloudState?.userUid && !cloudState.isCloudAdmin) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  private loadFromStorage(fromCloudSync = false) {
    const readOnlyPortal =
      this.isReadOnlyPortalContext() ||
      (fromCloudSync && !(typeof cloudSyncService?.getState === 'function' && cloudSyncService.getState().isCloudAdmin));
    const prevSuppress = this.suppressMutationEmit;
    if (fromCloudSync) {
      this.suppressMutationEmit = true;
      this.hasCloudSynced = true;
    }
    const prevMembersById = new Map(this.members.map((m) => [m.id, m]));

    const readArrayKey = <T>(key: string, fallback: T[]): T[] => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : fallback;
      } catch {
        return fallback;
      }
    };

    const rawMembers = readArrayKey<MemberRecord>(STORAGE_MEMBERS, []);
    this.members = rawMembers.map((m) =>
      m?.id ? mergeMemberImagesFromExisting(m, prevMembersById.get(m.id)) : m
    );
    this.loans = readArrayKey<MemberLoan>(STORAGE_LOANS, []);
    this.paymentRequests = readArrayKey<PaymentRequest>(STORAGE_PAYMENT_REQUESTS, []);
    this.profileRequests = readArrayKey<ProfileUpdateRequest>(STORAGE_PROFILE_REQUESTS, []);
    this.loanRequests = readArrayKey<LoanRequest>(STORAGE_LOAN_REQUESTS, []);
    this.admissionRequests = readArrayKey<MemberAdmissionRequest>(STORAGE_ADMISSION_REQUESTS, []);
    const rawReceipts = readArrayKey<OfficialReceipt>(STORAGE_RECEIPTS, []);
    const activeReceipts = rawReceipts.filter((r) => {
      const rNo = String(r?.receiptNumber || '').trim();
      if (r?.postedStatus === 'REVERSED') return false;
      if (rNo && isMemberReceiptNumberRetired(rNo)) return false;
      return true;
    });
    const dedupedOnLoad = this.deduplicateReceiptsList(activeReceipts);
    this.receipts = dedupedOnLoad.list;
    if (
      !readOnlyPortal &&
      !fromCloudSync &&
      (dedupedOnLoad.changed || activeReceipts.length !== rawReceipts.length)
    ) {
      persistReceiptsLocalAndIdb(STORAGE_RECEIPTS, this.receipts);
    }
    this.auditLogs = readArrayKey<MemberAuditLog>(STORAGE_AUDIT_LOGS, []);

    // HARD LEDGER GUARD: Never silently auto-delete member, loan, or receipt records on startup.
    const PURGE_RAFIQUL_FLAG = 'bbl_purge_rafiqul_permanent_v4';
    try {
      if (typeof window !== 'undefined' && localStorage.getItem(PURGE_RAFIQUL_FLAG) !== 'true') {
        localStorage.setItem(PURGE_RAFIQUL_FLAG, 'true');
      }
    } catch {}

    if (!readOnlyPortal) {
      try {
        // Auto-heal and sync existing member accounts with active 0.5% insurance settings
        this.syncAllMembersFeeSettings();
        // Sync all loan disbursement receipt dates strictly with the respective loan disbursement dates
        this.syncReceiptDatesWithLoans();
        // Ensure every posted installment receipt is reflected in loan schedule & paid count
        this.reconcileLoansFromReceipts();
      } finally {
        this.suppressMutationEmit = prevSuppress;
      }
    } else {
      try {
        // Keep Partner & Member views 100% aligned with Admin calculations in-memory without dirtying storage
        this.syncReceiptDatesWithLoans({ persist: false });
        this.reconcileLoansFromReceipts({ persist: false });
      } finally {
        this.suppressMutationEmit = prevSuppress;
      }
    }
  }

  /**
   * Deprecated demo seeder — kept as a no-op / clean-start guard so no fake savings or members ever appear.
   */
  public initDefaultMemberIfEmpty(): MemberRecord | undefined {
    return this.members[0];
  }

  public getSettingRates(): {
    insuranceRatePercent: number;
    admissionFeeDefault: number;
    initialSavingsRatePercent: number;
  } {
    try {
      const raw = localStorage.getItem('bbl_branding_settings');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          insuranceRatePercent: typeof parsed.insuranceRatePercent === 'number' ? parsed.insuranceRatePercent : 0.5,
          admissionFeeDefault: typeof parsed.admissionFeeDefault === 'number' ? parsed.admissionFeeDefault : 100,
          initialSavingsRatePercent: typeof parsed.initialSavingsRatePercent === 'number' ? parsed.initialSavingsRatePercent : 5.0,
        };
      }
    } catch {}
    return {
      insuranceRatePercent: 0.5,
      admissionFeeDefault: 100,
      initialSavingsRatePercent: 5.0,
    };
  }

  public syncAllMembersFeeSettings(
    settings?: {
      admissionFeeDefault?: number;
      insuranceRatePercent?: number;
      initialSavingsRatePercent?: number;
    },
    opts: { persist?: boolean } = { persist: true }
  ): boolean {
    const effective = settings || this.getSettingRates();
    const insuranceRate = effective.insuranceRatePercent ?? 0.5;
    let changed = false;

    this.members.forEach((m) => {
      const activeLoanAmt = m.activeLoanId ? this.loans.find((l) => l.id === m.activeLoanId)?.approvedAmount : 0;
      const loanAmount = m.requestedInitialLoanAmount || activeLoanAmt || 0;

      if (loanAmount > 0) {
        const expectedInsurance = Math.round(loanAmount * (insuranceRate / 100));
        if (m.insuranceFeeRequired !== expectedInsurance && !m.insuranceFeeWaived) {
          m.insuranceFeeRequired = expectedInsurance;
          changed = true;
        }
      }

      // Sync status
      if (m.insuranceFeeRequired > 0 && m.insuranceFeePaid >= m.insuranceFeeRequired) {
        if (m.insuranceStatus !== 'PAID') {
          m.insuranceStatus = 'PAID';
          changed = true;
        }
      } else if (m.insuranceStatus === 'PAID' && m.insuranceFeePaid < m.insuranceFeeRequired && !m.insuranceFeeWaived) {
        m.insuranceStatus = 'DUE';
        changed = true;
      }

      if (m.admissionFeeRequired > 0 && m.admissionFeePaid >= m.admissionFeeRequired) {
        if (m.admissionFeeStatus !== 'PAID') {
          m.admissionFeeStatus = 'PAID';
          changed = true;
        }
      }

      if (m.initialSavingsRequired > 0 && m.initialSavingsPaid >= m.initialSavingsRequired) {
        if (m.initialSavingsStatus !== 'PAID') {
          m.initialSavingsStatus = 'PAID';
          changed = true;
        }
      }
    });

    if (changed && opts.persist !== false) {
      this.saveMembers();
    }
    return changed;
  }

  /**
   * Syncs all loan disbursement receipts so their paymentDate strictly matches
   * the corresponding loan's disbursement date (e.g. 2026-07-08 instead of today's date).
   */
  public syncReceiptDatesWithLoans(opts: { persist?: boolean } = { persist: true }): boolean {
    let changed = false;
    this.receipts.forEach((r) => {
      // Find matching loan
      let loan = r.loanId ? this.loans.find((l) => l.id === r.loanId) : undefined;
      if (!loan && r.memberId) {
        loan = this.loans.find((l) => l.memberId === r.memberId && l.disbursementDate);
      }

      if (loan && loan.disbursementDate) {
        const isInstallmentReceipt =
          Boolean(r.installmentNumber) ||
          Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
          Boolean(r.detailsNote?.includes('Installment'));
        const isDisbursement =
          !isInstallmentReceipt &&
          (r.detailsNote?.includes('বিতরণ ভাউচার') ||
            r.detailsNote?.includes('Principal Disbursed') ||
            r.detailsNote?.includes('বিতরণ') ||
            r.detailsNote?.includes('Disbursed'));

        if (isDisbursement && !r.metadataEdited) {
          if (!r.loanId) r.loanId = loan.id;
          if (r.paymentDate !== loan.disbursementDate) {
            r.paymentDate = loan.disbursementDate;
            changed = true;
          }
        }
      }
    });

    if (changed && opts.persist !== false) {
      this.saveReceipts();
    }
    return changed;
  }

  /**
   * Bidirectional reconciliation across posted LOAN_INSTALLMENT receipts, loan schedule PAID rows,
   * recorded repaid totals, and member loan snapshots:
   * - Links legacy receipts without installmentNumber to schedule rows
   * - Backfills missing OfficialReceipt records when verified repaid totals / PAID schedule rows exceed active receipts
   * - Heals inflated or deflated installmentsPaidCount and excess unbacked PAID schedule rows
   * - Keeps running installment snapshot totals & member nextInstallment fields synchronized
   */
  public reconcileLoansFromReceipts(
    opts: { persist?: boolean } = { persist: true }
  ): { loansChanged: boolean; receiptsChanged: boolean; membersChanged: boolean } {
    let loansChanged = false;
    let receiptsChanged = false;
    let membersChanged = false;

    const dedupedCheck = this.deduplicateReceiptsList(this.receipts);
    if (dedupedCheck.changed) {
      this.receipts = dedupedCheck.list;
      receiptsChanged = true;
    }

    const activeLoanSetForMember = (memberId: string) =>
      this.loans.filter(
        (l) =>
          l.memberId === memberId &&
          (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
      ).length;

    // Ensure every Loan Disbursement Voucher uses a dedicated, unique LV-00X number
    // (one voucher per loan, never duplicating or sharing numeric installment numbers)
    const disbVouchers = this.receipts
      .filter((r) => r.type === 'LOAN_INSTALLMENT' && this.isDisbursementReceiptRecord(r))
      .sort((a, b) => (a.paymentDate || '').localeCompare(b.paymentDate || ''));
    const seenLvNums = new Set<string>();
    for (const v of disbVouchers) {
      if (!v.loanId) {
        const matched = this.loans.find(
          (l) =>
            l.memberId === v.memberId &&
            Math.abs((l.approvedAmount || 0) - (Number(v.amount) || 0)) < 1 &&
            (!l.disbursementDate || !v.paymentDate || l.disbursementDate === v.paymentDate)
        );
        if (matched) {
          v.loanId = matched.id;
          receiptsChanged = true;
        }
      }
      const rNo = String(v.receiptNumber || '').trim();
      const m = /^LV-(\d+)$/i.exec(rNo);
      const formatted = m ? `LV-${String(parseInt(m[1], 10)).padStart(3, '0')}` : '';
      if (!formatted || seenLvNums.has(formatted)) {
        const nextLv = this.getNextLoanVoucherNumber();
        seenLvNums.add(nextLv);
        v.receiptNumber = nextLv;
        receiptsChanged = true;
      } else {
        seenLvNums.add(formatted);
        if (rNo !== formatted) {
          v.receiptNumber = formatted;
          receiptsChanged = true;
        }
      }
    }

    for (const loan of this.loans) {
      if (
        loan.loanStatus !== 'ACTIVE' &&
        loan.loanStatus !== 'COMPLETED' &&
        loan.loanStatus !== 'OVERDUE'
      ) {
        continue;
      }

      if ((!loan.schedule || loan.schedule.length === 0) && Array.isArray((loan as any).installments) && (loan as any).installments.length > 0) {
        loan.schedule = (loan as any).installments;
        loansChanged = true;
      }

      const memberLoansCount = activeLoanSetForMember(loan.memberId);

      // Strictly chronological ascending order: paymentDate asc -> numeric receiptNumber asc -> installmentNumber asc
      const matchingReceipts = this.receipts
        .filter((r) => {
          if (r.postedStatus === 'REVERSED') return false;
          if (r.type !== 'LOAN_INSTALLMENT') return false;
          if (this.isDisbursementReceiptRecord(r)) return false;
          const belongs =
            r.loanId === loan.id ||
            (!r.loanId && memberLoansCount === 1 && r.memberId === loan.memberId);
          if (!belongs) return false;
          return this.getReceiptCategoryAmounts(r).installmentAmt > 0;
        })
        .sort((a, b) => {
          const da = a.paymentDate || '';
          const db = b.paymentDate || '';
          if (da !== db) return da.localeCompare(db);
          const rCmp = String(a.receiptNumber || '').localeCompare(String(b.receiptNumber || ''), undefined, { numeric: true });
          if (rCmp !== 0) return rCmp;
          return (a.installmentNumber || 9999) - (b.installmentNumber || 9999);
        });

      // Step 1: Strictly assign serial installmentNumber 1..N chronologically aligned with receipt dates
      matchingReceipts.forEach((r, idx) => {
        const serialNo = idx + 1;
        if (r.installmentNumber !== serialNo) {
          r.installmentNumber = serialNo;
          receiptsChanged = true;
        }
        if (!r.loanId) {
          r.loanId = loan.id;
          receiptsChanged = true;
        }
        if (r.detailsNote && /^\d+\s*নং\s*কিস্তি/.test(r.detailsNote.trim())) {
          const updatedNote = r.detailsNote.trim().replace(/^\d+\s*নং\s*কিস্তি/, `${serialNo} নং কিস্তি`);
          if (updatedNote !== r.detailsNote) {
            r.detailsNote = updatedNote;
            receiptsChanged = true;
          }
        }
      });

      // Step 2: Synchronize loan.schedule strictly 1-to-1 with chronological receipts (no phantom PAID rows, no synthetic RCP-K* creation)
      if (loan.schedule && loan.schedule.length > 0) {
        loan.schedule.sort((a, b) => a.installmentNumber - b.installmentNumber);
        for (let idx = 0; idx < loan.schedule.length; idx++) {
          const row = loan.schedule[idx];
          const r = matchingReceipts[idx];
          if (r) {
            const amt = this.getReceiptCategoryAmounts(r).installmentAmt;
            if (row.status !== 'PAID' || (row.paidAmount || 0) !== amt || row.paidDate !== r.paymentDate) {
              row.status = 'PAID';
              row.paidAmount = amt;
              row.paidDate = r.paymentDate;
              loansChanged = true;
            }
          } else if (row.status !== 'PENDING' || (row.paidAmount || 0) > 0 || row.paidDate) {
            row.status = 'PENDING';
            row.paidAmount = 0;
            row.paidDate = undefined;
            loansChanged = true;
          }
        }
      }

      const sumInstFromReceipts = matchingReceipts.reduce(
        (s, r) => s + this.getReceiptCategoryAmounts(r).installmentAmt,
        0
      );
      const recordedRepaid = Math.round((loan.totalPrincipalRepaid || 0) + (loan.totalProfitRepaid || 0));
      const targetPaidCount = matchingReceipts.length;

      if ((loan.installmentsPaidCount || 0) !== targetPaidCount) {
        loan.installmentsPaidCount = targetPaidCount;
        loansChanged = true;
      }

      // Step 3: Synchronize loan repaid balances strictly from deduplicated active receipts
      if (Math.abs(sumInstFromReceipts - recordedRepaid) > 1) {
        const principalRatio =
          loan.totalPayableAmount > 0 ? loan.approvedAmount / loan.totalPayableAmount : 1;
        const newPrincipalRepaid = Math.min(
          loan.approvedAmount,
          Math.round(sumInstFromReceipts * principalRatio)
        );
        const newProfitRepaid = Math.max(0, sumInstFromReceipts - newPrincipalRepaid);
        loan.totalPrincipalRepaid = newPrincipalRepaid;
        loan.totalProfitRepaid = newProfitRepaid;
        loan.outstandingPrincipal = Math.max(0, loan.approvedAmount - newPrincipalRepaid);
        loan.outstandingTotal = Math.max(0, (loan.totalPayableAmount || 0) - sumInstFromReceipts);
        if (loan.outstandingTotal <= 0) {
          loan.outstandingTotal = 0;
          loan.outstandingPrincipal = 0;
          loan.loanStatus = 'COMPLETED';
          loan.nextInstallmentDueDate = undefined;
        } else if (loan.loanStatus === 'COMPLETED') {
          loan.loanStatus = 'ACTIVE';
        }
        loansChanged = true;
      }

      // Step 4: Synchronize chronological running installment totals across active loan receipts
      let runningInstPaid = 0;
      for (const r of matchingReceipts) {
        const cats = this.getReceiptCategoryAmounts(r);
        const currInst = cats.installmentAmt;
        const expectedPrev = runningInstPaid;
        const expectedAfter = runningInstPaid + currInst;
        const expectedRem = Math.max(0, (loan.totalPayableAmount || 0) - expectedAfter);

        if (
          r.previousInstallmentPaid !== expectedPrev ||
          r.currentInstallmentPaid !== currInst ||
          r.totalInstallmentPaidAfter !== expectedAfter ||
          r.remainingLoanDueAfter !== expectedRem
        ) {
          r.previousInstallmentPaid = expectedPrev;
          r.currentInstallmentPaid = currInst;
          r.totalInstallmentPaidAfter = expectedAfter;
          r.remainingLoanDueAfter = expectedRem;
          if (
            cats.savingsAmt === 0 &&
            cats.dpsAmt === 0 &&
            cats.admissionAmt === 0 &&
            cats.insuranceAmt === 0
          ) {
            r.previousDeposit = expectedPrev;
            r.totalDepositAfter = expectedAfter;
          }
          receiptsChanged = true;
        }
        if (Array.isArray(r.itemizedLines) && r.itemizedLines.length > 0) {
          for (const line of r.itemizedLines) {
            const lbl = String(line?.label || '');
            if ((lbl.includes('কিস্তি') || lbl.toLowerCase().includes('installment')) && line.totalAfter !== expectedAfter) {
              line.totalAfter = expectedAfter;
              receiptsChanged = true;
            }
          }
        }
        runningInstPaid = expectedAfter;
      }

      // Step 5: Keep nextInstallmentDueDate and member snapshot consistent
      const totalRepaidNow = (loan.totalPrincipalRepaid || 0) + (loan.totalProfitRepaid || 0);
      const expectedOutstandingTotal = Math.max(0, (loan.totalPayableAmount || 0) - totalRepaidNow);
      if (Math.abs((loan.outstandingTotal || 0) - expectedOutstandingTotal) > 1) {
        loan.outstandingTotal = expectedOutstandingTotal;
        loansChanged = true;
      }
      if (loan.outstandingTotal > 0 && loan.loanStatus === 'COMPLETED') {
        loan.loanStatus = 'ACTIVE';
        loansChanged = true;
      }
      if (loan.schedule && loan.schedule.length > 0 && loan.outstandingTotal > 0) {
        const nextPending = loan.schedule.find((s) => s.status !== 'PAID');
        if (nextPending && loan.nextInstallmentDueDate !== nextPending.dueDate) {
          loan.nextInstallmentDueDate = nextPending.dueDate;
          loansChanged = true;
        }
      }

      const member = this.getMemberById(loan.memberId);
      if (member) {
        const allMemLoans = this.getLoansByMemberId(member.id).filter(
          (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
        );
        const sumPrin = allMemLoans.reduce((s, l) => s + (l.totalPrincipalRepaid || 0), 0);
        const sumProf = allMemLoans.reduce((s, l) => s + (l.totalProfitRepaid || 0), 0);
        const sumOut = allMemLoans
          .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
          .reduce((s, l) => s + (l.outstandingPrincipal || 0), 0);
        if (
          member.totalLoanPrincipalPaid !== sumPrin ||
          member.totalLoanProfitPaid !== sumProf ||
          member.currentLoanOutstanding !== sumOut
        ) {
          member.totalLoanPrincipalPaid = sumPrin;
          member.totalLoanProfitPaid = sumProf;
          member.currentLoanOutstanding = sumOut;
          membersChanged = true;
        }
        if (
          (member.activeLoanId === loan.id || (!member.activeLoanId && loan.loanStatus === 'ACTIVE')) &&
          loan.loanStatus !== 'COMPLETED'
        ) {
          const nextPending = loan.schedule?.find((s) => s.status !== 'PAID');
          const expectedNextDate = loan.nextInstallmentDueDate || nextPending?.dueDate;
          const expectedNextAmt =
            nextPending?.totalAmount || loan.regularInstallmentAmount || loan.monthlyInstallmentAmount || 0;
          if (expectedNextDate && member.nextInstallmentDate !== expectedNextDate) {
            member.nextInstallmentDate = expectedNextDate;
            membersChanged = true;
          }
          if (expectedNextAmt > 0 && member.nextInstallmentAmount !== expectedNextAmt) {
            member.nextInstallmentAmount = expectedNextAmt;
            membersChanged = true;
          }
        }
        const expectedSavBal = Math.max(
          0,
          (member.totalSavingsDeposits || 0) - (member.totalSavingsWithdrawals || 0)
        );
        if ((member.currentSavingsBalance || 0) !== expectedSavBal) {
          member.currentSavingsBalance = expectedSavBal;
          membersChanged = true;
        }
      }
    }

    if (opts.persist !== false) {
      if (loansChanged) this.saveLoans();
      if (receiptsChanged) this.saveReceipts();
      if (membersChanged) this.saveMembers();
    }
    return { loansChanged, receiptsChanged, membersChanged };
  }

  public reconcileAfterCloudSync(): { changedKeys: string[]; affectedDomains: string[] } {
    if (this.isReadOnlyPortalContext()) {
      return { changedKeys: [], affectedDomains: [] };
    }
    this.loadFromStorage(true);
    const feeChanged = this.syncAllMembersFeeSettings(undefined, { persist: true });
    const datesChanged = this.syncReceiptDatesWithLoans({ persist: true });
    const res = this.reconcileLoansFromReceipts({ persist: true });
    const changedKeys: string[] = [];
    const affectedDomains: string[] = [];
    if (res.loansChanged) {
      changedKeys.push(STORAGE_LOANS);
      affectedDomains.push('loans');
    }
    if (res.receiptsChanged || datesChanged) {
      changedKeys.push(STORAGE_RECEIPTS);
      affectedDomains.push('member_receipts');
    }
    if (res.membersChanged || feeChanged) {
      changedKeys.push(STORAGE_MEMBERS);
      affectedDomains.push('members');
    }
    return { changedKeys, affectedDomains };
  }

  /**
   * Authoritative per-member totals required across Member & Admin logins:
   * - এ পর্যন্ত মোট কিস্তি জমা (totalInstallmentsPaid)
   * - এখনো মোট বাকি (remainingLoanTotal — full remaining payable across active/overdue loans)
   * - এ পর্যন্ত মোট সঞ্চয় জমা (totalSavingsDeposits)
   * - এ পর্যন্ত মোট সঞ্চয় উত্তোলন (totalSavingsWithdrawals)
   * - বর্তমান নিট সঞ্চয় স্থিতি (currentSavingsBalance)
   */
  public getMemberFinancialTotals(memberId: string): {
    totalInstallmentsPaid: number;
    remainingLoanTotal: number;
    remainingLoanPrincipal: number;
    totalSavingsDeposits: number;
    totalSavingsWithdrawals: number;
    currentSavingsBalance: number;
    paidInstallmentsCount: number;
    totalInstallmentsCount: number;
  } {
    const member = this.getMemberById(memberId);
    const memberLoans = this.getLoansByMemberId(memberId).filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
    );
    const activeLoans = memberLoans.filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE'
    );

    const fromLoansPaid = memberLoans.reduce(
      (s, l) => s + (l.totalPrincipalRepaid || 0) + (l.totalProfitRepaid || 0),
      0
    );
    const fromMemberPaid =
      (member?.totalLoanPrincipalPaid || 0) + (member?.totalLoanProfitPaid || 0);
    const totalInstallmentsPaid = memberLoans.length > 0 ? fromLoansPaid : fromMemberPaid;

    const remainingLoanTotal = activeLoans.reduce(
      (s, l) => s + (l.outstandingTotal || 0),
      0
    );
    const remainingLoanPrincipal = activeLoans.reduce(
      (s, l) => s + (l.outstandingPrincipal || 0),
      0
    );

    const focusLoan =
      (member?.activeLoanId ? memberLoans.find((l) => l.id === member.activeLoanId) : undefined) ||
      activeLoans[0] ||
      memberLoans[0];

    const paidInstallmentsCount = focusLoan ? focusLoan.installmentsPaidCount || 0 : 0;
    const totalInstallmentsCount = focusLoan
      ? focusLoan.totalInstallments || focusLoan.installmentCount || focusLoan.schedule?.length || 0
      : 0;

    const totalSavingsDeposits = member?.totalSavingsDeposits || 0;
    const totalSavingsWithdrawals = member?.totalSavingsWithdrawals || 0;
    const currentSavingsBalance = Math.max(0, totalSavingsDeposits - totalSavingsWithdrawals);

    return {
      totalInstallmentsPaid,
      remainingLoanTotal,
      remainingLoanPrincipal,
      totalSavingsDeposits,
      totalSavingsWithdrawals,
      currentSavingsBalance,
      paidInstallmentsCount,
      totalInstallmentsCount,
    };
  }

  /**
   * Records a member savings withdrawal directly (updates member savings balance & totals, no receipt issued).
   */
  public recordSavingsWithdrawal(params: {
    memberId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    date?: string;
    reason?: string;
    actor: string;
  }): { success: boolean; message: string; transaction?: TransactionRecord } {
    const member = this.getMemberById(params.memberId);
    if (!member) {
      return { success: false, message: 'সদস্য খুঁজে পাওয়া যায়নি।' };
    }
    const amt = Math.round(Number(params.amount) || 0);
    if (amt <= 0) {
      return { success: false, message: 'উত্তোলনের পরিমাণ ০ টাকার বেশি হতে হবে।' };
    }
    const currentBal = Math.max(
      0,
      (member.totalSavingsDeposits || 0) - (member.totalSavingsWithdrawals || 0)
    );
    if (amt > currentBal) {
      return {
        success: false,
        message: `পর্যাপ্ত সঞ্চয় স্থিতি নেই! বর্তমান সঞ্চয় স্থিতি: ৳ ${currentBal.toLocaleString()}`,
      };
    }

    const effectiveDate = params.date?.trim() || getLocalTodayDateISO();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const trxId = `TRX-WTH-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    member.totalSavingsWithdrawals = (member.totalSavingsWithdrawals || 0) + amt;
    member.currentSavingsBalance = Math.max(
      0,
      (member.totalSavingsDeposits || 0) - member.totalSavingsWithdrawals
    );
    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    const trx: TransactionRecord = {
      id: trxId,
      date: effectiveDate,
      timestamp: timeStr,
      referenceType: 'SAVINGS',
      referenceId: member.id,
      referenceName: `${member.fullNameBn} (${member.id})`,
      transactionType: `সদস্য সঞ্চয় উত্তোলন${params.reason ? ` (${params.reason})` : ''}`,
      amount: amt,
      paymentMethod: params.paymentMethod,
      debitAccount: '2001-Member Savings Liability',
      creditAccount:
        params.paymentMethod === 'CASH'
          ? '1001-Cash in Hand'
          : params.paymentMethod === 'BANK'
          ? '1002-Bank Account'
          : '1004-Mobile Financial Services (MFS)',
      approvalStatus: 'POSTED',
      approvedBy: params.actor,
      postedBy: `${params.actor} (সঞ্চয় উত্তোলন)`,
      auditTrail: `Savings withdrawal of ৳${amt} for member ${member.id} approved by ${params.actor}. Reason: ${params.reason || 'সদস্যের চাহিদা'}`,
    };

    this.logAudit(
      params.actor,
      'সদস্য সঞ্চয় উত্তোলন',
      member.id,
      `৳ ${amt.toLocaleString()} সঞ্চয় উত্তোলন সম্পন্ন (পূর্ব স্থিতি: ৳${currentBal.toLocaleString()} → নতুন স্থিতি: ৳${member.currentSavingsBalance.toLocaleString()})`
    );

    return {
      success: true,
      message: `৳ ${amt.toLocaleString()} সঞ্চয় উত্তোলন সফলভাবে সম্পন্ন হয়েছে। বর্তমান সঞ্চয় স্থিতি: ৳ ${member.currentSavingsBalance.toLocaleString()}।`,
      transaction: trx,
    };
  }

  private saveMembers() {
    persistMembersLocalAndIdb(STORAGE_MEMBERS, this.members);
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_MEMBERS);
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_members_updated'));
      } catch {}
    }
  }

  private saveLoans() {
    persistLoansLocalAndIdb(STORAGE_LOANS, this.loans);
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_LOANS);
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_loans_updated'));
      } catch {}
    }
  }

  private savePaymentRequests() {
    try {
      localStorage.setItem(STORAGE_PAYMENT_REQUESTS, JSON.stringify(this.paymentRequests));
    } catch {}
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_PAYMENT_REQUESTS);
  }

  private saveProfileRequests() {
    try {
      localStorage.setItem(STORAGE_PROFILE_REQUESTS, JSON.stringify(this.profileRequests));
    } catch {}
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_PROFILE_REQUESTS);
  }

  private saveLoanRequests() {
    try {
      localStorage.setItem(STORAGE_LOAN_REQUESTS, JSON.stringify(this.loanRequests));
    } catch {}
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_LOAN_REQUESTS);
  }

  private saveAdmissionRequests() {
    try {
      localStorage.setItem(STORAGE_ADMISSION_REQUESTS, JSON.stringify(this.admissionRequests));
    } catch {}
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_ADMISSION_REQUESTS);
  }

  private saveReceipts() {
    const deduped = this.deduplicateReceiptsList(this.receipts);
    this.receipts = deduped.list;
    persistReceiptsLocalAndIdb(STORAGE_RECEIPTS, this.receipts);
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_RECEIPTS);
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      } catch {}
    }
  }

  private saveAuditLogs() {
    try {
      localStorage.setItem(STORAGE_AUDIT_LOGS, JSON.stringify(this.auditLogs.slice(0, 300)));
    } catch {}
    if (!this.suppressMutationEmit) emitLocalStorageMutation(STORAGE_AUDIT_LOGS);
  }

  public logAudit(actor: string, action: string, targetId: string, details: string) {
    const entry: MemberAuditLog = {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 899 + 100)}`,
      timestamp: new Date().toLocaleString('bn-BD', { hour12: true }),
      actor,
      action,
      targetId,
      details,
    };
    this.auditLogs.unshift(entry);
    this.saveAuditLogs();
  }

  public getAuditLogs(): MemberAuditLog[] {
    return [...this.auditLogs];
  }

  // Member CRUD
  public getAllMembers(): MemberRecord[] {
    return [...this.members];
  }

  private isSameMemberId(a?: string | null, b?: string | null): boolean {
    if (!a || !b) return false;
    if (a === b) return true;
    const norm = (val: string) =>
      String(val)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .toUpperCase();
    return norm(a) === norm(b);
  }

  public getMemberById(id: string): MemberRecord | undefined {
    if (!id) return undefined;
    return this.members.find((m) => m.id === id) || this.members.find((m) => this.isSameMemberId(m.id, id));
  }

  private normalizePhoneVariants(raw?: string | null): string[] {
    const cleaned = toAsciiDigits(raw || '').trim().replace(/[\s\-()]/g, '');
    if (!cleaned) return [];
    const variants = new Set<string>([cleaned]);
    if (cleaned.startsWith('+8801') && cleaned.length === 14) {
      variants.add(`0${cleaned.slice(4)}`);
      variants.add(cleaned.slice(1));
    } else if (cleaned.startsWith('8801') && cleaned.length === 13) {
      variants.add(`0${cleaned.slice(3)}`);
      variants.add(`+${cleaned}`);
    } else if (cleaned.startsWith('01') && cleaned.length === 11) {
      variants.add(`88${cleaned}`);
      variants.add(`+88${cleaned}`);
    } else if (cleaned.startsWith('1') && cleaned.length === 10) {
      variants.add(`0${cleaned}`);
      variants.add(`880${cleaned}`);
      variants.add(`+880${cleaned}`);
    }
    return Array.from(variants);
  }

  public getMemberByUserId(userId: string): MemberRecord | undefined {
    if (!userId) return undefined;
    const clean = toAsciiDigits(userId).trim().toLowerCase();
    if (!clean) return undefined;

    const byUserId = this.members.find((m) => m?.userId && String(m.userId).trim().toLowerCase() === clean);
    if (byUserId) return byUserId;

    const byId = this.members.find((m) => m?.id && String(m.id).trim().toLowerCase() === clean);
    if (byId) return byId;

    const byEmail = this.members.find(
      (m) => m?.linkedGoogleEmail && String(m.linkedGoogleEmail).trim().toLowerCase() === clean
    );
    if (byEmail) return byEmail;

    const phoneVariants = new Set(this.normalizePhoneVariants(userId));
    if (phoneVariants.size > 0) {
      const byPhone = this.members.find(
        (m) => m?.mobileNumber && this.normalizePhoneVariants(m.mobileNumber).some((v) => phoneVariants.has(v))
      );
      if (byPhone) return byPhone;
    }

    return undefined;
  }

  public createMember(memberData: Omit<MemberRecord, 'id' | 'createdAt' | 'updatedAt'>, actor: string): MemberRecord {
    // Generate next unique Member ID safely without colliding with existing members, orphaned receipts, loans, or transactions
    let maxNum = 0;
    const scanId = (rawId?: string) => {
      if (!rawId) return;
      const match = /^BBL-(\d+)$/i.exec(String(rawId).trim());
      if (match) {
        maxNum = Math.max(maxNum, parseInt(match[1], 10));
      }
    };

    this.members.forEach((m) => scanId(m.id));
    this.loans.forEach((l) => scanId(l.memberId));
    this.receipts.forEach((r) => scanId(r.memberId));
    this.paymentRequests.forEach((p) => scanId(p.memberId));
    this.profileRequests.forEach((pr) => scanId(pr.memberId));
    this.loanRequests.forEach((lr) => scanId(lr.memberId));
    this.auditLogs.forEach((a) => scanId(a.targetId));
    try {
      if (typeof window !== 'undefined') {
        const rawTrx = localStorage.getItem('bbl_transactions_v1');
        if (rawTrx) {
          const parsed = JSON.parse(rawTrx);
          if (Array.isArray(parsed)) {
            parsed.forEach((t: any) => scanId(t?.referenceId));
          }
        }
      }
    } catch {}

    const id = `BBL-${String(maxNum + 1).padStart(3, '0')}`;

    const initialSavingsDep = Number(memberData.totalSavingsDeposits ?? memberData.initialSavingsPaid ?? 0) || 0;
    const initialSavingsWith = Number(memberData.totalSavingsWithdrawals ?? 0) || 0;

    const newMember: MemberRecord = {
      ...memberData,
      id,
      totalLoansTakenCount: 0,
      totalLoanDisbursedAmount: 0,
      totalLoanPrincipalPaid: 0,
      totalLoanProfitPaid: 0,
      currentLoanOutstanding: 0,
      totalSavingsDeposits: initialSavingsDep,
      totalSavingsWithdrawals: initialSavingsWith,
      currentSavingsBalance: Math.max(0, initialSavingsDep - initialSavingsWith),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    unmarkDocDeletedTombstone('members', id);
    this.members.unshift(newMember);
    this.saveMembers();

    this.logAudit(actor, 'সদস্য অন্তর্ভুক্তি', id, `${newMember.fullNameBn} (${id}) নতুন সদস্য হিসেবে নিবন্ধিত`);
    return newMember;
  }

  public updateMember(id: string, updates: Partial<MemberRecord>, actor: string): MemberRecord | null {
    if (this.isMemberPortalSessionActive()) {
      this.logAudit(actor || id, 'সদস্য পোর্টাল এডিট ব্লকড', id, 'সদস্য আইডি থেকে সরাসরি তথ্য পরিবর্তনের চেষ্টা নিরাপত্তার স্বার্থে বাতিল করা হয়েছে');
      return null;
    }
    const idx = this.members.findIndex((m) => m.id === id);
    if (idx === -1) return null;

    const existing = this.members[idx];
    const updated: MemberRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    this.members[idx] = updated;
    this.saveMembers();

    if (
      updates.mobileNumber !== undefined ||
      updates.linkedGoogleEmail !== undefined ||
      updates.userId !== undefined
    ) {
      void cloudSyncService.syncMemberUserIdChange(updated, existing.userId);
    }

    this.logAudit(actor, 'সদস্য তথ্য আপডেট', id, `${updated.fullNameBn}-এর প্রোফাইল তথ্য পরিবর্তন করা হয়েছে`);
    return updated;
  }

  /**
   * Super Admin cascading Member ID update (e.g. BBL-001 -> BBL-012)
   * Updates all linked loans, receipts, requests, audit logs, transactions, notices, tombstones, and portal directory.
   */
  public updateMemberId(
    currentId: string,
    newId: string,
    actor: string,
    reason: string
  ): { success: boolean; message: string; newId?: string } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য পোর্টাল থেকে সদস্য আইডি পরিবর্তন অনুমোদিত নয়।' };
    }
    const cleanNewId = newId.trim().toUpperCase();
    if (!cleanNewId || cleanNewId.length < 3 || /\s/.test(cleanNewId)) {
      return {
        success: false,
        message: 'নতুন সদস্য আইডি কমপক্ষে ৩ অক্ষরের হতে হবে এবং কোনো স্পেস থাকা যাবে না।',
      };
    }

    const member = this.members.find((m) => m.id === currentId);
    if (!member) {
      return { success: false, message: 'সদস্য রেকর্ড খুঁজে পাওয়া যায়নি।' };
    }
    if (member.id === cleanNewId) {
      return { success: true, newId: cleanNewId, message: `সদস্য আইডি ইতিমধ্যেই "${cleanNewId}" রয়েছে।` };
    }

    const conflict = this.members.find(
      (m) =>
        m.id !== currentId &&
        (m.id.toUpperCase() === cleanNewId || (m.userId && m.userId.toUpperCase() === cleanNewId))
    );
    if (conflict) {
      return {
        success: false,
        message: `সদস্য আইডি "${cleanNewId}" ইতিমধ্যেই (${conflict.fullNameBn}) এর জন্য ব্যবহৃত হচ্ছে। ভিন্ন আইডি দিন।`,
      };
    }

    const oldId = member.id;
    member.id = cleanNewId;
    member.updatedAt = new Date().toISOString();

    this.loans.forEach((l) => {
      if (l.memberId === oldId) l.memberId = cleanNewId;
    });
    this.receipts.forEach((r) => {
      if (r.memberId === oldId) r.memberId = cleanNewId;
    });
    this.paymentRequests.forEach((p) => {
      if (p.memberId === oldId) p.memberId = cleanNewId;
    });
    this.profileRequests.forEach((pr) => {
      if (pr.memberId === oldId) pr.memberId = cleanNewId;
    });
    this.loanRequests.forEach((lr) => {
      if (lr.memberId === oldId) lr.memberId = cleanNewId;
    });
    this.auditLogs.forEach((a) => {
      if (a.targetId === oldId) a.targetId = cleanNewId;
    });

    const cascadeStorageKey = (storageKey: string, matcher: (item: any) => boolean, updater: (item: any) => any) => {
      try {
        if (typeof window === 'undefined') return false;
        const raw = localStorage.getItem(storageKey);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return false;
        let touched = false;
        const next = parsed.map((item) => {
          if (matcher(item)) {
            touched = true;
            return updater(item);
          }
          return item;
        });
        if (touched) {
          localStorage.setItem(storageKey, JSON.stringify(next));
          emitLocalStorageMutation(storageKey);
        }
        return touched;
      } catch {
        return false;
      }
    };

    const memberTrxTypes = new Set(['MEMBER', 'LOAN', 'SAVINGS', 'ADMISSION', 'INSURANCE', 'DPS']);
    const trxChanged = cascadeStorageKey(
      'bbl_transactions_v1',
      (t) => memberTrxTypes.has(String(t?.referenceType || '')) && t?.referenceId === oldId,
      (t) => ({ ...t, referenceId: cleanNewId })
    );
    cascadeStorageKey(
      'bbl_notices_v1',
      (n) => Array.isArray(n?.targetRecipientIds) && n.targetRecipientIds.includes(oldId),
      (n) => ({
        ...n,
        targetRecipientIds: n.targetRecipientIds.map((idVal: string) => (idVal === oldId ? cleanNewId : idVal)),
      })
    );

    try {
      if (typeof window !== 'undefined' && localStorage.getItem('bbl_logged_member_id') === oldId) {
        localStorage.setItem('bbl_logged_member_id', cleanNewId);
      }
    } catch {}

    unmarkDocDeletedTombstone('members', cleanNewId);
    markDocDeletedTombstones('members', [oldId]);

    this.saveMembers();
    this.saveLoans();
    this.savePaymentRequests();
    this.saveProfileRequests();
    this.saveLoanRequests();
    this.saveReceipts();
    this.logAudit(
      actor,
      'সদস্য আইডি সংশোধন',
      cleanNewId,
      `সদস্য ${member.fullNameBn}-এর আইডি ${oldId} থেকে ${cleanNewId}-এ পরিবর্তন ও সকল রসিদ/লোন/সঞ্চয় সমন্বয় করা হয়েছে। কারণ: ${reason || 'দাপ্তরিক সংশোধন'}`
    );

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      if (trxChanged) window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }

    void cloudSyncService.syncMemberUserIdChange(member, oldId).then((ok) => {
      if (!ok) {
        void cloudSyncService.removeStalePortalLookupKeys(
          [oldId],
          [member.id, member.userId, member.mobileNumber, member.linkedGoogleEmail, member.portalAuthEmail]
        );
      }
      void cloudSyncService.flushDirtyDomainsNow();
    });

    return {
      success: true,
      newId: cleanNewId,
      message: `সদস্য আইডি সফলভাবে "${oldId}" থেকে "${cleanNewId}"-এ পরিবর্তন ও সকল রসিদ, লোন এবং লেনদেন সমন্বয় করা হয়েছে।`,
    };
  }

  // Member Deletion, Deactivation, and Archiving with Financial Integrity
  public deleteMember(
    id: string,
    actor: string
  ): { success: boolean; canDelete: boolean; message: string; blockedReason?: string } {
    const member = this.getMemberById(id);
    if (!member) {
      return { success: false, canDelete: false, message: 'সদস্য পাওয়া যায়নি।' };
    }

    // Financial Safety Integrity Check:
    const activeLoans = this.loans.filter((l) => l.memberId === id && (l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE'));
    const allLoans = this.loans.filter((l) => l.memberId === id);
    const hasOutstandingLoan = member.currentLoanOutstanding > 0 || activeLoans.length > 0;
    const hasSavingsBalance = member.currentSavingsBalance > 0 || member.totalSavingsDeposits > 0;
    const hasReceipts = this.receipts.some((r) => r.memberId === id);
    const hasPaymentRequests = this.paymentRequests.some((p) => p.memberId === id);

    if (hasOutstandingLoan || hasSavingsBalance || hasReceipts || allLoans.length > 0 || hasPaymentRequests) {
      const reasons: string[] = [];
      if (hasOutstandingLoan) reasons.push(`চলমান বকেয়া ঋণ (৳ ${member.currentLoanOutstanding})`);
      if (hasSavingsBalance) reasons.push(`সঞ্চয় হিসাব স্থিতি (৳ ${member.currentSavingsBalance})`);
      if (hasReceipts || hasPaymentRequests) reasons.push('লেজারে অনুমোদিত আর্থিক লেনদেন বা রশিদ');

      return {
        success: false,
        canDelete: false,
        message: 'আর্থিক নিরাপত্তা বিধিমালার কারণে এই সদস্যকে সরাসরি মুছে ফেলা যাবে না।',
        blockedReason: `কারণ: সদস্যের নামে ${reasons.join(', ')} বিদ্যমান। অডিট ট্রেইল ও লেজার ব্যালেন্স অক্ষত রাখতে সদস্যকে 'নিষ্ক্রিয় (Deactivate)' বা 'আর্কাইভ (Archive)' করুন।`,
      };
    }

    // Clean member with zero financial records can be safely deleted
    markDocDeletedTombstones('members', [id]);
    this.members = this.members.filter((m) => m.id !== id);
    this.saveMembers();

    this.logAudit(actor, 'সদস্য রেকর্ড ডিলিট', id, `${member.fullNameBn} (${id})-এর প্রাথমিক রেকর্ড সিস্টেম থেকে মুছে ফেলা হয়েছে`);

    return {
      success: true,
      canDelete: true,
      message: `${member.fullNameBn} (${id})-এর রেকর্ড সফলভাবে মুছে ফেলা হয়েছে।`,
    };
  }

  /**
   * Permanently removes a member and ALL their associated loans, receipts, payment requests,
   * profile requests, and audit logs so they can be re-registered completely fresh.
   */
  public forcePurgeMember(id: string, actor: string): { success: boolean; message: string } {
    const member = this.getMemberById(id);
    if (!member) {
      return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    }

    const purgedLoanIds = this.loans.filter((l) => l.memberId === id).map((l) => l.id);
    const purgedReceiptKeys = this.receipts
      .filter((r) => r.memberId === id)
      .flatMap((r) => [r.receiptNumber, `RCP_${r.receiptNumber}`, r.transactionId].filter(Boolean) as string[]);
    const purgedReqIds = [
      ...this.paymentRequests.filter((p) => p.memberId === id).map((p) => `PAY_${p.id}`),
      ...this.profileRequests.filter((pr) => pr.memberId === id).map((pr) => `PRF_${pr.id}`),
      ...this.loanRequests.filter((lr) => lr.memberId === id).map((lr) => `LON_${lr.id}`),
    ];

    markDocDeletedTombstones('members', [id]);
    if (purgedLoanIds.length > 0) markDocDeletedTombstones('loans', purgedLoanIds);
    if (purgedReceiptKeys.length > 0) markDocDeletedTombstones('member_receipts', purgedReceiptKeys);
    if (purgedReqIds.length > 0) markDocDeletedTombstones('member_requests', purgedReqIds);

    this.members = this.members.filter((m) => m.id !== id);
    this.loans = this.loans.filter((l) => l.memberId !== id);
    this.paymentRequests = this.paymentRequests.filter((p) => p.memberId !== id);
    this.profileRequests = this.profileRequests.filter((pr) => pr.memberId !== id);
    this.receipts = this.receipts.filter((r) => r.memberId !== id);
    this.auditLogs = this.auditLogs.filter((a) => a.targetId !== id);

    this.saveMembers();
    this.saveLoans();
    this.savePaymentRequests();
    this.saveProfileRequests();
    this.saveReceipts();
    this.saveAuditLogs();

    try {
      if (typeof window !== 'undefined' && localStorage.getItem('bbl_logged_member_id') === id) {
        localStorage.removeItem('bbl_logged_member_id');
      }
    } catch {}

    this.logAudit(
      actor,
      'সদস্য স্থায়ীভাবে ডিলিট',
      id,
      `${member.fullNameBn} (${id})-এর সকল তথ্য, লোন, রশিদ ও লেনদেন স্থায়ীভাবে মুছে ফেলা হয়েছে`
    );

    return {
      success: true,
      message: `${member.fullNameBn} (${id})-এর সকল তথ্য ও লেনদেন স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
    };
  }

  public deactivateMember(id: string, actor: string, reason?: string): { success: boolean; message: string } {
    const member = this.getMemberById(id);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    member.status = 'INACTIVE';
    if (member.hasLoginAccount) member.loginStatus = 'INACTIVE';
    member.updatedAt = new Date().toISOString();
    this.saveMembers();
    this.logAudit(actor, 'সদস্য নিষ্ক্রিয়করণ', id, `সদস্য নিষ্ক্রিয় করা হয়েছে। কারণ: ${reason || 'দাপ্তরিক নির্দেশ'}`);
    return { success: true, message: 'সদস্য সফলভাবে নিষ্ক্রিয় করা হয়েছে।' };
  }

  public archiveMember(id: string, actor: string): { success: boolean; message: string } {
    const member = this.getMemberById(id);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    member.status = 'ARCHIVED';
    member.updatedAt = new Date().toISOString();
    this.saveMembers();
    this.logAudit(actor, 'সদস্য আর্কাইভ', id, 'সদস্যকে সক্রিয় তালিকা থেকে আর্কাইভে স্থানান্তর করা হয়েছে');
    return { success: true, message: 'সদস্যকে সফলভাবে আর্কাইভে স্থানান্তর করা হয়েছে।' };
  }

  public reactivateMember(id: string, actor: string): { success: boolean; message: string } {
    const member = this.getMemberById(id);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    member.status = 'ACTIVE';
    if (member.hasLoginAccount) member.loginStatus = 'ACTIVE';
    member.updatedAt = new Date().toISOString();
    this.saveMembers();
    this.logAudit(actor, 'সদস্য পুনরায় সক্রিয়করণ', id, 'সদস্য সক্রিয় তালিকায় পুনরুদ্ধার করা হয়েছে');
    return { success: true, message: 'সদস্য সফলভাবে পুনরায় সক্রিয় করা হয়েছে।' };
  }

  public waiveFeeRequirement(
    id: string,
    feeType: 'ADMISSION' | 'INSURANCE' | 'INITIAL_SAVINGS',
    actor: string,
    reason: string
  ): { success: boolean; message: string } {
    const member = this.getMemberById(id);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    if (feeType === 'ADMISSION') {
      member.admissionFeeWaived = true;
      member.admissionFeeStatus = 'WAIVED';
    } else if (feeType === 'INSURANCE') {
      member.insuranceFeeWaived = true;
      member.insuranceStatus = 'WAIVED';
    } else if (feeType === 'INITIAL_SAVINGS') {
      member.initialSavingsWaived = true;
      member.initialSavingsStatus = 'WAIVED';
    }
    member.updatedAt = new Date().toISOString();
    this.saveMembers();
    this.logAudit(actor, 'ফি মওকুফ অনুমোদন', id, `${feeType} ফি মওকুফ করা হয়েছে। কারণ: ${reason}`);
    return { success: true, message: 'শর্ত সফলভাবে মওকুফ করা হয়েছে।' };
  }

  public calculateInitialFees(
    requestedLoanAmount: number,
    settings?: { admissionFeeDefault?: number; insuranceRatePercent?: number; initialSavingsRatePercent?: number }
  ) {
    const admissionFee = settings?.admissionFeeDefault ?? 100;
    const insuranceRate = settings?.insuranceRatePercent ?? 0.5;
    const initialSavingsRate = settings?.initialSavingsRatePercent ?? 5.0;

    const insuranceFee = requestedLoanAmount > 0 ? Math.round(requestedLoanAmount * (insuranceRate / 100)) : 100;
    const initialSavings = requestedLoanAmount > 0 ? Math.round(requestedLoanAmount * (initialSavingsRate / 100)) : 500;
    const totalRequired = admissionFee + insuranceFee + initialSavings;

    return {
      requestedLoanAmount,
      admissionFee,
      insuranceFee,
      initialSavings,
      totalRequired,
      insuranceRate,
      initialSavingsRate,
    };
  }

  // Account creation & password management
  public async createMemberLoginAccount(
    memberId: string,
    userId: string,
    plainPassword: string,
    actor: string
  ): Promise<{ success: boolean; message: string; cloudSynced?: boolean; syncWarning?: string }> {
    const member = this.getMemberById(memberId);
    if (!member) {
      return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    }

    const cleanUserId = toAsciiDigits(userId).trim().toLowerCase();
    if (!cleanUserId || cleanUserId.length < 3) {
      return { success: false, message: 'ইউজার আইডি অন্তত ৩ অক্ষরের হতে হবে।' };
    }
    if (/\s/.test(cleanUserId)) {
      return { success: false, message: 'ইউজার আইডিতে কোনো স্পেস (Space) থাকতে পারবে না।' };
    }
    if (cleanUserId.length > 40) {
      return { success: false, message: 'ইউজার আইডি ৪০ অক্ষরের বেশি হতে পারবে না।' };
    }

    // Check unique userId across existing accounts
    const existing = this.members.find(
      (m) => m.id !== memberId && m.userId?.toLowerCase() === cleanUserId
    );
    if (existing) {
      return { success: false, message: 'এই ইউজার আইডিটি ইতিমধ্যে অন্য সদস্যের জন্য ব্যবহৃত।' };
    }

    // Eligibility check for account creation (admission fee paid & approved)
    if (member.admissionFeeStatus !== 'PAID') {
      return { success: false, message: 'লগইন একাউন্ট তৈরির পূর্বে ভর্তি ফি পরিশোধ নিশ্চিত করতে হবে।' };
    }

    const passwordHash = await hashPassword(plainPassword);

    member.userId = cleanUserId;
    member.hasLoginAccount = true;
    member.loginStatus = 'ACTIVE';
    member.passwordHash = passwordHash;
    member.forcePasswordChange = true;
    member.updatedAt = new Date().toISOString();

    // Save locally without triggering a competing cloud push before portal auth provisioning finishes
    this.suppressMutationEmit = true;
    try {
      this.saveMembers();
    } finally {
      this.suppressMutationEmit = false;
    }
    this.logAudit(actor, 'লগইন একাউন্ট সৃষ্টি', memberId, `ইউজার আইডি ${cleanUserId} সফলভাবে সক্রিয় করা হয়েছে`);

    const prov = await cloudSyncService.provisionMemberPortalCredentials(member, plainPassword);
    if (prov.cloudSynced && prov.portalUid) {
      member.portalAuthEmail = prov.portalAuthEmail;
      member.portalUid = prov.portalUid;
    }
    this.saveMembers();
    if (prov.cloudSynced && prov.portalUid) {
      await cloudSyncService.syncMemberDependentPortalUids(member.id, prov.portalUid);
    }

    if (prov.cloudSynced) {
      return {
        success: true,
        cloudSynced: true,
        message: 'সদস্যের লগইন একাউন্ট তৈরি ও ক্লাউডে (সব মোবাইলে লগইনের জন্য) সংরক্ষণ করা হয়েছে!',
      };
    }

    const warning =
      prov.syncIssue === 'AUTH_DISABLED'
        ? 'সদস্যের লগইন একাউন্ট তৈরি হয়েছে, তবে অন্য ফোনে লগইনের জন্য Firebase Console-এ Email/Password চালু থাকা প্রয়োজন।'
        : prov.syncIssue === 'NOT_CLOUD_ADMIN'
        ? 'একাউন্ট এই ডিভাইসে তৈরি হয়েছে। তবে অন্য মোবাইল থেকে লগইন চালু করতে অফিসের Google ক্লাউড সিঙ্ক যুক্ত করে পাসওয়ার্ডটি পুনরায় আপডেট করুন।'
        : prov.syncIssue === 'QUOTA_PAUSED'
        ? 'একাউন্ট তৈরি হয়েছে, তবে ক্লাউড সিঙ্ক সাময়িকভাবে অপেক্ষমাণ আছে — কিছুক্ষণ পর স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।'
        : 'একাউন্ট তৈরি হয়েছে, তবে ক্লাউড সিঙ্ক সম্পন্ন হয়নি। নেট সংযোগ যাচাই করে পুনরায় আপডেট করুন।';

    return {
      success: true,
      cloudSynced: false,
      syncWarning: warning,
      message: warning,
    };
  }

  public async updateMemberLoginAccount(
    memberId: string,
    updates: { userId?: string; newPlainPassword?: string },
    actor: string
  ): Promise<{ success: boolean; message: string; cloudSynced?: boolean; syncWarning?: string }> {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য পোর্টাল থেকে লগইন তথ্য পরিবর্তন অনুমোদিত নয়।' };
    }
    const member = this.getMemberById(memberId);
    if (!member || !member.hasLoginAccount) {
      return { success: false, message: 'লগইন একাউন্ট পাওয়া যায়নি।' };
    }

    const oldUserId = toAsciiDigits(member.userId || '').trim().toLowerCase();
    const hasUserIdInput = typeof updates.userId === 'string';
    const cleanNewUserId = hasUserIdInput ? toAsciiDigits(updates.userId!).trim().toLowerCase() : oldUserId;

    if (hasUserIdInput) {
      if (!cleanNewUserId || cleanNewUserId.length < 3) {
        return { success: false, message: 'ইউজার আইডি অন্তত ৩ অক্ষরের হতে হবে।' };
      }
      if (/\s/.test(cleanNewUserId)) {
        return { success: false, message: 'ইউজার আইডিতে কোনো স্পেস (Space) থাকতে পারবে না।' };
      }
      if (cleanNewUserId.length > 40) {
        return { success: false, message: 'ইউজার আইডি ৪০ অক্ষরের বেশি হতে পারবে না।' };
      }
      const conflict = this.members.find(
        (m) => m.id !== memberId && m.userId?.toLowerCase() === cleanNewUserId
      );
      if (conflict) {
        return { success: false, message: 'এই ইউজার আইডিটি ইতিমধ্যে অন্য সদস্যের জন্য ব্যবহৃত।' };
      }
    }

    const newPlainPassword = updates.newPlainPassword || '';
    const hasNewPassword = newPlainPassword.trim().length > 0;
    if (hasNewPassword && newPlainPassword.length < 6) {
      return { success: false, message: 'পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।' };
    }

    const userIdChanged = hasUserIdInput && cleanNewUserId !== oldUserId;
    if (!userIdChanged && !hasNewPassword) {
      return { success: false, message: 'পরিবর্তনের জন্য নতুন ইউজার আইডি অথবা নতুন পাসওয়ার্ড দিন।' };
    }

    if (userIdChanged) {
      member.userId = cleanNewUserId;
    }
    if (hasNewPassword) {
      member.passwordHash = await hashPassword(newPlainPassword);
      member.forcePasswordChange = true;
    }
    member.loginStatus = 'ACTIVE';
    member.updatedAt = new Date().toISOString();

    if (hasNewPassword) {
      // Save locally first without firing a competing background sync with old portalUid/portalAuthEmail
      this.suppressMutationEmit = true;
      try {
        this.saveMembers();
      } finally {
        this.suppressMutationEmit = false;
      }
    } else {
      this.saveMembers();
    }

    if (userIdChanged && hasNewPassword) {
      this.logAudit(
        actor,
        'ইউজার আইডি ও পাসওয়ার্ড পরিবর্তন',
        memberId,
        `ইউজার আইডি ${oldUserId || '—'} থেকে ${cleanNewUserId} এবং পাসওয়ার্ড আপডেট করা হয়েছে`
      );
    } else if (userIdChanged) {
      this.logAudit(
        actor,
        'ইউজার আইডি পরিবর্তন',
        memberId,
        `ইউজার আইডি ${oldUserId || '—'} থেকে পরিবর্তন করে ${cleanNewUserId} করা হয়েছে`
      );
    } else {
      this.logAudit(
        actor,
        'পাসওয়ার্ড রিসেট',
        memberId,
        `ইউজার আইডি ${member.userId}-এর পাসওয়ার্ড রিসেট করা হয়েছে`
      );
    }

    let cloudSynced = false;
    let syncIssue: string | undefined;
    if (hasNewPassword) {
      const prov = await cloudSyncService.provisionMemberPortalCredentials(member, newPlainPassword);
      cloudSynced = prov.cloudSynced;
      syncIssue = prov.syncIssue;
      if (prov.cloudSynced && prov.portalUid) {
        member.portalAuthEmail = prov.portalAuthEmail;
        member.portalUid = prov.portalUid;
      }
      this.saveMembers();
      if (prov.cloudSynced && prov.portalUid) {
        await cloudSyncService.syncMemberDependentPortalUids(member.id, prov.portalUid);
        if (userIdChanged && oldUserId) {
          const activeAuthEmail =
            (member.portalAuthEmail || '').trim().toLowerCase() ||
            `mem_${member.id.toLowerCase()}@portal.bblsomiti.app`;
          await cloudSyncService.removeStalePortalLookupKeys(
            [oldUserId],
            [member.id, member.userId, member.mobileNumber, member.linkedGoogleEmail, activeAuthEmail]
          );
        }
      }
    } else if (userIdChanged) {
      cloudSynced = await cloudSyncService.syncMemberUserIdChange(member, oldUserId);
      if (!cloudSynced) {
        syncIssue = !member.portalUid ? 'MISSING_PORTAL_UID' : !cloudSyncService.getState().isCloudAdmin ? 'NOT_CLOUD_ADMIN' : 'NETWORK_OR_PERMISSION';
      }
    }

    if (cloudSynced) {
      if (userIdChanged && hasNewPassword) {
        return {
          success: true,
          cloudSynced: true,
          message: `ইউজার আইডি (${cleanNewUserId}) ও পাসওয়ার্ড ক্লাউডসহ আপডেট হয়েছে — সব মোবাইল থেকে এখন লগইন করা যাবে।`,
        };
      }
      if (userIdChanged) {
        return {
          success: true,
          cloudSynced: true,
          message: `সদস্যের ইউজার আইডি "${cleanNewUserId}" হিসেবে ক্লাউডসহ আপডেট হয়েছে।`,
        };
      }
      return {
        success: true,
        cloudSynced: true,
        message: 'সদস্যের পাসওয়ার্ড ও ক্লাউড ডিরেক্টরি আপডেট সম্পন্ন হয়েছে — অন্য মোবাইল থেকে এখন লগইন করা যাবে।',
      };
    }

    const warning =
      syncIssue === 'MISSING_PORTAL_UID'
        ? `ইউজার আইডি "${cleanNewUserId}" পরিবর্তন হয়েছে, তবে অন্য মোবাইলে লগইন চালু করতে নিচে পাসওয়ার্ড লিখে পুনরায় আপডেট করুন।`
        : syncIssue === 'AUTH_DISABLED'
        ? 'তথ্য সেভ হয়েছে, তবে অন্য ফোনে লগইনের জন্য Firebase Console-এ Email/Password চালু থাকা প্রয়োজন।'
        : syncIssue === 'NOT_CLOUD_ADMIN'
        ? 'তথ্য এই ডিভাইসে সেভ হয়েছে। অন্য মোবাইলে লগইন চালু করতে অফিসের Google ক্লাউড সিঙ্ক যুক্ত অবস্থায় পাসওয়ার্ড সেভ করুন।'
        : syncIssue === 'QUOTA_PAUSED'
        ? 'তথ্য সেভ হয়েছে, তবে অন্য ফোনের জন্য ক্লাউড সিঙ্ক সাময়িকভাবে অপেক্ষমাণ আছে — কিছুক্ষণ পর পুনরায় চেষ্টা করুন।'
        : 'তথ্য এই ডিভাইসে সেভ হয়েছে, তবে ক্লাউড ডিরেক্টরিতে সিঙ্ক সম্পন্ন হয়নি। নেট ও Google ক্লাউড সিঙ্ক চালু রেখে পাসওয়ার্ড দিয়ে পুনরায় আপডেট করুন।';

    return {
      success: true,
      cloudSynced: false,
      syncWarning: warning,
      message: warning,
    };
  }

  public async resetMemberPassword(
    memberId: string,
    newPlainPassword: string,
    actor: string
  ): Promise<{ success: boolean; message: string }> {
    return this.updateMemberLoginAccount(memberId, { newPlainPassword }, actor);
  }

  public async verifyMemberLogin(
    userId: string,
    plainPassword: string
  ): Promise<{ success: boolean; member?: MemberRecord; message: string }> {
    const cleanUserId = toAsciiDigits(userId).trim().toLowerCase();
    const member = this.getMemberByUserId(cleanUserId);

    if (!member) {
      return { success: false, message: 'ইউজার আইডি বা সদস্য একাউন্ট পাওয়া যায়নি।' };
    }

    if (member.loginStatus === 'LOCKED' || member.loginStatus === 'INACTIVE') {
      return { success: false, message: 'আপনার একাউন্টটি বর্তমানে স্থগিত বা লক অবস্থায় আছে।' };
    }

    const inputHash = await hashPassword(plainPassword);
    let passMatches = false;

    if (member.passwordHash) {
      passMatches = inputHash === member.passwordHash;
    } else if (plainPassword === 'member123') {
      // One-time upgrade for initial unhashed seed account only
      member.passwordHash = await hashPassword('member123');
      this.saveMembers();
      passMatches = true;
    }

    if (!passMatches) {
      return { success: false, message: 'ইউজার আইডি বা পাসওয়ার্ড সঠিক নয়।' };
    }

    return { success: true, member, message: 'লগইন সফল হয়েছে।' };
  }

  // Loan Eligibility Check
  public updateMemberFeeAccounts(
    memberId: string,
    updates: {
      admissionFeeRequired?: number;
      admissionFeePaid?: number;
      insuranceFeeRequired?: number;
      insuranceFeePaid?: number;
      initialSavingsRequired?: number;
      initialSavingsPaid?: number;
    },
    actor: string
  ): { success: boolean; message: string } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য আইডি থেকে ফি বা আমানত হিসাব পরিবর্তন অনুমোদিত নয়।' };
    }
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    if (typeof updates.admissionFeeRequired === 'number') {
      member.admissionFeeRequired = Math.max(0, updates.admissionFeeRequired);
    }
    if (typeof updates.admissionFeePaid === 'number') {
      member.admissionFeePaid = Math.max(0, updates.admissionFeePaid);
    }
    member.admissionFeeStatus = member.admissionFeePaid >= member.admissionFeeRequired ? 'PAID' : 'DUE';

    if (typeof updates.insuranceFeeRequired === 'number') {
      member.insuranceFeeRequired = Math.max(0, updates.insuranceFeeRequired);
    }
    if (typeof updates.insuranceFeePaid === 'number') {
      member.insuranceFeePaid = Math.max(0, updates.insuranceFeePaid);
    }
    member.insuranceStatus = member.insuranceFeePaid >= member.insuranceFeeRequired ? 'PAID' : 'DUE';

    if (typeof updates.initialSavingsRequired === 'number') {
      member.initialSavingsRequired = Math.max(0, updates.initialSavingsRequired);
    }
    if (typeof updates.initialSavingsPaid === 'number') {
      member.initialSavingsPaid = Math.max(0, updates.initialSavingsPaid);
    }
    member.initialSavingsStatus = member.initialSavingsPaid >= member.initialSavingsRequired ? 'PAID' : 'DUE';

    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    this.logAudit(
      actor,
      'ফি ও আমানত হিসাব হালনাগাদ',
      memberId,
      `অনুমোদিত খাত সম্পাদনা: ভর্তি ফি ৳${member.admissionFeeRequired} (পরিশোধ ৳${member.admissionFeePaid}), ইনস্যুরেন্স ৳${member.insuranceFeeRequired} (পরিশোধ ৳${member.insuranceFeePaid}), সঞ্চয় ৳${member.initialSavingsRequired} (পরিশোধ ৳${member.initialSavingsPaid})`
    );

    return { success: true, message: 'খাতসমূহের হিসাব সফলভাবে হালনাগাদ করা হয়েছে।' };
  }

  public updateMemberNominee(
    memberId: string,
    nomineeData: NomineeInfo,
    actor: string
  ): { success: boolean; member?: MemberRecord; message: string } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য আইডি থেকে সরাসরি নমিনি পরিবর্তন অনুমোদিত নয়। অনুগ্রহ করে হেল্পলাইনে যোগাযোগ করুন।' };
    }
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    member.nominee = {
      ...(member.nominee || {}),
      ...nomineeData,
    };
    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    this.logAudit(
      actor,
      'নমিনী বিবরণ ম্যানুয়াল এন্ট্রি',
      memberId,
      `নমিনী তথ্য সংরক্ষণ: ${nomineeData.name} (${nomineeData.relation}), মোবাইল: ${nomineeData.mobile}, NID: ${nomineeData.nid}`
    );

    return { success: true, member, message: 'নমিনীর বিবরণ সফলভাবে সংরক্ষণ করা হয়েছে।' };
  }

  public updateMemberGuarantor(
    memberId: string,
    guarantorData: GuarantorInfo,
    actor: string
  ): { success: boolean; member?: MemberRecord; message: string } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য আইডি থেকে সরাসরি জামিনদার পরিবর্তন অনুমোদিত নয়। অনুগ্রহ করে হেল্পলাইনে যোগাযোগ করুন।' };
    }
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    member.guarantor = {
      ...(member.guarantor || {}),
      ...guarantorData,
    };
    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    this.logAudit(
      actor,
      'জামিনদার বিবরণ ম্যানুয়াল এন্ট্রি',
      memberId,
      `জামিনদার তথ্য সংরক্ষণ: ${guarantorData.name} (${guarantorData.relation}), মোবাইল: ${guarantorData.mobile}, NID: ${guarantorData.nid}`
    );

    return { success: true, member, message: 'জামিনদারের বিবরণ সফলভাবে সংরক্ষণ করা হয়েছে।' };
  }

  public recalculateMemberInsuranceFee(memberId: string, customRate?: number): { success: boolean; newRequired: number } {
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, newRequired: 0 };

    const rate = typeof customRate === 'number' ? customRate : this.getSettingRates().insuranceRatePercent;
    const loanAmount =
      member.requestedInitialLoanAmount ||
      (member.activeLoanId ? this.loans.find((l) => l.id === member.activeLoanId)?.approvedAmount : 50000) ||
      50000;

    const newRequired = Math.round(loanAmount * (rate / 100));
    member.insuranceFeeRequired = newRequired;
    if (member.insuranceFeePaid >= member.insuranceFeeRequired) {
      member.insuranceStatus = 'PAID';
    } else {
      member.insuranceStatus = 'DUE';
    }
    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    return { success: true, newRequired };
  }

  public checkLoanEligibility(
    memberId: string,
    customSettings?: { admissionFeeDefault?: number; insuranceRatePercent?: number; initialSavingsRatePercent?: number }
  ): {
    isEligible: boolean;
    isLoanAccountComplete: boolean;
    admissionPaid: boolean;
    insurancePaid: boolean;
    initialSavingsPaid: boolean;
    hasNominee: boolean;
    hasGuarantor: boolean;
    missingReasons: string[];
    totalDueAmount: number;
  } {
    const member = this.getMemberById(memberId);
    if (!member) {
      return {
        isEligible: false,
        isLoanAccountComplete: false,
        admissionPaid: false,
        insurancePaid: false,
        initialSavingsPaid: false,
        hasNominee: false,
        hasGuarantor: false,
        missingReasons: ['সদস্য রেকর্ড পাওয়া যায়নি।'],
        totalDueAmount: 0,
      };
    }

    // Dynamic fee requirement check based on current setting (e.g. 0.5% on 50,000 = 250)
    const settings = customSettings || this.getSettingRates();
    const loanAmount =
      member.requestedInitialLoanAmount ||
      50000;
    const insRate = settings.insuranceRatePercent ?? 0.5;
    const currentCalculatedInsurance = Math.round(loanAmount * (insRate / 100));

    // Auto-sync outdated insurance fee required (e.g. old 750 or 500 instead of 250 for 50,000 at 0.5%)
    if (member.insuranceFeeRequired > currentCalculatedInsurance && !member.insuranceFeeWaived) {
      member.insuranceFeeRequired = currentCalculatedInsurance;
      if (member.insuranceFeePaid >= member.insuranceFeeRequired) {
        member.insuranceStatus = 'PAID';
      }
      this.saveMembers();
    }

    const missingReasons: string[] = [];
    let totalDue = 0;

    const admissionPaid =
      member.admissionFeeStatus === 'PAID' ||
      member.admissionFeeWaived === true ||
      member.admissionFeePaid >= member.admissionFeeRequired;
    if (!admissionPaid) {
      const due = Math.max(0, member.admissionFeeRequired - member.admissionFeePaid);
      if (due > 0) {
        totalDue += due;
        missingReasons.push(`ভর্তি ফি বকেয়া রয়েছে: ৳ ${due}`);
      }
    }

    const insurancePaid =
      member.insuranceStatus === 'PAID' ||
      member.insuranceFeeWaived === true ||
      member.insuranceFeePaid >= member.insuranceFeeRequired;
    if (!insurancePaid) {
      const due = Math.max(0, member.insuranceFeeRequired - member.insuranceFeePaid);
      if (due > 0) {
        totalDue += due;
        missingReasons.push(`ইনস্যুরেন্স ফান্ড জমা বকেয়া: ৳ ${due}`);
      }
    }

    const initialSavingsPaid =
      member.initialSavingsStatus === 'PAID' ||
      member.initialSavingsWaived === true ||
      member.initialSavingsPaid >= member.initialSavingsRequired;
    if (!initialSavingsPaid) {
      const due = Math.max(0, member.initialSavingsRequired - member.initialSavingsPaid);
      if (due > 0) {
        totalDue += due;
        missingReasons.push(`প্রাথমিক বাধ্যতামূলক সঞ্চয় বকেয়া: ৳ ${due}`);
      }
    }

    // Nominee & Guarantor Requirements: Loan CANNOT be active without Nominee & Guarantor
    const hasNominee = !!(member.nominee && member.nominee.name && member.nominee.name.trim().length > 0);
    if (!hasNominee) {
      missingReasons.push('নমিনীর বিবরণ (নাম, সম্পর্ক ও মোবাইল) প্রদান করা হয়নি');
    }

    const hasGuarantor = !!(member.guarantor && member.guarantor.name && member.guarantor.name.trim().length > 0);
    if (!hasGuarantor) {
      missingReasons.push('জামিনদারের বিবরণ (নাম, সম্পর্ক ও মোবাইল) প্রদান করা হয়নি');
    }

    const isComplete = admissionPaid && insurancePaid && initialSavingsPaid && hasNominee && hasGuarantor;

    return {
      isEligible: isComplete,
      isLoanAccountComplete: isComplete,
      admissionPaid,
      insurancePaid,
      initialSavingsPaid,
      hasNominee,
      hasGuarantor,
      missingReasons,
      totalDueAmount: totalDue,
    };
  }

  public verifyMemberKyc(
    memberId: string,
    verified: boolean,
    actor: string
  ): { success: boolean; member?: MemberRecord; message: string } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য আইডি থেকে KYC স্ট্যাটাস পরিবর্তন অনুমোদিত নয়।' };
    }
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    member.kycVerified = verified;
    member.kycVerifiedBy = verified ? actor : undefined;
    member.kycVerifiedAt = verified ? new Date().toISOString().split('T')[0] : undefined;
    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    this.logAudit(
      actor,
      verified ? 'KYC প্রোফাইল যাচাই সম্পন্ন' : 'KYC যাচাই বাতিল',
      memberId,
      verified
        ? `সদস্য ${member.fullNameBn} (${member.id})-এর পরিচয় ও নথিপত্র যাচাইকৃত হিসেবে অনুমোদিত`
        : `সদস্য ${member.fullNameBn} (${member.id})-এর KYC যাচাই স্ট্যাটাস প্রত্যাহার`
    );

    return {
      success: true,
      member,
      message: verified
        ? 'সদস্যের ব্যাংকিং প্রোফাইল ও KYC সফলভাবে যাচাইকৃত হিসেবে চিহ্নিত হয়েছে।'
        : 'KYC যাচাই স্ট্যাটাস হালনাগাদ করা হয়েছে।',
    };
  }

  /**
   * Comprehensive pre-loan underwriting & Member ID verification engine.
   * Checks identity/KYC, previous dues (admission/insurance/initial savings + overdue installments),
   * savings position, previous loan count & repayment performance, and requested loan status.
   */
  public verifyMemberForLoan(memberIdOrQuery: string): MemberLoanVerificationReport {
    const q = (memberIdOrQuery || '').trim();
    const member =
      this.getMemberById(q) ||
      this.members.find((m) => m.id.toLowerCase() === q.toLowerCase()) ||
      this.getMemberByUserId(q);

    if (!member) {
      return {
        found: false,
        memberId: q,
        hasPhoto: false,
        hasNidNumber: false,
        hasNidFront: false,
        hasNidBack: false,
        hasAgreement: false,
        hasNominee: false,
        hasNomineeNid: false,
        hasGuarantor: false,
        hasGuarantorNid: false,
        hasMobile: false,
        hasLoginAccount: false,
        kycVerified: false,
        kycCompletionPercent: 0,
        kycMissingItems: ['সদস্য আইডি সিস্টেমে পাওয়া যায়নি'],
        admissionRequired: 0,
        admissionPaid: 0,
        admissionDue: 0,
        admissionCleared: false,
        insuranceRequired: 0,
        insurancePaid: 0,
        insuranceDue: 0,
        insuranceCleared: false,
        initialSavingsRequired: 0,
        initialSavingsPaid: 0,
        initialSavingsDue: 0,
        initialSavingsCleared: false,
        totalSavingsDeposited: 0,
        totalSavingsWithdrawn: 0,
        currentSavingsBalance: 0,
        dpsBalance: 0,
        totalFeeAndSavingsDue: 0,
        overdueInstallmentDueAmount: 0,
        totalPreviousDueAmount: 0,
        isNewBorrower: true,
        previousLoansCount: 0,
        activeLoansCount: 0,
        completedLoansCount: 0,
        pendingApplicationsCount: 0,
        activeLoans: [],
        completedLoans: [],
        pendingLoans: [],
        totalPreviouslyDisbursed: 0,
        totalPrincipalRepaid: 0,
        totalProfitRepaid: 0,
        currentOutstandingPrincipal: 0,
        currentOutstandingTotal: 0,
        totalInstallmentsDueSoFar: 0,
        paidInstallmentsCount: 0,
        overdueInstallmentsCount: 0,
        onTimeRepaymentPercent: 100,
        creditScore: 0,
        performanceGrade: 'NEW_BORROWER',
        performanceLabelBn: 'সদস্য পাওয়া যায়নি',
        performanceSummaryBn: 'সঠিক সদস্য আইডি বা মোবাইল নম্বর দিয়ে যাচাই করুন।',
        requestedInitialLoanAmount: 0,
        pendingLoanRequests: [],
        latestRequestedAmount: 0,
        isFeeAndKycComplete: false,
        hasActiveUnpaidLoan: false,
        canIssueLoan: false,
        canDisburseImmediately: false,
        blockers: ['সদস্য রেকর্ড খুঁজে পাওয়া যায়নি'],
        warnings: [],
        netFinancialPosition: 0,
        suggestedMaxLoanLimit: 0,
      };
    }

    const eligibility = this.checkLoanEligibility(member.id);

    // KYC & Identity Checks
    const hasPhoto = Boolean(member.photoUrl);
    const hasNidNumber = Boolean(member.nidNumber && member.nidNumber.trim().length >= 8);
    const hasNidFront = Boolean(member.nidFrontUrl);
    const hasNidBack = Boolean(member.nidBackUrl);
    const hasAgreement = Boolean(member.agreementDocUrl);
    const hasNominee = eligibility.hasNominee;
    const hasNomineeNid = Boolean(member.nominee?.nid && member.nominee.nid.trim().length >= 8);
    const hasGuarantor = eligibility.hasGuarantor;
    const hasGuarantorNid = Boolean(member.guarantor?.nid && member.guarantor.nid.trim().length >= 8);
    const hasMobile = Boolean(member.mobileNumber && member.mobileNumber.trim().length >= 10);
    const hasLoginAccount = Boolean(member.hasLoginAccount && member.userId);
    const kycVerified = Boolean(member.kycVerified);

    const kycChecksList = [
      { ok: hasPhoto, label: 'সদস্যের ছবি' },
      { ok: hasNidNumber, label: 'জাতীয় পরিচয়পত্র (NID) নম্বর' },
      { ok: hasNidFront, label: 'NID সামনের কপি' },
      { ok: hasNidBack, label: 'NID পেছনের কপি' },
      { ok: hasAgreement, label: 'চুক্তিপত্র / এগ্রিমেন্ট পেপার' },
      { ok: hasMobile, label: 'সচল মোবাইল নম্বর' },
      { ok: hasNominee, label: 'নমিনীর তথ্য' },
      { ok: hasGuarantor, label: 'জামিনদারের তথ্য' },
    ];
    const passedKycCount = kycChecksList.filter((c) => c.ok).length;
    const kycCompletionPercent = Math.round((passedKycCount / kycChecksList.length) * 100);
    const kycMissingItems = kycChecksList.filter((c) => !c.ok).map((c) => c.label);

    // Previous Dues & Savings
    const admissionRequired = Number(member.admissionFeeRequired || 0);
    const admissionPaid = Number(member.admissionFeePaid || 0);
    const admissionDue = eligibility.admissionPaid ? 0 : Math.max(0, admissionRequired - admissionPaid);

    const insuranceRequired = Number(member.insuranceFeeRequired || 0);
    const insurancePaid = Number(member.insuranceFeePaid || 0);
    const insuranceDue = eligibility.insurancePaid ? 0 : Math.max(0, insuranceRequired - insurancePaid);

    const initialSavingsRequired = Number(member.initialSavingsRequired || 0);
    const initialSavingsPaid = Number(member.initialSavingsPaid || 0);
    const initialSavingsDue = eligibility.initialSavingsPaid ? 0 : Math.max(0, initialSavingsRequired - initialSavingsPaid);

    const totalSavingsDeposited = Number(member.totalSavingsDeposits || 0);
    const totalSavingsWithdrawn = Number(member.totalSavingsWithdrawals || 0);
    const currentSavingsBalance = Number(member.currentSavingsBalance || 0);
    const dpsBalance = Number(member.currentDpsBalance || 0);
    const totalFeeAndSavingsDue = admissionDue + insuranceDue + initialSavingsDue;

    // Loan History & Performance Calculation
    const memberLoans = this.getLoansByMemberId(member.id);
    const activeLoans = memberLoans.filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE');
    const completedLoans = memberLoans.filter((l) => l.loanStatus === 'COMPLETED');
    const pendingLoans = memberLoans.filter(
      (l) => l.loanStatus === 'SUBMITTED' || l.loanStatus === 'PENDING_APPROVAL' || l.loanStatus === 'APPROVED' || l.loanStatus === 'READY_FOR_DISBURSEMENT'
    );

    const historicalOrActiveLoans = memberLoans.filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE' || l.loanStatus === 'COMPLETED'
    );
    const isNewBorrower = historicalOrActiveLoans.length === 0;

    let totalPreviouslyDisbursed = 0;
    let totalPrincipalRepaid = 0;
    let totalProfitRepaid = 0;
    let currentOutstandingPrincipal = 0;
    let currentOutstandingTotal = 0;
    let totalInstallmentsDueSoFar = 0;
    let paidInstallmentsCount = 0;
    let overdueInstallmentsCount = 0;
    let overdueInstallmentDueAmount = 0;

    const todayStr = getLocalTodayDateISO();

    historicalOrActiveLoans.forEach((loan) => {
      totalPreviouslyDisbursed += Number(loan.approvedAmount || loan.requestedAmount || 0);
      totalPrincipalRepaid += Number(loan.totalPrincipalRepaid || 0);
      totalProfitRepaid += Number(loan.totalProfitRepaid || 0);

      if (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'OVERDUE') {
        currentOutstandingPrincipal += Number(loan.outstandingPrincipal || 0);
        currentOutstandingTotal += Number(loan.outstandingTotal || 0);
      }

      if (loan.schedule && loan.schedule.length > 0) {
        loan.schedule.forEach((inst) => {
          const isPaid = inst.status === 'PAID';
          const isPastDue = Boolean(inst.dueDate && inst.dueDate < todayStr);
          if (isPaid) {
            paidInstallmentsCount += 1;
            totalInstallmentsDueSoFar += 1;
          } else if (inst.status === 'OVERDUE' || (loan.loanStatus !== 'COMPLETED' && isPastDue)) {
            overdueInstallmentsCount += 1;
            totalInstallmentsDueSoFar += 1;
            overdueInstallmentDueAmount += Math.max(0, Number(inst.totalAmount || 0) - Number(inst.paidAmount || 0));
          }
        });
      } else {
        paidInstallmentsCount += Number(loan.installmentsPaidCount || 0);
        totalInstallmentsDueSoFar += Number(loan.installmentsPaidCount || 0);
      }
    });

    const onTimeRepaymentPercent =
      totalInstallmentsDueSoFar > 0
        ? Math.max(0, Math.min(100, Math.round((paidInstallmentsCount / totalInstallmentsDueSoFar) * 100)))
        : 100;

    let performanceGrade: CreditPerformanceGrade = 'NEW_BORROWER';
    let performanceLabelBn = 'নতুন ঋণ গ্রহীতা (কোনো পূর্ব লোন নেই)';
    let performanceSummaryBn = 'এই সদস্য আগে কোনো লোন নেননি। তিনি প্রথমবার লোন গ্রহীতা হিসেবে আবেদন করছেন।';
    let creditScore = 75;

    if (isNewBorrower) {
      // Base score adjusted by KYC & Savings readiness
      creditScore = Math.min(95, Math.round(55 + kycCompletionPercent * 0.3 + (totalFeeAndSavingsDue === 0 ? 10 : 0)));
    } else {
      const completedBonus = Math.min(15, completedLoans.length * 8);
      const overduePenalty = Math.min(45, overdueInstallmentsCount * 15);
      creditScore = Math.max(20, Math.min(99, Math.round(onTimeRepaymentPercent * 0.75 + completedBonus + kycCompletionPercent * 0.1 - overduePenalty)));

      if (overdueInstallmentsCount === 0 && (completedLoans.length > 0 || paidInstallmentsCount > 0)) {
        performanceGrade = 'EXCELLENT';
        performanceLabelBn = 'উত্তম পরিশোধকারী (Excellent)';
        performanceSummaryBn = `পূর্ববর্তী ${toBnNumber(historicalOrActiveLoans.length)}টি লোনে ${toBnNumber(paidInstallmentsCount)}টি কিস্তি নিয়মিত পরিশোধ করেছেন এবং কোনো বকেয়া/খেলাপি কিস্তি নেই।`;
      } else if (overdueInstallmentsCount <= 1 && onTimeRepaymentPercent >= 75) {
        performanceGrade = 'GOOD';
        performanceLabelBn = 'সন্তোষজনক / ভালো (Good)';
        performanceSummaryBn = `পূর্ববর্তী লোনের ${toBnNumber(onTimeRepaymentPercent)}% কিস্তি পরিশোধিত হয়েছে; সামান্য বকেয়া রয়েছে যা যাচাইযোগ্য।`;
      } else if (overdueInstallmentsCount <= 2 && onTimeRepaymentPercent >= 50) {
        performanceGrade = 'FAIR';
        performanceLabelBn = 'সতর্কতা প্রয়োজন (Fair)';
        performanceSummaryBn = `${toBnNumber(overdueInstallmentsCount)}টি কিস্তি মেয়াদোত্তীর্ণ রয়েছে। নতুন লোন দেওয়ার আগে বকেয়া সমন্বয় করা জরুরি।`;
      } else {
        performanceGrade = 'RISKY';
        performanceLabelBn = 'উচ্চ ঝুঁকিপূর্ণ / খেলাপি (Risky)';
        performanceSummaryBn = `${toBnNumber(overdueInstallmentsCount)}টি কিস্তি বকেয়া (৳${overdueInstallmentDueAmount.toLocaleString()}) রয়েছে। নতুন ঋণ অনুমোদনে উচ্চ ঝুঁকি আছে।`;
      }
    }

    const totalPreviousDueAmount = totalFeeAndSavingsDue + overdueInstallmentDueAmount;

    // Requested Loan Details
    const pendingLoanRequests = this.loanRequests.filter(
      (r) => r.memberId === member.id && r.status === 'PENDING'
    );
    const requestedInitialLoanAmount = Number(member.requestedInitialLoanAmount || 0);
    const latestRequestedAmount =
      pendingLoanRequests[0]?.requestedAmount ||
      pendingLoans[0]?.requestedAmount ||
      requestedInitialLoanAmount ||
      0;

    // Blockers & Warnings
    const hasActiveUnpaidLoan = activeLoans.length > 0 && currentOutstandingTotal > 0;
    const blockers: string[] = [...eligibility.missingReasons];
    const warnings: string[] = [];

    if (member.status !== 'ACTIVE') {
      blockers.push(`সদস্যের স্ট্যাটাস বর্তমানে ${member.status} (লোন বিতরণের জন্য ACTIVE হতে হবে)`);
    }
    if (hasActiveUnpaidLoan) {
      warnings.push(
        `সদস্যের বর্তমানে ${toBnNumber(activeLoans.length)}টি চলমান সক্রিয় ঋণ রয়েছে (বকেয়া: ৳ ${currentOutstandingTotal.toLocaleString()})।`
      );
    }
    if (overdueInstallmentsCount > 0) {
      warnings.push(
        `পূর্ববর্তী লোনের ${toBnNumber(overdueInstallmentsCount)}টি কিস্তি বকেয়া/মেয়াদোত্তীর্ণ আছে (মোট ৳ ${overdueInstallmentDueAmount.toLocaleString()})।`
      );
    }
    if (!hasNidFront || !hasNidBack) {
      warnings.push('সদস্যের NID কার্ডের ছবি (সামনে/পেছনে) সম্পূর্ণ আপলোড করা হয়নি।');
    }
    if (!kycVerified) {
      warnings.push('সদস্যের প্রোফাইলে অফিসের KYC ভেরিফিকেশন সিল এখনো চিহ্নিত করা হয়নি।');
    }
    if (pendingLoans.length > 0) {
      warnings.push(`ইতিমধ্যেই ${toBnNumber(pendingLoans.length)}টি লোন প্রস্তাবনা প্রক্রিয়াধীন রয়েছে।`);
    }

    const netFinancialPosition = currentSavingsBalance + dpsBalance - currentOutstandingTotal;
    const baseLimitFromSavings = Math.max(25000, currentSavingsBalance * 10);
    const suggestedMaxLoanLimit =
      performanceGrade === 'RISKY'
        ? Math.min(30000, baseLimitFromSavings)
        : Math.max(50000, Math.min(500000, baseLimitFromSavings));

    return {
      found: true,
      memberId: member.id,
      member,
      hasPhoto,
      hasNidNumber,
      hasNidFront,
      hasNidBack,
      hasAgreement,
      hasNominee,
      hasNomineeNid,
      hasGuarantor,
      hasGuarantorNid,
      hasMobile,
      hasLoginAccount,
      kycVerified,
      kycCompletionPercent,
      kycMissingItems,
      admissionRequired,
      admissionPaid,
      admissionDue,
      admissionCleared: eligibility.admissionPaid,
      insuranceRequired,
      insurancePaid,
      insuranceDue,
      insuranceCleared: eligibility.insurancePaid,
      initialSavingsRequired,
      initialSavingsPaid,
      initialSavingsDue,
      initialSavingsCleared: eligibility.initialSavingsPaid,
      totalSavingsDeposited,
      totalSavingsWithdrawn,
      currentSavingsBalance,
      dpsBalance,
      totalFeeAndSavingsDue,
      overdueInstallmentDueAmount,
      totalPreviousDueAmount,
      isNewBorrower,
      previousLoansCount: historicalOrActiveLoans.length,
      activeLoansCount: activeLoans.length,
      completedLoansCount: completedLoans.length,
      pendingApplicationsCount: pendingLoans.length,
      activeLoans,
      completedLoans,
      pendingLoans,
      totalPreviouslyDisbursed,
      totalPrincipalRepaid,
      totalProfitRepaid,
      currentOutstandingPrincipal,
      currentOutstandingTotal,
      totalInstallmentsDueSoFar,
      paidInstallmentsCount,
      overdueInstallmentsCount,
      onTimeRepaymentPercent,
      creditScore,
      performanceGrade,
      performanceLabelBn,
      performanceSummaryBn,
      requestedInitialLoanAmount,
      pendingLoanRequests,
      latestRequestedAmount,
      isFeeAndKycComplete: eligibility.isEligible && kycCompletionPercent >= 75,
      hasActiveUnpaidLoan,
      canIssueLoan: member.status !== 'ARCHIVED',
      canDisburseImmediately: eligibility.isEligible && member.status === 'ACTIVE',
      blockers,
      warnings,
      netFinancialPosition,
      suggestedMaxLoanLimit,
    };
  }

  // Loans
  public getAllLoans(): MemberLoan[] {
    return [...this.loans];
  }

  public getLoanById(id: string): MemberLoan | undefined {
    return this.loans.find((l) => l.id === id);
  }

  public getLoansByMemberId(memberId: string): MemberLoan[] {
    return this.loans.filter((l) => this.isSameMemberId(l.memberId, memberId));
  }

  public applyLoan(
    memberId: string,
    params:
      | {
          requestedAmount: number;
          tenureMonths?: number;
          durationMonths?: number;
          repaymentFrequency?: RepaymentFrequency;
          dueDayRule?: LoanDueDayRule;
          customDueDay?: number;
          disbursementDate?: string;
          installmentCount?: number;
          profitRatePercent?: number;
          calculationMethod?: 'FLAT' | 'REDUCING';
          firstInstallmentDate?: string;
          purpose: string;
          supportingDocuments?: string[];
          allowProposalWhenIncomplete?: boolean;
          actor?: string;
        }
      | number,
    legacyTenureMonths?: number,
    legacyPurpose?: string,
    legacyDocs?: string[]
  ): { success: boolean; loan?: MemberLoan; message: string } {
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    const allowProposalWhenIncomplete =
      typeof params === 'object' ? Boolean(params.allowProposalWhenIncomplete) : false;

    const eligibility = this.checkLoanEligibility(memberId);
    if (!eligibility.isEligible && !allowProposalWhenIncomplete) {
      return {
        success: false,
        message: `ঋণ আবেদনের প্রাথমিক শর্ত পূরণ হয়নি: ${eligibility.missingReasons.join(', ')}`,
      };
    }

    let requestedAmount = 50000;
    let installmentCount = 12;
    let profitRatePercent = 10;
    let calculationMethod: 'FLAT' | 'REDUCING' = 'FLAT';
    let repaymentFrequency: RepaymentFrequency = 'MONTHLY';
    let durationMonths = 12;
    let dueDayRule: LoanDueDayRule = 'DISBURSEMENT_DAY';
    let customDueDay: number | undefined = undefined;
    let plannedDisbursementDate: string | undefined = undefined;
    let firstInstallmentDate = getLocalTodayDateISO();
    let purpose = 'ব্যবসায়িক বিনিয়োগ';
    let supportingDocuments: string[] = [];

    if (typeof params === 'object') {
      requestedAmount = params.requestedAmount;
      repaymentFrequency = params.repaymentFrequency ?? 'MONTHLY';
      installmentCount = params.installmentCount ?? params.tenureMonths ?? 12;
      durationMonths =
        params.durationMonths ??
        params.tenureMonths ??
        (repaymentFrequency === 'WEEKLY'
          ? Math.max(1, Math.round((installmentCount * 12) / 52))
          : Math.ceil(installmentCount));
      dueDayRule = params.dueDayRule ?? 'DISBURSEMENT_DAY';
      customDueDay = params.customDueDay;
      plannedDisbursementDate = params.disbursementDate?.trim() || undefined;
      profitRatePercent = params.profitRatePercent ?? 10;
      calculationMethod = params.calculationMethod ?? 'FLAT';
      firstInstallmentDate =
        params.firstInstallmentDate?.trim() ||
        computeFirstInstallmentDateFromDisbursement({
          disbursementDate: plannedDisbursementDate || getLocalTodayDateISO(),
          repaymentFrequency,
          dueDayRule,
          customDueDay,
        });
      purpose = params.purpose;
      supportingDocuments = params.supportingDocuments ?? [];
    } else {
      requestedAmount = params;
      installmentCount = legacyTenureMonths ?? 12;
      durationMonths = Math.ceil(installmentCount);
      purpose = legacyPurpose || 'ব্যবসায়িক বিনিয়োগ';
      supportingDocuments = legacyDocs || [];
    }

    const calc = calculateLoan({
      principal: requestedAmount,
      profitRatePercent,
      installmentCount,
      calculationMethod,
      firstInstallmentDate,
      repaymentFrequency,
      durationMonths,
      dueDayRule,
      customDueDay,
    });

    const dueWindowLabel = getDueWindowLabelBn({
      repaymentFrequency,
      dueDayRule,
      customDueDay,
      disbursementDate: plannedDisbursementDate,
      firstInstallmentDate,
    });

    const maxLoanNum = this.loans.reduce((max, l) => {
      const match = /^LN-(\d+)$/i.exec(String(l.id || '').trim());
      return match ? Math.max(max, parseInt(match[1], 10)) : max;
    }, 0);
    let nextLoanNum = maxLoanNum + 1;
    let loanId = `LN-${String(nextLoanNum).padStart(6, '0')}`;
    while (this.loans.some((l) => l.id === loanId)) {
      nextLoanNum += 1;
      loanId = `LN-${String(nextLoanNum).padStart(6, '0')}`;
    }

    const newLoan: MemberLoan = {
      id: loanId,
      memberId,
      memberName: member.fullNameBn,
      requestedAmount,
      approvedAmount: requestedAmount,
      tenureMonths: durationMonths,
      durationMonths,
      repaymentFrequency,
      dueDayRule,
      customDueDay,
      dueWindowLabel,
      plannedDisbursementDate,
      installmentCount,
      calculationMethod,
      firstInstallmentDate,
      profitRatePercent,
      totalProfitAmount: calc.totalProfitAmount,
      totalPayableAmount: calc.totalPayableAmount,
      monthlyInstallmentAmount: calc.regularInstallmentAmount,
      regularInstallmentAmount: calc.regularInstallmentAmount,
      lastInstallmentAmount: calc.lastInstallmentAmount,
      totalInstallments: calc.totalPaymentCount,
      installmentsPaidCount: 0,
      schedule: calc.schedule,
      loanStatus: 'SUBMITTED',
      purpose,
      totalPrincipalRepaid: 0,
      totalProfitRepaid: 0,
      outstandingPrincipal: requestedAmount,
      outstandingTotal: calc.totalPayableAmount,
      supportingDocuments,
      memberConsentStatus: 'PENDING',
    };

    unmarkDocDeletedTombstone('loans', loanId);
    this.loans.unshift(newLoan);
    this.saveLoans();

    const freqBn = repaymentFrequency === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক';
    this.logAudit(
      params && typeof params === 'object' && params.actor ? params.actor : member.fullNameBn,
      'ঋণ আবেদন জমা',
      loanId,
      `৳ ${requestedAmount} টাকার ${freqBn} ঋণ আবেদন (${formatLoanDurationLabelBn(durationMonths)}, ${installmentCount} কিস্তি, মোট পরিশোধযোগ্য: ৳ ${calc.totalPayableAmount})`
    );

    return { success: true, loan: newLoan, message: 'ঋণ আবেদন সফলভাবে দাখিল হয়েছে।' };
  }

  // Member Portal Loan Application Queue (Must be reviewed & accepted by Admin before creating a Loan record)
  public getAllLoanRequests(): LoanRequest[] {
    return [...this.loanRequests];
  }

  public getLoanRequestsByMember(memberId: string): LoanRequest[] {
    return this.loanRequests.filter((r) => this.isSameMemberId(r.memberId, memberId));
  }

  public submitLoanRequest(params: {
    memberId: string;
    requestedAmount: number;
    tenureMonths?: number;
    durationMonths?: number;
    repaymentFrequency?: RepaymentFrequency;
    installmentCount?: number;
    calculationMethod?: 'FLAT' | 'REDUCING';
    profitRatePercent?: number;
    purpose: string;
    supportingDocuments?: string[];
  }): { success: boolean; request?: LoanRequest; message: string } {
    const member = this.getMemberById(params.memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    const eligibility = this.checkLoanEligibility(params.memberId);
    if (!eligibility.isEligible) {
      return {
        success: false,
        message: `ঋণ আবেদনের প্রাথমিক শর্ত পূরণ হয়নি: ${eligibility.missingReasons.join(', ')}`,
      };
    }

    if (params.requestedAmount <= 0) {
      return { success: false, message: 'ঋণের পরিমাণ ০ টাকার বেশি হতে হবে।' };
    }

    const existingPending = this.loanRequests.find(
      (r) => r.memberId === params.memberId && r.status === 'PENDING'
    );
    if (existingPending) {
      return {
        success: false,
        message: 'আপনার একটি ঋণ আবেদনের রিকোয়েস্ট ইতিমধ্যেই অনুমোদনের অপেক্ষায় আছে।',
      };
    }

    const now = new Date();
    const reqId = `REQ-LON-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const freq: RepaymentFrequency = params.repaymentFrequency ?? 'MONTHLY';
    const durMonths = params.durationMonths ?? params.tenureMonths ?? 12;
    const instCount =
      params.installmentCount ??
      (freq === 'WEEKLY' ? (durMonths === 6 ? 26 : durMonths === 12 ? 52 : Math.round((durMonths * 52) / 12)) : durMonths);

    const newReq: LoanRequest = {
      id: reqId,
      memberId: member.id,
      memberName: member.fullNameBn,
      memberUserId: member.userId,
      requestedAmount: params.requestedAmount,
      tenureMonths: durMonths,
      durationMonths: durMonths,
      repaymentFrequency: freq,
      installmentCount: instCount,
      calculationMethod: params.calculationMethod ?? 'FLAT',
      profitRatePercent: params.profitRatePercent ?? 10,
      purpose: params.purpose || 'ব্যবসায়িক বিনিয়োগ',
      supportingDocuments: params.supportingDocuments ?? [],
      submittedDate: getLocalTodayDateISO(),
      submittedTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'PENDING',
    };

    this.loanRequests.unshift(newReq);
    this.saveLoanRequests();

    const freqLabel = freq === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক';
    this.logAudit(
      member.fullNameBn,
      'ঋণ আবেদনের রিকোয়েস্ট দাখিল',
      reqId,
      `৳ ${params.requestedAmount.toLocaleString()} (${freqLabel}, ${durMonths} মাস, ${instCount} কিস্তি) ঋণের রিকোয়েস্ট অনুমোদনের জন্য পাঠানো হয়েছে`
    );

    broadcastNotificationEvent({
      id: reqId,
      kind: 'MEMBER_REQUEST',
      title: `নতুন ঋণ আবেদন রিকোয়েস্ট: ${member.fullNameBn}`,
      message: `৳ ${params.requestedAmount.toLocaleString()} (${freqLabel} · ${durMonths} মাস) ঋণের আবেদন অনুমোদনের অপেক্ষায়।`,
      audience: 'STAFF',
      priority: 'HIGH',
    });

    return {
      success: true,
      request: newReq,
      message: 'ঋণ আবেদনের রিকোয়েস্ট সমিতির অফিসে পাঠানো হয়েছে। যাচাই করে একসেপ্ট করলে অনুমোদন প্রক্রিয়া সম্পন্ন হবে।',
    };
  }

  public approveLoanRequest(
    requestId: string,
    actor: string,
    options?: {
      approvedAmount?: number;
      installmentCount?: number;
      durationMonths?: number;
      repaymentFrequency?: RepaymentFrequency;
      profitRatePercent?: number;
      calculationMethod?: 'FLAT' | 'REDUCING';
      purpose?: string;
      reviewNote?: string;
    }
  ): { success: boolean; loan?: MemberLoan; message: string } {
    const req = this.loanRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'ঋণ আবেদনের রিকোয়েস্ট পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') {
      return { success: false, message: 'এই ঋণ রিকোয়েস্টটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };
    }

    const loanRes = this.applyLoan(req.memberId, {
      requestedAmount: options?.approvedAmount ?? req.requestedAmount,
      installmentCount: options?.installmentCount ?? req.installmentCount,
      tenureMonths: options?.durationMonths ?? req.durationMonths ?? req.tenureMonths,
      durationMonths: options?.durationMonths ?? req.durationMonths ?? req.tenureMonths,
      repaymentFrequency: options?.repaymentFrequency ?? req.repaymentFrequency ?? 'MONTHLY',
      profitRatePercent: options?.profitRatePercent ?? req.profitRatePercent,
      calculationMethod: options?.calculationMethod ?? req.calculationMethod,
      purpose: options?.purpose ?? req.purpose,
      supportingDocuments: req.supportingDocuments,
    });

    if (!loanRes.success || !loanRes.loan) {
      return { success: false, message: loanRes.message };
    }

    req.status = 'APPROVED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = options?.reviewNote || 'অফিস কর্তৃক যাচাই ও ঋণ আবেদন একসেপ্ট করা হয়েছে';
    req.createdLoanId = loanRes.loan.id;
    this.saveLoanRequests();

    this.logAudit(
      actor,
      'ঋণ রিকোয়েস্ট একসেপ্ট',
      req.id,
      `${req.memberName}-এর ৳ ${(options?.approvedAmount ?? req.requestedAmount).toLocaleString()} ঋণ আবেদন একসেপ্ট করে ফাইল #${loanRes.loan.id} তৈরি করা হয়েছে`
    );

    return {
      success: true,
      loan: loanRes.loan,
      message: `ঋণ আবেদন একসেপ্ট করা হয়েছে এবং ঋণ ফাইল #${loanRes.loan.id} তৈরি হয়েছে।`,
    };
  }

  public rejectLoanRequest(
    requestId: string,
    actor: string,
    reason: string = 'তথ্য অসামঞ্জস্যপূর্ণ বা শর্ত অপূর্ণ'
  ): { success: boolean; message: string } {
    const req = this.loanRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'ঋণ আবেদনের রিকোয়েস্ট পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') {
      return { success: false, message: 'এই ঋণ রিকোয়েস্টটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };
    }

    req.status = 'REJECTED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reason;
    this.saveLoanRequests();

    this.logAudit(actor, 'ঋণ রিকোয়েস্ট বাতিল', req.id, `বাতিলের কারণ: ${reason}`);
    return { success: true, message: 'ঋণ আবেদনের রিকোয়েস্ট বাতিল করা হয়েছে।' };
  }

  public updateLoanProposal(
    loanId: string,
    params: {
      requestedAmount: number;
      installmentCount: number;
      profitRatePercent: number;
      calculationMethod: 'FLAT' | 'REDUCING';
      firstInstallmentDate: string;
      repaymentFrequency?: RepaymentFrequency;
      durationMonths?: number;
      dueDayRule?: LoanDueDayRule;
      customDueDay?: number;
      plannedDisbursementDate?: string;
      purpose?: string;
      actor: string;
      editReason?: string;
    }
  ): { success: boolean; loan?: MemberLoan; message: string } {
    const loan = this.getLoanById(loanId);
    if (!loan) return { success: false, message: 'ঋণ ফাইল পাওয়া যায়নি।' };
    if (loan.loanStatus !== 'SUBMITTED' && loan.loanStatus !== 'PENDING_APPROVAL') {
      return { success: false, message: 'অনুমোদিত বা সক্রিয় ঋণ ফাইল সম্পাদনা করা যাবে না।' };
    }

    const freq = params.repaymentFrequency ?? loan.repaymentFrequency ?? 'MONTHLY';
    const durMonths = params.durationMonths ?? loan.durationMonths ?? loan.tenureMonths ?? Math.ceil(params.installmentCount);
    const rule = params.dueDayRule ?? loan.dueDayRule ?? 'DISBURSEMENT_DAY';
    const cDay = params.customDueDay !== undefined ? params.customDueDay : loan.customDueDay;

    const calc = calculateLoan({
      principal: params.requestedAmount,
      profitRatePercent: params.profitRatePercent,
      installmentCount: params.installmentCount,
      calculationMethod: params.calculationMethod,
      firstInstallmentDate: params.firstInstallmentDate,
      repaymentFrequency: freq,
      durationMonths: durMonths,
      dueDayRule: rule,
      customDueDay: cDay,
    });

    loan.requestedAmount = params.requestedAmount;
    loan.approvedAmount = params.requestedAmount;
    loan.installmentCount = params.installmentCount;
    loan.durationMonths = durMonths;
    loan.tenureMonths = durMonths;
    loan.repaymentFrequency = freq;
    loan.dueDayRule = rule;
    loan.customDueDay = cDay;
    if (params.plannedDisbursementDate) {
      loan.plannedDisbursementDate = params.plannedDisbursementDate;
    }
    loan.dueWindowLabel = getDueWindowLabelBn({
      repaymentFrequency: freq,
      dueDayRule: rule,
      customDueDay: cDay,
      disbursementDate: loan.plannedDisbursementDate,
      firstInstallmentDate: params.firstInstallmentDate,
    });
    loan.profitRatePercent = params.profitRatePercent;
    loan.calculationMethod = params.calculationMethod;
    loan.firstInstallmentDate = params.firstInstallmentDate;
    loan.totalProfitAmount = calc.totalProfitAmount;
    loan.totalPayableAmount = calc.totalPayableAmount;
    loan.monthlyInstallmentAmount = calc.regularInstallmentAmount;
    loan.regularInstallmentAmount = calc.regularInstallmentAmount;
    loan.lastInstallmentAmount = calc.lastInstallmentAmount;
    loan.totalInstallments = calc.totalPaymentCount;
    loan.outstandingPrincipal = params.requestedAmount;
    loan.outstandingTotal = calc.totalPayableAmount;
    loan.schedule = calc.schedule;
    if (params.purpose) loan.purpose = params.purpose;

    loan.memberConsentStatus = 'PENDING';
    loan.memberConsentDate = undefined;
    loan.memberConsentNote = undefined;

    this.saveLoans();

    this.logAudit(
      params.actor,
      'ঋণ প্রস্তাবনা সম্পাদনা',
      loanId,
      `ঋণ পরিমাণ ৳ ${params.requestedAmount}, কিস্তি ${params.installmentCount} (${freq === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'}), মেয়াদ ${durMonths} মাস, মোট পরিশোধযোগ্য ৳ ${calc.totalPayableAmount} এ হালনাগাদ করা হয়েছে। কারণ: ${params.editReason || 'দাপ্তরিক পুনর্বিবেচনা'}`
    );

    return { success: true, loan, message: 'ঋণ প্রস্তাবনা সফলভাবে হালনাগাদ করা হয়েছে।' };
  }

  public updateLoanProposalManual(
    loanId: string,
    params: {
      approvedAmount: number;
      installmentCount: number;
      monthlyInstallmentAmount: number;
      totalProfitAmount: number;
      totalPayableAmount: number;
      firstInstallmentDate: string;
      repaymentFrequency?: RepaymentFrequency;
      durationMonths?: number;
      dueDayRule?: LoanDueDayRule;
      customDueDay?: number;
      purpose?: string;
      actor: string;
      editReason?: string;
    }
  ): { success: boolean; loan?: MemberLoan; message: string } {
    const loan = this.getLoanById(loanId);
    if (!loan) return { success: false, message: 'ঋণ ফাইল পাওয়া যায়নি।' };
    if (loan.loanStatus !== 'SUBMITTED' && loan.loanStatus !== 'PENDING_APPROVAL') {
      return { success: false, message: 'অনুমোদিত বা সক্রিয় ঋণ ফাইল সম্পাদনা করা যাবে না।' };
    }

    const freq = params.repaymentFrequency ?? loan.repaymentFrequency ?? 'MONTHLY';
    const durMonths = params.durationMonths ?? loan.durationMonths ?? loan.tenureMonths;
    const rule = params.dueDayRule ?? loan.dueDayRule ?? 'DISBURSEMENT_DAY';
    const cDay = params.customDueDay !== undefined ? params.customDueDay : loan.customDueDay;

    const validPrincipal = Math.max(1000, Number(params.approvedAmount) || 0);
    const validCount = Math.max(1, Number(params.installmentCount) || 12);
    const isFractional = validCount % 1 !== 0;
    const fullCount = Math.floor(validCount);
    const totalPayments = isFractional ? fullCount + 1 : fullCount;

    const totalPayable = Math.max(
      validPrincipal,
      Number(params.totalPayableAmount) || (validPrincipal + (Number(params.totalProfitAmount) || 0))
    );
    const totalProfit = Math.max(0, Number(params.totalProfitAmount) || (totalPayable - validPrincipal));
    const regularInstallment = Math.max(
      1,
      Number(params.monthlyInstallmentAmount) || Math.round(totalPayable / validCount)
    );

    const lastInstallment = isFractional
      ? Math.max(0, totalPayable - (regularInstallment * fullCount))
      : Math.max(0, totalPayable - (regularInstallment * (totalPayments - 1)));

    const anchorDay =
      freq === 'MONTHLY'
        ? getRuleTargetDay(params.firstInstallmentDate, rule, cDay)
        : undefined;

    const schedule: LoanScheduleInstallment[] = [];
    let remainingPayable = totalPayable;
    let remainingPrincipal = validPrincipal;

    for (let i = 1; i <= totalPayments; i++) {
      const isLast = i === totalPayments;
      const isHalf = isFractional && isLast;
      const currentInstAmount = isLast ? lastInstallment : regularInstallment;

      let principalPart = 0;
      let profitPart = 0;

      if (isLast) {
        principalPart = remainingPrincipal;
        profitPart = Math.max(0, currentInstAmount - principalPart);
      } else {
        const ratio = totalPayable > 0 ? validPrincipal / totalPayable : 0;
        principalPart = Math.min(remainingPrincipal, Math.round(currentInstAmount * ratio));
        profitPart = Math.max(0, currentInstAmount - principalPart);
      }

      remainingPayable = Math.max(0, remainingPayable - currentInstAmount);
      remainingPrincipal = Math.max(0, remainingPrincipal - principalPart);

      const dueDate = getInstallmentDueDateForStep(
        params.firstInstallmentDate,
        i,
        freq,
        anchorDay
      );

      const freqPrefix = freq === 'WEEKLY' ? 'সাপ্তাহিক কিস্তি' : 'কিস্তি নং';
      let label = `${freqPrefix} ${toBnNumber(i)}`;
      if (isHalf) {
        label = `শেষ কিস্তি (${toBnNumber(i)}ম - অর্ধেক কিস্তি)`;
      } else if (isLast) {
        label = `সর্বশেষ কিস্তি (${toBnNumber(i)}ম)`;
      }

      schedule.push({
        installmentNumber: i,
        label,
        dueDate,
        isFractional: isHalf,
        fractionWeight: isHalf ? 0.5 : 1,
        principalAmount: principalPart,
        profitAmount: profitPart,
        totalAmount: currentInstAmount,
        paidAmount: 0,
        status: 'PENDING',
      });
    }

    loan.requestedAmount = validPrincipal;
    loan.approvedAmount = validPrincipal;
    loan.installmentCount = validCount;
    loan.repaymentFrequency = freq;
    loan.durationMonths = durMonths || Math.ceil(validCount);
    loan.tenureMonths = loan.durationMonths;
    loan.dueDayRule = rule;
    loan.customDueDay = cDay;
    loan.dueWindowLabel = getDueWindowLabelBn({
      repaymentFrequency: freq,
      dueDayRule: rule,
      customDueDay: cDay,
      disbursementDate: loan.plannedDisbursementDate,
      firstInstallmentDate: params.firstInstallmentDate,
    });
    loan.firstInstallmentDate = params.firstInstallmentDate;
    loan.totalProfitAmount = totalProfit;
    loan.totalPayableAmount = totalPayable;
    loan.monthlyInstallmentAmount = regularInstallment;
    loan.regularInstallmentAmount = regularInstallment;
    loan.lastInstallmentAmount = lastInstallment;
    loan.totalInstallments = totalPayments;
    loan.outstandingPrincipal = validPrincipal;
    loan.outstandingTotal = totalPayable;
    loan.schedule = schedule;
    if (params.purpose) loan.purpose = params.purpose;

    loan.memberConsentStatus = 'PENDING';
    loan.memberConsentDate = undefined;
    loan.memberConsentNote = undefined;

    this.saveLoans();

    this.logAudit(
      params.actor,
      'ঋণ কিস্তি ও মুনাফা ম্যানুয়ালি নির্ধারণ',
      loanId,
      `ম্যানুয়ালি নির্ধারিত: মূলধন ৳${validPrincipal}, মুনাফা ৳${totalProfit}, মোট পরিশোধ ৳${totalPayable}, কিস্তি ৳${regularInstallment} (${validCount} ${freq === 'WEEKLY' ? 'সাপ্তাহিক' : 'মাসিক'} কিস্তি)। কারণ: ${params.editReason || 'ম্যানুয়াল এন্ট্রি'}`
    );

    return { success: true, loan, message: 'ঋণের কিস্তি ও মুনাফা সফলভাবে ম্যানুয়ালি নির্ধারিত হয়েছে।' };
  }

  public recordMemberConsent(
    loanId: string,
    actor: string,
    note?: string
  ): { success: boolean; message: string; loan?: MemberLoan } {
    const loan = this.getLoanById(loanId);
    if (!loan) return { success: false, message: 'ঋণ ফাইল পাওয়া যায়নি।' };

    loan.memberConsentStatus = 'CONSENTED';
    loan.memberConsentDate = new Date().toISOString();
    loan.memberConsentGivenBy = actor;
    loan.memberConsentNote = note || 'সদস্য কর্তৃক সকল আর্থিক শর্ত ও কিস্তির হিসাব পড়ে সম্মতি প্রদান করা হয়েছে।';

    this.saveLoans();

    this.logAudit(
      actor,
      'সদস্যের ঋণ সম্মতি রেকর্ড',
      loanId,
      `সদস্য কর্তৃক ৳ ${loan.totalPayableAmount} মোট পরিশোধযোগ্য অর্থের কিস্তি সময়সূচিতে সম্মতি নথিভুক্ত করা হয়েছে।`
    );

    return { success: true, message: 'সদস্যের ঋণ সম্মতিপত্র সফলভাবে রেকর্ড করা হয়েছে।', loan };
  }

  /**
   * Computes current Somiti liquid fund balance (live provider or localStorage fallback).
   */
  public getSomitiAvailableFund(): SomitiFundCheckSnapshot {
    if (registeredSomitiFundProvider) {
      return registeredSomitiFundProvider();
    }

    const admissionFees = this.members.reduce((sum, m) => sum + (m.admissionFeePaid || 0), 0);
    const insuranceCollected = this.members.reduce((sum, m) => sum + (m.insuranceFeePaid || 0), 0);
    const savingsDeposited = this.members.reduce((sum, m) => sum + (m.totalSavingsDeposits || 0), 0);
    const savingsWithdrawn = this.members.reduce((sum, m) => sum + (m.totalSavingsWithdrawals || 0), 0);

    const activeOrCompletedLoans = this.loans.filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
    );
    const loanDisbursed = activeOrCompletedLoans.reduce((sum, l) => sum + (l.approvedAmount || 0), 0);
    const loanPrincipalRecovered = activeOrCompletedLoans.reduce((sum, l) => sum + (l.totalPrincipalRepaid || 0), 0);
    const loanProfitRecovered = activeOrCompletedLoans.reduce((sum, l) => sum + (l.totalProfitRepaid || 0), 0);
    const totalInstallmentsRecovered = loanPrincipalRecovered + loanProfitRecovered;

    let partnerDeposits = 0;
    let partnerWithdrawals = 0;
    let businessCap = 0;
    let businessProfit = 0;
    let generalExpenses = 0;

    try {
      if (typeof localStorage !== 'undefined') {
        const invRaw = localStorage.getItem('bbl_partner_investments_v1');
        if (invRaw) {
          const invs = JSON.parse(invRaw);
          if (Array.isArray(invs)) {
            partnerDeposits = invs
              .filter((i: any) => i.approvalStatus === 'APPROVED' || i.status === 'ACTIVE' || i.status === 'CONFIRMED')
              .reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0);
          }
        }
        const wthRaw = localStorage.getItem('bbl_partner_withdrawals_v1');
        if (wthRaw) {
          const wths = JSON.parse(wthRaw);
          if (Array.isArray(wths)) {
            partnerWithdrawals = wths
              .filter((w: any) => w.status === 'APPROVED')
              .reduce((s: number, w: any) => s + (Number(w.requestedAmount) || 0), 0);
          }
        }
        const bizRaw = localStorage.getItem('bbl_biz_enterprises_v2');
        if (bizRaw) {
          const bizs = JSON.parse(bizRaw);
          if (Array.isArray(bizs)) {
            const salesRaw = localStorage.getItem('bbl_biz_sales_v2');
            const finRaw = localStorage.getItem('bbl_biz_financials_v2');
            const salesList = salesRaw ? JSON.parse(salesRaw) : [];
            const finList = finRaw ? JSON.parse(finRaw) : [];

            bizs.forEach((b: any) => {
              businessCap += Number(b.initialCapital) || 0;
              const bSales = Array.isArray(salesList)
                ? salesList.filter((s: any) => s.businessId === b.id && s.status === 'COMPLETED')
                : [];
              const bExpenses = Array.isArray(finList)
                ? finList.filter((f: any) => f.businessId === b.id && f.type === 'EXPENSE')
                : [];
              const totalSales = bSales.reduce((s: number, x: any) => s + (Number(x.grandTotal) || 0), 0);
              const totalCogs = bSales.reduce(
                (s: number, x: any) =>
                  s +
                  (Array.isArray(x.items)
                    ? x.items.reduce(
                        (isum: number, it: any) =>
                          isum + (Number(it.quantity) || 0) * (Number(it.purchasePrice) || 0),
                        0
                      )
                    : 0),
                0
              );
              const totalExp = bExpenses.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
              businessProfit += totalSales - totalCogs - totalExp;
            });
          }
        }
        const trxRaw = localStorage.getItem('bbl_transactions_v1');
        if (trxRaw) {
          const trxs = JSON.parse(trxRaw);
          if (Array.isArray(trxs)) {
            generalExpenses = trxs
              .filter(
                (t: any) =>
                  !t.id?.startsWith('TRX-CONTRA') &&
                  !t.transactionType?.includes('কন্ট্রা') &&
                  (t.referenceType === 'EXPENSE' ||
                    t.transactionType?.toLowerCase().includes('খরচ') ||
                    t.transactionType?.toLowerCase().includes('ব্যয়'))
              )
              .reduce((s: number, t: any) => s + (Number(t.amount) || 0), 0);
          }
        }
      }
    } catch {}

    const memberInflows = admissionFees + insuranceCollected + totalInstallmentsRecovered + savingsDeposited;
    const businessNetImpact = businessProfit - businessCap;

    const availableFundBalance =
      partnerDeposits -
      partnerWithdrawals +
      memberInflows -
      loanDisbursed -
      generalExpenses -
      savingsWithdrawn +
      businessNetImpact;

    const totalFundBalance =
      partnerDeposits -
      partnerWithdrawals +
      savingsDeposited +
      insuranceCollected +
      admissionFees +
      businessNetImpact -
      savingsWithdrawn;

    return {
      availableFundBalance,
      totalFundBalance,
      partnerDeposits,
      partnerWithdrawals,
      memberInflows,
      loanDisbursed,
      generalExpenses,
      businessNetImpact,
    };
  }

  public getNextMemberReceiptNumber(): string {
    let maxSerial = getMemberReceiptSerialFloor();
    const consider = (val?: string, isDisb?: boolean) => {
      if (!val || isDisb) return;
      const clean = String(val).trim();
      if (/^LV-/i.test(clean) || /^RCP-/i.test(clean)) return;
      if (/^\d{1,7}$/.test(clean)) {
        const n = parseInt(clean, 10);
        if (n > maxSerial) maxSerial = n;
      }
    };

    this.receipts.forEach((r) => consider(r.receiptNumber, this.isDisbursementReceiptRecord(r)));
    this.paymentRequests.forEach((p) => consider(p.generatedReceiptNumber));
    let nextCandidate = maxSerial + 1;
    while (isMemberReceiptNumberRetired(String(nextCandidate))) {
      nextCandidate += 1;
    }
    return String(nextCandidate);
  }

  public getNextLoanVoucherNumber(): string {
    let maxSerial = 0;
    const consider = (val?: string) => {
      if (!val) return;
      const m = /^LV-(\d+)$/i.exec(String(val).trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSerial) maxSerial = n;
      }
    };
    this.receipts.forEach((r) => consider(r.receiptNumber));
    return `LV-${String(maxSerial + 1).padStart(3, '0')}`;
  }

  public findConflictingMonthlyInstallmentReceipt(
    memberId: string,
    dateStr: string,
    loanId?: string,
    excludeReceiptNumber?: string
  ): OfficialReceipt | undefined {
    const cleanDate = String(dateStr || '').trim();
    if (!/^\d{4}-\d{2}/.test(cleanDate)) return undefined;
    const monthKey = cleanDate.slice(0, 7);

    const targetLoan = loanId
      ? this.getLoanById(loanId)
      : this.getLoansByMemberId(memberId).find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE');
    if (targetLoan?.repaymentFrequency === 'WEEKLY') return undefined;

    const activeLoansCount = this.loans.filter(
      (l) =>
        l.memberId === memberId &&
        (l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE')
    ).length;

    return this.receipts.find((r) => {
      if (r.postedStatus === 'REVERSED') return false;
      if (r.type !== 'LOAN_INSTALLMENT') return false;
      if (this.isDisbursementReceiptRecord(r)) return false;
      if (excludeReceiptNumber && r.receiptNumber === excludeReceiptNumber) return false;
      if (r.memberId !== memberId) return false;
      if (targetLoan) {
        const belongs = r.loanId === targetLoan.id || (!r.loanId && activeLoansCount === 1);
        if (!belongs) return false;
      }
      if (this.getReceiptCategoryAmounts(r).installmentAmt <= 0) return false;
      return String(r.paymentDate || '').trim().slice(0, 7) === monthKey;
    });
  }

  public isMemberReceiptNumberUsed(receiptNo: string, ignoreReceiptNo?: string): boolean {
    const target = (receiptNo || '').trim();
    const ignore = (ignoreReceiptNo || '').trim();
    if (!target) return false;
    if (isMemberReceiptNumberRetired(target)) return true;
    return this.receipts.some((r) => r.receiptNumber === target && r.receiptNumber !== ignore);
  }

  public approveAndDisburseLoan(
    loanId: string,
    actor: string,
    options?: {
      disbursementMethod?: PaymentMethod;
      disbursementRef?: string;
      notes?: string;
      disbursementDate?: string;
      dueDayRule?: LoanDueDayRule;
      customDueDay?: number;
      repaymentFrequency?: RepaymentFrequency;
      receiptNumber?: string;
    }
  ): { success: boolean; message: string; transaction?: TransactionRecord } {
    const loan = this.getLoanById(loanId);
    if (!loan) return { success: false, message: 'ঋণ ফাইল পাওয়া যায়নি।' };
    if (loan.loanStatus !== 'SUBMITTED' && loan.loanStatus !== 'PENDING_APPROVAL') {
      return { success: false, message: 'এই ঋণ ফাইলটি বর্তমানে অনুমোদনের উপযোগী অবস্থায় নেই।' };
    }

    const eligibility = this.checkLoanEligibility(loan.memberId);
    if (!eligibility.isEligible) {
      return {
        success: false,
        message: `ঋণ বিতরণ স্থগিত: লোন একাউন্ট অসম্পূর্ণ। ${eligibility.missingReasons.join('; ')}। পূর্বে বকেয়া পূরণ অথবা মওকুফ করুন।`,
      };
    }

    if (loan.memberConsentStatus !== 'CONSENTED') {
      return {
        success: false,
        message: 'ঋণ বিতরণ স্থগিত: সদস্যের আনুষ্ঠানিক সম্মতি (Consent) এখনও রেকর্ড করা হয়নি। বিতরণের পূর্বে সদস্যের সম্মতি গ্রহণ করুন।',
      };
    }

    const fundSnapshot = this.getSomitiAvailableFund();
    if (fundSnapshot.availableFundBalance < loan.approvedAmount) {
      const shortfall = Math.max(0, loan.approvedAmount - fundSnapshot.availableFundBalance);
      return {
        success: false,
        message: `ঋণ বিতরণ স্থগিত: সমিতির ফান্ডে পর্যাপ্ত টাকা নেই! বর্তমান ফান্ড: ৳ ${fundSnapshot.availableFundBalance.toLocaleString()}, প্রয়োজনীয় মূলধন: ৳ ${loan.approvedAmount.toLocaleString()}, ঘাটতি: ৳ ${shortfall.toLocaleString()}। আগে সমিতির ফান্ডে মূলধন বা কালেকশন জমা করুন।`,
      };
    }

    const disbursementMethod = options?.disbursementMethod || 'CASH';
    const disbursementRef =
      options?.disbursementRef ||
      `DISB-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;
    const effectiveDisbursementDate =
      options?.disbursementDate?.trim() || loan.plannedDisbursementDate || getLocalTodayDateISO();
    const freq: RepaymentFrequency = options?.repaymentFrequency ?? loan.repaymentFrequency ?? 'MONTHLY';
    const rule: LoanDueDayRule = options?.dueDayRule ?? loan.dueDayRule ?? 'DISBURSEMENT_DAY';
    const cDay = options?.customDueDay !== undefined ? options.customDueDay : loan.customDueDay;

    loan.loanStatus = 'ACTIVE';
    loan.approvedBy = actor;
    loan.finalApprovedBy = actor;
    loan.approvalDate = effectiveDisbursementDate;
    loan.disbursementDate = effectiveDisbursementDate;
    loan.plannedDisbursementDate = effectiveDisbursementDate;
    loan.disbursedBy = actor;
    loan.disbursementMethod = disbursementMethod;
    loan.disbursementRef = disbursementRef;
    loan.repaymentFrequency = freq;
    loan.dueDayRule = rule;
    loan.customDueDay = cDay;

    const firstDue = computeFirstInstallmentDateFromDisbursement({
      disbursementDate: effectiveDisbursementDate,
      repaymentFrequency: freq,
      dueDayRule: rule,
      customDueDay: cDay,
    });
    const anchorDay =
      freq === 'MONTHLY'
        ? getRuleTargetDay(effectiveDisbursementDate, rule, cDay)
        : undefined;

    loan.dueWindowLabel = getDueWindowLabelBn({
      repaymentFrequency: freq,
      dueDayRule: rule,
      customDueDay: cDay,
      disbursementDate: effectiveDisbursementDate,
      firstInstallmentDate: firstDue,
    });

    if (loan.schedule && loan.schedule.length > 0) {
      loan.schedule = loan.schedule.map((item, idx) => ({
        ...item,
        dueDate: getInstallmentDueDateForStep(firstDue, idx + 1, freq, anchorDay),
      }));
      loan.firstInstallmentDate = loan.schedule[0].dueDate;
      loan.nextInstallmentDueDate = loan.schedule[0].dueDate;
    } else {
      loan.firstInstallmentDate = firstDue;
      loan.nextInstallmentDueDate = firstDue;
    }

    // Update member record snapshot
    const member = this.getMemberById(loan.memberId);
    if (member) {
      member.activeLoanId = loan.id;
      member.totalLoansTakenCount = (member.totalLoansTakenCount || 0) + 1;
      member.totalLoanDisbursedAmount = (member.totalLoanDisbursedAmount || 0) + loan.approvedAmount;
      member.currentLoanOutstanding = (member.currentLoanOutstanding || 0) + loan.approvedAmount;
      member.nextInstallmentDate = loan.nextInstallmentDueDate;
      member.nextInstallmentAmount = loan.regularInstallmentAmount || loan.monthlyInstallmentAmount;
      member.updatedAt = new Date().toISOString();
      this.saveMembers();
    }

    this.saveLoans();

    // Financial Posting: Loan Disbursement (separate LV- voucher sequence, strictly 1 per loan)
    const existingDisbVoucher = this.receipts.find(
      (r) =>
        r.postedStatus !== 'REVERSED' &&
        r.type === 'LOAN_INSTALLMENT' &&
        this.isDisbursementReceiptRecord(r) &&
        (r.loanId === loan.id ||
          (r.memberId === loan.memberId &&
            Math.abs((Number(r.amount) || 0) - loan.approvedAmount) < 1 &&
            r.paymentDate === effectiveDisbursementDate))
    );
    const customLoanRcp = options?.receiptNumber?.trim();
    const trxId =
      existingDisbVoucher?.transactionId ||
      `TRX-${Date.now().toString().slice(-8)}-${Math.floor(100 + Math.random() * 900)}`;
    const rcpId = existingDisbVoucher
      ? existingDisbVoucher.receiptNumber
      : customLoanRcp && !this.isMemberReceiptNumberUsed(customLoanRcp)
      ? customLoanRcp
      : this.getNextLoanVoucherNumber();
    const trx: TransactionRecord = {
      id: trxId,
      date: effectiveDisbursementDate,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      referenceType: 'LOAN',
      referenceId: loan.id,
      referenceName: `${loan.memberName} (${loan.memberId})`,
      transactionType: 'ঋণ বিতরণ (Disbursement)',
      amount: loan.approvedAmount,
      paymentMethod: disbursementMethod,
      debitAccount: '1201-Principal Receivable',
      creditAccount: disbursementMethod === 'CASH' ? '1001-Cash in Hand' : '1002-Bank Account',
      approvalStatus: 'POSTED',
      approvedBy: actor,
      postedBy: 'সমিতি অটো-পোস্টিং',
      receiptNumber: rcpId,
      auditTrail: `Disbursed ৳${loan.approvedAmount} on ${effectiveDisbursementDate} for loan ${loan.id} via ${disbursementMethod} (Ref: ${disbursementRef}) approved by ${actor}. ${options?.notes || ''}`,
    };

    // Official Disbursement Receipt/Voucher (strictly guarded against duplicates for same loan or receiptNumber)
    if (!existingDisbVoucher && !this.receipts.some((r) => String(r.receiptNumber || '').trim() === rcpId)) {
      const receipt: OfficialReceipt = {
        receiptNumber: rcpId,
        transactionId: trxId,
        memberId: loan.memberId,
        memberName: loan.memberName,
        memberMobile: member?.mobileNumber,
        variant: 'MEMBER',
        type: 'LOAN_INSTALLMENT',
        loanId: loan.id,
        amount: loan.approvedAmount,
        paymentMethod: disbursementMethod,
        paymentDate: effectiveDisbursementDate,
        paymentTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        transactionReference: disbursementRef,
        receivedBy: actor,
        postedStatus: 'POSTED',
        detailsNote: `ঋণ বিতরণ ভাউচার (Principal Disbursed: ৳ ${loan.approvedAmount}, তারিখ: ${effectiveDisbursementDate}, প্রথম কিস্তি: ${loan.nextInstallmentDueDate})`,
        principalComponent: loan.approvedAmount,
        profitComponent: 0,
      };
      this.receipts.unshift(receipt);
      this.saveReceipts();
    }

    this.logAudit(
      actor,
      'ঋণ চূড়ান্ত অনুমোদন ও বিতরণ',
      loanId,
      `৳ ${loan.approvedAmount} ঋণ সফলভাবে অনুমোদিত ও বিতরণ হয়েছে (বিতরণ: ${effectiveDisbursementDate}, ১ম কিস্তি: ${loan.nextInstallmentDueDate}, ভাউচার: ${rcpId})`
    );

    return { success: true, message: `ঋণ সফলভাবে অনুমোদিত ও বিতরণ করা হয়েছে। প্রথম কিস্তির তারিখ: ${loan.nextInstallmentDueDate}`, transaction: trx };
  }

  // Backwards compatibility alias
  public approveLoan(
    loanId: string,
    actor: string,
    notes?: string
  ): { success: boolean; message: string; transaction?: TransactionRecord } {
    return this.approveAndDisburseLoan(loanId, actor, { notes });
  }

  /**
   * Manually update the disbursement date (and optional due-day rule) of an active or existing loan.
   * Automatically recalculates the installment schedule due dates anchored to the new disbursement date.
   */
  public updateLoanDisbursementDate(
    loanId: string,
    disbursementDate: string,
    actor: string,
    options?: {
      dueDayRule?: LoanDueDayRule;
      customDueDay?: number;
      repaymentFrequency?: RepaymentFrequency;
    }
  ): { success: boolean; loan?: MemberLoan; message: string } {
    const loan = this.getLoanById(loanId);
    if (!loan) return { success: false, message: 'ঋণ ফাইল পাওয়া যায়নি।' };

    const freq: RepaymentFrequency = options?.repaymentFrequency ?? loan.repaymentFrequency ?? 'MONTHLY';
    const rule: LoanDueDayRule = options?.dueDayRule ?? loan.dueDayRule ?? 'DISBURSEMENT_DAY';
    const cDay = options?.customDueDay !== undefined ? options.customDueDay : loan.customDueDay;

    loan.disbursementDate = disbursementDate;
    loan.plannedDisbursementDate = disbursementDate;
    loan.approvalDate = disbursementDate;
    loan.repaymentFrequency = freq;
    loan.dueDayRule = rule;
    loan.customDueDay = cDay;

    const firstDue = computeFirstInstallmentDateFromDisbursement({
      disbursementDate,
      repaymentFrequency: freq,
      dueDayRule: rule,
      customDueDay: cDay,
    });
    const anchorDay =
      freq === 'MONTHLY'
        ? getRuleTargetDay(disbursementDate, rule, cDay)
        : undefined;

    loan.dueWindowLabel = getDueWindowLabelBn({
      repaymentFrequency: freq,
      dueDayRule: rule,
      customDueDay: cDay,
      disbursementDate,
      firstInstallmentDate: firstDue,
    });

    if (loan.schedule && loan.schedule.length > 0) {
      loan.schedule = loan.schedule.map((item, idx) => ({
        ...item,
        dueDate: getInstallmentDueDateForStep(firstDue, idx + 1, freq, anchorDay),
      }));
      loan.firstInstallmentDate = loan.schedule[0].dueDate;
      const pending = loan.schedule.find((s) => s.status === 'PENDING' || s.status === 'OVERDUE');
      loan.nextInstallmentDueDate = pending?.dueDate || loan.schedule[0].dueDate;
    } else {
      loan.firstInstallmentDate = firstDue;
      loan.nextInstallmentDueDate = firstDue;
    }

    const member = this.getMemberById(loan.memberId);
    if (member && member.activeLoanId === loan.id) {
      member.nextInstallmentDate = loan.nextInstallmentDueDate;
      this.saveMembers();
    }

    this.saveLoans();

    // Sync disbursement voucher receipts belonging strictly to this loan
    this.receipts.forEach((r) => {
      const isInstallmentReceipt =
        Boolean(r.installmentNumber) ||
        Boolean(r.detailsNote?.includes('কিস্তি আদায়')) ||
        Boolean(r.detailsNote?.includes('Installment'));
      const belongsToThisLoan = r.loanId === loanId || (!r.loanId && r.memberId === loan.memberId);
      const isDisburseVoucher =
        !isInstallmentReceipt &&
        (r.detailsNote?.includes('বিতরণ ভাউচার') ||
          r.detailsNote?.includes('Principal Disbursed') ||
          r.detailsNote?.includes('বিতরণ') ||
          r.detailsNote?.includes('Disbursed'));

      if (belongsToThisLoan && isDisburseVoucher) {
        r.paymentDate = disbursementDate;
        r.loanId = loanId;
        if (!r.metadataEdited) {
          r.detailsNote = `ঋণ বিতরণ ভাউচার (Principal Disbursed: ৳ ${loan.approvedAmount}, তারিখ: ${disbursementDate}, প্রথম কিস্তি: ${loan.firstInstallmentDate})`;
        }
      }
    });
    this.saveReceipts();

    this.logAudit(
      actor,
      'লোন বিতরণের তারিখ ম্যানুয়াল পরিবর্তন',
      loanId,
      `লোন বিতরণের তারিখ ম্যানুয়ালি ${disbursementDate}, নিয়ম: ${loan.dueWindowLabel}, প্রথম কিস্তির তারিখ ${loan.firstInstallmentDate} এ হালনাগাদ করা হয়েছে`
    );

    return { success: true, loan, message: `ঋণ বিতরণের তারিখ ও কিস্তির শিডিউল (${loan.firstInstallmentDate} থেকে শুরু) সফলভাবে হালনাগাদ করা হয়েছে।` };
  }


  // Payment Requests with Idempotency Protection
  public getAllPaymentRequests(): PaymentRequest[] {
    return [...this.paymentRequests];
  }

  public getPaymentRequestsByMember(memberId: string): PaymentRequest[] {
    return this.paymentRequests.filter((p) => this.isSameMemberId(p.memberId, memberId));
  }

  public submitPaymentRequest(params: {
    idempotencyKey: string;
    memberId: string;
    memberName: string;
    memberUserId?: string;
    loanId?: string;
    type: 'LOAN_INSTALLMENT' | 'SAVINGS_DEPOSIT' | 'COMBINED' | 'ADMISSION_FEE' | 'INSURANCE_FEE';
    installmentNumber?: number;
    dueAmount: number;
    requestedAmount: number;
    installmentAmount?: number;
    savingsAmount?: number;
    paymentMethod: PaymentMethod;
    depositDate?: string;
    transactionReference?: string;
    paymentEvidenceUrl?: string;
    submittedByPartnerId?: string;
    submittedByPartnerName?: string;
    submittedByRole?: 'MEMBER' | 'PARTNER' | 'ADMIN';
  }): { success: boolean; request: PaymentRequest; isDuplicate: boolean; message: string } {
    // 1. Double-submit / Idempotency protection check
    const existing = this.paymentRequests.find(
      (p) => p.idempotencyKey === params.idempotencyKey
    );
    if (existing) {
      return {
        success: true,
        request: existing,
        isDuplicate: true,
        message: 'অনুরোধটি আগেই সফলভাবে জমা হয়েছে (Duplicate protected)।',
      };
    }
    const recentDupSig = `PAYREQ|${params.memberId}|${params.type}|${Number(params.requestedAmount) || 0}|${params.paymentMethod}|${params.depositDate?.trim() || ''}|${params.transactionReference?.trim().toLowerCase() || ''}|${params.submittedByPartnerId || ''}`;
    const lastReqTs = this.recentActionLocks.get(recentDupSig);
    if (lastReqTs && Date.now() - lastReqTs < 15000) {
      const recentMatch = this.paymentRequests.find(
        (p) => p.memberId === params.memberId && p.type === params.type && p.requestedAmount === (Number(params.requestedAmount) || 0) && p.status === 'PENDING'
      );
      if (recentMatch) {
        return {
          success: true,
          request: recentMatch,
          isDuplicate: true,
          message: 'অনুরোধটি আগেই সফলভাবে জমা হয়েছে (Duplicate protected)।',
        };
      }
    }
    this.recentActionLocks.set(recentDupSig, Date.now());

    const reqId = `REQ-PAY-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date();
    const todayIso = getLocalTodayDateISO();

    const instPart =
      params.type === 'COMBINED'
        ? Math.max(0, Number(params.installmentAmount) || 0)
        : params.type === 'LOAN_INSTALLMENT'
        ? Math.max(0, Number(params.requestedAmount) || 0)
        : 0;
    const savPart =
      params.type === 'COMBINED'
        ? Math.max(0, Number(params.savingsAmount) || 0)
        : params.type === 'SAVINGS_DEPOSIT'
        ? Math.max(0, Number(params.requestedAmount) || 0)
        : 0;
    const finalTotal =
      params.type === 'COMBINED' ? instPart + savPart : Math.max(0, Number(params.requestedAmount) || 0);

    const newRequest: PaymentRequest = {
      id: reqId,
      idempotencyKey: params.idempotencyKey,
      memberId: params.memberId,
      memberName: params.memberName,
      memberUserId: params.memberUserId,
      loanId: params.loanId,
      type: params.type,
      installmentNumber: params.installmentNumber,
      dueAmount: params.dueAmount,
      requestedAmount: finalTotal,
      installmentAmount: instPart > 0 ? instPart : undefined,
      savingsAmount: savPart > 0 ? savPart : undefined,
      paymentMethod: params.paymentMethod,
      depositDate: params.depositDate?.trim() || todayIso,
      transactionReference: params.transactionReference?.trim() || undefined,
      paymentEvidenceUrl: params.paymentEvidenceUrl,
      submittedDate: todayIso,
      submittedTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'PENDING',
      submittedByPartnerId: params.submittedByPartnerId,
      submittedByPartnerName: params.submittedByPartnerName,
      submittedByRole: params.submittedByRole || (params.submittedByPartnerId ? 'PARTNER' : 'MEMBER'),
    };

    this.paymentRequests.unshift(newRequest);
    this.savePaymentRequests();

    const kindDesc =
      params.type === 'COMBINED'
        ? `কিস্তি ৳${instPart} + সঞ্চয় ৳${savPart} (মোট ৳${finalTotal})`
        : `৳ ${finalTotal}`;
    const byPartnerNote =
      params.submittedByPartnerName && params.submittedByPartnerId
        ? ` [অনুরোধকারী পার্টনার: ${params.submittedByPartnerName} (${params.submittedByPartnerId})]`
        : '';

    this.logAudit(
      params.submittedByPartnerName ? `${params.submittedByPartnerName} (${params.submittedByPartnerId})` : params.memberName,
      'কিস্তি/সঞ্চয় জমার অনুরোধ দাখিল',
      reqId,
      `${params.memberName} (${params.memberId})-এর জন্য ${params.paymentMethod}-এ ${kindDesc} জমার অনুরোধ পাঠানো হয়েছে${byPartnerNote}`
    );

    broadcastNotificationEvent({
      id: reqId,
      kind: 'MEMBER_REQUEST',
      title: `সদস্য ডিপোজিট/কিস্তি অনুরোধ: ${params.memberName}${params.submittedByPartnerName ? ` (${params.submittedByPartnerName} প্রেরিত)` : ''}`,
      message: `${params.paymentMethod}-এ ${kindDesc} জমার আবেদন এসেছে।`,
      audience: 'STAFF',
      priority: 'HIGH',
    });

    return {
      success: true,
      request: newRequest,
      isDuplicate: false,
      message: 'পেমেন্ট অনুরোধ সফলভাবে জমা হয়েছে। অফিস যাচাই করে অনুমোদন করবে।',
    };
  }

  // --- MEMBER ADMISSION REQUESTS (Partner-Initiated -> Admin Approval) ---
  public getAllAdmissionRequests(): MemberAdmissionRequest[] {
    return [...this.admissionRequests];
  }

  public getAdmissionRequestsByPartner(partnerId: string): MemberAdmissionRequest[] {
    return this.admissionRequests.filter((r) => r.submittedByPartnerId === partnerId);
  }

  public submitAdmissionRequest(params: {
    fullNameBn: string;
    fullNameEn?: string;
    fatherOrHusbandName: string;
    motherName: string;
    dateOfBirth?: string;
    mobileNumber: string;
    nidNumber: string;
    address: string;
    occupation: string;
    photoUrl?: string;
    nidFrontUrl?: string;
    nidBackUrl?: string;
    admissionDate?: string;
    requestedInitialLoanAmount?: number;
    nomineeName?: string;
    nomineeRelation?: string;
    nomineeMobile?: string;
    nomineeNid?: string;
    guarantorName?: string;
    guarantorRelation?: string;
    guarantorMobile?: string;
    guarantorNid?: string;
    guarantorMemberId?: string;
    notes?: string;
    submittedByPartnerId?: string;
    submittedByPartnerName?: string;
    submittedByRole?: 'PARTNER' | 'ADMIN';
  }): { success: boolean; message: string; request?: MemberAdmissionRequest } {
    const cleanName = params.fullNameBn.trim();
    const cleanMobile = params.mobileNumber.trim();
    const cleanNid = params.nidNumber.trim();

    if (!cleanName || !cleanMobile || !cleanNid) {
      return {
        success: false,
        message: 'নতুন সদস্যের নাম (বাংলা), মোবাইল নম্বর ও NID নম্বর আবশ্যক।',
      };
    }

    const dupMember = this.members.find(
      (m) => m.nidNumber?.trim() === cleanNid || m.mobileNumber?.trim() === cleanMobile
    );
    if (dupMember) {
      return {
        success: false,
        message: `এই মোবাইল/NID দিয়ে ইতিমধ্যেই নিবন্ধিত সদস্য "${dupMember.fullNameBn}" (${dupMember.id}) রয়েছেন।`,
      };
    }

    const dupPending = this.admissionRequests.find(
      (r) =>
        r.status === 'PENDING' &&
        (r.nidNumber?.trim() === cleanNid || r.mobileNumber?.trim() === cleanMobile)
    );
    if (dupPending) {
      return {
        success: false,
        message: `এই আবেদনকারীর একটি সদস্য ভর্তি রিকোয়েস্ট (${dupPending.id}) ইতিমধ্যেই অনুমোদনের অপেক্ষায় রয়েছে।`,
      };
    }

    const reqId = `ADM-MEM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date();
    const todayIso = getLocalTodayDateISO();

    const newReq: MemberAdmissionRequest = {
      id: reqId,
      status: 'PENDING',
      fullNameBn: cleanName,
      fullNameEn: params.fullNameEn?.trim() || cleanName,
      fatherOrHusbandName: params.fatherOrHusbandName.trim(),
      motherName: params.motherName.trim(),
      dateOfBirth: params.dateOfBirth?.trim() || '1995-01-01',
      mobileNumber: cleanMobile,
      nidNumber: cleanNid,
      address: params.address.trim(),
      occupation: params.occupation.trim(),
      photoUrl: params.photoUrl,
      nidFrontUrl: params.nidFrontUrl,
      nidBackUrl: params.nidBackUrl,
      admissionDate: params.admissionDate?.trim() || todayIso,
      requestedInitialLoanAmount: Math.max(0, Number(params.requestedInitialLoanAmount) || 0) || undefined,
      nomineeName: params.nomineeName?.trim() || undefined,
      nomineeRelation: params.nomineeRelation?.trim() || undefined,
      nomineeMobile: params.nomineeMobile?.trim() || undefined,
      nomineeNid: params.nomineeNid?.trim() || undefined,
      guarantorName: params.guarantorName?.trim() || undefined,
      guarantorRelation: params.guarantorRelation?.trim() || undefined,
      guarantorMobile: params.guarantorMobile?.trim() || undefined,
      guarantorNid: params.guarantorNid?.trim() || undefined,
      guarantorMemberId: params.guarantorMemberId?.trim() || undefined,
      notes: params.notes?.trim() || undefined,
      submittedByPartnerId: params.submittedByPartnerId,
      submittedByPartnerName: params.submittedByPartnerName,
      submittedByRole: params.submittedByRole || (params.submittedByPartnerId ? 'PARTNER' : 'ADMIN'),
      submittedDate: todayIso,
      submittedTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    this.admissionRequests.unshift(newReq);
    this.saveAdmissionRequests();

    const byLabel = params.submittedByPartnerName
      ? `${params.submittedByPartnerName} (${params.submittedByPartnerId})`
      : 'পোর্টাল';
    this.logAudit(
      byLabel,
      'সদস্য ভর্তি রিকোয়েস্ট দাখিল',
      reqId,
      `নতুন সদস্য ${cleanName} (মোবাইল: ${cleanMobile}) ভর্তির অনুরোধ পাঠানো হয়েছে`
    );

    broadcastNotificationEvent({
      id: reqId,
      kind: 'MEMBER_REQUEST',
      title: `নতুন সদস্য ভর্তি রিকোয়েস্ট: ${cleanName}`,
      message: `${params.submittedByPartnerName ? `পার্টনার ${params.submittedByPartnerName} প্রেরিত — ` : ''}মোবাইল: ${cleanMobile}`,
      audience: 'STAFF',
      priority: 'HIGH',
    });

    return {
      success: true,
      message: 'নতুন সদস্য ভর্তির রিকোয়েস্ট সমিতির অনুমোদন কেন্দ্রে সফলভাবে পাঠানো হয়েছে।',
      request: newReq,
    };
  }

  public approveAdmissionRequest(
    requestId: string,
    actor: string,
    reviewNote?: string,
    overrides?: Partial<MemberAdmissionRequest>
  ): { success: boolean; message: string; member?: MemberRecord } {
    const req = this.admissionRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'ভর্তি রিকোয়েস্ট পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'এই রিকোয়েস্টটি ইতিমধ্যেই নিষ্পত্তি করা হয়েছে।' };

    const merged = { ...req, ...(overrides || {}) };
    const rates = this.getSettingRates();
    const reqLoan = Math.max(0, Number(merged.requestedInitialLoanAmount) || 0);
    const admFeeReq = rates.admissionFeeDefault || 100;
    const insFeeReq = reqLoan > 0 ? Math.round(reqLoan * ((rates.insuranceRatePercent ?? 0.5) / 100)) : 100;
    const initSavReq = reqLoan > 0 ? Math.round(reqLoan * ((rates.initialSavingsRatePercent ?? 5) / 100)) : 500;

    const docs: MemberRecord['documents'] = [];
    const todayIso = getLocalTodayDateISO();
    if (merged.photoUrl) {
      docs.push({
        id: `DOC-${Date.now()}-PHOTO`,
        type: 'MEMBER_PHOTO',
        category: 'MEMBER',
        title: 'সদস্যের ছবি',
        fileUrl: merged.photoUrl,
        uploadedAt: todayIso,
        uploadedBy: actor,
      });
    }
    if (merged.nidFrontUrl) {
      docs.push({
        id: `DOC-${Date.now()}-NIDF`,
        type: 'MEMBER_NID_FRONT',
        category: 'MEMBER',
        title: 'এনআইডি সম্মুখভাগ',
        fileUrl: merged.nidFrontUrl,
        uploadedAt: todayIso,
        uploadedBy: actor,
      });
    }
    if (merged.nidBackUrl) {
      docs.push({
        id: `DOC-${Date.now()}-NIDB`,
        type: 'MEMBER_NID_BACK',
        category: 'MEMBER',
        title: 'এনআইডি পেছনের অংশ',
        fileUrl: merged.nidBackUrl,
        uploadedAt: todayIso,
        uploadedBy: actor,
      });
    }

    const createdMember = this.createMember(
      {
        hasLoginAccount: false,
        fullNameBn: merged.fullNameBn,
        fullNameEn: merged.fullNameEn || merged.fullNameBn,
        fatherOrHusbandName: merged.fatherOrHusbandName || 'অজানা',
        motherName: merged.motherName || 'অজানা',
        dateOfBirth: merged.dateOfBirth || '1995-01-01',
        mobileNumber: merged.mobileNumber,
        nidNumber: merged.nidNumber,
        address: merged.address || '',
        occupation: merged.occupation || '',
        photoUrl: merged.photoUrl || undefined,
        nidFrontUrl: merged.nidFrontUrl || undefined,
        nidBackUrl: merged.nidBackUrl || undefined,
        admissionDate: merged.admissionDate || todayIso,
        status: 'ACTIVE',
        requestedInitialLoanAmount: reqLoan > 0 ? reqLoan : undefined,
        admissionFeeRequired: admFeeReq,
        admissionFeePaid: 0,
        admissionFeeStatus: 'PENDING',
        insuranceFeeRequired: insFeeReq,
        insuranceFeePaid: 0,
        insuranceStatus: 'PENDING',
        initialSavingsRequired: initSavReq,
        initialSavingsPaid: 0,
        initialSavingsStatus: 'PENDING',
        nominee: merged.nomineeName
          ? {
              name: merged.nomineeName,
              relation: merged.nomineeRelation || 'অন্যান্য',
              mobile: merged.nomineeMobile || '',
              nid: merged.nomineeNid || '',
              sharePercent: 100,
            }
          : undefined,
        guarantor: merged.guarantorName
          ? {
              name: merged.guarantorName,
              memberId: merged.guarantorMemberId || undefined,
              relation: merged.guarantorRelation || 'অন্যান্য',
              mobile: merged.guarantorMobile || '',
              nid: merged.guarantorNid || '',
            }
          : undefined,
        documents: docs,
        totalLoansTakenCount: 0,
        totalLoanDisbursedAmount: 0,
        totalLoanPrincipalPaid: 0,
        totalLoanProfitPaid: 0,
        currentLoanOutstanding: 0,
        totalSavingsDeposits: 0,
        totalSavingsWithdrawals: 0,
        currentSavingsBalance: 0,
      },
      actor
    );

    req.status = 'APPROVED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reviewNote || 'যাচাই ও সদস্য ভর্তি অনুমোদিত';
    req.createdMemberId = createdMember.id;
    this.saveAdmissionRequests();

    this.logAudit(
      actor,
      'সদস্য ভর্তি রিকোয়েস্ট অনুমোদন',
      createdMember.id,
      `রিকোয়েস্ট ${req.id} অনুমোদন করে নতুন সদস্য আইডি ${createdMember.id} (${createdMember.fullNameBn}) তৈরি করা হয়েছে${req.submittedByPartnerName ? ` [অনুরোধকারী: ${req.submittedByPartnerName}]` : ''}`
    );

    return {
      success: true,
      message: `অনুমোদন সম্পন্ন! নতুন সদস্য আইডি ${createdMember.id} (${createdMember.fullNameBn}) তৈরি হয়েছে।`,
      member: createdMember,
    };
  }

  public rejectAdmissionRequest(
    requestId: string,
    actor: string,
    reason: string
  ): { success: boolean; message: string } {
    const req = this.admissionRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'ভর্তি রিকোয়েস্ট পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'রিকোয়েস্টটি ইতিমধ্যেই নিষ্পত্তি হয়েছে।' };

    req.status = 'REJECTED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reason;
    this.saveAdmissionRequests();

    this.logAudit(actor, 'সদস্য ভর্তি রিকোয়েস্ট বাতিল', requestId, `কারণ: ${reason}`);
    return { success: true, message: 'সদস্য ভর্তির রিকোয়েস্ট বাতিল করা হয়েছে।' };
  }

  // Atomic Financial Posting on Super Admin Approval
  public approvePaymentRequest(
    requestId: string,
    actor: string,
    reviewNote?: string,
    overrideDepositDate?: string,
    overrideAmount?: number,
    overrideReceiptNumber?: string,
    overrideBreakdown?: { installmentAmount?: number; savingsAmount?: number }
  ): {
    success: boolean;
    message: string;
    receipt?: OfficialReceipt;
    transaction?: TransactionRecord;
  } {
    const req = this.paymentRequests.find((p) => p.id === requestId);
    if (!req) {
      return { success: false, message: 'পেমেন্ট অনুরোধ পাওয়া যায়নি।' };
    }

    // Double-posting protection
    if (req.status !== 'PENDING') {
      return { success: false, message: 'এই অনুরোধটি ইতিমধ্যে প্রক্রিয়াধীন বা নিষ্পত্তি করা হয়েছে।' };
    }

    const member = this.getMemberById(req.memberId);
    if (!member) {
      return { success: false, message: 'সংশ্লিষ্ট সদস্য রেকর্ড পাওয়া যায়নি।' };
    }

    // Resolve category breakdown
    let instAmt = 0;
    let savAmt = 0;
    let admAmt = 0;
    let insAmt = 0;

    if (overrideBreakdown) {
      instAmt = Math.max(0, Number(overrideBreakdown.installmentAmount) || 0);
      savAmt = Math.max(0, Number(overrideBreakdown.savingsAmount) || 0);
    } else if (req.type === 'COMBINED') {
      instAmt = Math.max(0, Number(req.installmentAmount) || 0);
      savAmt = Math.max(0, Number(req.savingsAmount) || 0);
      if (instAmt + savAmt === 0) {
        instAmt = typeof overrideAmount === 'number' && overrideAmount > 0 ? overrideAmount : req.requestedAmount;
      } else if (typeof overrideAmount === 'number' && overrideAmount > 0 && overrideAmount !== instAmt + savAmt) {
        // Scale proportionally or apply to installment if no explicit breakdown given
        const diff = overrideAmount - savAmt;
        if (diff >= 0) {
          instAmt = diff;
        } else {
          instAmt = overrideAmount;
          savAmt = 0;
        }
      }
    } else {
      const effectiveSingle =
        typeof overrideAmount === 'number' && overrideAmount > 0 ? overrideAmount : req.requestedAmount;
      if (req.type === 'LOAN_INSTALLMENT') instAmt = effectiveSingle;
      else if (req.type === 'SAVINGS_DEPOSIT') savAmt = effectiveSingle;
      else if (req.type === 'ADMISSION_FEE') admAmt = effectiveSingle;
      else if (req.type === 'INSURANCE_FEE') insAmt = effectiveSingle;
    }

    const effectiveAmount = instAmt + savAmt + admAmt + insAmt;
    if (effectiveAmount <= 0) {
      return { success: false, message: 'জমার পরিমাণ শূন্যের বেশি হতে হবে।' };
    }

    // Receipt Policy: pure savings deposits NEVER generate an Official Receipt
    const isSavingsOnly = instAmt === 0 && admAmt === 0 && insAmt === 0 && savAmt > 0;

    const customReqRcp = overrideReceiptNumber?.trim();
    if (!isSavingsOnly && customReqRcp && this.isMemberReceiptNumberUsed(customReqRcp)) {
      return {
        success: false,
        message: `রসিদ নম্বর "${customReqRcp}" ইতিমধ্যেই অন্য একটি সদস্য রসিদে ব্যবহৃত হয়েছে।`,
      };
    }

    const now = new Date();
    const acceptDateStr = getLocalTodayDateISO();
    const dateStr = overrideDepositDate?.trim() || req.depositDate?.trim() || acceptDateStr;
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Capture BEFORE snapshots cleanly
    const targetLoan =
      instAmt > 0
        ? req.loanId
          ? this.getLoanById(req.loanId)
          : member.activeLoanId
          ? this.getLoanById(member.activeLoanId)
          : this.getLoansByMemberId(member.id).find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
        : undefined;

    if (instAmt > 0) {
      const conflict = this.findConflictingMonthlyInstallmentReceipt(
        member.id,
        dateStr,
        targetLoan?.id
      );
      if (conflict) {
        return {
          success: false,
          message: `এই মাসে (${dateStr.slice(0, 7)}) ইতিমধ্যেই কিস্তি রসিদ #${conflict.receiptNumber} (${conflict.paymentDate}) জমা রয়েছে! একই মাসে ডাবল কিস্তি অনুমোদন করা যাবে না।`,
        };
      }
    }

    const trxId = `TRX-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const receiptNo = isSavingsOnly ? undefined : customReqRcp || this.getNextMemberReceiptNumber();

    const prevLoanPaidBefore = targetLoan
      ? (targetLoan.totalPrincipalRepaid || 0) + (targetLoan.totalProfitRepaid || 0)
      : (member.totalLoanPrincipalPaid || 0) + (member.totalLoanProfitPaid || 0);
    const prevSavingsBalBefore = member.currentSavingsBalance || 0;
    const prevAdmBefore = member.admissionFeePaid || 0;
    const prevInsBefore = member.insuranceFeePaid || 0;

    let previousDepositBefore = 0;
    if (instAmt > 0) {
      previousDepositBefore = prevLoanPaidBefore + (savAmt > 0 ? prevSavingsBalBefore : 0);
    } else if (savAmt > 0) {
      previousDepositBefore = member.totalSavingsDeposits || 0;
    } else if (admAmt > 0) {
      previousDepositBefore = prevAdmBefore;
    } else if (insAmt > 0) {
      previousDepositBefore = prevInsBefore;
    }

    let principalComp = 0;
    let profitComp = 0;
    let paidInstallmentNum: number | undefined = req.installmentNumber;
    let loanIdUsed: string | undefined = req.loanId || targetLoan?.id;

    // 1. Loan Installment Posting
    if (instAmt > 0) {
      const loan = targetLoan;
      const nextPending =
        (req.installmentNumber
          ? loan?.schedule?.find((s) => s.installmentNumber === req.installmentNumber && s.status !== 'PAID')
          : undefined) ||
        loan?.schedule?.find((s) => s.status === 'PENDING' || s.status === 'OVERDUE');

      if (loan && !paidInstallmentNum) {
        paidInstallmentNum = nextPending?.installmentNumber || (loan.installmentsPaidCount || 0) + 1;
      }

      if (loan && nextPending && Math.abs(instAmt - nextPending.totalAmount) <= 1) {
        principalComp = Math.min(loan.outstandingPrincipal, nextPending.principalAmount);
        profitComp = Math.max(0, instAmt - principalComp);
      } else if (loan && loan.totalPayableAmount > 0) {
        const principalRatio = loan.approvedAmount / loan.totalPayableAmount;
        principalComp = Math.min(loan.outstandingPrincipal, Math.round(instAmt * principalRatio));
        profitComp = Math.max(0, instAmt - principalComp);
      } else {
        profitComp = Math.round(instAmt * (10 / 110));
        principalComp = instAmt - profitComp;
      }

      if (loan) {
        loanIdUsed = loan.id;
        loan.totalPrincipalRepaid = (loan.totalPrincipalRepaid || 0) + principalComp;
        loan.totalProfitRepaid = (loan.totalProfitRepaid || 0) + profitComp;
        loan.outstandingPrincipal = Math.max(0, (loan.outstandingPrincipal || 0) - principalComp);
        loan.outstandingTotal = Math.max(0, (loan.outstandingTotal || 0) - instAmt);
        loan.installmentsPaidCount = (loan.installmentsPaidCount || 0) + 1;

        if (loan.schedule && loan.schedule.length > 0 && nextPending) {
          nextPending.status = 'PAID';
          nextPending.paidDate = dateStr;
          nextPending.paidAmount = instAmt;
        }

        if (loan.outstandingTotal <= 0) {
          loan.outstandingTotal = 0;
          loan.outstandingPrincipal = 0;
          loan.loanStatus = 'COMPLETED';
          loan.nextInstallmentDueDate = undefined;
          if (member.activeLoanId === loan.id) {
            member.activeLoanId = undefined;
            member.nextInstallmentDate = undefined;
            member.nextInstallmentAmount = 0;
          }
        } else {
          const remPending = loan.schedule?.find((s) => s.status === 'PENDING' || s.status === 'OVERDUE');
          const firstDueAnchor =
            loan.firstInstallmentDate ||
            computeFirstInstallmentDateFromDisbursement({
              disbursementDate: loan.disbursementDate || dateStr,
              repaymentFrequency: loan.repaymentFrequency,
              dueDayRule: loan.dueDayRule,
              customDueDay: loan.customDueDay,
            });
          const anchorDay =
            (loan.repaymentFrequency || 'MONTHLY') === 'MONTHLY'
              ? getRuleTargetDay(loan.disbursementDate || dateStr, loan.dueDayRule, loan.customDueDay)
              : undefined;
          loan.nextInstallmentDueDate =
            remPending?.dueDate ||
            getInstallmentDueDateForStep(
              firstDueAnchor,
              loan.installmentsPaidCount + 1,
              loan.repaymentFrequency || 'MONTHLY',
              anchorDay
            );
          member.nextInstallmentDate = loan.nextInstallmentDueDate;
          if (remPending) {
            member.nextInstallmentAmount = remPending.totalAmount;
          }
        }
        this.saveLoans();
      }

      member.totalLoanPrincipalPaid = (member.totalLoanPrincipalPaid || 0) + principalComp;
      member.totalLoanProfitPaid = (member.totalLoanProfitPaid || 0) + profitComp;
      const activeOutstandingSum = this.getLoansByMemberId(member.id)
        .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
        .reduce((sum, l) => sum + (l.outstandingPrincipal || 0), 0);
      member.currentLoanOutstanding = activeOutstandingSum;
    }

    // 2. Savings Posting
    if (savAmt > 0) {
      member.totalSavingsDeposits = (member.totalSavingsDeposits || 0) + savAmt;
      member.currentSavingsBalance = (member.currentSavingsBalance || 0) + savAmt;
      if (member.initialSavingsStatus !== 'PAID') {
        member.initialSavingsPaid = (member.initialSavingsPaid || 0) + savAmt;
        if (member.initialSavingsPaid >= member.initialSavingsRequired) {
          member.initialSavingsStatus = 'PAID';
        }
      }
    }

    // 3. Admission / Insurance Fees
    if (admAmt > 0) {
      member.admissionFeePaid = (member.admissionFeePaid || 0) + admAmt;
      if (member.admissionFeePaid >= member.admissionFeeRequired) {
        member.admissionFeeStatus = 'PAID';
      }
      if (receiptNo) member.admissionReceiptRef = receiptNo;
    }
    if (insAmt > 0) {
      member.insuranceFeePaid = (member.insuranceFeePaid || 0) + insAmt;
      if (member.insuranceFeePaid >= member.insuranceFeeRequired) {
        member.insuranceStatus = 'PAID';
      }
      if (receiptNo) member.insuranceReceiptRef = receiptNo;
    }

    member.updatedAt = now.toISOString();
    this.saveMembers();

    // Mark Request Approved
    req.requestedAmount = effectiveAmount;
    req.installmentAmount = instAmt > 0 ? instAmt : undefined;
    req.savingsAmount = savAmt > 0 ? savAmt : undefined;
    req.installmentNumber = paidInstallmentNum;
    req.loanId = loanIdUsed;
    req.depositDate = dateStr;
    req.status = 'APPROVED';
    req.reviewedBy = actor;
    req.reviewedAt = `${acceptDateStr} ${timeStr}`;
    req.adminReviewNote = reviewNote;
    req.postedTransactionId = trxId;
    req.generatedReceiptNumber = receiptNo;
    this.savePaymentRequests();

    const cleanRef = req.transactionReference?.trim() || undefined;

    // Post-update totals for installment receipt snapshot
    const postLoanPaidAfter = prevLoanPaidBefore + instAmt;
    const remainingLoanDueAfter = targetLoan
      ? targetLoan.outstandingTotal || 0
      : this.getLoansByMemberId(member.id)
          .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
          .reduce((s, l) => s + (l.outstandingTotal || 0), 0);
    const totalSavingsAfter = prevSavingsBalBefore + savAmt;

    let officialReceipt: OfficialReceipt | undefined = undefined;
    if (!isSavingsOnly && receiptNo) {
      const receiptType: OfficialReceipt['type'] =
        instAmt > 0 ? 'LOAN_INSTALLMENT' : admAmt > 0 ? 'ADMISSION_FEE' : 'INSURANCE_FEE';

      const itemizedLines: { label: string; amount: number; totalAfter?: number }[] = [];
      if (instAmt > 0) itemizedLines.push({ label: 'কিস্তি আদায়', amount: instAmt, totalAfter: postLoanPaidAfter });
      if (savAmt > 0) itemizedLines.push({ label: 'সঞ্চয় জমা', amount: savAmt, totalAfter: totalSavingsAfter });
      if (admAmt > 0) itemizedLines.push({ label: 'ভর্তি ফি জমা', amount: admAmt, totalAfter: prevAdmBefore + admAmt });
      if (insAmt > 0) itemizedLines.push({ label: 'বীমা ফান্ড জমা', amount: insAmt, totalAfter: prevInsBefore + insAmt });

      const descParts: string[] = [];
      if (instAmt > 0) descParts.push(`কিস্তি: ৳${instAmt.toLocaleString()}`);
      if (savAmt > 0) descParts.push(`সঞ্চয়: ৳${savAmt.toLocaleString()}`);
      if (admAmt > 0) descParts.push(`ভর্তি ফি: ৳${admAmt.toLocaleString()}`);
      if (insAmt > 0) descParts.push(`বীমা ফান্ড: ৳${insAmt.toLocaleString()}`);

      officialReceipt = {
        receiptNumber: receiptNo,
        transactionId: trxId,
        memberId: member.id,
        memberName: member.fullNameBn,
        memberMobile: member.mobileNumber,
        variant: 'MEMBER',
        type: receiptType,
        loanId: loanIdUsed,
        installmentNumber: paidInstallmentNum,
        amount: effectiveAmount,
        previousDeposit: previousDepositBefore,
        totalDepositAfter: previousDepositBefore + effectiveAmount,
        previousInstallmentPaid: prevLoanPaidBefore,
        currentInstallmentPaid: instAmt,
        totalInstallmentPaidAfter: postLoanPaidAfter,
        remainingLoanDueAfter,
        previousSavingsBalance: prevSavingsBalBefore,
        currentSavingsDeposit: savAmt,
        totalSavingsAfter,
        itemizedLines: itemizedLines.length > 0 ? itemizedLines : undefined,
        paymentMethod: req.paymentMethod,
        paymentDate: dateStr,
        paymentTime: timeStr,
        transactionReference: cleanRef,
        receivedBy: actor,
        postedStatus: 'POSTED',
        detailsNote:
          reviewNote ||
          `${descParts.length > 0 ? descParts.join(' + ') : 'অনুমোদিত ও পোস্টকৃত'} (${req.paymentMethod})`,
        principalComponent: principalComp > 0 ? principalComp : undefined,
        profitComponent: profitComp > 0 ? profitComp : undefined,
      };

      if (!this.receipts.some((r) => String(r.receiptNumber || '').trim() === receiptNo)) {
        this.receipts.unshift(officialReceipt);
        this.saveReceipts();
      }
    }

    // Journal Transaction Record
    const trxDesc =
      instAmt > 0 && savAmt > 0
        ? `ঋণ কিস্তি (৳${instAmt}) ও সঞ্চয় (৳${savAmt}) আদায়`
        : instAmt > 0
        ? 'ঋণ কিস্তি আদায় (Principal & Profit)'
        : savAmt > 0
        ? 'সঞ্চয় আমানত গ্রহণ'
        : admAmt > 0
        ? 'ভর্তি ফি রাজস্ব'
        : 'ইনস্যুরেন্স ফান্ড জমা';

    const trx: TransactionRecord = {
      id: trxId,
      date: dateStr,
      timestamp: timeStr,
      referenceType: instAmt > 0 ? 'LOAN' : savAmt > 0 ? 'SAVINGS' : admAmt > 0 ? 'ADMISSION' : 'INSURANCE',
      referenceId: loanIdUsed || member.id,
      referenceName: `${member.fullNameBn} (${member.id})`,
      transactionType: trxDesc,
      amount: effectiveAmount,
      paymentMethod: req.paymentMethod,
      debitAccount: req.paymentMethod === 'CASH' ? '1001-Cash in Hand' : req.paymentMethod === 'BANK' ? '1002-Bank Account' : '1004-MFS Mobile Wallet',
      creditAccount:
        instAmt > 0 && savAmt > 0
          ? '1201-Principal, 4001-Profit & 2001-Savings'
          : instAmt > 0
          ? '1201-Principal & 4001-Profit'
          : savAmt > 0
          ? '2001-Member Savings Liability'
          : admAmt > 0
          ? '4002-Admission Revenue'
          : '2003-Insurance Reserve',
      approvalStatus: 'POSTED',
      approvedBy: actor,
      postedBy: 'সিস্টেম অটো-পোস্টিং',
      receiptNumber: receiptNo,
      auditTrail: `Payment request ${req.id} approved by ${actor}.${receiptNo ? ` Receipt ${receiptNo} generated.` : ' Savings-only posting (no receipt per policy).'}`,
    };

    this.reconcileLoansFromReceipts();

    this.logAudit(
      actor,
      'পেমেন্ট অনুমোদন ও আর্থিক পোস্টিং',
      req.id,
      `৳ ${effectiveAmount} পোস্টিং সম্পন্ন। ${receiptNo ? `রশিদ: ${receiptNo}` : 'সঞ্চয় জমা (রশিদবিহীন নীতিমালা)'}`
    );

    const updatedReceipt = receiptNo
      ? this.receipts.find((r) => r.receiptNumber === receiptNo) || officialReceipt
      : officialReceipt;

    return {
      success: true,
      message: isSavingsOnly
        ? 'সঞ্চয় জমা সফলভাবে অনুমোদিত ও লেজারে পোস্ট হয়েছে (নীতিমালা অনুযায়ী সঞ্চয়ে আলাদা রশিদ তৈরি হয়নি)।'
        : 'পেমেন্ট সফলভাবে অনুমোদিত এবং লেজারে পোস্ট হয়েছে। রশিদ তৈরি সম্পন্ন।',
      receipt: updatedReceipt,
      transaction: trx,
    };
  }

  public rejectPaymentRequest(
    requestId: string,
    actor: string,
    reason: string
  ): { success: boolean; message: string } {
    const req = this.paymentRequests.find((p) => p.id === requestId);
    if (!req) return { success: false, message: 'অনুরোধ পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'অনুরোধটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };

    req.status = 'REJECTED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reason;
    this.savePaymentRequests();

    this.logAudit(actor, 'পেমেন্ট অনুরোধ বাতিল', requestId, `কারণ: ${reason}`);

    return { success: true, message: 'পেমেন্ট অনুরোধ বাতিল করা হয়েছে।' };
  }

  /**
   * Direct Collection Entry by Admin/Collection Officer (Section 12: Customer Installment Collection Center)
   * Directly posts to Member record, Loan schedule, Savings/DPS accounts, Ledger, creates Digital Receipt (except savings-only) and Audit Log.
   */
  public recordDirectCollection(params: {
    memberId: string;
    installmentAmount?: number;
    savingsAmount?: number;
    dpsAmount?: number;
    admissionFeeAmount?: number;
    insuranceFeeAmount?: number;
    paymentMethod: PaymentMethod;
    paymentDate?: string;
    transactionReference?: string;
    receiptNumber?: string;
    notes?: string;
    actor: string;
  }): {
    success: boolean;
    message: string;
    receipt?: OfficialReceipt;
    transaction?: TransactionRecord;
  } {
    const member = this.getMemberById(params.memberId);
    if (!member) {
      return { success: false, message: 'সদস্য খুঁজে পাওয়া যায়নি।' };
    }

    const installmentAmt = Number(params.installmentAmount) || 0;
    const savingsAmt = Number(params.savingsAmount) || 0;
    const dpsAmt = Number(params.dpsAmount) || 0;
    const admissionAmt = Number(params.admissionFeeAmount) || 0;
    const insuranceAmt = Number(params.insuranceFeeAmount) || 0;

    const totalCollected = installmentAmt + savingsAmt + dpsAmt + admissionAmt + insuranceAmt;
    if (totalCollected <= 0) {
      return { success: false, message: 'কমপক্ষে একটি খাতে জমার পরিমাণ শূন্যের বেশি হতে হবে।' };
    }

    // Receipt policy: savings-only deposit never issues an official receipt
    const isSavingsOnly =
      installmentAmt === 0 && dpsAmt === 0 && admissionAmt === 0 && insuranceAmt === 0 && savingsAmt > 0;

    const customReceiptNo = params.receiptNumber?.trim();
    if (!isSavingsOnly && customReceiptNo && this.isMemberReceiptNumberUsed(customReceiptNo)) {
      return {
        success: false,
        message: `রসিদ নম্বর "${customReceiptNo}" ইতিমধ্যেই অন্য একটি সদস্য রসিদে ব্যবহৃত হয়েছে। খালি রাখলে সিস্টেম স্বয়ংক্রিয় পরবর্তী নম্বর বসাবে।`,
      };
    }

    const effectiveDate = params.paymentDate?.trim() || getLocalTodayDateISO();
    const preCollectionLoan = member.activeLoanId
      ? this.getLoanById(member.activeLoanId)
      : this.getLoansByMemberId(member.id).find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE');

    if (installmentAmt > 0) {
      const conflict = this.findConflictingMonthlyInstallmentReceipt(
        member.id,
        effectiveDate,
        preCollectionLoan?.id
      );
      if (conflict) {
        return {
          success: false,
          message: `একই মাসে ডাবল কিস্তি গ্রহণ বন্ধ আছে! (${effectiveDate.slice(0, 7)}) মাসে ইতিমধ্যেই কিস্তি রসিদ #${conflict.receiptNumber} (${conflict.paymentDate}) জমা রয়েছে।`,
        };
      }
    }

    const directSig = `DIRECT|${member.id}|${installmentAmt}|${savingsAmt}|${dpsAmt}|${admissionAmt}|${insuranceAmt}|${params.paymentMethod}|${effectiveDate}|${params.transactionReference?.trim().toLowerCase() || ''}`;
    const prevDirectTs = this.recentActionLocks.get(directSig);
    if (prevDirectTs && Date.now() - prevDirectTs < 8000) {
      return {
        success: false,
        message: 'একই জমা ইতিমধ্যেই প্রক্রিয়াকরণ হয়েছে। ডুপ্লিকেট এন্ট্রি এড়াতে অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন।',
      };
    }
    this.recentActionLocks.set(directSig, Date.now());

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const trxId = `TRX-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const receiptNo = isSavingsOnly ? undefined : customReceiptNo || this.getNextMemberReceiptNumber();

    const prevLoanPaidBefore = preCollectionLoan
      ? (preCollectionLoan.totalPrincipalRepaid || 0) + (preCollectionLoan.totalProfitRepaid || 0)
      : (member.totalLoanPrincipalPaid || 0) + (member.totalLoanProfitPaid || 0);
    const prevSavingsBalBefore = member.currentSavingsBalance || 0;
    const prevDpsBefore = (member as any).currentDpsBalance ?? (member as any).totalDpsDeposits ?? 0;
    const prevAdmBefore = member.admissionFeePaid || 0;
    const prevInsBefore = member.insuranceFeePaid || 0;

    const prevDepositBeforeCollection =
      (installmentAmt > 0 ? prevLoanPaidBefore : 0) +
      (savingsAmt > 0 ? prevSavingsBalBefore : 0) +
      (dpsAmt > 0 ? prevDpsBefore : 0) +
      (admissionAmt > 0 ? prevAdmBefore : 0) +
      (insuranceAmt > 0 ? prevInsBefore : 0);

    let principalComp = 0;
    let profitComp = 0;
    let loanIdUsed: string | undefined = preCollectionLoan?.id;
    let paidInstallmentNum: number | undefined = undefined;

    // 1. Process Loan Installment
    if (installmentAmt > 0) {
      const loan = preCollectionLoan;
      const nextPending = loan?.schedule?.find((s) => s.status === 'PENDING' || s.status === 'OVERDUE');
      if (loan) {
        paidInstallmentNum = nextPending?.installmentNumber || (loan.installmentsPaidCount || 0) + 1;
      }

      if (loan && nextPending && Math.abs(installmentAmt - nextPending.totalAmount) <= 1) {
        principalComp = Math.min(loan.outstandingPrincipal, nextPending.principalAmount);
        profitComp = Math.max(0, installmentAmt - principalComp);
      } else if (loan && loan.totalPayableAmount > 0) {
        const principalRatio = loan.approvedAmount / loan.totalPayableAmount;
        principalComp = Math.min(loan.outstandingPrincipal, Math.round(installmentAmt * principalRatio));
        profitComp = Math.max(0, installmentAmt - principalComp);
      } else {
        profitComp = Math.round(installmentAmt * (10 / 110));
        principalComp = installmentAmt - profitComp;
      }

      if (loan) {
        loanIdUsed = loan.id;
        loan.totalPrincipalRepaid = (loan.totalPrincipalRepaid || 0) + principalComp;
        loan.totalProfitRepaid = (loan.totalProfitRepaid || 0) + profitComp;
        loan.outstandingPrincipal = Math.max(0, (loan.outstandingPrincipal || 0) - principalComp);
        loan.outstandingTotal = Math.max(0, (loan.outstandingTotal || 0) - installmentAmt);
        loan.installmentsPaidCount = (loan.installmentsPaidCount || 0) + 1;

        if (loan.schedule && loan.schedule.length > 0 && nextPending) {
          nextPending.status = 'PAID';
          nextPending.paidDate = effectiveDate;
          nextPending.paidAmount = installmentAmt;
        }

        if (loan.outstandingTotal <= 0) {
          loan.outstandingTotal = 0;
          loan.outstandingPrincipal = 0;
          loan.loanStatus = 'COMPLETED';
          loan.nextInstallmentDueDate = undefined;
          if (member.activeLoanId === loan.id) {
            member.activeLoanId = undefined;
            member.nextInstallmentDate = undefined;
            member.nextInstallmentAmount = 0;
          }
        } else {
          const remPending = loan.schedule?.find((s) => s.status === 'PENDING' || s.status === 'OVERDUE');
          const firstDueAnchor =
            loan.firstInstallmentDate ||
            computeFirstInstallmentDateFromDisbursement({
              disbursementDate: loan.disbursementDate || effectiveDate,
              repaymentFrequency: loan.repaymentFrequency,
              dueDayRule: loan.dueDayRule,
              customDueDay: loan.customDueDay,
            });
          const anchorDay =
            (loan.repaymentFrequency || 'MONTHLY') === 'MONTHLY'
              ? getRuleTargetDay(loan.disbursementDate || effectiveDate, loan.dueDayRule, loan.customDueDay)
              : undefined;
          loan.nextInstallmentDueDate =
            remPending?.dueDate ||
            getInstallmentDueDateForStep(
              firstDueAnchor,
              loan.installmentsPaidCount + 1,
              loan.repaymentFrequency || 'MONTHLY',
              anchorDay
            );
          member.nextInstallmentDate = loan.nextInstallmentDueDate;
          if (remPending) {
            member.nextInstallmentAmount = remPending.totalAmount;
          }
        }

        this.saveLoans();
      }

      member.totalLoanPrincipalPaid = (member.totalLoanPrincipalPaid || 0) + principalComp;
      member.totalLoanProfitPaid = (member.totalLoanProfitPaid || 0) + profitComp;
      member.currentLoanOutstanding = this.getLoansByMemberId(member.id)
        .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
        .reduce((sum, l) => sum + (l.outstandingPrincipal || 0), 0);
    }

    // 2. Process General Savings
    if (savingsAmt > 0) {
      member.totalSavingsDeposits = (member.totalSavingsDeposits || 0) + savingsAmt;
      member.currentSavingsBalance = (member.currentSavingsBalance || 0) + savingsAmt;
      if (member.initialSavingsStatus !== 'PAID') {
        member.initialSavingsPaid = (member.initialSavingsPaid || 0) + savingsAmt;
        if (member.initialSavingsPaid >= member.initialSavingsRequired) {
          member.initialSavingsStatus = 'PAID';
        }
      }
    }

    // 3. Process DPS
    if (dpsAmt > 0) {
      (member as any).totalDpsDeposits = ((member as any).totalDpsDeposits || 0) + dpsAmt;
      (member as any).currentDpsBalance = ((member as any).currentDpsBalance || 0) + dpsAmt;
    }

    // 4. Process Admission Fee
    if (admissionAmt > 0) {
      member.admissionFeePaid = (member.admissionFeePaid || 0) + admissionAmt;
      if (member.admissionFeePaid >= member.admissionFeeRequired) {
        member.admissionFeeStatus = 'PAID';
      }
      if (receiptNo) member.admissionReceiptRef = receiptNo;
    }

    // 5. Process Insurance Fee
    if (insuranceAmt > 0) {
      member.insuranceFeePaid = (member.insuranceFeePaid || 0) + insuranceAmt;
      if (member.insuranceFeePaid >= member.insuranceFeeRequired) {
        member.insuranceStatus = 'PAID';
      }
      if (receiptNo) member.insuranceReceiptRef = receiptNo;
    }

    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    const itemsDesc: string[] = [];
    if (installmentAmt > 0) itemsDesc.push(`ঋণ কিস্তি: ৳${installmentAmt.toLocaleString()}`);
    if (savingsAmt > 0) itemsDesc.push(`সঞ্চয়: ৳${savingsAmt.toLocaleString()}`);
    if (dpsAmt > 0) itemsDesc.push(`ডিপিএস: ৳${dpsAmt.toLocaleString()}`);
    if (admissionAmt > 0) itemsDesc.push(`ভর্তি ফি: ৳${admissionAmt.toLocaleString()}`);
    if (insuranceAmt > 0) itemsDesc.push(`বীমা ফান্ড: ৳${insuranceAmt.toLocaleString()}`);

    const postLoanPaidAfter = prevLoanPaidBefore + installmentAmt;
    const remainingLoanDueAfter = preCollectionLoan
      ? preCollectionLoan.outstandingTotal || 0
      : this.getLoansByMemberId(member.id)
          .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
          .reduce((s, l) => s + (l.outstandingTotal || 0), 0);
    const totalSavingsAfter = prevSavingsBalBefore + savingsAmt;

    // 6. Generate Official Digital Receipt (only when NOT savings-only)
    let officialReceipt: OfficialReceipt | undefined = undefined;
    if (!isSavingsOnly && receiptNo) {
      const receiptType: OfficialReceipt['type'] =
        installmentAmt > 0
          ? 'LOAN_INSTALLMENT'
          : admissionAmt > 0
          ? 'ADMISSION_FEE'
          : 'INSURANCE_FEE';

      const itemizedLines: { label: string; amount: number; totalAfter?: number }[] = [];
      if (installmentAmt > 0) itemizedLines.push({ label: 'কিস্তি আদায়', amount: installmentAmt, totalAfter: postLoanPaidAfter });
      if (savingsAmt > 0) itemizedLines.push({ label: 'সঞ্চয় জমা', amount: savingsAmt, totalAfter: totalSavingsAfter });
      if (dpsAmt > 0) itemizedLines.push({ label: 'ডিপিএস জমা', amount: dpsAmt, totalAfter: prevDpsBefore + dpsAmt });
      if (admissionAmt > 0) itemizedLines.push({ label: 'ভর্তি ফি জমা', amount: admissionAmt, totalAfter: prevAdmBefore + admissionAmt });
      if (insuranceAmt > 0) itemizedLines.push({ label: 'বীমা ফান্ড জমা', amount: insuranceAmt, totalAfter: prevInsBefore + insuranceAmt });

      officialReceipt = {
        receiptNumber: receiptNo,
        transactionId: trxId,
        memberId: member.id,
        memberName: member.fullNameBn,
        memberMobile: member.mobileNumber,
        variant: 'MEMBER',
        type: receiptType,
        loanId: loanIdUsed,
        installmentNumber: paidInstallmentNum,
        amount: totalCollected,
        previousDeposit: prevDepositBeforeCollection,
        totalDepositAfter: prevDepositBeforeCollection + totalCollected,
        previousInstallmentPaid: prevLoanPaidBefore,
        currentInstallmentPaid: installmentAmt,
        totalInstallmentPaidAfter: postLoanPaidAfter,
        remainingLoanDueAfter,
        previousSavingsBalance: prevSavingsBalBefore,
        currentSavingsDeposit: savingsAmt,
        totalSavingsAfter,
        itemizedLines: itemizedLines.length > 0 ? itemizedLines : undefined,
        paymentMethod: params.paymentMethod,
        paymentDate: effectiveDate,
        paymentTime: timeStr,
        transactionReference: params.transactionReference?.trim() || undefined,
        receivedBy: params.actor,
        postedStatus: 'POSTED',
        detailsNote: `${itemsDesc.join(' + ')}${params.notes ? ` (${params.notes})` : ''}`,
        principalComponent: principalComp > 0 ? principalComp : undefined,
        profitComponent: profitComp > 0 ? profitComp : undefined,
      };

      if (!this.receipts.some((r) => String(r.receiptNumber || '').trim() === receiptNo)) {
        this.receipts.unshift(officialReceipt);
        this.saveReceipts();
      }
    }

    // 7. Post to Journal Transactions (Double Entry)
    const debitAccountName = params.paymentMethod === 'CASH'
      ? '1001-Cash in Hand'
      : params.paymentMethod === 'BANK'
      ? '1002-Bank Account'
      : '1004-Mobile Financial Services (MFS)';

    const trx: TransactionRecord = {
      id: trxId,
      date: effectiveDate,
      timestamp: timeStr,
      referenceType: installmentAmt > 0 ? 'LOAN' : savingsAmt > 0 ? 'SAVINGS' : admissionAmt > 0 ? 'ADMISSION' : insuranceAmt > 0 ? 'INSURANCE' : 'MEMBER',
      referenceId: loanIdUsed || member.id,
      referenceName: `${member.fullNameBn} (${member.id})`,
      transactionType: `সদস্য জমা গ্রহণ: ${itemsDesc.join(', ')}`,
      amount: totalCollected,
      paymentMethod: params.paymentMethod,
      debitAccount: debitAccountName,
      creditAccount: isSavingsOnly ? '2001-Member Savings Liability' : '1201-Receivable / 2001-Savings / 4001-Profit',
      approvalStatus: 'POSTED',
      approvedBy: params.actor,
      postedBy: `${params.actor} (কাউন্টার কালেকশন)`,
      receiptNumber: receiptNo,
      auditTrail: `Direct in-person deposit recorded by ${params.actor} for member ${member.id}.${receiptNo ? ` Receipt: ${receiptNo}.` : ' Savings-only deposit (no receipt per policy).'}`,
    };

    this.reconcileLoansFromReceipts();

    this.logAudit(
      params.actor,
      isSavingsOnly ? 'কাউন্টার সঞ্চয় জমা গ্রহণ' : 'কাউন্টার জমা গ্রহণ ও রসিদ তৈরি',
      member.id,
      `মোট ৳ ${totalCollected.toLocaleString()} জমা গ্রহণ সম্পন্ন (${receiptNo ? `রসিদ: ${receiptNo}, ` : 'সঞ্চয় জমা (রশিদবিহীন), '}মেথড: ${params.paymentMethod})`
    );

    const updatedReceipt = receiptNo
      ? this.receipts.find((r) => r.receiptNumber === receiptNo) || officialReceipt
      : officialReceipt;

    return {
      success: true,
      message: isSavingsOnly
        ? `সাফল্যের সাথে ৳ ${totalCollected.toLocaleString()} সঞ্চয় জমা সম্পন্ন হয়েছে (নীতিমালা অনুযায়ী সঞ্চয়ে রশিদ তৈরি হয়নি)।`
        : `সাফল্যের সাথে ৳ ${totalCollected.toLocaleString()} জমা গ্রহণ ও ডিজিটাল রসিদ #${receiptNo} তৈরি হয়েছে।`,
      receipt: updatedReceipt,
      transaction: trx,
    };
  }

  // Profile Update Requests
  public getAllProfileRequests(): ProfileUpdateRequest[] {
    return [...this.profileRequests];
  }

  public getProfileRequestsByMember(memberId: string): ProfileUpdateRequest[] {
    return this.profileRequests.filter((p) => this.isSameMemberId(p.memberId, memberId));
  }

  public submitProfileUpdateRequest(params: {
    memberId: string;
    memberName: string;
    requestType: 'PHOTO' | 'NID' | 'CONTACT_INFO' | 'NOMINEE' | 'GUARANTOR' | 'DOCUMENT';
    oldValue: string;
    proposedValue: string;
    supportingDocumentUrl?: string;
  }): { success: boolean; message: string } {
    // Check if there's already a pending request of the same type for this member
    const existingPending = this.profileRequests.find(
      (r) => r.memberId === params.memberId && r.requestType === params.requestType && r.status === 'PENDING'
    );
    if (existingPending) {
      return { success: false, message: 'এই বিষয়ের একটি আবেদন ইতিমধ্যেই অনুমোদনের অপেক্ষায় আছে।' };
    }

    const reqId = `REQ-PRF-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const newReq: ProfileUpdateRequest = {
      id: reqId,
      memberId: params.memberId,
      memberName: params.memberName,
      requestType: params.requestType,
      oldValue: params.oldValue,
      proposedValue: params.proposedValue,
      supportingDocumentUrl: params.supportingDocumentUrl,
      requestDate: new Date().toISOString().split('T')[0],
      status: 'PENDING',
    };

    this.profileRequests.unshift(newReq);
    this.saveProfileRequests();

    this.logAudit(params.memberName, 'প্রোফাইল সংশোধন আবেদন', reqId, `${params.requestType} সংশোধনের আবেদন দাখিল`);

    broadcastNotificationEvent({
      id: reqId,
      kind: 'MEMBER_REQUEST',
      title: `সদস্য তথ্য সংশোধন আবেদন: ${params.memberName}`,
      message: `${params.requestType} পরিবর্তনের আবেদন এসেছে।`,
      audience: 'STAFF',
      priority: 'NORMAL',
    });

    return { success: true, message: 'প্রোফাইল সংশোধনের আবেদন সফলভাবে দাখিল হয়েছে।' };
  }

  public approveProfileUpdateRequest(
    requestId: string,
    actor: string,
    notes?: string
  ): { success: boolean; message: string } {
    const req = this.profileRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'আবেদনটি পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'আবেদনটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };

    const member = this.getMemberById(req.memberId);
    if (member) {
      if (req.requestType === 'PHOTO') {
        member.photoUrl = req.proposedValue;
      } else if (req.requestType === 'CONTACT_INFO') {
        try {
          const parsed = JSON.parse(req.proposedValue);
          if (parsed.mobileNumber) member.mobileNumber = parsed.mobileNumber;
          if (parsed.address) member.address = parsed.address;
        } catch {
          member.address = req.proposedValue;
        }
      } else if (req.requestType === 'NID') {
        member.nidNumber = req.proposedValue;
      } else if (req.requestType === 'NOMINEE') {
        try {
          const parsed = JSON.parse(req.proposedValue);
          member.nominee = {
            ...(member.nominee || { name: '', relation: '', mobile: '', nid: '', sharePercent: 100 }),
            ...parsed,
          };
        } catch {
          member.nominee = {
            ...(member.nominee || { name: '', relation: 'অন্যান্য', mobile: '', nid: '', sharePercent: 100 }),
            name: req.proposedValue,
          };
        }
      } else if (req.requestType === 'GUARANTOR') {
        try {
          const parsed = JSON.parse(req.proposedValue);
          member.guarantor = {
            ...(member.guarantor || { name: '', relation: '', mobile: '', nid: '' }),
            ...parsed,
          };
        } catch {
          member.guarantor = {
            ...(member.guarantor || { name: '', relation: 'অন্যান্য', mobile: '', nid: '' }),
            name: req.proposedValue,
          };
        }
      } else if (req.requestType === 'DOCUMENT' && req.supportingDocumentUrl) {
        member.documents = member.documents || [];
        member.documents.unshift({
          id: `DOC-${Date.now().toString().slice(-6)}`,
          type: 'OTHER',
          category: 'MEMBER',
          title: req.proposedValue || 'সদস্যের দাখিলকৃত ডকুমেন্ট',
          fileUrl: req.supportingDocumentUrl,
          uploadedAt: new Date().toISOString().split('T')[0],
          uploadedBy: actor,
        });
      }
      member.updatedAt = new Date().toISOString();
      this.saveMembers();
    }

    req.status = 'APPROVED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = notes;
    this.saveProfileRequests();

    this.logAudit(actor, 'প্রোফাইল সংশোধন অনুমোদন', requestId, `${req.memberName}-এর তথ্য মূল প্রোফাইলে হালনাগাদ করা হয়েছে`);
    return { success: true, message: 'সংশোধন অনুমোদিত এবং মূল প্রোফাইলে হালনাগাদ করা হয়েছে।' };
  }

  public rejectProfileUpdateRequest(
    requestId: string,
    actor: string,
    reason: string
  ): { success: boolean; message: string } {
    const req = this.profileRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'আবেদনটি পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'আবেদনটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };

    req.status = 'REJECTED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reason;
    this.saveProfileRequests();

    this.logAudit(actor, 'প্রোফাইল সংশোধন বাতিল', requestId, `বাতিলের কারণ: ${reason}`);
    return { success: true, message: 'সংশোধন আবেদন বাতিল করা হয়েছে।' };
  }

  // Receipts
  public getAllReceipts(): OfficialReceipt[] {
    this.syncReceiptDatesWithLoans();
    return [...this.receipts];
  }

  public getReceiptsByMember(memberId: string): OfficialReceipt[] {
    this.syncReceiptDatesWithLoans();
    return this.receipts.filter((r) => this.isSameMemberId(r.memberId, memberId));
  }

  public getReceiptByNumber(receiptNumber: string): OfficialReceipt | undefined {
    this.syncReceiptDatesWithLoans();
    return this.receipts.find((r) => r.receiptNumber === receiptNumber);
  }

  public updateReceiptMetadata(
    receiptNumber: string,
    updates: Partial<
      Pick<
        OfficialReceipt,
        | 'receiptNumber'
        | 'paymentDate'
        | 'paymentTime'
        | 'memberName'
        | 'memberMobile'
        | 'paymentMethod'
        | 'transactionReference'
        | 'referenceNumber'
        | 'detailsNote'
        | 'receivedBy'
        | 'authoritySignatureUrl'
        | 'customerSignatureUrl'
      >
    >,
    actor: string,
    fallbackReceipt?: OfficialReceipt
  ): { success: boolean; message: string; receipt?: OfficialReceipt } {
    const cleanNo = (receiptNumber || '').trim();
    if (!cleanNo) {
      return { success: false, message: 'সঠিক রসিদ নম্বর পাওয়া যায়নি।' };
    }

    const idx = this.receipts.findIndex((r) => r.receiptNumber === cleanNo);
    const existing = idx >= 0 ? this.receipts[idx] : fallbackReceipt;
    if (!existing) {
      return { success: false, message: 'রসিদ খুঁজে পাওয়া যায়নি।' };
    }

    let nextReceiptNo = existing.receiptNumber;
    if (updates.receiptNumber !== undefined) {
      const candidate = updates.receiptNumber.trim();
      if (!candidate) {
        return { success: false, message: 'রসিদ নম্বর খালি রাখা যাবে না।' };
      }
      if (candidate !== cleanNo && this.isMemberReceiptNumberUsed(candidate, cleanNo)) {
        return {
          success: false,
          message: `রসিদ নম্বর "${candidate}" ইতিমধ্যেই অন্য একটি সদস্য রসিদে ব্যবহৃত হয়েছে। অনুগ্রহ করে ভিন্ন নম্বর দিন।`,
        };
      }
      nextReceiptNo = candidate;
    }

    const cleanRef =
      updates.transactionReference !== undefined
        ? updates.transactionReference.trim() || undefined
        : existing.transactionReference;
    const cleanRefNo =
      updates.referenceNumber !== undefined
        ? updates.referenceNumber.trim() || undefined
        : existing.referenceNumber;

    const nextDate = updates.paymentDate !== undefined ? updates.paymentDate.trim() || existing.paymentDate : existing.paymentDate;
    if (
      existing.type === 'LOAN_INSTALLMENT' &&
      !this.isDisbursementReceiptRecord(existing) &&
      nextDate !== existing.paymentDate
    ) {
      const conflict = this.findConflictingMonthlyInstallmentReceipt(
        existing.memberId,
        nextDate,
        existing.loanId,
        cleanNo
      );
      if (conflict) {
        return {
          success: false,
          message: `তারিখ পরিবর্তন করা যায়নি: ${nextDate.slice(0, 7)} মাসে ইতিমধ্যেই কিস্তি রসিদ #${conflict.receiptNumber} (${conflict.paymentDate}) রয়েছে। একই মাসে ডাবল কিস্তি রাখা যাবে না।`,
        };
      }
    }

    // Strictly keep amount, previousDeposit, totalDepositAfter, itemizedLines untouched
    const updated: OfficialReceipt = {
      ...existing,
      variant: 'MEMBER',
      receiptNumber: nextReceiptNo,
      paymentDate: nextDate,
      paymentTime: updates.paymentTime !== undefined ? updates.paymentTime.trim() : existing.paymentTime,
      memberName: updates.memberName !== undefined ? updates.memberName.trim() || existing.memberName : existing.memberName,
      memberMobile: updates.memberMobile !== undefined ? updates.memberMobile.trim() : existing.memberMobile,
      paymentMethod: updates.paymentMethod || existing.paymentMethod,
      transactionReference: cleanRef,
      referenceNumber: cleanRefNo !== undefined ? cleanRefNo : cleanRef,
      detailsNote: updates.detailsNote !== undefined ? updates.detailsNote.trim() : existing.detailsNote,
      receivedBy: updates.receivedBy !== undefined ? updates.receivedBy.trim() || existing.receivedBy : existing.receivedBy,
      authoritySignatureUrl:
        updates.authoritySignatureUrl !== undefined
          ? updates.authoritySignatureUrl || undefined
          : existing.authoritySignatureUrl,
      customerSignatureUrl:
        updates.customerSignatureUrl !== undefined
          ? updates.customerSignatureUrl || undefined
          : existing.customerSignatureUrl,
      approvedBy: actor || existing.approvedBy,
      metadataEdited: true,
    };

    if (idx >= 0) {
      this.receipts[idx] = updated;
    } else {
      this.receipts.unshift(updated);
    }

    this.saveReceipts();
    this.reconcileLoansFromReceipts();

    if (nextReceiptNo !== cleanNo) {
      let reqChanged = false;
      this.paymentRequests.forEach((p) => {
        if (p.generatedReceiptNumber === cleanNo) {
          p.generatedReceiptNumber = nextReceiptNo;
          reqChanged = true;
        }
      });
      if (reqChanged) this.savePaymentRequests();

      let memChanged = false;
      this.members.forEach((m) => {
        if (m.admissionReceiptRef === cleanNo) {
          m.admissionReceiptRef = nextReceiptNo;
          memChanged = true;
        }
        if (m.insuranceReceiptRef === cleanNo) {
          m.insuranceReceiptRef = nextReceiptNo;
          memChanged = true;
        }
      });
      if (memChanged) this.saveMembers();

      try {
        const rawTrx = localStorage.getItem('bbl_transactions_v1');
        if (rawTrx) {
          const parsed = JSON.parse(rawTrx);
          if (Array.isArray(parsed)) {
            let trxChanged = false;
            const mapped = parsed.map((t: any) => {
              if (t?.referenceType !== 'PARTNER' && t?.receiptNumber === cleanNo) {
                trxChanged = true;
                return { ...t, receiptNumber: nextReceiptNo };
              }
              return t;
            });
            if (trxChanged) {
              localStorage.setItem('bbl_transactions_v1', JSON.stringify(mapped));
              emitLocalStorageMutation('bbl_transactions_v1');
            }
          }
        }
      } catch {}
    }

    this.logAudit(
      actor || 'সমিতি কর্তৃপক্ষ',
      'রসিদ তথ্য সংশোধন',
      updated.memberId,
      `রসিদ ${cleanNo}${nextReceiptNo !== cleanNo ? ` -> ${nextReceiptNo}` : ''}-এর সাধারণ তথ্য হালনাগাদ করা হয়েছে (টাকার হিসাব অপরিবর্তিত)`
    );

    const finalReceipt = this.receipts.find((r) => r.receiptNumber === nextReceiptNo) || updated;
    return {
      success: true,
      message: 'রসিদের তথ্য সফলভাবে সংরক্ষণ করা হয়েছে এবং কিস্তির সিরিয়াল সমন্বয় সম্পন্ন হয়েছে।',
      receipt: finalReceipt,
    };
  }

  private syncJournalTransactionForReceipt(
    receipt: OfficialReceipt,
    oldReceiptNo: string,
    updates: {
      amount?: number;
      date?: string;
      paymentMethod?: PaymentMethod;
      receiptNumber?: string;
      transactionType?: string;
      approvalStatus?: 'POSTED' | 'REJECTED';
      auditTrailAppend?: string;
    }
  ): void {
    try {
      const rawTrx = localStorage.getItem('bbl_transactions_v1');
      if (!rawTrx) return;
      const parsed = JSON.parse(rawTrx);
      if (!Array.isArray(parsed)) return;
      let changed = false;
      const mapped = parsed.map((t: any) => {
        if (
          t &&
          t.referenceType !== 'PARTNER' &&
          ((receipt.transactionId && t.id === receipt.transactionId) ||
            (oldReceiptNo && t.receiptNumber === oldReceiptNo) ||
            (receipt.receiptNumber && t.receiptNumber === receipt.receiptNumber))
        ) {
          changed = true;
          return {
            ...t,
            amount: updates.amount !== undefined ? updates.amount : t.amount,
            date: updates.date !== undefined ? updates.date : t.date,
            paymentMethod: updates.paymentMethod !== undefined ? updates.paymentMethod : t.paymentMethod,
            receiptNumber: updates.receiptNumber !== undefined ? updates.receiptNumber : t.receiptNumber,
            transactionType: updates.transactionType !== undefined ? updates.transactionType : t.transactionType,
            approvalStatus: updates.approvalStatus !== undefined ? updates.approvalStatus : t.approvalStatus,
            auditTrail: updates.auditTrailAppend
              ? `${t.auditTrail || ''} | ${updates.auditTrailAppend}`.trim()
              : t.auditTrail,
          };
        }
        return t;
      });
      if (changed) {
        localStorage.setItem('bbl_transactions_v1', JSON.stringify(mapped));
        emitLocalStorageMutation('bbl_transactions_v1');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
        }
      }
    } catch {}
  }

  private getReceiptCategoryAmounts(receipt: OfficialReceipt): {
    installmentAmt: number;
    savingsAmt: number;
    dpsAmt: number;
    admissionAmt: number;
    insuranceAmt: number;
  } {
    if (receipt.itemizedLines && receipt.itemizedLines.length > 0) {
      let installmentAmt = 0;
      let savingsAmt = 0;
      let dpsAmt = 0;
      let admissionAmt = 0;
      let insuranceAmt = 0;
      for (const line of receipt.itemizedLines) {
        const lbl = line.label || '';
        const amt = Number(line.amount) || 0;
        if (lbl.includes('কিস্তি') || lbl.includes('Installment')) installmentAmt += amt;
        else if (lbl.includes('সঞ্চয়') || lbl.includes('সঞ্চয়') || lbl.includes('Savings')) savingsAmt += amt;
        else if (lbl.includes('ডিপিএস') || lbl.includes('DPS')) dpsAmt += amt;
        else if (lbl.includes('ভর্তি') || lbl.includes('Admission')) admissionAmt += amt;
        else if (lbl.includes('বীমা') || lbl.includes('ইনস্যুরেন্স') || lbl.includes('Insurance')) insuranceAmt += amt;
        else savingsAmt += amt;
      }
      return { installmentAmt, savingsAmt, dpsAmt, admissionAmt, insuranceAmt };
    }
    if (
      typeof receipt.currentInstallmentPaid === 'number' ||
      typeof receipt.currentSavingsDeposit === 'number'
    ) {
      const installmentAmt = Math.max(0, Number(receipt.currentInstallmentPaid) || 0);
      const savingsAmt = Math.max(0, Number(receipt.currentSavingsDeposit) || 0);
      return {
        installmentAmt,
        savingsAmt,
        dpsAmt: 0,
        admissionAmt: receipt.type === 'ADMISSION_FEE' ? receipt.amount : 0,
        insuranceAmt: receipt.type === 'INSURANCE_FEE' ? receipt.amount : 0,
      };
    }
    return {
      installmentAmt: receipt.type === 'LOAN_INSTALLMENT' ? receipt.amount : 0,
      savingsAmt: receipt.type === 'SAVINGS_DEPOSIT' ? receipt.amount : 0,
      dpsAmt: 0,
      admissionAmt: receipt.type === 'ADMISSION_FEE' ? receipt.amount : 0,
      insuranceAmt: receipt.type === 'INSURANCE_FEE' ? receipt.amount : 0,
    };
  }

  private shiftSubsequentMemberReceiptsRunningTotals(
    memberId: string,
    editedReceiptNumber: string,
    receiptType: OfficialReceipt['type'],
    deltaAmount: number,
    savingsDelta: number = 0
  ): void {
    if (deltaAmount === 0 && savingsDelta === 0) return;
    // Receipts array is stored newest-first (unshift). Find chronological index of edited receipt.
    const sameMemberIndices: number[] = [];
    for (let i = this.receipts.length - 1; i >= 0; i--) {
      const r = this.receipts[i];
      const isDisb = r.detailsNote?.includes('বিতরণ') || r.detailsNote?.includes('Disbursed');
      if (r.memberId === memberId && r.postedStatus !== 'REVERSED' && !isDisb) {
        sameMemberIndices.push(i);
      }
    }
    const targetPos = sameMemberIndices.findIndex(
      (idx) => this.receipts[idx].receiptNumber === editedReceiptNumber
    );
    if (targetPos < 0) return;

    for (let k = targetPos + 1; k < sameMemberIndices.length; k++) {
      const r = this.receipts[sameMemberIndices[k]];
      if (deltaAmount !== 0 && (r.type === receiptType || (r.itemizedLines && r.itemizedLines.length > 0))) {
        if (typeof r.previousDeposit === 'number') {
          r.previousDeposit = Math.max(0, r.previousDeposit + deltaAmount);
        }
        if (typeof r.totalDepositAfter === 'number') {
          r.totalDepositAfter = Math.max(0, r.totalDepositAfter + deltaAmount);
        }
      }
      if (savingsDelta !== 0) {
        if (typeof r.previousSavingsBalance === 'number') {
          r.previousSavingsBalance = Math.max(0, r.previousSavingsBalance + savingsDelta);
        }
        if (typeof r.totalSavingsAfter === 'number') {
          r.totalSavingsAfter = Math.max(0, r.totalSavingsAfter + savingsDelta);
        }
        if (Array.isArray(r.itemizedLines) && typeof r.totalSavingsAfter === 'number') {
          r.itemizedLines = r.itemizedLines.map((line) =>
            line.label.includes('সঞ্চয়')
              ? { ...line, totalAfter: r.totalSavingsAfter }
              : line
          );
        }
      }
    }
  }

  /**
   * Admin full financial correction of an already-posted Member deposit receipt.
   * Adjusts Member savings/fees, Loan principal/profit/schedule, running receipt totals,
   * PaymentRequest records, Journal transactions, and Audit Trail atomically.
   */
  public correctMemberDepositReceipt(params: {
    receiptNumber: string;
    newInstallmentAmount?: number;
    newSavingsAmount?: number;
    newDpsAmount?: number;
    newAdmissionAmount?: number;
    newInsuranceAmount?: number;
    newSingleAmount?: number;
    newDate?: string;
    newPaymentMethod?: PaymentMethod;
    newTransactionReference?: string;
    newDetailsNote?: string;
    newReceiptNumber?: string;
    correctionReason: string;
    actor: string;
    fallbackReceipt?: OfficialReceipt;
  }): { success: boolean; message: string; receipt?: OfficialReceipt } {
    const cleanNo = (params.receiptNumber || '').trim();
    if (!cleanNo) return { success: false, message: 'সঠিক রসিদ নম্বর পাওয়া যায়নি।' };

    const reason = (params.correctionReason || '').trim();
    if (!reason) return { success: false, message: 'আর্থিক সংশোধনের কারণ উল্লেখ করা বাধ্যতামূলক।' };

    const idx = this.receipts.findIndex((r) => r.receiptNumber === cleanNo);
    const existing = idx >= 0 ? this.receipts[idx] : params.fallbackReceipt;
    if (!existing) return { success: false, message: 'রসিদ খুঁজে পাওয়া যায়নি।' };
    if (existing.postedStatus === 'REVERSED') {
      return { success: false, message: 'বাতিলকৃত (REVERSED) রসিদ আর সংশোধন করা যাবে না।' };
    }

    const isDisbursementVoucher =
      existing.detailsNote?.includes('বিতরণ') || existing.detailsNote?.includes('Disbursed');
    if (isDisbursementVoucher) {
      return {
        success: false,
        message: 'ঋণ বিতরণ ভাউচারের টাকার পরিমাণ এখান থেকে পরিবর্তন করা যাবে না। কেবল তারিখ বা নোট এডিট করুন।',
      };
    }

    const member = this.getMemberById(existing.memberId);
    if (!member) return { success: false, message: 'সদস্য রেকর্ড খুঁজে পাওয়া যায়নি।' };

    // Validate duplicate receipt number if renamed
    let nextReceiptNo = existing.receiptNumber;
    if (params.newReceiptNumber !== undefined) {
      const candidate = params.newReceiptNumber.trim();
      if (!candidate) return { success: false, message: 'রসিদ নম্বর খালি রাখা যাবে না।' };
      if (candidate !== cleanNo && this.isMemberReceiptNumberUsed(candidate, cleanNo)) {
        return {
          success: false,
          message: `রসিদ নম্বর "${candidate}" ইতিমধ্যেই অন্য একটি সদস্য রসিদে ব্যবহৃত হয়েছে।`,
        };
      }
      nextReceiptNo = candidate;
    }

    const oldCats = this.getReceiptCategoryAmounts(existing);
    const hasMultiLineInput =
      params.newInstallmentAmount !== undefined ||
      params.newSavingsAmount !== undefined ||
      params.newDpsAmount !== undefined ||
      params.newAdmissionAmount !== undefined ||
      params.newInsuranceAmount !== undefined;

    let newInstAmt = oldCats.installmentAmt;
    let newSavAmt = oldCats.savingsAmt;
    let newDpsAmt = oldCats.dpsAmt;
    let newAdmAmt = oldCats.admissionAmt;
    let newInsAmt = oldCats.insuranceAmt;

    if (hasMultiLineInput) {
      newInstAmt = Math.max(0, Number(params.newInstallmentAmount ?? oldCats.installmentAmt) || 0);
      newSavAmt = Math.max(0, Number(params.newSavingsAmount ?? oldCats.savingsAmt) || 0);
      newDpsAmt = Math.max(0, Number(params.newDpsAmount ?? oldCats.dpsAmt) || 0);
      newAdmAmt = Math.max(0, Number(params.newAdmissionAmount ?? oldCats.admissionAmt) || 0);
      newInsAmt = Math.max(0, Number(params.newInsuranceAmount ?? oldCats.insuranceAmt) || 0);
    } else if (params.newSingleAmount !== undefined) {
      const targetSingle = Math.max(0, Number(params.newSingleAmount) || 0);
      if (existing.type === 'LOAN_INSTALLMENT') newInstAmt = targetSingle;
      else if (existing.type === 'SAVINGS_DEPOSIT') newSavAmt = targetSingle;
      else if (existing.type === 'ADMISSION_FEE') newAdmAmt = targetSingle;
      else if (existing.type === 'INSURANCE_FEE') newInsAmt = targetSingle;
    }

    const totalNewAmount = newInstAmt + newSavAmt + newDpsAmt + newAdmAmt + newInsAmt;
    if (totalNewAmount <= 0) {
      return {
        success: false,
        message: 'সংশোধিত মোট জমার পরিমাণ ০ টাকার বেশি হতে হবে। সম্পূর্ণ বাতিল করতে চাইলে "বাতিল/রিভার্স" অপশন ব্যবহার করুন।',
      };
    }

    const instDelta = newInstAmt - oldCats.installmentAmt;
    const savDelta = newSavAmt - oldCats.savingsAmt;
    const dpsDelta = newDpsAmt - oldCats.dpsAmt;
    const admDelta = newAdmAmt - oldCats.admissionAmt;
    const insDelta = newInsAmt - oldCats.insuranceAmt;
    const totalDelta = totalNewAmount - existing.amount;
    const effectiveDate = params.newDate?.trim() || existing.paymentDate;

    if (newInstAmt > 0 && effectiveDate !== existing.paymentDate) {
      const conflict = this.findConflictingMonthlyInstallmentReceipt(
        member.id,
        effectiveDate,
        existing.loanId,
        cleanNo
      );
      if (conflict) {
        return {
          success: false,
          message: `তারিখ পরিবর্তন করা যায়নি: ${effectiveDate.slice(0, 7)} মাসে ইতিমধ্যেই কিস্তি রসিদ #${conflict.receiptNumber} (${conflict.paymentDate}) রয়েছে। একই মাসে ডাবল কিস্তি রাখা যাবে না।`,
        };
      }
    }

    // 1. Reconcile Loan & Schedule if loan installment involved
    let newPrincipalComp = existing.principalComponent || 0;
    let newProfitComp = existing.profitComponent || 0;

    if (oldCats.installmentAmt > 0 || newInstAmt > 0) {
      const loan = existing.loanId
        ? this.getLoanById(existing.loanId)
        : this.getLoansByMemberId(member.id).find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED');

      const oldPrincipal =
        typeof existing.principalComponent === 'number'
          ? existing.principalComponent
          : loan && loan.totalPayableAmount > 0
          ? Math.round(oldCats.installmentAmt * (loan.approvedAmount / loan.totalPayableAmount))
          : oldCats.installmentAmt;
      const oldProfit =
        typeof existing.profitComponent === 'number'
          ? existing.profitComponent
          : Math.max(0, oldCats.installmentAmt - oldPrincipal);

      if (newInstAmt === 0) {
        newPrincipalComp = 0;
        newProfitComp = 0;
      } else if (instDelta === 0) {
        newPrincipalComp = oldPrincipal;
        newProfitComp = oldProfit;
      } else if (loan && loan.totalPayableAmount > 0) {
        const principalRatio = loan.approvedAmount / loan.totalPayableAmount;
        newPrincipalComp = Math.min(newInstAmt, Math.round(newInstAmt * principalRatio));
        newProfitComp = Math.max(0, newInstAmt - newPrincipalComp);
      } else {
        newProfitComp = Math.round(newInstAmt * (10 / 110));
        newPrincipalComp = newInstAmt - newProfitComp;
      }

      const pDelta = newPrincipalComp - oldPrincipal;
      const prDelta = newProfitComp - oldProfit;

      if (loan) {
        loan.totalPrincipalRepaid = Math.max(0, (loan.totalPrincipalRepaid || 0) + pDelta);
        loan.totalProfitRepaid = Math.max(0, (loan.totalProfitRepaid || 0) + prDelta);
        loan.outstandingPrincipal = Math.max(0, loan.approvedAmount - loan.totalPrincipalRepaid);
        const totalRepaid = loan.totalPrincipalRepaid + loan.totalProfitRepaid;
        loan.outstandingTotal = Math.max(0, (loan.totalPayableAmount || 0) - totalRepaid);

        // Update matching schedule row if found
        if (loan.schedule && loan.schedule.length > 0) {
          let schedRow = existing.installmentNumber
            ? loan.schedule.find((s) => s.installmentNumber === existing.installmentNumber)
            : undefined;
          if (!schedRow) {
            schedRow =
              loan.schedule.find(
                (s) =>
                  (s.status === 'PAID' || s.status === 'PARTIAL') &&
                  s.paidDate === existing.paymentDate &&
                  Math.abs((s.paidAmount || 0) - oldCats.installmentAmt) <= 1
              ) ||
              loan.schedule
                .slice()
                .reverse()
                .find((s) => s.status === 'PAID' || s.status === 'PARTIAL');
          }
          if (schedRow) {
            schedRow.paidAmount = Math.max(0, (schedRow.paidAmount || 0) + instDelta);
            schedRow.paidDate = schedRow.paidAmount > 0 ? effectiveDate : undefined;
            if (schedRow.paidAmount <= 0) {
              schedRow.status = 'PENDING';
            } else if (schedRow.paidAmount >= schedRow.totalAmount - 1) {
              schedRow.status = 'PAID';
            } else {
              schedRow.status = 'PARTIAL';
            }
          }
          loan.installmentsPaidCount = loan.schedule.filter((s) => s.status === 'PAID').length;
        }

        if (loan.outstandingTotal <= 0) {
          loan.outstandingTotal = 0;
          loan.outstandingPrincipal = 0;
          loan.loanStatus = 'COMPLETED';
          loan.nextInstallmentDueDate = undefined;
          if (member.activeLoanId === loan.id) {
            member.activeLoanId = undefined;
            member.nextInstallmentDate = undefined;
            member.nextInstallmentAmount = 0;
          }
        } else {
          loan.loanStatus = 'ACTIVE';
          const nextPending = loan.schedule?.find(
            (s) => s.status === 'PENDING' || s.status === 'OVERDUE' || s.status === 'PARTIAL'
          );
          loan.nextInstallmentDueDate = nextPending?.dueDate || loan.nextInstallmentDueDate;
          member.activeLoanId = loan.id;
          member.nextInstallmentDate = loan.nextInstallmentDueDate;
          if (nextPending) member.nextInstallmentAmount = nextPending.totalAmount;
        }
        this.saveLoans();
      }

      member.totalLoanPrincipalPaid = Math.max(0, (member.totalLoanPrincipalPaid || 0) + pDelta);
      member.totalLoanProfitPaid = Math.max(0, (member.totalLoanProfitPaid || 0) + prDelta);
      member.currentLoanOutstanding = this.getLoansByMemberId(member.id)
        .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
        .reduce((sum, l) => sum + (l.outstandingPrincipal || 0), 0);
    }

    // 2. Reconcile Savings
    if (savDelta !== 0) {
      member.totalSavingsDeposits = Math.max(0, (member.totalSavingsDeposits || 0) + savDelta);
      member.currentSavingsBalance = Math.max(
        0,
        member.totalSavingsDeposits - (member.totalSavingsWithdrawals || 0)
      );
      if (member.initialSavingsRequired > 0) {
        member.initialSavingsPaid = Math.max(
          0,
          Math.min(member.initialSavingsRequired, (member.initialSavingsPaid || 0) + savDelta)
        );
        member.initialSavingsStatus =
          member.initialSavingsPaid >= member.initialSavingsRequired ? 'PAID' : 'DUE';
      }
    }

    // 3. Reconcile DPS
    if (dpsDelta !== 0) {
      (member as any).totalDpsDeposits = Math.max(0, ((member as any).totalDpsDeposits || 0) + dpsDelta);
      (member as any).currentDpsBalance = Math.max(0, ((member as any).currentDpsBalance || 0) + dpsDelta);
    }

    // 4. Reconcile Admission & Insurance Fees
    if (admDelta !== 0) {
      member.admissionFeePaid = Math.max(0, (member.admissionFeePaid || 0) + admDelta);
      if (!member.admissionFeeWaived) {
        member.admissionFeeStatus =
          member.admissionFeePaid >= member.admissionFeeRequired ? 'PAID' : 'DUE';
      }
    }
    if (insDelta !== 0) {
      member.insuranceFeePaid = Math.max(0, (member.insuranceFeePaid || 0) + insDelta);
      if (!member.insuranceFeeWaived) {
        member.insuranceStatus =
          member.insuranceFeePaid >= member.insuranceFeeRequired ? 'PAID' : 'DUE';
      }
    }

    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    // 5. Build Updated Receipt & Itemized Lines
    const newItemizedLines: { label: string; amount: number; totalAfter?: number }[] = [];

    const nextType: OfficialReceipt['type'] =
      newInstAmt > 0
        ? 'LOAN_INSTALLMENT'
        : newSavAmt > 0
        ? 'SAVINGS_DEPOSIT'
        : newAdmAmt > 0
        ? 'ADMISSION_FEE'
        : newInsAmt > 0
        ? 'INSURANCE_FEE'
        : existing.type;

    const prevDep =
      typeof existing.previousDeposit === 'number'
        ? Math.max(0, existing.previousDeposit)
        : 0;
    const nextTotalAfter = prevDep + totalNewAmount;
    const cleanRef =
      params.newTransactionReference !== undefined
        ? params.newTransactionReference.trim() || undefined
        : existing.transactionReference;
    const baseNote =
      params.newDetailsNote !== undefined ? params.newDetailsNote.trim() : existing.detailsNote;
    const correctionTag = `[সংশোধিত: ${new Date().toISOString().split('T')[0]} — ${reason}]`;
    const finalNote = baseNote.includes('[সংশোধিত:')
      ? baseNote
      : `${baseNote ? `${baseNote} ` : ''}${correctionTag}`.trim();

    const prevInstPaid =
      typeof existing.previousInstallmentPaid === 'number'
        ? Math.max(0, existing.previousInstallmentPaid)
        : Math.max(
            0,
            (existing.loanId
              ? (this.getLoanById(existing.loanId)?.totalPrincipalRepaid || 0) +
                (this.getLoanById(existing.loanId)?.totalProfitRepaid || 0) -
                newInstAmt
              : (member.totalLoanPrincipalPaid || 0) +
                (member.totalLoanProfitPaid || 0) -
                newInstAmt)
          );
    const prevSavBal =
      typeof existing.previousSavingsBalance === 'number'
        ? Math.max(0, existing.previousSavingsBalance)
        : Math.max(0, (member.currentSavingsBalance || 0) - newSavAmt);
    if (newInstAmt > 0) newItemizedLines.push({ label: 'কিস্তি আদায়', amount: newInstAmt, totalAfter: prevInstPaid + newInstAmt });
    if (newSavAmt > 0) newItemizedLines.push({ label: 'সঞ্চয় জমা', amount: newSavAmt, totalAfter: prevSavBal + newSavAmt });
    if (newDpsAmt > 0) newItemizedLines.push({ label: 'ডিপিএস জমা', amount: newDpsAmt, totalAfter: (member as any).currentDpsBalance ?? (member as any).totalDpsDeposits ?? newDpsAmt });
    if (newAdmAmt > 0) newItemizedLines.push({ label: 'ভর্তি ফি জমা', amount: newAdmAmt, totalAfter: member.admissionFeePaid ?? newAdmAmt });
    if (newInsAmt > 0) newItemizedLines.push({ label: 'বীমা ফান্ড জমা', amount: newInsAmt, totalAfter: member.insuranceFeePaid ?? newInsAmt });

    const updatedRemainingLoanDue = existing.loanId
      ? this.getLoanById(existing.loanId)?.outstandingTotal || 0
      : this.getLoansByMemberId(member.id)
          .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
          .reduce((s, l) => s + (l.outstandingTotal || 0), 0);

    const updatedReceipt: OfficialReceipt = {
      ...existing,
      variant: 'MEMBER',
      type: nextType,
      receiptNumber: nextReceiptNo,
      amount: totalNewAmount,
      previousDeposit: prevDep,
      totalDepositAfter: nextTotalAfter,
      previousInstallmentPaid: prevInstPaid,
      currentInstallmentPaid: newInstAmt,
      totalInstallmentPaidAfter: prevInstPaid + newInstAmt,
      remainingLoanDueAfter: updatedRemainingLoanDue,
      previousSavingsBalance: prevSavBal,
      currentSavingsDeposit: newSavAmt,
      totalSavingsAfter: prevSavBal + newSavAmt,
      itemizedLines:
        newItemizedLines.length > 0
          ? newItemizedLines
          : undefined,
      paymentDate: effectiveDate,
      paymentMethod: params.newPaymentMethod || existing.paymentMethod,
      transactionReference: cleanRef,
      referenceNumber: cleanRef,
      detailsNote: finalNote,
      principalComponent: newPrincipalComp > 0 ? newPrincipalComp : undefined,
      profitComponent: newProfitComp > 0 ? newProfitComp : undefined,
      approvedBy: params.actor || existing.approvedBy,
      metadataEdited: true,
    };

    if (idx >= 0) {
      this.receipts[idx] = updatedReceipt;
    } else {
      this.receipts.unshift(updatedReceipt);
    }

    this.shiftSubsequentMemberReceiptsRunningTotals(
      member.id,
      nextReceiptNo,
      updatedReceipt.type,
      totalDelta
    );
    this.saveReceipts();
    this.reconcileLoansFromReceipts();

    // Update linked PaymentRequest if any
    let reqChanged = false;
    this.paymentRequests.forEach((p) => {
      if (p.generatedReceiptNumber === cleanNo || p.postedTransactionId === existing.transactionId) {
        p.generatedReceiptNumber = nextReceiptNo;
        p.requestedAmount = totalNewAmount;
        p.depositDate = effectiveDate;
        p.adminReviewNote = `${p.adminReviewNote ? `${p.adminReviewNote} | ` : ''}সংশোধিত: ${reason}`;
        reqChanged = true;
      }
    });
    if (reqChanged) this.savePaymentRequests();

    // Sync Journal Transaction
    this.syncJournalTransactionForReceipt(updatedReceipt, cleanNo, {
      amount: totalNewAmount,
      date: effectiveDate,
      paymentMethod: updatedReceipt.paymentMethod,
      receiptNumber: nextReceiptNo,
      auditTrailAppend: `Corrected from ৳${existing.amount} to ৳${totalNewAmount} on ${effectiveDate} by ${params.actor}. Reason: ${reason}`,
    });

    this.logAudit(
      params.actor,
      'সদস্য ডিপোজিট / রসিদ সংশোধন',
      member.id,
      `রসিদ #${cleanNo}${nextReceiptNo !== cleanNo ? ` -> #${nextReceiptNo}` : ''}: ৳${existing.amount.toLocaleString()} → ৳${totalNewAmount.toLocaleString()}, তারিখ: ${effectiveDate}। কারণ: ${reason}`
    );

    const syncedReceipt = this.receipts.find((r) => r.receiptNumber === nextReceiptNo) || updatedReceipt;
    return {
      success: true,
      message: `রসিদ #${nextReceiptNo} ও সদস্যের সকল ব্যালেন্স সফলভাবে সংশোধন করা হয়েছে (পূর্বের: ৳${existing.amount.toLocaleString()} → নতুন: ৳${totalNewAmount.toLocaleString()})।`,
      receipt: syncedReceipt,
    };
  }

  /**
   * Permanently deletes a Member deposit receipt, rolls back all associated balances/loans/fees,
   * retires the receipt number so it can never be reused, removes linked requests & ledger traces,
   * and propagates deletions to IndexedDB and Cloud Firestore.
   */
  public reverseMemberDepositReceipt(
    receiptNumber: string,
    reason: string,
    _actor: string,
    fallbackReceipt?: OfficialReceipt
  ): { success: boolean; message: string; receipt?: OfficialReceipt; deleted?: boolean } {
    const cleanNo = (receiptNumber || '').trim();
    const cleanReason = (reason || '').trim() || 'অ্যাডমিন কর্তৃক স্থায়ীভাবে ডিলিট';
    if (!cleanNo) return { success: false, message: 'রসিদ নম্বর পাওয়া যায়নি।' };

    const idx = this.receipts.findIndex((r) => r.receiptNumber === cleanNo);
    const existing = idx >= 0 ? this.receipts[idx] : fallbackReceipt;
    if (!existing) return { success: false, message: 'রসিদ খুঁজে পাওয়া যায়নি।' };

    if (existing.detailsNote?.includes('বিতরণ') || existing.detailsNote?.includes('Disbursed')) {
      return { success: false, message: 'ঋণ বিতরণ ভাউচার এখান থেকে ডিলিট করা যাবে না।' };
    }

    const member = this.getMemberById(existing.memberId);
    const wasAlreadyReversed = existing.postedStatus === 'REVERSED';

    if (member && !wasAlreadyReversed) {
      const oldCats = this.getReceiptCategoryAmounts(existing);

      // 1. Roll back Loan
      if (oldCats.installmentAmt > 0) {
        const loan = existing.loanId
          ? this.getLoanById(existing.loanId)
          : this.getLoansByMemberId(member.id).find((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED');
        const oldPrincipal =
          typeof existing.principalComponent === 'number'
            ? existing.principalComponent
            : loan && loan.totalPayableAmount > 0
            ? Math.round(oldCats.installmentAmt * (loan.approvedAmount / loan.totalPayableAmount))
            : oldCats.installmentAmt;
        const oldProfit =
          typeof existing.profitComponent === 'number'
            ? existing.profitComponent
            : Math.max(0, oldCats.installmentAmt - oldPrincipal);

        if (loan) {
          loan.totalPrincipalRepaid = Math.max(0, (loan.totalPrincipalRepaid || 0) - oldPrincipal);
          loan.totalProfitRepaid = Math.max(0, (loan.totalProfitRepaid || 0) - oldProfit);
          loan.outstandingPrincipal = Math.max(0, loan.approvedAmount - loan.totalPrincipalRepaid);
          loan.outstandingTotal = Math.max(
            0,
            (loan.totalPayableAmount || 0) - (loan.totalPrincipalRepaid + loan.totalProfitRepaid)
          );
          if (loan.schedule && loan.schedule.length > 0) {
            const schedRow =
              (existing.installmentNumber
                ? loan.schedule.find((s) => s.installmentNumber === existing.installmentNumber)
                : undefined) ||
              loan.schedule
                .slice()
                .reverse()
                .find((s) => s.status === 'PAID' || s.status === 'PARTIAL');
            if (schedRow) {
              schedRow.paidAmount = Math.max(0, (schedRow.paidAmount || 0) - oldCats.installmentAmt);
              if (schedRow.paidAmount <= 0) {
                schedRow.paidAmount = 0;
                schedRow.paidDate = undefined;
                schedRow.status = 'PENDING';
              } else {
                schedRow.status = 'PARTIAL';
              }
            }
            loan.installmentsPaidCount = loan.schedule.filter((s) => s.status === 'PAID').length;
            const nextPending = loan.schedule.find((s) => s.status === 'PENDING' || s.status === 'OVERDUE' || s.status === 'PARTIAL');
            loan.nextInstallmentDueDate = nextPending?.dueDate;
          }
          loan.loanStatus = loan.outstandingTotal > 0 ? 'ACTIVE' : 'COMPLETED';
          if (loan.loanStatus === 'ACTIVE') {
            member.activeLoanId = loan.id;
            member.nextInstallmentDate = loan.nextInstallmentDueDate;
          }
          this.saveLoans();
        }
        member.totalLoanPrincipalPaid = Math.max(0, (member.totalLoanPrincipalPaid || 0) - oldPrincipal);
        member.totalLoanProfitPaid = Math.max(0, (member.totalLoanProfitPaid || 0) - oldProfit);
        member.currentLoanOutstanding = this.getLoansByMemberId(member.id)
          .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
          .reduce((sum, l) => sum + (l.outstandingPrincipal || 0), 0);
      }

      // 2. Roll back Savings, DPS, Admission, Insurance & clear receipt references
      if (oldCats.savingsAmt > 0) {
        member.totalSavingsDeposits = Math.max(0, (member.totalSavingsDeposits || 0) - oldCats.savingsAmt);
        member.currentSavingsBalance = Math.max(
          0,
          member.totalSavingsDeposits - (member.totalSavingsWithdrawals || 0)
        );
        if (member.initialSavingsRequired > 0) {
          member.initialSavingsPaid = Math.max(0, (member.initialSavingsPaid || 0) - oldCats.savingsAmt);
          member.initialSavingsStatus =
            member.initialSavingsPaid >= member.initialSavingsRequired ? 'PAID' : 'DUE';
        }
      }
      if (oldCats.dpsAmt > 0) {
        (member as any).totalDpsDeposits = Math.max(0, ((member as any).totalDpsDeposits || 0) - oldCats.dpsAmt);
        (member as any).currentDpsBalance = Math.max(0, ((member as any).currentDpsBalance || 0) - oldCats.dpsAmt);
      }
      if (oldCats.admissionAmt > 0 || member.admissionReceiptRef === cleanNo) {
        member.admissionFeePaid = Math.max(0, (member.admissionFeePaid || 0) - oldCats.admissionAmt);
        if (member.admissionReceiptRef === cleanNo) {
          member.admissionReceiptRef = undefined;
        }
        if (!member.admissionFeeWaived) {
          member.admissionFeeStatus =
            member.admissionFeePaid >= member.admissionFeeRequired ? 'PAID' : 'DUE';
        }
      }
      if (oldCats.insuranceAmt > 0 || member.insuranceReceiptRef === cleanNo) {
        member.insuranceFeePaid = Math.max(0, (member.insuranceFeePaid || 0) - oldCats.insuranceAmt);
        if (member.insuranceReceiptRef === cleanNo) {
          member.insuranceReceiptRef = undefined;
        }
        if (!member.insuranceFeeWaived) {
          member.insuranceStatus =
            member.insuranceFeePaid >= member.insuranceFeeRequired ? 'PAID' : 'DUE';
        }
      }

      member.updatedAt = new Date().toISOString();
      this.saveMembers();

      // 3. Shift running totals on subsequent receipts BEFORE removing this receipt
      this.shiftSubsequentMemberReceiptsRunningTotals(
        member.id,
        cleanNo,
        existing.type,
        -existing.amount,
        -oldCats.savingsAmt
      );
    } else if (member) {
      let refCleared = false;
      if (member.admissionReceiptRef === cleanNo) {
        member.admissionReceiptRef = undefined;
        refCleared = true;
      }
      if (member.insuranceReceiptRef === cleanNo) {
        member.insuranceReceiptRef = undefined;
        refCleared = true;
      }
      if (refCleared) {
        member.updatedAt = new Date().toISOString();
        this.saveMembers();
      }
    }

    // 4. Permanently remove receipt & mark cloud tombstones
    const rcpDocIds = getMemberReceiptCloudDocIds(cleanNo, (existing as any).id, existing.transactionId);
    this.receipts = this.receipts.filter((r) => {
      const rNo = String(r.receiptNumber || '').trim();
      if (rNo === cleanNo) return false;
      if (existing.transactionId && r.transactionId === existing.transactionId && rNo === existing.receiptNumber) {
        return false;
      }
      return true;
    });
    markDocDeletedTombstones('member_receipts', rcpDocIds);
    this.saveReceipts();
    this.reconcileLoansFromReceipts();

    // 5. Permanently remove linked PaymentRequests
    const removedReqRawIds: string[] = [];
    const removedPayReqDocIds: string[] = [];
    const nextPaymentRequests = this.paymentRequests.filter((p) => {
      const match =
        p.generatedReceiptNumber === cleanNo ||
        Boolean(existing.transactionId && p.postedTransactionId === existing.transactionId);
      if (match) {
        if (p.id) {
          removedReqRawIds.push(p.id);
          removedPayReqDocIds.push(sanitizeCloudDocId(`PAY_${p.id}`, 'PAY'));
        }
        return false;
      }
      return true;
    });
    if (nextPaymentRequests.length !== this.paymentRequests.length) {
      this.paymentRequests = nextPaymentRequests;
      if (removedPayReqDocIds.length > 0) {
        markDocDeletedTombstones('member_requests', removedPayReqDocIds);
      }
      this.savePaymentRequests();
    }

    // 6. Remove any audit logs mentioning the deleted receipt number so zero trace lingers
    const cleanAuditTarget = `#${cleanNo}`;
    const prevAuditLen = this.auditLogs.length;
    this.auditLogs = this.auditLogs.filter((a) => {
      const details = String(a?.details || '');
      const action = String(a?.action || '');
      if (details.includes(cleanAuditTarget)) return false;
      if (action.includes('রসিদ') && details.includes(cleanNo)) return false;
      return true;
    });
    if (this.auditLogs.length !== prevAuditLen) {
      this.saveAuditLogs();
    }

    // 7. Retire receipt number forever so it cannot be reused or re-suggested
    retireMemberReceiptNumbers([cleanNo, existing.receiptNumber]);

    // 8. Purge matching journal transactions & approvals
    const purgeRes = purgeMatchingTransactionsAndApprovals({
      kind: 'MEMBER',
      receiptNumbers: [cleanNo, existing.receiptNumber],
      transactionIds: existing.transactionId ? [existing.transactionId] : [],
      requestIds: removedReqRawIds,
    });

    // 9. Broadcast UI + live cash recomputation
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
        window.dispatchEvent(new CustomEvent('bbl_recompute_live_financial_state'));
      } catch {}
    }

    // 10. Propagate immediate Firestore deletion + clean domain push
    void cloudSyncService.deleteCloudDocsAndSyncDomains(
      {
        member_receipts: rcpDocIds,
        member_requests: removedPayReqDocIds,
        transactions: purgeRes.deletedTransactionDocIds,
        approvals: purgeRes.deletedApprovalDocIds,
      },
      ['members', 'loans', 'member_receipts', 'member_requests', 'transactions', 'approvals', 'somiti_settings']
    );

    return {
      success: true,
      deleted: true,
      message: `রসিদ #${cleanNo} (৳${(Number(existing.amount) || 0).toLocaleString()}) এবং এর সকল আর্থিক হিসাব ও রেকর্ড সিস্টেম থেকে সম্পূর্ণভাবে মুছে ফেলা হয়েছে (${cleanReason})।`,
    };
  }

  // Documents
  public addMemberDocument(
    memberId: string,
    doc: Omit<MemberRecord['documents'][0], 'id' | 'uploadedAt'>,
    actor: string
  ): { success: boolean; message: string; document?: MemberRecord['documents'][0] } {
    if (this.isMemberPortalSessionActive()) {
      return {
        success: false,
        message: 'সদস্য আইডি থেকে ডকুমেন্ট আপলোড অনুমোদিত নয়। অনুগ্রহ করে সমিতির অফিস থেকে আপলোড করুন।',
      };
    }
    const member = this.getMemberById(memberId);
    if (!member) {
      return { success: false, message: 'সদস্য পাওয়া যায়নি।' };
    }
    if (!doc.fileUrl || !doc.title.trim()) {
      return { success: false, message: 'ডকুমেন্টের শিরোনাম ও ফাইল নির্বাচন করা বাধ্যতামূলক।' };
    }

    const docId = `DOC-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const newDoc = {
      ...doc,
      id: docId,
      uploadedAt: new Date().toISOString().split('T')[0],
      uploadedBy: actor,
    };

    unmarkDocDeletedTombstone('member_documents', `${member.id}__${docId}`);
    if (!Array.isArray(member.documents)) {
      member.documents = [];
    }
    member.documents.unshift(newDoc);
    member.updatedAt = new Date().toISOString();
    this.saveMembers();

    this.logAudit(actor, 'ডকুমেন্ট আপলোড', memberId, `${doc.title} ডকুমেন্ট আপলোড করা হয়েছে`);
    return {
      success: true,
      message: `${doc.title} সফলভাবে সংরক্ষণ করা হয়েছে।`,
      document: newDoc,
    };
  }

  public updateMemberDocumentAsset(
    memberId: string,
    field:
      | 'photoUrl'
      | 'agreementDocUrl'
      | 'nidFrontUrl'
      | 'nidBackUrl'
      | 'nomineePhoto'
      | 'nomineeNidFront'
      | 'nomineeNidBack'
      | 'guarantorPhoto'
      | 'guarantorNidFront'
      | 'guarantorNidBack',
    fileDataUrl: string,
    actor: string = 'সমিতি কর্তৃপক্ষ'
  ): { success: boolean; message: string; member?: MemberRecord } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য আইডি থেকে ছবি বা ডকুমেন্ট পরিবর্তন অনুমোদিত নয়। অনুগ্রহ করে কাস্টমার কেয়ার বা সমিতি অফিসে যোগাযোগ করুন।' };
    }
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    let docTitle = 'ডকুমেন্ট';
    let docCategory: 'MEMBER' | 'NOMINEE' | 'GUARANTOR' = 'MEMBER';
    let docType: MemberRecord['documents'][0]['type'] = 'OTHER';

    if (field === 'photoUrl') {
      member.photoUrl = fileDataUrl;
      docTitle = 'সদস্যের ছবি (প্রোফাইল)';
      docCategory = 'MEMBER';
      docType = 'MEMBER_PHOTO';
    } else if (field === 'agreementDocUrl') {
      member.agreementDocUrl = fileDataUrl;
      docTitle = 'চুক্তিপত্র / এগ্রিমেন্ট পেপার';
      docCategory = 'MEMBER';
      docType = 'MEMBER_AGREEMENT';
    } else if (field === 'nidFrontUrl') {
      member.nidFrontUrl = fileDataUrl;
      docTitle = 'ভোটার আইডি (সামনের অংশ)';
      docCategory = 'MEMBER';
      docType = 'MEMBER_NID_FRONT';
    } else if (field === 'nidBackUrl') {
      member.nidBackUrl = fileDataUrl;
      docTitle = 'ভোটার আইডি (পেছনের অংশ)';
      docCategory = 'MEMBER';
      docType = 'MEMBER_NID_BACK';
    } else if (field === 'nomineePhoto') {
      if (!member.nominee) {
        member.nominee = { name: '', relation: '', mobile: '', nid: '', sharePercent: 100 };
      }
      member.nominee.photoUrl = fileDataUrl;
      docTitle = `নমিনীর ছবি (${member.nominee.name || 'নমিনী'})`;
      docCategory = 'NOMINEE';
      docType = 'NOMINEE_PHOTO';
    } else if (field === 'nomineeNidFront') {
      if (!member.nominee) {
        member.nominee = { name: '', relation: '', mobile: '', nid: '', sharePercent: 100 };
      }
      member.nominee.nidFrontUrl = fileDataUrl;
      docTitle = `নমিনীর ভোটার আইডি (সামনে)`;
      docCategory = 'NOMINEE';
      docType = 'NOMINEE_NID_FRONT';
    } else if (field === 'nomineeNidBack') {
      if (!member.nominee) {
        member.nominee = { name: '', relation: '', mobile: '', nid: '', sharePercent: 100 };
      }
      member.nominee.nidBackUrl = fileDataUrl;
      docTitle = `নমিনীর ভোটার আইডি (পেছনে)`;
      docCategory = 'NOMINEE';
      docType = 'NOMINEE_NID_BACK';
    } else if (field === 'guarantorPhoto') {
      if (!member.guarantor) {
        member.guarantor = { name: '', relation: '', mobile: '', nid: '' };
      }
      member.guarantor.photoUrl = fileDataUrl;
      docTitle = `জামিনদারের ছবি (${member.guarantor.name || 'জামিনদার'})`;
      docCategory = 'GUARANTOR';
      docType = 'GUARANTOR_PHOTO';
    } else if (field === 'guarantorNidFront') {
      if (!member.guarantor) {
        member.guarantor = { name: '', relation: '', mobile: '', nid: '' };
      }
      member.guarantor.nidFrontUrl = fileDataUrl;
      docTitle = `জামিনদারের NID (সামনের অংশ)`;
      docCategory = 'GUARANTOR';
      docType = 'GUARANTOR_NID_FRONT';
    } else if (field === 'guarantorNidBack') {
      if (!member.guarantor) {
        member.guarantor = { name: '', relation: '', mobile: '', nid: '' };
      }
      member.guarantor.nidBackUrl = fileDataUrl;
      docTitle = `জামিনদারের NID (পেছনের অংশ)`;
      docCategory = 'GUARANTOR';
      docType = 'GUARANTOR_NID_BACK';
    }

    const docId = `DOC-AUTO-${docType}`;
    unmarkDocDeletedTombstone('member_documents', `${member.id}__${field}`);
    unmarkDocDeletedTombstone('member_documents', `${member.id}__${docId}`);

    const newDoc = {
      id: docId,
      type: docType,
      category: docCategory,
      title: docTitle,
      fileUrl: fileDataUrl,
      uploadedAt: new Date().toISOString().split('T')[0],
      uploadedBy: actor,
    };
    const filteredDocs = (member.documents || []).filter((d) => {
      if (d?.id) unmarkDocDeletedTombstone('member_documents', `${member.id}__${d.id}`);
      return d && d.type !== docType;
    });
    member.documents = [newDoc, ...filteredDocs];
    member.updatedAt = new Date().toISOString();

    this.saveMembers();
    this.logAudit(actor, 'ম্যানুয়াল ডকুমেন্ট আপলোড', memberId, `${docTitle} সফলভাবে আপলোড ও সংরক্ষণ করা হয়েছে`);

    return { success: true, message: `${docTitle} সফলভাবে আপলোড করা হয়েছে।`, member };
  }

  public deleteMemberDocument(
    memberId: string,
    docIdOrField: string,
    actor: string = 'সমিতি কর্তৃপক্ষ'
  ): { success: boolean; message: string; member?: MemberRecord } {
    if (this.isMemberPortalSessionActive()) {
      return { success: false, message: 'সদস্য আইডি থেকে ডকুমেন্ট মুছে ফেলা অনুমোদিত নয়।' };
    }
    const member = this.getMemberById(memberId);
    if (!member) return { success: false, message: 'সদস্য পাওয়া যায়নি।' };

    const slotMap: Record<string, MemberRecord['documents'][0]['type']> = {
      photoUrl: 'MEMBER_PHOTO',
      agreementDocUrl: 'MEMBER_AGREEMENT',
      nidFrontUrl: 'MEMBER_NID_FRONT',
      nidBackUrl: 'MEMBER_NID_BACK',
      nomineePhoto: 'NOMINEE_PHOTO',
      nomineeNidFront: 'NOMINEE_NID_FRONT',
      nomineeNidBack: 'NOMINEE_NID_BACK',
      guarantorPhoto: 'GUARANTOR_PHOTO',
      guarantorNidFront: 'GUARANTOR_NID_FRONT',
      guarantorNidBack: 'GUARANTOR_NID_BACK',
    };

    const reverseSlotMap: Record<string, keyof typeof slotMap> = {
      MEMBER_PHOTO: 'photoUrl',
      MEMBER_AGREEMENT: 'agreementDocUrl',
      MEMBER_NID_FRONT: 'nidFrontUrl',
      MEMBER_NID_BACK: 'nidBackUrl',
      NOMINEE_PHOTO: 'nomineePhoto',
      NOMINEE_NID_FRONT: 'nomineeNidFront',
      NOMINEE_NID_BACK: 'nomineeNidBack',
      GUARANTOR_PHOTO: 'guarantorPhoto',
      GUARANTOR_NID_FRONT: 'guarantorNidFront',
      GUARANTOR_NID_BACK: 'guarantorNidBack',
    };

    const tombstoneKeys: string[] = [];
    let removedLabel = docIdOrField;

    const clearDirectSlot = (fieldKey: string) => {
      tombstoneKeys.push(`${member.id}__${fieldKey}`);
      if (fieldKey === 'photoUrl') member.photoUrl = undefined;
      else if (fieldKey === 'agreementDocUrl') member.agreementDocUrl = undefined;
      else if (fieldKey === 'nidFrontUrl') member.nidFrontUrl = undefined;
      else if (fieldKey === 'nidBackUrl') member.nidBackUrl = undefined;
      else if (fieldKey === 'nomineePhoto' && member.nominee) member.nominee.photoUrl = undefined;
      else if (fieldKey === 'nomineeNidFront' && member.nominee) member.nominee.nidFrontUrl = undefined;
      else if (fieldKey === 'nomineeNidBack' && member.nominee) member.nominee.nidBackUrl = undefined;
      else if (fieldKey === 'guarantorPhoto' && member.guarantor) member.guarantor.photoUrl = undefined;
      else if (fieldKey === 'guarantorNidFront' && member.guarantor) member.guarantor.nidFrontUrl = undefined;
      else if (fieldKey === 'guarantorNidBack' && member.guarantor) member.guarantor.nidBackUrl = undefined;
    };

    if (slotMap[docIdOrField]) {
      const targetType = slotMap[docIdOrField];
      clearDirectSlot(docIdOrField);
      tombstoneKeys.push(`${member.id}__DOC-AUTO-${targetType}`);
      const nextDocs: MemberRecord['documents'] = [];
      for (const d of member.documents || []) {
        if (d?.type === targetType) {
          removedLabel = d.title || removedLabel;
          if (d.id) tombstoneKeys.push(`${member.id}__${d.id}`);
        } else if (d) {
          nextDocs.push(d);
        }
      }
      member.documents = nextDocs;
    } else {
      const targetDoc = (member.documents || []).find((d) => d.id === docIdOrField);
      if (targetDoc) {
        removedLabel = targetDoc.title || docIdOrField;
        tombstoneKeys.push(`${member.id}__${targetDoc.id}`);
        const mappedSlot = reverseSlotMap[targetDoc.type];
        if (mappedSlot) {
          clearDirectSlot(mappedSlot);
          tombstoneKeys.push(`${member.id}__DOC-AUTO-${targetDoc.type}`);
        }
        member.documents = (member.documents || []).filter((d) => d.id !== docIdOrField);
      } else {
        tombstoneKeys.push(`${member.id}__${docIdOrField}`);
      }
    }

    markDocDeletedTombstones('member_documents', tombstoneKeys);
    member.updatedAt = new Date().toISOString();
    this.saveMembers();
    this.logAudit(actor, 'ডকুমেন্ট মুছে ফেলা', memberId, `${removedLabel} ডকুমেন্ট প্রোফাইল থেকে সরানো হয়েছে`);

    return {
      success: true,
      message: `ডকুমেন্ট (${removedLabel}) সফলভাবে মুছে ফেলা হয়েছে।`,
      member,
    };
  }

  // Compute 12 Real Financial Metrics from Posted Data
  public getDashboardMetrics(): {
    totalMembers: number;
    activeMembers: number;
    inactiveMembers: number;
    totalLoanDisbursed: number;
    totalLoanPrincipalRecovered: number;
    totalLoanProfitRecovered: number;
    totalOutstandingLoanPrincipal: number;
    totalAdmissionFeesCollected: number;
    totalInsuranceCollected: number;
    totalSavingsDeposits: number;
    totalSavingsWithdrawals: number;
    currentSavingsBalance: number;
  } {
    const totalMembers = this.members.length;
    const activeMembers = this.members.filter((m) => m.status === 'ACTIVE').length;
    const inactiveMembers = this.members.filter((m) => m.status === 'INACTIVE' || m.status === 'SUSPENDED').length;

    // Derived strictly from members and approved loans/receipts
    let totalLoanDisbursed = 0;
    let totalLoanPrincipalRecovered = 0;
    let totalLoanProfitRecovered = 0;
    let totalOutstandingLoanPrincipal = 0;
    let totalAdmissionFeesCollected = 0;
    let totalInsuranceCollected = 0;
    let totalSavingsDeposits = 0;
    let totalSavingsWithdrawals = 0;

    this.loans.forEach((loan) => {
      if (loan.loanStatus === 'ACTIVE' || loan.loanStatus === 'COMPLETED' || loan.loanStatus === 'OVERDUE') {
        totalLoanDisbursed += loan.approvedAmount;
        totalLoanPrincipalRecovered += loan.totalPrincipalRepaid;
        totalLoanProfitRecovered += loan.totalProfitRepaid;
        totalOutstandingLoanPrincipal += loan.outstandingPrincipal;
      }
    });

    this.members.forEach((m) => {
      totalAdmissionFeesCollected += m.admissionFeePaid;
      totalInsuranceCollected += m.insuranceFeePaid;
      totalSavingsDeposits += m.totalSavingsDeposits;
      totalSavingsWithdrawals += m.totalSavingsWithdrawals;
    });

    const currentSavingsBalance = totalSavingsDeposits - totalSavingsWithdrawals;

    return {
      totalMembers,
      activeMembers,
      inactiveMembers,
      totalLoanDisbursed,
      totalLoanPrincipalRecovered,
      totalLoanProfitRecovered,
      totalOutstandingLoanPrincipal,
      totalAdmissionFeesCollected,
      totalInsuranceCollected,
      totalSavingsDeposits,
      totalSavingsWithdrawals,
      currentSavingsBalance,
    };
  }

  private getAuditUserIdHintsMap(extraAudits: MemberAuditLog[] = []): Map<string, string> {
    const hints = new Map<string, string>();
    const combined = [...this.auditLogs, ...extraAudits];
    // Iterate reverse so latest update wins
    for (let i = combined.length - 1; i >= 0; i--) {
      const a = combined[i];
      if (!a?.targetId || !a?.details) continue;
      if (
        a.action === 'লগইন একাউন্ট সৃষ্টি' ||
        a.action === 'ইউজার আইডি পরিবর্তন' ||
        a.action === 'ইউজার আইডি ও পাসওয়ার্ড পরিবর্তন' ||
        a.action === 'পাসওয়ার্ড রিসেট' ||
        a.details.includes('ইউজার আইডি')
      ) {
        const mChange = /থেকে\s+(?:পরিবর্তন করে\s+)?([a-zA-Z0-9_.\-@]+)\s+(?:এবং|করা হয়েছে|করা হয়েছে)/.exec(a.details);
        const mCreate = /ইউজার আইডি\s+([a-zA-Z0-9_.\-@]+?)(?:-এর|\s+সফলভাবে|\s+থেকে)/.exec(a.details);
        const uid = (mChange?.[1] || mCreate?.[1] || '').trim().toLowerCase();
        if (uid && uid !== '—') {
          hints.set(String(a.targetId).trim().toUpperCase(), uid);
        }
      }
    }
    return hints;
  }

  private extractMemberNameFromText(text?: string, targetId?: string): string {
    if (!text) return '';
    const str = String(text);
    const idPattern = targetId ? targetId.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') : 'BBL-\\d+';
    const patterns = [
      new RegExp(`(?:সদস্য\\s+|থেকে\\s+)?([^()|:\\n,]{2,60})\\s*\\(${idPattern}\\)`, 'i'),
      new RegExp(`^(.{2,60}?)\\s*\\(${idPattern}\\)`, 'i'),
    ];
    for (const re of patterns) {
      const m = re.exec(str);
      if (m?.[1]) {
        const cleaned = m[1]
          .replace(/^(?:নতুন সদস্য|সদস্য|থেকে|হিসেবে|ঋণ বিতরণ|কিস্তি|সঞ্চয়|জমা)\s+/i, '')
          .trim();
        if (
          cleaned &&
          cleaned.length >= 2 &&
          cleaned !== 'মোঃ রফিকুল ইসলাম' &&
          !/^BBL-\d+$/i.test(cleaned)
        ) {
          return cleaned;
        }
      }
    }
    return '';
  }

  private extractAllBblIds(text?: string): string[] {
    if (!text) return [];
    const matches = String(text).toUpperCase().match(/\bBBL-\d+\b/g);
    return matches ? Array.from(new Set(matches)) : [];
  }

  private isRafiqulSeedText(name?: string, nid?: string, details?: string): boolean {
    if (nid === '1992581234567') return true;
    if (name && name.trim() === 'মোঃ রফিকুল ইসলাম') return true;
    if (details && details.includes('রফিকুল ইসলাম')) return true;
    return false;
  }

  public getRecoverableSummary(extra?: {
    receipts?: OfficialReceipt[];
    loans?: MemberLoan[];
    transactions?: any[];
    audits?: MemberAuditLog[];
    cloudMembers?: MemberRecord[];
    idbMembers?: MemberRecord[];
    portalHits?: Array<{ memberId: string; portalUid: string; portalAuthEmail: string; userIdHint?: string }>;
  }): {
    missingMembers: Array<{
      memberId: string;
      name: string;
      mobile: string;
      receiptCount: number;
      loanCount: number;
      userIdHint?: string;
    }>;
    membersNeedingLoginCheck: number;
  } {
    const existingIds = new Set(this.members.map((m) => m.id));
    const deletedTombstones = getDeletedDocTombstones('members');
    const userIdHints = this.getAuditUserIdHintsMap(extra?.audits || []);

    const candidates = new Map<
      string,
      { name: string; mobile: string; receiptCount: number; loanCount: number; hasNonRafiqulEvidence: boolean }
    >();

    const ensureCandidate = (rawId?: string, allowBbl001Bypass = false) => {
      const id = String(rawId || '').trim().toUpperCase();
      if (!/^BBL-\d+$/.test(id)) return null;
      if (existingIds.has(id)) return null;
      // Allow recovering BBL-001 if it was accidentally tombstoned by the legacy mem_001 check
      if (deletedTombstones.has(id) && !(id === 'BBL-001' && allowBbl001Bypass)) return null;
      if (!candidates.has(id)) {
        candidates.set(id, { name: '', mobile: '', receiptCount: 0, loanCount: 0, hasNonRafiqulEvidence: false });
      }
      return candidates.get(id)!;
    };

    const allReceipts = [...this.receipts, ...(extra?.receipts || [])];
    const seenReceiptKeys = new Set<string>();
    for (const r of allReceipts) {
      if (!r) continue;
      if (this.isRafiqulSeedText(r.memberName, undefined, r.detailsNote)) continue;
      const rKey = r.receiptNumber || (r as any).id;
      if (rKey && seenReceiptKeys.has(rKey)) continue;
      if (rKey) seenReceiptKeys.add(rKey);

      const ids = new Set<string>();
      if (r.memberId) ids.add(String(r.memberId).trim().toUpperCase());
      this.extractAllBblIds(r.detailsNote).forEach((x) => ids.add(x));
      this.extractAllBblIds(r.memberName).forEach((x) => ids.add(x));

      for (const id of ids) {
        const c = ensureCandidate(id, true);
        if (!c) continue;
        c.receiptCount += 1;
        c.hasNonRafiqulEvidence = true;
        if (!c.name && r.memberName && r.memberName !== 'মোঃ রফিকুল ইসলাম') {
          c.name = r.memberName.replace(/\s*\(BBL-\d+\)\s*$/i, '').trim();
        }
        if (!c.mobile && r.memberMobile) c.mobile = r.memberMobile;
      }
    }

    const allLoans = [...this.loans, ...(extra?.loans || [])];
    const seenLoanIds = new Set<string>();
    for (const l of allLoans) {
      if (!l) continue;
      if (this.isRafiqulSeedText(l.memberName)) continue;
      if (l.id && seenLoanIds.has(l.id)) continue;
      if (l.id) seenLoanIds.add(l.id);

      const c = ensureCandidate(l.memberId, true);
      if (!c) continue;
      c.loanCount += 1;
      c.hasNonRafiqulEvidence = true;
      if (!c.name && l.memberName && l.memberName !== 'মোঃ রফিকুল ইসলাম') c.name = l.memberName;
    }

    for (const pr of [...this.paymentRequests, ...this.profileRequests, ...this.loanRequests]) {
      if (!pr || this.isRafiqulSeedText(pr.memberName)) continue;
      const c = ensureCandidate(pr.memberId, true);
      if (!c) continue;
      c.hasNonRafiqulEvidence = true;
      if (!c.name && pr.memberName && pr.memberName !== 'মোঃ রফিকুল ইসলাম') c.name = pr.memberName;
    }

    const localTrxs: any[] = [];
    try {
      if (typeof window !== 'undefined') {
        const rawTrx = localStorage.getItem('bbl_transactions_v1');
        const trxs = rawTrx ? JSON.parse(rawTrx) : [];
        if (Array.isArray(trxs)) localTrxs.push(...trxs);
      }
    } catch {}

    const allTrxs = [...localTrxs, ...(extra?.transactions || [])];
    const seenTrxIds = new Set<string>();
    for (const t of allTrxs) {
      if (!t) continue;
      if (t.id && seenTrxIds.has(t.id)) continue;
      if (t.id) seenTrxIds.add(t.id);
      if (t.referenceType === 'PARTNER' || t.referenceType === 'BUSINESS' || t.referenceType === 'EXPENSE') continue;
      if (this.isRafiqulSeedText(t.referenceName, undefined, t.auditTrail)) continue;

      const foundIds = new Set<string>();
      if (/^BBL-\d+$/i.test(String(t.referenceId || '').trim())) {
        foundIds.add(String(t.referenceId).trim().toUpperCase());
      }
      this.extractAllBblIds(t.referenceName).forEach((x) => foundIds.add(x));
      this.extractAllBblIds(t.auditTrail).forEach((x) => foundIds.add(x));
      this.extractAllBblIds(t.transactionType).forEach((x) => foundIds.add(x));

      for (const id of foundIds) {
        const c = ensureCandidate(id, true);
        if (!c) continue;
        c.hasNonRafiqulEvidence = true;
        if (!c.name) {
          const parsedName =
            this.extractMemberNameFromText(t.referenceName, id) ||
            (t.referenceId === id && t.referenceName
              ? String(t.referenceName).replace(/\s*\(BBL-\d+\)\s*$/i, '').trim()
              : '');
          if (parsedName && !this.isRafiqulSeedText(parsedName)) {
            c.name = parsedName;
          }
        }
      }
    }

    // Check bbl_approvals_v1 & bbl_system_users_v2 & legacy bbl_members_v3
    try {
      if (typeof window !== 'undefined') {
        const rawApps = localStorage.getItem('bbl_approvals_v1');
        const apps = rawApps ? JSON.parse(rawApps) : [];
        if (Array.isArray(apps)) {
          for (const a of apps) {
            if (!a || this.isRafiqulSeedText(a.applicantName, undefined, a.details)) continue;
            const ids = new Set<string>();
            if (/^BBL-\d+$/i.test(String(a.applicantId || '').trim())) {
              ids.add(String(a.applicantId).trim().toUpperCase());
            }
            this.extractAllBblIds(a.applicantName).forEach((x) => ids.add(x));
            this.extractAllBblIds(a.details).forEach((x) => ids.add(x));
            for (const id of ids) {
              const c = ensureCandidate(id, true);
              if (!c) continue;
              c.hasNonRafiqulEvidence = true;
              if (!c.name && a.applicantName && !this.isRafiqulSeedText(a.applicantName)) {
                c.name = String(a.applicantName).replace(/\s*\(BBL-\d+\)\s*$/i, '').trim();
              }
            }
          }
        }

        const rawSysUsers = localStorage.getItem('bbl_system_users_v2');
        const sysUsers = rawSysUsers ? JSON.parse(rawSysUsers) : [];
        if (Array.isArray(sysUsers)) {
          for (const u of sysUsers) {
            if (u?.linkedMemberId && /^BBL-\d+$/i.test(String(u.linkedMemberId))) {
              if (this.isRafiqulSeedText(u.fullName)) continue;
              const c = ensureCandidate(u.linkedMemberId, true);
              if (c) {
                c.hasNonRafiqulEvidence = true;
                if (!c.name && u.fullName) c.name = u.fullName;
                if (!c.mobile && u.phone) c.mobile = u.phone;
              }
            }
          }
        }

        const rawLegacyMembers = localStorage.getItem('bbl_members_v3');
        const legMembers = rawLegacyMembers ? JSON.parse(rawLegacyMembers) : [];
        if (Array.isArray(legMembers)) {
          for (const m of legMembers) {
            if (!m?.id || this.isRafiqulSeedText(m.fullNameBn, m.nidNumber)) continue;
            const c = ensureCandidate(m.id, true);
            if (c) {
              c.hasNonRafiqulEvidence = true;
              if (!c.name && m.fullNameBn) c.name = m.fullNameBn;
              if (!c.mobile && m.mobileNumber) c.mobile = m.mobileNumber;
            }
          }
        }
      }
    } catch {}

    // Scan auditLogs (all actions, targetId AND details)
    const allAudits = [...this.auditLogs, ...(extra?.audits || [])];
    for (const a of allAudits) {
      if (!a || this.isRafiqulSeedText(undefined, undefined, a.details)) continue;
      const ids = new Set<string>();
      if (a.targetId && /^BBL-\d+$/i.test(String(a.targetId).trim())) {
        ids.add(String(a.targetId).trim().toUpperCase());
      }
      this.extractAllBblIds(a.details).forEach((x) => ids.add(x));
      for (const id of ids) {
        const c = ensureCandidate(id, true);
        if (!c) continue;
        c.hasNonRafiqulEvidence = true;
        if (!c.name && a.details) {
          const parsedName = this.extractMemberNameFromText(a.details, id);
          if (parsedName) c.name = parsedName;
        }
      }
    }

    // Cloud & IndexedDB member records
    for (const m of [...(extra?.cloudMembers || []), ...(extra?.idbMembers || [])]) {
      if (!m?.id || this.isRafiqulSeedText(m.fullNameBn, m.nidNumber)) continue;
      const c = ensureCandidate(m.id, true);
      if (c) {
        c.hasNonRafiqulEvidence = true;
        if (!c.name && m.fullNameBn) c.name = m.fullNameBn;
        if (!c.mobile && m.mobileNumber) c.mobile = m.mobileNumber;
      }
    }

    // Direct portal_directory hits
    for (const hit of extra?.portalHits || []) {
      const c = ensureCandidate(hit.memberId, true);
      if (c) {
        c.hasNonRafiqulEvidence = true;
      }
    }

    const missingMembers = Array.from(candidates.entries())
      .filter(([, info]) => info.hasNonRafiqulEvidence)
      .map(([memberId, info]) => ({
        memberId,
        name: info.name || `সদস্য (${memberId})`,
        mobile: info.mobile,
        receiptCount: info.receiptCount,
        loanCount: info.loanCount,
        userIdHint: userIdHints.get(memberId),
      }))
      .sort((a, b) => a.memberId.localeCompare(b.memberId));

    const membersNeedingLoginCheck = this.members.filter(
      (m) => !m.hasLoginAccount || !m.portalUid
    ).length;

    return { missingMembers, membersNeedingLoginCheck };
  }

  public async recoverMissingMembersAndLogins(actor: string): Promise<{
    recoveredMembersCount: number;
    recoveredLoginsCount: number;
    recoveredMemberIds: string[];
    recoveredLoginMemberIds: string[];
    cloudConnected: boolean;
    scannedCounts: {
      receipts: number;
      loans: number;
      transactions: number;
      audits: number;
      portalHits: number;
    };
  }> {
    const existingIds = new Set(this.members.map((m) => m.id));

    const [idbMembersRaw, idbLoansRaw, idbReceiptsRaw, cloudScan] = await Promise.all([
      idbGetAllMembers().catch(() => [] as MemberRecord[]),
      idbGetAllLoans().catch(() => [] as MemberLoan[]),
      idbGetAllReceipts().catch(() => [] as OfficialReceipt[]),
      cloudSyncService.scanCloudForRecoverableMembers(existingIds, 60),
    ]);

    const idbMembers = idbMembersRaw.filter(
      (m) => m?.id && !this.isRafiqulSeedText(m.fullNameBn, m.nidNumber)
    );
    const cloudMembers = (cloudScan.cloudMembers || []).filter(
      (m: any) => m?.id && !this.isRafiqulSeedText(m.fullNameBn, m.nidNumber)
    );

    // Restore any non-tombstoned loans/receipts present in IDB or Cloud that aren't in memory yet
    const deletedLoans = getDeletedDocTombstones('loans');
    const deletedReceipts = getDeletedDocTombstones('member_receipts');
    const existingLoanIds = new Set(this.loans.map((l) => l.id));
    let loansRestored = false;
    for (const l of [...(cloudScan.cloudLoans || []), ...idbLoansRaw]) {
      if (!l?.id || existingLoanIds.has(l.id) || deletedLoans.has(l.id)) continue;
      if (this.isRafiqulSeedText(l.memberName)) continue;
      this.loans.push(l);
      existingLoanIds.add(l.id);
      loansRestored = true;
    }

    const existingReceiptNos = new Set(this.receipts.map((r) => r.receiptNumber));
    let receiptsRestored = false;
    for (const r of [...(cloudScan.cloudReceipts || []), ...idbReceiptsRaw]) {
      if (!r?.receiptNumber) continue;
      if (r.postedStatus === 'REVERSED') {
        retireMemberReceiptNumber(r.receiptNumber, { skipEmit: true });
        continue;
      }
      if (
        existingReceiptNos.has(r.receiptNumber) ||
        isMemberReceiptNumberRetired(r.receiptNumber) ||
        deletedReceipts.has(r.receiptNumber) ||
        deletedReceipts.has(sanitizeCloudDocId(`RCP_${r.receiptNumber}`, 'RCP'))
      ) {
        continue;
      }
      if (this.isRafiqulSeedText(r.memberName, undefined, r.detailsNote)) continue;
      this.receipts.push(r);
      existingReceiptNos.add(r.receiptNumber);
      receiptsRestored = true;
    }

    const summary = this.getRecoverableSummary({
      receipts: cloudScan.cloudReceipts,
      loans: cloudScan.cloudLoans,
      transactions: cloudScan.cloudTransactions,
      audits: cloudScan.cloudAudits,
      cloudMembers,
      idbMembers,
      portalHits: cloudScan.portalDirectoryHits,
    });

    const userIdHints = this.getAuditUserIdHintsMap(cloudScan.cloudAudits);
    const rates = this.getSettingRates();

    let allTransactions: any[] = [];
    try {
      if (typeof window !== 'undefined') {
        const rawTrx = localStorage.getItem('bbl_transactions_v1');
        const parsed = rawTrx ? JSON.parse(rawTrx) : [];
        if (Array.isArray(parsed)) allTransactions = parsed;
      }
    } catch {}
    const trxSeen = new Set(allTransactions.map((t) => t?.id).filter(Boolean));
    for (const ct of cloudScan.cloudTransactions || []) {
      if (ct?.id && !trxSeen.has(ct.id)) {
        allTransactions.push(ct);
        trxSeen.add(ct.id);
      }
    }

    let legacyMembersList: MemberRecord[] = [];
    try {
      if (typeof window !== 'undefined') {
        const rawLeg = localStorage.getItem('bbl_members_v3');
        const parsed = rawLeg ? JSON.parse(rawLeg) : [];
        if (Array.isArray(parsed)) legacyMembersList = parsed;
      }
    } catch {}

    const portalHitById = new Map(
      cloudScan.portalDirectoryHits.map((h) => [h.memberId, h])
    );
    const fullRecordById = new Map<string, MemberRecord>();
    for (const m of [...legacyMembersList, ...idbMembers, ...cloudMembers]) {
      if (m?.id && !this.isRafiqulSeedText(m.fullNameBn, m.nidNumber)) {
        const prev = fullRecordById.get(m.id);
        fullRecordById.set(m.id, prev ? mergeMemberImagesFromExisting(m, prev) : m);
      }
    }

    const recoveredMemberIds: string[] = [];
    const recoveredLoginMemberIds: string[] = [];

    for (const item of summary.missingMembers) {
      const id = item.memberId;
      const fullExisting = fullRecordById.get(id);
      const memberReceipts = this.receipts.filter((r) => r.memberId === id);
      const memberLoans = this.loans.filter((l) => l.memberId === id);
      const memberTrxs = allTransactions.filter(
        (t) =>
          t?.referenceId === id ||
          this.extractAllBblIds(t?.referenceName).includes(id) ||
          memberLoans.some((l) => l.id === t?.referenceId)
      );

      const portalHit = portalHitById.get(id);
      const hintUid = item.userIdHint || portalHit?.userIdHint || fullExisting?.userId;
      const portalInfo = portalHit
        ? { portalUid: portalHit.portalUid, portalAuthEmail: portalHit.portalAuthEmail }
        : await cloudSyncService.lookupMemberPortalDirectoryByHints(id, [
            item.mobile || fullExisting?.mobileNumber,
            hintUid,
            fullExisting?.linkedGoogleEmail,
          ]);

      let recovered: MemberRecord;
      if (fullExisting) {
        recovered = {
          ...fullExisting,
          id,
          userId: fullExisting.userId || hintUid || (portalInfo ? id.toLowerCase() : undefined),
          hasLoginAccount: Boolean(fullExisting.hasLoginAccount || portalInfo),
          loginStatus: fullExisting.hasLoginAccount || portalInfo ? (fullExisting.loginStatus || 'ACTIVE') : undefined,
          portalUid: fullExisting.portalUid || portalInfo?.portalUid,
          portalAuthEmail: fullExisting.portalAuthEmail || portalInfo?.portalAuthEmail,
          updatedAt: new Date().toISOString(),
        };
      } else {
        const admPaid = memberReceipts
          .filter((r) => r.type === 'ADMISSION_FEE')
          .reduce((s, r) => s + (Number(r.amount) || 0), 0);
        const insPaid = memberReceipts
          .filter((r) => r.type === 'INSURANCE_FEE')
          .reduce((s, r) => s + (Number(r.amount) || 0), 0);
        const savDeposits = memberReceipts
          .filter((r) => r.type === 'SAVINGS_DEPOSIT')
          .reduce((s, r) => s + (Number(r.amount) || 0), 0);
        const savWithdrawals = memberTrxs
          .filter(
            (t) =>
              t?.referenceType === 'SAVINGS' &&
              t?.referenceId === id &&
              t?.approvalStatus === 'POSTED' &&
              (String(t?.transactionType || '').includes('উত্তোলন') ||
                String(t?.debitAccount || '').includes('Savings Liability'))
          )
          .reduce((s, t) => s + (Number(t.amount) || 0), 0);

        const disbursedLoans = memberLoans.filter(
          (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
        );
        const totalLoanDisbursedAmount = disbursedLoans.reduce(
          (s, l) => s + (Number(l.approvedAmount) || 0),
          0
        );
        const totalLoanPrincipalPaid = disbursedLoans.reduce(
          (s, l) => s + (Number(l.totalPrincipalRepaid) || 0),
          0
        );
        const totalLoanProfitPaid = disbursedLoans.reduce(
          (s, l) => s + (Number(l.totalProfitRepaid) || 0),
          0
        );
        const currentLoanOutstanding = disbursedLoans.reduce(
          (s, l) => s + (Number(l.outstandingPrincipal) || 0),
          0
        );
        const activeLoan = memberLoans.find(
          (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE'
        );

        const admReq = Math.max(rates.admissionFeeDefault || 100, admPaid);
        const insReq = Math.max(
          insPaid,
          disbursedLoans.length > 0
            ? Math.round((disbursedLoans[0].approvedAmount || 0) * ((rates.insuranceRatePercent ?? 0.5) / 100))
            : 100
        );
        const initSavReq = Math.max(
          savDeposits > 0 ? Math.min(savDeposits, 500) : 500,
          disbursedLoans.length > 0
            ? Math.round((disbursedLoans[0].approvedAmount || 0) * ((rates.initialSavingsRatePercent ?? 5) / 100))
            : 500
        );
        const initSavPaid = Math.min(savDeposits, initSavReq);

        const allDates = [
          ...memberReceipts.map((r) => r.paymentDate),
          ...memberLoans.map((l) => l.disbursementDate || l.plannedDisbursementDate),
          ...memberTrxs.map((t) => t.date),
        ].filter((d): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}/.test(d)));
        allDates.sort();
        const admissionDate = allDates[0] || getLocalTodayDateISO();

        recovered = {
          id,
          userId: hintUid || (portalInfo ? id.toLowerCase() : undefined),
          hasLoginAccount: Boolean(portalInfo),
          loginStatus: portalInfo ? 'ACTIVE' : undefined,
          portalUid: portalInfo?.portalUid,
          portalAuthEmail: portalInfo?.portalAuthEmail,
          fullNameBn: item.name,
          fullNameEn: item.name,
          fatherOrHusbandName: '',
          motherName: '',
          dateOfBirth: '',
          mobileNumber: item.mobile,
          nidNumber: '',
          address: '',
          occupation: '',
          admissionDate,
          status: 'ACTIVE',
          admissionFeeRequired: admReq,
          admissionFeePaid: admPaid,
          admissionFeeStatus: admPaid >= admReq ? 'PAID' : admPaid > 0 ? 'PARTIAL' : portalInfo ? 'PAID' : 'PENDING',
          insuranceFeeRequired: insReq,
          insuranceFeePaid: insPaid,
          insuranceStatus: insPaid >= insReq ? 'PAID' : insPaid > 0 ? 'PARTIAL' : 'PENDING',
          initialSavingsRequired: initSavReq,
          initialSavingsPaid: initSavPaid,
          initialSavingsStatus:
            initSavPaid >= initSavReq ? 'PAID' : initSavPaid > 0 ? 'PARTIAL' : 'PENDING',
          documents: [],
          activeLoanId: activeLoan?.id,
          totalLoansTakenCount: disbursedLoans.length,
          totalLoanDisbursedAmount,
          totalLoanPrincipalPaid,
          totalLoanProfitPaid,
          currentLoanOutstanding,
          nextInstallmentDate: activeLoan?.nextInstallmentDueDate,
          nextInstallmentAmount: activeLoan?.regularInstallmentAmount || activeLoan?.monthlyInstallmentAmount,
          totalSavingsDeposits: savDeposits,
          totalSavingsWithdrawals: savWithdrawals,
          currentSavingsBalance: Math.max(0, savDeposits - savWithdrawals),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      unmarkDocDeletedTombstone('members', id);
      this.members.push(recovered);
      recoveredMemberIds.push(id);
      if (portalInfo || recovered.hasLoginAccount) {
        recoveredLoginMemberIds.push(id);
      }
      this.logAudit(
        actor,
        'সদস্য তথ্য পুনরুদ্ধার',
        id,
        `রশিদ, লেজার ও ক্লাউড থেকে ${recovered.fullNameBn} (${id}) পুনরুদ্ধার করা হয়েছে${portalInfo ? ' এবং মোবাইল লগইন লিংক যুক্ত হয়েছে' : ''}`
      );
    }

    // Verify existing members whose login status or portalUid got wiped before the persistence fix
    for (const m of this.members) {
      if (m.hasLoginAccount && m.portalUid) continue;
      const hintUserId = m.userId || userIdHints.get(m.id);
      const portalInfo = await cloudSyncService.lookupMemberPortalDirectoryByHints(m.id, [
        hintUserId,
        m.mobileNumber,
        m.linkedGoogleEmail,
        `mem_${m.id.replace('BBL-', '').toLowerCase()}`,
      ]);
      if (portalInfo) {
        m.hasLoginAccount = true;
        if (!m.loginStatus || m.loginStatus === 'INACTIVE') {
          m.loginStatus = 'ACTIVE';
        }
        if (!m.userId) {
          m.userId = hintUserId || `mem_${m.id.replace('BBL-', '').toLowerCase()}`;
        }
        m.portalUid = portalInfo.portalUid;
        m.portalAuthEmail = portalInfo.portalAuthEmail;
        m.updatedAt = new Date().toISOString();
        if (!recoveredLoginMemberIds.includes(m.id)) {
          recoveredLoginMemberIds.push(m.id);
        }
        this.logAudit(
          actor,
          'লগইন অ্যাকাউন্ট পুনরুদ্ধার',
          m.id,
          `${m.fullNameBn} (${m.id})-এর চলমান মোবাইল লগইন সংযোগ ক্লাউড ডিরেক্টরি থেকে পুনঃস্থাপন করা হয়েছে`
        );
      }
    }

    if (recoveredMemberIds.length > 0 || recoveredLoginMemberIds.length > 0 || loansRestored || receiptsRestored) {
      this.reconcileLoansFromReceipts();
      if (loansRestored) this.saveLoans();
      if (receiptsRestored) this.saveReceipts();
      this.saveMembers();
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          void cloudSyncService.flushDirtyDomainsNow();
        }, 60);
      }
    }

    return {
      recoveredMembersCount: recoveredMemberIds.length,
      recoveredLoginsCount: recoveredLoginMemberIds.length,
      recoveredMemberIds,
      recoveredLoginMemberIds,
      cloudConnected: cloudScan.cloudConnected,
      scannedCounts: {
        receipts: this.receipts.length,
        loans: this.loans.length,
        transactions: allTransactions.length,
        audits: this.auditLogs.length + (cloudScan.cloudAudits?.length || 0),
        portalHits: cloudScan.portalDirectoryHits.length,
      },
    };
  }
}

export const memberService = new MemberRepository();
