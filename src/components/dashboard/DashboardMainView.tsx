import React, { useState, useMemo, useEffect } from 'react';
import {
  FinancialState,
  Language,
  DateRange,
  DataMode,
  TransactionRecord,
  ApprovalRequest,
  SidebarSection,
} from '../../types/dashboard';
import {
  Wallet,
  Users,
  Briefcase,
  TrendingUp,
  PiggyBank,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  UserPlus,
  Coins,
  Building2,
  FileSpreadsheet,
  Zap,
  BarChart3,
  Calendar,
  Layers,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Database,
  UserCheck,
  Banknote,
  Landmark,
  Award,
  TrendingDown,
  Receipt,
  ArrowUpRight,
} from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import { FormulaCalculatorPanel } from './FormulaCalculatorPanel';
import { memberService } from '../../services/memberService';
import { partnerService } from '../../services/partnerService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { businessService } from '../../services/businessService';
import { noticeService } from '../../services/noticeService';
import { getSomitiAvailableFundSummary } from '../../utils/somitiFundHelper';
import { deduplicatePartnerList } from '../../utils/partnerIdentityHelper';
import { cloudSyncService, CloudSyncState } from '../../services/cloudSyncService';
import { databaseBackupService, BackupReminderStatus } from '../../services/databaseBackupService';

interface DashboardMainViewProps {
  financialState: FinancialState;
  onUpdateFinancialState: (updated: FinancialState) => void;
  transactions: TransactionRecord[];
  approvals: ApprovalRequest[];
  lang: Language;
  dateRange: DateRange;
  dataMode: DataMode;
  onOpenQuickActions: () => void;
  onApproveRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
  onRevisionRequest: (id: string) => void;
  onNavigateTo?: (section: SidebarSection) => void;
  onOpenDatabaseAudit?: () => void;
}

export const DashboardMainView: React.FC<DashboardMainViewProps> = ({
  financialState,
  onUpdateFinancialState,
  transactions,
  approvals,
  lang,
  dateRange,
  onOpenQuickActions,
  onNavigateTo,
  onOpenDatabaseAudit,
}) => {
  const isBn = lang === 'bn';
  const [showFormulaDetails, setShowFormulaDetails] = useState(false);
  const [activeChartMonth, setActiveChartMonth] = useState<number | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const [cloudState, setCloudState] = useState<CloudSyncState>(() => cloudSyncService.getState());
  const [backupStatus, setBackupStatus] = useState<BackupReminderStatus>(() =>
    databaseBackupService.getBackupReminderStatus(7)
  );
  const [backupAlertDismissed, setBackupAlertDismissed] = useState(false);
  const [syncPushing, setSyncPushing] = useState(false);
  const [syncPulling, setSyncPulling] = useState(false);

  useEffect(() => {
    const unsubCloud = cloudSyncService.subscribe(setCloudState);
    const handleSync = () => setSyncTick((t) => t + 1);
    const handleBackupUpdated = () =>
      setBackupStatus(databaseBackupService.getBackupReminderStatus(7));
    const handleStorageMutated = (ev: Event) => {
      const key = (ev as CustomEvent<{ key?: string }>).detail?.key;
      if (
        key &&
        key !== 'bbl_partner_monthly_contributions' &&
        key !== 'bbl_partner_share_snapshots_v1'
      ) {
        setSyncTick((t) => t + 1);
      }
    };
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_partners_updated', handleSync);
    window.addEventListener('bbl_receipts_updated', handleSync);
    window.addEventListener('bbl_members_updated', handleSync);
    window.addEventListener('bbl_loans_updated', handleSync);
    window.addEventListener('bbl_transactions_updated', handleSync);
    window.addEventListener('bbl_backup_updated', handleBackupUpdated);
    window.addEventListener('bbl_local_storage_mutated', handleStorageMutated);
    window.addEventListener('storage', handleSync);
    return () => {
      unsubCloud();
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_partners_updated', handleSync);
      window.removeEventListener('bbl_receipts_updated', handleSync);
      window.removeEventListener('bbl_members_updated', handleSync);
      window.removeEventListener('bbl_loans_updated', handleSync);
      window.removeEventListener('bbl_transactions_updated', handleSync);
      window.removeEventListener('bbl_backup_updated', handleBackupUpdated);
      window.removeEventListener('bbl_local_storage_mutated', handleStorageMutated);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  // ---------------------------------------------------------
  // 1. REAL MEMBER & SAVINGS & LOANS METRICS
  // ---------------------------------------------------------
  const actualMembers = useMemo(() => {
    void syncTick;
    return memberService.getAllMembers();
  }, [syncTick]);
  const actualMembersCount = actualMembers.length;
  const activeMembersCount = actualMembers.filter((m) => m.status === 'ACTIVE').length;
  const inactiveMembersCount = actualMembers.filter((m) => m.status !== 'ACTIVE').length;

  const totalAdmissionFees = useMemo(
    () => actualMembers.reduce((sum, m) => sum + (m.admissionFeePaid || 0), 0),
    [actualMembers]
  );
  const totalInsuranceCollected = useMemo(
    () => actualMembers.reduce((sum, m) => sum + (m.insuranceFeePaid || 0), 0),
    [actualMembers]
  );
  const totalSavingsDeposits = useMemo(
    () => actualMembers.reduce((sum, m) => sum + (m.totalSavingsDeposits || 0), 0),
    [actualMembers]
  );
  const totalSavingsWithdrawals = useMemo(
    () => actualMembers.reduce((sum, m) => sum + (m.totalSavingsWithdrawals || 0), 0),
    [actualMembers]
  );
  const currentSavingsBalance = Math.max(0, totalSavingsDeposits - totalSavingsWithdrawals);

  // Loans
  const allLoans = useMemo(() => {
    void syncTick;
    return memberService.getAllLoans();
  }, [syncTick]);
  const approvedLoans = useMemo(
    () => allLoans.filter((l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'),
    [allLoans]
  );
  const activeLoans = useMemo(() => allLoans.filter((l) => l.loanStatus === 'ACTIVE'), [allLoans]);
  const totalLoanDisbursed = useMemo(
    () => approvedLoans.reduce((sum, l) => sum + (l.approvedAmount || 0), 0),
    [approvedLoans]
  );
  const totalLoanPrincipalRecovered = useMemo(
    () => approvedLoans.reduce((sum, l) => sum + (l.totalPrincipalRepaid || 0), 0),
    [approvedLoans]
  );
  const totalLoanProfitRecovered = useMemo(
    () => approvedLoans.reduce((sum, l) => sum + (l.totalProfitRepaid || 0), 0),
    [approvedLoans]
  );
  const totalOutstandingLoan = useMemo(
    () => approvedLoans.reduce((sum, l) => sum + (l.outstandingPrincipal || 0), 0),
    [approvedLoans]
  );
  const overdueLoans = useMemo(() => allLoans.filter((l) => l.loanStatus === 'OVERDUE'), [allLoans]);
  const overdueAmount = useMemo(
    () => overdueLoans.reduce((sum, l) => sum + (l.outstandingPrincipal || 0), 0),
    [overdueLoans]
  );

  // ---------------------------------------------------------
  // 2. REAL PARTNER METRICS (1, 2, 5, 6)
  // ---------------------------------------------------------
  const actualInvestments = useMemo(() => {
    void syncTick;
    return partnerService.getAllInvestments();
  }, [syncTick]);
  const actualPartners = useMemo(() => {
    void syncTick;
    return deduplicatePartnerList(partnerService.getAllPartners(), actualInvestments).partners;
  }, [syncTick, actualInvestments]);
  const actualPartnersCount = actualPartners.length;
  const activePartnersCount = actualPartners.filter((p) => p.status === 'ACTIVE').length;
  const inactivePartnersCount = actualPartners.filter((p) => p.status !== 'ACTIVE').length;
  const totalPartnerCapital = useMemo(
    () =>
      actualInvestments
        .filter(
          (i) =>
            i.approvalStatus === 'APPROVED' ||
            (i as { status?: string }).status === 'ACTIVE' ||
            (i as { status?: string }).status === 'CONFIRMED'
        )
        .reduce((sum, i) => sum + (i.amount || 0), 0),
    [actualInvestments]
  );

  // Partner account breakdowns from partnerFinancialService (Strict 4-account model)
  const partnerBreakdowns = useMemo(() => {
    return actualPartners.map((p) => partnerFinancialService.getPartnerAccountBreakdown(p.id));
  }, [actualPartners]);

  // Card 5: মোট পার্টনার জমা (Total Partner Deposits = Initial Capital + Additional External Deposits ONLY; monthly contributions excluded)
  const totalPartnerDeposits = useMemo(() => {
    const fromBreakdown = partnerBreakdowns.reduce(
      (sum, b) => sum + (b.totalExternalDeposits || 0),
      0
    );
    return actualPartners.length > 0 ? fromBreakdown : totalPartnerCapital;
  }, [partnerBreakdowns, actualPartners.length, totalPartnerCapital]);

  // Card 6: প্রাথমিক জমা বাকি (Remaining Initial Capital Target = Sum of remaining initial deposit due)
  const totalRemainingInitialTarget = useMemo(() => {
    return partnerBreakdowns
      .filter((b) => {
        const p = actualPartners.find((x) => x.id === b.partnerId);
        return p?.status === 'ACTIVE';
      })
      .reduce((sum, b) => sum + (b.remainingInitialDeposit || 0), 0);
  }, [partnerBreakdowns, actualPartners]);

  // ---------------------------------------------------------
  // 3. REAL BUSINESS & ENTERPRISE METRICS (11, 12)
  // ---------------------------------------------------------
  const actualBusinesses = useMemo(() => {
    void syncTick;
    return businessService.getAllBusinesses();
  }, [syncTick]);
  const businessAggregates = useMemo(() => {
    let cap = 0;
    let sales = 0;
    let profit = 0;
    let cash = 0;
    let expense = 0;
    actualBusinesses.forEach((b) => {
      cap += b.initialCapital || 0;
      const m = businessService.getBusinessDashboardMetrics(b.id);
      sales += m.totalSales || 0;
      profit += m.netProfit || 0;
      cash += m.cashBalance || 0;
      expense += m.totalExpenses || 0;
    });
    return { cap, sales, profit, cash, expense };
  }, [actualBusinesses]);

  // Somiti General Operating Expenses (strictly excluding internal Cash<->Bank contra transfers & business expenses, ZERO demo fallback)
  const somitiGeneralExpenses = useMemo(() => {
    return transactions
      .filter(
        (t) =>
          !t.id?.startsWith('TRX-CONTRA') &&
          !t.transactionType?.includes('কন্ট্রা') &&
          (t.referenceType === 'EXPENSE' ||
            t.transactionType?.toLowerCase().includes('খরচ') ||
            t.transactionType?.toLowerCase().includes('ব্যয়'))
      )
      .reduce((sum, t) => sum + (t.amount || 0), 0);
  }, [transactions]);

  // মোট ইত্যাদি খরচ (Somiti operating expenses only — business expenses live exclusively in Business Dashboard)
  const totalExpenses = somitiGeneralExpenses;

  // Total Loan Installments Recovered (Principal + Profit combined once)
  const totalInstallmentCollected = totalLoanPrincipalRecovered + totalLoanProfitRecovered;

  // ---------------------------------------------------------
  // 4. AUTHORITATIVE LIVE SOMITI FUND SUMMARY (Cards 14 & 15)
  // ---------------------------------------------------------
  const somitiFundSummary = useMemo(() => {
    void syncTick;
    return getSomitiAvailableFundSummary(transactions);
  }, [transactions, syncTick]);

  const presentCashCalculated = somitiFundSummary.availableFundBalance;
  const totalFundCalculated = somitiFundSummary.totalFundBalance;

  const displayedTotalFund = totalFundCalculated;
  const displayedLoanDisbursed = totalLoanDisbursed;
  const displayedSavingsDeposits = totalSavingsDeposits;
  const displayedSavingsBalance = currentSavingsBalance;

  // ---------------------------------------------------------
  // 5. DYNAMIC MONTHLY TREND CHART (LAST 6 MONTHS)
  // ---------------------------------------------------------
  const allReceipts = useMemo(() => {
    void syncTick;
    return memberService.getAllReceipts();
  }, [syncTick]);

  const chartMonths = useMemo(() => {
    const monthNamesBn = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
    const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const now = new Date();
    const result = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mIndex = d.getMonth();
      const yr = d.getFullYear();
      const monthPrefix = `${yr}-${String(mIndex + 1).padStart(2, '0')}`;

      // Inflows in this month
      const monthlyReceipts = allReceipts.filter((r) => r.paymentDate?.startsWith(monthPrefix));
      const monthlyTrx = transactions.filter((t) => t.date?.startsWith(monthPrefix));

      const monthlyInflow = monthlyReceipts.reduce((sum, r) => sum + (r.amount || 0), 0);
      const monthlyOutflow = monthlyTrx
        .filter((t) => t.referenceType === 'EXPENSE' || t.transactionType?.includes('উত্তোলন'))
        .reduce((sum, t) => sum + (t.amount || 0), 0);
      const monthlyProfit = monthlyReceipts.reduce((sum, r) => sum + (r.profitComponent || 0), 0);

      result.push({
        name: monthNamesBn[mIndex],
        nameEn: monthNamesEn[mIndex],
        fund: monthlyInflow,
        expense: monthlyOutflow,
        profit: monthlyProfit,
        monthKey: monthPrefix,
      });
    }

    return result;
  }, [allReceipts, transactions]);

  // Find max value for chart scaling
  const maxRawValue = useMemo(() => {
    let max = 0;
    chartMonths.forEach((m) => {
      if (m.fund > max) max = m.fund;
      if (m.expense > max) max = m.expense;
      if (m.profit > max) max = m.profit;
    });
    // If no transactions yet, default scale ceiling
    return max > 0 ? max * 1.25 : 50000;
  }, [chartMonths]);

  // Format short values for Y-axis (e.g. 15L, 10L, 5L or K)
  const formatShortAxis = (num: number) => {
    if (num >= 10000000) return `${(num / 10000000).toFixed(1)}Cr`;
    if (num >= 100000) return `${(num / 100000).toFixed(1)}L`;
    if (num >= 1000) return `${(num / 1000).toFixed(0)}K`;
    return `${Math.round(num)}`;
  };

  // ---------------------------------------------------------
  // 6. DYNAMIC DONUT / RING BREAKDOWN
  // ---------------------------------------------------------
  const donutData = useMemo(() => {
    const loanShare = totalOutstandingLoan > 0 ? totalOutstandingLoan : displayedLoanDisbursed;
    const savingsShare = displayedSavingsBalance;
    const businessShare = totalPartnerCapital + businessAggregates.cap;
    const sum = loanShare + savingsShare + businessShare;

    let pctLoan = 0;
    let pctSavings = 0;
    let pctBusiness = 0;

    if (sum > 0) {
      pctLoan = Math.round((loanShare / sum) * 100);
      pctSavings = Math.round((savingsShare / sum) * 100);
      pctBusiness = Math.max(0, 100 - pctLoan - pctSavings);
    }

    // Circumference for r=38 is 2 * PI * 38 = 238.76
    const C = 238.76;
    const strokeLoan = (pctLoan / 100) * C;
    const strokeSavings = (pctSavings / 100) * C;
    const strokeBusiness = (pctBusiness / 100) * C;

    return {
      sum,
      pctLoan,
      pctSavings,
      pctBusiness,
      strokeLoan,
      strokeSavings,
      strokeBusiness,
      offsetLoan: 0,
      offsetSavings: -strokeLoan,
      offsetBusiness: -(strokeLoan + strokeSavings),
    };
  }, [
    totalOutstandingLoan,
    displayedLoanDisbursed,
    displayedSavingsBalance,
    totalPartnerCapital,
    businessAggregates.cap,
  ]);

  // ---------------------------------------------------------
  // 7. REAL RECENT ACTIVITIES FEED
  // ---------------------------------------------------------
  const recentActivities = useMemo(() => {
    interface UnifiedActivity {
      id: string;
      title: string;
      time: string;
      category: 'MEMBER' | 'LOAN' | 'PARTNER' | 'BUSINESS' | 'PROFIT' | 'COLLECTION';
      color: string;
      rawDate: string;
    }

    const items: UnifiedActivity[] = [];

    // Member audit logs
    const mAudits = memberService.getAuditLogs().slice(0, 8);
    mAudits.forEach((a) => {
      let color = 'bg-blue-500';
      let cat: UnifiedActivity['category'] = 'MEMBER';
      if (a.action.includes('ঋণ')) {
        color = 'bg-teal-500';
        cat = 'LOAN';
      } else if (a.action.includes('জমা') || a.action.includes('কালেকশন')) {
        color = 'bg-emerald-500';
        cat = 'COLLECTION';
      }
      items.push({
        id: a.id,
        title: `${a.action}: ${a.details}`,
        time: a.timestamp,
        category: cat,
        color,
        rawDate: a.timestamp,
      });
    });

    // Business audit logs
    const bAudits = businessService.getAuditLogs().slice(0, 5);
    bAudits.forEach((b) => {
      items.push({
        id: b.id,
        title: `${b.action}: ${b.details}`,
        time: b.timestamp,
        category: 'BUSINESS',
        color: 'bg-indigo-500',
        rawDate: b.timestamp,
      });
    });

    // Receipts
    const topReceipts = allReceipts.slice(0, 5);
    topReceipts.forEach((r) => {
      items.push({
        id: r.receiptNumber,
        title: `${isBn ? 'রসিদ' : 'Receipt'} #${r.receiptNumber}: ৳ ${r.amount.toLocaleString()} (${r.memberName || r.memberId})`,
        time: `${r.paymentDate} ${r.paymentTime || ''}`,
        category: 'COLLECTION',
        color: 'bg-emerald-500',
        rawDate: r.paymentDate,
      });
    });

    // Sort newest first and take latest 4
    items.sort((a, b) => String(b.rawDate || '').localeCompare(String(a.rawDate || '')));
    return items.slice(0, 4);
  }, [allReceipts, isBn, syncTick]);

  // ---------------------------------------------------------
  // 8. REAL NOTICES LIST
  // ---------------------------------------------------------
  const realNotices = useMemo(() => {
    void syncTick;
    return noticeService.getAllNotices().filter((n) => n.status === 'PUBLISHED').slice(0, 3);
  }, [syncTick]);

  // ---------------------------------------------------------
  // 9. REAL SYSTEM STATUS
  // ---------------------------------------------------------
  const pendingApprovalsCount = useMemo(() => {
    void syncTick;
    return (
      approvals.filter((a) => a.status === 'PENDING').length +
      memberService.getAllPaymentRequests().filter((p) => p.status === 'PENDING').length +
      memberService.getAllProfileRequests().filter((p) => p.status === 'PENDING').length +
      partnerService.getAllPartnerPaymentRequests().filter((p) => p.status === 'PENDING').length +
      partnerService.getAllProfileUpdateRequests().filter((p) => p.status === 'PENDING').length +
      partnerService.getAllSupportTickets().filter((t) => t.status === 'OPEN').length
    );
  }, [approvals, syncTick]);

  const lastSyncTimeFormatted = useMemo(() => {
    const d = new Date();
    return d.toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }, [isBn]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-fadeIn">
      {/* TOP BANKING QUICK CONTROL & AUDIT TOOLBAR */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 font-bengali leading-tight truncate">
              {isBn ? 'বাণিজ্যিক ব্যাংকিং ওভারভিউ' : 'Commercial Banking Overview'}
            </h2>
            <span className="text-xs text-slate-500 font-mono block truncate">
              {isBn
                ? `${lastSyncTimeFormatted} · ১৫টি যাচাইকৃত হিসাব সূচক`
                : `${lastSyncTimeFormatted} · 15 Audited KPIs`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          {onOpenDatabaseAudit && (
            <button
              type="button"
              onClick={onOpenDatabaseAudit}
              className="min-h-[42px] px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-2xs"
            >
              <Database className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">{isBn ? 'ডাটাবেস ব্যাকআপ' : 'Database Audit'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenQuickActions}
            className="min-h-[42px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-2xs"
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{isBn ? 'কুইক ভাউচার' : 'Quick Voucher'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTo?.('partners')}
            className="min-h-[42px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all flex items-center justify-center gap-1.5"
          >
            <Briefcase className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="truncate">{isBn ? 'পার্টনার তালিকা' : 'Partners'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTo?.('members')}
            className="min-h-[42px] px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all flex items-center justify-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">{isBn ? 'সদস্য তালিকা' : 'Members'}</span>
          </button>
        </div>
      </div>

      {/* Automatic Cloud-vs-Device Drift Alert (only shown when mismatch exists) */}
      {cloudState.isCloudAdmin && cloudState.autoDriftAlert && (() => {
        const drift = cloudState.autoDriftAlert;
        const cloudIsAhead =
          drift.cloudDepositTotal > drift.localDepositTotal ||
          drift.onlyCloudSamples.length > 0;
        const isBusy = syncPushing || syncPulling;
        return (
          <div className="rounded-2xl p-3.5 sm:p-4 bg-amber-50 border border-amber-300 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-bengali">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950">
                <p className="font-extrabold">
                  {isBn
                    ? `সতর্কতা: এই ডিভাইস ও ক্লাউডের হিসাবে পার্থক্য পাওয়া গেছে (৳ ${Math.abs(drift.diffAmount).toLocaleString()})`
                    : `Alert: Local & Cloud deposit mismatch detected (BDT ${Math.abs(drift.diffAmount).toLocaleString()})`}
                </p>
                <p className="opacity-85 mt-0.5">
                  {isBn
                    ? `লোকাল: ৳ ${drift.localDepositTotal.toLocaleString()} · ক্লাউড: ৳ ${drift.cloudDepositTotal.toLocaleString()}${
                        cloudIsAhead ? ' · ক্লাউডে নতুন জমা রয়েছে' : ''
                      }`
                    : `Local: BDT ${drift.localDepositTotal.toLocaleString()} · Cloud: BDT ${drift.cloudDepositTotal.toLocaleString()}${
                        cloudIsAhead ? ' · Cloud has newer deposits' : ''
                      }`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setSyncPulling(true);
                  await cloudSyncService.pullCloudToLocal();
                  setSyncPulling(false);
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all disabled:opacity-60 ${
                  cloudIsAhead
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-white hover:bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {syncPulling
                  ? isBn
                    ? 'আনা হচ্ছে...'
                    : 'Pulling...'
                  : isBn
                  ? 'ক্লাউড থেকে আনুন'
                  : 'Pull from Cloud'}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setSyncPushing(true);
                  await cloudSyncService.pushAllLocalToCloud();
                  setSyncPushing(false);
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all disabled:opacity-60 ${
                  !cloudIsAhead
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-white hover:bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {syncPushing
                  ? isBn
                    ? 'পাঠানো হচ্ছে...'
                    : 'Pushing...'
                  : isBn
                  ? 'ক্লাউডে পাঠান'
                  : 'Push to Cloud'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* 1-Click Local / Excel Backup Reminder (only shown when overdue & not dismissed) */}
      {!backupAlertDismissed && backupStatus.isOverdue && (
        <div className="rounded-2xl p-3.5 sm:p-4 bg-blue-50/80 border border-blue-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-bengali">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
            <div className="text-xs text-blue-950">
              <p className="font-extrabold">
                {backupStatus.neverBackedUp
                  ? isBn
                    ? 'সুরক্ষার জন্য ১ ক্লিকে পূর্ণাঙ্গ ব্যাকআপ নিয়ে রাখুন'
                    : 'Keep a 1-click full backup for safety'
                  : isBn
                  ? `সর্বশেষ ব্যাকআপ ${backupStatus.daysSinceBackup} দিন আগে — নতুন ব্যাকআপ নেওয়ার সময় হয়েছে`
                  : `Last backup was ${backupStatus.daysSinceBackup} days ago — backup due`}
              </p>
              <p className="opacity-80 mt-0.5">
                {isBn
                  ? 'Excel/CSV ফাইলে সকল পার্টনার, সদস্য, ঋণ ও লেনদেন সাথে সাথে ডাউনলোড হবে।'
                  : 'Exports partners, members, loans, and transactions instantly to Excel/CSV.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (databaseBackupService.downloadExcelCsvBackup()) {
                  setBackupStatus(databaseBackupService.getBackupReminderStatus(7));
                }
              }}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer transition-all flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{isBn ? 'Excel ব্যাকআপ' : 'Excel Backup'}</span>
            </button>
            {onOpenDatabaseAudit && (
              <button
                type="button"
                onClick={onOpenDatabaseAudit}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-white hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-bold cursor-pointer transition-all"
              >
                {isBn ? 'বিস্তারিত' : 'Manage'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setBackupAlertDismissed(true)}
              className="min-h-[42px] px-2.5 py-2 rounded-xl text-blue-700 hover:bg-blue-100 text-xs font-bold cursor-pointer"
            >
              {isBn ? 'পরে' : 'Later'}
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 15 COMMERCIAL BANKING KPI CARDS (STRICT DISTINCTION: PRESENT CASH != TOTAL FUND) */}
      {/* ========================================================================= */}

      {/* SECTION A: THE 2 CORE PILLARS — PRESENT BALANCE vs MAIN FUND */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Card 14: বর্তমান ব্যালেন্স (Present Liquid Balance Formula 1) */}
        <div
          onClick={() => onNavigateTo?.('cashbook')}
          className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#065F46] via-[#047857] to-[#059669] text-white shadow-lg shadow-emerald-950/20 border border-emerald-400/30 flex flex-col justify-between relative overflow-hidden transition-all hover:scale-[1.008] cursor-pointer"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0 border border-white/25">
                <Banknote className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-200" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs font-bold text-emerald-200 font-mono uppercase tracking-wider block">
                  {isBn ? 'সূচক ১৪ · নগদ স্থিতি' : 'KPI 14 · PRESENT BALANCE'}
                </span>
                <span className="text-sm sm:text-base font-extrabold text-white font-bengali block">
                  {isBn ? '১৪. বর্তমান ব্যালেন্স (হাতে নগদ ও ব্যাংক)' : '14. Present Balance (Cash in Hand)'}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-emerald-100 bg-emerald-950/50 px-2.5 py-0.5 sm:py-1 rounded-full border border-emerald-300/30 font-mono shrink-0">
              {isBn ? 'হাতে থাকা টাকা' : 'Liquid Cash'}
            </span>
          </div>

          <div className="mt-4 pt-3 border-t border-white/15 flex items-baseline justify-between flex-wrap gap-2">
            <div>
              <span className="text-2xl sm:text-3xl font-black font-display tracking-tight text-white block">
                {formatCurrency(presentCashCalculated, lang)}
              </span>
              <p className="text-xs text-emerald-100 font-bengali mt-1 leading-relaxed">
                {isBn
                  ? 'পার্টনার ডিপোজিট − পার্টনার উত্তোলন + ভর্তি ফি + বীমা ফি + কিস্তি জমা + সঞ্চয় জমা − লোন বিতরণ − ইত্যাদি খরচ − সঞ্চয় উত্তোলন + ব্যবসায় লাভ − ব্যবসার ডিপোজিট'
                  : 'Partner Deposits - Partner Withdrawals + Admission + Insurance + Installments + Savings In - Loan Disbursed - General Expense - Savings Out + Business Profit - Business Deposit'}
              </p>
            </div>
          </div>
        </div>

        {/* Card 15: মেইন ফান্ড / মোট সম্পদ (Formula 2) */}
        <div
          onClick={() => onNavigateTo?.('general_ledger')}
          className="rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-[#0D3B66] via-[#1E40AF] to-[#2563EB] text-white shadow-lg shadow-blue-950/20 border border-blue-400/30 flex flex-col justify-between relative overflow-hidden transition-all hover:scale-[1.008] cursor-pointer"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0 border border-white/25">
                <Landmark className="w-5 h-5 sm:w-6 sm:h-6 text-blue-200" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] sm:text-xs font-bold text-blue-200 font-mono uppercase tracking-wider block">
                  {isBn ? 'সূচক ১৫ · মেইন ফান্ড ও মোট সম্পদ' : 'KPI 15 · MAIN FUND & ASSETS'}
                </span>
                <span className="text-sm sm:text-base font-extrabold text-white font-bengali block">
                  {isBn ? '১৫. মেইন ফান্ড (সমিতির মোট সম্পদ ও তহবিল)' : '15. Main Somiti Fund (Total Assets)'}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold text-blue-100 bg-blue-950/50 px-2.5 py-0.5 sm:py-1 rounded-full border border-blue-300/30 font-mono shrink-0">
              {isBn ? 'সমিতির মেইন ফান্ড' : 'Main Fund'}
            </span>
          </div>

          <div className="mt-4 pt-3 border-t border-white/15 flex items-baseline justify-between flex-wrap gap-2">
            <div>
              <span className="text-2xl sm:text-3xl font-black font-display tracking-tight text-white block">
                {formatCurrency(totalFundCalculated, lang)}
              </span>
              <p className="text-xs text-blue-100 font-bengali mt-1 leading-relaxed">
                {isBn
                  ? 'পার্টনারদের জমা − পার্টনার উত্তোলন + সদস্যদের সঞ্চয় জমা + বীমা জমা + ভর্তি ফি + ব্যবসায়িক লাভ − ব্যবসার ডিপোজিট − সঞ্চয় উত্তোলন'
                  : 'Partner Deposits - Partner Withdrawals + Savings Deposits + Insurance + Admission + Business Profit - Business Deposit - Savings Withdrawals'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION B: PARTNER & MEMBER STATISTICS (CARDS 1 - 4) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Card 1 */}
        <div
          onClick={() => onNavigateTo?.('partners')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-blue-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 font-bengali">
              {isBn ? '১. মোট পার্টনার' : '1. Total Partners'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Briefcase className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900 font-display">
              {actualPartnersCount}{' '}
              {isBn && <span className="text-xs font-normal text-slate-500 font-bengali">জন</span>}
            </span>
            <span className="text-xs text-slate-400 font-bengali block mt-0.5">
              {isBn ? 'নিবন্ধিত অংশীদার' : 'Registered Partners'}
            </span>
          </div>
        </div>

        {/* Card 2 */}
        <div
          onClick={() => onNavigateTo?.('partners')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 font-bengali">
              {isBn ? '২. সক্রিয় পার্টনার' : '2. Active Partners'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <UserCheck className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-emerald-700 font-display">
              {activePartnersCount}{' '}
              {isBn && <span className="text-xs font-normal text-slate-500 font-bengali">জন</span>}
            </span>
            <span className="text-xs text-emerald-600 font-bengali block mt-0.5">
              {isBn ? 'চলমান অংশীদার' : 'Active Accounts'}
            </span>
          </div>
        </div>

        {/* Card 3 */}
        <div
          onClick={() => onNavigateTo?.('members')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-blue-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 font-bengali">
              {isBn ? '৩. মোট সদস্য' : '3. Total Members'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-slate-900 font-display">
              {actualMembersCount}{' '}
              {isBn && <span className="text-xs font-normal text-slate-500 font-bengali">জন</span>}
            </span>
            <span className="text-xs text-slate-400 font-bengali block mt-0.5">
              {isBn ? 'নিবন্ধিত সদস্য' : 'Registered Members'}
            </span>
          </div>
        </div>

        {/* Card 4 */}
        <div
          onClick={() => onNavigateTo?.('members')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 font-bengali">
              {isBn ? '৪. সক্রিয় সদস্য' : '4. Active Members'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2">
            <span className="text-xl sm:text-2xl font-black text-emerald-700 font-display">
              {activeMembersCount}{' '}
              {isBn && <span className="text-xs font-normal text-slate-500 font-bengali">জন</span>}
            </span>
            <span className="text-xs text-emerald-600 font-bengali block mt-0.5">
              {isBn ? 'সচল সদস্য হিসাব' : 'Active Member Accounts'}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION C: PARTNER CAPITAL & MEMBER SAVINGS (CARDS 5 - 7) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Card 5 */}
        <div
          onClick={() => onNavigateTo?.('partner_capital')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-blue-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <Coins className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '৫. মোট পার্টনার জমা' : '5. Total Partner Deposits'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'মোট অনুমোদিত মূলধন' : 'Approved Partner Capital'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bengali">
              {isBn ? 'ইকুইটি' : 'Equity'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-slate-900 font-display block">
              {formatCurrency(totalPartnerDeposits, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'প্রাথমিক মূলধন + অতিরিক্ত ব্যালেন্স বহিঃজমা'
                : 'Initial Capital + Additional External Deposits'}
            </span>
          </div>
        </div>

        {/* Card 6 */}
        <div
          onClick={() => onNavigateTo?.('partner_capital')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-amber-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '৬. প্রাথমিক জমা বাকি' : '6. Remaining Initial Target'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'প্রাথমিক মূলধন লক্ষ্য' : 'Initial Capital Progress'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bengali">
              {isBn ? 'বকেয়া লক্ষ্য' : 'Target Due'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-amber-700 font-display block">
              {formatCurrency(totalRemainingInitialTarget, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'অংশীদারদের ৳ ১০,০০০ প্রাথমিক লক্ষ্য পূরণে অবশিষ্ট'
                : 'Remaining toward BDT 10,000 initial capital target'}
            </span>
          </div>
        </div>

        {/* Card 7 */}
        <div
          onClick={() => onNavigateTo?.('members')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-sky-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                <PiggyBank className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '৭. মোট সদস্য সঞ্চয়' : '7. Total Member Savings'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'নিট সঞ্চয় স্থিতি' : 'Net Member Deposits'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 font-bengali">
              {isBn ? 'আমানত দায়' : 'Liability'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-slate-900 font-display block">
              {formatCurrency(currentSavingsBalance, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? `মোট জমা ৳${totalSavingsDeposits.toLocaleString()} − উত্তোলন ৳${totalSavingsWithdrawals.toLocaleString()}`
                : `Deposits ${formatCurrency(totalSavingsDeposits, lang)} − Withdrawals ${formatCurrency(totalSavingsWithdrawals, lang)}`}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION D: LOAN & CREDIT PERFORMANCE (CARDS 8 - 10) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Card 8 */}
        <div
          onClick={() => onNavigateTo?.('loans')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '৮. মোট ঋণ বিতরণ' : '8. Total Loan Disbursed'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'সদস্য ঋণ প্রবাহ' : 'Member Credit Outflow'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bengali">
              {isBn ? `${approvedLoans.length} টি লোন` : `${approvedLoans.length} Loans`}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-slate-900 font-display block">
              {formatCurrency(displayedLoanDisbursed, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'সমিতি কর্তৃক সদস্যদের মাঝে বিতরণকৃত ঋণ'
                : 'Total loan principal disbursed to members'}
            </span>
          </div>
        </div>

        {/* Card 9 */}
        <div
          onClick={() => onNavigateTo?.('loans')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-teal-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '৯. মোট কিস্তি আদায়' : '9. Installments Collected'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'আসল ও মুনাফা আদায়' : 'Principal & Profit Recovered'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 font-bengali">
              {isBn ? 'আদায়' : 'Collected'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-teal-700 font-display block">
              {formatCurrency(totalInstallmentCollected, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'সদস্যদের কাছ থেকে মোট কিস্তি জমা'
                : 'Total loan installments collected from members'}
            </span>
          </div>
        </div>

        {/* Card 10 */}
        <div
          onClick={() => onNavigateTo?.('loans')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-amber-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '১০. মাঠে বকেয়া ঋণ' : '10. Outstanding Loan'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'অবশিষ্ট ঋণ স্থিতি' : 'Active Receivable Principal'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bengali">
              {isBn ? 'আদায়যোগ্য' : 'Receivable'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-amber-700 font-display block">
              {formatCurrency(totalOutstandingLoan, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'মাঠে থাকা ঋণের অবশিষ্ট মূল স্থিতি'
                : 'Remaining principal receivable across active loans'}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION E: FEES, GENERAL EXPENSE & BUSINESS LINK (CARDS 11 - 13, ZERO DOUBLE COUNT) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Card 11 */}
        <div
          onClick={() => onNavigateTo?.('members')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-indigo-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '১১. ভর্তি ফি ও বীমা জমা' : '11. Admission & Insurance'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'সংগৃহীত ফি ও নিরাপত্তা তহবিল' : 'Fee & Risk Reserve Pool'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bengali">
              {isBn ? 'ফান্ড' : 'Fund'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-slate-900 font-display block">
              {formatCurrency(totalAdmissionFees + totalInsuranceCollected, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? `ভর্তি ফি: ${formatCurrency(totalAdmissionFees, lang)} · বীমা: ${formatCurrency(totalInsuranceCollected, lang)}`
                : `Admission: ${formatCurrency(totalAdmissionFees, lang)} · Insurance: ${formatCurrency(totalInsuranceCollected, lang)}`}
            </span>
          </div>
        </div>

        {/* Card 12 */}
        <div
          onClick={() => onNavigateTo?.('business')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-emerald-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '১২. ব্যবসায়িক ড্যাশবোর্ড' : '12. Business Portal'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'ব্যবসায়িক প্রকল্প ও বিনিয়োগ' : 'Commercial Enterprises'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bengali">
              {isBn ? `${actualBusinesses.length} প্রকল্প` : `${actualBusinesses.length} Projects`}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-base font-black text-emerald-700 font-bengali block">
              {isBn ? 'ব্যবসার লাভ, খরচ ও ডিপোজিট দেখুন →' : 'View Business Profit, Cost & Deposit →'}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'ব্যবসায়িক হিসাব দ্বৈত গণনা এড়াতে আলাদা ড্যাশবোর্ডে সংরক্ষিত'
                : 'Enterprise metrics tracked exclusively inside Business Dashboard'}
            </span>
          </div>
        </div>

        {/* Card 13 */}
        <div
          onClick={() => onNavigateTo?.('income_expense')}
          className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs hover:border-rose-400 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
                <TrendingDown className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-700 font-bengali block">
                  {isBn ? '১৩. ইত্যাদি খরচ' : '13. General Operating Expense'}
                </span>
                <span className="text-xs text-slate-400 font-bengali">
                  {isBn ? 'সমিতির সাধারণ ব্যয়' : 'Society Operating Outflows'}
                </span>
              </div>
            </div>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-bengali">
              {isBn ? 'খরচ' : 'Expense'}
            </span>
          </div>
          <div className="mt-3">
            <span className="text-xl font-black text-rose-700 font-display block">
              {formatCurrency(totalExpenses, lang)}
            </span>
            <span className="text-xs text-slate-500 font-bengali mt-0.5 block">
              {isBn
                ? 'সমিতির অফিস ও সাধারণ পরিচালন ব্যয় (ব্যবসার খরচ বাদে)'
                : 'Office & general society operating expenses (excluding business costs)'}
            </span>
          </div>
        </div>
      </div>

      {/* Expandable 17-Point Master Cooperative Ledger Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <button
          onClick={() => setShowFormulaDetails(!showFormulaDetails)}
          className="w-full px-4 py-2.5 flex items-center justify-between bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer text-xs font-bold text-slate-700 font-bengali"
        >
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <span>
              {isBn
                ? '১৭-দফা মাস্টার অডিট লেজার ও রিকনসিলিয়েশন ব্যালেন্স শিট (ক্লিক করে দেখুন)'
                : '17-Point Master Audit Ledger & Financial Reconciliation (Click to expand)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-blue-700">
            <span>{showFormulaDetails ? (isBn ? 'সংক্ষেপ করুন' : 'Collapse') : (isBn ? 'বিস্তারিত দেখুন' : 'Expand')}</span>
            {showFormulaDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {showFormulaDetails && (
          <div className="p-4 sm:p-5 border-t border-slate-200 bg-gradient-to-b from-white to-slate-50/60 space-y-4">
            <FormulaCalculatorPanel
              financialState={financialState}
              onUpdateFinancialState={onUpdateFinancialState}
              lang={lang}
            />
          </div>
        )}
      </div>

      {/* 2. ROW 2: REAL CHARTS & QUICK ACTIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Left (6 Cols): সমিতির সার্বিক অবস্থা (Dynamic Bar & Line Chart from Real Transactions) */}
        <div className="lg:col-span-6 rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-700" />
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 font-bengali">
                {isBn ? 'সমিতির সার্বিক অবস্থা' : 'Society Financial Overview'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 font-bengali">
                {isBn ? 'সর্বশেষ ৬ মাস (রিয়েল ডেটা)' : 'Recent 6 Months (Live Data)'}
              </span>
            </div>
          </div>

          {/* Legend */}
          <div className="flex items-center justify-center gap-5 pt-3 pb-2 text-xs font-bold font-bengali text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#2563EB]"></span>
              <span>{isBn ? 'তহবিল আগমন' : 'Inflow'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#059669]"></span>
              <span>{isBn ? 'ব্যয়/বিতরণ' : 'Outflow'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#F59E0B]"></span>
              <span>{isBn ? 'মুনাফা/সারপ্লাস' : 'Profit'}</span>
            </div>
          </div>

          {/* SVG Bar & Line Chart dynamically driven by database */}
          <div className="relative h-56 sm:h-64 w-full mt-2">
            <svg className="w-full h-full overflow-visible" viewBox="0 0 540 220" preserveAspectRatio="none">
              {/* Grid lines */}
              <line x1="40" y1="20" x2="520" y2="20" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="40" y1="75" x2="520" y2="75" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="40" y1="130" x2="520" y2="130" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="40" y1="185" x2="520" y2="185" stroke="#94A3B8" strokeWidth="1.5" />

              {/* Dynamic Y-axis labels */}
              <text x="35" y="24" fill="#64748B" fontSize="10" textAnchor="end" fontFamily="sans-serif">
                {formatShortAxis(maxRawValue)}
              </text>
              <text x="35" y="79" fill="#64748B" fontSize="10" textAnchor="end" fontFamily="sans-serif">
                {formatShortAxis(maxRawValue * 0.66)}
              </text>
              <text x="35" y="134" fill="#64748B" fontSize="10" textAnchor="end" fontFamily="sans-serif">
                {formatShortAxis(maxRawValue * 0.33)}
              </text>
              <text x="35" y="189" fill="#64748B" fontSize="10" textAnchor="end" fontFamily="sans-serif">
                0
              </text>

              {/* Bars for 6 real calendar months */}
              {chartMonths.map((m, idx) => {
                const groupX = 65 + idx * 75;
                const fundHeight = maxRawValue > 0 ? (m.fund / maxRawValue) * 160 : 0;
                const expenseHeight = maxRawValue > 0 ? (m.expense / maxRawValue) * 160 : 0;
                const isHovered = activeChartMonth === idx;

                return (
                  <g
                    key={idx}
                    onMouseEnter={() => setActiveChartMonth(idx)}
                    onMouseLeave={() => setActiveChartMonth(null)}
                    className="cursor-pointer"
                  >
                    {/* Fund Bar (Blue) */}
                    <rect
                      x={groupX}
                      y={185 - Math.max(2, fundHeight)}
                      width="18"
                      height={Math.max(2, fundHeight)}
                      rx="3"
                      fill="#2563EB"
                      opacity={isHovered ? 1 : 0.9}
                      className="transition-all hover:brightness-110"
                    />
                    {/* Expense Bar (Green) */}
                    <rect
                      x={groupX + 22}
                      y={185 - Math.max(2, expenseHeight)}
                      width="18"
                      height={Math.max(2, expenseHeight)}
                      rx="3"
                      fill="#059669"
                      opacity={isHovered ? 1 : 0.9}
                      className="transition-all hover:brightness-110"
                    />

                    {/* Month Label */}
                    <text
                      x={groupX + 20}
                      y="204"
                      fill="#334155"
                      fontSize="11"
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="SolaimanLipi, sans-serif"
                    >
                      {isBn ? m.name : m.nameEn}
                    </text>
                  </g>
                );
              })}

              {/* Dynamic Profit Line (Orange with circles) */}
              {(() => {
                const points = chartMonths
                  .map((m, idx) => {
                    const cx = 65 + idx * 75 + 20;
                    const cy = 185 - (maxRawValue > 0 ? (m.profit / maxRawValue) * 160 : 0);
                    return `${cx},${cy}`;
                  })
                  .join(' ');

                return (
                  <>
                    <polyline
                      fill="none"
                      stroke="#F59E0B"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={points}
                    />
                    {chartMonths.map((m, idx) => {
                      const cx = 65 + idx * 75 + 20;
                      const cy = 185 - (maxRawValue > 0 ? (m.profit / maxRawValue) * 160 : 0);
                      return (
                        <circle
                          key={idx}
                          cx={cx}
                          cy={cy}
                          r="4"
                          fill="#FFFFFF"
                          stroke="#F59E0B"
                          strokeWidth="2.5"
                          className="cursor-pointer transition-transform hover:scale-150"
                        />
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>

          <div className="mt-2 text-center text-xs text-slate-500 font-bengali">
            {allReceipts.length === 0 ? (
              <span>{isBn ? '💡 বাস্তব লেনদেন এন্ট্রি হওয়ার সাথে সাথে চার্টটি রিয়েল-টাইমে আপডেট হবে' : '💡 Chart updates in real-time as transactions are recorded'}</span>
            ) : (
              <span>{isBn ? `মোট ${allReceipts.length} টি অনুমোদিত রসিদ ও লেনদেন থেকে সংকলিত` : `Compiled from ${allReceipts.length} approved receipts & transactions`}</span>
            )}
          </div>
        </div>

        {/* Center (3.5 Cols): আর্থিক সংক্ষিপ্ত চিত্র (Dynamic Donut / Ring Chart) */}
        <div className="lg:col-span-3 rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Briefcase className="w-5 h-5 text-blue-700" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 font-bengali">
              {isBn ? 'আর্থিক সংক্ষিপ্ত চিত্র' : 'Financial Breakdown'}
            </h3>
          </div>

          {/* Interactive Dynamic Donut Ring Chart */}
          <div className="flex flex-col items-center justify-center py-2 relative">
            <div className="relative w-44 h-44 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 100 100">
                {/* Background Ring */}
                <circle cx="50" cy="50" r="38" stroke="#F1F5F9" strokeWidth="15" fill="none" />

                {donutData.sum > 0 ? (
                  <>
                    {/* Segment 1: Member Loan (Blue) */}
                    {donutData.pctLoan > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        stroke="#2563EB"
                        strokeWidth="15"
                        fill="none"
                        strokeDasharray={`${donutData.strokeLoan} ${238.76 - donutData.strokeLoan}`}
                        strokeDashoffset={donutData.offsetLoan}
                        className="transition-all hover:opacity-90 cursor-pointer"
                        onClick={() => onNavigateTo?.('loans')}
                      />
                    )}
                    {/* Segment 2: Savings (Green) */}
                    {donutData.pctSavings > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        stroke="#059669"
                        strokeWidth="15"
                        fill="none"
                        strokeDasharray={`${donutData.strokeSavings} ${238.76 - donutData.strokeSavings}`}
                        strokeDashoffset={donutData.offsetSavings}
                        className="transition-all hover:opacity-90 cursor-pointer"
                        onClick={() => onNavigateTo?.('members')}
                      />
                    )}
                    {/* Segment 3: Business & Capital (Purple) */}
                    {donutData.pctBusiness > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r="38"
                        stroke="#8B5CF6"
                        strokeWidth="15"
                        fill="none"
                        strokeDasharray={`${donutData.strokeBusiness} ${238.76 - donutData.strokeBusiness}`}
                        strokeDashoffset={donutData.offsetBusiness}
                        className="transition-all hover:opacity-90 cursor-pointer"
                        onClick={() => onNavigateTo?.('business')}
                      />
                    )}
                  </>
                ) : (
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="#E2E8F0"
                    strokeWidth="15"
                    fill="none"
                    strokeDasharray="238.76 0"
                  />
                )}
              </svg>

              {/* Center Total Text */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
                <span className="text-sm font-black text-slate-900 font-display truncate max-w-[120px]">
                  {formatCurrency(displayedTotalFund, lang)}
                </span>
                <span className="text-xs font-bold text-slate-500 font-bengali">
                  {isBn ? 'মোট তহবিল' : 'Total Fund'}
                </span>
              </div>
            </div>

            {/* Segment Labels with Real Percentages */}
            <div className="mt-3 w-full space-y-1.5 text-xs font-bold font-bengali">
              <button
                onClick={() => onNavigateTo?.('loans')}
                className="w-full flex items-center justify-between text-slate-700 hover:text-blue-700 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]"></span>
                  <span>{isBn ? 'সদস্য ঋণ' : 'Member Loans'}</span>
                </div>
                <span className="font-mono text-blue-700 font-extrabold">{donutData.pctLoan}%</span>
              </button>

              <button
                onClick={() => onNavigateTo?.('members')}
                className="w-full flex items-center justify-between text-slate-700 hover:text-emerald-700 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#059669]"></span>
                  <span>{isBn ? 'সঞ্চয়' : 'Savings'}</span>
                </div>
                <span className="font-mono text-emerald-700 font-extrabold">{donutData.pctSavings}%</span>
              </button>

              <button
                onClick={() => onNavigateTo?.('business')}
                className="w-full flex items-center justify-between text-slate-700 hover:text-purple-700 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8B5CF6]"></span>
                  <span>{isBn ? 'ব্যবসা ও মূলধন' : 'Business & Capital'}</span>
                </div>
                <span className="font-mono text-purple-700 font-extrabold">{donutData.pctBusiness}%</span>
              </button>
            </div>
          </div>

          {/* Bottom Status Pill */}
          <div className="mt-2 py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center gap-2 text-xs font-bold text-emerald-800 font-bengali">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {displayedTotalFund > 0
                ? (isBn ? 'সমিতির আর্থিক অবস্থা স্থিতিশীল' : 'Financial Condition Stable')
                : (isBn ? 'ডাটাবেজ সংযুক্ত ও প্রস্তুত' : 'Database Connected & Ready')}
            </span>
          </div>
        </div>

        {/* Right (2.5 Cols): দ্রুত কার্যক্রম (Quick Actions Connected to Routes) */}
        <div className="lg:col-span-3 rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Zap className="w-5 h-5 text-amber-500 fill-amber-500" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 font-bengali">
              {isBn ? 'দ্রুত কার্যক্রম' : 'Quick Actions'}
            </h3>
          </div>

          <div className="space-y-2 py-2">
            {/* 1. নতুন সদস্য ভর্তি */}
            <button
              onClick={() => onNavigateTo?.('members')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-800 hover:text-blue-900 flex items-center gap-2.5 transition-all text-xs font-bold font-bengali cursor-pointer active:scale-98"
            >
              <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <UserPlus className="w-4 h-4" />
              </div>
              <span className="truncate">{isBn ? 'নতুন সদস্য ভর্তি' : 'New Member Registration'}</span>
            </button>

            {/* 2. নতুন পার্টনার নিবন্ধন */}
            <button
              onClick={() => onNavigateTo?.('partners')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 hover:text-emerald-900 flex items-center gap-2.5 transition-all text-xs font-bold font-bengali cursor-pointer active:scale-98"
            >
              <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <span className="truncate">{isBn ? 'নতুন পার্টনার নিবন্ধন' : 'New Partner Registration'}</span>
            </button>

            {/* 3. ঋণ অনুমোদন */}
            <button
              onClick={() => onNavigateTo?.('loans')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-teal-50 border border-slate-200 hover:border-teal-300 text-slate-800 hover:text-teal-900 flex items-center gap-2.5 transition-all text-xs font-bold font-bengali cursor-pointer active:scale-98"
            >
              <div className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="truncate">{isBn ? 'ঋণ অনুমোদন' : 'Loan Approval'}</span>
            </button>

            {/* 4. মুনাফা বরাদ্দ */}
            <button
              onClick={() => onNavigateTo?.('profit_management')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-slate-800 hover:text-amber-900 flex items-center gap-2.5 transition-all text-xs font-bold font-bengali cursor-pointer active:scale-98"
            >
              <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <Coins className="w-4 h-4" />
              </div>
              <span className="truncate">{isBn ? 'মুনাফা বরাদ্দ' : 'Profit Allocation'}</span>
            </button>

            {/* 5. ব্যবসা প্রকল্প যোগ */}
            <button
              onClick={() => onNavigateTo?.('business')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-slate-800 hover:text-indigo-900 flex items-center gap-2.5 transition-all text-xs font-bold font-bengali cursor-pointer active:scale-98"
            >
              <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <span className="truncate">{isBn ? 'ব্যবসা প্রকল্প যোগ' : 'Add Business Project'}</span>
            </button>

            {/* 6. রিপোর্ট দেখুন */}
            <button
              onClick={() => onNavigateTo?.('reports')}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-slate-800 hover:text-sky-900 flex items-center gap-2.5 transition-all text-xs font-bold font-bengali cursor-pointer active:scale-98"
            >
              <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <span className="truncate">{isBn ? 'রিপোর্ট দেখুন' : 'View Financial Reports'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. ROW 3: REAL SUMMARY & RECENT ACTIVITIES */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Card 1: সদস্য ও পার্টনার সারসংক্ষেপ */}
        <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-700" />
              <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                {isBn ? 'সদস্য ও পার্টনার সারসংক্ষেপ' : 'Members & Partners'}
              </h3>
            </div>
            <button
              onClick={() => onNavigateTo?.('members')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 font-bengali cursor-pointer"
            >
              <span>{isBn ? 'সকল দেখুন' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-3">
            {/* Member Sub-card (Green tint) */}
            <div
              onClick={() => onNavigateTo?.('members')}
              className="p-3.5 rounded-xl bg-[#EAF8F0] border border-emerald-200/80 text-center space-y-1 cursor-pointer hover:bg-emerald-100/50 transition-colors"
            >
              <Users className="w-6 h-6 text-emerald-600 mx-auto" />
              <span className="text-xs font-bold text-slate-600 font-bengali block">
                {isBn ? 'মোট সদস্য' : 'Total Members'}
              </span>
              <div className="text-lg font-black text-slate-900 font-display">
                {actualMembersCount > 0 ? `${actualMembersCount} ${isBn ? 'জন' : ''}` : (isBn ? '০ জন' : '0')}
              </div>
              <div className="text-xs font-bold text-slate-500 font-bengali pt-1 border-t border-emerald-200/60 truncate">
                {isBn
                  ? `সক্রিয়: ${activeMembersCount} | নিষ্ক্রিয়: ${inactiveMembersCount}`
                  : `Active: ${activeMembersCount} | Inact: ${inactiveMembersCount}`}
              </div>
            </div>

            {/* Partner Sub-card (Blue tint) */}
            <div
              onClick={() => onNavigateTo?.('partners')}
              className="p-3.5 rounded-xl bg-[#EBF4FE] border border-blue-200/80 text-center space-y-1 cursor-pointer hover:bg-blue-100/50 transition-colors"
            >
              <Briefcase className="w-6 h-6 text-blue-600 mx-auto" />
              <span className="text-xs font-bold text-slate-600 font-bengali block">
                {isBn ? 'মোট পার্টনার' : 'Total Partners'}
              </span>
              <div className="text-lg font-black text-slate-900 font-display">
                {actualPartnersCount > 0 ? `${actualPartnersCount} ${isBn ? 'জন' : ''}` : (isBn ? '০ জন' : '0')}
              </div>
              <div className="text-xs font-bold text-slate-500 font-bengali pt-1 border-t border-blue-200/60 truncate">
                {actualPartnersCount > 0
                  ? (isBn ? `সক্রিয়: ${activePartnersCount} | নিষ্ক্রিয়: ${inactivePartnersCount}` : `Active: ${activePartnersCount} | Inact: ${inactivePartnersCount}`)
                  : (isBn ? 'কোনো পার্টনার নেই' : 'No partner')}
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: ঋণ ও সঞ্চয় সারসংক্ষেপ */}
        <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <PiggyBank className="w-5 h-5 text-emerald-700" />
              <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                {isBn ? 'ঋণ ও সঞ্চয় সারসংক্ষেপ' : 'Loans & Savings'}
              </h3>
            </div>
            <button
              onClick={() => onNavigateTo?.('loans')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 font-bengali cursor-pointer"
            >
              <span>{isBn ? 'সকল দেখুন' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-3">
            {/* Loan Sub-card (Purple/Blue tint) */}
            <div
              onClick={() => onNavigateTo?.('loans')}
              className="p-3.5 rounded-xl bg-[#F5F3FF] border border-purple-200/80 text-center space-y-1 cursor-pointer hover:bg-purple-100/50 transition-colors"
            >
              <TrendingUp className="w-6 h-6 text-purple-600 mx-auto" />
              <span className="text-xs font-bold text-slate-600 font-bengali block">
                {isBn ? 'মোট ঋণ বিতরণ' : 'Total Loans'}
              </span>
              <div className="text-base sm:text-lg font-black text-slate-900 font-display truncate">
                {formatCurrency(displayedLoanDisbursed, lang)}
              </div>
              <div className="text-xs font-bold text-rose-600 font-bengali pt-1 border-t border-purple-200/60 truncate">
                {isBn ? `বকেয়া: ${formatCurrency(totalOutstandingLoan, lang)}` : `Overdue: ${formatCurrency(totalOutstandingLoan, lang)}`}
              </div>
            </div>

            {/* Savings Sub-card (Green tint) */}
            <div
              onClick={() => onNavigateTo?.('members')}
              className="p-3.5 rounded-xl bg-[#ECFDF5] border border-emerald-200/80 text-center space-y-1 cursor-pointer hover:bg-emerald-100/50 transition-colors"
            >
              <PiggyBank className="w-6 h-6 text-emerald-600 mx-auto" />
              <span className="text-xs font-bold text-slate-600 font-bengali block">
                {isBn ? 'মোট সঞ্চয় জমা' : 'Savings Deposit'}
              </span>
              <div className="text-base sm:text-lg font-black text-slate-900 font-display truncate">
                {formatCurrency(displayedSavingsDeposits, lang)}
              </div>
              <div className="text-xs font-bold text-emerald-700 font-bengali pt-1 border-t border-emerald-200/60 truncate">
                {isBn ? `বর্তমান: ${formatCurrency(displayedSavingsBalance, lang)}` : `Current: ${formatCurrency(displayedSavingsBalance, lang)}`}
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: সাম্প্রতিক কার্যক্রম (Live Audit & Receipts Feed) */}
        <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-blue-700" />
              <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                {isBn ? 'সাম্প্রতিক কার্যক্রম' : 'Recent Activities'}
              </h3>
            </div>
            <button
              onClick={() => onNavigateTo?.('audit_log')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 font-bengali cursor-pointer"
            >
              <span>{isBn ? 'সকল দেখুন' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentActivities.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs font-bengali space-y-1">
              <Clock className="w-8 h-8 mx-auto text-slate-300" />
              <p className="font-bold text-slate-600">{isBn ? 'কোনো সাম্প্রতিক কার্যক্রম নেই' : 'No recent activities'}</p>
              <p className="text-xs text-slate-400">
                {isBn ? 'নতুন লেনদেন বা অনুমোদন সম্পন্ন হলে এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।' : 'New actions and transactions will appear here.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 mt-2 text-xs font-bengali">
              {recentActivities.map((act) => (
                <div key={act.id} className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 rounded-lg px-1 transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full ${act.color} shrink-0`}></span>
                    <span className="font-bold text-slate-800 truncate" title={act.title}>
                      {act.title}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-400 shrink-0 font-mono">
                    {act.time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. ROW 4: REAL ONGOING PROJECTS, NOTICES & SYSTEM STATUS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Card 1: চলমান প্রকল্পসমূহ (Projects Table from Real Business Center) */}
        <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-700" />
              <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                {isBn ? 'চলমান প্রকল্পসমূহ' : 'Ongoing Projects'}
              </h3>
            </div>
            <button
              onClick={() => onNavigateTo?.('business')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 font-bengali cursor-pointer"
            >
              <span>{isBn ? 'সকল দেখুন' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {actualBusinesses.length === 0 ? (
            <div className="py-6 text-center text-slate-400 text-xs font-bengali space-y-1">
              <Building2 className="w-8 h-8 mx-auto text-slate-300" />
              <p className="font-bold text-slate-600">{isBn ? 'কোনো সক্রিয় বাণিজ্যিক প্রকল্প নেই' : 'No active projects'}</p>
              <button
                onClick={() => onNavigateTo?.('business')}
                className="text-blue-600 font-bold hover:underline cursor-pointer"
              >
                {isBn ? '+ নতুন ব্যবসা যোগ করুন' : '+ Create Business'}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto mt-2 text-xs font-bengali">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-bold text-xs">
                    <th className="pb-2">{isBn ? 'প্রকল্পের নাম' : 'Project'}</th>
                    <th className="pb-2">{isBn ? 'ধরন' : 'Category'}</th>
                    <th className="pb-2 text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {actualBusinesses.slice(0, 4).map((b) => (
                    <tr
                      key={b.id}
                      className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                      onClick={() => onNavigateTo?.('business')}
                    >
                      <td className="py-2.5 font-bold text-slate-800 truncate max-w-[140px]">{b.nameBn}</td>
                      <td className="py-2.5 text-slate-500 text-xs truncate max-w-[110px]">{b.category}</td>
                      <td className="py-2.5 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs">
                          {b.status === 'ACTIVE' ? (isBn ? 'চলমান' : 'Active') : b.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-slate-400 mt-2 text-center">
                {isBn ? 'বিস্তারিত ডিপোজিট, খরচ ও লাভ দেখতে ব্যবসা ড্যাশবোর্ডে ক্লিক করুন।' : 'Open Business Dashboard for profit, expense & deposits.'}
              </p>
            </div>
          )}
        </div>

        {/* Card 2: গুরুত্বপূর্ণ নোটিশ (Connected to Real Notice Board) */}
        <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-700" />
              <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                {isBn ? 'গুরুত্বপূর্ণ নোটিশ' : 'Important Notices'}
              </h3>
            </div>
            <button
              onClick={() => onNavigateTo?.('notices')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-0.5 font-bengali cursor-pointer"
            >
              <span>{isBn ? 'সকল দেখুন' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {realNotices.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs font-bengali space-y-1">
              <Calendar className="w-8 h-8 mx-auto text-slate-300" />
              <p className="font-bold text-slate-600">{isBn ? 'বর্তমানে কোনো সক্রিয় নোটিশ নেই' : 'No active notices'}</p>
              <button
                onClick={() => onNavigateTo?.('notices')}
                className="text-blue-600 font-bold hover:underline cursor-pointer"
              >
                {isBn ? '+ নতুন নোটিশ প্রকাশ করুন' : '+ Publish Notice'}
              </button>
            </div>
          ) : (
            <div className="space-y-3 mt-2 text-xs font-bengali">
              {realNotices.map((n) => {
                const day = n.publishedDate ? n.publishedDate.split('-')[2] || '01' : '01';
                const month = n.publishedDate ? n.publishedDate.split('-')[1] || '01' : '01';
                const monthNamesBn = ['', 'জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
                const monthNamesEn = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                const monthIndex = parseInt(month, 10);
                const monthLabel = isBn
                  ? monthNamesBn[monthIndex] || 'নভে'
                  : monthNamesEn[monthIndex] || 'Nov';

                const badgeBg =
                  n.priority === 'URGENT'
                    ? 'bg-rose-100 text-rose-800'
                    : n.priority === 'HIGH'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-blue-100 text-blue-800';

                return (
                  <div
                    key={n.id}
                    onClick={() => onNavigateTo?.('notices')}
                    className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className={`w-10 h-10 rounded-xl ${badgeBg} flex flex-col items-center justify-center shrink-0 leading-tight`}>
                      <span className="text-xs font-black font-mono">{day}</span>
                      <span className="text-xs font-bold">{monthLabel}</span>
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-extrabold text-slate-900 truncate" title={n.title}>
                        {n.title}
                      </h4>
                      <p className="text-xs text-slate-500 truncate" title={n.content}>
                        {n.content}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Card 3: সিস্টেম স্ট্যাটাস (Real Database & Infrastructure Status) */}
        <div className="rounded-2xl p-4 sm:p-5 bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700" />
              <h3 className="text-sm font-extrabold text-slate-900 font-bengali">
                {isBn ? 'সিস্টেম স্ট্যাটাস' : 'System Status'}
              </h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold font-bengali">
              {isBn ? 'সুষ্ঠুভাবে চলছে' : 'Optimal'}
            </span>
          </div>

          <div className="divide-y divide-slate-100 mt-2 text-xs font-bengali">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">{isBn ? 'ডাটাবেজ সংযোগ' : 'Database Status'}</span>
              <span className="font-bold text-emerald-700 flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-emerald-600" />
                {isBn ? 'সংযুক্ত ও সুরক্ষিত' : 'Connected & Synced'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">{isBn ? 'সর্বশেষ সিঙ্ক / লগইন' : 'Last Sync / Login'}</span>
              <span className="font-bold font-mono text-slate-800 text-xs">
                {lastSyncTimeFormatted}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">{isBn ? 'অপেক্ষমাণ অনুমোদন' : 'Pending Approvals'}</span>
              <span
                onClick={() => onNavigateTo?.('approvals')}
                className={`font-bold font-mono px-2 py-0.5 rounded-full text-xs cursor-pointer ${
                  pendingApprovalsCount > 0
                    ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {pendingApprovalsCount} {isBn ? 'টি অনুরোধ' : 'Requests'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-500">{isBn ? 'নিবন্ধিত মোট একাউন্ট' : 'Total Accounts'}</span>
              <span className="font-bold font-display text-blue-700 text-sm">
                {actualMembersCount + actualPartnersCount} {isBn ? 'টি' : 'Accounts'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

