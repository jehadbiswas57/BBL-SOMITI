import React, { useState, useMemo, useEffect } from 'react';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { partnerService } from '../../../services/partnerService';
import { PartnerFinancialSettings, CustomDesignation } from '../../../types/partnerFinancial';
import { Language } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { sanitizeAuthorityLabel } from '../../../utils/authorityLabel';
import {
  SlidersHorizontal,
  Save,
  CheckCircle2,
  AlertCircle,
  Calendar,
  DollarSign,
  TrendingUp,
  History,
  ShieldAlert,
  Users,
  PlusCircle,
  Briefcase,
  Layers,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface PartnerFinancialSettingsViewProps {
  lang: Language;
  onRefreshPartners?: () => void;
}

export const PartnerFinancialSettingsView: React.FC<PartnerFinancialSettingsViewProps> = ({
  lang,
  onRefreshPartners,
}) => {
  const isBn = lang === 'bn';

  // Load current settings & history
  const [settings, setSettings] = useState<PartnerFinancialSettings>(() =>
    partnerFinancialService.getFinancialSettings()
  );
  const [history, setHistory] = useState(() => partnerFinancialService.getSettingsHistory());
  const [designations, setDesignations] = useState<CustomDesignation[]>(() =>
    partnerFinancialService.getCustomDesignations()
  );

  useEffect(() => {
    const handleSync = () => {
      const nextSettings = partnerFinancialService.getFinancialSettings();
      setSettings(nextSettings);
      setHistory(partnerFinancialService.getSettingsHistory());
      setDesignations(partnerFinancialService.getCustomDesignations());
    };
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    return () => window.removeEventListener('bbl_cloud_sync_updated', handleSync);
  }, []);

  // Form states
  const [initialTarget, setInitialTarget] = useState<number>(settings.initialDepositTarget);
  const [effectiveDate, setEffectiveDate] = useState<string>(settings.initialDepositEffectiveDate);
  const [monthlyAmount, setMonthlyAmount] = useState<number>(settings.monthlyContributionAmount);
  const [dueDay, setDueDay] = useState<number>(settings.monthlyContributionDueDay);
  const [startPolicy, setStartPolicy] = useState<'NEXT_MONTH' | 'CURRENT_MONTH'>(
    settings.monthlyContributionStartPolicy
  );
  const [autoDeduct, setAutoDeduct] = useState<boolean>(settings.autoDeductFromAdditionalBalance);
  const [allowPartial, setAllowPartial] = useState<boolean>(settings.allowPartialContribution);
  const [changeReason, setChangeReason] = useState<string>('');

  // Custom Designation state
  const [newDesTitleBn, setNewDesTitleBn] = useState('');
  const [newDesTitleEn, setNewDesTitleEn] = useState('');
  const [newDesDesc, setNewDesDesc] = useState('');

  // Status message
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Overall Financial Pool Totals (Calculated from Real Database Data)
  const stats = useMemo(() => {
    return partnerFinancialService.getDashboardStatistics();
  }, [settings]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (initialTarget < 0 || monthlyAmount < 0) {
      setMessage({ type: 'error', text: 'টাকার পরিমাণ ঋণাত্মক হতে পারবে না।' });
      return;
    }

    const res = partnerFinancialService.updateFinancialSettings(
      {
        initialDepositTarget: Number(initialTarget),
        initialDepositEffectiveDate: effectiveDate,
        monthlyContributionAmount: Number(monthlyAmount),
        monthlyContributionDueDay: Number(dueDay),
        monthlyContributionStartPolicy: startPolicy,
        autoDeductFromAdditionalBalance: autoDeduct,
        allowPartialContribution: allowPartial,
        monthlyContributionShareEligible: false,
      },
      'সমিতি কর্তৃপক্ষ',
      changeReason || 'নীতিমালা হালনাগাদ'
    );

    if (res.success) {
      setSettings(res.settings);
      setHistory(partnerFinancialService.getSettingsHistory());
      setChangeReason('');
      setMessage({ type: 'success', text: res.message });
      if (onRefreshPartners) onRefreshPartners();
      setTimeout(() => setMessage(null), 4000);
    } else {
      setMessage({ type: 'error', text: 'নীতিমালা সংরক্ষণে ত্রুটি হয়েছে।' });
    }
  };

  const handleAddDesignation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDesTitleBn.trim()) {
      setMessage({ type: 'error', text: 'পদবির নাম প্রদান করুন।' });
      return;
    }

    const res = partnerFinancialService.addCustomDesignation(newDesTitleBn, newDesTitleEn, newDesDesc);
    if (res.success) {
      setDesignations(partnerFinancialService.getCustomDesignations());
      setNewDesTitleBn('');
      setNewDesTitleEn('');
      setNewDesDesc('');
      setMessage({ type: 'success', text: res.message });
      setTimeout(() => setMessage(null), 4000);
    } else {
      setMessage({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="space-y-6 font-sans animate-fadeIn">
      {/* Header Banner */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-extrabold bg-blue-500/20 text-blue-200 border border-blue-400/30">
                {isBn ? 'সমিতি নীতিমালা ও নিয়ন্ত্রণ প্যানেল' : 'SOCIETY POLICY & CONTROL PANEL'}
              </span>
              <span className="text-xs text-blue-200">· অপরিবর্তনীয় অডিট সংরক্ষণ</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black font-display tracking-tight">
              {isBn ? 'অংশীদার আর্থিক নীতিমালা ও পদবী কনফিগারেশন' : 'Partner Financial Settings & Governance'}
            </h2>
            <p className="text-xs text-blue-100/80 mt-1 max-w-2xl font-bengali leading-relaxed">
              প্রাথমিক জমার লক্ষ্যমাত্রা, মাসিক চাঁদা কর্তনের তারিখ ও নীতি, ৩-অ্যাকাউন্ট ব্যালেন্স নিয়মাবলী এবং কাস্টম সাংগঠনিক পদবী নির্ধারণ কেন্দ্র।
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="px-3.5 py-2 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/10 text-right">
              <span className="text-xs text-blue-200 block">কার্যকর প্রাথমিক লক্ষ্যমাত্রা</span>
              <span className="text-lg font-black font-mono text-emerald-300">
                {formatCurrency(settings.initialDepositTarget, lang)}
              </span>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/10 text-right">
              <span className="text-xs text-blue-200 block">নির্ধারিত মাসিক চাঁদা</span>
              <span className="text-lg font-black font-mono text-amber-300">
                {formatCurrency(settings.monthlyContributionAmount, lang)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Action Notification */}
      {message && (
        <div
          className={`p-4 rounded-2xl text-xs font-bengali font-bold flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-xs'
              : 'bg-rose-50 text-rose-800 border border-rose-200 shadow-xs'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-slate-400 hover:text-slate-600 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* TOTAL FINANCIAL ECOSYSTEM OVERVIEW (REAL DATABASE FIGURES) */}
      <div className="space-y-2">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 font-mono flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-blue-600" />
          <span>সারগ্রাহী অংশীদার তহবিল ওভারভিউ (রিয়েল ডাটাবেস মেট্রিক্স)</span>
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">মোট প্রকৃত বহিঃজমা</span>
            <span className="text-lg font-extrabold font-mono text-slate-900 mt-1 block">
              {formatCurrency(stats.totalActualDeposits, lang)}
            </span>
            <span className="text-xs text-slate-400">প্রাথমিক + অতিরিক্ত জমা</span>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">মোট প্রাথমিক মূলধন</span>
            <span className="text-lg font-extrabold font-mono text-blue-800 mt-1 block">
              {formatCurrency(stats.totalInitialDeposits, lang)}
            </span>
            <span className="text-xs text-blue-600 font-bold">হিসাব ১ (Initial Account)</span>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">বর্তমান অতিরিক্ত ব্যালেন্স</span>
            <span className="text-lg font-extrabold font-mono text-purple-800 mt-1 block">
              {formatCurrency(stats.totalAdditionalBalances, lang)}
            </span>
            <span className="text-xs text-purple-600 font-bold">হিসাব ২ (Additional Pool)</span>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">মোট সংগৃহীত চাঁদা</span>
            <span className="text-lg font-extrabold font-mono text-emerald-800 mt-1 block">
              {formatCurrency(stats.totalMonthlyContributions, lang)}
            </span>
            <span className="text-xs text-emerald-600 font-bold">হিসাব ৩ (Monthly Contrib)</span>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">মোট মূলধন উত্তোলন</span>
            <span className="text-lg font-extrabold font-mono text-rose-700 mt-1 block">
              {formatCurrency(stats.totalApprovedWithdrawals, lang)}
            </span>
            <span className="text-xs text-rose-500">অনুমোদিত পরিশোধ</span>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            <span className="text-xs font-bold text-slate-500 block">অবশিষ্ট প্রাথমিক ঘাটতি</span>
            <span className="text-lg font-extrabold font-mono text-amber-800 mt-1 block">
              {formatCurrency(stats.totalOutstandingInitialDeposits, lang)}
            </span>
            <span className="text-xs text-amber-600">লক্ষ্যপূরণে বাকি</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN (2 Cols): FINANCIAL SETTINGS FORM */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-700" />
                <h3 className="font-extrabold text-sm text-slate-900 font-display">
                  আর্থিক নীতিমালা ও প্যারামিটার সেটিং
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                সর্বশেষ আপডেট: {settings.updatedAt.split('T')[0]} ({settings.updatedBy})
              </span>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs font-sans">
              {/* Setting 1: Initial Deposit Target */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-900 text-xs font-bengali">
                    ১. বাধ্যতামূলক প্রাথমিক জমার লক্ষ্যমাত্রা (Initial Deposit Target) *
                  </label>
                  <span className="text-xs bg-blue-100 text-blue-800 font-mono px-2 py-0.5 rounded font-bold">
                    হিসাব ১ নিয়ম
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-bengali">
                  পার্টনার রেজিস্ট্রেশনের সময় কোনো অর্থ প্রদান করতে হবে না। তবে পরবর্তীতে যে কোনো ডিপোজিট প্রথমে এই লক্ষ্যমাত্রা পূরণে স্বয়ংক্রিয়ভাবে জমা হবে।
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-600 block mb-1 font-bold">টার্গেট পরিমাণ (টাকা):</label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={initialTarget}
                      onChange={(e) => setInitialTarget(Number(e.target.value))}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-sm font-bold text-slate-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1 font-bold">কার্যকর তারিখ (Effective Date):</label>
                    <input
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Setting 2: Monthly Contribution */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-900 text-xs font-bengali">
                    ২. মাসিক সদস্য চাঁদা (Monthly Contribution Policy) *
                  </label>
                  <span className="text-xs bg-emerald-100 text-emerald-800 font-mono px-2 py-0.5 rounded font-bold">
                    হিসাব ৩ নিয়ম
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-bengali">
                  অংশীদার ভর্তির পরবর্তী মাস থেকে কার্যকর হবে। অতিরিক্ত ব্যালেন্স থেকে মাসিক চাঁদা সমন্বয় ও ট্র্যাকিং শুধুমাত্র অভ্যন্তরীণ দেখার জন্য — এটি মোট ডিপোজিট, শেয়ার % বা সমিতির মেইন ক্যাশ/মোট ফান্ডে কোনো অতিরিক্ত আয় হিসেবে যুক্ত হয় না এবং এর জন্য আলাদা রসিদ তৈরি হয় না।
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-600 block mb-1 font-bold">মাসিক চাঁদা (টাকা):</label>
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={monthlyAmount}
                      onChange={(e) => setMonthlyAmount(Number(e.target.value))}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono text-sm font-bold text-slate-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1 font-bold">প্রতি মাসের প্রদেয় দিন:</label>
                    <select
                      value={dueDay}
                      onChange={(e) => setDueDay(Number(e.target.value))}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-mono font-bold"
                    >
                      {[1, 5, 7, 10, 15, 20, 25, 28].map((d) => (
                        <option key={d} value={d}>
                          প্রতি মাসের {d} তারিখ
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1 font-bold">চাঁদা শুরুর সময়কাল:</label>
                    <select
                      value={startPolicy}
                      onChange={(e) => setStartPolicy(e.target.value as any)}
                      className="w-full p-2.5 bg-white border border-slate-300 rounded-xl font-bengali"
                    >
                      <option value="NEXT_MONTH">ভর্তির পরবর্তী মাস হতে (ডিফল্ট)</option>
                      <option value="CURRENT_MONTH">ভর্তির চলতি মাস থেকেই</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Setting 3: Deduction & Arrears Rules */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 font-bengali">
                <label className="font-bold text-slate-900 text-xs block">
                  ৩. চাঁদা কর্তন ও সমন্বয় নীতিমালা
                </label>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoDeduct}
                      onChange={(e) => setAutoDeduct(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="text-slate-700 font-bold">
                      অতিরিক্ত ব্যালেন্স (Additional Balance) থেকে স্বয়ংক্রিয়ভাবে মাসিক চাঁদা কর্তন সক্রিয় রাখুন
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowPartial}
                      onChange={(e) => setAllowPartial(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="text-slate-700 font-bold">
                      অতিরিক্ত ব্যালেন্স আংশিক থাকলে আংশিক চাঁদা কর্তন ও অবশিষ্ট বকেয়া হিসেবে সংরক্ষণ সমর্থন করুন
                    </span>
                  </label>
                </div>
                <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                  সতর্কতা: কোনো অবস্থাতেই কাল্পনিক বা ভুয়া জমা বা কর্তন সৃষ্টি করা হইবে না। পর্যাপ্ত ব্যালেন্স না থাকলে বকেয়া (UNPAID) হিসেবে চিহ্নিত হইবে।
                </p>
              </div>

              {/* Reason for change */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">নীতিমালা পরিবর্তনের কারণ / কার্যবিবরণী নোট:</label>
                <input
                  type="text"
                  value={changeReason}
                  onChange={(e) => setChangeReason(e.target.value)}
                  placeholder="যেমন: সমবায় ব্যবস্থাপনা কমিটির সিদ্ধান্ত মোতাবেক প্রাথমিক জমার লক্ষ্যমাত্রা বৃদ্ধি"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              {/* Submit */}
              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold flex items-center gap-2 cursor-pointer shadow-md shadow-blue-700/20 transition-all font-bengali"
                >
                  <Save className="w-4 h-4" />
                  <span>নীতিমালা সংরক্ষণ ও অডিট কার্যকর করুন</span>
                </button>
              </div>
            </form>
          </div>

          {/* Historical Settings Audit Log */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <History className="w-4 h-4 text-purple-700" />
              <h3 className="font-extrabold text-sm text-slate-900 font-display">
                ঐতিহাসিক নীতি পরিবর্তনের অডিট ট্রেইল (Preserved History)
              </h3>
            </div>
            {history.length > 0 ? (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs font-sans">
                  <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">তারিখ</th>
                      <th className="py-2.5 px-3">প্রাথমিক লক্ষ্যমাত্রা</th>
                      <th className="py-2.5 px-3">মাসিক চাঁদা</th>
                      <th className="py-2.5 px-3">পরিবর্তনকারী</th>
                      <th className="py-2.5 px-3">কারণ / নোট</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {history.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-slate-600">{h.timestamp.split('T')[0]}</td>
                        <td className="py-2.5 px-3 font-bold text-blue-800">{formatCurrency(h.initialDepositTarget, lang)}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-800">{formatCurrency(h.monthlyContributionAmount, lang)}</td>
                        <td className="py-2.5 px-3 text-slate-700 font-sans">{sanitizeAuthorityLabel(h.changedBy)}</td>
                        <td className="py-2.5 px-3 text-slate-500 font-sans">{h.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400 font-bengali">পূর্বে কোনো নীতি পরিবর্তনের ইতিহাস নেই। ডিফল্ট নীতি কার্যকর রয়েছে।</p>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (1 Col): CUSTOM DESIGNATIONS MANAGEMENT */}
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Briefcase className="w-4 h-4 text-emerald-700" />
              <h3 className="font-extrabold text-sm text-slate-900 font-display">
                অংশীদার পদবী ব্যবস্থাপনা (Designations)
              </h3>
            </div>
            <p className="text-xs text-slate-500 font-bengali leading-relaxed">
              সমিতির দাপ্তরিক ও সামাজিক পদবী যুক্ত বা সংশোধন করুন। পদবী পরিবর্তন কখনোই সিস্টেম পারমিশনে প্রভাব ফেলে না।
            </p>

            {/* Add New Designation Form */}
            <form onSubmit={handleAddDesignation} className="space-y-3 font-bengali text-xs p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
              <span className="font-bold text-slate-800 block">+ নতুন পদবী যুক্ত করুন</span>
              <div>
                <input
                  type="text"
                  value={newDesTitleBn}
                  onChange={(e) => setNewDesTitleBn(e.target.value)}
                  placeholder="পদবীর নাম (বাংলায়, যেমন: উপদেষ্টা)"
                  className="w-full p-2 bg-white border border-slate-300 rounded-xl"
                  required
                />
              </div>
              <div>
                <input
                  type="text"
                  value={newDesTitleEn}
                  onChange={(e) => setNewDesTitleEn(e.target.value)}
                  placeholder="ইংরেজিতে নাম (ঐচ্ছিক, e.g. Advisor)"
                  className="w-full p-2 bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>পদবী যুক্ত করুন</span>
              </button>
            </form>

            {/* List of Custom & Default Designations */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                বিদ্যমান পদবী তালিকা ({designations.length})
              </span>
              <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
                {designations.map((d) => (
                  <div
                    key={d.id}
                    className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-between transition-colors"
                  >
                    <div>
                      <span className="font-bold text-xs text-slate-900 block">{d.titleBn}</span>
                      {d.titleEn && <span className="text-xs text-slate-400 font-mono">{d.titleEn}</span>}
                    </div>
                    {d.isDefault ? (
                      <span className="text-xs font-mono bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-bold">
                        ডিফল্ট
                      </span>
                    ) : (
                      <span className="text-xs font-mono bg-purple-100 text-purple-800 px-2 py-0.5 rounded font-bold">
                        কাস্টম
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
