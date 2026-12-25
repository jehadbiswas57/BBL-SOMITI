import {
  ApprovalRequest,
  FinancialState,
  SidebarSection,
  TransactionRecord,
} from '../types/dashboard';
import { PaymentMethod } from '../types/member';
import { memberService } from './memberService';
import { partnerService, PartnerRecord } from './partnerService';
import { partnerFinancialService } from './partnerFinancialService';
import { profitManagementService, ProfitPeriodType } from './profitManagementService';
import { constitutionService } from './constitutionService';
import { noticeService, SomitiNotice } from './noticeService';
import { customerCareService } from './customerCareService';

export type AdminAiActionType =
  | 'NONE'
  | 'NAVIGATE_SECTION'
  | 'GENERATE_REPORT'
  | 'SEND_EMAIL_OR_MESSAGE'
  | 'PUBLISH_NOTICE'
  | 'EDIT_CONSTITUTION'
  | 'UPDATE_MEMBER_PROFILE'
  | 'UPDATE_PARTNER_PROFILE'
  | 'CORRECT_MEMBER_RECEIPT'
  | 'CORRECT_PARTNER_DEPOSIT'
  | 'APPROVE_PENDING_REQUEST'
  | 'REJECT_PENDING_REQUEST'
  | 'SAVE_MANUAL_PROFIT'
  | 'ALLOCATE_PARTNER_PROFIT';

export interface AdminReportDocument {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: string[][];
  summaryPoints: string[];
  footerNote?: string;
}

export interface AdminAiAction {
  actionType: AdminAiActionType;
  actionLabelBn?: string;
  targetSection?: string;
  targetType?: string;
  targetId?: string;
  targetName?: string;
  recipientEmail?: string;
  emailSubject?: string;
  emailBody?: string;
  noticePriority?: string;
  noticeCategory?: string;
  constitutionEditMode?: 'APPEND_CLAUSE' | 'REPLACE_SECTION' | 'FULL_REPLACE' | string;
  constitutionTitle?: string;
  searchTarget?: string;
  replacementText?: string;
  fieldUpdatesJson?: string;
  amount?: number;
  newDate?: string;
  paymentMethod?: string;
  reason?: string;
  requestKind?:
    | 'MEMBER_PAYMENT'
    | 'MEMBER_LOAN'
    | 'MEMBER_PROFILE'
    | 'PARTNER_PAYMENT'
    | 'PARTNER_WITHDRAWAL'
    | 'PARTNER_PROFILE'
    | string;
  periodType?: ProfitPeriodType | string;
  periodKey?: string;
  periodLabel?: string;
}

export interface AdminCopilotResponse {
  ok: boolean;
  replyBn: string;
  actionSummaryBn?: string;
  reportDocument?: AdminReportDocument | null;
  action: AdminAiAction;
}

export interface AdminCopilotChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  reportDocument?: AdminReportDocument | null;
  action?: AdminAiAction | null;
  actionSummaryBn?: string;
  executedResult?: AdminActionExecutionResult | null;
}

export interface AdminActionExecutionContext {
  actorName: string;
  onNavigateSection: (section: SidebarSection) => void;
  onAddTransaction?: (trx: TransactionRecord) => void;
  onDataMutated?: () => void;
}

export interface AdminActionExecutionResult {
  success: boolean;
  message: string;
  mailtoHref?: string;
}

const VALID_SIDEBAR_SECTIONS: Set<SidebarSection> = new Set([
  'dashboard',
  'members',
  'member_deposit',
  'loans',
  'savings',
  'dps',
  'partners',
  'partner_capital',
  'profit_management',
  'business',
  'reports',
  'general_ledger',
  'cashbook',
  'chart_of_accounts',
  'income_expense',
  'approvals',
  'verification',
  'documents',
  'notices',
  'users',
  'settings',
  'help',
  'profile',
  'insurance',
  'admission',
]);

const ALLOWED_MEMBER_EDIT_KEYS = new Set<string>([
  'fullNameBn',
  'fullNameEn',
  'fatherOrHusbandName',
  'motherName',
  'nidNumber',
  'mobileNumber',
  'address',
  'profession',
  'linkedGoogleEmail',
  'status',
]);

const ALLOWED_PARTNER_EDIT_KEYS = new Set<keyof PartnerRecord>([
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
  'sharePercent',
  'agreedProfitSharePercent',
  'lossShareTerms',
]);

function normalizePaymentMethod(raw?: string): PaymentMethod {
  const upper = String(raw || '').trim().toUpperCase();
  if (
    upper === 'CASH' ||
    upper === 'BANK' ||
    upper === 'BKASH' ||
    upper === 'NAGAD' ||
    upper === 'ROCKET'
  ) {
    return upper;
  }
  return 'CASH';
}

function getLocalTodayISO(): string {
  const now = new Date();
  const yr = now.getFullYear();
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const dy = String(now.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
}

function notifyDataRefresh(onDataMutated?: () => void) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('bbl_cloud_sync_updated', { detail: { keys: ['admin_ai_action'] } })
    );
  }
  onDataMutated?.();
}

export function buildAdminSnapshot(params: {
  financialState: FinancialState;
  transactions: TransactionRecord[];
  approvals: ApprovalRequest[];
}): Record<string, unknown> {
  const memberMetrics = memberService.getDashboardMetrics();
  const profitAnalytics = profitManagementService.getMemberProfitAnalytics();
  const partnerStats = partnerFinancialService.getDashboardStatistics();
  const allPartners = partnerService.getAllPartners();
  const allMembers = memberService.getAllMembers();
  const allLoans = memberService.getAllLoans();
  const constitution = constitutionService.getConstitution();

  const partnersSummary = allPartners.slice(0, 60).map((p) => {
    const breakdown = partnerFinancialService.getPartnerAccountBreakdown(p.id);
    return {
      id: p.id,
      code: p.partnerCode,
      name: p.partnerName,
      status: p.status,
      mobile: p.mobileNumber,
      email: p.email || p.linkedGoogleEmail || '',
      designation: p.designationTitle || p.designation,
      sharePercent: p.sharePercent,
      initialDeposited: breakdown.currentInitialDeposit,
      initialTarget: breakdown.initialDepositTarget,
      additionalBalance: breakdown.currentAdditionalBalance,
      monthlyDue: breakdown.totalMonthlyContributionsOutstanding,
      unpaidMonths: breakdown.unpaidMonthsCount,
      totalDeposits: breakdown.totalExternalDeposits,
      profitBalance: p.currentProfitBalance ?? Math.max(0, (p.totalProfitEarned || 0) - (p.totalProfitWithdrawn || 0)),
    };
  });

  const membersSummary = allMembers.slice(0, 120).map((m) => ({
    id: m.id,
    name: m.fullNameBn,
    mobile: m.mobileNumber,
    email: m.linkedGoogleEmail || '',
    status: m.status,
    savingsBalance: m.currentSavingsBalance,
    loanOutstanding: m.currentLoanOutstanding,
    activeLoanId: m.activeLoanId || null,
    totalProfitPaid: m.totalLoanProfitPaid || 0,
    nextInstallmentDate: m.nextInstallmentDate || null,
    nextInstallmentAmount: m.nextInstallmentAmount || 0,
  }));

  const loansSummary = allLoans
    .filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'OVERDUE')
    .slice(0, 80)
    .map((l) => ({
      loanId: l.id,
      memberId: l.memberId,
      memberName: l.memberName,
      approvedAmount: l.approvedAmount,
      profitRatePercent: l.profitRatePercent,
      installmentAmount: l.regularInstallmentAmount ?? l.monthlyInstallmentAmount,
      installmentsPaid: l.installmentsPaidCount,
      totalInstallments: l.totalInstallments,
      outstandingTotal: l.outstandingTotal,
      profitCollected: l.totalProfitRepaid,
      status: l.loanStatus,
      nextDueDate: l.nextInstallmentDueDate || null,
    }));

  const pendingMemberPayments = memberService
    .getAllPaymentRequests()
    .filter((r) => r.status === 'PENDING')
    .slice(0, 25)
    .map((r) => ({
      id: r.id,
      memberId: r.memberId,
      memberName: r.memberName,
      type: r.type,
      amount: r.requestedAmount,
      method: r.paymentMethod,
      depositDate: r.depositDate || r.submittedDate,
      reference: r.transactionReference || '',
    }));

  const pendingMemberLoans = memberService
    .getAllLoanRequests()
    .filter((r) => r.status === 'PENDING')
    .slice(0, 25)
    .map((r) => ({
      id: r.id,
      memberId: r.memberId,
      memberName: r.memberName,
      amount: r.requestedAmount,
      installmentCount: r.installmentCount,
      profitRatePercent: r.profitRatePercent,
      purpose: r.purpose,
    }));

  const pendingMemberProfiles = memberService
    .getAllProfileRequests()
    .filter((r) => r.status === 'PENDING')
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      memberId: r.memberId,
      memberName: r.memberName,
      requestType: r.requestType,
      proposedValue: r.proposedValue,
    }));

  const pendingPartnerPayments = partnerService
    .getAllPartnerPaymentRequests()
    .filter((r) => r.status === 'PENDING')
    .slice(0, 25)
    .map((r) => ({
      id: r.id,
      partnerId: r.partnerId,
      partnerName: r.partnerName,
      type: r.type,
      amount: r.requestedAmount,
      method: r.paymentMethod,
      depositDate: r.depositDate || r.submittedDate,
    }));

  const pendingPartnerWithdrawals = partnerService
    .getAllWithdrawals()
    .filter((w) => w.status === 'PENDING')
    .slice(0, 20)
    .map((w) => ({
      id: w.id,
      partnerId: w.partnerId,
      partnerName: w.partnerName,
      amount: w.requestedAmount,
      method: w.paymentMethod,
      reason: w.reason,
    }));

  const pendingPartnerProfiles = partnerService
    .getAllProfileUpdateRequests()
    .filter((p) => p.status === 'PENDING')
    .slice(0, 20)
    .map((p) => ({
      id: p.id,
      partnerId: p.partnerId,
      partnerName: p.partnerName,
      fieldsCount: p.fields?.length || 0,
    }));

  const recentMemberReceipts = memberService
    .getAllReceipts()
    .slice(0, 25)
    .map((r) => ({
      receiptNumber: r.receiptNumber,
      memberId: r.memberId,
      memberName: r.memberName,
      type: r.type,
      amount: r.amount,
      date: r.paymentDate,
      method: r.paymentMethod,
    }));

  const recentPartnerInvestments = partnerService
    .getAllInvestments()
    .slice(0, 25)
    .map((i) => ({
      id: i.id,
      receiptNumber: i.generatedReceiptNumber || i.id,
      partnerId: i.partnerId,
      partnerName: i.partnerName,
      amount: i.amount,
      date: i.date,
      method: i.paymentMethod,
      status: i.approvalStatus,
    }));

  const manualProfits = profitManagementService
    .getAllManualEntries()
    .slice(0, 12)
    .map((e) => ({
      id: e.id,
      periodType: e.periodType,
      periodKey: e.periodKey,
      periodLabel: e.periodLabel,
      finalSocietyProfit: e.finalSocietyProfit,
      entryDate: e.entryDate,
    }));

  return {
    todayISO: getLocalTodayISO(),
    financialState: params.financialState,
    memberMetrics,
    profitSummary: {
      totalLoanProfitCollected: profitAnalytics.totalLoanProfitCollected,
      totalExpectedLoanProfit: profitAnalytics.totalExpectedLoanProfit,
      totalRemainingLoanProfit: profitAnalytics.totalRemainingLoanProfit,
      totalAdmissionFees: profitAnalytics.totalAdmissionFees,
      totalInsuranceFees: profitAnalytics.totalInsuranceFees,
      monthlyRows: profitAnalytics.monthlyRows.slice(0, 6),
      yearlyRows: profitAnalytics.yearlyRows.slice(0, 5),
      manualProfits,
    },
    partnerStats,
    partners: partnersSummary,
    members: membersSummary,
    activeLoans: loansSummary,
    pendingRequests: {
      memberPayments: pendingMemberPayments,
      memberLoans: pendingMemberLoans,
      memberProfiles: pendingMemberProfiles,
      partnerPayments: pendingPartnerPayments,
      partnerWithdrawals: pendingPartnerWithdrawals,
      partnerProfiles: pendingPartnerProfiles,
      generalApprovalsCount: params.approvals.filter((a) => a.status === 'PENDING').length,
    },
    recentMemberReceipts,
    recentPartnerInvestments,
    recentTransactionsCount: params.transactions.length,
    constitutionMeta: {
      hasConstitution: Boolean(constitution?.contentText),
      title: constitution?.title || 'সমিতির সংবিধান',
      charCount: constitution?.contentText?.length || 0,
      updatedAt: constitution?.updatedAt || null,
    },
  };
}

export async function askAdminCopilot(params: {
  adminId: string;
  adminName: string;
  adminRole: string;
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  adminSnapshot: Record<string, unknown>;
}): Promise<AdminCopilotResponse> {
  const constitution = constitutionService.getConstitution();
  const needsConstitution = /সংবিধান|গঠনতন্ত্র|ধারা|অনুচ্ছেদ|নীতিমালা|নিয়ম|নিয়ম|আইন|বাইলা|শর্ত|সংশোধন|constitution|bylaw|clause|article|policy|rule|amend/i.test(
    params.message || ''
  );
  const payloadBody = JSON.stringify({
    adminId: params.adminId,
    adminName: params.adminName,
    adminRole: params.adminRole,
    message: params.message,
    history: params.history.slice(-6),
    adminSnapshot: params.adminSnapshot,
    constitutionTitle: constitution?.title || 'সমিতির সংবিধান',
    constitutionText: needsConstitution ? constitution?.contentText || '' : '',
  });

  let lastErrorMessage = 'অফিস সহকারীর সাথে সংযোগ করা যায়নি।';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    try {
      const res = await fetch('/api/ai/admin-copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadBody,
      });

      const data = (await res.json().catch(() => ({}))) as Partial<AdminCopilotResponse> & {
        message?: string;
      };
      if (res.ok && data.ok !== false && data.replyBn) {
        return {
          ok: true,
          replyBn: data.replyBn || 'অনুরোধ পর্যালোচনা সম্পন্ন হয়েছে।',
          actionSummaryBn: data.actionSummaryBn || '',
          reportDocument: data.reportDocument || null,
          action: data.action || { actionType: 'NONE' },
        };
      }

      lastErrorMessage = data.message || 'অফিস সহকারীর সাথে সংযোগ করা যায়নি।';
      const shouldRetry =
        attempt === 0 && (res.status >= 500 || res.status === 429 || !data.replyBn);
      if (!shouldRetry) {
        throw new Error(lastErrorMessage);
      }
    } catch (err: any) {
      lastErrorMessage = err?.message || lastErrorMessage;
      if (attempt === 1) {
        throw new Error(lastErrorMessage);
      }
    }
  }

  throw new Error(lastErrorMessage);
}

export async function executeAdminAiAction(
  action: AdminAiAction,
  context: AdminActionExecutionContext
): Promise<AdminActionExecutionResult> {
  const actor = context.actorName || 'সমিতি কর্তৃপক্ষ';
  const type = action.actionType;

  if (!type || type === 'NONE' || type === 'GENERATE_REPORT') {
    return { success: true, message: 'তথ্য ও রিপোর্ট প্রস্তুত আছে।' };
  }

  if (type === 'NAVIGATE_SECTION') {
    const sec = (action.targetSection || '').trim() as SidebarSection;
    if (!VALID_SIDEBAR_SECTIONS.has(sec)) {
      return { success: false, message: 'নির্ধারিত সেকশনটি পাওয়া যায়নি।' };
    }
    context.onNavigateSection(sec);
    return { success: true, message: 'সংশ্লিষ্ট ড্যাশবোর্ড সেকশন ওপেন করা হয়েছে।' };
  }

  if (type === 'SEND_EMAIL_OR_MESSAGE') {
    const subject = (action.emailSubject || '').trim() || 'বিবিএল সমিতি থেকে আনুষ্ঠানিক বার্তা';
    const body = (action.emailBody || '').trim();
    if (!body) {
      return { success: false, message: 'বার্তার মূল লেখা খালি রাখা যাবে না।' };
    }

    const targetType = (action.targetType || 'ALL').toUpperCase();
    let audience: SomitiNotice['targetAudience'] = 'ALL';
    if (targetType === 'PARTNER' || targetType === 'ALL_PARTNERS') audience = 'PARTNERS';
    else if (targetType === 'MEMBER' || targetType === 'ALL_MEMBERS') audience = 'MEMBERS';

    const recipientLabel = action.targetName
      ? `প্রাপক: ${action.targetName}${action.targetId ? ` (${action.targetId})` : ''}\n\n`
      : '';

    const notice: SomitiNotice = {
      id: `NOT-AI-${Date.now().toString().slice(-6)}`,
      title: subject,
      content: `${recipientLabel}${body}`,
      priority:
        action.noticePriority === 'URGENT' || action.noticePriority === 'HIGH'
          ? action.noticePriority
          : 'NORMAL',
      category:
        action.noticeCategory === 'LOAN_POLICY' ||
        action.noticeCategory === 'MEETING' ||
        action.noticeCategory === 'HOLIDAY' ||
        action.noticeCategory === 'GENERAL'
          ? action.noticeCategory
          : 'OFFICIAL',
      targetAudience: audience,
      publishedDate: getLocalTodayISO(),
      status: 'PUBLISHED',
      author: `${actor} (AI সহকারী)`,
    };
    noticeService.saveNotice(notice);

    // If targeting a specific Member, also open an official Care Desk inbox thread so they see it in their portal inbox
    if (targetType === 'MEMBER' && action.targetId) {
      const m = memberService.getMemberById(action.targetId);
      if (m) {
        try {
          await customerCareService.createThread({
            memberId: m.id,
            memberUserId: m.id,
            memberName: m.fullNameBn,
            memberMobile: m.mobileNumber,
            channel: 'EMAIL_INQUIRY',
            subject,
            category: 'ADMIN_OUTREACH',
            priority: notice.priority,
            initialMessage: `[অফিসিয়াল সমিতি বার্তা]\n${body}`,
          });
        } catch {
          // Non-blocking: portal notice was already delivered
        }
      }
    }

    const cleanEmail = (action.recipientEmail || '').trim();
    const mailtoHref =
      cleanEmail && cleanEmail.includes('@')
        ? `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
        : `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    notifyDataRefresh(context.onDataMutated);
    return {
      success: true,
      message: cleanEmail
        ? `পোর্টালে আনুষ্ঠানিক বার্তা পাঠানো হয়েছে এবং ${cleanEmail}-এ ইমেইল পাঠানোর লিংক প্রস্তুত করা হয়েছে।`
        : 'সংশ্লিষ্ট পোর্টালে আনুষ্ঠানিক বার্তা প্রকাশ করা হয়েছে এবং ইমেইল ড্রাফট প্রস্তুত আছে।',
      mailtoHref,
    };
  }

  if (type === 'PUBLISH_NOTICE') {
    const title = (action.emailSubject || '').trim();
    const content = (action.emailBody || '').trim();
    if (!title || !content) {
      return { success: false, message: 'নোটিশের শিরোনাম ও বিবরণ উভয়ই প্রয়োজন।' };
    }

    const targetType = (action.targetType || 'ALL').toUpperCase();
    const audience: SomitiNotice['targetAudience'] =
      targetType === 'PARTNER' || targetType === 'ALL_PARTNERS'
        ? 'PARTNERS'
        : targetType === 'MEMBER' || targetType === 'ALL_MEMBERS'
        ? 'MEMBERS'
        : 'ALL';

    noticeService.saveNotice({
      id: `NOT-AI-${Date.now().toString().slice(-6)}`,
      title,
      content,
      priority:
        action.noticePriority === 'URGENT' || action.noticePriority === 'HIGH'
          ? action.noticePriority
          : 'NORMAL',
      category:
        action.noticeCategory === 'LOAN_POLICY' ||
        action.noticeCategory === 'MEETING' ||
        action.noticeCategory === 'HOLIDAY' ||
        action.noticeCategory === 'OFFICIAL'
          ? action.noticeCategory
          : 'GENERAL',
      targetAudience: audience,
      publishedDate: getLocalTodayISO(),
      status: 'PUBLISHED',
      author: `${actor} (AI সহকারী)`,
    });

    notifyDataRefresh(context.onDataMutated);
    return { success: true, message: 'অফিসিয়াল নোটিশ সফলভাবে প্রকাশ ও সম্প্রচার করা হয়েছে।' };
  }

  if (type === 'EDIT_CONSTITUTION') {
    const existing = constitutionService.getConstitution();
    const mode = (action.constitutionEditMode || 'APPEND_CLAUSE').toUpperCase();
    const newSegment = (action.replacementText || '').trim();
    if (!newSegment) {
      return { success: false, message: 'সংবিধানে যুক্ত বা সংশোধন করার জন্য লেখা পাওয়া যায়নি।' };
    }

    let nextContent = '';
    const currentText = existing?.contentText || '';

    if (mode === 'FULL_REPLACE' || !currentText.trim()) {
      nextContent = newSegment;
    } else if (mode === 'REPLACE_SECTION') {
      const targetSnippet = (action.searchTarget || '').trim();
      if (targetSnippet && currentText.includes(targetSnippet)) {
        nextContent = currentText.replace(targetSnippet, newSegment);
      } else {
        return {
          success: false,
          message:
            'সংবিধানের নির্ধারিত অংশটি হুবহু খুঁজে পাওয়া যায়নি। দয়া করে AI-কে ধারা নম্বরসহ আবার সংশোধন করতে বলুন অথবা নতুন ধারা যুক্ত মোড ব্যবহার করুন।',
        };
      }
    } else {
      nextContent = `${currentText.trim()}\n\n${newSegment}`;
    }

    await constitutionService.saveConstitution({
      title: action.constitutionTitle?.trim() || existing?.title || 'সমিতির সংবিধান',
      fileName: existing?.fileName || 'somiti-constitution.txt',
      fileType: existing?.fileType || 'TEXT',
      contentText: nextContent,
      updatedBy: `${actor} (AI সহকারী)`,
    });

    notifyDataRefresh(context.onDataMutated);
    return {
      success: true,
      message: 'সমিতির সংবিধান সফলভাবে হালনাগাদ, সংরক্ষণ এবং ক্লাউড সিঙ্ক করা হয়েছে।',
    };
  }

  if (type === 'UPDATE_MEMBER_PROFILE') {
    const memberId = (action.targetId || '').trim();
    if (!memberId) return { success: false, message: 'সদস্য আইডি পাওয়া যায়নি।' };

    let parsed: Record<string, unknown> = {};
    try {
      parsed = action.fieldUpdatesJson ? JSON.parse(action.fieldUpdatesJson) : {};
    } catch {
      return { success: false, message: 'আপডেট তথ্যের ফরম্যাট সঠিক নয়।' };
    }

    const safeUpdates: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (ALLOWED_MEMBER_EDIT_KEYS.has(k) && v !== undefined && v !== null) {
        safeUpdates[k] = v;
      }
    }

    if (Object.keys(safeUpdates).length === 0) {
      return { success: false, message: 'অনুমোদিত কোনো সংশোধনযোগ্য ফিল্ড পাওয়া যায়নি।' };
    }

    const updated = memberService.updateMember(memberId, safeUpdates as any, `${actor} (AI)`);
    if (!updated) {
      return { success: false, message: `সদস্য আইডি (${memberId}) খুঁজে পাওয়া যায়নি।` };
    }

    notifyDataRefresh(context.onDataMutated);
    return {
      success: true,
      message: `সদস্য ${updated.fullNameBn} (${updated.id})-এর তথ্য সফলভাবে আপডেট করা হয়েছে।`,
    };
  }

  if (type === 'UPDATE_PARTNER_PROFILE') {
    const partnerId = (action.targetId || '').trim();
    if (!partnerId) return { success: false, message: 'পার্টনার আইডি পাওয়া যায়নি।' };

    let parsed: Record<string, unknown> = {};
    try {
      parsed = action.fieldUpdatesJson ? JSON.parse(action.fieldUpdatesJson) : {};
    } catch {
      return { success: false, message: 'আপডেট তথ্যের ফরম্যাট সঠিক নয়।' };
    }

    const safeUpdates: Partial<PartnerRecord> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (ALLOWED_PARTNER_EDIT_KEYS.has(k as keyof PartnerRecord) && v !== undefined && v !== null) {
        (safeUpdates as any)[k] = v;
      }
    }

    if (Object.keys(safeUpdates).length === 0) {
      return { success: false, message: 'অনুমোদিত কোনো পার্টনার ফিল্ড পাওয়া যায়নি।' };
    }

    const res = partnerService.updatePartnerDetails(
      partnerId,
      safeUpdates,
      `${actor} (AI)`,
      action.reason || 'AI সহকারীর মাধ্যমে প্রোফাইল সংশোধন'
    );
    if (!res.success) {
      return { success: false, message: res.message };
    }

    notifyDataRefresh(context.onDataMutated);
    return { success: true, message: res.message };
  }

  if (type === 'CORRECT_MEMBER_RECEIPT') {
    const receiptNumber = (action.targetId || '').trim();
    if (!receiptNumber) return { success: false, message: 'রসিদ নম্বর উল্লেখ করা হয়নি।' };

    const res = memberService.correctMemberDepositReceipt({
      receiptNumber,
      newSingleAmount: typeof action.amount === 'number' && action.amount > 0 ? action.amount : undefined,
      newDate: action.newDate?.trim() || undefined,
      newPaymentMethod: action.paymentMethod ? normalizePaymentMethod(action.paymentMethod) : undefined,
      correctionReason: action.reason?.trim() || 'AI সহকারীর মাধ্যমে অফিস রসিদ সংশোধন',
      actor: `${actor} (AI)`,
    });

    if (res.success) notifyDataRefresh(context.onDataMutated);
    return { success: res.success, message: res.message };
  }

  if (type === 'CORRECT_PARTNER_DEPOSIT') {
    const key = (action.targetId || '').trim();
    if (!key) return { success: false, message: 'পার্টনার রসিদ বা ডিপোজিট আইডি পাওয়া যায়নি।' };

    const existingInv = partnerService.getInvestmentByIdOrReceipt(key);
    if (!existingInv) {
      return { success: false, message: `পার্টনার ডিপোজিট রেকর্ড (${key}) খুঁজে পাওয়া যায়নি।` };
    }

    const res = partnerFinancialService.correctPartnerDepositRecord({
      investmentIdOrReceiptNo: key,
      newAmount: typeof action.amount === 'number' && action.amount > 0 ? action.amount : existingInv.amount,
      newDate: action.newDate?.trim() || existingInv.date,
      newPaymentMethod: action.paymentMethod
        ? normalizePaymentMethod(action.paymentMethod)
        : existingInv.paymentMethod,
      correctionReason: action.reason?.trim() || 'AI সহকারীর মাধ্যমে পার্টনার ডিপোজিট সংশোধন',
      actor: `${actor} (AI)`,
    });

    if (res.success) notifyDataRefresh(context.onDataMutated);
    return { success: res.success, message: res.message };
  }

  if (type === 'APPROVE_PENDING_REQUEST' || type === 'REJECT_PENDING_REQUEST') {
    const isApprove = type === 'APPROVE_PENDING_REQUEST';
    const requestId = (action.targetId || '').trim();
    const kind = (action.requestKind || '').toUpperCase();
    const note = action.reason?.trim() || (isApprove ? 'অফিস AI সহকারীর মাধ্যমে অনুমোদিত' : 'অফিস কর্তৃক বাতিলকৃত');

    if (!requestId) {
      return { success: false, message: 'রিকোয়েস্ট আইডি পাওয়া যায়নি।' };
    }

    if (kind === 'MEMBER_PAYMENT') {
      if (isApprove) {
        const res = memberService.approvePaymentRequest(requestId, `${actor} (AI)`, note);
        if (res.success && res.transaction) context.onAddTransaction?.(res.transaction);
        if (res.success) notifyDataRefresh(context.onDataMutated);
        return { success: res.success, message: res.message };
      }
      const res = memberService.rejectPaymentRequest(requestId, `${actor} (AI)`, note);
      if (res.success) notifyDataRefresh(context.onDataMutated);
      return { success: res.success, message: res.message };
    }

    if (kind === 'MEMBER_LOAN') {
      const res = isApprove
        ? memberService.approveLoanRequest(requestId, `${actor} (AI)`, { reviewNote: note })
        : memberService.rejectLoanRequest(requestId, `${actor} (AI)`, note);
      if (res.success) notifyDataRefresh(context.onDataMutated);
      return { success: res.success, message: res.message };
    }

    if (kind === 'MEMBER_PROFILE') {
      const res = isApprove
        ? memberService.approveProfileUpdateRequest(requestId, `${actor} (AI)`, note)
        : memberService.rejectProfileUpdateRequest(requestId, `${actor} (AI)`, note);
      if (res.success) notifyDataRefresh(context.onDataMutated);
      return { success: res.success, message: res.message };
    }

    if (kind === 'PARTNER_WITHDRAWAL') {
      if (isApprove) {
        const res = partnerService.approveCapitalWithdrawal(requestId, `${actor} (AI)`, note);
        if (res.success && res.transaction) context.onAddTransaction?.(res.transaction);
        if (res.success) notifyDataRefresh(context.onDataMutated);
        return { success: res.success, message: res.message };
      }
      const res = partnerService.rejectCapitalWithdrawal(requestId, `${actor} (AI)`, note);
      if (res.success) notifyDataRefresh(context.onDataMutated);
      return { success: res.success, message: res.message };
    }

    if (kind === 'PARTNER_PROFILE') {
      const res = partnerService.reviewProfileUpdateRequest(
        requestId,
        isApprove ? 'APPROVED' : 'REJECTED',
        note,
        `${actor} (AI)`
      );
      if (res.success) notifyDataRefresh(context.onDataMutated);
      return { success: res.success, message: res.message };
    }

    if (kind === 'PARTNER_PAYMENT') {
      if (!isApprove) {
        const res = partnerService.rejectPartnerPaymentRequest(requestId, `${actor} (AI)`, note);
        if (res.success) notifyDataRefresh(context.onDataMutated);
        return { success: res.success, message: res.message };
      }

      const rawReq = partnerService.getAllPartnerPaymentRequests().find((p) => p.id === requestId);
      if (!rawReq) {
        return { success: false, message: 'পার্টনার পেমেন্ট রিকোয়েস্ট পাওয়া যায়নি।' };
      }
      if (rawReq.status !== 'PENDING') {
        return { success: false, message: 'এই রিকোয়েস্টটি ইতিমধ্যে নিষ্পত্তি হয়েছে।' };
      }

      if (rawReq.type === 'PARTNER_CAPITAL_DEPOSIT' || rawReq.type === 'PARTNER_MONTHLY_CONTRIBUTION') {
        const allocRes = partnerFinancialService.allocateAndRecordDeposit({
          partnerId: rawReq.partnerId,
          amount: rawReq.requestedAmount,
          paymentMethod: rawReq.paymentMethod,
          depositDate: rawReq.depositDate || rawReq.submittedDate,
          transactionReference: rawReq.transactionReference,
          purpose:
            rawReq.type === 'PARTNER_CAPITAL_DEPOSIT'
              ? `অনুমোদিত পার্টনার ডিপোজিট (রিকোয়েস্ট #${rawReq.id})`
              : 'পার্টনার ডিপোজিট (মাসিক সমন্বয়)',
          actor: `${actor} (AI)`,
          notes: note,
        });
        if (!allocRes.success) {
          return { success: false, message: allocRes.message };
        }
        partnerService.finalizePartnerPaymentRequest(
          rawReq.id,
          `${actor} (AI)`,
          note,
          allocRes.result?.receiptNumber,
          allocRes.result?.transactionId
        );
        notifyDataRefresh(context.onDataMutated);
        return {
          success: true,
          message: `পার্টনার ডিপোজিট অনুমোদন ও অটো-বণ্টন সম্পন্ন (রসিদ #${allocRes.result?.receiptNumber})।`,
        };
      }

      if (rawReq.type === 'PARTNER_MONTHLY_BALANCE_DEDUCTION') {
        const targetKeys =
          rawReq.monthKeys && rawReq.monthKeys.length > 0
            ? rawReq.monthKeys
            : rawReq.monthKey
            ? [rawReq.monthKey]
            : [];
        let adjustedCount = 0;
        let lastError = '';
        targetKeys.forEach((mk) => {
          const dRes = partnerFinancialService.processMonthlyContributionDeduction(
            rawReq.partnerId,
            mk,
            `${actor} (AI)`
          );
          if (dRes.success) adjustedCount++;
          else lastError = dRes.message;
        });

        if (adjustedCount === 0) {
          return { success: false, message: lastError || 'অতিরিক্ত ব্যালেন্সে পর্যাপ্ত অর্থ নেই।' };
        }

        partnerService.finalizePartnerPaymentRequest(
          rawReq.id,
          `${actor} (AI)`,
          note,
          undefined,
          undefined
        );
        notifyDataRefresh(context.onDataMutated);
        return {
          success: true,
          message: `অতিরিক্ত ব্যালেন্স থেকে ${adjustedCount} মাসের চাঁদা সমন্বয় অনুমোদিত হয়েছে।`,
        };
      }

      const res = partnerService.approvePartnerPaymentRequest(rawReq.id, `${actor} (AI)`, note);
      if (res.success) notifyDataRefresh(context.onDataMutated);
      return { success: res.success, message: res.message };
    }

    return { success: false, message: 'অজানা রিকোয়েস্ট ক্যাটাগরি।' };
  }

  if (type === 'SAVE_MANUAL_PROFIT') {
    const amount = Number(action.amount || 0);
    if (!Number.isFinite(amount)) {
      return { success: false, message: 'সঠিক টাকার পরিমাণ পাওয়া যায়নি।' };
    }
    const today = getLocalTodayISO();
    const pType: ProfitPeriodType =
      action.periodType === 'YEARLY' || action.periodType === 'CUSTOM'
        ? action.periodType
        : 'MONTHLY';
    const res = profitManagementService.saveManualEntry({
      periodType: pType,
      periodKey: action.periodKey?.trim() || today.slice(0, 7),
      periodLabel: action.periodLabel?.trim() || 'চলতি হিসাব',
      memberLoanProfit: amount,
      admissionAndFeeIncome: 0,
      businessProfit: 0,
      otherIncome: 0,
      operatingExpenses: 0,
      manualOverrideNetProfit: amount,
      notes: action.reason?.trim() || 'AI সহকারীর মাধ্যমে ম্যানুয়াল মুনাফা সংরক্ষণ',
      entryDate: action.newDate?.trim() || today,
      actor: `${actor} (AI)`,
    });
    if (res.success) notifyDataRefresh(context.onDataMutated);
    return { success: res.success, message: res.message };
  }

  if (type === 'ALLOCATE_PARTNER_PROFIT') {
    const partnerId = (action.targetId || '').trim();
    const amount = Number(action.amount || 0);
    if (!partnerId || !Number.isFinite(amount) || amount <= 0) {
      return { success: false, message: 'পার্টনার আইডি ও সঠিক মুনাফার পরিমাণ প্রয়োজন।' };
    }
    const res = partnerService.allocatePartnerProfit(
      partnerId,
      amount,
      action.reason?.trim() || 'AI সহকারীর মাধ্যমে বরাদ্দকৃত মুনাফা'
    );
    if (res.success) notifyDataRefresh(context.onDataMutated);
    return { success: res.success, message: res.message };
  }

  return { success: false, message: 'নির্ধারিত কাজটি সম্পন্ন করা যায়নি।' };
}
