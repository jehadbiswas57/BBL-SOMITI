import React, { useState, useMemo, useEffect } from 'react';
import { PartnerRecord, PartnerStatus } from '../../../../types/partner';
import { PartnerApplicationRecord } from '../../../../types/partnerApplication';
import { Language } from '../../../../types';
import { formatCurrency } from '../../../../utils/formatters';
import { partnerService } from '../../../../services/partnerService';
import { partnerApplicationService } from '../../../../services/partnerApplicationService';
import { partnerFinancialService } from '../../../../services/partnerFinancialService';
import {
  Search,
  Filter,
  Eye,
  DollarSign,
  Shield,
  Key,
  Briefcase,
  User,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Layers,
  ArrowRight,
  Coins,
  Calendar,
  Award,
  FileText,
} from 'lucide-react';

interface PartnerDirectoryTabProps {
  lang: Language;
  partners: PartnerRecord[];
  onSelectPartner: (partnerId: string, action?: 'details' | 'financials' | 'permissions' | 'security' | 'designations' | 'monthly_contributions' | 'certificates') => void;
  onRefresh: () => void;
  onOpenNewApplication: () => void;
  onOpenAdmissionTab?: (appId?: string) => void;
  onOpenDepositModal?: (partner: PartnerRecord) => void;
  onOpenProfileFinancialModal?: (partnerId: string) => void;
}

export const PartnerDirectoryTab: React.FC<PartnerDirectoryTabProps> = ({
  lang,
  partners,
  onSelectPartner,
  onRefresh,
  onOpenNewApplication,
  onOpenAdmissionTab,
  onOpenDepositModal,
  onOpenProfileFinancialModal,
}) => {
  const isBn = lang === 'bn';
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'GRID' | 'TABLE'>('GRID');
  const [pendingApps, setPendingApps] = useState<PartnerApplicationRecord[]>(() =>
    partnerApplicationService
      .getAllApplications()
      .filter((a) => !a.partnerId && !['APPROVED', 'ACTIVE', 'REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(a.status))
  );
  const [activatingAppId, setActivatingAppId] = useState<string | null>(null);
  const [activationNotice, setActivationNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadPendingApps = () => {
    setPendingApps(
      partnerApplicationService
        .getAllApplications()
        .filter((a) => !a.partnerId && !['APPROVED', 'ACTIVE', 'REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(a.status))
    );
  };

  useEffect(() => {
    loadPendingApps();
    window.addEventListener('bbl_partner_applications_updated', loadPendingApps);
    window.addEventListener('bbl_cloud_sync_updated', loadPendingApps);
    window.addEventListener('bbl_partners_updated', loadPendingApps);
    return () => {
      window.removeEventListener('bbl_partner_applications_updated', loadPendingApps);
      window.removeEventListener('bbl_cloud_sync_updated', loadPendingApps);
      window.removeEventListener('bbl_partners_updated', loadPendingApps);
    };
  }, [partners]);

  const handleQuickActivate = async (app: PartnerApplicationRecord) => {
    setActivatingAppId(app.id);
    setActivationNotice(null);
    try {
      const res = await partnerApplicationService.superAdminFinalApproval({
        applicationId: app.id,
        approvedTotalInvestment: Number(app.proposedTotalInvestment) || 500000,
        approvedInitialDeposit: Number(app.proposedInitialDeposit) || 10000,
        approvedSharePercent: Math.max(0.5, Number(app.proposedSharePercent) || 10),
        actor: 'সমিতি কর্তৃপক্ষ',
        customLoginUserId: app.preferredLoginUserId || undefined,
        designation: app.category || 'সাধারণ অংশীদার',
      });
      if (res.success) {
        setActivationNotice({
          type: 'success',
          text: `${app.fullNameBn} সফলভাবে সক্রিয় হয়েছে! পার্টনার আইডি: ${res.partnerId}, লগইন আইডি: ${res.loginUserId}`,
        });
        loadPendingApps();
        onRefresh();
      } else {
        setActivationNotice({ type: 'error', text: res.message });
      }
    } finally {
      setActivatingAppId(null);
    }
  };

  const filtered = useMemo(() => {
    return partners.filter((p) => {
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        (p?.partnerName && p.partnerName.toLowerCase().includes(q)) ||
        (p?.partnerNameEn && p.partnerNameEn.toLowerCase().includes(q)) ||
        (p?.id && p.id.toLowerCase().includes(q)) ||
        (p?.partnerCode && p.partnerCode.toLowerCase().includes(q)) ||
        (p?.loginUserId && p.loginUserId.toLowerCase().includes(q)) ||
        (p?.mobileNumber && p.mobileNumber.includes(q));

      if (!matchSearch) return false;
      if (statusFilter === 'ALL') return true;
      return p.status === statusFilter;
    });
  }, [partners, searchTerm, statusFilter]);

  const stats = useMemo(() => {
    const total = partners.length;
    const active = partners.filter((p) => p.status === 'ACTIVE').length;
    const suspended = partners.filter((p) => p.status === 'SUSPENDED').length;
    const totalCapital = partners.reduce((sum, p) => sum + (p.equityCapital || 0), 0);
    const totalShares = partners.reduce((sum, p) => sum + (p.sharePercent ?? p.agreedProfitSharePercent ?? 0), 0);
    return { total, active, suspended, totalCapital, totalShares };
  }, [partners]);

  const handleStatusQuickToggle = (partnerId: string, currentStatus: PartnerStatus) => {
    const nextStatus: PartnerStatus =
      currentStatus === 'ACTIVE' ? 'SUSPENDED' : currentStatus === 'SUSPENDED' ? 'INACTIVE' : 'ACTIVE';
    const res = partnerService.updatePartnerStatus(partnerId, nextStatus, 'সমিতি কর্তৃপক্ষ');
    if (res.success) {
      onRefresh();
    }
  };

  return (
    <div className="space-y-4 font-bengali">
      {/* Top Controls: Search, Filter, View Mode */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-lg bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus-within:ring-2 focus-within:ring-blue-500 focus-within:bg-white transition-all">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="নাম, পার্টনার আইডি (BBL1001), কোড, মোবাইল অথবা ইউজার আইডি খুঁজুন..."
            className="w-full bg-transparent text-xs outline-none font-sans"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="text-xs text-slate-400 hover:text-slate-600 px-1 cursor-pointer"
            >
              ×
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-700 cursor-pointer"
          >
            <option value="ALL">সকল স্ট্যাটাস ({partners.length})</option>
            <option value="ACTIVE">সক্রিয় / ACTIVE ({stats.active})</option>
            <option value="SUSPENDED">স্থগিত / SUSPENDED ({stats.suspended})</option>
            <option value="INACTIVE">নিষ্ক্রিয় / INACTIVE</option>
          </select>

          <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden p-0.5 bg-slate-50 text-xs font-bold font-sans">
            <button
              type="button"
              onClick={() => setViewMode('GRID')}
              className={`px-3 py-1 rounded-lg cursor-pointer transition-all ${
                viewMode === 'GRID' ? 'bg-white shadow-xs text-blue-700 font-extrabold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              গ্রিড
            </button>
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`px-3 py-1 rounded-lg cursor-pointer transition-all ${
                viewMode === 'TABLE' ? 'bg-white shadow-xs text-blue-700 font-extrabold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              তালিকা
            </button>
          </div>
        </div>
      </div>

      {/* Pending / Draft Partner Applications awaiting Activation */}
      {activationNotice && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            activationNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{activationNotice.text}</span>
          <button
            type="button"
            onClick={() => setActivationNotice(null)}
            className="text-slate-500 hover:text-slate-800 px-1.5 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {pendingApps.length > 0 && (
        <div className="p-3.5 sm:p-4 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-extrabold text-xs sm:text-sm">
                অনুমোদনের অপেক্ষায় থাকা আবেদন ({pendingApps.length} টি)
              </span>
            </div>
            {onOpenAdmissionTab && (
              <button
                type="button"
                onClick={() => onOpenAdmissionTab()}
                className="text-xs font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer"
              >
                ভর্তি ও আবেদন ট্যাব দেখুন →
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pendingApps.map((app) => (
              <div
                key={app.id}
                className="p-3 bg-white rounded-xl border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs"
              >
                <div className="min-w-0 space-y-0.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-black text-blue-700">{app.id}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-mono text-[11px] font-bold">
                      {app.status}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 truncate">{app.fullNameBn}</div>
                  <div className="font-mono text-[11px] text-slate-500 truncate">
                    মোবাইল: {app.primaryMobile} · NID: {app.nid}
                    {app.preferredLoginUserId ? ` · ইউজার: ${app.preferredLoginUserId}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={activatingAppId === app.id}
                    onClick={() => void handleQuickActivate(app)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold cursor-pointer shadow-2xs"
                  >
                    {activatingAppId === app.id ? 'সক্রিয় হচ্ছে...' : '১-ক্লিকে সক্রিয় করুন'}
                  </button>
                  {onOpenAdmissionTab && (
                    <button
                      type="button"
                      onClick={() => onOpenAdmissionTab(app.id)}
                      className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      বিস্তারিত
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Partners List: Grid View */}
      {viewMode === 'GRID' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.length === 0 ? (
            <div className="col-span-full p-8 sm:p-12 bg-white rounded-3xl border border-dashed border-emerald-300 text-center space-y-3">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-100">
                <Briefcase className="w-8 h-8" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h4 className="font-extrabold text-slate-800 text-base font-bengali">
                  {pendingApps.length > 0
                    ? 'এখনো কোনো অনুমোদিত পার্টনার সক্রিয় হয়নি'
                    : partners.length > 0
                    ? 'অনুসন্ধান অনুযায়ী কোনো পার্টনার পাওয়া যায়নি'
                    : 'বর্তমানে কোনো সক্রিয় পার্টনার একাউন্ট নেই'}
                </h4>
                <p className="text-xs text-slate-500 font-sans leading-relaxed">
                  {pendingApps.length > 0
                    ? `উপরে ${pendingApps.length} টি পার্টনার আবেদন অনুমোদনের অপেক্ষায় রয়েছে। "১-ক্লিকে সক্রিয় করুন" বাটনে ক্লিক করলে পার্টনার ডিরেক্টরি ও লগইন পোর্টাল চালু হয়ে যাবে।`
                    : partners.length > 0
                    ? 'অনুসন্ধান বা ফিল্টার পরিবর্তন করে পুনরায় চেষ্টা করুন।'
                    : 'আপনি এখন নতুন পার্টনার আবেদন ফরম পূরণ করে সমিতির বাস্তব অংশীদারদের রিয়েল একাউন্ট তৈরি করতে পারবেন।'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenNewApplication}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shadow-xs transition-all active:scale-98"
              >
                + নতুন বাস্তব অংশীদার আবেদন ফরম
              </button>
            </div>
          ) : (
            filtered.map((p) => {
              const statusBg =
                p.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : p.status === 'SUSPENDED'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200';

              return (
                <div
                  key={p.id}
                  className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-blue-400 transition-all flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-3">
                    {/* Header Badges */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200 shadow-2xs">
                          {p.id}
                        </span>
                        <span className="font-mono text-xs text-slate-500 font-bold">
                          {p.partnerCode}
                        </span>
                      </div>

                      <button
                        onClick={() => handleStatusQuickToggle(p.id, p.status)}
                        title="স্ট্যাটাস পরিবর্তন করতে ক্লিক করুন"
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full border cursor-pointer hover:opacity-80 transition-all ${statusBg}`}
                      >
                        {p.status === 'ACTIVE' ? 'সক্রিয়' : p.status === 'SUSPENDED' ? 'স্থগিত' : 'নিষ্ক্রিয়'}
                      </button>
                    </div>

                    {/* Partner Info */}
                    <div className="flex items-start gap-3">
                      {p.photoUrl ? (
                        <img
                          src={p.photoUrl}
                          alt={p.partnerName}
                          className="w-12 h-14 object-cover rounded-xl border border-slate-200 shrink-0 shadow-2xs"
                        />
                      ) : (
                        <div className="w-12 h-14 bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 shadow-2xs">
                          {p.partnerName.slice(0, 2)}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <h4 className="font-extrabold text-sm text-slate-900 truncate">
                          {p.partnerName}
                        </h4>
                        {p.partnerNameEn && (
                          <p className="text-xs font-mono text-slate-500 uppercase truncate">
                            {p.partnerNameEn}
                          </p>
                        )}
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-bold">
                          {p.designation || 'সাধারণ অংশীদার'}
                        </span>
                      </div>
                    </div>

                    {/* Financial Snapshot */}
                    <div className="grid grid-cols-2 gap-2 p-2.5 bg-slate-50 rounded-2xl border border-slate-200/80 text-xs font-sans">
                      <div>
                        {(() => {
                          const bd = partnerFinancialService.getPartnerAccountBreakdown(p.id);
                          const netDeposit = Math.max(0, bd.totalExternalDeposits - bd.totalWithdrawals);
                          return (
                            <>
                              <span className="text-slate-500 text-xs block font-bengali">নিট ডিপোজিট / মূলধন</span>
                              <span className="font-mono font-bold text-slate-900 block">
                                {formatCurrency(netDeposit, lang)}
                              </span>
                              {bd.totalMonthlyDeductions > 0 && (
                                <span className="text-[11px] font-mono text-slate-500 block">
                                  স্থিতি: {formatCurrency(bd.currentTotalFinancialBalance, lang)}
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block font-bengali">মালিকানা শেয়ার %</span>
                        <span className="font-mono font-extrabold text-blue-700">
                          {partnerFinancialService.getPartnerShareCalculation(p.id).calculatedSharePercent}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block font-bengali">লগইন ইউজার আইডি</span>
                        <span className="font-mono text-slate-600 truncate block text-xs">
                          {p.loginUserId || 'নেই'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-xs block font-bengali">মোবাইল</span>
                        <span className="font-mono text-slate-700 text-xs">{p.mobileNumber}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions Grid */}
                  <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs font-bold font-bengali">
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenDepositModal ? onOpenDepositModal(p) : onSelectPartner(p.id, 'financials')}
                        className="py-1.5 px-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-colors"
                        title="পার্টনার একাউন্টে মূলধন ডিপোজিট করুন"
                      >
                        <Coins className="w-3 h-3" />
                        <span>মূলধন</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPartner(p.id, 'details')}
                        className="py-1.5 px-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-colors"
                        title="এই পার্টনারের মাসিক চাঁদা পরিশোধ বা এন্ট্রি করুন"
                      >
                        <Calendar className="w-3 h-3" />
                        <span>চাঁদা</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPartner(p.id, 'certificates')}
                        className="py-1.5 px-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shadow-xs transition-colors"
                        title="এই পার্টনারের অফিসিয়াল পার্টনার সনদপত্র"
                      >
                        <Award className="w-3 h-3 text-amber-200" />
                        <span>সনদপত্র</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        onClick={() => onSelectPartner(p.id, 'details')}
                        className="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
                        title="পূর্ণাঙ্গ প্রোফাইল, এডিট ও রিপোর্ট"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>প্রোফাইল</span>
                      </button>

                    <button
                      onClick={() =>
                        onOpenProfileFinancialModal
                          ? onOpenProfileFinancialModal(p.id)
                          : onSelectPartner(p.id, 'financials')
                      }
                      className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
                      title="৩-হিসাব লেজার, রসিদ ও পূর্ণাঙ্গ রিপোর্ট"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>হিসাব/রিপোর্ট</span>
                    </button>

                    <button
                      onClick={() => onSelectPartner(p.id, 'permissions')}
                      className="p-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
                      title="পারমিশন নিয়ন্ত্রণ"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>পারমিশন</span>
                    </button>

                    <button
                      onClick={() => onSelectPartner(p.id, 'security')}
                      className="p-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-xl text-xs font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors"
                      title="লগইন ও পাসওয়ার্ড নিয়ন্ত্রণ"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>সিকিউরিটি</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      ) : (
        /* Table View */
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs font-sans">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
                <tr>
                  <th className="p-3.5 font-bold">আইডি ও কোড</th>
                  <th className="p-3.5 font-bold font-bengali">অংশীদারের নাম</th>
                  <th className="p-3.5 font-bold font-bengali">পদবী</th>
                  <th className="p-3.5 font-bold">মোবাইল</th>
                  <th className="p-3.5 font-bold font-bengali">বর্তমান মোট মূলধন</th>
                  <th className="p-3.5 font-bold font-bengali">শেয়ার %</th>
                  <th className="p-3.5 font-bold">লগইন আইডি</th>
                  <th className="p-3.5 font-bold">স্ট্যাটাস</th>
                  <th className="p-3.5 font-bold text-right font-bengali">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3.5 font-mono">
                      <span className="font-black text-blue-700 block">{p.id}</span>
                      <span className="text-xs text-slate-400">{p.partnerCode}</span>
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-2">
                        {p.photoUrl ? (
                          <img src={p.photoUrl} alt="" className="w-7 h-7 rounded-full object-cover border" />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-xs">
                            {p.partnerName.slice(0, 2)}
                          </div>
                        )}
                        <div>
                          <span className="font-bold text-slate-900 block font-bengali">{p.partnerName}</span>
                          <span className="text-xs text-slate-400">{p.partnerNameEn}</span>
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 font-bengali">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-xs">
                        {p.designation || 'সাধারণ অংশীদার'}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono text-slate-700">{p.mobileNumber}</td>
                    <td className="p-3.5 font-mono font-bold text-slate-900">
                      {(() => {
                        const bd = partnerFinancialService.getPartnerAccountBreakdown(p.id);
                        const netDeposit = Math.max(0, bd.totalExternalDeposits - bd.totalWithdrawals);
                        return (
                          <>
                            <span className="block">{formatCurrency(netDeposit, lang)}</span>
                            {bd.totalMonthlyDeductions > 0 && (
                              <span className="block text-[11px] font-normal text-slate-500">
                                স্থিতি: {formatCurrency(bd.currentTotalFinancialBalance, lang)}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-blue-700">
                      {partnerFinancialService.getPartnerShareCalculation(p.id).calculatedSharePercent}%
                    </td>
                    <td className="p-3.5 font-mono text-slate-600">{p.loginUserId || '—'}</td>
                    <td className="p-3.5 font-bengali">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          p.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.status === 'SUSPENDED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {p.status === 'ACTIVE' ? 'সক্রিয়' : p.status === 'SUSPENDED' ? 'স্থগিত' : 'নিষ্ক্রিয়'}
                      </span>
                    </td>
                    <td className="p-3.5 text-right font-bengali">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenDepositModal ? onOpenDepositModal(p) : onSelectPartner(p.id, 'financials')}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-xs flex items-center gap-1"
                          title="পার্টনার একাউন্টে মূলধন ডিপোজিট করুন"
                        >
                          <Coins className="w-3.5 h-3.5" />
                          <span>ডিপোজিট</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectPartner(p.id, 'details')}
                          className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold cursor-pointer shadow-xs flex items-center gap-1"
                          title="এই পার্টনারের মাসিক চাঁদা সরাসরি জমা বা পরিশোধ করুন"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>চাঁদা পরিশোধ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectPartner(p.id, 'certificates')}
                          className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-xs font-bold cursor-pointer border border-amber-200 flex items-center gap-1"
                          title="এই পার্টনারের অফিসিয়াল পার্টনার সনদপত্র দেখুন বা প্রিন্ট করুন"
                        >
                          <Award className="w-3.5 h-3.5 text-amber-600" />
                          <span>সনদপত্র</span>
                        </button>
                        <button
                          onClick={() => onSelectPartner(p.id, 'details')}
                          className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          প্রোফাইল
                        </button>
                        <button
                          onClick={() =>
                            onOpenProfileFinancialModal
                              ? onOpenProfileFinancialModal(p.id)
                              : onSelectPartner(p.id, 'financials')
                          }
                          className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          হিসাব ও রিপোর্ট
                        </button>
                        <button
                          onClick={() => onSelectPartner(p.id, 'permissions')}
                          className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          পারমিশন
                        </button>
                        <button
                          onClick={() => onSelectPartner(p.id, 'security')}
                          className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          সিকিউরিটি
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
