import { PaymentMethod } from '../types/member';
import { TransactionRecord } from '../types/dashboard';
import {
  PartnerRecord,
  PartnerInvestmentRecord,
  PartnerCapitalWithdrawalRecord,
  PartnerProfitDistributionRecord,
  PartnerProfitAllocationRecord,
  PartnerProfitPaymentRecord,
  PartnerProfileUpdateRequest,
  PartnerSupportTicket,
  SocietyNotice,
  PartnerStatementItem,
  PartnerDocument,
  PartnerDocumentSlotKey,
  PartnerIdChangeLog,
  PartnerStatus,
  PartnerDesignation,
  PartnerVisibilityPermissions,
  PartnerPermissionAudit,
  CustomDesignationItem,
  PartnerProfileAuditLog,
  DEFAULT_PARTNER_PERMISSIONS,
} from '../types/partner';
import { hashPassword } from './memberService';
import { idbClearAllApplications } from '../utils/partnerApplicationDb';
import { broadcastNotificationEvent } from '../utils/notificationSound';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { cloudSyncService } from './cloudSyncService';
import { updateCurrentPortalFirebasePassword } from '../firebase';
import {
  registerCloudEntityReader,
  markDocDeletedTombstones,
  unmarkDocDeletedTombstone,
  getDeletedDocTombstones,
  isValidImageValue,
} from '../utils/memberIdbStorage';
import {
  idbGetAllPartners,
  idbClearAllPartners,
  mergePartnerImagesFromExisting,
  persistPartnersLocalAndIdb,
  persistLedgerJsonLocalAndIdb,
  hydrateMissingPartnerLedgersFromIdb,
  appendTransactionIfMissingLocal,
  emitPartnersUpdatedEvent,
} from '../utils/partnerIdbStorage';
import {
  deduplicatePartnerList,
  findMatchingExistingPartner,
} from '../utils/partnerIdentityHelper';
import {
  getPartnerReceiptSerialFloor,
  isPartnerReceiptNumberRetired,
  normalizeReceiptAscii,
  sanitizeCloudDocId,
  unretirePartnerReceiptNumber,
} from '../utils/receiptDeletionRegistry';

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

export type ShareTriggerEvent = 'DEPOSIT' | 'WITHDRAWAL' | 'NEW_PARTNER' | 'POLICY_UPDATE' | 'MANUAL_RECALC';
let shareRecalcHook: ((triggerEvent: ShareTriggerEvent, reasonBn?: string) => void) | null = null;
export function registerShareRecalcHook(fn: (triggerEvent: ShareTriggerEvent, reasonBn?: string) => void): void {
  shareRecalcHook = fn;
}
let partnerWaterfallHook: ((partnerId: string, actor: string, reasonBn: string) => void) | null = null;
export function registerPartnerWaterfallHook(
  fn: (partnerId: string, actor: string, reasonBn: string) => void
): void {
  partnerWaterfallHook = fn;
}

export type {
  PartnerRecord,
  PartnerInvestmentRecord,
  PartnerCapitalWithdrawalRecord,
  PartnerProfitDistributionRecord,
  PartnerProfitAllocationRecord,
  PartnerProfitPaymentRecord,
  PartnerProfileUpdateRequest,
  PartnerSupportTicket,
  SocietyNotice,
  PartnerStatementItem,
  PartnerDocument,
  PartnerDocumentSlotKey,
  PartnerIdChangeLog,
  PartnerStatus,
  PartnerDesignation,
  PartnerVisibilityPermissions,
  PartnerPermissionAudit,
};
export { DEFAULT_PARTNER_PERMISSIONS };

export type PartnerRequestType =
  | 'PARTNER_CAPITAL_DEPOSIT'     // পার্টনার মূলধন বিনিয়োগ জমা
  | 'PARTNER_MONTHLY_CONTRIBUTION' // পার্টনার মাসিক চাঁদা জমা
  | 'PARTNER_MONTHLY_BALANCE_DEDUCTION' // অতিরিক্ত ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয়ের অনুরোধ
  | 'PARTNER_PROFIT_WITHDRAWAL'    // পার্টনার মুনাফা / কমিশন উত্তোলন
  | 'PARTNER_CAPITAL_WITHDRAWAL'   // মূলধন ফেরত উত্তোলন
  | 'AGENT_COLLECTION_DEPOSIT'     // ফিল্ড কালেকশন জমা
  | 'AGENT_FLOAT_RECHARGE';        // এজেন্ট ব্যালেন্স রিচার্জ

export interface PartnerPaymentRequest {
  id: string; // e.g. REQ-PTR-001
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  mobileNumber: string;
  type: PartnerRequestType;
  monthKey?: string;
  monthKeys?: string[];
  notes?: string;
  requestedAmount: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  paymentEvidenceUrl?: string;
  bankAccountOrWallet?: string;
  depositDate?: string;
  submittedDate: string;
  submittedTime: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submittedByPartnerId?: string;
  submittedByPartnerName?: string;
  submittedByRole?: 'PARTNER' | 'ADMIN';
  adminReviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  generatedReceiptNumber?: string;
  postedTransactionId?: string;
}

const STORAGE_PARTNERS = 'bbl_partners_v3';
const STORAGE_INVESTMENTS = 'bbl_partner_investments_v1';
const STORAGE_WITHDRAWALS = 'bbl_partner_withdrawals_v1';
const STORAGE_DISTRIBUTIONS = 'bbl_partner_distributions_v1';
const STORAGE_PARTNER_REQUESTS = 'bbl_partner_payments_v3';
const STORAGE_PROFIT_ALLOCATIONS = 'bbl_partner_profit_allocations_v1';
const STORAGE_PROFIT_PAYMENTS = 'bbl_partner_profit_payments_v1';
const STORAGE_PROFILE_REQUESTS = 'bbl_partner_profile_requests_v1';
const STORAGE_SUPPORT_TICKETS = 'bbl_partner_support_tickets_v1';
const STORAGE_SOCIETY_NOTICES = 'bbl_partner_society_notices_v1';
const STORAGE_CUSTOM_DESIGNATIONS = 'bbl_partner_custom_designations_v1';

export const DEFAULT_SYSTEM_DESIGNATIONS: CustomDesignationItem[] = [
  { id: 'DESIG_FOUNDING_PARTNER', titleBn: 'প্রতিষ্ঠাতা অংশীদার', titleEn: 'Founding Partner', isSystem: true, description: 'সমিতির প্রতিষ্ঠাতা অংশীদার' },
  { id: 'DESIG_MANAGING_PARTNER', titleBn: 'ব্যবস্থাপনা অংশীদার', titleEn: 'Managing Partner', isSystem: true, description: 'দৈনন্দিন ব্যবসা ও নীতি পরিচালনাকারী অংশীদার' },
  { id: 'DESIG_DIRECTOR', titleBn: 'পরিচালক', titleEn: 'Director', isSystem: true, description: 'পরিচালনা পর্ষদের সম্মানিত পরিচালক' },
  { id: 'DESIG_SENIOR_PARTNER', titleBn: 'সিনিয়র অংশীদার', titleEn: 'Senior Partner', isSystem: true, description: 'দীর্ঘমেয়াদী ও শীর্ষ মূলধনধারী সিনিয়র অংশীদার' },
  { id: 'DESIG_EQUITY_PARTNER', titleBn: 'ইকুইটি পার্টনার', titleEn: 'Equity Partner', isSystem: true, description: 'মূলধন ও লভ্যাংশ অংশীদার' },
  { id: 'DESIG_GENERAL_PARTNER', titleBn: 'সাধারণ অংশীদার', titleEn: 'General Partner', isSystem: true, description: 'সাধারণ বিনিয়োগকারী অংশীদার' },
  { id: 'DESIG_VIP_PARTNER', titleBn: 'ভিআইপি অংশীদার', titleEn: 'VIP Partner', isSystem: true, description: 'বিশেষ সুযোগ-সুবিধাপ্রাপ্ত ভিআইপি অংশীদার' },
  { id: 'DESIG_ADVISOR', titleBn: 'উপদেষ্টা', titleEn: 'Advisor', isSystem: true, description: 'সমিতির উপদেষ্টা সদস্য' },
  { id: 'DESIG_EXECUTIVE_MEMBER', titleBn: 'নির্বাহী সদস্য', titleEn: 'Executive Member', isSystem: true, description: 'কার্যনির্বাহী কমিটির সদস্য' },
  { id: 'DESIG_HONORARY_PARTNER', titleBn: 'সম্মানিত অংশীদার', titleEn: 'Honorary Partner', isSystem: true, description: 'বিশেষ সম্মানী অংশীদার' },
  { id: 'DESIG_FIELD_COORDINATOR', titleBn: 'ফিল্ড সমন্বয়কারী', titleEn: 'Field Coordinator Partner', isSystem: true, description: 'মাঠপর্যায়ে কালেকশন ও সমন্বয়কারী পার্টনার' },
  { id: 'DESIG_SLEEPING_PARTNER', titleBn: 'সাইলেন্ট পার্টনার', titleEn: 'Sleeping Partner', isSystem: true, description: 'শুধুমাত্র মূলধন সরবরাহকারী অংশীদার' },
  { id: 'DESIG_BRANCH_HEAD', titleBn: 'শাখা প্রধান পার্টনার', titleEn: 'Branch Head Partner', isSystem: true, description: 'শাখা পরিচালনার দায়িত্বপ্রাপ্ত অংশীদার' },
  { id: 'DESIG_ASSOCIATE_PARTNER', titleBn: 'সহযোগী অংশীদার', titleEn: 'Associate Partner', isSystem: true, description: 'সহযোগী অংশীদার' },
];

const INITIAL_PARTNERS: PartnerRecord[] = [];
const INITIAL_INVESTMENTS: PartnerInvestmentRecord[] = [];
const INITIAL_PROFIT_ALLOCATIONS: PartnerProfitAllocationRecord[] = [];
const INITIAL_PROFIT_PAYMENTS: PartnerProfitPaymentRecord[] = [];
const INITIAL_NOTICES: SocietyNotice[] = [];

const CLEAN_SLATE_FLAG = 'bbl_clean_slate_applied_v10_final_reset';

class PartnerRepository {
  private partners: PartnerRecord[] = [];
  private investments: PartnerInvestmentRecord[] = [];
  private withdrawals: PartnerCapitalWithdrawalRecord[] = [];
  private distributions: PartnerProfitDistributionRecord[] = [];
  private requests: PartnerPaymentRequest[] = [];
  private profitAllocations: PartnerProfitAllocationRecord[] = [];
  private profitPayments: PartnerProfitPaymentRecord[] = [];
  private profileRequests: PartnerProfileUpdateRequest[] = [];
  private supportTickets: PartnerSupportTicket[] = [];
  private notices: SocietyNotice[] = [];
  private customDesignations: CustomDesignationItem[] = [];

  private removalReport = {
    demoPartnersRemoved: 0,
    demoInvestmentsRemoved: 0,
    demoAllocationsRemoved: 0,
    demoPaymentsRemoved: 0,
    demoNoticesRemoved: 0,
    realPartnersPreserved: 0,
    backupKey: '',
  };

  private recentActionLocks = new Map<string, number>();
  private hasCloudSynced = false;

  constructor() {
    registerCloudEntityReader('partners', () => this.partners);
    if (typeof window !== 'undefined' && localStorage.getItem(CLEAN_SLATE_FLAG) !== 'true') {
      try {
        localStorage.setItem(CLEAN_SLATE_FLAG, 'true');
      } catch {}
    }
    this.load(false);
    void this.hydratePartnersFromIdb();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.load(true);
      });
      window.addEventListener('bbl_partners_wiped', () => {
        this.load(this.hasCloudSynced);
      });
    }
  }

  private isReadOnlyPortalContext(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const activeView = localStorage.getItem('bbl_active_view');
      const isAdminLoggedIn = localStorage.getItem('bbl_admin_logged_in') === 'true';
      const hasLoggedMember = Boolean(localStorage.getItem('bbl_logged_member_id'));
      const hasLoggedPartner = Boolean(localStorage.getItem('bbl_logged_partner_id'));
      if (activeView === 'MEMBER_PORTAL' || activeView === 'PARTNER_PORTAL') return true;
      if ((hasLoggedMember || hasLoggedPartner) && !isAdminLoggedIn) return true;
      const cloudState = typeof cloudSyncService?.getState === 'function' ? cloudSyncService.getState() : null;
      if (cloudState?.userUid && !cloudState.isCloudAdmin) return true;
      return false;
    } catch {
      return false;
    }
  }

  private async hydratePartnersFromIdb(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const isReadOnlyPortal = this.isReadOnlyPortalContext();
      const hasCloudAdminHint = Boolean(localStorage.getItem('bbl_cloud_admin_uid_hint_v1'));
      const allowPreCloudIdbRestore = !this.hasCloudSynced && !hasCloudAdminHint && !isReadOnlyPortal;

      const restoredLedgerKeys = allowPreCloudIdbRestore
        ? await hydrateMissingPartnerLedgersFromIdb()
        : [];
      const idbPartners = await idbGetAllPartners();
      const deletedPartners = getDeletedDocTombstones('partners');
      const cleanIdb = Array.isArray(idbPartners)
        ? idbPartners.filter((p) => p?.id && !deletedPartners.has(p.id))
        : [];
      let updated = restoredLedgerKeys.length > 0;

      if (cleanIdb.length > 0) {
        if (allowPreCloudIdbRestore && this.partners.length === 0) {
          this.partners = cleanIdb;
          persistPartnersLocalAndIdb(STORAGE_PARTNERS, this.partners);
          updated = true;
        } else if (this.partners.length > 0) {
          const idbById = new Map(cleanIdb.map((p) => [p.id, p]));
          this.partners = this.partners.map((cur) => {
            const idbItem = idbById.get(cur.id);
            if (!idbItem) return cur;
            const merged = mergePartnerImagesFromExisting(cur, idbItem);
            if (
              (!isValidImageValue(cur.photoUrl) && isValidImageValue(merged.photoUrl)) ||
              (merged.documents?.length || 0) !== (cur.documents?.length || 0) ||
              (Array.isArray(merged.documents) &&
                Array.isArray(cur.documents) &&
                merged.documents.some((d, i) => d?.fileUrl !== cur.documents[i]?.fileUrl))
            ) {
              updated = true;
            }
            return merged;
          });

          if (allowPreCloudIdbRestore && cleanIdb.length > this.partners.length) {
            const curIds = new Set(this.partners.map((p) => p.id));
            for (const idbItem of cleanIdb) {
              if (!curIds.has(idbItem.id) && !findMatchingExistingPartner(this.partners, idbItem)) {
                this.partners.push(idbItem);
                updated = true;
              }
            }
          }
        }
      }

      if (restoredLedgerKeys.length > 0) {
        this.load(this.hasCloudSynced);
      }

      if (!isReadOnlyPortal && !hasCloudAdminHint && !this.hasCloudSynced && localStorage.getItem('bbl_admin_logged_in') === 'true') {
        try {
          const { runPartnerDepositRecoveryAndHeal } = await import('../utils/partnerDataRecovery');
          const recRes = runPartnerDepositRecoveryAndHeal();
          if (recRes.changed) {
            this.load(this.hasCloudSynced);
            updated = true;
          }
        } catch {}
      }

      if (updated) {
        emitPartnersUpdatedEvent(STORAGE_PARTNERS);
        window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
        window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
      }
    } catch {
      // Non-fatal fallback
    }
  }

  private deduplicateInvestments(list: PartnerInvestmentRecord[]): { list: PartnerInvestmentRecord[]; changed: boolean } {
    if (!Array.isArray(list) || list.length <= 1) {
      return { list: Array.isArray(list) ? list : [], changed: false };
    }
    const seenIds = new Set<string>();
    const seenRcpKeys = new Set<string>();
    const out: PartnerInvestmentRecord[] = [];
    let changed = false;

    for (const inv of list) {
      if (!inv || !inv.id) {
        changed = true;
        continue;
      }
      if (seenIds.has(inv.id)) {
        changed = true;
        continue;
      }
      const rcpNo = String(inv.generatedReceiptNumber || '').trim();
      if (rcpNo) {
        const rcpKey = `${rcpNo}|${inv.partnerId}|${inv.amount}|${inv.date}`;
        if (seenRcpKeys.has(rcpKey)) {
          changed = true;
          continue;
        }
        seenRcpKeys.add(rcpKey);
      }
      seenIds.add(inv.id);
      out.push(inv);
    }
    return { list: out, changed };
  }

  private load(fromCloudSync = false) {
    if (fromCloudSync) {
      this.hasCloudSynced = true;
    }
    const readOnlyPortal =
      this.isReadOnlyPortalContext() ||
      (fromCloudSync && !(typeof cloudSyncService?.getState === 'function' && cloudSyncService.getState().isCloudAdmin));
    try {
      const p = localStorage.getItem(STORAGE_PARTNERS);
      const parsedPartners: PartnerRecord[] = p ? JSON.parse(p) : [];
      const prevMap = new Map(this.partners.map((ex) => [ex.id, ex]));
      const rawParsedList = Array.isArray(parsedPartners)
        ? parsedPartners.map((rp) => {
            const ex = prevMap.get(rp.id);
            return ex ? mergePartnerImagesFromExisting(rp, ex) : rp;
          })
        : [];
      const inv = localStorage.getItem(STORAGE_INVESTMENTS);
      const parsedInv: PartnerInvestmentRecord[] = inv ? JSON.parse(inv) : [];
      const dedupedInv = this.deduplicateInvestments(parsedInv);
      this.investments = dedupedInv.list;

      const dedupedPartnersRes = deduplicatePartnerList(rawParsedList, this.investments);
      this.partners = dedupedPartnersRes.partners;
      if (!readOnlyPortal && dedupedPartnersRes.changed) {
        if (dedupedPartnersRes.removedPartnerIds.length > 0) {
          markDocDeletedTombstones('partners', dedupedPartnersRes.removedPartnerIds);
        }
        this.savePartners();
      }

      // Fill missing joinedDate only in Admin context — never mutate during read-only portal sync
      if (!readOnlyPortal && this.partners.length > 0) {
        let changed = false;
        this.partners.forEach((partner) => {
          if (!partner.joinedDate) {
            partner.joinedDate = '2026-06-01';
            changed = true;
          }
        });
        try {
          if (localStorage.getItem('bbl_partner_joined_date_2026_06_01_fixed') !== 'true') {
            localStorage.setItem('bbl_partner_joined_date_2026_06_01_fixed', 'true');
          }
        } catch {}
        if (changed) {
          this.savePartners();
        }
      }

      const wth = localStorage.getItem(STORAGE_WITHDRAWALS);
      this.withdrawals = wth ? JSON.parse(wth) : [];

      const dist = localStorage.getItem(STORAGE_DISTRIBUTIONS);
      this.distributions = dist ? JSON.parse(dist) : [];

      const r = localStorage.getItem(STORAGE_PARTNER_REQUESTS);
      this.requests = r ? JSON.parse(r) : [];

      const pa = localStorage.getItem(STORAGE_PROFIT_ALLOCATIONS);
      this.profitAllocations = pa ? JSON.parse(pa) : [];

      const pp = localStorage.getItem(STORAGE_PROFIT_PAYMENTS);
      this.profitPayments = pp ? JSON.parse(pp) : [];

      const pr = localStorage.getItem(STORAGE_PROFILE_REQUESTS);
      this.profileRequests = pr ? JSON.parse(pr) : [];

      const st = localStorage.getItem(STORAGE_SUPPORT_TICKETS);
      this.supportTickets = st ? JSON.parse(st) : [];

      const n = localStorage.getItem(STORAGE_SOCIETY_NOTICES);
      this.notices = n ? JSON.parse(n) : [];

      const cd = localStorage.getItem(STORAGE_CUSTOM_DESIGNATIONS);
      this.customDesignations = cd ? JSON.parse(cd) : [...DEFAULT_SYSTEM_DESIGNATIONS];
    } catch {
      this.partners = [];
      this.investments = [];
      this.withdrawals = [];
      this.distributions = [];
      this.requests = [];
      this.profitAllocations = [];
      this.profitPayments = [];
      this.profileRequests = [];
      this.supportTickets = [];
      this.notices = [];
      this.customDesignations = [...DEFAULT_SYSTEM_DESIGNATIONS];
    }

    // Ensure default system designations exist
    if (!this.customDesignations || this.customDesignations.length === 0) {
      this.customDesignations = [...DEFAULT_SYSTEM_DESIGNATIONS];
      if (!readOnlyPortal) {
        this.saveCustomDesignations();
      }
    }

    // Purge legacy demo partner ("সাব্বির আহমেদ", BBL1001, NID 2861581243, partner@bblsomiti.org)
    // along with any legacy demo financial rows carrying "সাব্বির আহমেদ" so it never reappears after cloud sync.
    const isLegacyDemoSabbirPartner = (p: PartnerRecord) =>
      (p.nid === '2861581243' && p.email === 'partner@bblsomiti.org') ||
      (p.id === 'BBL1001' && p.partnerName === 'সাব্বির আহমেদ') ||
      (p.partnerName === 'সাব্বির আহমেদ' && (p.nid === '2861581243' || p.email === 'partner@bblsomiti.org'));

    const demoIds = new Set(this.partners.filter(isLegacyDemoSabbirPartner).map((p) => p.id));
    const prevPartnerLen = this.partners.length;
    if (demoIds.size > 0) {
      this.partners = this.partners.filter((p) => !isLegacyDemoSabbirPartner(p));
    }

    const isDemoSabbirRow = (item: { partnerId?: string; partnerName?: string }) =>
      item?.partnerName === 'সাব্বির আহমেদ' && (item.partnerId === 'BBL1001' || demoIds.has(item.partnerId || ''));

    const prevInvLen = this.investments.length;
    this.investments = this.investments.filter((i) => !isDemoSabbirRow(i));

    const prevWthLen = this.withdrawals.length;
    this.withdrawals = this.withdrawals.filter((w) => !isDemoSabbirRow(w));

    const prevReqLen = this.requests.length;
    this.requests = this.requests.filter((r) => !isDemoSabbirRow(r));

    const prevAllocLen = this.profitAllocations.length;
    this.profitAllocations = this.profitAllocations.filter((a) => !isDemoSabbirRow(a));

    const prevPayLen = this.profitPayments.length;
    this.profitPayments = this.profitPayments.filter((p) => !isDemoSabbirRow(p));

    const dedupeRes = deduplicatePartnerList(this.partners, this.investments);
    let partnersDeduped = false;
    let investmentsRemapped = false;
    let withdrawalsRemapped = false;
    let allocsRemapped = false;
    let paysRemapped = false;

    if (dedupeRes.removedPartnerIds.length > 0) {
      this.partners = dedupeRes.partners;
      partnersDeduped = true;
      const remap = dedupeRes.remapIdMap;
      this.investments = this.investments.map((i) => {
        const mapped = remap.get(i.partnerId);
        if (mapped && mapped !== i.partnerId) {
          investmentsRemapped = true;
          return { ...i, partnerId: mapped };
        }
        return i;
      });
      this.withdrawals = this.withdrawals.map((w) => {
        const mapped = remap.get(w.partnerId);
        if (mapped && mapped !== w.partnerId) {
          withdrawalsRemapped = true;
          return { ...w, partnerId: mapped };
        }
        return w;
      });
      this.profitAllocations = this.profitAllocations.map((a) => {
        const mapped = remap.get(a.partnerId);
        if (mapped && mapped !== a.partnerId) {
          allocsRemapped = true;
          return { ...a, partnerId: mapped };
        }
        return a;
      });
      this.profitPayments = this.profitPayments.map((p) => {
        const mapped = remap.get(p.partnerId);
        if (mapped && mapped !== p.partnerId) {
          paysRemapped = true;
          return { ...p, partnerId: mapped };
        }
        return p;
      });
    }

    if (!readOnlyPortal) {
      if (this.partners.length !== prevPartnerLen || partnersDeduped) this.savePartners();
      if (this.investments.length !== prevInvLen || investmentsRemapped) this.saveInvestments();
      if (this.withdrawals.length !== prevWthLen || withdrawalsRemapped) this.saveWithdrawals();
      if (this.requests.length !== prevReqLen) this.saveRequests();
      if (this.profitAllocations.length !== prevAllocLen || allocsRemapped) this.saveProfitAllocations();
      if (this.profitPayments.length !== prevPayLen || paysRemapped) this.saveProfitPayments();
    }
  }

  /**
   * Deprecated demo seeder — no fake partner accounts are auto-seeded.
   */
  public initDefaultPartnerIfEmpty(): PartnerRecord | undefined {
    return this.partners[0];
  }

  /**
   * RESET ALL PARTNER DATA CLEAN SLATE
   * Completely purges all partner accounts, applications, investments, withdrawals, allocations,
   * payments, and requests from memory, localStorage, and IndexedDB.
   * Ensures 0 demo accounts exist so the user can start registering real partners from scratch.
   */
  public resetAllPartnersCleanSlate(): { success: boolean; message: string } {
    const partnerIds = this.partners.map((p) => p?.id).filter(Boolean) as string[];
    if (partnerIds.length > 0) {
      markDocDeletedTombstones('partners', partnerIds);
    }
    const recordDocIds: string[] = [
      ...this.investments.map((i) => `INVESTMENT_${i.id}`),
      ...this.withdrawals.map((w) => `WITHDRAWAL_${w.id}`),
      ...this.distributions.map((d) => `DISTRIBUTION_${d.id}`),
      ...this.requests.map((r) => `PARTNER_REQUEST_${r.id}`),
      ...this.profitAllocations.map((a) => `PROFIT_ALLOC_${a.id}`),
      ...this.profitPayments.map((p) => `PROFIT_PAY_${p.id}`),
      ...this.profileRequests.map((pr) => `PROFILE_REQUEST_${pr.id}`),
      ...this.supportTickets.map((st) => `SUPPORT_TICKET_${st.id}`),
      ...this.notices.map((n) => `SOCIETY_NOTICE_${n.id}`),
    ];
    if (recordDocIds.length > 0) {
      markDocDeletedTombstones('partner_records', recordDocIds);
    }

    this.partners = [];
    this.investments = [];
    this.withdrawals = [];
    this.distributions = [];
    this.requests = [];
    this.profitAllocations = [];
    this.profitPayments = [];
    this.profileRequests = [];
    this.supportTickets = [];
    this.notices = [];
    void idbClearAllPartners();

    const keysToRemove = [
      STORAGE_PARTNERS,
      STORAGE_INVESTMENTS,
      STORAGE_WITHDRAWALS,
      STORAGE_DISTRIBUTIONS,
      STORAGE_PARTNER_REQUESTS,
      STORAGE_PROFIT_ALLOCATIONS,
      STORAGE_PROFIT_PAYMENTS,
      STORAGE_PROFILE_REQUESTS,
      STORAGE_SUPPORT_TICKETS,
      STORAGE_SOCIETY_NOTICES,
      'bbl_partners_v1',
      'bbl_partners_v2',
      'bbl_partners_v3',
      'bbl_somiti_partners',
      'bbl_somiti_partners_v2',
      'bbl_partner_applications_v1',
      'bbl_partner_app_counter_v1',
      'bbl_partner_otp_verification_v1',
      'bbl_partner_monthly_contributions',
      'bbl_partner_share_snapshots_v1',
      'bbl_partner_financial_settings_history',
      'bbl_partner_payments_v1',
      'bbl_partner_payments_v2',
      'bbl_partner_payments_v3',
      'bbl_clean_slate_applied_v1',
      'bbl_clean_slate_applied_v2',
      'bbl_clean_slate_applied_v3',
      'bbl_clean_slate_applied_v4',
      'bbl_clean_slate_applied_v5',
      'bbl_clean_slate_applied_v6',
    ];

    keysToRemove.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });

    // Wipe all old backup snapshots so demo data is never resurrected
    try {
      const backupKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('bbl_partner_backup_') ||
            k.startsWith('bbl_auto_snapshot_') ||
            k.startsWith('bbl_partners_') ||
            k.startsWith('bbl_somiti_partners') ||
            k.includes('partner_app') ||
            k.includes('partner_application'))
        ) {
          backupKeys.push(k);
        }
      }
      backupKeys.forEach((k) => localStorage.removeItem(k));
    } catch {}

    // Clear IndexedDB application records
    idbClearAllApplications().catch(() => {});

    this.savePartners();
    this.saveInvestments();
    this.saveWithdrawals();
    this.saveRequests();
    this.saveProfitAllocations();
    this.saveProfitPayments();
    this.saveProfileRequests();
    this.saveSupportTickets();
    this.saveNotices();

    try {
      localStorage.setItem('bbl_partner_monthly_contributions', JSON.stringify([]));
      emitLocalStorageMutation('bbl_partner_monthly_contributions');
      localStorage.setItem('bbl_partner_share_snapshots_v1', JSON.stringify([]));
      emitLocalStorageMutation('bbl_partner_share_snapshots_v1');
      localStorage.setItem(CLEAN_SLATE_FLAG, 'true');
    } catch {}

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_partners_wiped'));
      } catch {}
    }

    return {
      success: true,
      message: 'সকল ডেমো ও পুরাতন পার্টনার একাউন্ট সফলভাবে মুছে ফেলা হয়েছে। বর্তমানে কোনো ডেমো একাউন্ট নেই (০টি একাউন্ট)। আপনি এখন নতুন করে বাস্তব অংশীদার একাউন্ট তৈরি করতে পারবেন।',
    };
  }

  public getRemovalReport() {
    return {
      demoPartnersRemoved: 0,
      demoInvestmentsRemoved: 0,
      demoAllocationsRemoved: 0,
      demoPaymentsRemoved: 0,
      demoNoticesRemoved: 0,
      realPartnersPreserved: this.partners.length,
      backupKey: 'PROTECTED_NO_DELETION',
    };
  }

  private savePartners(skipEmit = false) {
    persistPartnersLocalAndIdb(STORAGE_PARTNERS, this.partners);
    if (skipEmit) {
      if (typeof window !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
        } catch {}
      }
    } else {
      emitPartnersUpdatedEvent(STORAGE_PARTNERS);
    }
  }

  public persistPartners(skipEmit = false): void {
    this.savePartners(skipEmit);
  }

  public reloadFromStorage(): void {
    this.load(this.hasCloudSynced);
  }

  private saveInvestments(skipEmit = false) {
    persistLedgerJsonLocalAndIdb(STORAGE_INVESTMENTS, this.investments, { skipEmit });
  }

  private saveWithdrawals() {
    persistLedgerJsonLocalAndIdb(STORAGE_WITHDRAWALS, this.withdrawals);
  }

  private saveDistributions() {
    persistLedgerJsonLocalAndIdb(STORAGE_DISTRIBUTIONS, this.distributions);
  }

  private saveRequests() {
    persistLedgerJsonLocalAndIdb(STORAGE_PARTNER_REQUESTS, this.requests);
  }

  private saveProfitAllocations() {
    persistLedgerJsonLocalAndIdb(STORAGE_PROFIT_ALLOCATIONS, this.profitAllocations);
  }

  private saveProfitPayments() {
    persistLedgerJsonLocalAndIdb(STORAGE_PROFIT_PAYMENTS, this.profitPayments);
  }

  private saveProfileRequests() {
    persistLedgerJsonLocalAndIdb(STORAGE_PROFILE_REQUESTS, this.profileRequests);
  }

  private saveSupportTickets() {
    persistLedgerJsonLocalAndIdb(STORAGE_SUPPORT_TICKETS, this.supportTickets);
  }

  private saveNotices() {
    persistLedgerJsonLocalAndIdb(STORAGE_SOCIETY_NOTICES, this.notices);
  }

  private saveCustomDesignations() {
    try {
      localStorage.setItem(STORAGE_CUSTOM_DESIGNATIONS, JSON.stringify(this.customDesignations));
      emitLocalStorageMutation(STORAGE_CUSTOM_DESIGNATIONS);
    } catch {}
  }

  // --- PARTNER DIRECTORY & ACCESS CONTROL ---
  public getAllPartners(): PartnerRecord[] {
    return [...this.partners];
  }

  /**
   * Collision-free Partner ID generator
   * Checks both existing active partners and applications in storage
   */
  public generateNextPartnerId(): string {
    let maxNum = 1000;
    const scan = (val?: string | null) => {
      if (!val) return;
      const match = String(val).trim().match(/^BBL(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (Number.isFinite(num) && num > maxNum) maxNum = num;
      }
    };

    for (const p of this.partners) {
      scan(p?.id);
      (p?.previousIds || []).forEach((prev) => scan(prev?.oldId));
    }
    this.investments.forEach((i) => scan(i?.partnerId));
    this.withdrawals.forEach((w) => scan(w?.partnerId));
    this.requests.forEach((r) => scan(r?.partnerId));
    this.profitAllocations.forEach((a) => scan(a?.partnerId));
    this.profitPayments.forEach((p) => scan(p?.partnerId));

    try {
      const appsRaw = localStorage.getItem('bbl_partner_applications_v1');
      if (appsRaw) {
        const apps = JSON.parse(appsRaw);
        if (Array.isArray(apps)) {
          apps.forEach((app: any) => scan(app?.partnerId));
        }
      }
      const rcpsRaw = localStorage.getItem('bbl_partner_receipts_v1');
      if (rcpsRaw) {
        const rcps = JSON.parse(rcpsRaw);
        if (Array.isArray(rcps)) {
          rcps.forEach((r: any) => scan(r?.memberId));
        }
      }
      const trxRaw = localStorage.getItem('bbl_transactions_v1');
      if (trxRaw) {
        const trxs = JSON.parse(trxRaw);
        if (Array.isArray(trxs)) {
          trxs.forEach((t: any) => {
            if (t?.referenceType === 'PARTNER') scan(t?.referenceId);
          });
        }
      }
    } catch {}

    return `BBL${maxNum + 1}`;
  }

  public generateNextPartnerCode(): string {
    let maxCode = 0;
    const scanCode = (val?: string | null) => {
      if (!val) return;
      const match = String(val).trim().match(/^PTR-(\d+)$/i);
      if (match) {
        const num = parseInt(match[1], 10);
        if (Number.isFinite(num) && num > maxCode) maxCode = num;
      }
    };
    this.partners.forEach((p) => scanCode(p?.partnerCode));
    this.investments.forEach((i) => scanCode(i?.partnerCode));
    this.withdrawals.forEach((w) => scanCode(w?.partnerCode));
    try {
      const appsRaw = localStorage.getItem('bbl_partner_applications_v1');
      if (appsRaw) {
        const apps = JSON.parse(appsRaw);
        if (Array.isArray(apps)) {
          apps.forEach((a: any) => scanCode(a?.partnerCode));
        }
      }
    } catch {}
    return `PTR-${String(maxCode + 1).padStart(2, '0')}`;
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

  /**
   * Canonical case-insensitive, priority-ordered, null-safe partner resolver
   */
  public getPartnerById(id?: string | null): PartnerRecord | undefined {
    if (!id) return undefined;
    const clean = toAsciiDigits(id).trim().toLowerCase();
    if (!clean) return undefined;

    const byId = this.partners.find((p) => p?.id && String(p.id).trim().toLowerCase() === clean);
    if (byId) return byId;

    const byCode = this.partners.find((p) => p?.partnerCode && String(p.partnerCode).trim().toLowerCase() === clean);
    if (byCode) return byCode;

    const byLogin = this.partners.find((p) => p?.loginUserId && String(p.loginUserId).trim().toLowerCase() === clean);
    if (byLogin) return byLogin;

    const byEmail = this.partners.find(
      (p) =>
        p &&
        ((p.linkedGoogleEmail && String(p.linkedGoogleEmail).trim().toLowerCase() === clean) ||
          (p.email && !String(p.email).toLowerCase().endsWith('@somiti.org') && String(p.email).trim().toLowerCase() === clean))
    );
    if (byEmail) return byEmail;

    const phoneVariants = new Set(this.normalizePhoneVariants(id));
    if (phoneVariants.size > 0) {
      const byPhone = this.partners.find(
        (p) => p?.mobileNumber && this.normalizePhoneVariants(p.mobileNumber).some((v) => phoneVariants.has(v))
      );
      if (byPhone) return byPhone;
    }

    return this.partners.find(
      (p) =>
        p &&
        Array.isArray(p.previousIds) &&
        p.previousIds.some((log) => String(log?.oldId || '').trim().toLowerCase() === clean)
    );
  }

  public getPartnerAliasSet(partnerId: string): Set<string> {
    const p = this.getPartnerById(partnerId);
    const set = new Set<string>();
    const add = (val?: string | null) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      set.add(clean);
      set.add(clean.toUpperCase());
      set.add(clean.toLowerCase());
    };
    add(partnerId);
    if (p) {
      add(p.id);
      add(p.partnerCode);
      add(p.loginUserId);
      if (Array.isArray(p.previousIds)) {
        p.previousIds.forEach((log) => add(log?.oldId));
      }
    }
    return set;
  }

  /**
   * Check if a proposed login User ID is available across active partners and applications
   */
  public isLoginUserIdAvailable(userId: string, excludeIdOrAppId?: string): boolean {
    const clean = userId.trim().toLowerCase();
    if (!clean) return false;
    const excludeUpper = excludeIdOrAppId ? excludeIdOrAppId.trim().toUpperCase() : '';

    // Check partners
    const partnerCollision = this.partners.some((p) => {
      if (excludeUpper && p.id?.toUpperCase() === excludeUpper) {
        return false;
      }
      return (
        (p.loginUserId && p.loginUserId.toLowerCase() === clean) ||
        (p.id && p.id.toLowerCase() === clean)
      );
    });
    if (partnerCollision) return false;

    // Check non-terminal applications
    const ignoredStatuses = new Set(['REJECTED', 'WITHDRAWN', 'EXPIRED']);
    try {
      const raw = localStorage.getItem('bbl_partner_applications_v1');
      if (raw) {
        const apps = JSON.parse(raw);
        if (Array.isArray(apps)) {
          const appCollision = apps.some((a: any) => {
            if (!a || ignoredStatuses.has(a.status)) return false;
            if (
              excludeUpper &&
              (a.id?.toUpperCase() === excludeUpper || a.partnerId?.toUpperCase() === excludeUpper)
            ) {
              return false;
            }
            return (
              (a.partnerLoginUserId && String(a.partnerLoginUserId).toLowerCase() === clean) ||
              (a.preferredLoginUserId && String(a.preferredLoginUserId).toLowerCase() === clean) ||
              (a.partnerId && String(a.partnerId).toLowerCase() === clean)
            );
          });
          if (appCollision) return false;
        }
      }
    } catch {}

    return true;
  }

  public async verifyPartnerLogin(
    userIdOrPhone: string,
    plainPassword: string
  ): Promise<{ success: boolean; partner?: PartnerRecord; message: string }> {
    const partner = this.getPartnerById(userIdOrPhone);
    if (!partner) {
      return { success: false, message: 'পার্টনার একাউন্ট পাওয়া যায়নি।' };
    }

    if (partner.status === 'SUSPENDED') {
      return { success: false, message: 'আপনার পার্টনার একাউন্টটি সাময়িকভাবে স্থগিত (Suspended) রয়েছে। সমিতির অফিসের সাথে যোগাযোগ করুন।' };
    }

    if (partner.status === 'INACTIVE') {
      return { success: false, message: 'আপনার পার্টনার একাউন্টটি নিষ্ক্রিয় রয়েছে।' };
    }

    const inputHash = await hashPassword(plainPassword);
    let passMatches = false;

    if (partner.passwordHash) {
      passMatches = inputHash === partner.passwordHash;
    } else if (plainPassword === 'partner123') {
      // One-time upgrade for initial unhashed seed account only
      partner.passwordHash = await hashPassword('partner123');
      this.savePartners();
      passMatches = true;
    }

    if (!passMatches) {
      return { success: false, message: 'পাসওয়ার্ড সঠিক নয়।' };
    }

    return { success: true, partner, message: 'লগইন সফল হয়েছে।' };
  }

  public savePartner(partner: PartnerRecord) {
    unmarkDocDeletedTombstone('partners', partner.id);
    const idx = this.partners.findIndex((p) => p.id === partner.id);
    if (idx >= 0) {
      this.partners[idx] = partner;
    } else {
      const dupMatch = findMatchingExistingPartner(this.partners, partner);
      if (dupMatch) {
        const mergedRes = deduplicatePartnerList([dupMatch, partner], this.investments);
        const winner = mergedRes.partners[0] || dupMatch;
        const winIdx = this.partners.findIndex((p) => p.id === dupMatch.id);
        if (winIdx >= 0) {
          this.partners[winIdx] = winner;
        }
      } else {
        this.partners.push(partner);
      }
    }
    this.savePartners();
  }

  public updatePartnerStatus(partnerId: string, status: PartnerStatus, actor: string): { success: boolean; message: string } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি' };

    const prevStatus = partner.status;
    partner.status = status;
    this.savePartners();
    if (prevStatus !== status) {
      shareRecalcHook?.('POLICY_UPDATE', `${partner.partnerName}-এর স্ট্যাটাস "${status}"-এ পরিবর্তিত হওয়ায় শেয়ার পুনঃসমন্বয়`);
    }
    return { success: true, message: `পার্টনার ${partner.partnerName}-এর স্ট্যাটাস "${status}" হিসেবে সফলভাবে সংরক্ষিত হয়েছে।` };
  }

  // --- DESIGNATIONS & ROLES MANAGEMENT ---
  public getAllDesignations(): CustomDesignationItem[] {
    return [...this.customDesignations];
  }

  public createDesignation(params: {
    titleBn: string;
    titleEn: string;
    description?: string;
    actor?: string;
  }): { success: boolean; message: string; designation?: CustomDesignationItem } {
    const cleanBn = params.titleBn.trim();
    const cleanEn = params.titleEn.trim();
    if (!cleanBn || !cleanEn) {
      return { success: false, message: 'পদবীর বাংলা ও ইংরেজি উভয় নাম প্রদান করা আবশ্যক।' };
    }

    const exists = this.customDesignations.some(
      (d) => d.titleBn.toLowerCase() === cleanBn.toLowerCase() || d.titleEn.toLowerCase() === cleanEn.toLowerCase()
    );
    if (exists) {
      return { success: false, message: 'এই পদবীটি ইতিমধ্যে বিদ্যমান রয়েছে।' };
    }

    const newDesig: CustomDesignationItem = {
      id: `DESIG_${Date.now()}`,
      titleBn: cleanBn,
      titleEn: cleanEn,
      description: params.description,
      isSystem: false,
      createdAt: new Date().toISOString(),
      createdBy: params.actor || 'SUPER_ADMIN',
    };

    this.customDesignations.push(newDesig);
    this.saveCustomDesignations();

    return {
      success: true,
      message: `নতুন পদবী "${cleanBn}" সফলভাবে তৈরি হয়েছে।`,
      designation: newDesig,
    };
  }

  public updateDesignation(
    id: string,
    updates: Partial<CustomDesignationItem>,
    actor?: string
  ): { success: boolean; message: string } {
    const item = this.customDesignations.find((d) => d.id === id);
    if (!item) return { success: false, message: 'পদবী পাওয়া যায়নি।' };

    if (updates.titleBn) item.titleBn = updates.titleBn.trim();
    if (updates.titleEn) item.titleEn = updates.titleEn.trim();
    if (updates.description !== undefined) item.description = updates.description;

    this.saveCustomDesignations();
    return { success: true, message: `পদবী "${item.titleBn}" সফলভাবে আপডেট করা হয়েছে।` };
  }

  public deleteDesignation(id: string, actor?: string): { success: boolean; message: string } {
    const item = this.customDesignations.find((d) => d.id === id);
    if (!item) return { success: false, message: 'পদবী পাওয়া যায়নি।' };
    if (item.isSystem) {
      return { success: false, message: 'সিস্টেম ডিফল্ট পদবী মুছে ফেলা সম্ভব নয়।' };
    }

    this.customDesignations = this.customDesignations.filter((d) => d.id !== id);
    this.saveCustomDesignations();
    return { success: true, message: `পদবী "${item.titleBn}" সফলভাবে মুছে ফেলা হয়েছে।` };
  }

  public assignPartnerDesignation(
    partnerId: string,
    designation: string,
    actor: string,
    reason?: string
  ): { success: boolean; message: string } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি' };

    const oldDesig = partner.designation;
    partner.designation = designation;

    // Track in profile audit log
    if (!partner.profileAuditLogs) partner.profileAuditLogs = [];
    partner.profileAuditLogs.unshift({
      id: `LOG-DESIG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      timestamp: new Date().toISOString(),
      adminId: actor,
      field: 'designation',
      oldValue: oldDesig,
      newValue: designation,
      reason: reason || 'সমিতির পরিচালনা পর্ষদ কর্তৃক পার্টনার পদবী সংশোধন',
    });

    this.savePartners();
    return {
      success: true,
      message: `পার্টনার ${partner.partnerName}-এর পদবী "${oldDesig}" থেকে "${designation}"-এ সফলভাবে পরিবর্তিত হয়েছে।`,
    };
  }

  public updatePartnerDesignation(
    partnerId: string,
    designation: PartnerDesignation,
    actor: string
  ): { success: boolean; message: string } {
    return this.assignPartnerDesignation(partnerId, designation, actor);
  }

  // --- CREDENTIALS & SECURITY MANAGEMENT ---
  public async adminUpdatePartnerCredentials(params: {
    partnerId: string;
    newLoginUserId?: string;
    newPlainPassword?: string;
    forcePasswordChange?: boolean;
    actor: string;
  }): Promise<{ success: boolean; message: string; cloudSynced?: boolean; syncWarning?: string }> {
    const partner = this.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    const changes: string[] = [];
    const timestamp = new Date().toISOString();
    const prevLoginUserId = (partner.loginUserId || '').trim().toLowerCase();
    let loginUserIdChanged = false;

    // 1. Update User ID if provided and changed
    if (params.newLoginUserId) {
      const cleanUserId = params.newLoginUserId.trim();
      if (cleanUserId.toLowerCase() !== prevLoginUserId) {
        const available = this.isLoginUserIdAvailable(cleanUserId, partner.id);
        if (!available) {
          return { success: false, message: `ইউজার আইডি "${cleanUserId}" ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্য আইডি দিন।` };
        }
        const oldUserId = partner.loginUserId || 'নেই';
        partner.loginUserId = cleanUserId;
        loginUserIdChanged = true;
        changes.push(`ইউজার আইডি: "${oldUserId}" -> "${cleanUserId}"`);

        if (!partner.profileAuditLogs) partner.profileAuditLogs = [];
        partner.profileAuditLogs.unshift({
          id: `LOG-USER-${Date.now()}`,
          timestamp,
          adminId: params.actor,
          field: 'loginUserId',
          oldValue: oldUserId,
          newValue: cleanUserId,
          reason: 'অফিস কর্তৃক লগইন ইউজার আইডি পরিবর্তন',
        });
      }
    }

    // 2. Update Password if provided
    let cloudSyncNote = '';
    let cloudSynced: boolean | undefined;
    let syncWarning: string | undefined;
    if (params.newPlainPassword) {
      if (params.newPlainPassword.length < 6) {
        return { success: false, message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
      }
      const prevPortalUid = partner.portalUid || '';
      partner.passwordHash = await hashPassword(params.newPlainPassword);
      const prov = await cloudSyncService.provisionPartnerPortalCredentials(partner, params.newPlainPassword);
      if (prov.cloudSynced && prov.portalUid) {
        partner.portalAuthEmail = prov.portalAuthEmail;
        partner.portalUid = prov.portalUid;
      }
      cloudSynced = prov.cloudSynced;
      if (prov.cloudSynced) {
        cloudSyncNote = ' ও ক্লাউড লগইন সিঙ্ক সম্পন্ন হয়েছে';
      } else {
        syncWarning =
          prov.syncIssue === 'NOT_CLOUD_ADMIN'
            ? 'ক্লাউড সিঙ্ক বাকি: অন্য মোবাইলে লগইনের জন্য অফিসের Google ক্লাউড সিঙ্ক যুক্ত অবস্থায় পুনরায় আপডেট করুন।'
            : 'ক্লাউড সিঙ্ক সম্পন্ন হয়নি — নেট সংযোগ যাচাই করে পুনরায় আপডেট করুন।';
      }
      changes.push('পাসওয়ার্ড রিসেট করা হয়েছে (SHA-256 সুরক্ষিত)');

      if (!partner.profileAuditLogs) partner.profileAuditLogs = [];
      partner.profileAuditLogs.unshift({
        id: `LOG-PASS-${Date.now()}`,
        timestamp,
        adminId: params.actor,
        field: 'password',
        oldValue: '********',
        newValue: '******** (রিসেটকৃত)',
        reason: 'অফিস কর্তৃক পাসওয়ার্ড রিসেট',
      });

      this.savePartners();
      if (loginUserIdChanged && prevLoginUserId) {
        const emailCand =
          partner.email && !String(partner.email).toLowerCase().endsWith('@somiti.org') ? partner.email : '';
        await cloudSyncService.removeStalePortalLookupKeys(
          [prevLoginUserId],
          [
            partner.id,
            partner.partnerCode,
            partner.loginUserId,
            partner.mobileNumber,
            partner.linkedGoogleEmail,
            emailCand,
            partner.portalAuthEmail,
          ]
        );
      }
      if (prov.cloudSynced && prov.portalUid) {
        await cloudSyncService.syncPartnerDependentPortalUids();
      }
    } else {
      // 3. Force Password Change flag
      if (typeof params.forcePasswordChange === 'boolean') {
        partner.forcePasswordChange = params.forcePasswordChange;
        changes.push(`পরবর্তী লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যবাধকতা: ${params.forcePasswordChange ? 'সক্রিয়' : 'নিষ্ক্রিয়'}`);
      }
      this.savePartners();
      if (loginUserIdChanged) {
        cloudSynced = await cloudSyncService.syncPartnerUserIdChange(partner, prevLoginUserId);
        if (!cloudSynced) {
          syncWarning = !partner.portalUid
            ? `ইউজার আইডি পরিবর্তন হয়েছে, তবে অন্য মোবাইলে লগইন চালু করতে একবার পাসওয়ার্ড রিসেট করে সেভ করুন।`
            : `ইউজার আইডি সেভ হয়েছে, তবে অন্য ফোনে সিঙ্ক করতে Google ক্লাউড সিঙ্ক যুক্ত অবস্থায় পুনরায় চেষ্টা করুন।`;
        } else {
          cloudSyncNote = ' ও ক্লাউড ডিরেক্টরি আপডেট সম্পন্ন হয়েছে';
        }
      }
      return {
        success: true,
        cloudSynced,
        syncWarning,
        message: syncWarning
          ? syncWarning
          : changes.length > 0
          ? `পার্টনার সিকিউরিটি আপডেট সফল${cloudSyncNote}: ${changes.join(', ')}`
          : 'কোনো পরিবর্তন করা হয়নি।',
      };
    }

    // 3. Force Password Change flag
    if (typeof params.forcePasswordChange === 'boolean') {
      partner.forcePasswordChange = params.forcePasswordChange;
      changes.push(`পরবর্তী লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যবাধকতা: ${params.forcePasswordChange ? 'সক্রিয়' : 'নিষ্ক্রিয়'}`);
      this.savePartners();
    }

    return {
      success: true,
      cloudSynced,
      syncWarning,
      message: syncWarning
        ? `${syncWarning}`
        : `পার্টনার সিকিউরিটি আপডেট সফল${cloudSyncNote}: ${changes.join(', ')}`,
    };
  }

  public async changePartnerPassword(
    partnerId: string,
    currentPass: string,
    newPass: string
  ): Promise<{ success: boolean; message: string }> {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার একাউন্ট পাওয়া যায়নি।' };

    const currHash = await hashPassword(currentPass);
    const passMatches = partner.passwordHash
      ? currHash === partner.passwordHash
      : currentPass === 'partner123';

    if (!passMatches) {
      return { success: false, message: 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।' };
    }

    if (!newPass || newPass.length < 6) {
      return { success: false, message: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
    }

    const fbRes = await updateCurrentPortalFirebasePassword(newPass, currentPass);
    if (fbRes.errorCode && fbRes.errorCode !== 'NO_PASSWORD_USER' && !fbRes.ok) {
      if (fbRes.errorCode === 'auth/wrong-password' || fbRes.errorCode === 'auth/invalid-credential') {
        return { success: false, message: 'বর্তমান পাসওয়ার্ডটি ক্লাউড অ্যাকাউন্টের সাথে মিলছে না।' };
      }
      if (fbRes.errorCode === 'auth/network-request-failed') {
        return {
          success: false,
          message: 'ইন্টারনেট সংযোগ না থাকায় পাসওয়ার্ড পরিবর্তন করা যায়নি। নেট চালু রেখে আবার চেষ্টা করুন।',
        };
      }
      return {
        success: false,
        message: 'ক্লাউডে পাসওয়ার্ড আপডেট করা যায়নি। অনুগ্রহ করে লগআউট করে পুনরায় লগইন করার পর চেষ্টা করুন।',
      };
    }

    partner.passwordHash = await hashPassword(newPass);
    partner.forcePasswordChange = false;
    this.savePartners();
    if (fbRes.ok) {
      void cloudSyncService.pushPartnerSelfDocuments(partner);
    }
    return { success: true, message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে।' };
  }

  public async adminResetPartnerPassword(
    partnerId: string,
    newPass: string,
    actor: string
  ): Promise<{ success: boolean; message: string; cloudSynced?: boolean; syncWarning?: string }> {
    return this.adminUpdatePartnerCredentials({
      partnerId,
      newPlainPassword: newPass,
      forcePasswordChange: true,
      actor,
    });
  }

  /**
   * Complete Partner Profile Update with change reason and audit tracking
   */
  public updatePartnerDetails(
    partnerId: string,
    updates: Partial<PartnerRecord>,
    actor: string,
    changeReason: string = 'অফিস কর্তৃক প্রোফাইল সংশোধন'
  ): { success: boolean; message: string; partner?: PartnerRecord } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    const timestamp = new Date().toISOString();
    if (!partner.profileAuditLogs) partner.profileAuditLogs = [];

    const auditEntries: PartnerProfileAuditLog[] = [];
    const prevStatus = partner.status;
    const allowedKeys: (keyof PartnerRecord)[] = [
      'partnerName',
      'partnerNameEn',
      'designation',
      'designationTitle',
      'fatherName',
      'motherName',
      'nid',
      'mobileNumber',
      'email',
      'linkedGoogleEmail',
      'address',
      'photoUrl',
      'status',
      'nominee',
      'nomineeRelation',
      'nomineePhone',
      'nomineeNid',
      'bankName',
      'accountNumber',
      'bankBranch',
      'routingNumber',
      'bkashNumber',
      'nagadNumber',
      'lossShareTerms',
      'joinedDate',
    ];

    for (const key of allowedKeys) {
      if (updates[key] !== undefined && updates[key] !== (partner as any)[key]) {
        auditEntries.push({
          id: `LOG-PROF-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          timestamp,
          adminId: actor,
          field: String(key),
          oldValue: String((partner as any)[key] ?? ''),
          newValue: String(updates[key] ?? ''),
          reason: changeReason,
        });
        (partner as any)[key] = updates[key];
      }
    }

    partner.profileAuditLogs = [...auditEntries, ...partner.profileAuditLogs];
    this.savePartners();

    if (
      updates.mobileNumber !== undefined ||
      updates.email !== undefined ||
      updates.linkedGoogleEmail !== undefined
    ) {
      void cloudSyncService.syncPartnerUserIdChange(partner, partner.loginUserId);
    }

    if (updates.status !== undefined && updates.status !== prevStatus) {
      shareRecalcHook?.('POLICY_UPDATE', `${partner.partnerName}-এর স্ট্যাটাস "${updates.status}"-এ পরিবর্তিত হওয়ায় শেয়ার পুনঃসমন্বয়`);
    }

    return {
      success: true,
      message: `পার্টনার ${partner.partnerName}-এর প্রোফাইল সফলভাবে আপডেট করা হয়েছে।`,
      partner,
    };
  }


  // SUPER_ADMIN Partner ID Change with Complete Cascading Migration & History Tracking
  public updatePartnerId(
    currentId: string,
    newId: string,
    actor: string,
    reason: string
  ): { success: boolean; message: string } {
    const cleanNewId = newId.trim().toUpperCase();
    if (!cleanNewId || cleanNewId.length < 3 || /\s/.test(cleanNewId)) {
      return { success: false, message: 'নতুন পার্টনার আইডি কমপক্ষে ৩ অক্ষরের হতে হবে এবং স্পেস থাকা যাবে না।' };
    }

    // Check duplicate against current IDs and loginUserIds of other partners
    const existing = this.partners.find(
      (p) =>
        p.id !== currentId &&
        (p.id.toUpperCase() === cleanNewId || (p.loginUserId && p.loginUserId.toUpperCase() === cleanNewId))
    );
    if (existing) {
      return { success: false, message: `আইডি "${cleanNewId}" ইতিমধ্যেই ব্যবহৃত হচ্ছে। ভিন্ন আইডি নির্বাচন করুন।` };
    }

    const partner = this.partners.find((p) => p.id === currentId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };
    if (partner.id === cleanNewId) {
      return { success: true, message: `পার্টনার আইডি ইতিমধ্যেই "${cleanNewId}" রয়েছে।` };
    }

    const oldId = partner.id;
    const log: PartnerIdChangeLog = {
      oldId,
      newId: cleanNewId,
      changedBy: actor,
      changedAt: new Date().toISOString(),
      reason: reason || 'অফিস কর্তৃক আইডি সংশোধন',
    };

    if (!partner.previousIds) partner.previousIds = [];
    partner.previousIds.unshift(log);
    partner.id = cleanNewId;

    // Cascade update across all in-memory stores
    this.investments.forEach((inv) => {
      if (inv.partnerId === oldId) inv.partnerId = cleanNewId;
    });
    this.withdrawals.forEach((wth) => {
      if (wth.partnerId === oldId) wth.partnerId = cleanNewId;
    });
    this.requests.forEach((req) => {
      if (req.partnerId === oldId) req.partnerId = cleanNewId;
    });
    this.distributions.forEach((dist) => {
      (dist.partnerShares || []).forEach((s) => {
        if (s.partnerId === oldId) s.partnerId = cleanNewId;
      });
    });
    this.profitAllocations.forEach((pa) => {
      if (pa.partnerId === oldId) pa.partnerId = cleanNewId;
    });
    this.profitPayments.forEach((pp) => {
      if (pp.partnerId === oldId) pp.partnerId = cleanNewId;
    });
    this.profileRequests.forEach((pr) => {
      if (pr.partnerId === oldId) pr.partnerId = cleanNewId;
    });
    this.supportTickets.forEach((st) => {
      if (st.partnerId === oldId) st.partnerId = cleanNewId;
    });

    // Cascade across external localStorage stores
    const cascadeStorageKey = (storageKey: string, matcher: (item: any) => boolean, updater: (item: any) => any) => {
      try {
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

    cascadeStorageKey(
      'bbl_partner_monthly_contributions',
      (m) => m?.partnerId === oldId,
      (m) => ({ ...m, partnerId: cleanNewId, id: m.monthKey ? `MC-${cleanNewId}-${m.monthKey}` : m.id })
    );
    cascadeStorageKey(
      'bbl_partner_share_snapshots_v1',
      (s) => s?.partnerId === oldId,
      (s) => ({ ...s, partnerId: cleanNewId })
    );
    const rcpChanged = cascadeStorageKey(
      'bbl_partner_receipts_v1',
      (r) => r?.memberId === oldId,
      (r) => ({ ...r, memberId: cleanNewId })
    );
    cascadeStorageKey(
      'bbl_partner_certificates_v2',
      (c) => c?.partnerId === oldId,
      (c) => ({ ...c, partnerId: cleanNewId })
    );
    cascadeStorageKey(
      'bbl_partner_applications_v1',
      (a) => a?.partnerId === oldId,
      (a) => ({ ...a, partnerId: cleanNewId })
    );
    const trxChanged = cascadeStorageKey(
      'bbl_transactions_v1',
      (t) => t?.referenceType === 'PARTNER' && t?.referenceId === oldId,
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

    unmarkDocDeletedTombstone('partners', cleanNewId);
    markDocDeletedTombstones('partners', [oldId]);

    this.savePartners();
    this.saveInvestments();
    this.saveWithdrawals();
    this.saveRequests();
    this.saveDistributions();
    this.saveProfitAllocations();
    this.saveProfitPayments();
    this.saveProfileRequests();
    this.saveSupportTickets();

    shareRecalcHook?.('MANUAL_RECALC', `পার্টনার আইডি ${oldId} থেকে ${cleanNewId}-এ পরিবর্তনের পর পুনঃসমন্বয়`);

    if (typeof window !== 'undefined') {
      if (rcpChanged) window.dispatchEvent(new CustomEvent('bbl_receipts_updated'));
      if (trxChanged) window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
    }

    void cloudSyncService.syncPartnerUserIdChange(partner, oldId).then((ok) => {
      if (!ok) {
        const emailCand =
          partner.email && !String(partner.email).toLowerCase().endsWith('@somiti.org') ? partner.email : '';
        void cloudSyncService.removeStalePortalLookupKeys(
          [oldId],
          [partner.id, partner.partnerCode, partner.loginUserId, partner.mobileNumber, partner.linkedGoogleEmail, emailCand, partner.portalAuthEmail]
        );
      }
    });

    return { success: true, message: `পার্টনার আইডি সফলভাবে "${oldId}" থেকে "${cleanNewId}"-এ পরিবর্তন এবং সকল লেজার ও রসিদ সমন্বয় করা হয়েছে।` };
  }

  // --- INVESTMENTS MANAGEMENT ---
  public getAllInvestments(): PartnerInvestmentRecord[] {
    return [...this.investments];
  }

  public getInvestmentsByPartner(partnerId: string): PartnerInvestmentRecord[] {
    const aliases = this.getPartnerAliasSet(partnerId);
    return this.investments.filter(
      (inv) => aliases.has(String(inv.partnerId || '').trim()) || (inv.partnerCode && aliases.has(inv.partnerCode.trim()))
    );
  }

  public getNextPartnerReceiptNumber(): string {
    let maxSerial = getPartnerReceiptSerialFloor();
    const consider = (val?: string) => {
      if (!val) return;
      const clean = normalizeReceiptAscii(val);
      if (/^\d{1,7}$/.test(clean)) {
        const n = parseInt(clean, 10);
        if (n > maxSerial) maxSerial = n;
      }
    };

    this.investments.forEach((i) => {
      if (i && i.approvalStatus !== 'REJECTED' && (Number(i.amount) || 0) > 0) {
        consider(i.generatedReceiptNumber);
      }
    });
    this.withdrawals.forEach((w) => {
      if (w && w.status !== 'REJECTED') {
        consider(w.generatedReceiptNumber);
      }
    });
    this.profitPayments.forEach((p) => {
      if (p && p.status !== 'REVERSED') {
        consider(p.receiptNumber);
      }
    });
    this.requests.forEach((r) => {
      if (r && r.status !== 'REJECTED') {
        consider(r.generatedReceiptNumber);
      }
    });
    this.distributions.forEach((d) => {
      if (d && d.status !== 'DRAFT') {
        (d.partnerShares || []).forEach((s) => consider(s.receiptNumber));
      }
    });

    try {
      const raw = localStorage.getItem('bbl_partner_receipts_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((r: any) => {
            if (r && r.postedStatus !== 'REVERSED' && (Number(r.amount) || 0) > 0) {
              consider(r?.receiptNumber);
            }
          });
        }
      }
    } catch {}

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

    const hit = (val?: string) => {
      const clean = normalizeReceiptAscii(val);
      return Boolean(clean) && clean === target && clean !== ignore;
    };

    if (
      this.investments.some(
        (i) => i && i.approvalStatus !== 'REJECTED' && (Number(i.amount) || 0) > 0 && hit(i.generatedReceiptNumber)
      )
    ) {
      return true;
    }
    if (this.withdrawals.some((w) => w && w.status !== 'REJECTED' && hit(w.generatedReceiptNumber))) {
      return true;
    }
    if (this.profitPayments.some((p) => p && p.status !== 'REVERSED' && hit(p.receiptNumber))) {
      return true;
    }
    if (this.requests.some((r) => r && r.status !== 'REJECTED' && hit(r.generatedReceiptNumber))) {
      return true;
    }
    if (
      this.distributions.some(
        (d) => d && d.status !== 'DRAFT' && (d.partnerShares || []).some((s) => hit(s.receiptNumber))
      )
    ) {
      return true;
    }

    try {
      const raw = localStorage.getItem('bbl_partner_receipts_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed) &&
          parsed.some(
            (r: any) =>
              r &&
              r.postedStatus !== 'REVERSED' &&
              (Number(r.amount) || 0) > 0 &&
              hit(r?.receiptNumber) &&
              !isPartnerReceiptNumberRetired(r?.receiptNumber)
          )
        ) {
          return true;
        }
      }
    } catch {}

    return false;
  }

  public renamePartnerReceiptNumber(oldNo: string, newNo: string): void {
    const cleanOld = normalizeReceiptAscii(oldNo);
    const cleanNew = normalizeReceiptAscii(newNo);
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
    unretirePartnerReceiptNumber(cleanNew);

    let invChanged = false;
    this.investments.forEach((i) => {
      if (normalizeReceiptAscii(i.generatedReceiptNumber) === cleanOld) {
        i.generatedReceiptNumber = cleanNew;
        invChanged = true;
      }
    });
    if (invChanged) this.saveInvestments();

    let wthChanged = false;
    this.withdrawals.forEach((w) => {
      if (normalizeReceiptAscii(w.generatedReceiptNumber) === cleanOld) {
        w.generatedReceiptNumber = cleanNew;
        wthChanged = true;
      }
    });
    if (wthChanged) this.saveWithdrawals();

    let payChanged = false;
    this.profitPayments.forEach((p) => {
      if (normalizeReceiptAscii(p.receiptNumber) === cleanOld) {
        p.receiptNumber = cleanNew;
        payChanged = true;
      }
    });
    if (payChanged) this.saveProfitPayments();

    let reqChanged = false;
    this.requests.forEach((r) => {
      if (normalizeReceiptAscii(r.generatedReceiptNumber) === cleanOld) {
        r.generatedReceiptNumber = cleanNew;
        reqChanged = true;
      }
    });
    if (reqChanged) this.saveRequests();

    let distChanged = false;
    this.distributions.forEach((d) => {
      (d.partnerShares || []).forEach((s) => {
        if (normalizeReceiptAscii(s.receiptNumber) === cleanOld) {
          s.receiptNumber = cleanNew;
          distChanged = true;
        }
      });
    });
    if (distChanged) this.saveDistributions();

    try {
      const rawTrx = localStorage.getItem('bbl_transactions_v1');
      if (rawTrx) {
        const parsed = JSON.parse(rawTrx);
        if (Array.isArray(parsed)) {
          let trxChanged = false;
          const updated = parsed.map((t: any) => {
            if (t?.referenceType === 'PARTNER' && normalizeReceiptAscii(t?.receiptNumber) === cleanOld) {
              trxChanged = true;
              return { ...t, receiptNumber: cleanNew };
            }
            return t;
          });
          if (trxChanged) {
            persistLedgerJsonLocalAndIdb('bbl_transactions_v1', updated);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('bbl_transactions_updated'));
            }
          }
        }
      }
    } catch {}
  }

  public getInvestmentByIdOrReceipt(idOrReceiptNo: string): PartnerInvestmentRecord | undefined {
    const clean = (idOrReceiptNo || '').trim();
    const cleanAscii = normalizeReceiptAscii(idOrReceiptNo);
    if (!clean) return undefined;
    const matches = (i: PartnerInvestmentRecord) =>
      i.id === clean ||
      i.generatedReceiptNumber === clean ||
      normalizeReceiptAscii(i.generatedReceiptNumber) === cleanAscii ||
      i.postedTransactionId === clean;
    return (
      this.investments.find((i) => matches(i) && i.approvalStatus !== 'REJECTED') ||
      this.investments.find(matches)
    );
  }

  public persistInvestments(skipEmit = false): void {
    this.saveInvestments(skipEmit);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bbl_partners_updated'));
    }
  }

  public persistPartnerPaymentRequests(): void {
    this.saveRequests();
  }

  public removeInvestmentsByIds(ids: string[]): PartnerInvestmentRecord[] {
    const idSet = new Set(ids.map((x) => String(x || '').trim()).filter(Boolean));
    if (idSet.size === 0) return [];
    const removed: PartnerInvestmentRecord[] = [];
    this.investments = this.investments.filter((i) => {
      if (idSet.has(i.id)) {
        removed.push(i);
        return false;
      }
      return true;
    });
    if (removed.length > 0) {
      markDocDeletedTombstones(
        'partner_records',
        removed.map((i) => sanitizeCloudDocId(`INVESTMENT_${i.id}`, 'INVESTMENT'))
      );
      this.saveInvestments();
    }
    return removed;
  }

  public removeWithdrawalsByIds(ids: string[]): PartnerCapitalWithdrawalRecord[] {
    const idSet = new Set(ids.map((x) => String(x || '').trim()).filter(Boolean));
    if (idSet.size === 0) return [];
    const removed: PartnerCapitalWithdrawalRecord[] = [];
    this.withdrawals = this.withdrawals.filter((w) => {
      if (idSet.has(w.id)) {
        removed.push(w);
        return false;
      }
      return true;
    });
    if (removed.length > 0) {
      markDocDeletedTombstones(
        'partner_records',
        removed.map((w) => sanitizeCloudDocId(`WITHDRAWAL_${w.id}`, 'WITHDRAWAL'))
      );
      this.saveWithdrawals();
    }
    return removed;
  }

  public removeProfitPaymentsByIds(ids: string[]): PartnerProfitPaymentRecord[] {
    const idSet = new Set(ids.map((x) => String(x || '').trim()).filter(Boolean));
    if (idSet.size === 0) return [];
    const removed: PartnerProfitPaymentRecord[] = [];
    this.profitPayments = this.profitPayments.filter((p) => {
      if (idSet.has(p.id)) {
        removed.push(p);
        return false;
      }
      return true;
    });
    if (removed.length > 0) {
      markDocDeletedTombstones(
        'partner_records',
        removed.map((p) => sanitizeCloudDocId(`PROFIT_PAYMENT_${p.id}`, 'PROFIT_PAYMENT'))
      );
      this.saveProfitPayments();
    }
    return removed;
  }

  public removeRequestsByPredicate(predicate: (req: any) => boolean): any[] {
    const removed: any[] = [];
    this.requests = this.requests.filter((r) => {
      if (predicate(r)) {
        removed.push(r);
        return false;
      }
      return true;
    });
    if (removed.length > 0) {
      markDocDeletedTombstones(
        'partner_records',
        removed.map((r) => sanitizeCloudDocId(`PARTNER_REQUEST_${r.id}`, 'PARTNER_REQUEST'))
      );
      this.saveRequests();
    }
    return removed;
  }

  public removeReceiptFromDistributions(
    receiptNumbers: string[],
    trxIds: string[]
  ): { touchedPartnerIds: string[]; profitDeltasByPartner: Map<string, { earned: number; withdrawn: number; balance: number }>; removedDistributionDocIds: string[] } {
    const rcpSet = new Set(receiptNumbers.map((x) => String(x || '').trim()).filter(Boolean));
    const trxSet = new Set(trxIds.map((x) => String(x || '').trim()).filter(Boolean));
    const touchedPartnerIds = new Set<string>();
    const profitDeltasByPartner = new Map<string, { earned: number; withdrawn: number; balance: number }>();
    const removedDistributionDocIds: string[] = [];

    if (rcpSet.size === 0 && trxSet.size === 0) {
      return { touchedPartnerIds: [], profitDeltasByPartner, removedDistributionDocIds };
    }

    let distChanged = false;
    const nextDistributions: PartnerProfitDistributionRecord[] = [];

    for (const d of this.distributions) {
      const shares = Array.isArray(d.partnerShares) ? d.partnerShares : [];
      const keptShares = shares.filter((s) => {
        const sRcp = String(s.receiptNumber || '').trim();
        const sTrx = String(s.transactionId || '').trim();
        const hit = (sRcp && rcpSet.has(sRcp)) || (sTrx && trxSet.has(sTrx));
        if (hit) {
          distChanged = true;
          const amt = Number(s.currentDistributionAmount) || 0;
          if (s.partnerId) {
            touchedPartnerIds.add(s.partnerId);
            const cur = profitDeltasByPartner.get(s.partnerId) || { earned: 0, withdrawn: 0, balance: 0 };
            cur.earned += amt;
            if (s.payoutStatus === 'PAID') {
              cur.withdrawn += amt;
            } else {
              cur.balance += amt;
            }
            profitDeltasByPartner.set(s.partnerId, cur);
          }
          return false;
        }
        return true;
      });

      if (keptShares.length === 0 && shares.length > 0) {
        distChanged = true;
        if (d.id) {
          removedDistributionDocIds.push(sanitizeCloudDocId(`DISTRIBUTION_${d.id}`, 'DISTRIBUTION'));
        }
      } else {
        if (keptShares.length !== shares.length) {
          nextDistributions.push({
            ...d,
            partnerShares: keptShares,
            totalDistributedAmount: keptShares.reduce((sum, s) => sum + (Number(s.currentDistributionAmount) || 0), 0),
          });
        } else {
          nextDistributions.push(d);
        }
      }
    }

    if (distChanged) {
      this.distributions = nextDistributions;
      if (removedDistributionDocIds.length > 0) {
        markDocDeletedTombstones('partner_records', removedDistributionDocIds);
      }
      this.saveDistributions();
    }

    return {
      touchedPartnerIds: Array.from(touchedPartnerIds),
      profitDeltasByPartner,
      removedDistributionDocIds,
    };
  }

  public recordInvestment(params: {
    partnerId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    date?: string;
    createdAt?: string;
    previousDeposit?: number;
    totalDepositAfter?: number;
    transactionReference?: string;
    transactionId?: string;
    receiptNumber?: string;
    purpose: string;
    businessId?: string;
    businessName?: string;
    supportingDocuments?: string[];
    actor: string;
    notes?: string;
  }): {
    success: boolean;
    message: string;
    investment?: PartnerInvestmentRecord;
    transaction?: TransactionRecord;
  } {
    const partner = this.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    if (params.amount <= 0) {
      return { success: false, message: 'বিনিয়োগের পরিমাণ ০ টাকার বেশি হতে হবে।' };
    }

    const nowIso = params.createdAt || new Date().toISOString();
    const effectiveDate = params.date?.trim() || nowIso.split('T')[0];
    const cleanRef = params.transactionReference?.trim() || undefined;

    const customRcp = normalizeReceiptAscii(params.receiptNumber);
    if (customRcp && this.isPartnerReceiptNumberUsed(customRcp)) {
      return {
        success: false,
        message: `রসিদ নম্বর "${customRcp}" ইতিমধ্যেই অন্য একটি পার্টনার রসিদে ব্যবহৃত হয়েছে।`,
      };
    }

    const invSig = `INV|${partner.id}|${params.amount}|${params.paymentMethod}|${effectiveDate}|${cleanRef?.toLowerCase() || ''}`;
    const lastInvTs = this.recentActionLocks.get(invSig);
    if (lastInvTs && Date.now() - lastInvTs < 8000) {
      return {
        success: false,
        message: 'একই বিনিয়োগ ইতিমধ্যেই প্রক্রিয়াকরণ হয়েছে। অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করুন।',
      };
    }
    this.recentActionLocks.set(invSig, Date.now());

    const rnd = Math.floor(100 + Math.random() * 900);
    const invId = `INV-${Date.now().toString().slice(-6)}-${rnd}`;
    const trxId = params.transactionId?.trim() || `TRX-PTR-${Date.now().toString().slice(-6)}-${rnd}`;
    const rcpNo = customRcp || this.getNextPartnerReceiptNumber();
    unretirePartnerReceiptNumber(rcpNo);

    const newInv: PartnerInvestmentRecord = {
      id: invId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      date: effectiveDate,
      createdAt: nowIso,
      amount: params.amount,
      previousDeposit: params.previousDeposit,
      totalDepositAfter: params.totalDepositAfter,
      paymentMethod: params.paymentMethod,
      transactionReference: cleanRef,
      purpose: params.purpose,
      businessId: params.businessId || 'MAIN_SOMITI',
      businessName: params.businessName || 'BBL SOMITI মূল তহবিল',
      supportingDocuments: params.supportingDocuments || [],
      approvalStatus: 'APPROVED',
      approvedBy: params.actor,
      approvedAt: nowIso,
      postedTransactionId: trxId,
      generatedReceiptNumber: rcpNo,
      adminNote: params.notes,
    };

    // Update partner capital balance
    partner.equityCapital += params.amount;
    partner.totalAdditionalInvestment += params.amount;
    partner.lastTransactionDate = effectiveDate;

    this.investments.unshift(newInv);
    this.saveInvestments();
    this.savePartners();
    shareRecalcHook?.('DEPOSIT', `${partner.partnerName}-এর মূলধন জমা (৳ ${params.amount.toLocaleString()})`);

    // Double-Entry Ledger Posting (Debit: Cash/Bank, Credit: Partner Equity Capital)
    const debitAccount =
      params.paymentMethod === 'CASH'
        ? '1001-Cash in Hand'
        : params.paymentMethod === 'BANK'
        ? '1002-Bank Account'
        : '1004-MFS Wallet';

    const trx: TransactionRecord = {
      id: trxId,
      date: effectiveDate,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      referenceType: 'PARTNER',
      referenceId: partner.id,
      referenceName: `${partner.partnerName} (${partner.partnerCode})`,
      transactionType: `অংশীদার মূলধন বিনিয়োগ (${params.purpose})`,
      amount: params.amount,
      paymentMethod: params.paymentMethod,
      debitAccount,
      creditAccount: '3001-Partner Equity Capital',
      approvalStatus: 'POSTED',
      approvedBy: params.actor,
      postedBy: `${params.actor} (অংশীদার মডিউল)`,
      receiptNumber: rcpNo,
      auditTrail: `Partner investment ${invId} recorded by ${params.actor}. Capital increased by ৳${params.amount.toLocaleString()}.`,
    };

    return {
      success: true,
      message: `সাফল্যের সাথে ৳ ${params.amount.toLocaleString()} মূলধন বিনিয়োগ লিপিবদ্ধ হয়েছে। ভাউচার: ${rcpNo}`,
      investment: newInv,
      transaction: trx,
    };
  }

  // --- CAPITAL WITHDRAWALS (SEPARATED FROM PROFIT) ---
  public getAllWithdrawals(): PartnerCapitalWithdrawalRecord[] {
    return [...this.withdrawals];
  }

  public getWithdrawalsByPartner(partnerId: string): PartnerCapitalWithdrawalRecord[] {
    const aliases = this.getPartnerAliasSet(partnerId);
    return this.withdrawals.filter(
      (w) => aliases.has(String(w.partnerId || '').trim()) || (w.partnerCode && aliases.has(w.partnerCode.trim()))
    );
  }

  public requestCapitalWithdrawal(params: {
    partnerId: string;
    amount: number;
    reason: string;
    paymentMethod: PaymentMethod;
    bankAccountOrWallet?: string;
  }): { success: boolean; message: string; record?: PartnerCapitalWithdrawalRecord } {
    const partner = this.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    if (params.amount <= 0) {
      return { success: false, message: 'টাকার পরিমাণ ০-এর বেশি হতে হবে।' };
    }

    if (params.amount > partner.equityCapital) {
      return { success: false, message: `উত্তোলনের পরিমাণ বর্তমান মূলধন (৳ ${partner.equityCapital.toLocaleString()})-এর বেশি হতে পারবে না।` };
    }

    const wthId = `WTH-${Date.now().toString().slice(-6)}`;
    const record: PartnerCapitalWithdrawalRecord = {
      id: wthId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      date: new Date().toISOString().split('T')[0],
      requestedAmount: params.amount,
      reason: params.reason || 'চুক্তি অনুযায়ী মূলধন ফেরত',
      currentCapitalBalance: partner.equityCapital,
      withdrawableAllowed: partner.equityCapital,
      paymentMethod: params.paymentMethod,
      bankAccountOrWallet: params.bankAccountOrWallet || partner.accountNumber || partner.bkashNumber,
      status: 'PENDING',
    };

    this.withdrawals.unshift(record);
    this.saveWithdrawals();

    broadcastNotificationEvent({
      id: record.id,
      kind: 'PARTNER_REQUEST',
      title: `পার্টনার উত্তোলন আবেদন: ${partner.partnerName}`,
      message: `৳ ${params.amount.toLocaleString()} মূলধন/ব্যালেন্স উত্তোলনের আবেদন অনুমোদনের অপেক্ষায়।`,
      audience: 'STAFF',
      priority: 'HIGH',
    });

    return {
      success: true,
      message: 'মূলধন প্রত্যাহারের আবেদন দাখিল হয়েছে। পরিচালনা পর্ষদের যাচাই ও অনুমোদনের পর পরিশোধ হবে।',
      record,
    };
  }

  public approveCapitalWithdrawal(
    withdrawalId: string,
    actor: string,
    reviewNote: string = 'যাচাই ও অনুমোদন সম্পন্ন'
  ): {
    success: boolean;
    message: string;
    receiptNumber?: string;
    transaction?: TransactionRecord;
  } {
    const record = this.withdrawals.find((w) => w.id === withdrawalId);
    if (!record) return { success: false, message: 'আবেদন খুঁজে পাওয়া যায়নি।' };
    if (record.status !== 'PENDING') return { success: false, message: 'আবেদনটি ইতিমধ্যে নিষ্পত্তি করা হয়েছে।' };

    const partner = this.getPartnerById(record.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার খুঁজে পাওয়া যায়নি।' };

    const receiptNo = this.getNextPartnerReceiptNumber();
    unretirePartnerReceiptNumber(receiptNo);
    const trxId = `TRX-PTR-WTH-${Date.now().toString().slice(-6)}`;
    const now = new Date();

    // Deduct capital
    partner.equityCapital = Math.max(0, partner.equityCapital - record.requestedAmount);
    partner.totalCapitalReturned = (partner.totalCapitalReturned || 0) + record.requestedAmount;
    partner.lastTransactionDate = now.toISOString().split('T')[0];

    record.status = 'APPROVED';
    record.approvedBy = actor;
    record.approvedAt = now.toISOString();
    record.adminNote = reviewNote;
    record.generatedReceiptNumber = receiptNo;
    record.postedTransactionId = trxId;

    this.saveWithdrawals();
    this.savePartners();
    partnerWaterfallHook?.(
      partner.id,
      actor,
      `${partner.partnerName}-এর মূলধন উত্তোলন (৳ ${record.requestedAmount.toLocaleString()})`
    );
    shareRecalcHook?.('WITHDRAWAL', `${partner.partnerName}-এর মূলধন উত্তোলন (৳ ${record.requestedAmount.toLocaleString()})`);

    // Double-Entry Ledger: Debit Partner Capital Equity, Credit Cash/Bank
    const creditAccount =
      record.paymentMethod === 'CASH'
        ? '1001-Cash in Hand'
        : record.paymentMethod === 'BANK'
        ? '1002-Bank Account'
        : '1004-MFS Wallet';

    const trx: TransactionRecord = {
      id: trxId,
      date: now.toISOString().split('T')[0],
      timestamp: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      referenceType: 'PARTNER',
      referenceId: partner.id,
      referenceName: `${partner.partnerName} (${partner.partnerCode})`,
      transactionType: `অংশীদার মূলধন ফেরত উত্তোলন (Capital Return)`,
      amount: record.requestedAmount,
      paymentMethod: record.paymentMethod,
      debitAccount: '3001-Partner Equity Capital',
      creditAccount,
      approvalStatus: 'POSTED',
      approvedBy: actor,
      postedBy: `${actor} (অনুমোদন)`,
      receiptNumber: receiptNo,
      auditTrail: `Capital withdrawal ${withdrawalId} approved by ${actor}. Capital reduced by ৳${record.requestedAmount.toLocaleString()}.`,
    };

    appendTransactionIfMissingLocal(trx);

    return {
      success: true,
      message: `সাফল্যের সাথে ৳ ${record.requestedAmount.toLocaleString()} মূলধন ফেরত অনুমোদন ও পোস্টিং সম্পন্ন হয়েছে।`,
      receiptNumber: receiptNo,
      transaction: trx,
    };
  }

  public rejectCapitalWithdrawal(
    withdrawalId: string,
    actor: string,
    reason: string = 'তথ্য অসামঞ্জস্যপূর্ণ বা অনুমোদনযোগ্য নয়'
  ): { success: boolean; message: string } {
    const record = this.withdrawals.find((w) => w.id === withdrawalId);
    if (!record) return { success: false, message: 'আবেদন খুঁজে পাওয়া যায়নি।' };
    if (record.status !== 'PENDING') return { success: false, message: 'আবেদনটি ইতিমধ্যে নিষ্পত্তি করা হয়েছে।' };

    record.status = 'REJECTED';
    record.approvedBy = actor;
    record.approvedAt = new Date().toISOString();
    record.adminNote = reason;
    this.saveWithdrawals();

    return {
      success: true,
      message: 'পার্টনারের উত্তোলন আবেদন বাতিল করা হয়েছে।',
    };
  }

  // --- PROFIT DISTRIBUTION WIZARD ---
  public getAllDistributions(): PartnerProfitDistributionRecord[] {
    return [...this.distributions];
  }

  public runProfitDistribution(params: {
    distributionCode?: string;
    businessId: string;
    businessName: string;
    period: string;
    startDate: string;
    endDate: string;
    totalRevenue: number;
    totalCostAndExpense: number;
    statutoryReservePercent: number; // e.g. 10
    calculationMethod: 'NET_PROFIT_SHARE' | 'EQUITY_RATIO' | 'FIXED_AGREEMENT';
    payoutMode: 'PAYOUT_IMMEDIATE' | 'ALLOCATE_TO_BALANCE';
    paymentMethod: PaymentMethod;
    actor: string;
    notes?: string;
  }): {
    success: boolean;
    message: string;
    distribution?: PartnerProfitDistributionRecord;
    transactions?: TransactionRecord[];
  } {
    const netProfit = Math.max(0, params.totalRevenue - params.totalCostAndExpense);
    if (netProfit <= 0) {
      return { success: false, message: 'বন্টনযোগ্য কোনো প্রকৃত নীট লাভ নেই (আয় ব্যয়ের চেয়ে কম বা সমান)।' };
    }

    const reserveAmount = (netProfit * (params.statutoryReservePercent || 10)) / 100;
    const distributable = Math.max(0, netProfit - reserveAmount);

    if (distributable <= 0) {
      return { success: false, message: 'রিজার্ভ কর্তনের পর বন্টনযোগ্য লাভ অবশিষ্ট নেই।' };
    }

    const activePartners = this.partners.filter((p) => p.status === 'ACTIVE');
    if (activePartners.length === 0) {
      return { success: false, message: 'কোনো সক্রিয় পার্টনার পাওয়া যায়নি।' };
    }
    shareRecalcHook?.('MANUAL_RECALC', 'মুনাফা বণ্টনের পূর্বে মূলধনভিত্তিক শেয়ার পুনঃযাচাই');

    const distId = `DIST-${Date.now().toString().slice(-6)}`;
    const code = params.distributionCode || `DIS-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const effectiveDate = new Date().toISOString().split('T')[0];
    const generatedTrxs: TransactionRecord[] = [];

    let nextSeqInt = parseInt(this.getNextPartnerReceiptNumber(), 10) || 1;
    const partnerShares = activePartners.map((partner) => {
      const shareRate = partner.sharePercent ?? partner.agreedProfitSharePercent ?? 0;
      const shareAmount = Math.round((distributable * shareRate) / 100);
      while (isPartnerReceiptNumberRetired(String(nextSeqInt))) {
        nextSeqInt += 1;
      }
      const receiptNo = String(nextSeqInt++);
      unretirePartnerReceiptNumber(receiptNo);
      const trxId = `TRX-PR-${Date.now().toString().slice(-5)}-${partner.partnerCode}`;

      // Update partner profit stats
      partner.totalProfitEarned += shareAmount;
      if (params.payoutMode === 'PAYOUT_IMMEDIATE') {
        partner.totalProfitWithdrawn += shareAmount;
      } else {
        partner.currentProfitBalance += shareAmount;
      }
      partner.lastTransactionDate = effectiveDate;

      // Create transaction
      const trx: TransactionRecord = {
        id: trxId,
        date: effectiveDate,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        referenceType: 'PARTNER',
        referenceId: partner.id,
        referenceName: `${partner.partnerName} (${partner.partnerCode})`,
        transactionType: `লভ্যাংশ বন্টন (${params.period})`,
        amount: shareAmount,
        paymentMethod: params.paymentMethod,
        debitAccount: '4001-Loan & Business Profit Reserve',
        creditAccount: params.payoutMode === 'PAYOUT_IMMEDIATE' ? '1002-Bank Account' : '2005-Partner Profit Payable',
        approvalStatus: 'POSTED',
        approvedBy: params.actor,
        postedBy: `${params.actor} (অংশীদার মুনাফা বন্টন)`,
        receiptNumber: receiptNo,
        auditTrail: `Profit share ৳${shareAmount.toLocaleString()} (${shareRate}%) allocated under ${code}.`,
      };
      generatedTrxs.push(trx);

      return {
        partnerId: partner.id,
        partnerName: partner.partnerName,
        profitSharePercent: shareRate,
        eligibleShareAmount: shareAmount,
        previouslyDistributedAmount: 0,
        currentDistributionAmount: shareAmount,
        paymentMethod: params.paymentMethod,
        payoutStatus: (params.payoutMode === 'PAYOUT_IMMEDIATE' ? 'PAID' : 'ALLOCATED_TO_BALANCE') as any,
        receiptNumber: receiptNo,
        transactionId: trxId,
      };
    });

    const totalDistributed = partnerShares.reduce((sum, p) => sum + p.currentDistributionAmount, 0);

    const distRecord: PartnerProfitDistributionRecord = {
      id: distId,
      distributionCode: code,
      businessId: params.businessId,
      businessName: params.businessName,
      period: params.period,
      startDate: params.startDate,
      endDate: params.endDate,
      totalBusinessRevenue: params.totalRevenue,
      totalBusinessCostAndExpense: params.totalCostAndExpense,
      actualNetProfit: netProfit,
      statutoryReservePercent: params.statutoryReservePercent,
      statutoryReserveAmount: reserveAmount,
      distributableProfit: distributable,
      calculationMethod: params.calculationMethod,
      partnerShares,
      totalDistributedAmount: totalDistributed,
      distributedBy: params.actor,
      distributedAt: new Date().toISOString(),
      status: 'COMPLETED',
      notes: params.notes,
    };

    this.distributions.unshift(distRecord);
    this.saveDistributions();
    this.savePartners();

    return {
      success: true,
      message: `সাফল্যের সাথে ${code}-এর অধীনে সর্বমোট ৳ ${totalDistributed.toLocaleString()} মুনাফা বন্টন ও পোস্টিং সম্পন্ন হয়েছে।`,
      distribution: distRecord,
      transactions: generatedTrxs,
    };
  }

  // --- PROFIT PAYOUT (From remaining payable balance) ---
  public recordProfitPayout(
    partnerId: string,
    amount: number,
    method: PaymentMethod,
    note: string
  ): { success: boolean; message: string; receiptNo?: string; transaction?: TransactionRecord } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি' };

    if (amount <= 0) {
      return { success: false, message: 'টাকার পরিমাণ ০-এর বেশি হতে হবে।' };
    }

    if (amount > partner.currentProfitBalance) {
      return { success: false, message: `উত্তোলনের পরিমাণ প্রাপ্য ব্যালেন্স (৳ ${partner.currentProfitBalance.toLocaleString()})-এর বেশি হতে পারবে না।` };
    }

    const receiptNo = this.getNextPartnerReceiptNumber();
    unretirePartnerReceiptNumber(receiptNo);
    const trxId = `TRX-PO-${Date.now().toString().slice(-6)}`;
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];

    partner.currentProfitBalance = Math.max(0, partner.currentProfitBalance - amount);
    partner.totalProfitWithdrawn += amount;
    partner.lastTransactionDate = dateStr;
    this.savePartners();

    const trx: TransactionRecord = {
      id: trxId,
      date: dateStr,
      timestamp: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      referenceType: 'PARTNER',
      referenceId: partner.id,
      referenceName: `${partner.partnerName} (${partner.partnerCode})`,
      transactionType: `অংশীদার মুনাফা পরিশোধ/উত্তোলন`,
      amount,
      paymentMethod: method,
      debitAccount: '2005-Partner Profit Payable',
      creditAccount: method === 'CASH' ? '1001-Cash in Hand' : '1002-Bank Account',
      approvalStatus: 'POSTED',
      approvedBy: 'সমিতি কর্তৃপক্ষ',
      postedBy: 'সিস্টেম পোস্টিং',
      receiptNumber: receiptNo,
      auditTrail: `Profit payout of ৳${amount.toLocaleString()} paid to ${partner.partnerName} (${partner.id}) via ${method}. ${note}`,
    };

    appendTransactionIfMissingLocal(trx);

    return {
      success: true,
      message: `পার্টনার ${partner.partnerName}-কে ৳ ${amount.toLocaleString()} মুনাফা বিতরণ সম্পন্ন হয়েছে। রসিদ: ${receiptNo}`,
      receiptNo,
      transaction: trx,
    };
  }

  public allocatePartnerProfit(partnerId: string, amount: number, note: string): { success: boolean; message: string } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি' };

    partner.currentProfitBalance += amount;
    partner.totalProfitEarned += amount;
    this.savePartners();
    return { success: true, message: `পার্টনার ${partner.partnerName}-কে ৳ ${amount.toLocaleString()} মুনাফা প্রদানযোগ্য হিসেবে যুক্ত করা হয়েছে। (${note})` };
  }

  // --- SUPER_ADMIN PROFIT ALLOCATION SUITE ---
  public getAllProfitAllocations(): PartnerProfitAllocationRecord[] {
    return [...this.profitAllocations];
  }

  public getProfitAllocationsByPartner(partnerId: string): PartnerProfitAllocationRecord[] {
    const aliases = this.getPartnerAliasSet(partnerId);
    return this.profitAllocations.filter(
      (a) => aliases.has(String(a.partnerId || '').trim()) || (a.partnerCode && aliases.has(a.partnerCode.trim()))
    );
  }

  public allocatePartnerProfits(params: {
    allocations: { partnerId: string; amount: number }[];
    period: string;
    reason: string;
    description: string;
    actor: string;
  }): { success: boolean; message: string; allocations: PartnerProfitAllocationRecord[] } {
    if (!params.allocations || params.allocations.length === 0) {
      return { success: false, message: 'কমপক্ষে একজন অংশীদার নির্বাচন করুন।', allocations: [] };
    }

    const dateStr = new Date().toISOString().split('T')[0];
    const created: PartnerProfitAllocationRecord[] = [];

    for (let i = 0; i < params.allocations.length; i++) {
      const item = params.allocations[i];
      if (item.amount <= 0) continue;
      const partner = this.getPartnerById(item.partnerId);
      if (!partner) continue;

      const id = `PAL-${Date.now().toString().slice(-6)}-${i + 1}`;
      const trxId = `TRX-PAL-${Date.now().toString().slice(-6)}-${i + 1}`;

      partner.totalProfitEarned += item.amount;
      partner.currentProfitBalance += item.amount;
      partner.profitAssignedMode = 'FIXED';
      partner.profitAssignedAmount = (partner.profitAssignedAmount || 0) + item.amount;
      partner.profitPeriod = params.period;
      partner.lastTransactionDate = dateStr;

      const record: PartnerProfitAllocationRecord = {
        id,
        partnerId: partner.id,
        partnerName: partner.partnerName,
        partnerCode: partner.partnerCode,
        period: params.period,
        allocatedAmount: item.amount,
        allocationDate: dateStr,
        reason: params.reason,
        description: params.description,
        status: 'POSTED',
        approvedBy: params.actor,
        postedTransactionId: trxId,
      };

      created.push(record);
      this.profitAllocations.unshift(record);
    }

    this.savePartners();
    this.saveProfitAllocations();

    const totalAmt = created.reduce((s, a) => s + a.allocatedAmount, 0);
    return {
      success: true,
      message: `সাফল্যের সাথে ${created.length} জন অংশীদারের জন্য সর্বমোট ৳ ${totalAmt.toLocaleString()} মুনাফা বরাদ্দ ও অনুমোদন করা হয়েছে।`,
      allocations: created,
    };
  }

  public reverseProfitAllocation(
    allocationId: string,
    reason: string,
    actor: string
  ): { success: boolean; message: string } {
    const record = this.profitAllocations.find((a) => a.id === allocationId);
    if (!record) return { success: false, message: 'মুনাফা বরাদ্দের রেকর্ড পাওয়া যায়নি।' };
    if (record.status === 'REVERSED') {
      return { success: false, message: 'এই রেকর্ডটি ইতিপূর্বেই রিভার্স/সমন্বয় করা হয়েছে।' };
    }

    const partner = this.getPartnerById(record.partnerId);
    if (partner) {
      partner.totalProfitEarned = Math.max(0, partner.totalProfitEarned - record.allocatedAmount);
      partner.currentProfitBalance = Math.max(0, partner.currentProfitBalance - record.allocatedAmount);
      if (typeof partner.profitAssignedAmount === 'number') {
        partner.profitAssignedAmount = Math.max(0, partner.profitAssignedAmount - record.allocatedAmount);
      }
      this.savePartners();
    }

    record.status = 'REVERSED';
    record.reversalReason = reason || 'ভুল পোস্টিং সংশোধন রিভার্সাল';
    record.reversedBy = actor;
    record.reversedAt = new Date().toISOString();
    this.saveProfitAllocations();

    return {
      success: true,
      message: `বরাদ্দ রেকর্ড ${record.id} রিভার্স ও সমন্বয় সম্পন্ন হয়েছে। পার্টনার ব্যালেন্স থেকে ৳ ${record.allocatedAmount.toLocaleString()} সমন্বয় করা হয়েছে।`,
    };
  }

  // --- PROFIT PAYMENTS MANAGEMENT ---
  public getAllProfitPayments(): PartnerProfitPaymentRecord[] {
    return [...this.profitPayments];
  }

  public getProfitPaymentsByPartner(partnerId: string): PartnerProfitPaymentRecord[] {
    const aliases = this.getPartnerAliasSet(partnerId);
    return this.profitPayments.filter(
      (pay) => aliases.has(String(pay.partnerId || '').trim()) || (pay.partnerCode && aliases.has(pay.partnerCode.trim()))
    );
  }

  public recordProfitPayment(params: {
    partnerId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    transactionRef?: string;
    notes?: string;
    actor: string;
  }): { success: boolean; message: string; record?: PartnerProfitPaymentRecord } {
    const partner = this.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    if (params.amount <= 0) {
      return { success: false, message: 'টাকার পরিমাণ ০-এর বেশি হতে হবে।' };
    }

    if (params.amount > partner.currentProfitBalance) {
      return {
        success: false,
        message: `পরিশোধের পরিমাণ অবশিষ্ট প্রাপ্য মুনাফা (৳ ${partner.currentProfitBalance.toLocaleString()})-এর বেশি হতে পারবে না।`,
      };
    }

    const dateStr = new Date().toISOString().split('T')[0];
    const payId = `PAY-PR-${Date.now().toString().slice(-6)}`;
    const receiptNo = this.getNextPartnerReceiptNumber();
    unretirePartnerReceiptNumber(receiptNo);

    partner.currentProfitBalance = Math.max(0, partner.currentProfitBalance - params.amount);
    partner.totalProfitWithdrawn += params.amount;
    partner.lastTransactionDate = dateStr;

    const paymentRecord: PartnerProfitPaymentRecord = {
      id: payId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      paymentDate: dateStr,
      amount: params.amount,
      paymentMethod: params.paymentMethod,
      transactionRef: params.transactionRef?.trim() || '',
      receiptNumber: receiptNo,
      paidBy: params.actor,
      notes: params.notes,
      status: 'POSTED',
    };

    this.profitPayments.unshift(paymentRecord);
    this.savePartners();
    this.saveProfitPayments();

    return {
      success: true,
      message: `সাফল্যের সাথে অংশীদার ${partner.partnerName}-কে ৳ ${params.amount.toLocaleString()} মুনাফা পরিশোধ ও ভাউচার (${receiptNo}) তৈরি সম্পন্ন হয়েছে।`,
      record: paymentRecord,
    };
  }

  public reverseProfitPayment(
    paymentId: string,
    reason: string,
    actor: string
  ): { success: boolean; message: string } {
    const pay = this.profitPayments.find((p) => p.id === paymentId);
    if (!pay) return { success: false, message: 'পেমেন্ট রেকর্ড পাওয়া যায়নি।' };
    if (pay.status === 'REVERSED') return { success: false, message: 'এই পেমেন্টটি ইতিমধ্যে রিভার্স করা হয়েছে।' };

    const partner = this.getPartnerById(pay.partnerId);
    if (partner) {
      partner.currentProfitBalance += pay.amount;
      partner.totalProfitWithdrawn = Math.max(0, partner.totalProfitWithdrawn - pay.amount);
      this.savePartners();
    }

    pay.status = 'REVERSED';
    pay.reversalReason = reason || 'ভুল পরিশোধ এন্ট্রি রিভার্সাল';
    pay.reversedBy = actor;
    pay.reversedAt = new Date().toISOString();
    this.saveProfitPayments();

    return {
      success: true,
      message: `পেমেন্ট রেকর্ড ${pay.id} রিভার্স করা হয়েছে এবং পার্টনার প্রাপ্য ব্যালেন্সে ৳ ${pay.amount.toLocaleString()} ফেরত যোগ হয়েছে।`,
    };
  }

  // --- FINANCIAL STATEMENT LEDGER ---
  public getPartnerFinancialStatement(
    partnerId: string,
    startDate?: string,
    endDate?: string
  ): {
    items: PartnerStatementItem[];
    openingCapital: number;
    openingProfit: number;
    closingCapital: number;
    closingProfit: number;
    totalInvested: number;
    totalCapitalReturned: number;
    totalProfitAllocated: number;
    totalProfitPaid: number;
  } {
    const partner = this.getPartnerById(partnerId);
    const targetId = partner ? partner.id : partnerId;
    const aliases = this.getPartnerAliasSet(partnerId);
    if (targetId) aliases.add(String(targetId).trim());

    const events: {
      id: string;
      date: string;
      type: 'CAPITAL_DEPOSIT' | 'CAPITAL_RETURN' | 'PROFIT_ALLOCATION' | 'PROFIT_PAYMENT' | 'ADJUSTMENT';
      category: 'CAPITAL' | 'PROFIT';
      description: string;
      reference: string;
      receiptNo?: string;
      debit: number;
      credit: number;
      sortTs?: string;
    }[] = [];

    // 1. Investments (Approved)
    const invs = this.investments.filter(
      (i) => aliases.has(String(i.partnerId || '').trim()) && i.approvalStatus === 'APPROVED'
    );
    invs.forEach((inv) => {
      events.push({
        id: inv.id,
        date: inv.date,
        type: 'CAPITAL_DEPOSIT',
        category: 'CAPITAL',
        description: inv.purpose || 'মূলধন বিনিয়োগ জমা',
        reference: inv.transactionReference || inv.id,
        receiptNo: inv.generatedReceiptNumber,
        credit: inv.amount,
        debit: 0,
        sortTs: inv.createdAt || inv.approvedAt,
      });
    });

    // 2. Capital Withdrawals (Approved)
    const wths = this.withdrawals.filter(
      (w) => aliases.has(String(w.partnerId || '').trim()) && w.status === 'APPROVED'
    );
    wths.forEach((w) => {
      events.push({
        id: w.id,
        date: w.date,
        type: 'CAPITAL_RETURN',
        category: 'CAPITAL',
        description: w.reason || 'অনুমোদিত মূলধন ফেরত',
        reference: w.postedTransactionId || w.id,
        receiptNo: w.generatedReceiptNumber,
        credit: 0,
        debit: w.requestedAmount,
        sortTs: w.approvedAt,
      });
    });

    // 3. Profit Allocations (Non-reversed)
    const allocs = this.profitAllocations.filter(
      (a) => aliases.has(String(a.partnerId || '').trim()) && a.status === 'POSTED'
    );
    allocs.forEach((al) => {
      events.push({
        id: al.id,
        date: al.allocationDate,
        type: 'PROFIT_ALLOCATION',
        category: 'PROFIT',
        description: `${al.reason} (${al.period})`,
        reference: al.postedTransactionId || al.id,
        receiptNo: undefined,
        credit: al.allocatedAmount,
        debit: 0,
      });
    });

    // 4. Profit Payments (Non-reversed)
    const payments = this.profitPayments.filter(
      (p) => aliases.has(String(p.partnerId || '').trim()) && p.status === 'POSTED'
    );
    payments.forEach((pay) => {
      events.push({
        id: pay.id,
        date: pay.paymentDate,
        type: 'PROFIT_PAYMENT',
        category: 'PROFIT',
        description: pay.notes || 'মুনাফা পরিশোধ / উত্তোলন',
        reference: pay.transactionRef || pay.id,
        receiptNo: pay.receiptNumber,
        credit: 0,
        debit: pay.amount,
      });
    });

    // Sort chronologically ascending with deterministic same-day tie-breakers
    events.sort((a, b) => {
      const d = new Date(a.date).getTime() - new Date(b.date).getTime();
      if (d !== 0) return d;
      if (a.sortTs && b.sortTs && a.sortTs !== b.sortTs) {
        return a.sortTs.localeCompare(b.sortTs);
      }
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    let cumCapital = 0;
    let cumProfit = 0;
    let openingCapital = 0;
    let openingProfit = 0;

    const items: PartnerStatementItem[] = [];

    for (const ev of events) {
      const isBeforeStart = startDate && ev.date < startDate;

      if (isBeforeStart) {
        if (ev.category === 'CAPITAL') {
          cumCapital += ev.credit - ev.debit;
        } else {
          cumProfit += ev.credit - ev.debit;
        }
        openingCapital = cumCapital;
        openingProfit = cumProfit;
        continue;
      }

      if (endDate && ev.date > endDate) {
        continue;
      }

      if (ev.category === 'CAPITAL') {
        cumCapital += ev.credit - ev.debit;
      } else {
        cumProfit += ev.credit - ev.debit;
      }

      items.push({
        id: ev.id,
        date: ev.date,
        type: ev.type,
        category: ev.category,
        description: ev.description,
        reference: ev.reference,
        receiptNo: ev.receiptNo,
        debit: ev.debit,
        credit: ev.credit,
        runningBalance: cumCapital + cumProfit,
        runningCapitalBalance: cumCapital,
        runningProfitBalance: cumProfit,
      });
    }

    const totalInvested = items
      .filter((i) => i.type === 'CAPITAL_DEPOSIT')
      .reduce((sum, i) => sum + i.credit, 0);
    const totalCapitalReturned = items
      .filter((i) => i.type === 'CAPITAL_RETURN')
      .reduce((sum, i) => sum + i.debit, 0);
    const totalProfitAllocated = items
      .filter((i) => i.type === 'PROFIT_ALLOCATION')
      .reduce((sum, i) => sum + i.credit, 0);
    const totalProfitPaid = items
      .filter((i) => i.type === 'PROFIT_PAYMENT')
      .reduce((sum, i) => sum + i.debit, 0);

    return {
      items,
      openingCapital,
      openingProfit,
      closingCapital: cumCapital,
      closingProfit: cumProfit,
      totalInvested,
      totalCapitalReturned,
      totalProfitAllocated,
      totalProfitPaid,
    };
  }

  // --- PROFILE UPDATE REQUESTS ---
  public getAllProfileUpdateRequests(): PartnerProfileUpdateRequest[] {
    return [...this.profileRequests];
  }

  public getProfileUpdateRequestsByPartner(partnerId: string): PartnerProfileUpdateRequest[] {
    const p = this.getPartnerById(partnerId);
    const targetId = p ? p.id : partnerId;
    return this.profileRequests.filter((r) => r.partnerId === targetId);
  }

  public submitProfileUpdateRequest(
    partnerId: string,
    fields: { field: string; fieldLabel: string; oldValue: string; newValue: string }[]
  ): { success: boolean; message: string; request?: PartnerProfileUpdateRequest } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    const reqId = `PUR-${Date.now().toString().slice(-6)}`;
    const newReq: PartnerProfileUpdateRequest = {
      id: reqId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      requestDate: new Date().toISOString().split('T')[0],
      fields,
      status: 'PENDING',
    };

    this.profileRequests.unshift(newReq);
    this.saveProfileRequests();

    broadcastNotificationEvent({
      id: newReq.id,
      kind: 'PARTNER_REQUEST',
      title: `পার্টনার প্রোফাইল সংশোধন আবেদন: ${partner.partnerName}`,
      message: `${fields.length}টি তথ্য সংশোধনের অনুরোধ এসেছে।`,
      audience: 'STAFF',
      priority: 'HIGH',
    });

    return {
      success: true,
      message: 'প্রোফাইল সংশোধনের আবেদন দাখিল করা হয়েছে। অনুমোদনের পর তথ্য আপডেট হবে।',
      request: newReq,
    };
  }

  public reviewProfileUpdateRequest(
    requestId: string,
    status: 'APPROVED' | 'REJECTED',
    adminNote: string,
    actor: string
  ): { success: boolean; message: string } {
    const req = this.profileRequests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'আবেদনটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };

    req.status = status;
    req.adminNote = adminNote;
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();

    if (status === 'APPROVED') {
      const partner = this.getPartnerById(req.partnerId);
      if (partner) {
        req.fields.forEach((f) => {
          (partner as any)[f.field] = f.newValue;
        });
        this.savePartners();
      }
    }

    this.saveProfileRequests();
    return {
      success: true,
      message: `প্রোফাইল আবেদনটি সফলভাবে ${status === 'APPROVED' ? 'অনুমোদিত' : 'বাতিল'} হয়েছে।`,
    };
  }

  // --- SUPPORT TICKETS ---
  public getAllSupportTickets(): PartnerSupportTicket[] {
    return [...this.supportTickets];
  }

  public getSupportTicketsByPartner(partnerId: string): PartnerSupportTicket[] {
    const aliases = this.getPartnerAliasSet(partnerId);
    return this.supportTickets.filter((t) => aliases.has(String(t.partnerId || '').trim()));
  }

  public submitSupportTicket(params: {
    partnerId: string;
    subject: string;
    category: 'INVESTMENT' | 'PROFIT' | 'ACCOUNT' | 'PROJECT' | 'OTHER';
    priority: 'NORMAL' | 'HIGH' | 'URGENT';
    message: string;
  }): { success: boolean; message: string; ticket?: PartnerSupportTicket } {
    const partner = this.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    const tktId = `TKT-${Date.now().toString().slice(-6)}`;
    const ticket: PartnerSupportTicket = {
      id: tktId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      subject: params.subject,
      category: params.category,
      priority: params.priority,
      message: params.message,
      createdAt: new Date().toISOString(),
      status: 'OPEN',
    };

    this.supportTickets.unshift(ticket);
    this.saveSupportTickets();

    broadcastNotificationEvent({
      id: ticket.id,
      kind: 'PARTNER_REQUEST',
      title: `পার্টনার সহায়তা টিকেট: ${partner.partnerName}`,
      message: params.subject,
      audience: 'STAFF',
      priority: params.priority,
    });

    return {
      success: true,
      message: 'আপনার সহায়তা বার্তাটি সফলভাবে পাঠানো হয়েছে। সহায়তা দল দ্রুত উত্তর দেবে।',
      ticket,
    };
  }

  public replySupportTicket(
    ticketId: string,
    reply: string,
    actor: string
  ): { success: boolean; message: string } {
    const ticket = this.supportTickets.find((t) => t.id === ticketId);
    if (!ticket) return { success: false, message: 'টিকেট পাওয়া যায়নি।' };

    ticket.reply = reply;
    ticket.repliedAt = new Date().toISOString();
    ticket.repliedBy = actor;
    ticket.status = 'RESOLVED';

    this.saveSupportTickets();
    return { success: true, message: 'টিকেটের উত্তর সফলভাবে পাঠানো হয়েছে এবং স্ট্যাটাস সমাধানকৃত হয়েছে।' };
  }

  // --- SOCIETY NOTICES ---
  public getAllNotices(): SocietyNotice[] {
    return [...this.notices];
  }

  public addNotice(notice: Omit<SocietyNotice, 'id' | 'date'>): { success: boolean; message: string } {
    const newNotice: SocietyNotice = {
      ...notice,
      id: `NOT-${Date.now().toString().slice(-5)}`,
      date: new Date().toISOString().split('T')[0],
    };
    this.notices.unshift(newNotice);
    this.saveNotices();
    return { success: true, message: 'নোটিশ সফলভাবে প্রকাশ করা হয়েছে।' };
  }

  public deleteNotice(noticeId: string): { success: boolean; message: string } {
    markDocDeletedTombstones('partner_records', [`SOCIETY_NOTICE_${noticeId}`]);
    this.notices = this.notices.filter((n) => n.id !== noticeId);
    this.saveNotices();
    return { success: true, message: 'নোটিশ সরানো হয়েছে।' };
  }


  // --- MONTHLY 2,500 DEPOSIT MATRIX ---
  public toggleMonthlyDeposit(
    partnerId: string,
    monthKey: string,
    forceStatus?: 'PAID' | 'MISSED' | 'PENDING'
  ): { success: boolean; message: string; newStatus: string } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি', newStatus: '' };

    if (!partner.monthlyDeposits) partner.monthlyDeposits = {};
    const current = partner.monthlyDeposits[monthKey]?.status || 'PENDING';

    let nextStatus: 'PAID' | 'MISSED' | 'PENDING';
    if (forceStatus) {
      nextStatus = forceStatus;
    } else {
      if (current === 'PENDING') nextStatus = 'PAID';
      else if (current === 'PAID') nextStatus = 'MISSED';
      else nextStatus = 'PENDING';
    }

    const receiptNo = undefined;
    const paidDate = nextStatus === 'PAID' ? new Date().toISOString().split('T')[0] : undefined;

    partner.monthlyDeposits[monthKey] = {
      status: nextStatus,
      paidDate,
      receiptNo,
    };

    this.savePartners();
    return {
      success: true,
      message: `${monthKey} মাসের ২,৫০০ টাকা কিস্তির স্ট্যাটাস "${nextStatus}" হিসেবে সংরক্ষিত হয়েছে।`,
      newStatus: nextStatus,
    };
  }

  // --- DOCUMENTS MANAGEMENT ---
  public addPartnerDocument(partnerId: string, doc: Omit<PartnerDocument, 'id' | 'uploadedAt'>): { success: boolean; message: string } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি' };

    if (!partner.documents) partner.documents = [];
    const normTitle = (doc.title || '').trim().toLowerCase();
    const docId = doc.slotKey
      ? `DOC-${doc.slotKey}-${partner.id}`
      : `DOC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    unmarkDocDeletedTombstone('partner_documents', `${partner.id}__${docId}`);
    unmarkDocDeletedTombstone('partner_documents', `${partner.id}::${docId}`);
    if (doc.slotKey) {
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}__${doc.slotKey}`);
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}::${doc.slotKey}`);
    }

    const nextDoc: PartnerDocument = {
      ...doc,
      title: doc.title.trim(),
      id: docId,
      uploadedAt: new Date().toISOString().split('T')[0],
    };

    const deduped = partner.documents.filter((d) => {
      if (!d) return false;
      if (doc.slotKey && d.slotKey === doc.slotKey) return false;
      if (d.id === docId) return false;
      if (normTitle && (d.category || '') === (doc.category || '') && (d.title || '').trim().toLowerCase() === normTitle) {
        return false;
      }
      return true;
    });
    partner.documents = [nextDoc, ...deduped];

    this.savePartners();
    return { success: true, message: 'ডকুমেন্ট সফলভাবে সংরক্ষণ করা হয়েছে।' };
  }

  public deletePartnerDocument(partnerId: string, docId: string): { success: boolean; message: string } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি' };

    markDocDeletedTombstones('partner_documents', [
      `${partner.id}__${docId}`,
      `${partner.id}::${docId}`,
    ]);
    partner.documents = (partner.documents || []).filter((d) => d.id !== docId);
    this.savePartners();
    return { success: true, message: 'ডকুমেন্ট সরানো হয়েছে।' };
  }

  // --- LEGACY PAYMENT REQUESTS SUPPORT ---
  public getAllPartnerPaymentRequests(): PartnerPaymentRequest[] {
    return [...this.requests];
  }

  public getPartnerPaymentRequests(partnerId: string): PartnerPaymentRequest[] {
    const aliases = this.getPartnerAliasSet(partnerId);
    return this.requests.filter(
      (r) => aliases.has(String(r.partnerId || '').trim()) || (r.partnerCode && aliases.has(r.partnerCode.trim()))
    );
  }

  public updatePartnerJoinedDate(partnerId: string, joinedDate: string): boolean {
    const p = this.getPartnerById(partnerId);
    if (!p) return false;
    p.joinedDate = joinedDate;
    this.savePartners();
    return true;
  }

  public submitPartnerPaymentRequest(params: {
    partnerId: string;
    type: PartnerRequestType;
    requestedAmount: number;
    paymentMethod: PaymentMethod;
    depositDate?: string;
    transactionReference?: string;
    paymentEvidenceUrl?: string;
    bankAccountOrWallet?: string;
    monthKey?: string;
    monthKeys?: string[];
    notes?: string;
    submittedByPartnerId?: string;
    submittedByPartnerName?: string;
    submittedByRole?: 'PARTNER' | 'ADMIN';
  }): { success: boolean; message: string; request?: PartnerPaymentRequest } {
    const partner = this.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    if (params.requestedAmount <= 0) {
      return { success: false, message: 'টাকার পরিমাণ শূন্যের চেয়ে বেশি হতে হবে।' };
    }

    const cleanRef = params.transactionReference?.trim() || undefined;
    const reqSig = `PTRREQ|${partner.id}|${params.type}|${params.requestedAmount}|${params.paymentMethod}|${params.depositDate?.trim() || ''}|${cleanRef?.toLowerCase() || ''}|${params.submittedByPartnerId || ''}`;
    const lastReqTs = this.recentActionLocks.get(reqSig);
    if (lastReqTs && Date.now() - lastReqTs < 12000) {
      const existingPending = this.requests.find(
        (r) =>
          r.partnerId === partner.id &&
          r.type === params.type &&
          r.requestedAmount === params.requestedAmount &&
          r.status === 'PENDING'
      );
      if (existingPending) {
        return {
          success: true,
          message: 'এই পেমেন্ট অনুরোধটি ইতিমধ্যেই পাঠানো হয়েছে (ডুপ্লিকেট সুরক্ষিত)।',
          request: existingPending,
        };
      }
    }
    this.recentActionLocks.set(reqSig, Date.now());

    const reqId = `REQ-PTR-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date();
    const todayIso = now.toISOString().split('T')[0];
    const newReq: PartnerPaymentRequest = {
      id: reqId,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerCode: partner.partnerCode,
      mobileNumber: partner.mobileNumber,
      type: params.type,
      requestedAmount: params.requestedAmount,
      paymentMethod: params.paymentMethod,
      depositDate: params.depositDate?.trim() || todayIso,
      transactionReference: cleanRef,
      paymentEvidenceUrl: params.paymentEvidenceUrl,
      bankAccountOrWallet: params.bankAccountOrWallet || partner.bankName || partner.bkashNumber,
      submittedDate: todayIso,
      submittedTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'PENDING',
      monthKey: params.monthKey,
      monthKeys: params.monthKeys,
      notes: params.notes,
      submittedByPartnerId: params.submittedByPartnerId,
      submittedByPartnerName: params.submittedByPartnerName,
      submittedByRole: params.submittedByRole || (params.submittedByPartnerId ? 'PARTNER' : undefined),
    };

    this.requests.unshift(newReq);
    this.saveRequests();

    const byNote =
      params.submittedByPartnerName && params.submittedByPartnerId && params.submittedByPartnerId !== partner.id
        ? ` (অনুরোধকারী: ${params.submittedByPartnerName})`
        : '';

    broadcastNotificationEvent({
      id: newReq.id,
      kind: 'PARTNER_REQUEST',
      title: `পার্টনার ডিপোজিট অনুরোধ: ${partner.partnerName}${byNote}`,
      message: `${params.paymentMethod}-এ ৳ ${params.requestedAmount} ডিপোজিট অনুরোধ এসেছে।`,
      audience: 'STAFF',
      priority: 'HIGH',
    });

    return {
      success: true,
      message: 'পার্টনার পেমেন্ট রিকোয়েস্ট সফলভাবে দাখিল হয়েছে। যাচাই ও অনুমোদনের জন্য অপেক্ষমান।',
      request: newReq,
    };
  }

  public approvePartnerPaymentRequest(
    requestId: string,
    actor: string,
    reviewNote: string = 'যাচাই ও অনুমোদন সম্পন্ন'
  ): {
    success: boolean;
    message: string;
    receiptNumber?: string;
    transactionId?: string;
  } {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'অনুরোধ পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'অনুরোধটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };

    const partner = this.getPartnerById(req.partnerId);
    const suffix = `${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const receiptNo = this.getNextPartnerReceiptNumber();
    unretirePartnerReceiptNumber(receiptNo);
    const trxId = `TRX-PTR-${suffix}`;

    if (partner) {
      if (req.type === 'PARTNER_CAPITAL_DEPOSIT' || req.type === 'PARTNER_MONTHLY_CONTRIBUTION') {
        const nowIso = new Date().toISOString();
        const depDate = req.depositDate || req.submittedDate || nowIso.split('T')[0];
        const prevInvs = this.investments.filter(
          (i) => i.partnerId === partner.id && i.approvalStatus === 'APPROVED'
        );
        const prevTotal = prevInvs.reduce((s, i) => s + i.amount, 0);
        const initTarget = partner.initialDepositAmount || 10000;
        const alreadyInit = Math.min(initTarget, prevTotal);
        const toInit = Math.min(req.requestedAmount, Math.max(0, initTarget - alreadyInit));
        const toAdd = Math.max(0, req.requestedAmount - toInit);
        const alreadyRecorded = this.investments.some(
          (i) =>
            i.partnerId === partner.id &&
            (i.generatedReceiptNumber === receiptNo || i.postedTransactionId === trxId)
        );
        if (!alreadyRecorded) {
          const invId = `INV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
          this.investments.unshift({
            id: invId,
            partnerId: partner.id,
            partnerName: partner.partnerName,
            partnerCode: partner.partnerCode,
            date: depDate,
            createdAt: nowIso,
            amount: req.requestedAmount,
            previousDeposit: prevTotal,
            totalDepositAfter: prevTotal + req.requestedAmount,
            allocatedToInitial: toInit,
            allocatedToAdditional: toAdd,
            paymentMethod: req.paymentMethod,
            transactionReference: req.transactionReference,
            purpose: req.notes || 'অনুমোদিত মূলধন ডিপোজিট',
            businessId: 'MAIN_SOMITI',
            businessName: 'BBL SOMITI মূল তহবিল',
            supportingDocuments: req.paymentEvidenceUrl ? [req.paymentEvidenceUrl] : [],
            approvalStatus: 'APPROVED',
            approvedBy: actor,
            approvedAt: nowIso,
            postedTransactionId: trxId,
            generatedReceiptNumber: receiptNo,
            adminNote: reviewNote,
          });
          this.saveInvestments();
        }
        partner.equityCapital += req.requestedAmount;
        partner.totalAdditionalInvestment = (partner.totalAdditionalInvestment || 0) + req.requestedAmount;
        partner.totalInvested = (partner.totalInvested || 0) + req.requestedAmount;
        partner.lastTransactionDate = depDate;

        const debitAccount =
          req.paymentMethod === 'CASH'
            ? '1001-Cash in Hand'
            : req.paymentMethod === 'BANK'
            ? '1002-Bank Account'
            : '1004-MFS Wallet';
        appendTransactionIfMissingLocal({
          id: trxId,
          date: depDate,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          referenceType: 'PARTNER',
          referenceId: partner.id,
          referenceName: `${partner.partnerName} (${partner.partnerCode})`,
          transactionType: `অংশীদার মূলধন বিনিয়োগ (${req.notes || 'অনুমোদিত মূলধন ডিপোজিট'})`,
          amount: req.requestedAmount,
          paymentMethod: req.paymentMethod,
          debitAccount,
          creditAccount: '3001-Partner Equity Capital',
          approvalStatus: 'POSTED',
          approvedBy: actor,
          postedBy: `${actor} (অনুমোদন)`,
          receiptNumber: receiptNo,
          auditTrail: `Partner request ${req.id} approved by ${actor}. Capital increased by ৳${req.requestedAmount.toLocaleString()}.`,
        });
      } else if (req.type === 'PARTNER_PROFIT_WITHDRAWAL') {
        partner.totalProfitWithdrawn += req.requestedAmount;
        partner.currentProfitBalance = Math.max(0, partner.currentProfitBalance - req.requestedAmount);
      } else if (req.type === 'PARTNER_CAPITAL_WITHDRAWAL') {
        partner.equityCapital = Math.max(0, partner.equityCapital - req.requestedAmount);
        partner.totalCapitalReturned = (partner.totalCapitalReturned || 0) + req.requestedAmount;
        partner.totalWithdrawn = (partner.totalWithdrawn || 0) + req.requestedAmount;
      } else if (req.type === 'AGENT_COLLECTION_DEPOSIT' || req.type === 'AGENT_FLOAT_RECHARGE') {
        partner.agentFloatBalance += req.requestedAmount;
      }
      this.savePartners();
      if (
        req.type === 'PARTNER_CAPITAL_DEPOSIT' ||
        req.type === 'PARTNER_MONTHLY_CONTRIBUTION' ||
        req.type === 'PARTNER_CAPITAL_WITHDRAWAL'
      ) {
        partnerWaterfallHook?.(
          partner.id,
          actor,
          `${partner.partnerName}-এর অনুমোদিত লেনদেনের পর হিসাব সমন্বয়`
        );
        shareRecalcHook?.(
          req.type === 'PARTNER_CAPITAL_WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT',
          `${partner.partnerName}-এর অনুমোদিত লেনদেনের পর শেয়ার পুনঃগণনা`
        );
      }
    }

    req.status = 'APPROVED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reviewNote;
    req.generatedReceiptNumber = receiptNo;
    req.postedTransactionId = trxId;
    this.saveRequests();

    return {
      success: true,
      message: 'পার্টনার লেনদেন সফলভাবে যাচাই ও অনুমোদন হয়েছে এবং লেজারে পোস্টিং সম্পন্ন হয়েছে।',
      receiptNumber: receiptNo,
      transactionId: trxId,
    };
  }

  public finalizePartnerPaymentRequest(
    requestId: string,
    actor: string,
    reviewNote: string,
    receiptNumber?: string,
    transactionId?: string
  ): boolean {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req || req.status !== 'PENDING') return false;
    req.status = 'APPROVED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reviewNote;
    if (receiptNumber) req.generatedReceiptNumber = receiptNumber;
    if (transactionId) req.postedTransactionId = transactionId;
    this.saveRequests();
    return true;
  }

  public rejectPartnerPaymentRequest(
    requestId: string,
    actor: string,
    reason: string = 'তথ্য অসামঞ্জস্যপূর্ণ'
  ): { success: boolean; message: string } {
    const req = this.requests.find((r) => r.id === requestId);
    if (!req) return { success: false, message: 'অনুরোধ পাওয়া যায়নি।' };
    if (req.status !== 'PENDING') return { success: false, message: 'অনুরোধটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };

    req.status = 'REJECTED';
    req.reviewedBy = actor;
    req.reviewedAt = new Date().toISOString();
    req.adminReviewNote = reason;
    this.saveRequests();

    return { success: true, message: 'পার্টনার পেমেন্ট অনুরোধ বাতিল করা হয়েছে।' };
  }

  // --- Partner Visibility Permissions & Audit Control ---
  public getPartnerPermissions(partnerId: string): PartnerVisibilityPermissions {
    const partner = this.getPartnerById(partnerId);
    if (!partner || !partner.permissions) {
      return { ...DEFAULT_PARTNER_PERMISSIONS };
    }
    return { ...DEFAULT_PARTNER_PERMISSIONS, ...partner.permissions };
  }

  public updatePartnerPermissions(
    partnerId: string,
    updated: Partial<PartnerVisibilityPermissions>,
    adminId: string = 'SUPER_ADMIN',
    note?: string
  ): { success: boolean; message: string; updatedPermissions?: PartnerVisibilityPermissions } {
    const partner = this.getPartnerById(partnerId);
    if (!partner) {
      return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };
    }

    const currentPerms = partner.permissions || { ...DEFAULT_PARTNER_PERMISSIONS };
    const auditEntries: PartnerPermissionAudit[] = [];
    const timestamp = new Date().toISOString();

    for (const [key, value] of Object.entries(updated)) {
      const permKey = key as keyof PartnerVisibilityPermissions;
      const oldVal = currentPerms[permKey];
      if (oldVal !== value && typeof value === 'boolean') {
        currentPerms[permKey] = value;
        auditEntries.push({
          id: `AUD-PERM-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          timestamp,
          adminId,
          permissionKey: permKey,
          oldValue: oldVal,
          newValue: value,
          note: note || 'সমিতির পরিচালনা পর্ষদ কর্তৃক পার্টনার ভিউ পারমিশন আপডেট',
        });
      }
    }

    partner.permissions = currentPerms;
    if (!partner.permissionAuditLog) {
      partner.permissionAuditLog = [];
    }
    partner.permissionAuditLog = [...auditEntries, ...partner.permissionAuditLog];

    this.savePartners();
    return {
      success: true,
      message: 'পার্টনার দৃশ্যমানতা ও অ্যাক্সেস পারমিশন সফলভাবে আপডেট করা হয়েছে।',
      updatedPermissions: currentPerms,
    };
  }

  // --- Unified Partner Documents & KYC Checklist Manager ---
  public getPartnerStandardDocumentSlots(): Array<{
    slotKey: PartnerDocumentSlotKey;
    titleBn: string;
    titleEn: string;
    subtitleBn: string;
    subtitleEn: string;
    category: PartnerDocument['category'];
    accept: string;
  }> {
    return [
      {
        slotKey: 'PROFILE_PHOTO',
        titleBn: 'পার্টনারের প্রোফাইল ছবি',
        titleEn: 'Partner Profile Photo',
        subtitleBn: 'পাসপোর্ট সাইজ / মুখমণ্ডল স্পষ্ট ছবি',
        subtitleEn: 'Passport size / clear face photo',
        category: 'OTHER',
        accept: 'image/*',
      },
      {
        slotKey: 'NID_FRONT',
        titleBn: 'জাতীয় পরিচয়পত্র (সামনের অংশ)',
        titleEn: 'National ID Card (Front)',
        subtitleBn: 'এনআইডি সামনের দিক (ছবি বা পিডিএফ)',
        subtitleEn: 'NID front side (Image or PDF)',
        category: 'NID',
        accept: 'image/*,.pdf',
      },
      {
        slotKey: 'NID_BACK',
        titleBn: 'জাতীয় পরিচয়পত্র (পেছনের অংশ)',
        titleEn: 'National ID Card (Back)',
        subtitleBn: 'এনআইডি ঠিকানার অংশ (ছবি বা পিডিএফ)',
        subtitleEn: 'NID address side (Image or PDF)',
        category: 'NID',
        accept: 'image/*,.pdf',
      },
      {
        slotKey: 'NOMINEE_PHOTO',
        titleBn: 'নমিনীর ছবি',
        titleEn: 'Nominee Photo',
        subtitleBn: 'ভর্তি ফরমে উল্লিখিত নমিনীর ছবি',
        subtitleEn: 'Photo of nominee listed in admission form',
        category: 'NOMINEE_DOC',
        accept: 'image/*',
      },
      {
        slotKey: 'NOMINEE_NID',
        titleBn: 'নমিনীর জাতীয় পরিচয়পত্র',
        titleEn: 'Nominee National ID Card',
        subtitleBn: 'নমিনীর এনআইডি বা জন্মনিবন্ধন কপি',
        subtitleEn: 'Nominee NID or birth certificate copy',
        category: 'NOMINEE_DOC',
        accept: 'image/*,.pdf',
      },
      {
        slotKey: 'AGREEMENT',
        titleBn: 'অংশীদারিত্ব চুক্তিপত্র / এগ্রিমেন্ট',
        titleEn: 'Partnership Agreement',
        subtitleBn: 'স্বাক্ষরিত অঙ্গীকারনামা ও চুক্তি',
        subtitleEn: 'Signed undertaking and agreement',
        category: 'AGREEMENT',
        accept: 'image/*,.pdf',
      },
    ];
  }

  private findLinkedApplicationForPartner(partner: PartnerRecord): any | undefined {
    try {
      const raw = localStorage.getItem('bbl_partner_applications_v1');
      if (!raw) return undefined;
      const apps = JSON.parse(raw);
      if (!Array.isArray(apps)) return undefined;
      const pid = String(partner.id || '').trim().toUpperCase();
      const mob = String(partner.mobileNumber || '').replace(/\D/g, '').slice(-10);
      return apps.find((a: any) => {
        if (!a) return false;
        const appPid = String(a.partnerId || a.convertedPartnerId || '').trim().toUpperCase();
        if (pid && appPid && appPid === pid) return true;
        const appMob = String(a.primaryMobile || '').replace(/\D/g, '').slice(-10);
        if (mob && appMob && mob === appMob) return true;
        return false;
      });
    } catch {
      return undefined;
    }
  }

  public getPartnerUnifiedDocuments(partnerId: string): {
    slots: Array<{
      slotKey: PartnerDocumentSlotKey;
      titleBn: string;
      titleEn: string;
      subtitleBn: string;
      subtitleEn: string;
      category: PartnerDocument['category'];
      accept: string;
      fileUrl?: string;
      uploadedAt?: string;
      uploadedBy?: string;
      docId?: string;
      source: 'PARTNER' | 'APPLICATION' | 'MISSING';
    }>;
    extraDocs: PartnerDocument[];
    uploadedSlotsCount: number;
    totalSlotsCount: number;
  } {
    const partner = this.getPartnerById(partnerId);
    const defs = this.getPartnerStandardDocumentSlots();
    if (!partner) {
      return {
        slots: defs.map((d) => ({ ...d, source: 'MISSING' as const })),
        extraDocs: [],
        uploadedSlotsCount: 0,
        totalSlotsCount: defs.length,
      };
    }

    const deletedDocs = getDeletedDocTombstones('partner_documents');
    const isSlotDeleted = (slotKey: PartnerDocumentSlotKey, docId?: string) => {
      if (deletedDocs.has(`${partner.id}::${slotKey}`) || deletedDocs.has(`${partner.id}__${slotKey}`)) return true;
      if (docId && (deletedDocs.has(`${partner.id}::${docId}`) || deletedDocs.has(`${partner.id}__${docId}`))) return true;
      return false;
    };

    const docs = Array.isArray(partner.documents) ? partner.documents : [];
    const linkedApp = this.findLinkedApplicationForPartner(partner);
    const primaryNominee = Array.isArray(linkedApp?.nominees) ? linkedApp.nominees[0] : undefined;
    const appDocs: any[] = Array.isArray(linkedApp?.documents) ? linkedApp.documents : [];

    const usedDocIds = new Set<string>();
    const matchDocForSlot = (slotKey: PartnerDocumentSlotKey): PartnerDocument | undefined => {
      const exact = docs.find(
        (d) => d?.slotKey === slotKey && isValidImageValue(d?.fileUrl) && !usedDocIds.has(d.id)
      );
      if (exact) return exact;
      // Only match untagged legacy docs (!d.slotKey) that haven't already been bound to another slot
      const unassigned = docs.filter((d) => d && !d.slotKey && !usedDocIds.has(d.id) && isValidImageValue(d.fileUrl));
      if (slotKey === 'NID_FRONT') {
        return unassigned.find(
          (d) =>
            d.category === 'NID' &&
            /সামন|front/i.test(`${d.title || ''} ${d.id || ''}`)
        ) || unassigned.find((d) => d.category === 'NID' && !/পেছন|পিছন|back/i.test(`${d.title || ''} ${d.id || ''}`));
      }
      if (slotKey === 'NID_BACK') {
        return unassigned.find(
          (d) =>
            d.category === 'NID' &&
            /পেছন|পিছন|back/i.test(`${d.title || ''} ${d.id || ''}`)
        );
      }
      if (slotKey === 'NOMINEE_PHOTO') {
        return unassigned.find(
          (d) =>
            d.category === 'NOMINEE_DOC' &&
            /ছবি|photo/i.test(`${d.title || ''} ${d.id || ''}`)
        );
      }
      if (slotKey === 'NOMINEE_NID') {
        return unassigned.find(
          (d) =>
            d.category === 'NOMINEE_DOC' &&
            /nid|পরিচয়|পরিচয়|কার্ড|জাতীয়|জাতীয়/i.test(`${d.title || ''} ${d.id || ''}`)
        ) || unassigned.find((d) => d.category === 'NOMINEE_DOC' && !/ছবি|photo/i.test(`${d.title || ''} ${d.id || ''}`));
      }
      if (slotKey === 'AGREEMENT') {
        return unassigned.find((d) => d.category === 'AGREEMENT');
      }
      return undefined;
    };

    const slots = defs.map((def): {
      slotKey: PartnerDocumentSlotKey;
      titleBn: string;
      titleEn: string;
      subtitleBn: string;
      subtitleEn: string;
      category: PartnerDocument['category'];
      accept: string;
      fileUrl?: string;
      uploadedAt?: string;
      uploadedBy?: string;
      docId?: string;
      source: 'PARTNER' | 'APPLICATION' | 'MISSING';
    } => {
      if (def.slotKey === 'PROFILE_PHOTO') {
        const pUrl = isValidImageValue(partner.photoUrl) ? partner.photoUrl : undefined;
        const appPhoto = isValidImageValue(linkedApp?.photoUrl) ? linkedApp.photoUrl : undefined;
        const resolved = !isSlotDeleted('PROFILE_PHOTO') ? pUrl || appPhoto : undefined;
        return {
          ...def,
          fileUrl: resolved,
          uploadedAt: resolved ? partner.joinedDate : undefined,
          source: resolved ? (pUrl ? ('PARTNER' as const) : ('APPLICATION' as const)) : ('MISSING' as const),
        };
      }

      const matched = matchDocForSlot(def.slotKey);
      if (matched && !isSlotDeleted(def.slotKey, matched.id)) {
        usedDocIds.add(matched.id);
        return {
          ...def,
          docId: matched.id,
          fileUrl: matched.fileUrl,
          uploadedAt: matched.uploadedAt,
          uploadedBy: matched.uploadedBy,
          source: 'PARTNER' as const,
        };
      }

      // Application fallback if document was uploaded during admission
      let appUrl: string | undefined;
      if (def.slotKey === 'NID_FRONT' && isValidImageValue(linkedApp?.nidFrontUrl)) {
        appUrl = linkedApp.nidFrontUrl;
      } else if (def.slotKey === 'NID_BACK' && isValidImageValue(linkedApp?.nidBackUrl)) {
        appUrl = linkedApp.nidBackUrl;
      } else if (def.slotKey === 'NOMINEE_PHOTO' && isValidImageValue(primaryNominee?.photoUrl)) {
        appUrl = primaryNominee.photoUrl;
      } else if (
        def.slotKey === 'NOMINEE_NID' &&
        isValidImageValue(primaryNominee?.nidFrontUrl || primaryNominee?.nidBackUrl)
      ) {
        appUrl = primaryNominee?.nidFrontUrl || primaryNominee?.nidBackUrl;
      } else if (def.slotKey === 'AGREEMENT') {
        const appAgr = appDocs.find(
          (ad) => isValidImageValue(ad?.fileUrl) && (ad.type === 'AGREEMENT' || /চুক্তি|agreement/i.test(ad.title || ''))
        );
        if (appAgr) appUrl = appAgr.fileUrl;
      }

      if (appUrl && !isSlotDeleted(def.slotKey)) {
        return {
          ...def,
          fileUrl: appUrl,
          uploadedAt: linkedApp?.submittedDate || partner.joinedDate,
          source: 'APPLICATION' as const,
        };
      }

      return {
        ...def,
        source: 'MISSING' as const,
      };
    });

    const extraDocsMap = new Map<string, PartnerDocument>();
    for (const d of docs) {
      if (!d || !isValidImageValue(d.fileUrl) || usedDocIds.has(d.id)) continue;
      if (deletedDocs.has(`${partner.id}::${d.id}`)) continue;
      extraDocsMap.set(d.id, d);
    }

    // Include remaining admission-time supporting docs if not already shown
    if (linkedApp) {
      if (isValidImageValue(linkedApp.passportDocUrl)) {
        const pidDocId = `APP-PASS-${partner.id}`;
        if (!extraDocsMap.has(pidDocId) && !deletedDocs.has(`${partner.id}::${pidDocId}`)) {
          extraDocsMap.set(pidDocId, {
            id: pidDocId,
            title: 'পাসপোর্ট / অতিরিক্ত পরিচয়পত্র',
            category: 'NID',
            fileUrl: linkedApp.passportDocUrl,
            uploadedAt: linkedApp.submittedDate || partner.joinedDate,
          });
        }
      }
      if (isValidImageValue(linkedApp.applicantSignatureUrl)) {
        const sigDocId = `APP-SIG-${partner.id}`;
        if (!extraDocsMap.has(sigDocId) && !deletedDocs.has(`${partner.id}::${sigDocId}`)) {
          extraDocsMap.set(sigDocId, {
            id: sigDocId,
            title: 'আবেদনকারীর স্বাক্ষর (ভর্তি ফরম)',
            category: 'AGREEMENT',
            fileUrl: linkedApp.applicantSignatureUrl,
            uploadedAt: linkedApp.submittedDate || partner.joinedDate,
          });
        }
      }
      if (isValidImageValue(linkedApp.additionalDocUrl)) {
        const addDocId = `APP-ADD-${partner.id}`;
        if (!extraDocsMap.has(addDocId) && !deletedDocs.has(`${partner.id}::${addDocId}`)) {
          extraDocsMap.set(addDocId, {
            id: addDocId,
            title: 'ভর্তির অতিরিক্ত সংযুক্ত নথি',
            category: 'OTHER',
            fileUrl: linkedApp.additionalDocUrl,
            uploadedAt: linkedApp.submittedDate || partner.joinedDate,
          });
        }
      }
      for (const ad of appDocs) {
        if (!ad?.id || !isValidImageValue(ad?.fileUrl) || extraDocsMap.has(ad.id)) continue;
        if (deletedDocs.has(`${partner.id}::${ad.id}`)) continue;
        const alreadyAgreement = slots.some((s) => s.slotKey === 'AGREEMENT' && s.fileUrl === ad.fileUrl);
        if (alreadyAgreement) continue;
        extraDocsMap.set(ad.id, {
          id: ad.id,
          title: ad.title || 'ভর্তির সংযুক্ত কাগজপত্র',
          category: ad.type === 'BANK_STATEMENT' ? 'BANK_DOC' : 'OTHER',
          fileUrl: ad.fileUrl,
          uploadedAt: ad.uploadedAt || linkedApp.submittedDate || partner.joinedDate,
        });
      }
    }

    const uploadedSlotsCount = slots.filter((s) => Boolean(s.fileUrl)).length;
    return {
      slots,
      extraDocs: Array.from(extraDocsMap.values()),
      uploadedSlotsCount,
      totalSlotsCount: slots.length,
    };
  }

  public async upsertPartnerDocumentSlot(
    partnerId: string,
    params: {
      slotKey?: PartnerDocumentSlotKey;
      existingDocId?: string;
      title: string;
      category: PartnerDocument['category'];
      fileUrl: string;
      uploadedBy: string;
      notes?: string;
    }
  ): Promise<{ success: boolean; message: string; cloudSynced?: boolean; partner?: PartnerRecord }> {
    const partner = this.getPartnerById(partnerId);
    if (!partner) {
      return { success: false, message: 'পার্টনার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি।' };
    }
    if (!isValidImageValue(params.fileUrl)) {
      return { success: false, message: 'সঠিক ছবি বা PDF ফাইল নির্বাচন করুন।' };
    }

    const today = new Date().toISOString().split('T')[0];
    const clearKey = params.slotKey ? params.slotKey : params.existingDocId || '';
    if (clearKey) {
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}::${clearKey}`);
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}__${clearKey}`);
    }
    if (params.existingDocId) {
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}::${params.existingDocId}`);
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}__${params.existingDocId}`);
    }

    if (params.slotKey === 'PROFILE_PHOTO') {
      partner.photoUrl = params.fileUrl;
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}::photoUrl`);
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}__photoUrl`);
    } else {
      const existingDocs = Array.isArray(partner.documents) ? [...partner.documents] : [];
      const docId =
        params.slotKey
          ? `DOC-${params.slotKey}-${partner.id}`
          : params.existingDocId || `DOC-PTR-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

      unmarkDocDeletedTombstone('partner_documents', `${partner.id}::${docId}`);
      unmarkDocDeletedTombstone('partner_documents', `${partner.id}__${docId}`);

      const normTitle = params.title.trim().toLowerCase();
      const newDoc: PartnerDocument = {
        id: docId,
        slotKey: params.slotKey,
        title: params.title.trim(),
        category: params.category,
        fileUrl: params.fileUrl,
        uploadedAt: today,
        uploadedBy: params.uploadedBy,
        notes: params.notes,
      };

      // Strictly remove any previous copy for the same slot, docId, or identical title+category
      const filteredDocs = existingDocs.filter((d) => {
        if (!d) return false;
        if (params.slotKey && d.slotKey === params.slotKey) return false;
        if (params.existingDocId && d.id === params.existingDocId) return false;
        if (d.id === docId) return false;
        if (
          normTitle &&
          (d.category || '') === (params.category || '') &&
          (d.title || '').trim().toLowerCase() === normTitle
        ) {
          return false;
        }
        return true;
      });
      // Deduplicate any leftover pre-existing duplicates in partner.documents
      const seenSlots = new Set<string>();
      const seenIds = new Set<string>();
      const cleanedExisting: PartnerDocument[] = [];
      for (const d of filteredDocs) {
        if (d.slotKey) {
          if (seenSlots.has(d.slotKey)) continue;
          seenSlots.add(d.slotKey);
        }
        if (d.id) {
          if (seenIds.has(d.id)) continue;
          seenIds.add(d.id);
        }
        cleanedExisting.push(d);
      }
      partner.documents = [newDoc, ...cleanedExisting];
    }

    if (!Array.isArray(partner.profileAuditLogs)) partner.profileAuditLogs = [];
    partner.profileAuditLogs.unshift({
      id: `LOG-DOC-${Date.now()}`,
      timestamp: new Date().toISOString(),
      adminId: params.uploadedBy,
      field: params.slotKey ? `document_${params.slotKey.toLowerCase()}` : 'document_upload',
      oldValue: 'Updated/Replaced',
      newValue: params.title.trim(),
      reason: 'পার্টনার কেওয়াইসি ও প্রোফাইল ডকুমেন্ট আপলোড/পরিবর্তন',
    });

    this.savePartners();
    const cloudRes = await cloudSyncService.pushPartnerSelfDocuments(partner);

    return {
      success: true,
      cloudSynced: cloudRes.synced,
      partner,
      message: cloudRes.synced
        ? `"${params.title.trim()}" সফলভাবে সংরক্ষণ ও ক্লাউডে আপডেট হয়েছে।`
        : `"${params.title.trim()}" এই ডিভাইসে সংরক্ষণ হয়েছে।`,
    };
  }

  public async removePartnerDocumentSlot(
    partnerId: string,
    params: { slotKey?: PartnerDocumentSlotKey; docId?: string; title?: string; actor?: string }
  ): Promise<{ success: boolean; message: string }> {
    const partner = this.getPartnerById(partnerId);
    if (!partner) return { success: false, message: 'পার্টনার পাওয়া যায়নি।' };

    const tombKeys: string[] = [];
    if (params.slotKey) {
      tombKeys.push(`${partner.id}::${params.slotKey}`, `${partner.id}__${params.slotKey}`);
      if (params.slotKey === 'PROFILE_PHOTO') {
        tombKeys.push(`${partner.id}::photoUrl`, `${partner.id}__photoUrl`);
      }
    }
    if (params.docId) {
      tombKeys.push(`${partner.id}::${params.docId}`, `${partner.id}__${params.docId}`);
    }
    if (tombKeys.length > 0) {
      markDocDeletedTombstones('partner_documents', tombKeys);
    }

    if (params.slotKey === 'PROFILE_PHOTO') {
      partner.photoUrl = undefined;
    } else if (Array.isArray(partner.documents)) {
      const targetDoc = params.docId ? partner.documents.find((d) => d.id === params.docId) : undefined;
      const normTitle = (params.title || targetDoc?.title || '').trim().toLowerCase();
      partner.documents = partner.documents.filter((d) => {
        if (!d) return false;
        if (params.slotKey && d.slotKey === params.slotKey) return false;
        if (params.docId && d.id === params.docId) return false;
        if (params.slotKey && normTitle && (d.title || '').trim().toLowerCase() === normTitle && !d.slotKey) {
          return false;
        }
        return true;
      });
    }

    this.savePartners();
    await cloudSyncService.pushPartnerSelfDocuments(partner);
    return {
      success: true,
      message: `${params.title || 'কাগজপত্র'} তালিকা থেকে সরানো হয়েছে।`,
    };
  }
}

export const partnerService = new PartnerRepository();
