import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Calendar,
  CheckCircle2,
  Coins,
  Edit3,
  History,
  Info,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  TrendingUp,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { Language, TransactionRecord } from '../../../types/dashboard';
import { PaymentMethod } from '../../../types/member';
import { PartnerRecord } from '../../../types/partner';
import { formatCurrency } from '../../../utils/formatters';
import { getLocalTodayDateISO } from '../../../services/loanCalculator';
import { partnerService } from '../../../services/partnerService';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import {
  ManualSocietyProfitEntry,
  ProfitPeriodType,
  formatMonthKeyLabel,
  formatYearKeyLabel,
  profitManagementService,
} from '../../../services/profitManagementService';

interface ProfitManagementViewProps {
  lang: Language;
  onAddTransaction?: (trx: TransactionRecord) => void;
  onViewReceipt?: (receiptNo: string) => void;
}

export const ProfitManagementView: React.FC<ProfitManagementViewProps> = ({
  lang,
  onAddTransaction,
  onViewReceipt,
}) => {
  const isBn = lang === 'bn';
  const todayIso = getLocalTodayDateISO();
  const currentMonth = todayIso.slice(0, 7);
  const currentYear = todayIso.slice(0, 4);

  const [refreshTick, setRefreshTick] = useState(0);
  const [activeTab, setActiveTab] = useState<'SOCIETY_PROFIT' | 'PARTNER_PROFIT'>('SOCIETY_PROFIT');
  const [memberPeriodTab, setMemberPeriodTab] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');

  // Period selectors for KPI view
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(currentMonth);
  const [selectedYearKey, setSelectedYearKey] = useState<string>(currentYear);

  // Inline feedback banner (never window.alert)
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Manual Society Profit Calculator Form State
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [periodType, setPeriodType] = useState<ProfitPeriodType>('MONTHLY');
  const [periodKey, setPeriodKey] = useState<string>(currentMonth);
  const [periodLabel, setPeriodLabel] = useState<string>(() => formatMonthKeyLabel(currentMonth).bn);
  const [entryDate, setEntryDate] = useState<string>(todayIso);
  const [memberLoanProfitInput, setMemberLoanProfitInput] = useState<number>(0);
  const [admissionFeeInput, setAdmissionFeeInput] = useState<number>(0);
  const [businessProfitInput, setBusinessProfitInput] = useState<number>(0);
  const [otherIncomeInput, setOtherIncomeInput] = useState<number>(0);
  const [operatingExpensesInput, setOperatingExpensesInput] = useState<number>(0);
  const [useOverrideNet, setUseOverrideNet] = useState<boolean>(false);
  const [overrideNetInput, setOverrideNetInput] = useState<number>(0);
  const [notesInput, setNotesInput] = useState<string>('');

  // Partner Profit Manual Assignment State
  const [partnerSearch, setPartnerSearch] = useState<string>('');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [referencePoolAmount, setReferencePoolAmount] = useState<number>(0);
  const [partnerProfitAmount, setPartnerProfitAmount] = useState<string>('');
  const [partnerProfitPeriod, setPartnerProfitPeriod] = useState<string>(() => formatMonthKeyLabel(currentMonth).bn);
  const [partnerProfitReason, setPartnerProfitReason] = useState<string>('সমিতির নিট মুনাফা হতে ম্যানুয়াল বরাদ্দ');
  const [partnerProfitNotes, setPartnerProfitNotes] = useState<string>('');

  // Partner Payout State (Optional Payout from Saved Profit Balance)
  const [showPayoutBox, setShowPayoutBox] = useState<boolean>(false);
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [payoutMethod, setPayoutMethod] = useState<PaymentMethod>('CASH');
  const [payoutNote, setPayoutNote] = useState<string>('পার্টনার লভ্যাংশ পরিশোধ');

  // Inline reversal confirmation state
  const [reversingItem, setReversingItem] = useState<{ kind: 'ALLOCATION' | 'PAYMENT'; id: string } | null>(null);
  const [reversalReason, setReversalReason] = useState<string>('ভুল হিসাব সংশোধন');

  useEffect(() => {
    const bump = () => setRefreshTick((t) => t + 1);
    window.addEventListener('bbl_cloud_sync_updated', bump);
    window.addEventListener('bbl_local_storage_mutated', bump);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', bump);
      window.removeEventListener('bbl_local_storage_mutated', bump);
    };
  }, []);

  const analytics = useMemo(() => {
    void refreshTick;
    return profitManagementService.getMemberProfitAnalytics();
  }, [refreshTick]);

  const totalBusinessNetProfit = useMemo(() => {
    void refreshTick;
    return profitManagementService.getTotalBusinessNetProfit();
  }, [refreshTick]);

  const manualEntries = useMemo(() => {
    void refreshTick;
    return profitManagementService.getAllManualEntries();
  }, [refreshTick]);

  const partners = useMemo(() => {
    void refreshTick;
    return partnerService.getAllPartners();
  }, [refreshTick]);

  const allAllocations = useMemo(() => {
    void refreshTick;
    return partnerService.getAllProfitAllocations();
  }, [refreshTick]);

  const allPayments = useMemo(() => {
    void refreshTick;
    return partnerService.getAllProfitPayments();
  }, [refreshTick]);

  // Select first partner by default when partners exist
  useEffect(() => {
    if (!selectedPartnerId && partners.length > 0) {
      setSelectedPartnerId(partners[0].id);
    }
  }, [partners, selectedPartnerId]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    analytics.monthlyRows.forEach((r) => {
      if (/^\d{4}-\d{2}$/.test(r.periodKey)) set.add(r.periodKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [analytics.monthlyRows, currentMonth]);

  const availableYears = useMemo(() => {
    const set = new Set<string>([currentYear]);
    analytics.yearlyRows.forEach((r) => {
      if (/^\d{4}$/.test(r.periodKey)) set.add(r.periodKey);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [analytics.yearlyRows, currentYear]);

  const selectedMonthStats = analytics.monthlyMap[selectedMonthKey] || {
    periodKey: selectedMonthKey,
    labelBn: formatMonthKeyLabel(selectedMonthKey).bn,
    labelEn: formatMonthKeyLabel(selectedMonthKey).en,
    profitCollected: 0,
    principalCollected: 0,
    totalCollected: 0,
    installmentCount: 0,
  };

  const selectedYearStats = analytics.yearlyMap[selectedYearKey] || {
    periodKey: selectedYearKey,
    labelBn: formatYearKeyLabel(selectedYearKey).bn,
    labelEn: formatYearKeyLabel(selectedYearKey).en,
    profitCollected: 0,
    principalCollected: 0,
    totalCollected: 0,
    installmentCount: 0,
  };

  const totalAllocatedToPartners = useMemo(() => {
    return allAllocations
      .filter((a) => a.status === 'POSTED')
      .reduce((sum, a) => sum + (a.allocatedAmount || 0), 0);
  }, [allAllocations]);

  const latestManualProfitTotal = useMemo(() => {
    if (manualEntries.length === 0) return 0;
    return manualEntries[0].finalSocietyProfit || 0;
  }, [manualEntries]);

  const calculatedSocietyNet = useMemo(() => {
    return (
      Number(memberLoanProfitInput || 0) +
      Number(admissionFeeInput || 0) +
      Number(businessProfitInput || 0) +
      Number(otherIncomeInput || 0) -
      Number(operatingExpensesInput || 0)
    );
  }, [memberLoanProfitInput, admissionFeeInput, businessProfitInput, otherIncomeInput, operatingExpensesInput]);

  const effectiveSocietyNet = useOverrideNet ? Number(overrideNetInput || 0) : calculatedSocietyNet;

  // Partner financial rows with live share & deposit breakdown
  const partnerSummaries = useMemo(() => {
    const totalSystemCash = partners.reduce((sum, p) => {
      const b = partnerFinancialService.getPartnerAccountBreakdown(p.id);
      return sum + (b.totalExternalDeposits || 0);
    }, 0);

    return partners.map((p) => {
      const b = partnerFinancialService.getPartnerAccountBreakdown(p.id);
      const totalDeposit = b.totalExternalDeposits || 0;
      const computedSharePct =
        p.sharePercent && p.sharePercent > 0
          ? p.sharePercent
          : totalSystemCash > 0
          ? Number(((totalDeposit / totalSystemCash) * 100).toFixed(2))
          : 0;
      return {
        partner: p,
        totalDeposit,
        computedSharePct,
      };
    });
  }, [partners]);

  const filteredPartnerSummaries = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    if (!q) return partnerSummaries;
    return partnerSummaries.filter(
      ({ partner }) =>
        partner.id.toLowerCase().includes(q) ||
        partner.partnerName.toLowerCase().includes(q) ||
        (partner.partnerCode || '').toLowerCase().includes(q) ||
        (partner.mobileNumber || '').includes(q)
    );
  }, [partnerSummaries, partnerSearch]);

  const selectedPartnerSummary = useMemo(() => {
    return partnerSummaries.find((s) => s.partner.id === selectedPartnerId) || null;
  }, [partnerSummaries, selectedPartnerId]);

  const selectedPartnerAllocations = useMemo(() => {
    if (!selectedPartnerSummary) return [];
    return allAllocations.filter((a) => a.partnerId === selectedPartnerSummary.partner.id);
  }, [allAllocations, selectedPartnerSummary]);

  const selectedPartnerPayments = useMemo(() => {
    if (!selectedPartnerSummary) return [];
    return allPayments.filter((p) => p.partnerId === selectedPartnerSummary.partner.id);
  }, [allPayments, selectedPartnerSummary]);

  // Handlers for Society Profit Form
  const handlePeriodTypeChange = (nextType: ProfitPeriodType) => {
    setPeriodType(nextType);
    if (nextType === 'MONTHLY') {
      setPeriodKey(selectedMonthKey);
      setPeriodLabel(formatMonthKeyLabel(selectedMonthKey).bn);
    } else if (nextType === 'YEARLY') {
      setPeriodKey(selectedYearKey);
      setPeriodLabel(formatYearKeyLabel(selectedYearKey).bn);
    } else {
      setPeriodKey(`CUSTOM-${todayIso}`);
      setPeriodLabel(isBn ? 'কাস্টম হিসাবকাল' : 'Custom Period');
    }
  };

  const handlePrefillAutoFigures = (targetType?: ProfitPeriodType, targetKey?: string) => {
    const effType = targetType || periodType;
    const effKey = targetKey || periodKey;

    let loanProfit = analytics.totalLoanProfitCollected;
    if (effType === 'MONTHLY') {
      loanProfit = analytics.monthlyMap[effKey]?.profitCollected || 0;
    } else if (effType === 'YEARLY') {
      loanProfit = analytics.yearlyMap[effKey]?.profitCollected || 0;
    }

    setMemberLoanProfitInput(Math.round(loanProfit));
    setAdmissionFeeInput(Math.round(analytics.totalAdmissionFees));
    setBusinessProfitInput(Math.round(totalBusinessNetProfit));
    setStatusBanner({
      type: 'success',
      text: isBn
        ? 'অটো হিসাব ফর্মে বসানো হয়েছে। প্রয়োজনে যেকোনো ঘর পরিবর্তন করে সেভ করুন।'
        : 'Auto-calculated figures loaded into the form. Review and save when ready.',
    });
  };

  const handleLoadPeriodRowIntoForm = (type: 'MONTHLY' | 'YEARLY', key: string, profit: number, label: string) => {
    setEditingEntryId(null);
    setPeriodType(type);
    setPeriodKey(key);
    setPeriodLabel(label);
    setMemberLoanProfitInput(Math.round(profit));
    setUseOverrideNet(false);
    setStatusBanner({
      type: 'success',
      text: isBn
        ? `${label}-এর সদস্য লোন লাভ ৳ ${Math.round(profit).toLocaleString()} ক্যালকুলেটরে বসানো হয়েছে।`
        : `Loaded ${label} loan profit into calculator.`,
    });
  };

  const resetSocietyForm = () => {
    setEditingEntryId(null);
    setPeriodType('MONTHLY');
    setPeriodKey(selectedMonthKey);
    setPeriodLabel(formatMonthKeyLabel(selectedMonthKey).bn);
    setEntryDate(todayIso);
    setMemberLoanProfitInput(0);
    setAdmissionFeeInput(0);
    setBusinessProfitInput(0);
    setOtherIncomeInput(0);
    setOperatingExpensesInput(0);
    setUseOverrideNet(false);
    setOverrideNetInput(0);
    setNotesInput('');
  };

  const handleEditManualEntry = (entry: ManualSocietyProfitEntry) => {
    setEditingEntryId(entry.id);
    setPeriodType(entry.periodType);
    setPeriodKey(entry.periodKey);
    setPeriodLabel(entry.periodLabel);
    setEntryDate(entry.entryDate);
    setMemberLoanProfitInput(entry.memberLoanProfit);
    setAdmissionFeeInput(entry.admissionAndFeeIncome);
    setBusinessProfitInput(entry.businessProfit);
    setOtherIncomeInput(entry.otherIncome);
    setOperatingExpensesInput(entry.operatingExpenses);
    if (typeof entry.manualOverrideNetProfit === 'number') {
      setUseOverrideNet(true);
      setOverrideNetInput(entry.manualOverrideNetProfit);
    } else {
      setUseOverrideNet(false);
      setOverrideNetInput(0);
    }
    setNotesInput(entry.notes || '');
  };

  const handleSaveManualSocietyProfit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodLabel.trim()) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'অনুগ্রহ করে হিসাবকাল বা মেয়াদের নাম লিখুন।' : 'Please enter a period label.',
      });
      return;
    }

    const res = profitManagementService.saveManualEntry({
      id: editingEntryId || undefined,
      periodType,
      periodKey: periodKey.trim() || todayIso,
      periodLabel: periodLabel.trim(),
      memberLoanProfit: Number(memberLoanProfitInput || 0),
      admissionAndFeeIncome: Number(admissionFeeInput || 0),
      businessProfit: Number(businessProfitInput || 0),
      otherIncome: Number(otherIncomeInput || 0),
      operatingExpenses: Number(operatingExpensesInput || 0),
      manualOverrideNetProfit: useOverrideNet ? Number(overrideNetInput || 0) : null,
      notes: notesInput,
      entryDate,
      actor: 'সমিতি কর্তৃপক্ষ',
    });

    if (res.success && res.entry) {
      setReferencePoolAmount(res.entry.finalSocietyProfit);
      setPartnerProfitPeriod(res.entry.periodLabel);
      setStatusBanner({ type: 'success', text: res.message });
      resetSocietyForm();
      setRefreshTick((t) => t + 1);
    } else {
      setStatusBanner({ type: 'error', text: res.message });
    }
  };

  const handleDeleteManualEntry = (id: string) => {
    const res = profitManagementService.deleteManualEntry(id);
    setStatusBanner({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      if (editingEntryId === id) resetSocietyForm();
      setRefreshTick((t) => t + 1);
    }
  };

  const handleUseEntryForPartnerReference = (entry: ManualSocietyProfitEntry) => {
    setReferencePoolAmount(entry.finalSocietyProfit);
    setPartnerProfitPeriod(entry.periodLabel);
    setActiveTab('PARTNER_PROFIT');
    setStatusBanner({
      type: 'success',
      text: isBn
        ? `${entry.periodLabel}-এর ৳ ${entry.finalSocietyProfit.toLocaleString()} রেফারেন্স পুল হিসেবে নেওয়া হয়েছে। এখন প্রতিটি পার্টনারের আইডিতে গিয়ে ম্যানুয়াল পরিমাণ সেভ করুন।`
        : 'Loaded as reference pool. Enter and save each partner amount individually.',
    });
  };

  // Manual Individual Partner Profit Save (STRICTLY 1 PARTNER AT A TIME)
  const handleSaveSinglePartnerProfit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartnerSummary) return;

    const amt = Number(partnerProfitAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setStatusBanner({
        type: 'error',
        text: isBn ? 'অনুগ্রহ করে ০-এর বেশি একটি সঠিক মুনাফার পরিমাণ লিখুন।' : 'Enter a valid profit amount greater than 0.',
      });
      return;
    }

    const p: PartnerRecord = selectedPartnerSummary.partner;
    const res = partnerService.allocatePartnerProfits({
      allocations: [{ partnerId: p.id, amount: amt }],
      period: partnerProfitPeriod.trim() || formatMonthKeyLabel(currentMonth).bn,
      reason: partnerProfitReason.trim() || 'ম্যানুয়াল মুনাফা সংরক্ষণ',
      description:
        partnerProfitNotes.trim() ||
        `সমিতি অফিস দ্বারা পার্টনার আইডি ${p.id}-এ ম্যানুয়াল হিসাব করে সংরক্ষিত মুনাফা।`,
      actor: 'সমিতি কর্তৃপক্ষ',
    });

    if (res.success) {
      setStatusBanner({
        type: 'success',
        text: isBn
          ? `পার্টনার ${p.partnerName} (${p.id})-এর একাউন্টে ম্যানুয়ালভাবে ৳ ${amt.toLocaleString()} মুনাফা সেভ করা হয়েছে।`
          : `Saved ৳ ${amt.toLocaleString()} profit to partner ${p.id}.`,
      });
      setPartnerProfitAmount('');
      setPartnerProfitNotes('');
      setRefreshTick((t) => t + 1);
    } else {
      setStatusBanner({ type: 'error', text: res.message });
    }
  };

  // Payout From Partner Saved Profit Balance
  const handleRecordPartnerPayout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartnerSummary) return;
    const p = selectedPartnerSummary.partner;
    const amt = Number(payoutAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setStatusBanner({ type: 'error', text: isBn ? 'পরিশোধের সঠিক পরিমাণ লিখুন।' : 'Enter valid payout amount.' });
      return;
    }

    const res = partnerService.recordProfitPayment({
      partnerId: p.id,
      amount: amt,
      paymentMethod: payoutMethod,
      notes: payoutNote,
      actor: 'সমিতি কর্তৃপক্ষ',
    });

    if (res.success && res.record) {
      if (onAddTransaction) {
        onAddTransaction({
          id: `TRX-PAY-${Date.now().toString().slice(-6)}`,
          date: res.record.paymentDate,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          referenceType: 'PARTNER',
          referenceId: p.id,
          referenceName: `${p.partnerName} (${p.partnerCode})`,
          transactionType: 'অংশীদার লভ্যাংশ পরিশোধ',
          amount: amt,
          paymentMethod: payoutMethod,
          debitAccount: '2005-Partner Profit Payable',
          creditAccount: payoutMethod === 'CASH' ? '1001-Cash in Hand' : '1002-Bank Account',
          approvalStatus: 'POSTED',
          approvedBy: 'সমিতি কর্তৃপক্ষ',
          postedBy: 'মুনাফা ব্যবস্থাপনা ডেস্ক',
          receiptNumber: res.record.receiptNumber,
          auditTrail: `Partner profit payout ৳${amt.toLocaleString()} to ${p.id}`,
        });
      }
      setStatusBanner({ type: 'success', text: res.message });
      setPayoutAmount('');
      setShowPayoutBox(false);
      setRefreshTick((t) => t + 1);
      if (onViewReceipt && res.record.receiptNumber) {
        onViewReceipt(res.record.receiptNumber);
      }
    } else {
      setStatusBanner({ type: 'error', text: res.message });
    }
  };

  const handleConfirmReversal = () => {
    if (!reversingItem) return;
    const res =
      reversingItem.kind === 'ALLOCATION'
        ? partnerService.reverseProfitAllocation(reversingItem.id, reversalReason, 'সমিতি কর্তৃপক্ষ')
        : partnerService.reverseProfitPayment(reversingItem.id, reversalReason, 'সমিতি কর্তৃপক্ষ');

    setStatusBanner({ type: res.success ? 'success' : 'error', text: res.message });
    setReversingItem(null);
    setReversalReason('ভুল হিসাব সংশোধন');
    setRefreshTick((t) => t + 1);
  };

  const suggestedHelperAmount = useMemo(() => {
    if (!selectedPartnerSummary || referencePoolAmount <= 0 || selectedPartnerSummary.computedSharePct <= 0) {
      return 0;
    }
    return Math.round((referencePoolAmount * selectedPartnerSummary.computedSharePct) / 100);
  }, [selectedPartnerSummary, referencePoolAmount]);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header Bar */}
      <div className="p-6 rounded-2xl bg-white border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-xs font-mono text-emerald-700 font-semibold uppercase tracking-wider block">
            Profit Accounting &amp; Manual Partner Allocation
          </span>
          <h2 className="text-xl font-bold text-slate-900 font-display">
            {isBn ? 'মুনাফা ব্যবস্থাপনা ও লভ্যাংশ হিসাব' : 'Profit Management & Manual Distribution'}
          </h2>
          <p className="text-xs text-slate-600 font-bengali max-w-3xl leading-relaxed">
            {isBn
              ? 'সদস্যদের কিস্তি থেকে মোট, মাসিক ও বাৎসরিক লাভের হিসাব দেখুন, প্রয়োজনে ম্যানুয়ালি সমিতির মুনাফা সেভ করুন এবং প্রতিটি পার্টনারের আইডিতে গিয়ে আলাদাভাবে লাভ সেভ করুন।'
              : 'Review total, monthly, and yearly member profit, manually save society profit, and explicitly save profit per individual partner ID.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-2 font-bengali cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>{isBn ? 'প্রিন্ট করুন' : 'Print'}</span>
          </button>
        </div>
      </div>

      {/* Strict Policy Notice */}
      <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-950 font-bengali">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-bold">গুরুত্বপূর্ণ নিয়ম:</strong>{' '}
          পার্টনারদের একাউন্টে কোনো মুনাফা অটোমেটিক যোগ হবে না। অফিস কর্তৃপক্ষ সদস্যদের থেকে প্রাপ্ত লাভ বা ম্যানুয়াল সমিতির হিসাব দেখে{' '}
          <strong className="font-bold">“পার্টনার আইডিতে মুনাফা সেভ”</strong> ট্যাবে গিয়ে প্রত্যেকটি পার্টনারের আইডিতে আলাদাভাবে হিসাব করে সেভ করবেন।
        </p>
      </div>

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-xs font-bengali ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-medium">{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top KPI Cards (Total, Monthly, Yearly Member Profit + Manual Society / Partner Summary) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Member Loan Profit */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bengali">
            <span>সদস্যদের থেকে মোট লাভ আদায়</span>
            <TrendingUp className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(analytics.totalLoanProfitCollected, lang)}
          </div>
          <div className="text-xs text-slate-500 font-bengali flex items-center justify-between pt-2 border-t border-slate-100">
            <span>প্রত্যাশিত মোট লাভ: {formatCurrency(analytics.totalExpectedLoanProfit, lang)}</span>
          </div>
        </div>

        {/* Card 2: Monthly Member Loan Profit */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-bengali">
            <span>মাসে কত লাভ আসলো</span>
            <select
              value={selectedMonthKey}
              onChange={(e) => setSelectedMonthKey(e.target.value)}
              className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 cursor-pointer"
            >
              {availableMonths.map((mKey) => (
                <option key={mKey} value={mKey}>
                  {formatMonthKeyLabel(mKey).bn}
                </option>
              ))}
            </select>
          </div>
          <div className="text-2xl font-bold text-blue-900 font-mono tabular-nums">
            {formatCurrency(selectedMonthStats.profitCollected, lang)}
          </div>
          <div className="text-xs text-slate-500 font-bengali pt-2 border-t border-slate-100">
            আদায়কৃত কিস্তি: <span className="font-mono tabular-nums font-semibold">{selectedMonthStats.installmentCount}</span> টি
          </div>
        </div>

        {/* Card 3: Yearly Member Loan Profit */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 font-bengali">
            <span>বছরে কত লাভ আসলো</span>
            <select
              value={selectedYearKey}
              onChange={(e) => setSelectedYearKey(e.target.value)}
              className="px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 cursor-pointer"
            >
              {availableYears.map((yKey) => (
                <option key={yKey} value={yKey}>
                  {formatYearKeyLabel(yKey).bn}
                </option>
              ))}
            </select>
          </div>
          <div className="text-2xl font-bold text-indigo-900 font-mono tabular-nums">
            {formatCurrency(selectedYearStats.profitCollected, lang)}
          </div>
          <div className="text-xs text-slate-500 font-bengali pt-2 border-t border-slate-100">
            বাৎসরিক কিস্তি সংখ্যা: <span className="font-mono tabular-nums font-semibold">{selectedYearStats.installmentCount}</span> টি
          </div>
        </div>

        {/* Card 4: Saved Society & Partner Allocations Summary */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bengali">
            <span>ম্যানুয়াল সেভ ও পার্টনার বরাদ্দ</span>
            <Coins className="w-4 h-4 text-amber-700" />
          </div>
          <div className="text-2xl font-bold text-emerald-800 font-mono tabular-nums">
            {formatCurrency(totalAllocatedToPartners, lang)}
          </div>
          <div className="text-xs text-slate-500 font-bengali pt-2 border-t border-slate-100 flex justify-between">
            <span>সর্বশেষ সমিতি সেভ:</span>
            <span className="font-mono tabular-nums font-semibold text-slate-700">
              {formatCurrency(latestManualProfitTotal, lang)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Segmented Workspace Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-xl w-full sm:w-fit font-bengali">
        <button
          type="button"
          onClick={() => setActiveTab('SOCIETY_PROFIT')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'SOCIETY_PROFIT'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Calculator className="w-4 h-4 text-emerald-700" />
          <span>{isBn ? '১. সদস্য লাভ হিসাব ও সমিতির ম্যানুয়াল মুনাফা' : '1. Member Profit & Society Entry'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('PARTNER_PROFIT')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'PARTNER_PROFIT'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserCheck className="w-4 h-4 text-blue-700" />
          <span>
            {isBn
              ? `২. পার্টনারদের আইডিতে ম্যানুয়াল মুনাফা সেভ (${partners.length})`
              : `2. Manual Per-Partner Profit (${partners.length})`}
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: MEMBER PROFIT AUTO-VIEW + MANUAL SOCIETY PROFIT CALCULATOR     */}
      {/* ===================================================================== */}
      {activeTab === 'SOCIETY_PROFIT' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left (7 cols): Auto-Calculated Member Profit Breakdown */}
            <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-display">
                    {isBn ? 'সদস্যদের থেকে আসা লাভের মাসিক ও বাৎসরিক তালিকা' : 'Member Profit Breakdown by Month & Year'}
                  </h3>
                  <p className="text-xs text-slate-500 font-bengali mt-0.5">
                    বাস্তব কিস্তি আদায় ও ঋণ হিসাব অনুযায়ী স্বয়ংক্রিয়ভাবে সংকলিত (সদস্য ভর্তি ফি মোট: {formatCurrency(analytics.totalAdmissionFees, lang)} | ব্যবসা নিট লাভ: {formatCurrency(totalBusinessNetProfit, lang)})
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0 font-bengali">
                  <button
                    type="button"
                    onClick={() => setMemberPeriodTab('MONTHLY')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      memberPeriodTab === 'MONTHLY'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    মাসভিত্তিক ({analytics.monthlyRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemberPeriodTab('YEARLY')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      memberPeriodTab === 'YEARLY'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    বছরভিত্তিক ({analytics.yearlyRows.length})
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bengali">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{memberPeriodTab === 'MONTHLY' ? 'মাস' : 'বছর'}</th>
                      <th className="px-4 py-3 font-semibold text-right">কিস্তি সংখ্যা</th>
                      <th className="px-4 py-3 font-semibold text-right">আসল আদায়</th>
                      <th className="px-4 py-3 font-semibold text-right">মোট কিস্তি</th>
                      <th className="px-4 py-3 font-semibold text-right">সদস্য লোন লাভ</th>
                      <th className="px-4 py-3 font-semibold text-right">ফর্মে নিন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(memberPeriodTab === 'MONTHLY' ? analytics.monthlyRows : analytics.yearlyRows).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-bengali">
                          এখনো কোনো কিস্তি আদায়ের মুনাফা পাওয়া যায়নি। ডানপাশের ম্যানুয়াল ক্যালকুলেটরে অফিস থেকে হিসাব করে সমিতির মুনাফা সেভ করা যাবে।
                        </td>
                      </tr>
                    ) : (
                      (memberPeriodTab === 'MONTHLY' ? analytics.monthlyRows : analytics.yearlyRows).map((row) => (
                        <tr key={row.periodKey} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-slate-800 font-bengali">
                            {isBn ? row.labelBn : row.labelEn}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                            {row.installmentCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatCurrency(row.principalCollected, lang)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatCurrency(row.totalCollected, lang)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                            {formatCurrency(row.profitCollected, lang)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                handleLoadPeriodRowIntoForm(
                                  memberPeriodTab,
                                  row.periodKey,
                                  row.profitCollected,
                                  row.labelBn
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 font-semibold font-bengali cursor-pointer whitespace-nowrap"
                            >
                              ফর্মে বসান
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                    <tr>
                      <td className="px-4 py-3 font-bengali">সর্বমোট (সকল সময়)</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {analytics.installmentReceiptsCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCurrency(analytics.totalPrincipalRecovered, lang)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCurrency(analytics.totalPrincipalRecovered + analytics.totalLoanProfitCollected, lang)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-800 font-bold">
                        {formatCurrency(analytics.totalLoanProfitCollected, lang)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handlePrefillAutoFigures('CUSTOM', 'ALL-TIME')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold font-bengali cursor-pointer whitespace-nowrap"
                        >
                          মোট নিন
                        </button>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Right (5 cols): Admin Manual Society Profit Calculator & Save */}
            <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-display">
                    {editingEntryId
                      ? 'সমিতির মুনাফা হিসাব সংশোধন'
                      : 'ম্যানুয়াল সমিতি মুনাফা হিসাব ও সংরক্ষণ'}
                  </h3>
                  <p className="text-xs text-slate-500 font-bengali mt-0.5">
                    অটো হিসাব না বসলে বা অফলাইন হিসাব অনুযায়ী অফিস থেকে সমিতির মোট মুনাফা বসিয়ে সেভ করা যাবে।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrefillAutoFigures()}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold font-bengali cursor-pointer shrink-0 whitespace-nowrap"
                >
                  অটো হিসাব বসান
                </button>
              </div>

              <form onSubmit={handleSaveManualSocietyProfit} className="space-y-3 text-xs font-bengali">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">হিসাবের ধরন</label>
                    <select
                      value={periodType}
                      onChange={(e) => handlePeriodTypeChange(e.target.value as ProfitPeriodType)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer"
                    >
                      <option value="MONTHLY">মাসিক</option>
                      <option value="YEARLY">বাৎসরিক</option>
                      <option value="CUSTOM">কাস্টম</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="font-semibold text-slate-700 block mb-1">হিসাবকাল / মেয়াদের নাম *</label>
                    <input
                      type="text"
                      required
                      value={periodLabel}
                      onChange={(e) => setPeriodLabel(e.target.value)}
                      placeholder="যেমন: নভেম্বর ২০২৬ অথবা ২০২৬ সাল"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">সদস্য লোন/কিস্তি লাভ (৳)</label>
                    <input
                      type="number"
                      step="any"
                      value={memberLoanProfitInput}
                      onChange={(e) => setMemberLoanProfitInput(Number(e.target.value))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">ভর্তি ও অন্যান্য ফি আয় (৳)</label>
                    <input
                      type="number"
                      step="any"
                      value={admissionFeeInput}
                      onChange={(e) => setAdmissionFeeInput(Number(e.target.value))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">ব্যবসায়িক লাভ (৳)</label>
                    <input
                      type="number"
                      step="any"
                      value={businessProfitInput}
                      onChange={(e) => setBusinessProfitInput(Number(e.target.value))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">অন্যান্য আয় (৳)</label>
                    <input
                      type="number"
                      step="any"
                      value={otherIncomeInput}
                      onChange={(e) => setOtherIncomeInput(Number(e.target.value))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">পরিচালন খরচ (-) (৳)</label>
                    <input
                      type="number"
                      step="any"
                      value={operatingExpensesInput}
                      onChange={(e) => setOperatingExpensesInput(Number(e.target.value))}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono tabular-nums font-bold text-rose-700"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">এন্ট্রির তারিখ</label>
                    <input
                      type="date"
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800"
                    />
                  </div>
                </div>

                {/* Override option */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-semibold">হিসাবকৃত নিট সমিতির মুনাফা:</span>
                    <span className="font-mono tabular-nums font-bold text-base text-slate-900">
                      {formatCurrency(calculatedSocietyNet, lang)}
                    </span>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 pt-1">
                    <input
                      type="checkbox"
                      checked={useOverrideNet}
                      onChange={(e) => {
                        setUseOverrideNet(e.target.checked);
                        if (e.target.checked && overrideNetInput === 0) {
                          setOverrideNetInput(calculatedSocietyNet);
                        }
                      }}
                      className="rounded border-slate-300"
                    />
                    <span>সরাসরি ম্যানুয়াল নিট মুনাফা বসাতে চাই (Override)</span>
                  </label>

                  {useOverrideNet && (
                    <input
                      type="number"
                      step="any"
                      value={overrideNetInput}
                      onChange={(e) => setOverrideNetInput(Number(e.target.value))}
                      placeholder="চূড়ান্ত নিট মুনাফার পরিমাণ লিখুন"
                      className="w-full p-2.5 bg-white border border-emerald-300 rounded-xl font-mono tabular-nums font-bold text-emerald-900 text-sm"
                    />
                  )}
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">হিসাবের নোট / বিবরণ</label>
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="উদাঃ সকল কিস্তি ও অফিস খরচ বাদ দিয়ে চূড়ান্ত নিট মুনাফা"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 min-h-[42px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {editingEntryId
                        ? 'আপডেট সেভ করুন'
                        : `সমিতির মুনাফা সেভ করুন (${formatCurrency(effectiveSocietyNet, lang)})`}
                    </span>
                  </button>
                  {editingEntryId && (
                    <button
                      type="button"
                      onClick={resetSocietyForm}
                      className="min-h-[42px] px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                    >
                      বাতিল
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>

          {/* Saved Manual Society Profit History Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display">
                  {isBn ? 'সংরক্ষিত সমিতির মুনাফা তালিকা' : 'Saved Manual Society Profit Records'}
                </h3>
                <p className="text-xs text-slate-500 font-bengali">
                  এখান থেকে যেকোনো সেভ করা মুনাফা পার্টনারদের হিসাবের জন্য রেফারেন্স হিসেবে নিতে পারবেন (অটোমেটিক যোগ হবে না)।
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                মোট রেকর্ড: {manualEntries.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bengali">
                  <tr>
                    <th className="px-4 py-3 font-semibold">তারিখ</th>
                    <th className="px-4 py-3 font-semibold">হিসাবকাল</th>
                    <th className="px-4 py-3 font-semibold text-right">সদস্য লোন লাভ</th>
                    <th className="px-4 py-3 font-semibold text-right">ফি ও ব্যবসা</th>
                    <th className="px-4 py-3 font-semibold text-right">পরিচালন খরচ</th>
                    <th className="px-4 py-3 font-semibold text-right">চূড়ান্ত নিট মুনাফা</th>
                    <th className="px-4 py-3 font-semibold">নোট</th>
                    <th className="px-4 py-3 font-semibold text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {manualEntries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-bengali">
                        এখনো কোনো ম্যানুয়াল সমিতি মুনাফা সংরক্ষণ করা হয়নি। উপরের ফর্ম থেকে সেভ করুন।
                      </td>
                    </tr>
                  ) : (
                    manualEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">{entry.entryDate}</td>
                        <td className="px-4 py-3 font-semibold text-slate-800 font-bengali">
                          {entry.periodLabel}
                          <span className="text-slate-400 font-normal ml-1">· {entry.periodType}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatCurrency(entry.memberLoanProfit, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatCurrency(entry.admissionAndFeeIncome + entry.businessProfit + entry.otherIncome, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                          -{formatCurrency(entry.operatingExpenses, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-emerald-800">
                          {formatCurrency(entry.finalSocietyProfit, lang)}
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-bengali max-w-[200px] truncate">
                          {entry.notes || '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUseEntryForPartnerReference(entry)}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold font-bengali cursor-pointer whitespace-nowrap"
                            >
                              পার্টনার হিসাব
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditManualEntry(entry)}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                              title="সম্পাদনা"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteManualEntry(entry.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="মুছে ফেলুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: PER-PARTNER INDIVIDUAL MANUAL PROFIT ENTRY                     */}
      {/* ===================================================================== */}
      {activeTab === 'PARTNER_PROFIT' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left (5 cols): Partner ID Directory Selector */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display">
                  {isBn ? 'পার্টনার আইডি তালিকা' : 'Select Partner ID'}
                </h3>
                <p className="text-xs text-slate-500 font-bengali">
                  যেকোনো পার্টনারের আইডিতে ক্লিক করে শুধুমাত্র সেই পার্টনারের মুনাফা আলাদাভাবে সেভ করুন।
                </p>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={partnerSearch}
                  onChange={(e) => setPartnerSearch(e.target.value)}
                  placeholder="নাম, আইডি (BBL...) বা মোবাইল দিয়ে খুঁজুন"
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bengali"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {filteredPartnerSummaries.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 font-bengali">
                  কোনো পার্টনার পাওয়া যায়নি।
                </div>
              ) : (
                filteredPartnerSummaries.map(({ partner, totalDeposit, computedSharePct }) => {
                  const isSelected = partner.id === selectedPartnerId;
                  return (
                    <button
                      type="button"
                      key={partner.id}
                      onClick={() => {
                        setSelectedPartnerId(partner.id);
                        setPartnerProfitAmount('');
                        setShowPayoutBox(false);
                        setReversingItem(null);
                      }}
                      className={`w-full text-left p-4 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-blue-800">{partner.id}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-semibold text-slate-900 font-bengali truncate">
                            {partner.partnerName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 font-bengali flex items-center gap-2">
                          <span>মোট ক্যাশ: {formatCurrency(totalDeposit, lang)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{computedSharePct}%</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono tabular-nums font-bold text-emerald-800">
                          {formatCurrency(partner.totalProfitEarned || 0, lang)}
                        </div>
                        <div className="text-xs text-slate-500 font-bengali">
                          প্রাপ্য: <span className="font-mono tabular-nums">{formatCurrency(partner.currentProfitBalance || 0, lang)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right (7 cols): Dedicated Selected Partner ID Profit Desk */}
          <div className="xl:col-span-7 space-y-5">
            {!selectedPartnerSummary ? (
              <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500 font-bengali">
                বাম দিক থেকে একজন পার্টনার নির্বাচন করুন।
              </div>
            ) : (
              <>
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                  {/* Partner ID Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                        <span className="font-bold text-blue-800">{selectedPartnerSummary.partner.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedPartnerSummary.partner.partnerCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedPartnerSummary.partner.status}</span>
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 font-bengali mt-0.5">
                        {selectedPartnerSummary.partner.partnerName}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPayoutBox((v) => !v)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Wallet className="w-4 h-4 text-purple-700" />
                      <span>{showPayoutBox ? 'পরিশোধ ফর্ম বন্ধ করুন' : 'লভ্যাংশ পরিশোধ/উত্তোলন'}</span>
                    </button>
                  </div>

                  {/* Partner Capital & Profit Balances */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-slate-500 font-bengali block">মোট ডিপোজিট (মেইন ক্যাশ)</span>
                      <span className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-1 block">
                        {formatCurrency(selectedPartnerSummary.totalDeposit, lang)}
                      </span>
                      <span className="text-slate-500 font-mono text-xs mt-0.5 block">
                        শেয়ার: {selectedPartnerSummary.computedSharePct}%
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-slate-500 font-bengali block">মোট সেভকৃত মুনাফা</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-800 text-sm mt-1 block">
                        {formatCurrency(selectedPartnerSummary.partner.totalProfitEarned || 0, lang)}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-slate-500 font-bengali block">মোট পরিশোধিত</span>
                      <span className="font-mono tabular-nums font-bold text-slate-800 text-sm mt-1 block">
                        {formatCurrency(selectedPartnerSummary.partner.totalProfitWithdrawn || 0, lang)}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="text-emerald-800 font-bengali block">বর্তমান প্রাপ্য ব্যালেন্স</span>
                      <span className="font-mono tabular-nums font-bold text-emerald-900 text-sm mt-1 block">
                        {formatCurrency(selectedPartnerSummary.partner.currentProfitBalance || 0, lang)}
                      </span>
                    </div>
                  </div>

                  {/* Read-only Reference Calculator Helper (Never Auto-Saves) */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs font-bengali">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">
                        হিসাব সহায়ক রেফারেন্স (শুধুমাত্র দেখার জন্য, অটোমেটিক যোগ হবে না)
                      </span>
                      {manualEntries.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            const found = manualEntries.find((m) => m.id === e.target.value);
                            if (found) {
                              setReferencePoolAmount(found.finalSocietyProfit);
                              setPartnerProfitPeriod(found.periodLabel);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs cursor-pointer"
                        >
                          <option value="">সেভ করা সমিতি মুনাফা থেকে বাছুন...</option>
                          {manualEntries.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.periodLabel} ({formatCurrency(m.finalSocietyProfit, lang)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                      <div>
                        <label className="text-slate-600 block mb-1">সমিতির মোট লাভ (রেফারেন্স ৳)</label>
                        <input
                          type="number"
                          min={0}
                          value={referencePoolAmount || ''}
                          onChange={(e) => setReferencePoolAmount(Number(e.target.value))}
                          placeholder="যেমন: 100000"
                          className="w-full p-2 bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                        />
                      </div>

                      <div className="p-2 bg-white border border-slate-200 rounded-lg">
                        <span className="text-slate-500 block">
                          শেয়ার {selectedPartnerSummary.computedSharePct}% অনুযায়ী আনুমানিক অংশ:
                        </span>
                        <span className="font-mono tabular-nums font-bold text-blue-800 text-sm">
                          {formatCurrency(suggestedHelperAmount, lang)}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={suggestedHelperAmount <= 0}
                        onClick={() => setPartnerProfitAmount(String(suggestedHelperAmount))}
                        className="min-h-[38px] px-3 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 disabled:opacity-40 text-slate-800 font-semibold cursor-pointer whitespace-nowrap"
                      >
                        নিচের ঘরে বসান
                      </button>
                    </div>
                  </div>

                  {/* Manual Save Form For THIS Partner ID */}
                  <form onSubmit={handleSaveSinglePartnerProfit} className="space-y-3 text-xs font-bengali">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">
                          পার্টনারের লাভের পরিমাণ (৳) *
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          step="any"
                          value={partnerProfitAmount}
                          onChange={(e) => setPartnerProfitAmount(e.target.value)}
                          placeholder="ম্যানুয়ালি টাকার পরিমাণ লিখুন"
                          className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono tabular-nums text-base font-bold text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">হিসাবকাল / মেয়াদ *</label>
                        <input
                          type="text"
                          required
                          value={partnerProfitPeriod}
                          onChange={(e) => setPartnerProfitPeriod(e.target.value)}
                          placeholder="উদাঃ নভেম্বর ২০২৬"
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">কারণ / শিরোনাম</label>
                        <input
                          type="text"
                          value={partnerProfitReason}
                          onChange={(e) => setPartnerProfitReason(e.target.value)}
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700 block mb-1">অতিরিক্ত নোট</label>
                        <input
                          type="text"
                          value={partnerProfitNotes}
                          onChange={(e) => setPartnerProfitNotes(e.target.value)}
                          placeholder="ঐচ্ছিক মন্তব্য"
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full min-h-[44px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {selectedPartnerSummary.partner.partnerName} ({selectedPartnerSummary.partner.id})-এর একাউন্টে মুনাফা সেভ করুন
                      </span>
                    </button>
                  </form>

                  {/* Optional Inline Payout Box */}
                  {showPayoutBox && (
                    <form
                      onSubmit={handleRecordPartnerPayout}
                      className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3 text-xs font-bengali"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-purple-950">
                          প্রাপ্য মুনাফা পরিশোধ এন্ট্রি (সর্বোচ্চ: {formatCurrency(selectedPartnerSummary.partner.currentProfitBalance || 0, lang)})
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">পরিশোধের পরিমাণ (৳) *</label>
                          <input
                            type="number"
                            required
                            min={1}
                            max={selectedPartnerSummary.partner.currentProfitBalance || 0}
                            value={payoutAmount}
                            onChange={(e) => setPayoutAmount(e.target.value)}
                            className="w-full p-2 bg-white border border-purple-200 rounded-lg font-mono tabular-nums font-bold"
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">মাধ্যম</label>
                          <select
                            value={payoutMethod}
                            onChange={(e) => setPayoutMethod(e.target.value as PaymentMethod)}
                            className="w-full p-2 bg-white border border-purple-200 rounded-lg"
                          >
                            <option value="CASH">ক্যাশ</option>
                            <option value="BANK">ব্যাংক</option>
                            <option value="BKASH">বিকাশ</option>
                            <option value="NAGAD">নগদ</option>
                          </select>
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">নোট</label>
                          <input
                            type="text"
                            value={payoutNote}
                            onChange={(e) => setPayoutNote(e.target.value)}
                            className="w-full p-2 bg-white border border-purple-200 rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowPayoutBox(false)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                        >
                          বাতিল
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-semibold cursor-pointer"
                        >
                          পরিশোধ নিশ্চিত ও রসিদ তৈরি করুন
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Inline Reversal Prompt */}
                {reversingItem && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-3 text-xs font-bengali">
                    <div className="font-bold text-rose-900">
                      রেকর্ড ({reversingItem.id}) রিভার্স/সমন্বয় নিশ্চিত করুন
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reversalReason}
                        onChange={(e) => setReversalReason(e.target.value)}
                        placeholder="বাতিল/সমন্বয়ের কারণ লিখুন"
                        className="flex-1 p-2 bg-white border border-rose-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleConfirmReversal}
                        className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold cursor-pointer whitespace-nowrap"
                      >
                        রিভার্স নিশ্চিত করুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setReversingItem(null)}
                        className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                      >
                        বাতিল
                      </button>
                    </div>
                  </div>
                )}

                {/* Partner Saved Profit Allocations & Payout History */}
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <History className="w-4 h-4 text-slate-600" />
                      <h4 className="text-sm font-bold text-slate-900 font-bengali">
                        {selectedPartnerSummary.partner.partnerName}-এর সেভকৃত মুনাফা ও পরিশোধের ইতিহাস
                      </h4>
                    </div>
                    <span className="text-xs font-mono text-slate-500">
                      {selectedPartnerAllocations.length + selectedPartnerPayments.length} টি রেকর্ড
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bengali">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold">তারিখ</th>
                          <th className="px-4 py-2.5 font-semibold">ধরন / মেয়াদ</th>
                          <th className="px-4 py-2.5 font-semibold">বিবরণ</th>
                          <th className="px-4 py-2.5 font-semibold text-right">টাকার পরিমাণ</th>
                          <th className="px-4 py-2.5 font-semibold">অবস্থা</th>
                          <th className="px-4 py-2.5 font-semibold text-right">অ্যাকশন</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedPartnerAllocations.length === 0 && selectedPartnerPayments.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-6 text-center text-slate-500 font-bengali">
                              এই পার্টনারের আইডিতে এখনো কোনো ম্যানুয়াল মুনাফা সেভ করা হয়নি।
                            </td>
                          </tr>
                        ) : (
                          <>
                            {selectedPartnerAllocations.map((al) => (
                              <tr key={al.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                                  {al.allocationDate}
                                </td>
                                <td className="px-4 py-2.5 font-bengali font-semibold text-emerald-800">
                                  মুনাফা যোগ · {al.period}
                                </td>
                                <td className="px-4 py-2.5 font-bengali text-slate-700">
                                  {al.reason}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                                  +{formatCurrency(al.allocatedAmount, lang)}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-xs">
                                  <span className={al.status === 'REVERSED' ? 'text-rose-600' : 'text-emerald-700'}>
                                    {al.status}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  {al.status === 'POSTED' && (
                                    <button
                                      type="button"
                                      onClick={() => setReversingItem({ kind: 'ALLOCATION', id: al.id })}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-rose-700 hover:bg-rose-50 font-bengali font-semibold cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>রিভার্স</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                            {selectedPartnerPayments.map((pay) => (
                              <tr key={pay.id} className="hover:bg-slate-50/70">
                                <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                                  {pay.paymentDate}
                                </td>
                                <td className="px-4 py-2.5 font-bengali font-semibold text-purple-800">
                                  লভ্যাংশ পরিশোধ · {pay.paymentMethod}
                                </td>
                                <td className="px-4 py-2.5 font-bengali text-slate-700">
                                  {pay.notes || pay.receiptNumber}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-rose-700">
                                  -{formatCurrency(pay.amount, lang)}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-xs">
                                  <span className={pay.status === 'REVERSED' ? 'text-rose-600' : 'text-purple-700'}>
                                    {pay.status}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  {pay.status === 'POSTED' && (
                                    <button
                                      type="button"
                                      onClick={() => setReversingItem({ kind: 'PAYMENT', id: pay.id })}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-rose-700 hover:bg-rose-50 font-bengali font-semibold cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>রিভার্স</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
