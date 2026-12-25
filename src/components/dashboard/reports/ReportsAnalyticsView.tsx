import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  BookmarkCheck,
  Briefcase,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  PiggyBank,
  Printer,
  RotateCcw,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { BrandingSettings, FinancialState, Language, TransactionRecord } from '../../../types/dashboard';
import { formatCurrency } from '../../../utils/formatters';
import { memberService } from '../../../services/memberService';
import { partnerService } from '../../../services/partnerService';
import { getSomitiAvailableFundSummary } from '../../../utils/somitiFundHelper';
import { PartnerFinancialReportsView } from '../partners/PartnerFinancialReportsView';
import {
  FinancialReportSnapshot,
  ReportOrientation,
  ReportPresetKey,
  computePresetDateRange,
  deleteSavedFinancialReport,
  formatIsoDateShort,
  generateFinancialReportSnapshot,
  getSavedFinancialReports,
  saveFinancialReportSnapshot,
  toBnDigitsStr,
} from '../../../services/financialReportService';
import { BankStatementReportSheet } from './BankStatementReportSheet';
import {
  exportReportSheetToPdf,
  exportReportToExcel,
  triggerReportPrint,
} from '../../../utils/reportExportUtils';

interface ReportsAnalyticsViewProps {
  financialState: FinancialState;
  transactions: TransactionRecord[];
  lang: Language;
  branding?: BrandingSettings;
  generatedBy?: string;
}

type ReportSubTab = 'BANK_REPORT' | 'LOAN_PORTFOLIO' | 'SAVINGS_FEES' | 'PARTNER_AUDIT';

const PRESET_OPTIONS: { key: ReportPresetKey; labelBn: string; labelEn: string }[] = [
  { key: '15D', labelBn: '১৫ দিনের রিপোর্ট', labelEn: '15 Days' },
  { key: '1M', labelBn: 'মাসিক রিপোর্ট', labelEn: 'Monthly' },
  { key: '2M', labelBn: '২ মাসের রিপোর্ট', labelEn: '2 Months' },
  { key: '5M', labelBn: '৫ মাসের রিপোর্ট', labelEn: '5 Months' },
  { key: '10M', labelBn: '১০ মাসের রিপোর্ট', labelEn: '10 Months' },
  { key: '1Y', labelBn: '১ বছরের রিপোর্ট', labelEn: '1 Year' },
  { key: 'CUSTOM', labelBn: 'Custom Date Range', labelEn: 'Custom Date' },
];

export const ReportsAnalyticsView: React.FC<ReportsAnalyticsViewProps> = ({
  financialState,
  transactions,
  lang,
  branding,
  generatedBy,
}) => {
  const isBn = lang === 'bn';
  const [activeTab, setActiveTab] = useState<ReportSubTab>('BANK_REPORT');
  const [refreshTick, setRefreshTick] = useState(0);

  // Report Period & Export Settings
  const [preset, setPreset] = useState<ReportPresetKey>('1M');
  const initialRange = useMemo(() => computePresetDateRange('1M'), []);
  const [startDate, setStartDate] = useState<string>(initialRange.startDate);
  const [endDate, setEndDate] = useState<string>(initialRange.endDate);
  const [orientation, setOrientation] = useState<ReportOrientation>('portrait');
  const [includeLoanDetails, setIncludeLoanDetails] = useState<boolean>(true);
  const [includeLedgerAppendix, setIncludeLedgerAppendix] = useState<boolean>(false);

  // Saved Archive & Preview Modals
  const [savedReports, setSavedReports] = useState<FinancialReportSnapshot[]>(() =>
    getSavedFinancialReports()
  );
  const [loadedArchiveReport, setLoadedArchiveReport] = useState<FinancialReportSnapshot | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);
  const [showArchiveModal, setShowArchiveModal] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const pdfSourceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const bump = () => {
      setRefreshTick((t) => t + 1);
      setSavedReports(getSavedFinancialReports());
    };
    window.addEventListener('bbl_cloud_sync_updated', bump);
    window.addEventListener('bbl_local_storage_mutated', bump);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', bump);
      window.removeEventListener('bbl_local_storage_mutated', bump);
    };
  }, []);

  // Ensure print mode attribute cleans up after browser print dialog closes
  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.removeAttribute('data-print-mode');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.removeAttribute('data-print-mode');
    };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const handleSelectPreset = (nextPreset: ReportPresetKey) => {
    setLoadedArchiveReport(null);
    setPreset(nextPreset);
    if (nextPreset !== 'CUSTOM') {
      const range = computePresetDateRange(nextPreset);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    }
  };

  const handleManualStartChange = (val: string) => {
    setLoadedArchiveReport(null);
    setPreset('CUSTOM');
    setStartDate(val);
  };

  const handleManualEndChange = (val: string) => {
    setLoadedArchiveReport(null);
    setPreset('CUSTOM');
    setEndDate(val);
  };

  // Live Financial Report Snapshot (100% real-time approved data)
  const liveReport = useMemo<FinancialReportSnapshot>(() => {
    void refreshTick;
    return generateFinancialReportSnapshot({
      preset,
      customStartDate: startDate,
      customEndDate: endDate,
      transactionsOverride: transactions,
      brandingOverride: branding,
      vaultBankHint: financialState?.bankBalance,
      generatedBy,
    });
  }, [refreshTick, preset, startDate, endDate, transactions, branding, financialState?.bankBalance, generatedBy]);

  const activeReport = loadedArchiveReport || liveReport;

  // Secondary audit tabs data (Loan Portfolio & Savings/Fee Audit)
  const auditTabData = useMemo(() => {
    void refreshTick;
    const members = memberService.getAllMembers();
    const loans = memberService.getAllLoans();
    const validLoans = loans.filter(
      (l) => l.loanStatus === 'ACTIVE' || l.loanStatus === 'COMPLETED' || l.loanStatus === 'OVERDUE'
    );
    const activeLoans = validLoans.filter((l) => l.loanStatus === 'ACTIVE');
    const overdueLoans = validLoans.filter((l) => l.loanStatus === 'OVERDUE');
    const completedLoans = validLoans.filter((l) => l.loanStatus === 'COMPLETED');
    const fundSummary = getSomitiAvailableFundSummary(transactions);

    const savingsDeposited = fundSummary.savingsDeposited;
    const savingsWithdrawn = fundSummary.savingsWithdrawn;
    const netSavingsLiability = Math.max(0, savingsDeposited - savingsWithdrawn);
    const partners = partnerService.getAllPartners();

    return {
      members,
      activeMembersCount: members.filter((m) => m.status === 'ACTIVE').length,
      partners,
      validLoans,
      activeLoans,
      overdueLoans,
      completedLoans,
      totalDisbursed: fundSummary.loanDisbursed,
      totalPrincipalRecovered: fundSummary.loanPrincipalRecovered,
      totalProfitRecovered: fundSummary.loanProfitRecovered,
      totalOutstandingPrincipal: validLoans.reduce((s, l) => s + (l.outstandingPrincipal || 0), 0),
      savingsDeposited,
      savingsWithdrawn,
      netSavingsLiability,
      admissionFees: fundSummary.admissionFeesCollected,
      insuranceFees: fundSummary.insuranceCollected,
    };
  }, [refreshTick, transactions]);

  // 6 Required Action Handlers
  const handlePreviewReport = () => {
    setActiveTab('BANK_REPORT');
    setShowPreviewModal(true);
  };

  const handleDownloadPdf = async () => {
    if (!pdfSourceRef.current || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportReportSheetToPdf({
        sourceElement: pdfSourceRef.current,
        report: activeReport,
        orientation,
        lang,
      });
      setFeedback({
        type: 'success',
        text: isBn
          ? 'আর্থিক রিপোর্টের A4 PDF সফলভাবে ডাউনলোড হয়েছে।'
          : 'A4 Financial Report PDF downloaded successfully.',
      });
    } catch (err) {
      console.error('PDF export failed:', err);
      setFeedback({
        type: 'error',
        text: isBn
          ? 'PDF তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে প্রিন্ট বাটন থেকে "Save as PDF" চেষ্টা করুন।'
          : 'PDF generation failed. Please try Print -> Save as PDF.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintReport = () => {
    triggerReportPrint(orientation);
  };

  const handleDownloadExcel = () => {
    try {
      exportReportToExcel(activeReport, lang);
      setFeedback({
        type: 'success',
        text: isBn
          ? 'মাল্টি-শিট Excel (.xlsx) রিপোর্ট ডাউনলোড সম্পন্ন হয়েছে।'
          : 'Multi-sheet Excel workbook downloaded.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isBn ? 'Excel ডাউনলোড করা যায়নি।' : 'Failed to export Excel file.',
      });
    }
  };

  const handleSaveReport = () => {
    const res = saveFinancialReportSnapshot(activeReport);
    setSavedReports(res.savedList);
    setFeedback({
      type: res.success ? 'success' : 'error',
      text: isBn ? res.messageBn : res.messageEn,
    });
  };

  const handleOpenArchive = () => {
    setSavedReports(getSavedFinancialReports());
    setShowArchiveModal(true);
  };

  const handleLoadSavedSnapshot = (snap: FinancialReportSnapshot) => {
    setLoadedArchiveReport(snap);
    setActiveTab('BANK_REPORT');
    setShowArchiveModal(false);
    setShowPreviewModal(true);
  };

  const handleDeleteSavedSnapshot = (reportId: string) => {
    const next = deleteSavedFinancialReport(reportId);
    setSavedReports(next);
    if (loadedArchiveReport?.reportId === reportId) {
      setLoadedArchiveReport(null);
    }
  };

  const offscreenWidthPx = orientation === 'portrait' ? 722 : 1051;

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Inline Notification Banner */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold font-bengali flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-xl w-full lg:w-fit font-bengali">
          <button
            type="button"
            onClick={() => setActiveTab('BANK_REPORT')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'BANK_REPORT' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4 text-emerald-700" />
            <span>{isBn ? 'ব্যাংকিং আর্থিক রিপোর্ট ও PDF' : 'Banking Reports & PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('LOAN_PORTFOLIO')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'LOAN_PORTFOLIO' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-blue-700" />
            <span>{isBn ? 'ঋণ পোর্টফোলিও অডিট' : 'Loan Portfolio'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('SAVINGS_FEES')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'SAVINGS_FEES' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PiggyBank className="w-4 h-4 text-amber-700" />
            <span>{isBn ? 'সদস্য সঞ্চয় ও ফি অডিট' : 'Savings & Fee Audit'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('PARTNER_AUDIT')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'PARTNER_AUDIT' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Briefcase className="w-4 h-4 text-indigo-700" />
            <span>{isBn ? 'পার্টনার অডিট (৮টি রিপোর্ট)' : 'Partner Reports'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenArchive}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Archive className="w-4 h-4 text-blue-700" />
          <span>
            {isBn
              ? `সংরক্ষিত রিপোর্ট (${toBnDigitsStr(savedReports.length)})`
              : `Saved Archive (${savedReports.length})`}
          </span>
        </button>
      </div>

      {/* PRIMARY TAB: BANKING FINANCIAL REPORT & PDF PRINTING SYSTEM */}
      {activeTab === 'BANK_REPORT' && (
        <div className="space-y-5">
          {/* Control Panel Card */}
          <div className="p-4 sm:p-6 rounded-2xl bg-white border border-slate-200 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="text-[11px] font-mono font-semibold text-emerald-700 uppercase tracking-wider block">
                  BBL SOMITI · Financial Statement &amp; A4 Print Engine
                </span>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 font-display mt-0.5">
                  {isBn
                    ? 'প্রফেশনাল ব্যাংকিং আর্থিক রিপোর্ট ও PDF প্রিন্টিং সিস্টেম'
                    : 'Professional Banking Financial Report & PDF System'}
                </h2>
                <p className="text-xs text-slate-600 font-bengali mt-0.5">
                  {isBn
                    ? '১৫ দিন থেকে ১ বছর অথবা কাস্টম তারিখ নির্বাচন করে নিরীক্ষিত ব্যাংক স্টেটমেন্ট মানের রিপোর্ট তৈরি, PDF, প্রিন্ট ও Excel ডাউনলোড করুন'
                    : 'Generate audited bank-grade statements for any preset or custom date range with A4 PDF, Print, and Excel export'}
                </p>
              </div>

              {loadedArchiveReport && (
                <button
                  type="button"
                  onClick={() => setLoadedArchiveReport(null)}
                  className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isBn ? 'লাইভ রিপোর্টে ফিরে যান' : 'Return to Live Report'}</span>
                </button>
              )}
            </div>

            {/* 7 Period Presets */}
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-slate-700 font-bengali flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-700" />
                <span>{isBn ? '১. রিপোর্টের সময়সীমা নির্বাচন করুন:' : '1. Select Reporting Period:'}</span>
              </label>

              <div className="flex flex-wrap gap-2">
                {PRESET_OPTIONS.map((opt) => {
                  const isActive = !loadedArchiveReport && preset === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectPreset(opt.key)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold font-bengali border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isBn ? opt.labelBn : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Date Inputs & A4 Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 font-bengali mb-1">
                  {isBn ? 'শুরুর তারিখ (Start Date)' : 'Start Date'}
                </label>
                <input
                  type="date"
                  value={loadedArchiveReport ? loadedArchiveReport.period.startDate : startDate}
                  onChange={(e) => handleManualStartChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 font-bengali mb-1">
                  {isBn ? 'শেষ তারিখ (End Date)' : 'End Date'}
                </label>
                <input
                  type="date"
                  value={loadedArchiveReport ? loadedArchiveReport.period.endDate : endDate}
                  onChange={(e) => handleManualEndChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 font-bengali mb-1">
                  {isBn ? 'A4 পেজ ওরিয়েন্টেশন' : 'A4 Orientation'}
                </label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as ReportOrientation)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-xs font-semibold font-bengali cursor-pointer"
                >
                  <option value="portrait">
                    {isBn ? 'A4 Portrait (লম্বালম্বি — ডিফল্ট)' : 'A4 Portrait (Default)'}
                  </option>
                  <option value="landscape">
                    {isBn ? 'A4 Landscape (আড়াআড়ি চওড়া)' : 'A4 Landscape (Wide)'}
                  </option>
                </select>
              </div>

              <div className="flex flex-col justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bengali">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={includeLoanDetails}
                    onChange={(e) => setIncludeLoanDetails(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>{isBn ? 'সদস্য ঋণ তালিকা যুক্ত করুন' : 'Include Loan Schedule'}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={includeLedgerAppendix}
                    onChange={(e) => setIncludeLedgerAppendix(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>{isBn ? 'অনুমোদিত লেনদেন লেজার যুক্ত করুন' : 'Include Approved Ledger'}</span>
                </label>
              </div>
            </div>

            {/* 6 Required Action Buttons */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handlePreviewReport}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Eye className="w-4 h-4" />
                <span>{isBn ? 'রিপোর্ট দেখুন' : 'View Report'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isExportingPdf}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>
                  {isExportingPdf
                    ? isBn
                      ? 'PDF তৈরি হচ্ছে...'
                      : 'Generating PDF...'
                    : isBn
                    ? 'PDF ডাউনলোড'
                    : 'Download PDF'}
                </span>
              </button>

              <button
                type="button"
                onClick={handlePrintReport}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                <span>{isBn ? 'প্রিন্ট করুন' : 'Print Report'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadExcel}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isBn ? 'Excel ডাউনলোড' : 'Download Excel'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveReport}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookmarkCheck className="w-4 h-4 text-indigo-700" />
                <span>{isBn ? 'রিপোর্ট সংরক্ষণ' : 'Save Report'}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenArchive}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <History className="w-4 h-4 text-slate-700" />
                <span>{isBn ? 'আগের রিপোর্ট দেখুন' : 'Previous Reports'}</span>
              </button>
            </div>
          </div>

          {/* Live Bank-Style Financial Statement Sheet */}
          <BankStatementReportSheet
            report={activeReport}
            lang={lang}
            orientation={orientation}
            includeLoanDetails={includeLoanDetails}
            includeLedgerAppendix={includeLedgerAppendix}
            forPdfOrPrint={false}
          />
        </div>
      )}

      {/* TAB 2: LOAN PORTFOLIO ANALYTICS */}
      {activeTab === 'LOAN_PORTFOLIO' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-bengali">
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">মোট ঋণ বিতরণ</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 text-lg mt-1 block">
                {formatCurrency(auditTabData.totalDisbursed, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">আসল আদায়</span>
              <span className="font-mono tabular-nums font-bold text-emerald-800 text-lg mt-1 block">
                {formatCurrency(auditTabData.totalPrincipalRecovered, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">লাভ আদায়</span>
              <span className="font-mono tabular-nums font-bold text-blue-800 text-lg mt-1 block">
                {formatCurrency(auditTabData.totalProfitRecovered, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">চলমান/বকেয়া আসল</span>
              <span className="font-mono tabular-nums font-bold text-rose-700 text-lg mt-1 block">
                {formatCurrency(auditTabData.totalOutstandingPrincipal, lang)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bengali">
              <span className="font-bold text-slate-900 text-sm">সদস্যভিত্তিক ঋণ পোর্টফোলিও বিবরণী</span>
              <span className="text-slate-500">
                সক্রিয়: {auditTabData.activeLoans.length} · পরিশোধিত: {auditTabData.completedLoans.length} · ওভারডিউ:{' '}
                {auditTabData.overdueLoans.length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bengali">
                  <tr>
                    <th className="px-4 py-3 font-semibold">ঋণ আইডি ও সদস্য</th>
                    <th className="px-4 py-3 font-semibold text-right">অনুমোদিত আসল</th>
                    <th className="px-4 py-3 font-semibold text-right">মোট লাভ</th>
                    <th className="px-4 py-3 font-semibold text-right">আসল আদায়</th>
                    <th className="px-4 py-3 font-semibold text-right">লাভ আদায়</th>
                    <th className="px-4 py-3 font-semibold text-right">অবশিষ্ট আসল</th>
                    <th className="px-4 py-3 font-semibold">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditTabData.validLoans.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500 font-bengali">
                        কোনো অনুমোদিত ঋণ রেকর্ড পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    auditTabData.validLoans.map((loan) => (
                      <tr key={loan.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className="font-mono font-semibold text-blue-800 block">{loan.id}</span>
                          <span className="font-bengali text-slate-800">{loan.memberName}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatCurrency(loan.approvedAmount || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatCurrency(loan.totalProfitAmount || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(loan.totalPrincipalRepaid || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-blue-700">
                          {formatCurrency(loan.totalProfitRepaid || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatCurrency(loan.outstandingPrincipal || 0, lang)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{loan.loanStatus}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SAVINGS & FEE AUDIT */}
      {activeTab === 'SAVINGS_FEES' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-bengali">
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">সদস্য সঞ্চয় মোট জমা</span>
              <span className="font-mono tabular-nums font-bold text-emerald-800 text-lg mt-1 block">
                {formatCurrency(auditTabData.savingsDeposited, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">সঞ্চয় উত্তোলন</span>
              <span className="font-mono tabular-nums font-bold text-rose-700 text-lg mt-1 block">
                {formatCurrency(auditTabData.savingsWithdrawn, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">নিট সঞ্চয় স্থিতি</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 text-lg mt-1 block">
                {formatCurrency(auditTabData.netSavingsLiability, lang)}
              </span>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <span className="text-slate-500 block">ভর্তি ও বীমা ফি মোট</span>
              <span className="font-mono tabular-nums font-bold text-blue-800 text-lg mt-1 block">
                {formatCurrency(auditTabData.admissionFees + auditTabData.insuranceFees, lang)}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bengali">
              <span className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-600" />
                সদস্যভিত্তিক সঞ্চয়, ভর্তি ফি ও বীমা অডিট
              </span>
              <span className="text-slate-500">
                সক্রিয় সদস্য: {auditTabData.activeMembersCount} / {auditTabData.members.length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bengali">
                  <tr>
                    <th className="px-4 py-3 font-semibold">সদস্য</th>
                    <th className="px-4 py-3 font-semibold text-right">ভর্তি ফি</th>
                    <th className="px-4 py-3 font-semibold text-right">বীমা ফি</th>
                    <th className="px-4 py-3 font-semibold text-right">মোট সঞ্চয় জমা</th>
                    <th className="px-4 py-3 font-semibold text-right">সঞ্চয় উত্তোলন</th>
                    <th className="px-4 py-3 font-semibold text-right">বর্তমান সঞ্চয়</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditTabData.members.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-bengali">
                        কোনো সদস্য রেকর্ড পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    auditTabData.members.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className="font-mono font-semibold text-blue-800 block">{m.id}</span>
                          <span className="font-bengali text-slate-800">{m.fullNameBn}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatCurrency(m.admissionFeePaid || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatCurrency(m.insuranceFeePaid || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(m.totalSavingsDeposits || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                          {formatCurrency(m.totalSavingsWithdrawals || 0, lang)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {formatCurrency(
                            Math.max(0, (m.totalSavingsDeposits || 0) - (m.totalSavingsWithdrawals || 0)),
                            lang
                          )}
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

      {/* TAB 4: PARTNER CAPITAL & PROFIT RECONCILIATION */}
      {activeTab === 'PARTNER_AUDIT' && <PartnerFinancialReportsView lang={lang} />}

      {/* FULL-SCREEN REPORT PREVIEW MODAL ("রিপোর্ট দেখুন") */}
      {showPreviewModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex flex-col"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 font-bengali truncate">
                {isBn ? activeReport.period.titleBn : activeReport.period.titleEn}
              </div>
              <div className="text-[11px] text-slate-500 font-bengali">
                {isBn ? activeReport.period.rangeLabelBn : activeReport.period.rangeLabelEn} · A4{' '}
                {orientation === 'portrait' ? 'Portrait' : 'Landscape'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isExportingPdf}
                className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer"
              >
                {isExportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>{isBn ? 'PDF ডাউনলোড' : 'PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold font-bengali flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                aria-label="Close Preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-200/80">
            <div
              className={`mx-auto shadow-lg rounded-2xl overflow-hidden ${
                orientation === 'portrait' ? 'max-w-[820px]' : 'max-w-[1140px]'
              }`}
            >
              <BankStatementReportSheet
                report={activeReport}
                lang={lang}
                orientation={orientation}
                includeLoanDetails={includeLoanDetails}
                includeLedgerAppendix={includeLedgerAppendix}
                forPdfOrPrint={false}
              />
            </div>
          </div>
        </div>
      )}

      {/* SAVED REPORTS ARCHIVE MODAL ("আগের রিপোর্ট দেখুন") */}
      {showArchiveModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-bengali">
                  {isBn ? 'সংরক্ষিত আর্থিক রিপোর্টের তালিকা' : 'Saved Financial Reports Archive'}
                </h3>
                <p className="text-xs text-slate-500 font-bengali">
                  {isBn
                    ? 'পূর্বে সংরক্ষিত যেকোনো রিপোর্ট সরাসরি খুলুন, PDF বা Excel ডাউনলোড করুন'
                    : 'Open, print, or download any previously saved report snapshot'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowArchiveModal(false)}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {savedReports.length === 0 ? (
                <div className="py-12 text-center text-slate-500 text-xs font-bengali space-y-2">
                  <Archive className="w-8 h-8 mx-auto text-slate-300" />
                  <p>
                    {isBn
                      ? 'এখনো কোনো রিপোর্ট সংরক্ষণ করা হয়নি। "রিপোর্ট সংরক্ষণ" বাটনে ক্লিক করে সংরক্ষণ করুন।'
                      : 'No saved reports yet. Click "Save Report" to archive a snapshot.'}
                  </p>
                </div>
              ) : (
                savedReports.map((snap) => (
                  <div
                    key={snap.reportId}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 font-bengali">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {isBn ? snap.period.titleBn : snap.period.titleEn}
                      </div>
                      <div className="text-xs text-slate-600">
                        {isBn ? snap.period.rangeLabelBn : snap.period.rangeLabelEn}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>ID: {snap.reportId}</span>
                        <span>
                          {isBn ? 'সংরক্ষিত:' : 'Saved:'} {formatIsoDateShort(snap.generatedAtIso.slice(0, 10), lang)}
                        </span>
                        <span>
                          {isBn ? 'তহবিল:' : 'Fund:'} {formatCurrency(snap.closingPosition.totalFund, lang)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadSavedSnapshot(snap)}
                        className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold font-bengali flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isBn ? 'খুলুন' : 'Open'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportReportToExcel(snap, lang)}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                        title="Excel"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedSnapshot(snap.reportId)}
                        className="p-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer"
                        title={isBn ? 'মুছে ফেলুন' : 'Delete'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* HIDDEN DEDICATED OFFSCREEN A4 SOURCE FOR MOBILE/DESKTOP-SAFE PDF GENERATION */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-12000px',
          top: 0,
          width: `${offscreenWidthPx}px`,
          pointerEvents: 'none',
          backgroundColor: '#ffffff',
        }}
      >
        <BankStatementReportSheet
          sheetRef={pdfSourceRef}
          report={activeReport}
          lang={lang}
          orientation={orientation}
          includeLoanDetails={includeLoanDetails}
          includeLedgerAppendix={includeLedgerAppendix}
          forPdfOrPrint={true}
        />
      </div>

      {/* DEDICATED PORTAL FOR NATIVE CHROME PRINT (ZERO BLANK PAGES, NO MOBILE CLIPPING) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="bbl-report-print-portal" className="hidden bg-white">
            <BankStatementReportSheet
              report={activeReport}
              lang={lang}
              orientation={orientation}
              includeLoanDetails={includeLoanDetails}
              includeLedgerAppendix={includeLedgerAppendix}
              forPdfOrPrint={true}
            />
          </div>,
          document.body
        )}
    </div>
  );
};
