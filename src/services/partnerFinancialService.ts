import {
  PartnerFinancialSettings,
  PartnerFinancialSettingsHistory,
  MonthlyContributionRecord,
  MonthlyContributionStatus,
  DepositAllocationResult,
  PartnerAccountBreakdown,
  CustomDesignation,
  PartnerDesignationHistory,
  PartnerFinancialDashboardStats,
  PartnerSevenFinancialCardsData,
  PartnerShareCalculation,
  SharePercentageHistorySnapshot,
  PartnerAgreementTemplate,
  PartnerAgreementClause,
} from '../types/partnerFinancial';
import { partnerService, registerShareRecalcHook, registerPartnerWaterfallHook } from './partnerService';
import { partnerApplicationService } from './partnerApplicationService';
import { PaymentMethod, OfficialReceipt } from '../types/member';
import { TransactionRecord } from '../types/dashboard';
import { PartnerRecord } from '../types/partner';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import {
  persistLedgerJsonLocalAndIdb,
  appendTransactionIfMissingLocal,
} from '../utils/partnerIdbStorage';
import { isPseudoOrInternalReceiptNumber } from '../utils/ledgerDedupeHelper';
import { compareInvestmentsChronological, deduplicatePartnerList } from '../utils/partnerIdentityHelper';
import { cloudSyncService } from './cloudSyncService';
import { markDocDeletedTombstones } from '../utils/memberIdbStorage';
import {
  retirePartnerReceiptNumber,
  retirePartnerReceiptNumbers,
  isPartnerReceiptNumberRetired,
  getPartnerReceiptSerialFloor,
  normalizeReceiptAscii,
  purgeMatchingTransactionsAndApprovals,
  sanitizeCloudDocId,
  unretirePartnerReceiptNumber,
} from '../utils/receiptDeletionRegistry';

const STORAGE_SETTINGS = 'bbl_partner_financial_settings';
const STORAGE_SETTINGS_HISTORY = 'bbl_partner_financial_settings_history';
const STORAGE_MONTHLY_CONTRIBUTIONS = 'bbl_partner_monthly_contributions';
const STORAGE_CUSTOM_DESIGNATIONS = 'bbl_partner_custom_designations';
const STORAGE_SHARE_SNAPSHOTS = 'bbl_partner_share_snapshots_v1';
const STORAGE_AGREEMENT_TEMPLATE = 'bbl_partner_agreement_template_v1';
const STORAGE_PARTNER_RECEIPTS = 'bbl_partner_receipts_v1';

const DEFAULT_SETTINGS: PartnerFinancialSettings = {
  initialDepositTarget: 10000,
  initialDepositEffectiveDate: '2026-01-01',
  monthlyContributionAmount: 2500,
  monthlyContributionDueDay: 10,
  monthlyContributionStartPolicy: 'NEXT_MONTH',
  autoDeductFromAdditionalBalance: true,
  allowPartialContribution: true,
  monthlyContributionShareEligible: false, // Monthly contribution excluded from equity share by default
  additionalCapitalShareEligible: true, // Additional capital counts toward share
  updatedAt: new Date().toISOString(),
  updatedBy: 'SUPER_ADMIN',
};

const DEFAULT_AGREEMENT_TEMPLATE: PartnerAgreementTemplate = {
  id: 'AGR-TMPL-2026-V2',
  titleBn: 'অংশীদার সদস্যপদ ও অঙ্গীকারনামা',
  version: '২.০ (২০২৬)',
  effectiveDate: '2026-01-01',
  somitiAddress: 'থানা: পাংশা, জেলা: রাজবাড়ী',
  regNumber: 'সমবায়-২০২৬-০৮৯১',
  footerNoteBn: 'আমি সুস্থ মস্তিষ্কে ও স্বেচ্ছায় এই অঙ্গীকারনামায় স্বাক্ষর করলাম।',
  status: 'PUBLISHED',
  updatedAt: new Date().toISOString(),
  updatedBy: 'SUPER_ADMIN',
  clauses: [
    {
      id: 'cl-1',
      clauseNumber: 1,
      titleBn: 'ধারা ১',
      contentBn: 'সমিতির স্বার্থবিরোধী কোনো কাজে লিপ্ত হব না।',
      isMandatory: true,
    },
    {
      id: 'cl-2',
      clauseNumber: 2,
      titleBn: 'ধারা ২',
      contentBn: 'সমিতির অর্থ ও সম্পদের নিরাপত্তা ও গোপনীয়তা রক্ষা করব।',
      isMandatory: true,
    },
    {
      id: 'cl-3',
      clauseNumber: 3,
      titleBn: 'ধারা ৩',
      contentBn: 'সমিতির নিয়ম অনুযায়ী প্রতি মাসে ২,৫০০ টাকা মাসিক জমা যথাসময়ে পরিশোধ করব।',
      isMandatory: true,
    },
    {
      id: 'cl-4',
      clauseNumber: 4,
      titleBn: 'ধারা ৪',
      contentBn: 'সকল সদস্যের সাথে সৌহার্দ্যপূর্ণ আচরণ বজায় রাখব এবং সমিতির শৃঙ্খলা বজায় রাখব।',
      isMandatory: true,
    },
    {
      id: 'cl-5',
      clauseNumber: 5,
      titleBn: 'ধারা ৫',
      contentBn: 'যেকোনো অভ্যন্তরীণ বিরোধ আলোচনার মাধ্যমে সমাধানের চেষ্টা করব।',
      isMandatory: true,
    },
    {
      id: 'cl-6',
      clauseNumber: 6,
      titleBn: 'ধারা ৬',
      contentBn: 'সদস্যপদ ত্যাগের প্রয়োজন হলে কমপক্ষে ১ মাস পূর্বে সমিতিকে লিখিতভাবে অবহিত করব।',
      isMandatory: true,
    },
    {
      id: 'cl-7',
      clauseNumber: 7,
      titleBn: 'ধারা ৭',
      contentBn: 'এই সমিতিতে তিন বছর পূর্ণ না হওয়া পর্যন্ত লাভের সম্ভাবনা নেই জেনেও আগ্রহ প্রকাশ করে বিবি এল সমিতি এর অংশীদার হিসেবে নিজেকে গ্রহণ করিলাম।',
      isMandatory: true,
    },
    {
      id: 'cl-8',
      clauseNumber: 8,
      titleBn: 'ধারা ৮',
      contentBn: 'সমিতির যেকোনো জরুরি প্রয়োজনে বা বড় সিদ্ধান্তে উপস্থিত সকল সদস্যের সম্মতিতে গৃহীত সিদ্ধান্ত চূড়ান্ত বলে গণ্য হবে।',
      isMandatory: true,
    },
  ],
};

const DEFAULT_DESIGNATIONS: CustomDesignation[] = [
  { id: 'des-1', titleBn: 'সভাপতি', titleEn: 'President', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-2', titleBn: 'সহ-সভাপতি', titleEn: 'Vice President', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-3', titleBn: 'সাধারণ সম্পাদক', titleEn: 'General Secretary', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-4', titleBn: 'যুগ্ম সম্পাদক', titleEn: 'Joint Secretary', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-5', titleBn: 'কোষাধ্যক্ষ', titleEn: 'Treasurer', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-6', titleBn: 'পরিচালক', titleEn: 'Director', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-7', titleBn: 'নির্বাহী পার্টনার', titleEn: 'Executive Partner', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-8', titleBn: 'সাধারণ পার্টনার', titleEn: 'General Partner', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-9', titleBn: 'সদস্য', titleEn: 'Member', isDefault: true, createdAt: '2026-01-01' },
  { id: 'des-10', titleBn: 'উপদেষ্টা', titleEn: 'Advisor', isDefault: true, createdAt: '2026-01-01' },
];

export const MONTH_NAMES_BN: Record<string, string> = {
  '01': 'জানুয়ারি',
  '02': 'ফেব্রুয়ারি',
  '03': 'মার্চ',
  '04': 'এপ্রিল',
  '05': 'মে',
  '06': 'জুন',
  '07': 'জুলাই',
  '08': 'আগস্ট',
  '09': 'সেপ্টেম্বর',
  '10': 'অক্টোবর',
  '11': 'নভেম্বর',
  '12': 'ডিসেম্বর',
};

export const MONTH_NAMES_EN: Record<string, string> = {
  '01': 'January',
  '02': 'February',
  '03': 'March',
  '04': 'April',
  '05': 'May',
  '06': 'June',
  '07': 'July',
  '08': 'August',
  '09': 'September',
  '10': 'October',
  '11': 'November',
  '12': 'December',
};

class PartnerFinancialService {
  private settings: PartnerFinancialSettings;
  private settingsHistory: PartnerFinancialSettingsHistory[] = [];
  private monthlyContributions: MonthlyContributionRecord[] = [];
  private customDesignations: CustomDesignation[] = [];
  private shareSnapshots: SharePercentageHistorySnapshot[] = [];
  private agreementTemplate: PartnerAgreementTemplate;
  private partnerReceipts: OfficialReceipt[] = [];
  private recentDepositLocks = new Map<string, number>();

  constructor() {
    this.settings = this.loadSettings();
    this.settingsHistory = this.loadSettingsHistory();
    this.monthlyContributions = this.loadMonthlyContributions();
    this.customDesignations = this.loadCustomDesignations();
    this.shareSnapshots = this.loadShareSnapshots();
    this.agreementTemplate = this.loadAgreementTemplate();
    this.partnerReceipts = this.loadPartnerReceipts();
    registerShareRecalcHook((evt, reason) => {
      this.calculateAutomaticSharePercentages(evt, reason);
    });
    registerPartnerWaterfallHook((pid, actor, reason) => {
      this.reconcilePartnerCapitalAndAllocations(pid, actor, reason);
    });
    const shouldRunBootReconcile = () => {
      if (!this.isAdminMutatingContext()) return false;
      try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem('bbl_cloud_admin_uid_hint_v1')) {
          return false;
        }
      } catch {}
      return true;
    };
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(() => {
        if (shouldRunBootReconcile()) {
          this.cleanupOrphanedRecords(false);
          this.reconcileAllPartnerWaterfalls('প্রারম্ভিক জলপ্রপাত ও মাসিক চাঁদা অখণ্ডতা সমন্বয়', false);
          this.syncDriftedPartnerShares();
        }
      });
    } else {
      setTimeout(() => {
        if (shouldRunBootReconcile()) {
          this.cleanupOrphanedRecords(false);
          this.reconcileAllPartnerWaterfalls('প্রারম্ভিক জলপ্রপাত ও মাসিক চাঁদা অখণ্ডতা সমন্বয়', false);
          this.syncDriftedPartnerShares();
        }
      }, 0);
    }
    if (typeof window !== 'undefined') {
      const handleSync = () => {
        this.reloadFromStorage();
        if (this.isAdminMutatingContext()) {
          const cloudState = typeof cloudSyncService?.getState === 'function' ? cloudSyncService.getState() : null;
          if (cloudState?.userUid && cloudState.status === 'SYNCING') {
            return;
          }
          if (typeof cloudSyncService?.hasFailedDomain === 'function' && cloudSyncService.hasFailedDomain('partner_records')) {
            return;
          }
          // NEVER emit Firestore writes in response to remote snapshot events (prevents read/write ping-pong quota burn).
          // Keep derived balances consistent in local memory only; real user mutations push explicitly.
          this.cleanupOrphanedRecords(false);
          this.reconcileAllPartnerWaterfalls('সিঙ্ক পরবর্তী জলপ্রপাত ও মাসিক চাঁদা সমন্বয়', false);
          this.syncDriftedPartnerShares(false);
        }
      };
      const handleLocalMutation = (ev: Event) => {
        const key = (ev as CustomEvent<{ key?: string }>).detail?.key;
        if (
          key &&
          [
            STORAGE_SETTINGS,
            STORAGE_SETTINGS_HISTORY,
            STORAGE_MONTHLY_CONTRIBUTIONS,
            STORAGE_CUSTOM_DESIGNATIONS,
            STORAGE_SHARE_SNAPSHOTS,
            STORAGE_AGREEMENT_TEMPLATE,
            STORAGE_PARTNER_RECEIPTS,
          ].includes(key)
        ) {
          this.reloadFromStorage();
        }
      };
      window.addEventListener('bbl_cloud_sync_updated', handleSync);
      window.addEventListener('bbl_partners_wiped', handleSync);
      window.addEventListener('bbl_receipts_updated', () => {
        this.partnerReceipts = this.loadPartnerReceipts();
      });
      window.addEventListener('bbl_local_storage_mutated', handleLocalMutation);
      window.addEventListener('storage', handleSync);
    }
  }

  private isAdminMutatingContext(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const activeView = localStorage.getItem('bbl_active_view');
      const isAdminLoggedIn = localStorage.getItem('bbl_admin_logged_in') === 'true';
      if (!isAdminLoggedIn || activeView === 'MEMBER_PORTAL' || activeView === 'PARTNER_PORTAL') {
        return false;
      }
      const cloudState = typeof cloudSyncService?.getState === 'function' ? cloudSyncService.getState() : null;
      if (cloudState?.userUid && !cloudState.isCloudAdmin) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  public syncDriftedPartnerShares(emitSync = false): boolean {
    try {
      const calculated = this.calculateAutomaticSharePercentages();
      const activePartners = partnerService.getAllPartners().filter((p) => p.status === 'ACTIVE');
      const hasDrift = calculated.some((c) => {
        const p = activePartners.find((x) => x.id === c.partnerId);
        if (!p) return false;
        return (
          Math.abs((p.sharePercent ?? 0) - c.calculatedSharePercent) > 0.015 ||
          Math.abs((p.agreedProfitSharePercent ?? 0) - c.calculatedSharePercent) > 0.015
        );
      });
      if (hasDrift) {
        this.calculateAutomaticSharePercentages(
          'POLICY_UPDATE',
          'সিস্টেম সিঙ্ক পরবর্তী স্বয়ংক্রিয় মূলধনভিত্তিক শেয়ার সমন্বয়',
          { skipSnapshot: !emitSync, skipEmit: !emitSync }
        );
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  public reloadFromStorage() {
    this.settings = this.loadSettings();
    this.settingsHistory = this.loadSettingsHistory();
    this.monthlyContributions = this.loadMonthlyContributions();
    this.customDesignations = this.loadCustomDesignations();
    this.shareSnapshots = this.loadShareSnapshots();
    this.agreementTemplate = this.loadAgreementTemplate();
    this.partnerReceipts = this.loadPartnerReceipts();
  }

  private deduplicatePartnerReceipts(list: OfficialReceipt[]): OfficialReceipt[] {
    if (!Array.isArray(list) || list.length === 0) return [];
    const byKey = new Map<string, OfficialReceipt>();
    for (const r of list) {
      if (!r) continue;
      const cleanNo = normalizeReceiptAscii(r.receiptNumber);
      if (r.postedStatus === 'REVERSED') {
        if (cleanNo) retirePartnerReceiptNumber(cleanNo, { skipEmit: true });
        continue;
      }
      if (cleanNo && isPartnerReceiptNumberRetired(cleanNo)) continue;
      if ((Number(r.amount) || 0) <= 0) continue;
      const ownerId = String(r.memberId || '').trim();
      const key = cleanNo ? `${ownerId}|${cleanNo}` : String(r.transactionId || '');
      if (!key) continue;
      const normalized = cleanNo && cleanNo !== r.receiptNumber ? { ...r, receiptNumber: cleanNo } : r;
      if (!byKey.has(key)) {
        byKey.set(key, normalized);
      }
    }
    return Array.from(byKey.values());
  }

  private loadPartnerReceipts(): OfficialReceipt[] {
    try {
      const data = localStorage.getItem(STORAGE_PARTNER_RECEIPTS);
      if (data) {
        const parsed = JSON.parse(data);
        return this.deduplicatePartnerReceipts(Array.isArray(parsed) ? parsed : []);
      }
    } catch {}
    return [];
  }

  private savePartnerReceipts() {
    try {
      this.partnerReceipts = this.deduplicatePartnerReceipts(this.partnerReceipts);
      persistLedgerJsonLocalAndIdb(STORAGE_PARTNER_RECEIPTS, this.partnerReceipts);
    } catch {}
  }

  public getNextPartnerReceiptNumber(): string {
    let maxSerial = Math.max(
      parseInt(partnerService.getNextPartnerReceiptNumber(), 10) - 1,
      getPartnerReceiptSerialFloor()
    );
    if (!Number.isFinite(maxSerial) || maxSerial < 0) maxSerial = getPartnerReceiptSerialFloor();

    for (const r of this.partnerReceipts) {
      if (!r || r.postedStatus === 'REVERSED' || (Number(r.amount) || 0) <= 0) continue;
      const clean = normalizeReceiptAscii(r.receiptNumber);
      if (/^\d{1,7}$/.test(clean)) {
        const n = parseInt(clean, 10);
        if (n > maxSerial) maxSerial = n;
      }
    }
    let nextCandidate = maxSerial + 1;
    while (isPartnerReceiptNumberRetired(String(nextCandidate))) {
      nextCandidate += 1;
    }
    return String(nextCandidate);
  }

  public isPartnerReceiptNumberUsed(receiptNo: string, ignoreReceiptNo?: string): boolean {
    const target = normalizeReceiptAscii(receiptNo);
    const ignore = normalizeReceiptAscii(ignoreReceiptNo);
    if (!target) return false;
    if (
      this.partnerReceipts.some((r) => {
        if (!r || r.postedStatus === 'REVERSED' || (Number(r.amount) || 0) <= 0) return false;
        const rNo = normalizeReceiptAscii(r.receiptNumber);
        return Boolean(rNo) && rNo === target && rNo !== ignore && !isPartnerReceiptNumberRetired(rNo);
      })
    ) {
      return true;
    }
    return partnerService.isPartnerReceiptNumberUsed(target, ignore);
  }

  public getReceiptByNumber(receiptNumber: string, expectedPartnerId?: string): OfficialReceipt | undefined {
    const clean = (receiptNumber || '').trim();
    if (
      !clean ||
      isPartnerReceiptNumberRetired(clean) ||
      isPseudoOrInternalReceiptNumber(clean) ||
      /^TRX-(CONTRA|ADJ-)/i.test(clean)
    ) {
      return undefined;
    }
    const ownerAliases = expectedPartnerId ? partnerService.getPartnerAliasSet(expectedPartnerId) : null;
    const matchesOwner = (id?: string) => !ownerAliases || ownerAliases.has(String(id || '').trim());

    const stored = this.partnerReceipts.find(
      (r) =>
        r.receiptNumber === clean &&
        r.postedStatus !== 'REVERSED' &&
        (Number(r.amount) || 0) > 0 &&
        matchesOwner(r.memberId)
    );
    if (stored) return stored;

    // Synthesize from Partner Investments if not yet in partnerReceipts
    const allInvs = partnerService.getAllInvestments().filter((i) => i.approvalStatus === 'APPROVED');
    const matchedInv = allInvs.find(
      (i) => matchesOwner(i.partnerId) && (i.generatedReceiptNumber === clean || i.id === clean)
    );
    if (matchedInv) {
      const partner = partnerService.getPartnerById(matchedInv.partnerId);
      const chrono = allInvs
        .filter((i) => i.partnerId === matchedInv.partnerId)
        .sort(compareInvestmentsChronological);
      const pos = chrono.findIndex((i) => i.id === matchedInv.id);
      const prev =
        typeof matchedInv.previousDeposit === 'number'
          ? matchedInv.previousDeposit
          : pos >= 0
          ? chrono.slice(0, pos).reduce((s, i) => s + i.amount, 0)
          : 0;
      const after =
        typeof matchedInv.totalDepositAfter === 'number'
          ? matchedInv.totalDepositAfter
          : prev + matchedInv.amount;
      const timeSource = matchedInv.approvedAt || matchedInv.createdAt;
      const timeStr = timeSource
        ? new Date(timeSource).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : '';
      return {
        variant: 'PARTNER',
        receiptNumber: matchedInv.generatedReceiptNumber || matchedInv.id,
        transactionId: matchedInv.postedTransactionId || `TRX-${matchedInv.id}`,
        memberId: matchedInv.partnerId,
        memberName: partner?.partnerName || matchedInv.partnerName,
        memberMobile: partner?.mobileNumber || '',
        type: 'SAVINGS_DEPOSIT',
        amount: matchedInv.amount,
        previousDeposit: prev,
        totalDepositAfter: after,
        paymentMethod: matchedInv.paymentMethod,
        paymentDate: matchedInv.date,
        paymentTime: timeStr,
        transactionReference: matchedInv.transactionReference || undefined,
        receivedBy: matchedInv.approvedBy || 'সমিতি কর্তৃপক্ষ',
        postedStatus: 'POSTED',
        detailsNote: matchedInv.allocationNote || matchedInv.purpose || 'পার্টনার মূলধন জমা',
      };
    }

    // Synthesize from Approved Partner Payment Requests (excluding internal monthly balance deductions)
    const matchedReq = partnerService
      .getAllPartnerPaymentRequests()
      .find(
        (r) =>
          r.status === 'APPROVED' &&
          r.type !== 'PARTNER_MONTHLY_BALANCE_DEDUCTION' &&
          !isPseudoOrInternalReceiptNumber(r.generatedReceiptNumber) &&
          matchesOwner(r.partnerId) &&
          (r.generatedReceiptNumber === clean || r.id === clean)
      );
    if (matchedReq) {
      const partner = partnerService.getPartnerById(matchedReq.partnerId);
      const breakdown = this.getPartnerAccountBreakdown(matchedReq.partnerId);
      return {
        variant: 'PARTNER',
        receiptNumber: matchedReq.generatedReceiptNumber || matchedReq.id,
        transactionId: matchedReq.postedTransactionId || `TRX-${matchedReq.id}`,
        memberId: matchedReq.partnerId,
        memberName: partner?.partnerName || matchedReq.partnerName,
        memberMobile: partner?.mobileNumber || matchedReq.mobileNumber || '',
        type: 'SAVINGS_DEPOSIT',
        amount: matchedReq.requestedAmount,
        previousDeposit: Math.max(0, breakdown.totalExternalDeposits - matchedReq.requestedAmount),
        totalDepositAfter: breakdown.totalExternalDeposits,
        paymentMethod: matchedReq.paymentMethod,
        paymentDate: matchedReq.depositDate || matchedReq.submittedDate,
        paymentTime: matchedReq.submittedTime || '',
        transactionReference: matchedReq.transactionReference || undefined,
        receivedBy: matchedReq.reviewedBy || 'সমিতি কর্তৃপক্ষ',
        postedStatus: 'POSTED',
        detailsNote: matchedReq.notes || 'পার্টনার মূলধন ডিপোজিট রসিদ',
      };
    }

    // Synthesize from Profit Payments
    const profitPay = partnerService
      .getAllProfitPayments()
      .find((p) => p.status === 'POSTED' && matchesOwner(p.partnerId) && p.receiptNumber === clean);
    if (profitPay) {
      const partner = partnerService.getPartnerById(profitPay.partnerId);
      return {
        variant: 'PARTNER',
        receiptNumber: profitPay.receiptNumber,
        transactionId: profitPay.id,
        memberId: profitPay.partnerId,
        memberName: partner?.partnerName || profitPay.partnerName,
        memberMobile: partner?.mobileNumber || '',
        type: 'SAVINGS_DEPOSIT',
        amount: profitPay.amount,
        previousDeposit: Math.max(0, (partner?.totalProfitWithdrawn || 0) - profitPay.amount),
        totalDepositAfter: partner?.totalProfitWithdrawn || profitPay.amount,
        paymentMethod: profitPay.paymentMethod,
        paymentDate: profitPay.paymentDate,
        paymentTime: '',
        transactionReference: profitPay.transactionRef?.trim() || undefined,
        receivedBy: profitPay.paidBy || 'সমিতি কর্তৃপক্ষ',
        postedStatus: 'POSTED',
        detailsNote: profitPay.notes || 'পার্টনার মুনাফা প্রদান রশিদ',
      };
    }

    // Synthesize from Approved Withdrawals
    const wth = partnerService
      .getAllWithdrawals()
      .find(
        (w) =>
          w.status === 'APPROVED' &&
          matchesOwner(w.partnerId) &&
          (w.generatedReceiptNumber === clean || w.id === clean)
      );
    if (wth) {
      const partner = partnerService.getPartnerById(wth.partnerId);
      return {
        variant: 'PARTNER',
        receiptNumber: wth.generatedReceiptNumber || wth.id,
        transactionId: wth.postedTransactionId || wth.id,
        memberId: wth.partnerId,
        memberName: partner?.partnerName || wth.partnerName,
        memberMobile: partner?.mobileNumber || '',
        type: 'SAVINGS_DEPOSIT',
        amount: wth.requestedAmount,
        previousDeposit: wth.currentCapitalBalance || 0,
        totalDepositAfter: Math.max(0, (wth.currentCapitalBalance || 0) - wth.requestedAmount),
        paymentMethod: wth.paymentMethod,
        paymentDate: wth.approvedAt ? wth.approvedAt.split('T')[0] : wth.date,
        paymentTime: wth.approvedAt ? new Date(wth.approvedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
        receivedBy: wth.approvedBy || 'সমিতি কর্তৃপক্ষ',
        postedStatus: 'POSTED',
        detailsNote: wth.reason || 'মূলধন উত্তোলন ভাউচার',
      };
    }

    // Synthesize from Journal Transactions (bbl_transactions_v1) if missing in investments/receipts
    try {
      const rawTrx = localStorage.getItem('bbl_transactions_v1');
      if (rawTrx) {
        const parsedTrx: any[] = JSON.parse(rawTrx);
        if (Array.isArray(parsedTrx)) {
          const matchedTrx = parsedTrx.find((t) => {
            if (!t || t.referenceType !== 'PARTNER' || t.approvalStatus !== 'POSTED') return false;
            if (!matchesOwner(t.referenceId)) return false;
            if ((Number(t.amount) || 0) <= 0) return false;
            const tid = String(t.id || '').trim();
            const rNo = String(t.receiptNumber || '').trim();
            if (
              tid.startsWith('TRX-CONTRA') ||
              tid.startsWith('TRX-ADJ-') ||
              t.transactionType?.includes('কন্ট্রা') ||
              isPseudoOrInternalReceiptNumber(rNo)
            ) {
              return false;
            }
            return rNo === clean || tid === clean;
          });
          if (matchedTrx) {
            const partner = partnerService.getPartnerById(matchedTrx.referenceId);
            const breakdown = partner ? this.getPartnerAccountBreakdown(partner.id) : null;
            return {
              variant: 'PARTNER',
              receiptNumber: String(matchedTrx.receiptNumber || matchedTrx.id).trim(),
              transactionId: matchedTrx.id,
              memberId: partner?.id || matchedTrx.referenceId,
              memberName: partner?.partnerName || matchedTrx.referenceName || '',
              memberMobile: partner?.mobileNumber || '',
              type: 'SAVINGS_DEPOSIT',
              amount: Number(matchedTrx.amount) || 0,
              previousDeposit: Math.max(0, (breakdown?.totalExternalDeposits || 0) - (Number(matchedTrx.amount) || 0)),
              totalDepositAfter: breakdown?.totalExternalDeposits || Number(matchedTrx.amount) || 0,
              paymentMethod: matchedTrx.paymentMethod || 'CASH',
              paymentDate: matchedTrx.date || new Date().toISOString().split('T')[0],
              paymentTime: matchedTrx.timestamp || '',
              receivedBy: matchedTrx.approvedBy || 'সমিতি কর্তৃপক্ষ',
              postedStatus: 'POSTED',
              detailsNote: matchedTrx.transactionType || 'পার্টনার লেনদেন রসিদ',
            };
          }
        }
      }
    } catch {}

    return undefined;
  }

  public getReceiptsByPartner(partnerId: string): OfficialReceipt[] {
    const aliases = partnerService.getPartnerAliasSet(partnerId);
    const map = new Map<string, OfficialReceipt>();
    const addIfValid = (r?: OfficialReceipt) => {
      if (!r) return;
      const rNo = String(r.receiptNumber || '').trim();
      if (
        !rNo ||
        isPartnerReceiptNumberRetired(rNo) ||
        isPseudoOrInternalReceiptNumber(rNo) ||
        /^TRX-(CONTRA|ADJ-)/i.test(rNo)
      ) {
        return;
      }
      if (r.postedStatus === 'REVERSED' || (Number(r.amount) || 0) <= 0) return;
      if (!aliases.has(String(r.memberId || '').trim())) return;
      if (!map.has(rNo)) {
        map.set(rNo, r);
      }
    };

    for (const r of this.partnerReceipts) {
      if (aliases.has(String(r.memberId || '').trim())) {
        addIfValid(r);
      }
    }
    const invs = partnerService.getInvestmentsByPartner(partnerId).filter((i) => i.approvalStatus === 'APPROVED');
    for (const inv of invs) {
      if (inv.noReceipt) continue;
      const key = String(inv.generatedReceiptNumber || inv.id || '').trim();
      if (key && !isPseudoOrInternalReceiptNumber(key) && !map.has(key)) {
        addIfValid(this.getReceiptByNumber(key, partnerId));
      }
    }
    const profitPays = partnerService.getProfitPaymentsByPartner(partnerId).filter((p) => p.status === 'POSTED');
    for (const pay of profitPays) {
      const rNo = String(pay.receiptNumber || '').trim();
      if (rNo && !isPseudoOrInternalReceiptNumber(rNo) && !map.has(rNo)) {
        addIfValid(this.getReceiptByNumber(rNo, partnerId));
      }
    }
    const wths = partnerService.getWithdrawalsByPartner(partnerId).filter((w) => w.status === 'APPROVED');
    for (const w of wths) {
      const key = String(w.generatedReceiptNumber || w.id || '').trim();
      if (key && !isPseudoOrInternalReceiptNumber(key) && !map.has(key)) {
        addIfValid(this.getReceiptByNumber(key, partnerId));
      }
    }
    try {
      const rawTrx = localStorage.getItem('bbl_transactions_v1');
      if (rawTrx) {
        const parsedTrx: any[] = JSON.parse(rawTrx);
        if (Array.isArray(parsedTrx)) {
          for (const t of parsedTrx) {
            if (
              t?.referenceType === 'PARTNER' &&
              t?.approvalStatus === 'POSTED' &&
              (Number(t.amount) || 0) > 0 &&
              aliases.has(String(t.referenceId || '').trim())
            ) {
              const tid = String(t.id || '').trim();
              const rawRcp = String(t.receiptNumber || '').trim();
              if (
                tid.startsWith('TRX-CONTRA') ||
                tid.startsWith('TRX-ADJ-') ||
                t.transactionType?.includes('কন্ট্রা')
              ) {
                continue;
              }
              const rNo = rawRcp || tid;
              if (!rawRcp || isPseudoOrInternalReceiptNumber(rNo) || /^TRX-(CONTRA|ADJ-)/i.test(rNo)) {
                continue;
              }
              if (!map.has(rNo)) {
                addIfValid(this.getReceiptByNumber(rNo, partnerId));
              }
            }
          }
        }
      }
    } catch {}

    // Deduplicate by transactionId and prefer canonical numbered receipts over synthetic TRX-/REC-PTR- clones
    const scoreReceipt = (r: OfficialReceipt): number => {
      const rNo = String(r.receiptNumber || '').trim();
      let s = 0;
      if (/^\d{1,7}$/.test(rNo)) s += 500;
      else if (!/^(TRX-|REC-PTR-)/i.test(rNo)) s += 250;
      if (r.transactionReference) s += 20;
      return s;
    };
    const byTrx = new Map<string, OfficialReceipt>();
    const byDateAmt = new Map<string, OfficialReceipt>();
    const deduped: OfficialReceipt[] = [];

    const sortedCandidates = Array.from(map.values()).sort((a, b) => scoreReceipt(b) - scoreReceipt(a));
    for (const r of sortedCandidates) {
      const tid = String(r.transactionId || '').trim();
      if (tid && !/^TRX-\d+$/i.test(tid) && byTrx.has(tid)) {
        continue;
      }
      const daKey = `${r.paymentDate || ''}|${Number(r.amount) || 0}`;
      const existingDa = byDateAmt.get(daKey);
      if (existingDa && /^(TRX-|REC-PTR-)/i.test(r.receiptNumber)) {
        continue;
      }
      if (tid && !/^TRX-\d+$/i.test(tid)) byTrx.set(tid, r);
      if (r.paymentDate && (Number(r.amount) || 0) > 0 && !existingDa) byDateAmt.set(daKey, r);
      deduped.push(r);
    }

    return deduped.sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || ''));
  }

  /**
   * Admin-only receipt metadata update (strictly excludes financial amounts/totals).
   * Supports editing receiptNumber across linked partner records.
   */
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

    const fallbackOwner = fallbackReceipt?.memberId;
    const ownerAliases = fallbackOwner ? partnerService.getPartnerAliasSet(fallbackOwner) : null;
    const idx = this.partnerReceipts.findIndex(
      (r) =>
        r.receiptNumber === cleanNo &&
        (!ownerAliases || ownerAliases.has(String(r.memberId || '').trim()))
    );
    const existing =
      idx >= 0 ? this.partnerReceipts[idx] : this.getReceiptByNumber(cleanNo, fallbackOwner) || fallbackReceipt;
    if (!existing) {
      return { success: false, message: 'রসিদ রেকর্ড খুঁজে পাওয়া যায়নি।' };
    }

    let nextReceiptNo = existing.receiptNumber;
    if (updates.receiptNumber !== undefined) {
      const candidate = normalizeReceiptAscii(updates.receiptNumber);
      if (!candidate) {
        return { success: false, message: 'রসিদ নম্বর খালি রাখা যাবে না।' };
      }
      if (candidate !== normalizeReceiptAscii(cleanNo) && this.isPartnerReceiptNumberUsed(candidate, cleanNo)) {
        return {
          success: false,
          message: `রসিদ নম্বর "${candidate}" ইতিমধ্যেই অন্য একটি পার্টনার রসিদে ব্যবহৃত হয়েছে। অনুগ্রহ করে ভিন্ন নম্বর দিন।`,
        };
      }
      nextReceiptNo = candidate;
      unretirePartnerReceiptNumber(nextReceiptNo);
    }

    const cleanRef = updates.transactionReference !== undefined ? updates.transactionReference.trim() || undefined : existing.transactionReference;
    const cleanRefNo = updates.referenceNumber !== undefined ? updates.referenceNumber.trim() || undefined : existing.referenceNumber;

    // Strictly preserve all financial amounts & balances (amount, previousDeposit, totalDepositAfter, itemizedLines)
    const updatedReceipt: OfficialReceipt = {
      ...existing,
      variant: 'PARTNER',
      receiptNumber: nextReceiptNo,
      paymentDate: updates.paymentDate !== undefined ? updates.paymentDate.trim() || existing.paymentDate : existing.paymentDate,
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
      this.partnerReceipts[idx] = updatedReceipt;
    } else {
      this.partnerReceipts.unshift(updatedReceipt);
    }
    this.savePartnerReceipts();

    if (nextReceiptNo !== cleanNo) {
      partnerService.renamePartnerReceiptNumber(cleanNo, nextReceiptNo);
    }

    return {
      success: true,
      message: 'রসিদের তথ্য সফলভাবে হালনাগাদ হয়েছে (টাকার হিসাব অপরিবর্তিত)।',
      receipt: updatedReceipt,
    };
  }

  private syncPartnerJournalTransaction(
    receiptNoOrTrxId: string,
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
          t.referenceType === 'PARTNER' &&
          ((receiptNoOrTrxId && (t.id === receiptNoOrTrxId || t.receiptNumber === receiptNoOrTrxId)) ||
            (oldReceiptNo && t.receiptNumber === oldReceiptNo))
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
        persistLedgerJsonLocalAndIdb('bbl_transactions_v1', mapped);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
        }
      }
    } catch {}
  }

  /**
   * Re-walks a partner's approved capital deposits chronologically, recomputes initial/additional
   * splits & running receipt totals, reconciles monthly contribution deductions if additional balance
   * changed, updates Partner + PartnerApplication summaries, and recalculates Share %.
   */
  public reconcilePartnerCapitalAndAllocations(
    partnerId: string,
    actor: string,
    reasonBn: string
  ): void {
    const partner = partnerService.getPartnerById(partnerId);
    if (!partner) return;

    const target = partner.initialDepositAmount || this.settings.initialDepositTarget || 10000;
    const allInvs = partnerService
      .getInvestmentsByPartner(partner.id)
      .filter((i) => i.approvalStatus === 'APPROVED')
      .sort(compareInvestmentsChronological);

    let runningInitial = 0;
    let totalAdditionalDeposited = 0;
    let runningExternalTotal = 0;

    for (const inv of allInvs) {
      const needed = Math.max(0, target - runningInitial);
      const toInit = Math.min(inv.amount, needed);
      const toAdd = Math.max(0, inv.amount - toInit);
      inv.allocatedToInitial = toInit;
      inv.allocatedToAdditional = toAdd;
      inv.previousDeposit = runningExternalTotal;
      inv.totalDepositAfter = runningExternalTotal + inv.amount;
      if (!inv.allocationNote) {
        inv.allocationNote =
          toAdd > 0
            ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${toInit.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${toAdd.toLocaleString()}`
            : `প্রাথমিক জমার কিস্তি: ৳ ${toInit.toLocaleString()}`;
      }

      runningInitial += toInit;
      totalAdditionalDeposited += toAdd;
      runningExternalTotal += inv.amount;

      const ownerAliases = partnerService.getPartnerAliasSet(partner.id);
      const rcpIdx = this.partnerReceipts.findIndex(
        (r) =>
          (inv.postedTransactionId &&
            r.transactionId === inv.postedTransactionId &&
            (!r.memberId || ownerAliases.has(String(r.memberId).trim()))) ||
          (!inv.noReceipt &&
            inv.generatedReceiptNumber &&
            r.receiptNumber === inv.generatedReceiptNumber &&
            ownerAliases.has(String(r.memberId || '').trim()))
      );
      if (rcpIdx >= 0 && this.partnerReceipts[rcpIdx].postedStatus !== 'REVERSED') {
        this.partnerReceipts[rcpIdx].amount = inv.amount;
        this.partnerReceipts[rcpIdx].previousDeposit = inv.previousDeposit;
        this.partnerReceipts[rcpIdx].totalDepositAfter = inv.totalDepositAfter;
        this.partnerReceipts[rcpIdx].memberId = partner.id;
        this.partnerReceipts[rcpIdx].memberName = partner.partnerName;
      }
    }

    partnerService.persistInvestments();

    // Strict Rule: Monthly contributions can ONLY be paid/deducted when Initial Deposit is 100% completed
    // and strictly from remaining Additional Balance (never when initial < target, regardless of legacy paymentSource).
    const approvedWithdrawals = partnerService
      .getWithdrawalsByPartner(partner.id)
      .filter((w) => w.status === 'APPROVED')
      .reduce((sum, w) => sum + w.requestedAmount, 0);

    const isInitialCompleted = runningInitial >= target;
    const maxAdditionalForMonthly = isInitialCompleted
      ? Math.max(0, totalAdditionalDeposited - approvedWithdrawals)
      : 0;

    const partnerPaidMc = this.monthlyContributions
      .filter(
        (m) =>
          m.partnerId === partner.id &&
          (m.paidAmount > 0 || m.status === 'PAID' || m.status === 'PARTIALLY_PAID')
      )
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey)); // newest first for rollback

    const currentMonthlyPaid = partnerPaidMc.reduce((sum, m) => sum + (Number(m.paidAmount) || 0), 0);
    let mcMutated = false;

    if (currentMonthlyPaid > maxAdditionalForMonthly) {
      let excessToRollback = currentMonthlyPaid - maxAdditionalForMonthly;
      for (const m of partnerPaidMc) {
        if (excessToRollback <= 0 && (m.paidAmount > 0 || m.status === 'PAID' || m.status === 'PARTIALLY_PAID')) {
          if (m.paidAmount > 0 && m.paymentSource !== 'ADDITIONAL_BALANCE') {
            m.paymentSource = 'ADDITIONAL_BALANCE';
            mcMutated = true;
          }
          continue;
        }
        const paidVal = Number(m.paidAmount) || 0;
        const rollback = paidVal > 0 ? Math.min(paidVal, excessToRollback) : 0;
        m.paidAmount = Math.max(0, paidVal - rollback);
        m.outstandingAmount = Math.max(0, m.targetAmount - m.paidAmount);
        m.status = m.paidAmount <= 0 ? 'UNPAID' : m.outstandingAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID';
        if (m.paidAmount === 0) {
          m.paymentSource = undefined;
          m.paidDate = undefined;
          m.receiptNumber = undefined;
          m.transactionId = undefined;
          m.notes = isInitialCompleted
            ? 'অতিরিক্ত ব্যালেন্স ঘাটতির কারণে মাসিক সমন্বয় প্রত্যাহারকৃত'
            : 'প্রাথমিক জমা অপূর্ণ থাকায় মাসিক সমন্বয় বাতিলকৃত';
        } else {
          m.paymentSource = 'ADDITIONAL_BALANCE';
          m.receiptNumber = undefined;
          m.notes = `হিসাব সমন্বয় পরবর্তী আংশিক পরিশোধ (৳ ${m.paidAmount.toLocaleString()})`;
        }
        if (partner.monthlyDeposits?.[m.monthKey]) {
          partner.monthlyDeposits[m.monthKey].status = m.status === 'PAID' ? 'PAID' : 'MISSED';
          if (m.paidAmount === 0) {
            partner.monthlyDeposits[m.monthKey].paidDate = undefined;
            partner.monthlyDeposits[m.monthKey].receiptNo = undefined;
          }
        }
        excessToRollback -= rollback;
        mcMutated = true;
      }
    } else {
      for (const m of partnerPaidMc) {
        if (m.paidAmount > 0 && m.paymentSource !== 'ADDITIONAL_BALANCE') {
          m.paymentSource = 'ADDITIONAL_BALANCE';
          m.receiptNumber = undefined;
          mcMutated = true;
        }
      }
    }

    if (mcMutated) {
      this.saveMonthlyContributions();
    }

    if (
      this.settings.autoDeductFromAdditionalBalance &&
      isInitialCompleted &&
      maxAdditionalForMonthly > Math.min(currentMonthlyPaid, maxAdditionalForMonthly)
    ) {
      const dueMonths = this.getMonthlyContributions(partner.id).filter(
        (m) => m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID'
      );
      for (const m of dueMonths) {
        const b = this.getPartnerAccountBreakdown(partner.id);
        if (b.remainingInitialDeposit <= 0 && b.currentAdditionalBalance > 0) {
          this.processMonthlyContributionDeduction(partner.id, m.monthKey, actor);
        }
      }
    }

    const updatedBreakdown = this.getPartnerAccountBreakdown(partner.id);
    partner.actualInitialDeposit = updatedBreakdown.currentInitialDeposit;
    partner.additionalBalance = updatedBreakdown.currentAdditionalBalance;
    partner.initialDepositStatus = updatedBreakdown.initialDepositStatus === 'COMPLETED' ? 'PAID' : 'DUE';
    partner.equityCapital = updatedBreakdown.currentTotalFinancialBalance;
    partner.currentBalance = updatedBreakdown.currentTotalFinancialBalance;
    partner.totalAdditionalInvestment = updatedBreakdown.totalExternalDeposits;
    partner.totalInvested = updatedBreakdown.totalExternalDeposits;
    partner.totalWithdrawn = updatedBreakdown.totalWithdrawals;
    partner.totalCapitalReturned = updatedBreakdown.totalWithdrawals;
    partner.lastTransactionDate = allInvs.length > 0 ? allInvs[allInvs.length - 1].date : partner.joinedDate;
    partnerService.savePartner(partner);

    // Sync PartnerApplication commitment tracking
    const app = partnerApplicationService.getAllApplications().find((a) => a.partnerId === partner.id);
    if (app) {
      app.depositedCapital = updatedBreakdown.totalExternalDeposits;
      app.outstandingCommitment = Math.max(0, (app.approvedTotalInvestment || 0) - app.depositedCapital);
      partnerApplicationService.persistApplications();
    }

    this.savePartnerReceipts();
    this.calculateAutomaticSharePercentages('DEPOSIT', reasonBn);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
    }
  }

  /**
   * Startup / Sync integrity sweep: heals any partner whose Initial Deposit < target
   * still has Additional Balance > 0 or Paid Monthly Contributions, without re-triggering
   * unnecessary writes when all partners are already consistent.
   */
  public reconcileAllPartnerWaterfalls(reasonBn: string, emitSync = false): number {
    let fixedCount = 0;
    let partners: PartnerRecord[] = [];
    try {
      partners = partnerService.getAllPartners();
    } catch {
      return 0;
    }
    if (!Array.isArray(partners) || partners.length === 0) return 0;

    // Never wipe partner balances or roll back paid monthly contributions if partner_records failed to sync
    // or if both investments and withdrawals ledgers appear empty while partners hold positive capital.
    if (typeof cloudSyncService?.hasFailedDomain === 'function' && cloudSyncService.hasFailedDomain('partner_records')) {
      return 0;
    }
    const totalAllInvs = partnerService.getAllInvestments().length;
    const totalAllWths = partnerService.getAllWithdrawals().length;
    const anyPartnerHasCapital = partners.some(
      (p) => (Number(p?.totalInvested) || 0) > 0 || (Number(p?.equityCapital) || 0) > 0 || (Number(p?.currentBalance) || 0) > 0
    );
    if (totalAllInvs === 0 && totalAllWths === 0 && anyPartnerHasCapital) {
      return 0;
    }

    let invMutated = false;
    let mcMutated = false;
    let partnersMutated = false;
    let appsMutated = false;

    const allApps = partnerApplicationService.getAllApplications();

    for (const partner of partners) {
      if (!partner?.id) continue;
      const target = partner.initialDepositAmount || this.settings.initialDepositTarget || 10000;
      const pInvs = partnerService
        .getInvestmentsByPartner(partner.id)
        .filter((i) => i.approvalStatus === 'APPROVED')
        .sort(compareInvestmentsChronological);

      let runningInitial = 0;
      let totalAdditional = 0;
      let runningExternal = 0;
      let partnerHadFix = false;

      for (const inv of pInvs) {
        const needed = Math.max(0, target - runningInitial);
        const toInit = Math.min(inv.amount, needed);
        const toAdd = Math.max(0, inv.amount - toInit);
        if (
          inv.allocatedToInitial !== toInit ||
          inv.allocatedToAdditional !== toAdd ||
          inv.previousDeposit !== runningExternal ||
          inv.totalDepositAfter !== runningExternal + inv.amount
        ) {
          inv.allocatedToInitial = toInit;
          inv.allocatedToAdditional = toAdd;
          inv.previousDeposit = runningExternal;
          inv.totalDepositAfter = runningExternal + inv.amount;
          invMutated = true;
          partnerHadFix = true;
        }
        runningInitial += toInit;
        totalAdditional += toAdd;
        runningExternal += inv.amount;
      }

      const approvedWth = partnerService
        .getWithdrawalsByPartner(partner.id)
        .filter((w) => w.status === 'APPROVED')
        .reduce((s, w) => s + w.requestedAmount, 0);

      const isInitialCompleted = runningInitial >= target;
      const maxAdditionalForMonthly = isInitialCompleted
        ? Math.max(0, totalAdditional - approvedWth)
        : 0;

      if (partner.status === 'ACTIVE') {
        const addedDue = this.syncPartnerMonthlyScheduleInMemory(partner);
        if (addedDue) {
          mcMutated = true;
          partnerHadFix = true;
        }
      }

      const partnerAliases = partnerService.getPartnerAliasSet(partner.id);
      const isPartnerMc = (m: MonthlyContributionRecord) =>
        m.partnerId === partner.id || partnerAliases.has(String(m.partnerId || '').trim());

      for (const m of this.monthlyContributions) {
        if (isPartnerMc(m) && m.partnerId !== partner.id) {
          m.partnerId = partner.id;
          mcMutated = true;
          partnerHadFix = true;
        }
      }

      const pPaidMc = this.monthlyContributions
        .filter(
          (m) =>
            isPartnerMc(m) &&
            (m.paidAmount > 0 || m.status === 'PAID' || m.status === 'PARTIALLY_PAID')
        )
        .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

      const mcPaidTotal = pPaidMc.reduce((s, m) => s + (Number(m.paidAmount) || 0), 0);
      const todayDateStr = new Date().toISOString().split('T')[0];
      if (mcPaidTotal > maxAdditionalForMonthly) {
        let excess = mcPaidTotal - maxAdditionalForMonthly;
        for (const m of pPaidMc) {
          if (excess <= 0 && m.paidAmount > 0) {
            if (m.paymentSource !== 'ADDITIONAL_BALANCE') {
              m.paymentSource = 'ADDITIONAL_BALANCE';
              m.receiptNumber = undefined;
              mcMutated = true;
            }
            continue;
          }
          const curPaid = Number(m.paidAmount) || 0;
          const rollback = curPaid > 0 ? Math.min(curPaid, excess) : 0;
          m.paidAmount = Math.max(0, curPaid - rollback);
          m.outstandingAmount = Math.max(0, m.targetAmount - m.paidAmount);
          m.status = m.paidAmount <= 0 ? 'UNPAID' : m.outstandingAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID';
          if (m.paidAmount === 0) {
            m.paymentSource = undefined;
            m.paidDate = undefined;
            m.receiptNumber = undefined;
            m.transactionId = undefined;
            m.notes = '';
          } else {
            m.paymentSource = 'ADDITIONAL_BALANCE';
            m.receiptNumber = undefined;
          }
          if (partner.monthlyDeposits?.[m.monthKey]) {
            const nextLegacyStatus = m.status === 'PAID' ? 'PAID' : 'MISSED';
            if (
              partner.monthlyDeposits[m.monthKey].status !== nextLegacyStatus ||
              (m.paidAmount === 0 &&
                (partner.monthlyDeposits[m.monthKey].paidDate !== undefined ||
                  partner.monthlyDeposits[m.monthKey].receiptNo !== undefined))
            ) {
              partner.monthlyDeposits[m.monthKey].status = nextLegacyStatus;
              if (m.paidAmount === 0) {
                partner.monthlyDeposits[m.monthKey].paidDate = undefined;
                partner.monthlyDeposits[m.monthKey].receiptNo = undefined;
              }
              partnersMutated = true;
            }
          }
          excess -= rollback;
          mcMutated = true;
          partnerHadFix = true;
        }
      } else {
        for (const m of pPaidMc) {
          if (m.paidAmount > 0 && m.paymentSource !== 'ADDITIONAL_BALANCE') {
            m.paymentSource = 'ADDITIONAL_BALANCE';
            m.receiptNumber = undefined;
            mcMutated = true;
            partnerHadFix = true;
          }
        }

        // Forward auto-deduction: when Initial Deposit is complete and Additional Balance has surplus,
        // automatically settle due monthly contributions (oldest-first) so Admin and Partner match 100%.
        if (
          partner.status === 'ACTIVE' &&
          this.settings.autoDeductFromAdditionalBalance !== false &&
          isInitialCompleted &&
          maxAdditionalForMonthly > mcPaidTotal
        ) {
          let availableForDeduct = maxAdditionalForMonthly - mcPaidTotal;
          const dueMonths = this.monthlyContributions
            .filter(
              (m) =>
                m.partnerId === partner.id &&
                (m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID') &&
                (Number(m.targetAmount) || 0) > (Number(m.paidAmount) || 0)
            )
            .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

          for (const m of dueMonths) {
            if (availableForDeduct <= 0) break;
            const targetAmt = Number(m.targetAmount) || this.settings.monthlyContributionAmount || 2500;
            const curPaid = Math.max(0, Number(m.paidAmount) || 0);
            const needed = Math.max(0, targetAmt - curPaid);
            if (needed <= 0) continue;
            if (availableForDeduct < needed && this.settings.allowPartialContribution === false) break;

            const deduct = Math.min(needed, availableForDeduct);
            m.paidAmount = curPaid + deduct;
            m.outstandingAmount = Math.max(0, targetAmt - m.paidAmount);
            m.status = m.outstandingAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID';
            m.paidDate = m.paidDate || todayDateStr;
            m.paymentSource = 'ADDITIONAL_BALANCE';
            m.receiptNumber = undefined;
            m.transactionId = m.transactionId || `ADJ-${m.monthKey}`;
            m.notes =
              m.status === 'PAID'
                ? `অতিরিক্ত ব্যালেন্স থেকে স্বয়ংক্রিয় কর্তন (৳ ${m.paidAmount.toLocaleString()})`
                : `অতিরিক্ত ব্যালেন্স থেকে আংশিক কর্তন (৳ ${m.paidAmount.toLocaleString()}), অবশিষ্ট বকেয়া: ৳ ${m.outstandingAmount.toLocaleString()}`;

            const nextLegacyStatus = m.status === 'PAID' ? 'PAID' : 'MISSED';
            if (!partner.monthlyDeposits) partner.monthlyDeposits = {};
            const prevDep = partner.monthlyDeposits[m.monthKey];
            if (!prevDep || prevDep.status !== nextLegacyStatus || prevDep.paidDate !== m.paidDate || prevDep.receiptNo !== undefined) {
              partner.monthlyDeposits[m.monthKey] = {
                status: nextLegacyStatus,
                paidDate: m.paidDate,
                receiptNo: undefined,
              };
              partnersMutated = true;
            }

            availableForDeduct -= deduct;
            mcMutated = true;
            partnerHadFix = true;
          }
        }
      }

      const rawFinalMcPaid = this.monthlyContributions
        .filter((m) => isPartnerMc(m))
        .reduce((s, m) => s + (Number(m.paidAmount) || 0), 0);
      const finalMcPaid = isInitialCompleted ? Math.min(rawFinalMcPaid, maxAdditionalForMonthly) : 0;

      const excessWthFromInitial = Math.max(0, approvedWth - totalAdditional);
      const netInitial = Math.max(0, runningInitial - excessWthFromInitial);
      const netAdditional = isInitialCompleted
        ? Math.max(0, totalAdditional - approvedWth - finalMcPaid)
        : 0;
      const nextInitStatus: 'PAID' | 'DUE' = netInitial >= target ? 'PAID' : 'DUE';
      const nextEquity = netInitial + netAdditional;

      if (
        partner.actualInitialDeposit !== netInitial ||
        partner.additionalBalance !== netAdditional ||
        partner.initialDepositStatus !== nextInitStatus ||
        partner.totalAdditionalInvestment !== runningExternal ||
        partner.totalInvested !== runningExternal ||
        partner.totalWithdrawn !== approvedWth ||
        partner.totalCapitalReturned !== approvedWth ||
        partner.equityCapital !== nextEquity ||
        partner.currentBalance !== nextEquity
      ) {
        partner.actualInitialDeposit = netInitial;
        partner.additionalBalance = netAdditional;
        partner.initialDepositStatus = nextInitStatus;
        partner.totalAdditionalInvestment = runningExternal;
        partner.totalInvested = runningExternal;
        partner.totalWithdrawn = approvedWth;
        partner.totalCapitalReturned = approvedWth;
        partner.equityCapital = nextEquity;
        partner.currentBalance = nextEquity;
        partnersMutated = true;
        partnerHadFix = true;
      }

      const app = allApps.find((a) => a.partnerId === partner.id);
      if (app) {
        const expRem = Math.max(0, (app.approvedTotalInvestment || 0) - runningExternal);
        if (app.depositedCapital !== runningExternal || app.outstandingCommitment !== expRem) {
          app.depositedCapital = runningExternal;
          app.outstandingCommitment = expRem;
          appsMutated = true;
        }
      }

      if (partnerHadFix) fixedCount++;
    }

    if (invMutated) partnerService.persistInvestments(!emitSync);
    if (mcMutated) {
      persistLedgerJsonLocalAndIdb(STORAGE_MONTHLY_CONTRIBUTIONS, this.monthlyContributions, {
        skipEmit: !emitSync,
      });
    }
    if (partnersMutated) {
      partnerService.persistPartners(!emitSync);
      this.calculateAutomaticSharePercentages('POLICY_UPDATE', reasonBn, {
        skipSnapshot: !emitSync,
        skipEmit: !emitSync,
      });
    }
    if (appsMutated) partnerApplicationService.persistApplications(!emitSync);

    return fixedCount;
  }

  /**
   * Admin full correction of an existing Partner deposit investment & receipt
   * (fixes wrong amount, wrong date, wrong method/reference/text/receiptNo).
   */
  public correctPartnerDepositRecord(params: {
    investmentIdOrReceiptNo: string;
    newAmount: number;
    newDate: string;
    newPaymentMethod: PaymentMethod;
    newTransactionReference?: string;
    newPurpose?: string;
    newReceiptNumber?: string;
    correctionReason: string;
    actor: string;
    fallbackReceipt?: OfficialReceipt;
  }): { success: boolean; message: string; receipt?: OfficialReceipt } {
    const key = (params.investmentIdOrReceiptNo || '').trim();
    const reason = (params.correctionReason || '').trim();
    if (!key) return { success: false, message: 'সঠিক রসিদ বা বিনিয়োগ আইডি পাওয়া যায়নি।' };
    if (!reason) return { success: false, message: 'আর্থিক সংশোধনের কারণ উল্লেখ করা বাধ্যতামূলক।' };
    if (!Number.isFinite(params.newAmount) || params.newAmount <= 0) {
      return { success: false, message: 'সংশোধিত জমার পরিমাণ ০ টাকার বেশি হতে হবে।' };
    }

    const inv = partnerService.getInvestmentByIdOrReceipt(key);
    if (!inv) {
      return {
        success: false,
        message: 'এই রসিদটি মূলধন ডিপোজিট রেকর্ডের সাথে যুক্ত নয়; কেবল সাধারণ তথ্য এডিট করুন।',
      };
    }
    if (inv.approvalStatus === 'REJECTED') {
      return { success: false, message: 'বাতিলকৃত ডিপোজিট আর সংশোধন করা যাবে না।' };
    }

    const oldReceiptNo = inv.generatedReceiptNumber || inv.id;
    const oldAmount = inv.amount;
    let nextReceiptNo = oldReceiptNo;

    if (params.newReceiptNumber !== undefined) {
      const candidate = normalizeReceiptAscii(params.newReceiptNumber);
      if (!candidate) return { success: false, message: 'রসিদ নম্বর খালি রাখা যাবে না।' };
      if (
        candidate !== normalizeReceiptAscii(oldReceiptNo) &&
        this.isPartnerReceiptNumberUsed(candidate, oldReceiptNo)
      ) {
        return {
          success: false,
          message: `রসিদ নম্বর "${candidate}" ইতিমধ্যেই অন্য একটি পার্টনার রসিদে ব্যবহৃত হয়েছে।`,
        };
      }
      nextReceiptNo = candidate;
      unretirePartnerReceiptNumber(nextReceiptNo);
    }

    const cleanRef = params.newTransactionReference?.trim() || undefined;
    if (cleanRef) {
      const dupInv = partnerService
        .getAllInvestments()
        .find(
          (other) =>
            other.id !== inv.id &&
            other.approvalStatus === 'APPROVED' &&
            other.transactionReference?.trim().toLowerCase() === cleanRef.toLowerCase()
        );
      if (dupInv) {
        return {
          success: false,
          message: `ট্রানজেকশন রেফারেন্স (${cleanRef}) ইতিমধ্যেই অন্য একটি জমার সাথে যুক্ত আছে।`,
        };
      }
    }

    const effectiveDate = params.newDate?.trim() || inv.date;
    inv.amount = params.newAmount;
    inv.date = effectiveDate;
    inv.paymentMethod = params.newPaymentMethod || inv.paymentMethod;
    inv.transactionReference = cleanRef;
    if (params.newPurpose !== undefined && params.newPurpose.trim()) {
      inv.purpose = params.newPurpose.trim();
    }
    inv.generatedReceiptNumber = nextReceiptNo;
    inv.adminNote = `[সংশোধিত ${new Date().toISOString().split('T')[0]}: ৳${oldAmount} → ৳${params.newAmount} | ${reason}]`;

    // Rename receipt no if changed
    if (nextReceiptNo !== oldReceiptNo) {
      partnerService.renamePartnerReceiptNumber(oldReceiptNo, nextReceiptNo);
    }

    // Update or create OfficialReceipt entry strictly owned by inv.partnerId before reconciliation
    const partner = partnerService.getPartnerById(inv.partnerId);
    const ownerAliases = partnerService.getPartnerAliasSet(inv.partnerId);
    const rcpIdx = this.partnerReceipts.findIndex(
      (r) =>
        (inv.postedTransactionId &&
          r.transactionId === inv.postedTransactionId &&
          (!r.memberId || ownerAliases.has(String(r.memberId).trim()))) ||
        (ownerAliases.has(String(r.memberId || '').trim()) &&
          ((oldReceiptNo && r.receiptNumber === oldReceiptNo) ||
            (nextReceiptNo && r.receiptNumber === nextReceiptNo)))
    );
    const baseReceipt =
      rcpIdx >= 0
        ? this.partnerReceipts[rcpIdx]
        : this.getReceiptByNumber(nextReceiptNo, inv.partnerId) || params.fallbackReceipt;

    const correctionTag = `[সংশোধিত: ${effectiveDate} — ${reason}]`;
    const nextNote = params.newPurpose?.trim()
      ? `${params.newPurpose.trim()} ${correctionTag}`
      : `${inv.purpose} ${correctionTag}`;

    const draftReceipt: OfficialReceipt = {
      ...(baseReceipt || {
        transactionId: inv.postedTransactionId || `TRX-${inv.id}`,
        memberId: inv.partnerId,
        memberName: partner?.partnerName || inv.partnerName,
        memberMobile: partner?.mobileNumber || '',
        variant: 'PARTNER' as const,
        type: 'SAVINGS_DEPOSIT' as const,
        receivedBy: `${params.actor} (অংশীদার তহবিল)`,
        postedStatus: 'POSTED' as const,
      }),
      variant: 'PARTNER',
      receiptNumber: nextReceiptNo,
      amount: params.newAmount,
      paymentDate: effectiveDate,
      paymentMethod: inv.paymentMethod,
      transactionReference: cleanRef,
      referenceNumber: cleanRef,
      detailsNote: nextNote,
      approvedBy: params.actor,
      metadataEdited: true,
    };

    if (rcpIdx >= 0) {
      this.partnerReceipts[rcpIdx] = draftReceipt;
    } else {
      this.partnerReceipts.unshift(draftReceipt);
    }

    // Sync linked PartnerPaymentRequest strictly owned by inv.partnerId if present
    let reqModified = false;
    partnerService.getAllPartnerPaymentRequests().forEach((r) => {
      const sameOwner = ownerAliases.has(String(r.partnerId || '').trim());
      if (
        (inv.postedTransactionId && r.postedTransactionId === inv.postedTransactionId && sameOwner) ||
        (sameOwner &&
          ((oldReceiptNo && r.generatedReceiptNumber === oldReceiptNo) ||
            (nextReceiptNo && r.generatedReceiptNumber === nextReceiptNo)))
      ) {
        r.requestedAmount = params.newAmount;
        r.depositDate = effectiveDate;
        r.generatedReceiptNumber = nextReceiptNo;
        r.adminReviewNote = `${r.adminReviewNote ? `${r.adminReviewNote} | ` : ''}সংশোধিত: ${reason}`;
        reqModified = true;
      }
    });
    if (reqModified) partnerService.persistPartnerPaymentRequests();

    // Reconcile Partner 3 Accounts, Monthly Deductions, Receipts, and Share %
    this.reconcilePartnerCapitalAndAllocations(
      inv.partnerId,
      params.actor,
      `ডিপোজিট সংশোধন #${nextReceiptNo}: ৳${oldAmount.toLocaleString()} → ৳${params.newAmount.toLocaleString()} (${reason})`
    );

    // Sync Journal Transaction
    this.syncPartnerJournalTransaction(inv.postedTransactionId || nextReceiptNo, oldReceiptNo, {
      amount: params.newAmount,
      date: effectiveDate,
      paymentMethod: inv.paymentMethod,
      receiptNumber: nextReceiptNo,
      transactionType: `অংশীদার মূলধন বিনিয়োগ (সংশোধিত: ${inv.purpose})`,
      auditTrailAppend: `Corrected from ৳${oldAmount} to ৳${params.newAmount} on ${effectiveDate} by ${params.actor}. Reason: ${reason}`,
    });

    const refreshedReceipt = this.getReceiptByNumber(nextReceiptNo, inv.partnerId) || draftReceipt;
    return {
      success: true,
      message: `পার্টনার ডিপোজিট #${nextReceiptNo} ও সকল হিসাব সফলভাবে সংশোধন করা হয়েছে (৳${oldAmount.toLocaleString()} → ৳${params.newAmount.toLocaleString()})।`,
      receipt: refreshedReceipt,
    };
  }

  /**
   * Permanently deletes ANY Partner receipt (capital deposit, capital withdrawal, profit payout,
   * monthly receipt, or journal receipt), automatically reverses financial balances & Share %,
   * retires the receipt number so it can never be reused, and removes all traces from localStorage,
   * IndexedDB, and Cloud Firestore.
   */
  public reversePartnerDepositRecord(
    investmentIdOrReceiptNo: string,
    reason: string,
    actor: string,
    fallbackReceipt?: OfficialReceipt
  ): { success: boolean; message: string; receipt?: OfficialReceipt; deleted?: boolean } {
    const key = (investmentIdOrReceiptNo || '').trim();
    const cleanReason = (reason || '').trim() || 'অ্যাডমিন কর্তৃক স্থায়ীভাবে ডিলিট';
    if (!key) return { success: false, message: 'রসিদ বা বিনিয়োগ আইডি পাওয়া যায়নি।' };

    const fbRcpNo = String(fallbackReceipt?.receiptNumber || '').trim();
    const fbTrxId = String(fallbackReceipt?.transactionId || '').trim();

    const keyMatchSet = new Set<string>([key]);
    if (fbRcpNo) keyMatchSet.add(fbRcpNo);
    const trxMatchSet = new Set<string>();
    if (fbTrxId) trxMatchSet.add(fbTrxId);

    // 1. Locate matching Capital Investments
    const allInvs = partnerService.getAllInvestments();
    const matchedInvs = allInvs.filter(
      (i) =>
        keyMatchSet.has(String(i.id || '').trim()) ||
        keyMatchSet.has(String(i.generatedReceiptNumber || '').trim()) ||
        (i.postedTransactionId && (keyMatchSet.has(i.postedTransactionId) || trxMatchSet.has(i.postedTransactionId)))
    );

    // 2. Locate matching Withdrawals
    const allWths = partnerService.getAllWithdrawals();
    const matchedWths = allWths.filter(
      (w) =>
        keyMatchSet.has(String(w.id || '').trim()) ||
        keyMatchSet.has(String(w.generatedReceiptNumber || '').trim()) ||
        (w.postedTransactionId && (keyMatchSet.has(w.postedTransactionId) || trxMatchSet.has(w.postedTransactionId)))
    );

    // 3. Locate matching Profit Payments
    const allProfitPays = partnerService.getAllProfitPayments();
    const matchedProfitPays = allProfitPays.filter(
      (p) =>
        keyMatchSet.has(String(p.id || '').trim()) ||
        keyMatchSet.has(String(p.receiptNumber || '').trim()) ||
        trxMatchSet.has(String(p.id || '').trim())
    );

    // 4. Locate matching saved OfficialReceipts
    const matchedReceipts = this.partnerReceipts.filter(
      (r) =>
        keyMatchSet.has(String(r.receiptNumber || '').trim()) ||
        (r.transactionId && (keyMatchSet.has(r.transactionId) || trxMatchSet.has(r.transactionId)))
    );

    // 5. Locate matching Journal Transactions in bbl_transactions_v1
    const matchedTrxs: any[] = [];
    try {
      const rawTrx = localStorage.getItem('bbl_transactions_v1');
      if (rawTrx) {
        const parsed = JSON.parse(rawTrx);
        if (Array.isArray(parsed)) {
          for (const t of parsed) {
            if (!t || t.referenceType !== 'PARTNER') continue;
            const tid = String(t.id || '').trim();
            const rNo = String(t.receiptNumber || '').trim();
            if (
              (tid && (keyMatchSet.has(tid) || trxMatchSet.has(tid))) ||
              (rNo && keyMatchSet.has(rNo))
            ) {
              matchedTrxs.push(t);
            }
          }
        }
      }
    } catch {}

    // 6. Locate matching Payment Requests (only direct match if already posted or receipt matches)
    const matchedRequests = partnerService.getAllPartnerPaymentRequests().filter(
      (r) =>
        keyMatchSet.has(String(r.generatedReceiptNumber || '').trim()) ||
        (r.postedTransactionId && (keyMatchSet.has(r.postedTransactionId) || trxMatchSet.has(r.postedTransactionId))) ||
        keyMatchSet.has(String(r.id || '').trim())
    );

    // Check distribution share payouts too
    const allReceiptNosSet = new Set<string>();
    const allTrxIdsSet = new Set<string>();
    const affectedPartnerIds = new Set<string>();

    if (fbRcpNo) allReceiptNosSet.add(fbRcpNo);
    if (fbTrxId) allTrxIdsSet.add(fbTrxId);
    if (fallbackReceipt?.memberId) affectedPartnerIds.add(fallbackReceipt.memberId);

    for (const inv of matchedInvs) {
      if (inv.generatedReceiptNumber) allReceiptNosSet.add(String(inv.generatedReceiptNumber).trim());
      if (inv.postedTransactionId) allTrxIdsSet.add(String(inv.postedTransactionId).trim());
      if (inv.partnerId) affectedPartnerIds.add(inv.partnerId);
    }
    for (const w of matchedWths) {
      if (w.generatedReceiptNumber) allReceiptNosSet.add(String(w.generatedReceiptNumber).trim());
      if (w.postedTransactionId) allTrxIdsSet.add(String(w.postedTransactionId).trim());
      if (w.partnerId) affectedPartnerIds.add(w.partnerId);
    }
    for (const p of matchedProfitPays) {
      if (p.receiptNumber) allReceiptNosSet.add(String(p.receiptNumber).trim());
      if (p.id) allTrxIdsSet.add(String(p.id).trim());
      if (p.partnerId) affectedPartnerIds.add(p.partnerId);
    }
    for (const r of matchedReceipts) {
      if (r.receiptNumber) allReceiptNosSet.add(String(r.receiptNumber).trim());
      if (r.transactionId) allTrxIdsSet.add(String(r.transactionId).trim());
      if (r.memberId) affectedPartnerIds.add(r.memberId);
    }
    for (const t of matchedTrxs) {
      if (t.receiptNumber) allReceiptNosSet.add(String(t.receiptNumber).trim());
      if (t.id) allTrxIdsSet.add(String(t.id).trim());
      if (t.referenceId) affectedPartnerIds.add(t.referenceId);
    }
    for (const req of matchedRequests) {
      if (req.generatedReceiptNumber) allReceiptNosSet.add(String(req.generatedReceiptNumber).trim());
      if (req.postedTransactionId) allTrxIdsSet.add(String(req.postedTransactionId).trim());
      if (req.partnerId) affectedPartnerIds.add(req.partnerId);
    }

    const distClean = partnerService.removeReceiptFromDistributions(
      Array.from(allReceiptNosSet.size > 0 ? allReceiptNosSet : keyMatchSet),
      Array.from(allTrxIdsSet)
    );
    for (const pid of distClean.touchedPartnerIds) affectedPartnerIds.add(pid);

    // Check matching monthly contribution entries referencing this receipt
    let mcMutated = false;
    for (const m of this.monthlyContributions) {
      const mRcp = String(m.receiptNumber || '').trim();
      const mTrx = String(m.transactionId || '').trim();
      if ((mRcp && (keyMatchSet.has(mRcp) || allReceiptNosSet.has(mRcp))) || (mTrx && allTrxIdsSet.has(mTrx))) {
        m.paidAmount = 0;
        m.outstandingAmount = m.targetAmount;
        m.status = 'UNPAID';
        m.paymentSource = undefined;
        m.paidDate = undefined;
        m.receiptNumber = undefined;
        m.transactionId = undefined;
        m.notes = '';
        if (m.partnerId) affectedPartnerIds.add(m.partnerId);
        mcMutated = true;
      }
    }

    const anythingFound =
      matchedInvs.length > 0 ||
      matchedWths.length > 0 ||
      matchedProfitPays.length > 0 ||
      matchedReceipts.length > 0 ||
      matchedTrxs.length > 0 ||
      matchedRequests.length > 0 ||
      distClean.touchedPartnerIds.length > 0 ||
      mcMutated ||
      Boolean(fallbackReceipt);

    if (!anythingFound) {
      return { success: false, message: 'সংশ্লিষ্ট পার্টনার রসিদ বা লেনদেন খুঁজে পাওয়া যায়নি।' };
    }

    if (/^\d{1,7}$/.test(key) || /^RCP-/i.test(key) || /^REC-/i.test(key)) {
      allReceiptNosSet.add(key);
    }

    const displayAmount =
      matchedInvs.reduce((s, i) => s + (i.approvalStatus !== 'REJECTED' ? Number(i.amount) || 0 : 0), 0) ||
      matchedWths.reduce((s, w) => s + (w.status !== 'REJECTED' ? Number(w.requestedAmount) || 0 : 0), 0) ||
      matchedProfitPays.reduce((s, p) => s + (p.status !== 'REVERSED' ? Number(p.amount) || 0 : 0), 0) ||
      Number(matchedReceipts[0]?.amount ?? fallbackReceipt?.amount ?? matchedTrxs[0]?.amount ?? 0) ||
      0;

    const primaryRcpNo =
      fbRcpNo ||
      matchedInvs[0]?.generatedReceiptNumber ||
      matchedWths[0]?.generatedReceiptNumber ||
      matchedProfitPays[0]?.receiptNumber ||
      matchedReceipts[0]?.receiptNumber ||
      key;

    const deletedPartnerRecordDocIds: string[] = [...distClean.removedDistributionDocIds];

    // Execute deletions across all Partner repositories
    if (matchedInvs.length > 0) {
      const removedInvs = partnerService.removeInvestmentsByIds(matchedInvs.map((i) => i.id));
      for (const i of removedInvs) {
        deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`INVESTMENT_${i.id}`, 'INVESTMENT'));
      }
    }

    if (matchedWths.length > 0) {
      const removedWths = partnerService.removeWithdrawalsByIds(matchedWths.map((w) => w.id));
      for (const w of removedWths) {
        deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`WITHDRAWAL_${w.id}`, 'WITHDRAWAL'));
      }
    }

    if (matchedProfitPays.length > 0) {
      const removedPays = partnerService.removeProfitPaymentsByIds(matchedProfitPays.map((p) => p.id));
      for (const p of removedPays) {
        deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`PROFIT_PAYMENT_${p.id}`, 'PROFIT_PAYMENT'));
        if (p.status === 'POSTED' && p.partnerId) {
          const partner = partnerService.getPartnerById(p.partnerId);
          if (partner) {
            partner.currentProfitBalance = (partner.currentProfitBalance || 0) + (Number(p.amount) || 0);
            partner.totalProfitWithdrawn = Math.max(0, (partner.totalProfitWithdrawn || 0) - (Number(p.amount) || 0));
          }
        }
      }
    }

    // Apply profit distribution rollbacks if any distribution share row was deleted
    let partnerProfitMutated = matchedProfitPays.some((p) => p.status === 'POSTED');
    for (const [pid, delta] of distClean.profitDeltasByPartner.entries()) {
      const partner = partnerService.getPartnerById(pid);
      if (partner) {
        partner.totalProfitEarned = Math.max(0, (partner.totalProfitEarned || 0) - delta.earned);
        partner.totalProfitWithdrawn = Math.max(0, (partner.totalProfitWithdrawn || 0) - delta.withdrawn);
        partner.currentProfitBalance = Math.max(0, (partner.currentProfitBalance || 0) - delta.balance);
        partnerProfitMutated = true;
      }
    }
    if (partnerProfitMutated) {
      partnerService.persistPartners();
    }

    const removedReqIds: string[] = [];
    const removedReqs = partnerService.removeRequestsByPredicate((r) => {
      const rRcp = String(r.generatedReceiptNumber || '').trim();
      const rTrx = String(r.postedTransactionId || '').trim();
      return (
        (rRcp && (allReceiptNosSet.has(rRcp) || keyMatchSet.has(rRcp))) ||
        (rTrx && allTrxIdsSet.has(rTrx)) ||
        keyMatchSet.has(String(r.id || '').trim())
      );
    });
    for (const req of removedReqs) {
      if (req.id) {
        removedReqIds.push(req.id);
        deletedPartnerRecordDocIds.push(sanitizeCloudDocId(`PARTNER_REQUEST_${req.id}`, 'PARTNER_REQUEST'));
      }
    }

    // Remove matching PartnerPaymentRequests of type monthly from monthlyDeposits refs too
    if (mcMutated) {
      for (const pid of affectedPartnerIds) {
        const partner = partnerService.getPartnerById(pid);
        if (partner?.monthlyDeposits) {
          for (const mk of Object.keys(partner.monthlyDeposits)) {
            const md = partner.monthlyDeposits[mk];
            const mdRcp = String(md?.receiptNo || '').trim();
            if (mdRcp && (allReceiptNosSet.has(mdRcp) || keyMatchSet.has(mdRcp))) {
              md.status = 'MISSED';
              md.paidDate = undefined;
              md.receiptNo = undefined;
            }
          }
        }
      }
      persistLedgerJsonLocalAndIdb(STORAGE_MONTHLY_CONTRIBUTIONS, this.monthlyContributions);
      partnerService.persistPartners();
    }

    // Remove matching stored Partner receipts permanently
    const prevRcpCount = this.partnerReceipts.length;
    this.partnerReceipts = this.partnerReceipts.filter((r) => {
      const rNo = String(r.receiptNumber || '').trim();
      const rTrx = String(r.transactionId || '').trim();
      if (rNo && (allReceiptNosSet.has(rNo) || keyMatchSet.has(rNo))) return false;
      if (rTrx && allTrxIdsSet.has(rTrx)) return false;
      return true;
    });
    if (this.partnerReceipts.length !== prevRcpCount) {
      this.savePartnerReceipts();
    }

    // Also clear any stray copy inside bbl_somiti_receipts_v1 if a Partner receipt landed there previously
    const deletedMemberReceiptDocIds: string[] = [];
    try {
      const rawMemRcp = localStorage.getItem('bbl_somiti_receipts_v1');
      if (rawMemRcp) {
        const parsedMemRcp = JSON.parse(rawMemRcp);
        if (Array.isArray(parsedMemRcp)) {
          const keptMemRcp: any[] = [];
          let memRcpChanged = false;
          for (const mr of parsedMemRcp) {
            const rNo = String(mr?.receiptNumber || '').trim();
            const rTrx = String(mr?.transactionId || '').trim();
            const isSamePartnerCopy =
              (mr?.variant === 'PARTNER' || (rTrx && allTrxIdsSet.has(rTrx))) &&
              ((rNo && allReceiptNosSet.has(rNo)) || (rTrx && allTrxIdsSet.has(rTrx)));
            if (isSamePartnerCopy) {
              memRcpChanged = true;
              if (rNo) deletedMemberReceiptDocIds.push(sanitizeCloudDocId(`RCP_${rNo}`, 'RCP'));
            } else {
              keptMemRcp.push(mr);
            }
          }
          if (memRcpChanged) {
            localStorage.setItem('bbl_somiti_receipts_v1', JSON.stringify(keptMemRcp));
            if (deletedMemberReceiptDocIds.length > 0) {
              markDocDeletedTombstones('member_receipts', deletedMemberReceiptDocIds);
            }
            emitLocalStorageMutation('bbl_somiti_receipts_v1');
          }
        }
      }
    } catch {}

    // Retire all receipt numbers associated with this deleted receipt forever
    const retiredList = retirePartnerReceiptNumbers(Array.from(allReceiptNosSet));

    // Reconcile capital, 3-account waterfall, monthly deductions, partner applications & Share %
    let anyPartnerReconciled = false;
    for (const pid of affectedPartnerIds) {
      if (!pid) continue;
      const partner = partnerService.getPartnerById(pid);
      if (!partner) continue;
      this.reconcilePartnerCapitalAndAllocations(
        partner.id,
        actor,
        `রসিদ #${primaryRcpNo} সম্পূর্ণ ডিলিট (${cleanReason})`
      );
      anyPartnerReconciled = true;
    }
    if (!anyPartnerReconciled) {
      this.calculateAutomaticSharePercentages('POLICY_UPDATE', `রসিদ #${primaryRcpNo} ডিলিট পরবর্তী শেয়ার পুনঃগণনা`);
    } else {
      this.calculateAutomaticSharePercentages('POLICY_UPDATE', `রসিদ #${primaryRcpNo} ডিলিট পরবর্তী শেয়ার পুনঃগণনা`);
    }

    // Purge matching journal transactions & approvals
    const purgeRes = purgeMatchingTransactionsAndApprovals({
      kind: 'PARTNER',
      receiptNumbers: [...retiredList, ...Array.from(allReceiptNosSet)],
      transactionIds: Array.from(allTrxIdsSet),
      requestIds: removedReqIds,
      referenceIds: [...matchedInvs.map((i) => i.id), ...matchedWths.map((w) => w.id)],
    });

    // Notify UI components & live Somiti cash recomputation
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
        window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
        window.dispatchEvent(new CustomEvent('bbl_recompute_live_financial_state'));
      } catch {}
    }

    // Delete docs directly in Firestore and push clean state
    void cloudSyncService.deleteCloudDocsAndSyncDomains(
      {
        partner_records: deletedPartnerRecordDocIds,
        transactions: purgeRes.deletedTransactionDocIds,
        approvals: purgeRes.deletedApprovalDocIds,
        member_receipts: deletedMemberReceiptDocIds,
      },
      [
        'partners',
        'partner_records',
        'transactions',
        'approvals',
        'somiti_settings',
        ...(deletedMemberReceiptDocIds.length > 0 ? ['member_receipts'] : []),
      ]
    );

    return {
      success: true,
      deleted: true,
      message: `পার্টনার রসিদ #${primaryRcpNo} (৳${displayAmount.toLocaleString()}) এবং এর সকল আর্থিক হিসাব ও রেকর্ড সিস্টেম থেকে সম্পূর্ণভাবে মুছে ফেলা হয়েছে (${cleanReason})।`,
    };
  }

  /**
   * Removes orphaned monthly contributions & snapshots left behind when demo or deleted
   * partners (e.g. legacy BBL1001 সাব্বির আহমেদ) were purged, and keeps partnerName synced.
   */
  public cleanupOrphanedRecords(emitSync = false): boolean {
    let allPartners: PartnerRecord[] = [];
    try {
      allPartners = partnerService.getAllPartners();
    } catch {
      return false;
    }
    if (!Array.isArray(allPartners) || allPartners.length === 0) return false;
    const partnerMap = new Map(allPartners.map((p) => [p.id, p]));

    let contribChanged = false;
    const cleanedContributions: MonthlyContributionRecord[] = [];
    for (const rec of this.monthlyContributions) {
      const livePartner = partnerMap.get(rec.partnerId);
      if (!livePartner) {
        contribChanged = true;
        continue;
      }
      if (rec.partnerName === 'সাব্বির আহমেদ' && livePartner.partnerName !== 'সাব্বির আহমেদ') {
        contribChanged = true;
        continue;
      }
      if (rec.partnerName !== livePartner.partnerName) {
        cleanedContributions.push({ ...rec, partnerName: livePartner.partnerName });
        contribChanged = true;
      } else {
        cleanedContributions.push(rec);
      }
    }

    if (contribChanged) {
      this.monthlyContributions = cleanedContributions;
      persistLedgerJsonLocalAndIdb(STORAGE_MONTHLY_CONTRIBUTIONS, this.monthlyContributions, {
        skipEmit: !emitSync,
      });
    }

    const prevSnapLen = this.shareSnapshots.length;
    const cleanedSnaps = this.shareSnapshots.filter((s) => partnerMap.has(s.partnerId));
    const snapsChanged = cleanedSnaps.length !== prevSnapLen;
    if (snapsChanged) {
      this.shareSnapshots = cleanedSnaps;
      persistLedgerJsonLocalAndIdb(STORAGE_SHARE_SNAPSHOTS, this.shareSnapshots, {
        skipEmit: !emitSync,
      });
    }
    return contribChanged || snapsChanged;
  }

  // --- SHARE SNAPSHOTS STORAGE & RETRIEVAL ---
  private loadShareSnapshots(): SharePercentageHistorySnapshot[] {
    try {
      const data = localStorage.getItem(STORAGE_SHARE_SNAPSHOTS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  }

  private saveShareSnapshots(skipEmit = false) {
    persistLedgerJsonLocalAndIdb(STORAGE_SHARE_SNAPSHOTS, this.shareSnapshots, { skipEmit });
  }

  // --- AGREEMENT TEMPLATE MANAGEMENT ---
  private loadAgreementTemplate(): PartnerAgreementTemplate {
    try {
      const data = localStorage.getItem(STORAGE_AGREEMENT_TEMPLATE);
      if (data) {
        const parsed = JSON.parse(data) as Partial<PartnerAgreementTemplate>;
        const isLegacyUntouchedV1 =
          parsed?.id === 'AGR-TMPL-2026-V1' &&
          parsed?.titleBn === 'অংশীদারিত্ব ও মূলধন বিনিয়োগ দ্বিপাক্ষিক চুক্তিপত্র';
        if (!isLegacyUntouchedV1) {
          return { ...DEFAULT_AGREEMENT_TEMPLATE, ...parsed };
        }
      }
    } catch {}
    return { ...DEFAULT_AGREEMENT_TEMPLATE };
  }

  public getAgreementTemplate(): PartnerAgreementTemplate {
    return { ...this.agreementTemplate };
  }

  public updateAgreementTemplate(
    updated: Partial<PartnerAgreementTemplate>,
    actor: string
  ): { success: boolean; message: string; template: PartnerAgreementTemplate } {
    this.agreementTemplate = {
      ...this.agreementTemplate,
      ...updated,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    try {
      localStorage.setItem(STORAGE_AGREEMENT_TEMPLATE, JSON.stringify(this.agreementTemplate));
      emitLocalStorageMutation(STORAGE_AGREEMENT_TEMPLATE);
    } catch {}
    return {
      success: true,
      message: 'অংশীদারিত্ব চুক্তিনামা সফলভাবে হালনাগাদ করা হয়েছে।',
      template: this.agreementTemplate,
    };
  }

  // --- AUTOMATIC PARTNER SHARE PERCENTAGE ENGINE (SECTION 3) ---
  /**
   * CRITICAL RULE: Partner share percentage is dynamically calculated by the system!
   * Formula:
   * Partner Share % = (Individual Share Eligible Capital / Total Share Eligible Capital of All Partners) * 100
   * 
   * Eligible Capital = Initial Capital + Additional Balance (if policy enabled) + Monthly Contributions (if policy enabled)
   * Excludes monthly contribution by default.
   */
  public calculatePartnerEligibleCapital(partnerId: string): {
    eligibleCapital: number;
    initialCapital: number;
    additionalBalance: number;
    monthlyCapital: number;
  } {
    const breakdown = this.getPartnerAccountBreakdown(partnerId);
    // User Specification: "আর পাটনার দের টোটাল জমার উপর হবে হচ্ছে % এর হিসাব।"
    // Monthly contributions / Extra balance deductions are strictly "শুধু দেখার জন্য" (never inflate Share % or deposits)
    const totalDeposited = Math.max(0, breakdown.totalExternalDeposits - breakdown.totalWithdrawals);
    const eligibleCapital = totalDeposited;

    return {
      eligibleCapital,
      initialCapital: breakdown.currentInitialDeposit,
      additionalBalance: breakdown.currentAdditionalBalance,
      monthlyCapital: breakdown.totalMonthlyContributionsPaid,
    };
  }

  public calculateAutomaticSharePercentages(
    triggerEvent?: 'DEPOSIT' | 'WITHDRAWAL' | 'NEW_PARTNER' | 'POLICY_UPDATE' | 'MANUAL_RECALC',
    reasonBn?: string,
    options?: { skipSnapshot?: boolean; skipEmit?: boolean }
  ): PartnerShareCalculation[] {
    const dedupedPartners = deduplicatePartnerList(
      partnerService.getAllPartners(),
      partnerService.getAllInvestments()
    ).partners;
    const activePartners = dedupedPartners.filter((p) => p.status === 'ACTIVE');
    const hasInactivePartners = dedupedPartners.length > activePartners.length;
    const partnerCapitals = activePartners.map((p) => {
      const cap = this.calculatePartnerEligibleCapital(p.id);
      return {
        partner: p,
        ...cap,
      };
    });

    const totalSocietyEligibleCapital = partnerCapitals.reduce((sum, item) => sum + item.eligibleCapital, 0);
    const activeCountWithCapital = partnerCapitals.filter((item) => item.eligibleCapital > 0).length;
    const today = new Date().toISOString().split('T')[0];

    let anyPartnerShareUpdated = false;
    const results: PartnerShareCalculation[] = partnerCapitals.map((item) => {
      let sharePercent = 0;
      if (totalSocietyEligibleCapital > 0 && item.eligibleCapital > 0) {
        sharePercent = Math.round((item.eligibleCapital / totalSocietyEligibleCapital) * 10000) / 100;
      }

      const denomLabel = hasInactivePartners ? 'সক্রিয় অংশীদারদের নিট জমা' : 'সর্বমোট নিট জমা';
      const formulaTextBn = totalSocietyEligibleCapital > 0
        ? `(নিট জমা: ৳ ${item.eligibleCapital.toLocaleString()} ÷ ${denomLabel}: ৳ ${totalSocietyEligibleCapital.toLocaleString()}) × ১০০ = ${sharePercent.toFixed(2)}%`
        : 'তহবিলে মূলধন জমা না থাকায় শেয়ার ০.০০%';

      // Only update partner sharePercent on explicit recalculation trigger events (never mutate during render)
      if (
        triggerEvent &&
        (Math.abs((item.partner.sharePercent ?? 0) - sharePercent) > 0.005 ||
          Math.abs((item.partner.agreedProfitSharePercent ?? 0) - sharePercent) > 0.005)
      ) {
        item.partner.sharePercent = sharePercent;
        item.partner.agreedProfitSharePercent = sharePercent;
        anyPartnerShareUpdated = true;
      }

      return {
        partnerId: item.partner.id,
        partnerName: item.partner.partnerName,
        partnerCode: item.partner.partnerCode,
        designationTitle: item.partner.designationTitle || (item.partner.designation as string),
        shareEligibleCapital: item.eligibleCapital,
        initialCapitalComponent: item.initialCapital,
        additionalBalanceComponent: item.additionalBalance,
        monthlyContributionComponent: item.monthlyCapital,
        monthlyContributionIncluded: false,
        totalSocietyEligibleCapital,
        calculatedSharePercent: sharePercent,
        formulaTextBn,
        rank: 1, // Will be set after sort
        totalActivePartnersWithCapital: activeCountWithCapital,
        asOfDate: today,
      };
    });

    if (anyPartnerShareUpdated) {
      partnerService.persistPartners(Boolean(options?.skipEmit));
    }

    // Rank descending by eligible capital
    results.sort((a, b) => b.shareEligibleCapital - a.shareEligibleCapital);
    results.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    // Record Snapshots ONLY when an explicit triggerEvent occurs and snapshots aren't suppressed
    if (triggerEvent && !options?.skipSnapshot) {
      let snapshotAdded = false;
      results.forEach((r) => {
        const lastSnap = this.shareSnapshots.find((s) => s.partnerId === r.partnerId);
        if (
          !lastSnap ||
          Math.abs(lastSnap.sharePercent - r.calculatedSharePercent) > 0.01 ||
          Math.abs(lastSnap.eligibleCapital - r.shareEligibleCapital) > 0.5
        ) {
          const newSnap: SharePercentageHistorySnapshot = {
            id: `SNAP-${r.partnerId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            partnerId: r.partnerId,
            effectiveDate: today,
            sharePercent: r.calculatedSharePercent,
            eligibleCapital: r.shareEligibleCapital,
            totalCapital: totalSocietyEligibleCapital,
            triggerEvent,
            reasonBn: reasonBn || 'স্বয়ংক্রিয় মূলধনভিত্তিক শেয়ার শতকরা হার হালনাগাদ',
            timestamp: new Date().toISOString(),
          };
          this.shareSnapshots.unshift(newSnap);
          snapshotAdded = true;
        }
      });
      if (snapshotAdded) {
        if (this.shareSnapshots.length > 200) {
          this.shareSnapshots = this.shareSnapshots.slice(0, 200);
        }
        this.saveShareSnapshots(Boolean(options?.skipEmit));
      }
    }

    return results;
  }

  public getPartnerShareCalculation(partnerId: string): PartnerShareCalculation {
    const all = this.calculateAutomaticSharePercentages();
    const found = all.find((r) => r.partnerId === partnerId);
    if (found) return found;

    const partner = partnerService.getPartnerById(partnerId);
    return {
      partnerId,
      partnerName: partner?.partnerName || 'Unknown',
      partnerCode: partner?.partnerCode || partnerId,
      designationTitle: partner?.designationTitle || (partner?.designation as string) || 'অংশীদার',
      shareEligibleCapital: 0,
      initialCapitalComponent: 0,
      additionalBalanceComponent: 0,
      monthlyContributionComponent: 0,
      monthlyContributionIncluded: false,
      totalSocietyEligibleCapital: 0,
      calculatedSharePercent: 0,
      formulaTextBn: 'মূলধন জমা রেকর্ড করা হয়নি',
      rank: all.length + 1,
      totalActivePartnersWithCapital: all.filter((a) => a.shareEligibleCapital > 0).length,
      asOfDate: new Date().toISOString().split('T')[0],
    };
  }

  public getAllPartnersShareCalculations(): PartnerShareCalculation[] {
    return this.calculateAutomaticSharePercentages();
  }

  public getShareHistorySnapshots(partnerId: string): SharePercentageHistorySnapshot[] {
    const partner = partnerService.getPartnerById(partnerId);
    const allPartners = partnerService.getAllPartners().filter((p) => p.status === 'ACTIVE');

    // Collect every real capital deposit and approved withdrawal for this partner
    type CapitalEvent = {
      id: string;
      date: string;
      sortTime: string;
      kind: 'DEPOSIT' | 'WITHDRAWAL';
      amount: number;
      reasonBn: string;
    };

    const partnerInvestments = partnerService
      .getInvestmentsByPartner(partnerId)
      .filter((i) => i.approvalStatus === 'APPROVED');

    const partnerWithdrawals = partnerService
      .getWithdrawalsByPartner(partnerId)
      .filter((w) => w.status === 'APPROVED');

    const events: CapitalEvent[] = [
      ...partnerInvestments.map((inv) => ({
        id: `EVT-${inv.id}`,
        date: inv.date,
        sortTime: inv.createdAt || inv.approvedAt || `${inv.date}T00:00:00.000Z`,
        kind: 'DEPOSIT' as const,
        amount: inv.amount,
        reasonBn: inv.purpose
          ? `মূলধন জমা: ৳ ${inv.amount.toLocaleString()} (${inv.purpose})`
          : `মূলধন জমা: ৳ ${inv.amount.toLocaleString()}`,
      })),
      ...partnerWithdrawals.map((w) => ({
        id: `EVT-${w.id}`,
        date: w.approvedAt ? w.approvedAt.split('T')[0] : w.date,
        sortTime: w.approvedAt || `${w.date}T23:59:59.000Z`,
        kind: 'WITHDRAWAL' as const,
        amount: w.requestedAmount,
        reasonBn: w.reason
          ? `মূলধন উত্তোলন: ৳ ${w.requestedAmount.toLocaleString()} (${w.reason})`
          : `মূলধন উত্তোলন: ৳ ${w.requestedAmount.toLocaleString()}`,
      })),
    ];

    // Monthly contributions are strictly internal display-only and never count toward Share % history snapshots.

    if (events.length === 0) {
      const calc = this.getPartnerShareCalculation(partnerId);
      return [
        {
          id: `SNAP-${partnerId}-INIT`,
          partnerId,
          effectiveDate: partner?.joinedDate || new Date().toISOString().split('T')[0],
          sharePercent: calc.calculatedSharePercent,
          eligibleCapital: calc.shareEligibleCapital,
          transactionAmount: 0,
          totalCapital: calc.totalSocietyEligibleCapital,
          triggerEvent: 'NEW_PARTNER',
          reasonBn: 'প্রারম্ভিক অংশীদার নিবন্ধন (এখনো কোনো মূলধন জমা হয়নি)',
          timestamp: new Date().toISOString(),
        },
      ];
    }

    events.sort((a, b) => {
      const dCmp = a.date.localeCompare(b.date);
      if (dCmp !== 0) return dCmp;
      return a.sortTime.localeCompare(b.sortTime);
    });

    // Helper to compute other partners' net eligible capital up to a given date
    const getOtherPartnersCapitalAsOf = (asOfDate: string): number => {
      let otherSum = 0;
      for (const op of allPartners) {
        if (op.id === partnerId) continue;
        const opInvs = partnerService
          .getInvestmentsByPartner(op.id)
          .filter((i) => i.approvalStatus === 'APPROVED' && i.date <= asOfDate)
          .reduce((s, i) => s + i.amount, 0);
        const opWths = partnerService
          .getWithdrawalsByPartner(op.id)
          .filter((w) => w.status === 'APPROVED' && (w.approvedAt ? w.approvedAt.split('T')[0] : w.date) <= asOfDate)
          .reduce((s, w) => s + w.requestedAmount, 0);
        otherSum += Math.max(0, opInvs - opWths);
      }
      return otherSum;
    };

    let runningCapital = 0;
    const chronologicalSnapshots: SharePercentageHistorySnapshot[] = events.map((evt) => {
      if (evt.kind === 'DEPOSIT') {
        runningCapital += evt.amount;
      } else {
        runningCapital = Math.max(0, runningCapital - evt.amount);
      }

      const otherCap = getOtherPartnersCapitalAsOf(evt.date);
      const totalAtDate = runningCapital + otherCap;
      const sharePct =
        totalAtDate > 0 && runningCapital > 0
          ? Math.round((runningCapital / totalAtDate) * 10000) / 100
          : 0;

      return {
        id: evt.id,
        partnerId,
        effectiveDate: evt.date,
        sharePercent: sharePct,
        eligibleCapital: runningCapital,
        transactionAmount: evt.kind === 'DEPOSIT' ? evt.amount : -evt.amount,
        totalCapital: totalAtDate,
        triggerEvent: evt.kind,
        reasonBn: evt.reasonBn,
        timestamp: evt.sortTime,
      };
    });

    return chronologicalSnapshots.reverse();
  }

  // --- SETTINGS MANAGEMENT ---
  private loadSettings(): PartnerFinancialSettings {
    try {
      const data = localStorage.getItem(STORAGE_SETTINGS);
      if (data) {
        return {
          ...DEFAULT_SETTINGS,
          ...JSON.parse(data),
          monthlyContributionShareEligible: false,
        };
      }
    } catch {}
    return { ...DEFAULT_SETTINGS, monthlyContributionShareEligible: false };
  }

  public getFinancialSettings(): PartnerFinancialSettings {
    return { ...this.settings, monthlyContributionShareEligible: false };
  }

  public updateFinancialSettings(
    newSettings: Partial<PartnerFinancialSettings>,
    actor: string,
    reason: string
  ): { success: boolean; message: string; settings: PartnerFinancialSettings } {
    const prev = { ...this.settings };
    this.settings = {
      ...this.settings,
      ...newSettings,
      monthlyContributionShareEligible: false,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };

    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(this.settings));
      emitLocalStorageMutation(STORAGE_SETTINGS);
    } catch {}

    // Record History (Preserves historical settings without altering old transactions)
    const historyItem: PartnerFinancialSettingsHistory = {
      id: `SETHIST-${Date.now()}`,
      effectiveDate: newSettings.initialDepositEffectiveDate || new Date().toISOString().split('T')[0],
      initialDepositTarget: this.settings.initialDepositTarget,
      monthlyContributionAmount: this.settings.monthlyContributionAmount,
      monthlyContributionDueDay: this.settings.monthlyContributionDueDay,
      changedBy: actor,
      reason: reason || 'সমিতির পরিচালনা পর্ষদ কর্তৃক আর্থিক নীতি আপডেট',
      timestamp: new Date().toISOString(),
    };
    this.settingsHistory.unshift(historyItem);
    try {
      localStorage.setItem(STORAGE_SETTINGS_HISTORY, JSON.stringify(this.settingsHistory));
      emitLocalStorageMutation(STORAGE_SETTINGS_HISTORY);
    } catch {}

    return {
      success: true,
      message: 'অংশীদার আর্থিক নীতিমালা সফলভাবে হালনাগাদ করা হয়েছে।',
      settings: this.settings,
    };
  }

  private loadSettingsHistory(): PartnerFinancialSettingsHistory[] {
    try {
      const data = localStorage.getItem(STORAGE_SETTINGS_HISTORY);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  }

  public getSettingsHistory(): PartnerFinancialSettingsHistory[] {
    return [...this.settingsHistory];
  }

  // --- CUSTOM DESIGNATIONS ---
  private loadCustomDesignations(): CustomDesignation[] {
    try {
      const data = localStorage.getItem(STORAGE_CUSTOM_DESIGNATIONS);
      if (data) return JSON.parse(data);
    } catch {}
    return [...DEFAULT_DESIGNATIONS];
  }

  public getCustomDesignations(): CustomDesignation[] {
    return [...this.customDesignations];
  }

  public addCustomDesignation(titleBn: string, titleEn?: string, description?: string): { success: boolean; message: string; designation?: CustomDesignation } {
    const clean = titleBn.trim();
    if (!clean) return { success: false, message: 'পদবির নাম প্রদান করুন।' };
    if (this.customDesignations.some((d) => d.titleBn.toLowerCase() === clean.toLowerCase())) {
      return { success: false, message: 'এই পদবিটি ইতিমধ্যেই তালিকায় রয়েছে।' };
    }

    const newDes: CustomDesignation = {
      id: `des-${Date.now()}`,
      titleBn: clean,
      titleEn: titleEn?.trim(),
      description: description?.trim(),
      isDefault: false,
      createdAt: new Date().toISOString().split('T')[0],
    };

    this.customDesignations.push(newDes);
    try {
      localStorage.setItem(STORAGE_CUSTOM_DESIGNATIONS, JSON.stringify(this.customDesignations));
      emitLocalStorageMutation(STORAGE_CUSTOM_DESIGNATIONS);
    } catch {}

    return { success: true, message: `পদবি "${clean}" সফলভাবে যুক্ত হয়েছে।`, designation: newDes };
  }

  public assignPartnerDesignation(
    partnerId: string,
    designationTitle: string,
    actor: string,
    reason?: string
  ): { success: boolean; message: string } {
    const partner = partnerService.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    const old = partner.designationTitle || (partner.designation as string);
    partner.designationTitle = designationTitle;

    if (!partner.designationHistory) partner.designationHistory = [];
    partner.designationHistory.unshift({
      id: `DH-${Date.now()}`,
      oldDesignation: old,
      newDesignation: designationTitle,
      changedBy: actor,
      changedAt: new Date().toISOString(),
      reason: reason || 'কর্তৃপক্ষ কর্তৃক পদবি পরিবর্তন',
    });

    partnerService.savePartner(partner);
    return { success: true, message: `অংশীদার ${partner.partnerName}-এর পদবি "${designationTitle}" সফলভাবে নির্ধারিত হয়েছে।` };
  }

  // --- MONTHLY CONTRIBUTIONS STORAGE ---
  private loadMonthlyContributions(): MonthlyContributionRecord[] {
    try {
      const data = localStorage.getItem(STORAGE_MONTHLY_CONTRIBUTIONS);
      if (data) return JSON.parse(data);
    } catch {}
    return [];
  }

  private saveMonthlyContributions() {
    persistLedgerJsonLocalAndIdb(STORAGE_MONTHLY_CONTRIBUTIONS, this.monthlyContributions);
  }

  // Helper to format month key like "2026-07" to "জুলাই ২০২৬" or "July 2026"
  public formatMonthKeyToBn(monthKey: string): string {
    const parts = monthKey.split('-');
    if (parts.length !== 2) return monthKey;
    const [year, month] = parts;
    const name = MONTH_NAMES_BN[month] || month;
    return `${name} ${year}`;
  }

  public formatMonthKey(monthKey: string, lang: 'bn' | 'en' = 'bn'): string {
    const parts = monthKey.split('-');
    if (parts.length !== 2) return monthKey;
    const [year, month] = parts;
    const name = (lang === 'bn' ? MONTH_NAMES_BN[month] : MONTH_NAMES_EN[month]) || month;
    return `${name} ${year}`;
  }

  private getChronologicalPartnerTotals(partnerId: string): {
    target: number;
    runningInitial: number;
    totalAdditionalDeposited: number;
    totalWithdrawals: number;
    maxAdditionalForMonthly: number;
  } {
    const partner = partnerService.getPartnerById(partnerId);
    const target = partner?.initialDepositAmount || this.settings.initialDepositTarget || 10000;
    if (!partner) {
      return {
        target,
        runningInitial: 0,
        totalAdditionalDeposited: 0,
        totalWithdrawals: 0,
        maxAdditionalForMonthly: 0,
      };
    }

    const investments = partnerService
      .getInvestmentsByPartner(partner.id)
      .filter((i) => i.approvalStatus === 'APPROVED')
      .sort(compareInvestmentsChronological);

    let runningInitial = 0;
    let totalAdditionalDeposited = 0;
    for (const inv of investments) {
      const needed = Math.max(0, target - runningInitial);
      const toInit = Math.min(inv.amount, needed);
      const toAdd = Math.max(0, inv.amount - toInit);
      runningInitial += toInit;
      totalAdditionalDeposited += toAdd;
    }

    const totalWithdrawals = partnerService
      .getWithdrawalsByPartner(partner.id)
      .filter((w) => w.status === 'APPROVED')
      .reduce((sum, w) => sum + w.requestedAmount, 0);

    const maxAdditionalForMonthly =
      runningInitial >= target ? Math.max(0, totalAdditionalDeposited - totalWithdrawals) : 0;

    return {
      target,
      runningInitial,
      totalAdditionalDeposited,
      totalWithdrawals,
      maxAdditionalForMonthly,
    };
  }

  private syncPartnerMonthlyScheduleInMemory(partner: PartnerRecord): boolean {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const joined = partner.joinedDate || '2026-06-01';
    const joinedParts = joined.split('-');
    const parsedYear = parseInt(joinedParts[0], 10);
    const parsedMonth = parseInt(joinedParts[1], 10);
    const joinedYear = Number.isFinite(parsedYear) ? Math.max(2020, Math.min(currentYear + 1, parsedYear)) : 2026;
    const joinedMonth = Number.isFinite(parsedMonth) ? Math.max(1, Math.min(12, parsedMonth)) : 6;

    // Start month calculation:
    // If NEXT_MONTH: starts month after admission
    let startYear = joinedYear;
    let startMonth = joinedMonth;
    if (this.settings.monthlyContributionStartPolicy === 'NEXT_MONTH') {
      startMonth += 1;
      if (startMonth > 12) {
        startMonth = 1;
        startYear += 1;
      }
    }

    let iterYear = startYear;
    let iterMonth = startMonth;
    let addedNewRecord = false;
    let safetySteps = 0;

    const partnerAliases = partnerService.getPartnerAliasSet(partner.id);
    while (
      safetySteps < 240 &&
      (iterYear < currentYear || (iterYear === currentYear && iterMonth <= currentMonth))
    ) {
      safetySteps++;
      const monthKey = `${iterYear}-${String(iterMonth).padStart(2, '0')}`;
      const existing = this.monthlyContributions.find(
        (m) =>
          (m.partnerId === partner.id || partnerAliases.has(String(m.partnerId || '').trim())) &&
          m.monthKey === monthKey
      );

      if (!existing) {
        const dueDay = this.settings.monthlyContributionDueDay || 10;
        const dueDate = `${monthKey}-${String(dueDay).padStart(2, '0')}`;
        const defaultAmt = this.settings.monthlyContributionAmount || 2500;
        const newRecord: MonthlyContributionRecord = {
          id: `MC-${partner.id}-${monthKey}`,
          partnerId: partner.id,
          partnerName: partner.partnerName,
          monthKey,
          monthLabelBn: this.formatMonthKeyToBn(monthKey),
          dueDate,
          targetAmount: defaultAmt,
          paidAmount: 0,
          outstandingAmount: defaultAmt,
          status: 'UNPAID',
          createdAt: new Date().toISOString(),
        } as MonthlyContributionRecord;
        this.monthlyContributions.push(newRecord);
        addedNewRecord = true;
      } else {
        if (existing.partnerId !== partner.id) {
          existing.partnerId = partner.id;
          addedNewRecord = true;
        }
        if (existing.partnerName !== partner.partnerName) {
          existing.partnerName = partner.partnerName;
          addedNewRecord = true;
        }
        const safeTarget = Number(existing.targetAmount) || this.settings.monthlyContributionAmount || 2500;
        const safePaid = Math.max(0, Number(existing.paidAmount) || 0);
        const safeOut = Math.max(0, safeTarget - safePaid);
        if (
          !Number.isFinite(Number(existing.targetAmount)) ||
          !Number.isFinite(Number(existing.outstandingAmount)) ||
          existing.outstandingAmount !== safeOut
        ) {
          existing.targetAmount = safeTarget;
          existing.paidAmount = safePaid;
          existing.outstandingAmount = safeOut;
          addedNewRecord = true;
        }
      }

      iterMonth += 1;
      if (iterMonth > 12) {
        iterMonth = 1;
        iterYear += 1;
      }
    }

    return addedNewRecord;
  }

  // Generate / Synchronize monthly contribution schedule for a partner
  public ensureMonthlySchedule(partnerId: string): MonthlyContributionRecord[] {
    const partner = partnerService.getPartnerById(partnerId);
    if (!partner) return [];

    const addedNewRecord = this.syncPartnerMonthlyScheduleInMemory(partner);
    if (addedNewRecord && this.isAdminMutatingContext()) {
      persistLedgerJsonLocalAndIdb(STORAGE_MONTHLY_CONTRIBUTIONS, this.monthlyContributions, { skipEmit: true });
    }
    return this.monthlyContributions.filter((m) => m.partnerId === partner.id);
  }

  private normalizeScheduleAgainstWaterfall(
    partnerId: string,
    rawList: MonthlyContributionRecord[]
  ): MonthlyContributionRecord[] {
    const sorted = [...rawList].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    const { maxAdditionalForMonthly } = this.getChronologicalPartnerTotals(partnerId);
    const paidSum = sorted.reduce((s, m) => s + (Number(m.paidAmount) || 0), 0);
    const hasInvalidPaid = paidSum > maxAdditionalForMonthly || sorted.some((m) => (m.paidAmount > 0 && m.paymentSource !== 'ADDITIONAL_BALANCE') || (m.paidAmount === 0 && m.status !== 'UNPAID' && m.status !== 'NOT_DUE'));

    if (!hasInvalidPaid) return sorted;

    // Non-destructively enforce strict waterfall cap on returned view (oldest paid preserved up to cap, excess rolled back)
    let remainingBudget = maxAdditionalForMonthly;
    return sorted.map((m) => {
      const targetAmt = Number(m.targetAmount) || 0;
      const rawPaid = Number(m.paidAmount) || 0;
      const allowedPaid = maxAdditionalForMonthly <= 0 ? 0 : Math.min(rawPaid, remainingBudget);
      remainingBudget = Math.max(0, remainingBudget - allowedPaid);
      const nextOut = Math.max(0, targetAmt - allowedPaid);
      const nextStatus: MonthlyContributionStatus =
        allowedPaid <= 0 ? 'UNPAID' : nextOut <= 0 ? 'PAID' : 'PARTIALLY_PAID';
      return {
        ...m,
        paidAmount: allowedPaid,
        outstandingAmount: nextOut,
        status: nextStatus,
        paymentSource: allowedPaid > 0 ? 'ADDITIONAL_BALANCE' : undefined,
        paidDate: allowedPaid > 0 ? m.paidDate : undefined,
        receiptNumber: undefined,
        transactionId: allowedPaid > 0 ? m.transactionId : undefined,
      };
    });
  }

  // Get monthly contributions for a partner
  public getMonthlyContributions(partnerId: string): MonthlyContributionRecord[] {
    const partner = partnerService.getPartnerById(partnerId);
    if (!partner) return [];
    const list = this.ensureMonthlySchedule(partner.id);
    const raw = list
      .filter(
        (m) =>
          m.partnerId === partner.id &&
          !(m.partnerName === 'সাব্বির আহমেদ' && partner.partnerName !== 'সাব্বির আহমেদ')
      )
      .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
    return this.normalizeScheduleAgainstWaterfall(partner.id, raw);
  }

  // Get all monthly contributions across all active/existing partners (excludes orphaned deleted/demo records)
  public getAllMonthlyContributions(): MonthlyContributionRecord[] {
    const allPartners = partnerService.getAllPartners();
    const partnerMap = new Map(allPartners.map((p) => [p.id, p]));
    const normalizedByPartner: MonthlyContributionRecord[] = [];
    for (const p of allPartners) {
      if (p.status === 'ACTIVE') {
        normalizedByPartner.push(...this.getMonthlyContributions(p.id));
      } else {
        const raw = this.monthlyContributions.filter(
          (m) => m.partnerId === p.id && !(m.partnerName === 'সাব্বির আহমেদ' && p.partnerName !== 'সাব্বির আহমেদ')
        );
        if (raw.length > 0) {
          normalizedByPartner.push(
            ...this.normalizeScheduleAgainstWaterfall(p.id, raw).map((m) =>
              m.partnerName !== p.partnerName ? { ...m, partnerName: p.partnerName } : m
            )
          );
        }
      }
    }
    return normalizedByPartner
      .filter((m) => partnerMap.has(m.partnerId))
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }

  // --- THREE ACCOUNTS & BREAKDOWN CALCULATION ---
  public getPartnerAccountBreakdown(partnerId: string): PartnerAccountBreakdown {
    const partner = partnerService.getPartnerById(partnerId);
    const target = partner?.initialDepositAmount || this.settings.initialDepositTarget || 10000;

    if (!partner) {
      return {
        partnerId,
        partnerName: 'Unknown',
        partnerCode: 'PTR-00',
        admissionDate: '2026-01-01',
        initialDepositTarget: target,
        currentInitialDeposit: 0,
        remainingInitialDeposit: target,
        initialDepositStatus: 'PENDING',
        totalAdditionalDeposits: 0,
        currentAdditionalBalance: 0,
        totalMonthlyDeductions: 0,
        totalWithdrawals: 0,
        totalMonthlyContributionsDue: 0,
        totalMonthlyContributionsPaid: 0,
        totalMonthlyContributionsOutstanding: 0,
        directMonthlyDeposits: 0,
        unpaidMonthsCount: 0,
        paidMonthsCount: 0,
        totalExternalDeposits: 0,
        currentTotalFinancialBalance: 0,
      };
    }

    // 1. Always compute chronological Initial vs Additional directly from approved investments
    // (never blindly trust stale stored allocatedToInitial/allocatedToAdditional!)
    const {
      runningInitial,
      totalAdditionalDeposited,
      totalWithdrawals,
      maxAdditionalForMonthly,
    } = this.getChronologicalPartnerTotals(partner.id);

    const excessWthFromInitial = Math.max(0, totalWithdrawals - totalAdditionalDeposited);
    const netCurrentInitial = Math.max(0, runningInitial - excessWthFromInitial);
    const remainingInitial = Math.max(0, target - netCurrentInitial);
    const isInitialCompleted = runningInitial >= target;
    const initialStatus: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING' =
      netCurrentInitial >= target ? 'COMPLETED' : netCurrentInitial > 0 ? 'IN_PROGRESS' : 'PENDING';

    // 2. Monthly Contributions Schedule & Deductions (waterfall-normalized & strictly guarded)
    const schedule = this.getMonthlyContributions(partner.id);
    const totalDue = schedule.reduce((sum, m) => sum + m.targetAmount, 0);
    const totalPaid = schedule.reduce((sum, m) => sum + m.paidAmount, 0);
    const totalOutstanding = schedule.reduce((sum, m) => sum + m.outstandingAmount, 0);
    const unpaidCount = schedule.filter((m) => m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID').length;

    // Strictly enforce: when Initial < target, Additional Balance = 0 and Monthly Paid = 0
    const effectiveTotalAdditional = isInitialCompleted ? totalAdditionalDeposited : 0;
    const monthlyDeductions = isInitialCompleted ? Math.min(totalPaid, maxAdditionalForMonthly) : 0;
    const currentAdditionalBalance = isInitialCompleted
      ? Math.max(0, effectiveTotalAdditional - monthlyDeductions - totalWithdrawals)
      : 0;

    // All monthly contributions are settled solely from Additional Balance (no separate direct monthly bucket)
    const directMonthlyDeposits = 0;

    // Strict Rule: Total External Deposits = Gross Approved Partner Deposits into Main Cash
    // Monthly contribution adjustments must NEVER inflate totalExternalDeposits or Share %
    const totalExternalDeposits = runningInitial + totalAdditionalDeposited;

    // Strict Rule: Current Total Financial Balance = Net Initial Deposit + Current Additional Balance
    const currentTotalFinancialBalance = netCurrentInitial + currentAdditionalBalance;

    return {
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      admissionDate: partner.joinedDate,
      initialDepositTarget: target,
      currentInitialDeposit: netCurrentInitial,
      remainingInitialDeposit: remainingInitial,
      initialDepositStatus: initialStatus,
      totalAdditionalDeposits: effectiveTotalAdditional,
      currentAdditionalBalance,
      totalMonthlyDeductions: monthlyDeductions,
      totalWithdrawals,
      totalMonthlyContributionsDue: totalDue,
      totalMonthlyContributionsPaid: isInitialCompleted ? totalPaid : 0,
      totalMonthlyContributionsOutstanding: isInitialCompleted ? totalOutstanding : totalDue,
      directMonthlyDeposits,
      unpaidMonthsCount: isInitialCompleted ? unpaidCount : schedule.length,
      paidMonthsCount: isInitialCompleted ? schedule.filter((m) => m.status === 'PAID').length : 0,
      totalExternalDeposits,
      currentTotalFinancialBalance,
    };
  }

  // --- AUTOMATIC DEPOSIT ALLOCATION ENGINE ---
  /**
   * Reliable Atomic Deposit Allocation:
   * STEP 1: Check remaining Initial Deposit Target.
   * STEP 2: Allocate required amount toward Initial Deposit.
   * STEP 3: If any amount remains, allocate surplus to Additional Balance.
   * STEP 4: Update balances atomically.
   * STEP 5: Generate transaction details & receipt.
   */
  public allocateAndRecordDeposit(params: {
    partnerId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    depositDate?: string;
    transactionReference?: string;
    receiptNumber?: string;
    purpose?: string;
    actor: string;
    notes?: string;
  }): {
    success: boolean;
    message: string;
    result?: DepositAllocationResult;
    receipt?: OfficialReceipt;
    transaction?: TransactionRecord;
  } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    if (params.amount <= 0) {
      return { success: false, message: 'জমার পরিমাণ ০ টাকার বেশি হতে হবে।' };
    }

    const customReceiptNo = normalizeReceiptAscii(params.receiptNumber);
    if (customReceiptNo && this.isPartnerReceiptNumberUsed(customReceiptNo)) {
      return {
        success: false,
        message: `রসিদ নম্বর "${customReceiptNo}" ইতিমধ্যেই অন্য একটি পার্টনার রসিদে ব্যবহৃত হয়েছে। খালি রাখলে সিস্টেম স্বয়ংক্রিয় পরবর্তী নম্বর বসাবে।`,
      };
    }

    // IDEMPOTENCY / DUPLICATE PREVENTION (Rule & Test E)
    if (params.transactionReference && params.transactionReference.trim()) {
      const cleanRef = params.transactionReference.trim().toLowerCase();
      const existingInv = partnerService.getAllInvestments().find(
        (inv) =>
          inv &&
          inv.approvalStatus !== 'REJECTED' &&
          inv.transactionReference &&
          inv.transactionReference.trim().toLowerCase() === cleanRef
      );
      if (existingInv) {
        return {
          success: false,
          message: `Duplicate transaction rejected: এই ট্রানজেকশন রেফারেন্স (${params.transactionReference}) ইতিপূর্বেই সিস্টেমে গৃহীত হয়েছে। ডুপ্লিকেট ডিপোজিট বাতিল করা হয়েছে।`,
        };
      }
      const existingReq = partnerService.getAllPartnerPaymentRequests().find(
        (req) => req.transactionReference && req.transactionReference.trim().toLowerCase() === cleanRef && req.status === 'APPROVED'
      );
      if (existingReq) {
        return {
          success: false,
          message: `Duplicate transaction rejected: এই ট্রানজেকশন রেফারেন্স (${params.transactionReference}) ইতিপূর্বেই অনুমোদিত রিকোয়েস্টে ব্যবহৃত হয়েছে।`,
        };
      }
    }

    const currentBreakdown = this.getPartnerAccountBreakdown(partner.id);
    const target = currentBreakdown.initialDepositTarget;
    const remainingInitial = currentBreakdown.remainingInitialDeposit;

    // STEP 1 & 2: Calculate allocations
    const allocatedToInitial = Math.min(params.amount, remainingInitial);
    // STEP 3: Surplus goes to Additional Balance
    const allocatedToAdditional = params.amount - allocatedToInitial;

    const newInitial = currentBreakdown.currentInitialDeposit + allocatedToInitial;
    const newAdditional = currentBreakdown.currentAdditionalBalance + allocatedToAdditional;
    const isTargetMet = newInitial >= target;

    const now = new Date();
    const effectiveDate = params.depositDate && params.depositDate.trim()
      ? params.depositDate.trim()
      : now.toISOString().split('T')[0];
    const cleanRef = params.transactionReference?.trim() || undefined;

    const depositLockKey = `ALLOC|${partner.id}|${params.amount}|${params.paymentMethod}|${effectiveDate}|${cleanRef?.toLowerCase() || ''}`;
    const lastDepTs = this.recentDepositLocks.get(depositLockKey);
    if (lastDepTs && Date.now() - lastDepTs < 8000) {
      return {
        success: false,
        message: 'একই ডিপোজিট ইতিমধ্যেই প্রক্রিয়াকরণ হয়েছে। ডুপ্লিকেট এন্ট্রি এড়াতে অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন।',
      };
    }
    this.recentDepositLocks.set(depositLockKey, Date.now());

    const depSuffix = `${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const rcpNo = customReceiptNo || this.getNextPartnerReceiptNumber();
    unretirePartnerReceiptNumber(rcpNo);
    const trxId = `TRX-PTR-DEP-${depSuffix}`;
    const acceptTimeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const prevExternalTotal = currentBreakdown.totalExternalDeposits;
    const nextExternalTotal = prevExternalTotal + params.amount;

    // Initial breakdown description
    let breakdownText =
      allocatedToAdditional > 0
        ? `প্রাথমিক জমার লক্ষ্য পূরণ: ৳ ${allocatedToInitial.toLocaleString()}, অতিরিক্ত ব্যালেন্সে জমা: ৳ ${allocatedToAdditional.toLocaleString()}`
        : `প্রাথমিক জমার কিস্তি: ৳ ${allocatedToInitial.toLocaleString()}`;

    // Record through partnerService
    const invRes = partnerService.recordInvestment({
      partnerId: partner.id,
      amount: params.amount,
      paymentMethod: params.paymentMethod,
      date: effectiveDate,
      createdAt: now.toISOString(),
      previousDeposit: prevExternalTotal,
      totalDepositAfter: nextExternalTotal,
      transactionReference: cleanRef,
      transactionId: trxId,
      receiptNumber: rcpNo,
      purpose: params.purpose || (isTargetMet ? 'প্রাথমিক লক্ষ্য পূরণ ও অতিরিক্ত জমা' : 'প্রাথমিক মূলধন জমা কিস্তি'),
      actor: params.actor,
      notes: `${breakdownText}. ${params.notes || ''}`.trim(),
    });

    if (!invRes.success || !invRes.investment) {
      return { success: false, message: invRes.message };
    }

    // Attach exact allocation breakdown to the investment record and persist
    invRes.investment.allocatedToInitial = allocatedToInitial;
    invRes.investment.allocatedToAdditional = allocatedToAdditional;
    invRes.investment.allocationNote = breakdownText;
    invRes.investment.generatedReceiptNumber = rcpNo;
    invRes.investment.postedTransactionId = trxId;
    invRes.investment.previousDeposit = prevExternalTotal;
    invRes.investment.totalDepositAfter = nextExternalTotal;
    partnerService.persistInvestments();

    // STEP 4: Update partner record properties
    partner.actualInitialDeposit = newInitial;
    partner.additionalBalance = newAdditional;
    partner.initialDepositStatus = isTargetMet ? 'PAID' : 'DUE';
    partner.equityCapital = newInitial + newAdditional;
    partner.lastTransactionDate = effectiveDate;
    partnerService.savePartner(partner);

    // STEP 5: Auto-deduct due monthly contributions from Additional Balance
    let totalMonthlyDeducted = 0;
    const deductedMonthsList: string[] = [];
    if (this.settings.autoDeductFromAdditionalBalance && allocatedToAdditional > 0) {
      const schedule = this.getMonthlyContributions(partner.id);
      for (const m of schedule) {
        if (m.status === 'UNPAID' || m.status === 'PARTIALLY_PAID') {
          const liveBreakdown = this.getPartnerAccountBreakdown(partner.id);
          if (liveBreakdown.currentAdditionalBalance > 0) {
            const deductRes = this.processMonthlyContributionDeduction(partner.id, m.monthKey, params.actor);
            if (deductRes.success && deductRes.record) {
              totalMonthlyDeducted += deductRes.record.paidAmount;
              deductedMonthsList.push(m.monthLabelBn);
            }
          }
        }
      }
    }

    // Fetch updated breakdown after auto monthly deductions
    const finalBreakdown = this.getPartnerAccountBreakdown(partner.id);

    if (totalMonthlyDeducted > 0) {
      breakdownText += ` [বকেয়া মাসিক চাঁদা সমন্বয়: ৳ ${totalMonthlyDeducted.toLocaleString()} (${deductedMonthsList.join(', ')}), অতিরিক্ত ব্যালেন্সে অবশিষ্ট: ৳ ${finalBreakdown.currentAdditionalBalance.toLocaleString()}]`;
      invRes.investment.allocationNote = breakdownText;
      partnerService.persistInvestments();
    }

    // Recalculate all partners' share percentage automatically upon new capital deposit
    this.calculateAutomaticSharePercentages('DEPOSIT', `অংশীদার ${partner.partnerName}-এর মূলধন জমা (৳ ${params.amount.toLocaleString()})`);

    // Sync Partner Application record if present and persist
    const app = partnerApplicationService.getAllApplications().find((a) => a.partnerId === partner.id);
    if (app) {
      app.depositedCapital = finalBreakdown.totalExternalDeposits;
      app.outstandingCommitment = Math.max(0, (app.approvedTotalInvestment || 0) - app.depositedCapital);
      partnerApplicationService.persistApplications();
    }

    const allocationResult: DepositAllocationResult = {
      totalDepositAmount: params.amount,
      allocatedToInitial,
      allocatedToAdditional,
      newInitialBalance: newInitial,
      newAdditionalBalance: finalBreakdown.currentAdditionalBalance,
      isInitialTargetCompleted: isTargetMet,
      remainingInitialTarget: Math.max(0, target - newInitial),
      receiptNumber: rcpNo,
      transactionId: trxId,
      breakdownNote: breakdownText,
      monthlyDeductedAmount: totalMonthlyDeducted,
      monthlyDeductedMonths: deductedMonthsList,
    };

    const receipt: OfficialReceipt = {
      receiptNumber: rcpNo,
      transactionId: trxId,
      memberId: partner.id,
      memberName: partner.partnerName,
      memberMobile: partner.mobileNumber,
      variant: 'PARTNER',
      type: 'SAVINGS_DEPOSIT',
      amount: params.amount,
      previousDeposit: prevExternalTotal,
      totalDepositAfter: nextExternalTotal,
      paymentMethod: params.paymentMethod,
      paymentDate: effectiveDate,
      paymentTime: acceptTimeStr,
      transactionReference: cleanRef,
      receivedBy: `${params.actor} (অংশীদার তহবিল)`,
      postedStatus: 'POSTED',
      detailsNote: breakdownText,
    };

    if (!this.partnerReceipts.some((r) => String(r.receiptNumber || '').trim() === rcpNo)) {
      this.partnerReceipts.unshift(receipt);
      this.savePartnerReceipts();
    }

    if (invRes.transaction) {
      appendTransactionIfMissingLocal(invRes.transaction);
    }

    return {
      success: true,
      message: `সাফল্যের সাথে ৳ ${params.amount.toLocaleString()} জমা বণ্টন সম্পন্ন হয়েছে। (${breakdownText})`,
      result: allocationResult,
      receipt,
      transaction: invRes.transaction,
    };
  }

  // --- MONTHLY CONTRIBUTION DEDUCTION ENGINE ---
  /**
   * Deduct monthly contribution from partner's Additional Balance.
   * If sufficient: PAID.
   * If insufficient: UNPAID or PARTIALLY_PAID.
   * Never creates fictitious payments or negative balances.
   */
  public processMonthlyContributionDeduction(
    partnerId: string,
    monthKey: string,
    actor: string
  ): { success: boolean; message: string; record?: MonthlyContributionRecord } {
    const partner = partnerService.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    const breakdown = this.getPartnerAccountBreakdown(partner.id);
    if (breakdown.remainingInitialDeposit > 0) {
      return {
        success: false,
        message: `অংশীদার ${partner.partnerName}-এর প্রাথমিক জমা (৳ ${breakdown.initialDepositTarget.toLocaleString()}) এখনো পূর্ণ হয়নি (বাকি: ৳ ${breakdown.remainingInitialDeposit.toLocaleString()})। আগে প্রাথমিক জমা পূর্ণ হলে তবেই অতিরিক্ত ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয় করা যাবে।`,
      };
    }

    this.ensureMonthlySchedule(partner.id);
    const partnerAliases = partnerService.getPartnerAliasSet(partner.id);
    const record = this.monthlyContributions.find(
      (m) =>
        (m.partnerId === partner.id || partnerAliases.has(String(m.partnerId || '').trim())) &&
        m.monthKey === monthKey
    );
    if (!record) return { success: false, message: 'এই মাসের কোনো চাঁদার রেকর্ড পাওয়া যায়নি।' };

    // Normalize canonical fields before deduction
    record.partnerId = partner.id;
    record.partnerName = partner.partnerName;
    const targetAmt = Number(record.targetAmount) || this.settings.monthlyContributionAmount || 2500;
    const curPaid = Math.max(0, Number(record.paidAmount) || 0);
    const needed = Math.max(0, targetAmt - curPaid);
    record.targetAmount = targetAmt;
    record.paidAmount = curPaid;
    record.outstandingAmount = needed;

    if (record.status === 'PAID' && needed <= 0) {
      return { success: false, message: `${this.formatMonthKeyToBn(monthKey)} মাসের চাঁদা ইতিমধ্যেই পরিশোধিত।` };
    }
    if (needed <= 0) {
      record.status = 'PAID';
      this.saveMonthlyContributions();
      return { success: true, message: `${this.formatMonthKeyToBn(monthKey)} মাসের চাঁদা ইতিমধ্যেই সমন্বয় সম্পন্ন হয়েছে।`, record };
    }

    const available = Math.max(0, Number(breakdown.currentAdditionalBalance) || 0);

    if (available <= 0) {
      if (record.paidAmount === 0) {
        record.status = 'UNPAID';
      }
      this.saveMonthlyContributions();
      return {
        success: false,
        message: `অংশীদার ${partner.partnerName}-এর অতিরিক্ত ব্যালেন্স না থাকায় (ব্যালেন্স: ৳ ০) মাসিক চাঁদা কাটা হয়নি।`,
        record,
      };
    }

    const effectiveDate = new Date().toISOString().split('T')[0];
    const adjRef = `ADJ-${monthKey}`;

    if (available >= needed) {
      // Full Payment strictly from Additional Balance — NO standalone receipt issued
      record.paidAmount = curPaid + needed;
      record.outstandingAmount = 0;
      record.status = 'PAID';
      record.paidDate = effectiveDate;
      record.paymentSource = 'ADDITIONAL_BALANCE';
      record.receiptNumber = undefined;
      record.transactionId = adjRef;
      record.notes = `অতিরিক্ত ব্যালেন্স থেকে পূর্ণ কর্তন (৳ ${needed.toLocaleString()})`;

      // Also mark in legacy monthlyDeposits for matrix consistency
      if (!partner.monthlyDeposits) partner.monthlyDeposits = {};
      partner.monthlyDeposits[monthKey] = {
        status: 'PAID',
        paidDate: effectiveDate,
        receiptNo: undefined,
      };
    } else {
      // Partial Payment strictly from Additional Balance — NO standalone receipt issued
      const partial = available;
      record.paidAmount = curPaid + partial;
      record.outstandingAmount = Math.max(0, needed - partial);
      record.status = record.outstandingAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID';
      record.paidDate = effectiveDate;
      record.paymentSource = 'ADDITIONAL_BALANCE';
      record.receiptNumber = undefined;
      record.transactionId = adjRef;
      record.notes = `অতিরিক্ত ব্যালেন্স থেকে আংশিক কর্তন (৳ ${partial.toLocaleString()}), অবশিষ্ট বকেয়া: ৳ ${record.outstandingAmount.toLocaleString()}`;

      if (!partner.monthlyDeposits) partner.monthlyDeposits = {};
      partner.monthlyDeposits[monthKey] = {
        status: record.status === 'PAID' ? 'PAID' : 'MISSED',
        paidDate: effectiveDate,
        receiptNo: undefined,
      };
    }

    this.saveMonthlyContributions();
    const updatedBreakdown = this.getPartnerAccountBreakdown(partner.id);
    partner.additionalBalance = updatedBreakdown.currentAdditionalBalance;
    partner.equityCapital = updatedBreakdown.currentTotalFinancialBalance;
    partner.currentBalance = updatedBreakdown.currentTotalFinancialBalance;
    partnerService.savePartner(partner);

    return {
      success: true,
      message: `${this.formatMonthKeyToBn(monthKey)} মাসের চাঁদা অতিরিক্ত ব্যালেন্স থেকে সমন্বয় করা হয়েছে (${record.status === 'PAID' ? 'পরিশোধিত' : 'আংশিক পরিশোধিত'})।`,
      record,
    };
  }

  /**
   * Deprecated standalone monthly contribution receipt entry.
   * Policy: All partner incoming funds issue only a Partner Deposit Receipt, and monthly dues
   * deduct automatically & exclusively from Additional Balance when available.
   */
  public recordDirectMonthlyContributionPayment(params: {
    partnerId: string;
    monthKey: string;
    amount: number;
    paymentMethod: PaymentMethod;
    paymentDate?: string;
    transactionReference?: string;
    notes?: string;
    actor: string;
  }): {
    success: boolean;
    message: string;
    receipt?: OfficialReceipt;
    record?: MonthlyContributionRecord;
  } {
    const depRes = this.allocateAndRecordDeposit({
      partnerId: params.partnerId,
      amount: params.amount,
      paymentMethod: params.paymentMethod,
      depositDate: params.paymentDate,
      transactionReference: params.transactionReference,
      purpose: `${this.formatMonthKeyToBn(params.monthKey)} মাসের বকেয়া সমন্বয়ের জন্য মূলধন ডিপোজিট`,
      notes: params.notes || 'মাসিক চাঁদার আলাদা রসিদ নীতিমালার আওতায় মূলধন ডিপোজিট হিসেবে গৃহীত',
      actor: params.actor,
    });
    return {
      success: depRes.success,
      message: depRes.message,
      receipt: depRes.receipt,
    };
  }

  // Auto-sweep for all due monthly contributions across all active partners
  public processAllDueMonthlyContributions(actor: string): {
    totalProcessed: number;
    paidCount: number;
    partiallyPaidCount: number;
    unpaidCount: number;
    totalAmountDeducted: number;
  } {
    const activePartners = partnerService.getAllPartners().filter((p) => p.status === 'ACTIVE');
    let paidCount = 0;
    let partiallyPaidCount = 0;
    let unpaidCount = 0;
    let totalAmountDeducted = 0;
    let totalProcessed = 0;

    activePartners.forEach((p) => {
      const schedule = this.getMonthlyContributions(p.id);
      schedule.forEach((record) => {
        if (record.status === 'UNPAID' || record.status === 'PARTIALLY_PAID') {
          totalProcessed++;
          const prevPaid = record.paidAmount;
          const res = this.processMonthlyContributionDeduction(p.id, record.monthKey, actor);
          if (res.success && res.record) {
            const newlyPaid = res.record.paidAmount - prevPaid;
            totalAmountDeducted += newlyPaid;
            if (res.record.status === 'PAID') paidCount++;
            else if (res.record.status === 'PARTIALLY_PAID') partiallyPaidCount++;
          } else {
            unpaidCount++;
          }
        }
      });
    });

    return {
      totalProcessed,
      paidCount,
      partiallyPaidCount,
      unpaidCount,
      totalAmountDeducted,
    };
  }

  // --- WITHDRAWALS MANAGEMENT (SEPARATE ACCOUNTS) ---
  public requestWithdrawal(params: {
    partnerId: string;
    fromAccount: 'ADDITIONAL_BALANCE' | 'INITIAL_DEPOSIT';
    amount: number;
    reason: string;
    paymentMethod: PaymentMethod;
    bankAccountOrWallet?: string;
  }): { success: boolean; message: string } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    const breakdown = this.getPartnerAccountBreakdown(partner.id);

    if (params.amount <= 0) {
      return { success: false, message: 'উত্তোলনের পরিমাণ ০ টাকার বেশি হতে হবে।' };
    }

    if (params.fromAccount === 'ADDITIONAL_BALANCE') {
      if (params.amount > breakdown.currentAdditionalBalance) {
        return {
          success: false,
          message: `উত্তোলনের পরিমাণ বর্তমান অতিরিক্ত ব্যালেন্স (৳ ${breakdown.currentAdditionalBalance.toLocaleString()})-এর বেশি হতে পারবে না।`,
        };
      }
    } else {
      // Initial Deposit requires special agreement & cannot exceed current initial
      if (params.amount > breakdown.currentInitialDeposit) {
        return {
          success: false,
          message: `উত্তোলনের পরিমাণ বর্তমান প্রাথমিক মূলধন (৳ ${breakdown.currentInitialDeposit.toLocaleString()})-এর বেশি হতে পারবে না। প্রাথমিক মূলধন উত্তোলনে বিশেষ নির্বাহী অনুমোদন আবশ্যক।`,
        };
      }
    }

    // Submit withdrawal request through partnerService
    const res = partnerService.requestCapitalWithdrawal({
      partnerId: partner.id,
      amount: params.amount,
      reason: `[${params.fromAccount === 'ADDITIONAL_BALANCE' ? 'অতিরিক্ত ব্যালেন্স' : 'প্রাথমিক মূলধন'}] ${params.reason}`,
      paymentMethod: params.paymentMethod,
      bankAccountOrWallet: params.bankAccountOrWallet,
    });

    return {
      success: res.success,
      message: res.message,
    };
  }

  // --- STRICT REAL DATABASE DASHBOARD STATISTICS ---
  public getDashboardStatistics(): PartnerFinancialDashboardStats {
    const allPartners = deduplicatePartnerList(
      partnerService.getAllPartners(),
      partnerService.getAllInvestments()
    ).partners;
    const activePartners = allPartners.filter((p) => p.status === 'ACTIVE');
    const inactivePartners = allPartners.filter((p) => p.status !== 'ACTIVE');
    const allApplications = partnerApplicationService.getAllApplications();
    const pendingApps = allApplications.filter(
      (a) => a.status !== 'ACTIVE' && a.status !== 'REJECTED' && a.status !== 'WITHDRAWN'
    );

    let totalInitial = 0;
    let totalAdditional = 0;
    let totalMonthlyContrib = 0;
    let totalOutstandingMonthlyDue = 0;
    let totalWithdrawals = 0;
    let totalOutstandingInitial = 0;
    let partnersWithUnpaidCount = 0;

    allPartners.forEach((p) => {
      const b = this.getPartnerAccountBreakdown(p.id);
      totalInitial += b.currentInitialDeposit;
      totalAdditional += b.currentAdditionalBalance;
      totalMonthlyContrib += b.totalMonthlyContributionsPaid;
      totalOutstandingMonthlyDue += b.totalMonthlyContributionsOutstanding;
      totalWithdrawals += b.totalWithdrawals;
      totalOutstandingInitial += b.remainingInitialDeposit;

      if (b.unpaidMonthsCount > 0) {
        partnersWithUnpaidCount++;
      }
    });

    const totalActualDeposits = allPartners.reduce((sum, p) => {
      const b = this.getPartnerAccountBreakdown(p.id);
      return sum + b.totalExternalDeposits;
    }, 0);

    return {
      totalPartners: allPartners.length,
      activePartners: activePartners.length,
      inactivePartners: inactivePartners.length,
      pendingApplications: pendingApps.length,
      totalActualDeposits,
      totalInitialDeposits: totalInitial,
      totalAdditionalBalances: totalAdditional,
      totalMonthlyContributions: totalMonthlyContrib,
      totalOutstandingMonthlyDue,
      totalApprovedWithdrawals: totalWithdrawals,
      totalOutstandingInitialDeposits: totalOutstandingInitial,
      partnersWithUnpaidMonthly: partnersWithUnpaidCount,
    };
  }

  // --- 7 MANDATORY FINANCIAL DASHBOARD CARDS (SECTION 6) ---
  public getPartnerSevenFinancialCards(partnerId: string, lang: 'bn' | 'en' = 'bn'): PartnerSevenFinancialCardsData {
    const partner = partnerService.getPartnerById(partnerId);
    const breakdown = this.getPartnerAccountBreakdown(partnerId);

    // 1. TOTAL DEPOSIT
    const totalDeposit = breakdown.totalExternalDeposits;
    const totalDepositNote =
      lang === 'bn'
        ? `প্রাথমিক জমা: ৳ ${breakdown.currentInitialDeposit.toLocaleString()} + অতিরিক্ত জমা: ৳ ${breakdown.totalAdditionalDeposits.toLocaleString()}`
        : `Initial Deposit: ৳ ${breakdown.currentInitialDeposit.toLocaleString()} + Additional: ৳ ${breakdown.totalAdditionalDeposits.toLocaleString()}`;

    // 2. INITIAL CAPITAL
    const initialTarget = breakdown.initialDepositTarget;
    const initialDeposited = breakdown.currentInitialDeposit;
    const initialRemaining = breakdown.remainingInitialDeposit;
    const initialStatus = breakdown.initialDepositStatus;
    const initialPercent = initialTarget > 0 ? Math.min(100, Math.round((initialDeposited / initialTarget) * 100)) : 100;

    // 3. MONTHLY CONTRIBUTION
    const monthlyCollected = breakdown.totalMonthlyContributionsPaid;
    const monthlyPaidMonths = breakdown.paidMonthsCount;
    const monthlyDueMonths = breakdown.unpaidMonthsCount;
    const monthlyOutstanding = breakdown.totalMonthlyContributionsOutstanding;

    // 4. ADDITIONAL BALANCE
    const additionalTotalDeposits = breakdown.totalAdditionalDeposits;
    const additionalMonthlyAllocated = breakdown.totalMonthlyDeductions;
    const additionalAvailable = breakdown.currentAdditionalBalance;

    // 5. TOTAL WITHDRAWAL
    const totalApprovedWithdrawal = breakdown.totalWithdrawals;
    const withdrawals = partnerService.getWithdrawalsByPartner(partnerId).filter((w) => w.status === 'APPROVED');
    const withdrawalCount = withdrawals.length;

    // 6. CURRENT FINANCIAL POSITION (= Initial Deposited + Remaining Additional)
    const currentFinancialPosition = breakdown.currentTotalFinancialBalance;

    // 7. ASSIGNED PROFIT (Isolated from capital & deposits)
    const profitMode: 'FIXED' | 'PERCENTAGE' = (partner?.profitAssignedMode as any) || 'PERCENTAGE';
    const profitAssignedPercent = partner?.sharePercent ?? partner?.agreedProfitSharePercent ?? 0;
    const profitAssignedAmount = partner?.profitAssignedAmount || 0;
    const profitPeriod = partner?.profitPeriod || (lang === 'bn' ? 'চলতি হিসাব বছর ২০২৬' : 'Current Fiscal Year 2026');
    const profitPaid = partner?.totalProfitWithdrawn || 0;
    const profitPending = Math.max(0, (partner?.currentProfitBalance ?? (partner?.totalProfitEarned || 0) - profitPaid));

    return {
      partnerId,
      partnerName: partner?.partnerName || breakdown.partnerName,
      partnerCode: partner?.partnerCode || breakdown.partnerCode,
      totalDeposit,
      totalDepositNote,
      initialTarget,
      initialDeposited,
      initialRemaining,
      initialStatus,
      initialPercent,
      monthlyCollected,
      monthlyPaidMonths,
      monthlyDueMonths,
      monthlyOutstanding,
      additionalTotalDeposits,
      additionalMonthlyAllocated,
      additionalAvailable,
      totalApprovedWithdrawal,
      withdrawalCount,
      currentFinancialPosition,
      profitMode,
      profitAssignedAmount,
      profitAssignedPercent,
      profitPeriod,
      profitPaid,
      profitPending,
    };
  }

  // --- 8 MANDATORY REPORTS & RECONCILIATION DATA GENERATORS (SECTION 12) ---
  public getFinancialReconciliationReport() {
    const allPartners = partnerService.getAllPartners();
    const activePartners = allPartners.filter((p) => p.status === 'ACTIVE');

    let sumInitialDeposits = 0;
    let sumAdditionalDeposits = 0;
    let sumTotalExternalDeposits = 0;
    let sumMonthlyAllocations = 0;
    let sumApprovedWithdrawals = 0;
    let sumAvailableAdditionalBalance = 0;
    let sumCurrentFinancialPosition = 0;

    const partnerReconciliations = activePartners.map((p) => {
      const b = this.getPartnerAccountBreakdown(p.id);
      sumInitialDeposits += b.currentInitialDeposit;
      sumAdditionalDeposits += b.totalAdditionalDeposits;
      sumTotalExternalDeposits += b.totalExternalDeposits;
      sumMonthlyAllocations += b.totalMonthlyDeductions;
      sumApprovedWithdrawals += b.totalWithdrawals;
      sumAvailableAdditionalBalance += b.currentAdditionalBalance;
      sumCurrentFinancialPosition += b.currentTotalFinancialBalance;

      // Verification checks:
      // 1. Total External = Gross Initial + Additional Deposited (accounting for any initial withdrawal)
      const excessInitialWth = Math.max(0, b.totalWithdrawals - b.totalAdditionalDeposits);
      const extDepositCheck =
        Math.abs(b.totalExternalDeposits - excessInitialWth - (b.currentInitialDeposit + b.totalAdditionalDeposits)) < 0.01;
      // 2. Additional Balance = Max(0, Additional Deposited - Monthly Deductions - Withdrawals)
      const expectedAdd = Math.max(0, b.totalAdditionalDeposits - b.totalMonthlyDeductions - b.totalWithdrawals);
      const addBalanceCheck = Math.abs(b.currentAdditionalBalance - expectedAdd) < 0.01;
      // 3. Financial Position = Initial Deposited + Current Additional Balance
      const posCheck = Math.abs(b.currentTotalFinancialBalance - (b.currentInitialDeposit + b.currentAdditionalBalance)) < 0.01;

      return {
        partnerId: p.id,
        partnerName: p.partnerName,
        partnerCode: p.partnerCode,
        initialDeposit: b.currentInitialDeposit,
        additionalDeposits: b.totalAdditionalDeposits,
        totalExternalDeposits: b.totalExternalDeposits,
        monthlyDeductions: b.totalMonthlyDeductions,
        withdrawals: b.totalWithdrawals,
        availableAdditional: b.currentAdditionalBalance,
        financialPosition: b.currentTotalFinancialBalance,
        isReconciled: extDepositCheck && addBalanceCheck && posCheck,
      };
    });

    const isSystemFullyReconciled = partnerReconciliations.every((r) => r.isReconciled);

    return {
      asOfDate: new Date().toISOString().split('T')[0],
      totalPartnersCount: allPartners.length,
      activePartnersCount: activePartners.length,
      sumInitialDeposits,
      sumAdditionalDeposits,
      sumTotalExternalDeposits,
      sumMonthlyAllocations,
      sumApprovedWithdrawals,
      sumAvailableAdditionalBalance,
      sumCurrentFinancialPosition,
      isSystemFullyReconciled,
      discrepancyAmount: 0,
      partnerRows: partnerReconciliations,
    };
  }
}

export const partnerFinancialService = new PartnerFinancialService();
