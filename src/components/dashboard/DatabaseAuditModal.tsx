import React, { useState, useEffect } from 'react';
import {
  X,
  Database,
  Download,
  Upload,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  FileSpreadsheet,
  Sparkles,
  Clock,
} from 'lucide-react';
import {
  databaseBackupService,
  SystemAuditSummary,
  BackupReminderStatus,
  StaleCacheReport,
} from '../../services/databaseBackupService';
import { Language } from '../../types';
import { ModalPortal } from '../common/ModalPortal';

interface DatabaseAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
}

export const DatabaseAuditModal: React.FC<DatabaseAuditModalProps> = ({
  isOpen,
  onClose,
  lang,
}) => {
  const isBn = lang === 'bn';
  const [audit, setAudit] = useState<SystemAuditSummary | null>(null);
  const [backupStatus, setBackupStatus] = useState<BackupReminderStatus>(() =>
    databaseBackupService.getBackupReminderStatus(7)
  );
  const [staleReport, setStaleReport] = useState<StaleCacheReport>(() =>
    databaseBackupService.inspectStaleStorage()
  );
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [isResetConfirming, setIsResetConfirming] = useState(false);
  const [resetConfirmInput, setResetConfirmInput] = useState('');
  const [loading, setLoading] = useState(false);

  const runAudit = () => {
    const result = databaseBackupService.runSystemAudit();
    setAudit(result);
    setBackupStatus(databaseBackupService.getBackupReminderStatus(7));
    setStaleReport(databaseBackupService.inspectStaleStorage());
  };

  useEffect(() => {
    if (isOpen) {
      runAudit();
      setMessage(null);
      setIsResetConfirming(false);
      setResetConfirmInput('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDownloadBackup = () => {
    setLoading(true);
    const success = databaseBackupService.downloadBackupFile();
    setLoading(false);
    if (success) {
      setBackupStatus(databaseBackupService.getBackupReminderStatus(7));
      setMessage({
        type: 'success',
        text: isBn
          ? 'সম্পূর্ণ ডাটাবেসের ব্যাকআপ ফাইল (JSON) সফলভাবে ডাউনলোড হয়েছে।'
          : 'Complete database backup file (JSON) downloaded successfully.',
      });
    } else {
      setMessage({
        type: 'error',
        text: isBn ? 'ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে।' : 'Failed to download backup.',
      });
    }
  };

  const handleDownloadExcelBackup = () => {
    setLoading(true);
    const success = databaseBackupService.downloadExcelCsvBackup();
    setLoading(false);
    if (success) {
      setBackupStatus(databaseBackupService.getBackupReminderStatus(7));
      setMessage({
        type: 'success',
        text: isBn
          ? 'সকল পার্টনার, সদস্য, ঋণ ও লেনদেনের Excel/CSV ব্যাকআপ ডাউনলোড হয়েছে।'
          : 'Excel/CSV backup downloaded successfully.',
      });
    } else {
      setMessage({
        type: 'error',
        text: isBn ? 'Excel ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে।' : 'Failed to download Excel backup.',
      });
    }
  };

  const handleCleanStaleCaches = () => {
    setLoading(true);
    const res = databaseBackupService.cleanStaleTemporaryCaches();
    setLoading(false);
    setStaleReport(databaseBackupService.inspectStaleStorage());
    setMessage({
      type: res.removedCount > 0 ? 'success' : 'info',
      text: res.message,
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        const res = databaseBackupService.restoreDatabase(json);
        if (res.success) {
          setMessage({ type: 'success', text: res.message });
          runAudit();
          setTimeout(() => {
            window.location.reload();
          }, 1500);
        } else {
          setMessage({ type: 'error', text: res.message });
        }
      } catch {
        setMessage({
          type: 'error',
          text: isBn ? 'অকার্যকর JSON ব্যাকআপ ফাইল।' : 'Invalid JSON backup file format.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSafeReset = () => {
    if (resetConfirmInput !== 'CONFIRM_SAFE_RESET') {
      setMessage({
        type: 'error',
        text: isBn
          ? 'নিশ্চিতকরণ কোড সঠিক নয়। অনুগ্রহ করে "CONFIRM_SAFE_RESET" টাইপ করুন।'
          : 'Invalid confirmation phrase. Type "CONFIRM_SAFE_RESET" exactly.',
      });
      return;
    }

    setLoading(true);
    const res = databaseBackupService.safeSystemReset();
    setLoading(false);
    if (res.success) {
      setMessage({ type: 'success', text: res.message });
      runAudit();
      setIsResetConfirming(false);
      setResetConfirmInput('');
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } else {
      setMessage({ type: 'error', text: res.message });
    }
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[80] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh] animate-fadeIn">
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-gradient-to-r from-[#0D3B66] to-[#1E40AF] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center border border-white/20">
              <Database className="w-5 h-5 text-blue-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black font-bengali">
                {isBn ? 'ডাটাবেস ব্যাকআপ, রিস্টোর ও সেফ রিসেট কন্ট্রোল' : 'Database Backup, Restore & Safe Reset'}
              </h2>
              <p className="text-xs text-blue-200 font-mono">BBL SOMITI Core Storage & Audit Service</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
          {message && (
            <div
              className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-bengali ${
                message.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : message.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          {/* System Audit Overview Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                <span className="text-xs font-bold text-slate-800 font-bengali">
                  {isBn ? 'সিস্টেম স্টোরেজ ও অডিট স্ট্যাটাস' : 'System Storage & Audit Status'}
                </span>
              </div>
              <button
                onClick={runAudit}
                className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer font-bengali"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
              </button>
            </div>

            {audit && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
                  <span className="text-xs text-slate-500 font-bengali block">{isBn ? 'মোট পার্টনার' : 'Partners'}</span>
                  <span className="text-sm font-black text-blue-800 font-mono">
                    {audit.activePartners} / {audit.totalPartners}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
                  <span className="text-xs text-slate-500 font-bengali block">{isBn ? 'মোট সদস্য' : 'Members'}</span>
                  <span className="text-sm font-black text-emerald-800 font-mono">
                    {audit.activeMembers} / {audit.totalMembers}
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
                  <span className="text-xs text-slate-500 font-bengali block">{isBn ? 'ঋণ হিসাব' : 'Loans'}</span>
                  <span className="text-sm font-black text-slate-800 font-mono">{audit.totalLoans}</span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs">
                  <span className="text-xs text-slate-500 font-bengali block">{isBn ? 'পরিচালনা পর্ষদ' : 'Office Status'}</span>
                  <span className="text-sm font-black text-emerald-600 font-mono">
                    {audit.superAdminConfigured ? 'সক্রিয়' : 'ত্রুটি'}
                  </span>
                </div>
              </div>
            )}

            {audit?.warnings && audit.warnings.length > 0 && (
              <div className="mt-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bengali space-y-1">
                <span className="font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  সতর্কবার্তা:
                </span>
                {audit.warnings.map((w, idx) => (
                  <p key={idx} className="text-xs leading-tight">• {w}</p>
                ))}
              </div>
            )}
          </div>

          {/* Backup Reminder Status Strip */}
          <div
            className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-bengali ${
              backupStatus.isOverdue
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="flex items-start gap-2">
              <Clock
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  backupStatus.isOverdue ? 'text-amber-600' : 'text-emerald-600'
                }`}
              />
              <div>
                <p className="font-bold">
                  {backupStatus.neverBackedUp
                    ? isBn
                      ? 'এখনও কোনো লোকাল ব্যাকআপ ডাউনলোড করা হয়নি'
                      : 'No local backup exported yet'
                    : backupStatus.isOverdue
                    ? isBn
                      ? `সর্বশেষ ব্যাকআপ ${backupStatus.daysSinceBackup} দিন আগে — নতুন ব্যাকআপ নেওয়ার সময় হয়েছে`
                      : `Last backup ${backupStatus.daysSinceBackup} days ago — backup recommended`
                    : isBn
                    ? `ব্যাকআপ হালনাগাদ আছে (${backupStatus.daysSinceBackup === 0 ? 'আজ' : `${backupStatus.daysSinceBackup} দিন আগে`})`
                    : `Backup is up to date (${backupStatus.daysSinceBackup === 0 ? 'today' : `${backupStatus.daysSinceBackup}d ago`})`}
                </p>
                {backupStatus.lastBackupAt && (
                  <p className="text-[11px] opacity-80">
                    {new Date(backupStatus.lastBackupAt).toLocaleString(isBn ? 'bn-BD' : 'en-US')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Backup & Restore Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Download Backup */}
            <div className="p-4 rounded-2xl border border-blue-200 bg-blue-50/50 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2 text-blue-900 font-bold text-xs font-bengali">
                  <Download className="w-4 h-4 text-blue-600" />
                  <span>{isBn ? 'ডাটাবেস ব্যাকআপ ডাউনলোড' : 'Download Complete Backup'}</span>
                </div>
                <p className="text-xs text-slate-600 font-bengali mt-1 leading-relaxed">
                  {isBn
                    ? 'এক ক্লিকে সম্পূর্ণ JSON ব্যাকআপ অথবা Excel/CSV রিপোর্ট ফাইল ডাউনলোড করে নিরাপদে সংরক্ষণ করুন।'
                    : 'Export a complete JSON backup or Excel-ready CSV report in one click.'}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  onClick={handleDownloadExcelBackup}
                  disabled={loading}
                  className="w-full min-h-[44px] px-3 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all shadow-xs flex items-center justify-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>{isBn ? 'Excel/CSV ব্যাকআপ ডাউনলোড' : 'Download Excel/CSV Backup'}</span>
                </button>
                <button
                  onClick={handleDownloadBackup}
                  disabled={loading}
                  className="w-full min-h-[44px] px-3 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all shadow-xs flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{isBn ? 'সম্পূর্ণ ব্যাকআপ সেভ করুন (JSON)' : 'Save Full Backup (JSON)'}</span>
                </button>
              </div>
            </div>

            {/* Restore from File */}
            <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-xs font-bengali">
                  <Upload className="w-4 h-4 text-emerald-600" />
                  <span>{isBn ? 'ব্যাকআপ থেকে পুনরুদ্ধার' : 'Restore from Backup'}</span>
                </div>
                <p className="text-xs text-slate-600 font-bengali mt-1 leading-relaxed">
                  {isBn
                    ? 'পূর্বে সংরক্ষিত যে কোনো JSON ব্যাকআপ ফাইল আপলোড করে সমুদয় তথ্য অবিকল পুনরুদ্বোধন করুন।'
                    : 'Upload any valid JSON database export file to safely restore all system records.'}
                </p>
              </div>
              <label className="w-full min-h-[44px] px-3 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all shadow-xs flex items-center justify-center gap-1.5 text-center">
                <Upload className="w-4 h-4 shrink-0" />
                <span>{isBn ? 'ফাইল সিলেক্ট করে রিস্টোর করুন' : 'Select Backup File'}</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Stale Temporary Cache Cleanup Card */}
          <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-indigo-950 font-bold text-xs font-bengali">
                <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>{isBn ? 'পুরোনো অস্থায়ী ডাটা ও ক্যাশ পরিষ্কার' : 'Clean Stale Temporary Caches'}</span>
              </div>
              <span className="text-[11px] font-bold text-indigo-800 font-mono">
                {staleReport.staleCount} টি · {Math.round(staleReport.estimatedBytes / 1024)} KB
              </span>
            </div>
            <p className="text-xs text-slate-600 font-bengali leading-relaxed">
              {isBn
                ? 'এই টুল শুধু পুরোনো অস্থায়ী স্ন্যাপশট ও ব্যাকআপ ক্যাশ মুছে ডিভাইসের স্টোরেজ হালকা করে। কোনো সদস্য, পার্টনার, রশিদ, ঋণ বা পাসওয়ার্ড মুছবে না।'
                : 'Safely removes obsolete temporary snapshots and backup caches only. All members, partners, receipts, loans, and passwords stay untouched.'}
            </p>
            <button
              type="button"
              onClick={handleCleanStaleCaches}
              disabled={loading}
              className="w-full min-h-[44px] px-3 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all shadow-xs flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                {staleReport.staleCount > 0
                  ? isBn
                    ? `অস্থায়ী ক্যাশ পরিষ্কার করুন (${staleReport.staleCount}টি ফাইল)`
                    : `Clean ${staleReport.staleCount} Stale Cache Files`
                  : isBn
                  ? 'স্টোরেজ পরীক্ষা ও পরিষ্কার করুন'
                  : 'Scan & Clean Storage'}
              </span>
            </button>
          </div>

          {/* Safe Reset Section */}
          <div className="p-4 rounded-2xl border border-rose-200 bg-rose-50/30 space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-rose-900 font-bold text-xs font-bengali">
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>{isBn ? 'সেফ ডাটাবেস অডিট ও ডুপ্লিকেট ক্লিনআপ' : 'Safe Database Clean & Audit'}</span>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-mono">
                Safe Mode
              </span>
            </div>

            <p className="text-xs text-slate-600 font-bengali leading-relaxed">
              {isBn
                ? 'এই কমান্ডটি সিস্টেমে থাকা সকল পরীক্ষামূলক/অসম্পূর্ণ ডুপ্লিকেট পরিষ্কার করবে, তবে পরিচালনা পর্ষদের পাসওয়ার্ড, সাইট লোগো, আর্থিক ফর্মুলা ও আসল অনুমোদিত রেকর্ডসমূহ সম্পূর্ণ নিরাপদে সংরক্ষিত রাখবে।'
                : 'Safely removes corrupted and unapproved test duplicates while strictly keeping your executive credentials, preferences, and verified accounts.'}
            </p>

            {!isResetConfirming ? (
              <button
                type="button"
                onClick={() => setIsResetConfirming(true)}
                className="w-full min-h-[44px] py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all shadow-xs flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>{isBn ? 'সেফ ক্লিনআপ প্রক্রিয়া শুরু করুন' : 'Start Safe Cleanup'}</span>
              </button>
            ) : (
              <div className="p-3 bg-white rounded-xl border border-rose-300 space-y-2.5">
                <div className="text-xs font-bold text-rose-900 font-bengali">
                  নিশ্চিতকরণের জন্য নিচের ঘরে লিখুন: <code className="bg-rose-100 px-1 py-0.5 rounded text-rose-800 font-mono">CONFIRM_SAFE_RESET</code>
                </div>
                <input
                  type="text"
                  value={resetConfirmInput}
                  onChange={(e) => setResetConfirmInput(e.target.value)}
                  placeholder="CONFIRM_SAFE_RESET"
                  className="w-full px-3 py-2 text-xs border border-rose-300 rounded-lg font-mono focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleSafeReset}
                    disabled={loading || resetConfirmInput !== 'CONFIRM_SAFE_RESET'}
                    className="flex-1 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold font-bengali cursor-pointer transition-all"
                  >
                    চূড়ান্ত ক্লিন নিশ্চিত করুন
                  </button>
                  <button
                    onClick={() => {
                      setIsResetConfirming(false);
                      setResetConfirmInput('');
                    }}
                    className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-bold font-bengali cursor-pointer transition-all"
                  >
                    বাতিল
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] sm:text-xs text-slate-500 font-mono truncate">
            BBL SOMITI ERP
          </span>
          <button
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold font-bengali cursor-pointer transition-all"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
