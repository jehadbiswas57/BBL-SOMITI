import React, { useState, useMemo } from 'react';
import {
  PartnerRecord,
  PartnerVisibilityPermissions,
  PartnerPermissionAudit,
  DEFAULT_PARTNER_PERMISSIONS,
} from '../../../../types/partner';
import { Language } from '../../../../types';
import { partnerService } from '../../../../services/partnerService';
import {
  Shield,
  CheckCircle2,
  XCircle,
  AlertCircle,
  History,
  Check,
  Save,
  RotateCcw,
  Sliders,
  Filter,
} from 'lucide-react';
import { sanitizeAuthorityLabel } from '../../../../utils/authorityLabel';

interface PartnerPermissionsTabProps {
  lang: Language;
  partners: PartnerRecord[];
  selectedPartnerId: string | null;
  onRefresh: () => void;
}

export const PartnerPermissionsTab: React.FC<PartnerPermissionsTabProps> = ({
  lang,
  partners,
  selectedPartnerId,
  onRefresh,
}) => {
  const isBn = lang === 'bn';

  const [activePartnerId, setActivePartnerId] = useState<string>(
    selectedPartnerId || partners[0]?.id || ''
  );

  const currentPartner = useMemo(() => {
    return partners.find((p) => p.id === activePartnerId) || partners[0] || null;
  }, [partners, activePartnerId]);

  const [permDraft, setPermDraft] = useState<PartnerVisibilityPermissions>(() => {
    return currentPartner?.permissions
      ? { ...DEFAULT_PARTNER_PERMISSIONS, ...currentPartner.permissions }
      : { ...DEFAULT_PARTNER_PERMISSIONS };
  });

  const [adminNote, setAdminNote] = useState('');
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sync draft when switching partner
  const handleSelectPartner = (pId: string) => {
    setActivePartnerId(pId);
    const p = partners.find((item) => item.id === pId);
    if (p) {
      setPermDraft(p.permissions ? { ...DEFAULT_PARTNER_PERMISSIONS, ...p.permissions } : { ...DEFAULT_PARTNER_PERMISSIONS });
    }
    setSaveMessage(null);
  };

  const handleToggle = (key: keyof PartnerVisibilityPermissions) => {
    setPermDraft((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleGrantAll = () => {
    const allTrue: PartnerVisibilityPermissions = {} as any;
    for (const key of Object.keys(DEFAULT_PARTNER_PERMISSIONS)) {
      allTrue[key as keyof PartnerVisibilityPermissions] = true;
    }
    setPermDraft(allTrue);
  };

  const handleResetDefault = () => {
    setPermDraft({ ...DEFAULT_PARTNER_PERMISSIONS });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPartner) return;

    const res = partnerService.updatePartnerPermissions(
      currentPartner.id,
      permDraft,
      'সমিতি কর্তৃপক্ষ',
      adminNote || 'পার্টনার ভিউ পারমিশন হালনাগাদ'
    );

    if (res.success) {
      setSaveMessage({ type: 'success', text: res.message });
      setAdminNote('');
      onRefresh();
      setTimeout(() => setSaveMessage(null), 4000);
    } else {
      setSaveMessage({ type: 'error', text: res.message });
    }
  };

  const permissionItems: {
    key: keyof PartnerVisibilityPermissions;
    titleBn: string;
    category: 'MEMBERS' | 'SAVINGS' | 'LOANS' | 'BUSINESS' | 'FINANCIAL' | 'OPERATIONAL' | 'SENSITIVE';
    descBn: string;
  }[] = [
    // 1-4. Members
    { key: 'canViewMembersDirectory', titleBn: '১. সদস্য ব্যবস্থাপনা ও ডিরেক্টরি দর্শন (সকল পার্টনারের জন্য চালু)', category: 'MEMBERS', descBn: 'সমিতির সকল সদস্য, ঋণ ও মাসিক লাভ পর্যবেক্ষণ (শুধুমাত্র দেখার জন্য)' },
    { key: 'canViewMemberProfile', titleBn: '২. সদস্য প্রোফাইল দর্শন (Read-Only)', category: 'MEMBERS', descBn: 'সদস্যদের বিস্তারিত প্রোফাইল, সঞ্চয় ও ঋণ হিসাব পর্যবেক্ষণ' },
    { key: 'canRegisterMembers', titleBn: '৩. নতুন সদস্য নিবন্ধন (অফিস অনুমোদন সাপেক্ষে)', category: 'MEMBERS', descBn: 'এই পারমিশন দিলে পার্টনার নিজের আইডি থেকে নতুন সদস্য নিবন্ধন করতে পারবেন' },
    { key: 'canEditMembers', titleBn: '৪. সদস্য তথ্য সম্পাদনা / এডিট (অফিস অনুমোদন সাপেক্ষে)', category: 'MEMBERS', descBn: 'এটি চালু করলেই কেবল পার্টনার নিজের আইডি থেকে সদস্যের তথ্য এডিট করতে পারবেন (ডিফল্ট: বন্ধ)' },

    // 5-9. Savings & Collections
    { key: 'canCollectSavings', titleBn: '৫. সঞ্চয় আদায় ও পোস্টিং (Collect Savings)', category: 'SAVINGS', descBn: 'দৈনিক ও সাপ্তাহিক সঞ্চয় কিস্তি সংগ্রহ ও এন্ট্রি' },
    { key: 'canViewSavingsInfo', titleBn: '৬. সঞ্চয় হিস্টোরি ও তথ্য দর্শন (View Savings History)', category: 'SAVINGS', descBn: 'সদস্য সঞ্চয় খতিয়ান ও জমার বিবরণী প্রদর্শন' },
    { key: 'canViewAdmissionFee', titleBn: '৭. ভর্তি ফি হিসাব দর্শন (View Admission Fees)', category: 'SAVINGS', descBn: 'সদস্য ভর্তি ফি ও রেভিনিউ হিসাব দৃশ্যমানতা' },
    { key: 'canViewInsuranceFund', titleBn: '৮. ঝুঁকি তহবিল হিসাব দর্শন (View Insurance Fund)', category: 'SAVINGS', descBn: 'সমিতির সদস্য বীমা ও ঝুঁকি তহবিল ব্যালেন্স প্রদর্শন' },
    { key: 'canViewMemberTransactions', titleBn: '৯. সদস্য লেনদেন বিবরণী দর্শন (View Member Transactions)', category: 'SAVINGS', descBn: 'সকল পাসবুক ও ট্রানজাকশন লেজার পরিদর্শন' },

    // 10-12. Loans
    { key: 'canCollectLoanInstallments', titleBn: '১০. ঋণ কিস্তি আদায় (Collect Loan Installments)', category: 'LOANS', descBn: 'মাঠপর্যায়ে চলমান ঋণের কিস্তি সংগ্রহ ও পোস্টিং' },
    { key: 'canViewLoanDetails', titleBn: '১১. ঋণের বিস্তারিত তথ্য দর্শন (View Loan Information)', category: 'LOANS', descBn: 'বিতরণকৃত ঋণের শিডিউল ও বকেয়া মনিটরিং' },
    { key: 'canSubmitLoans', titleBn: '১২. ঋণ আবেদন জমা দেওয়া (Submit Loan Applications)', category: 'LOANS', descBn: 'সদস্যদের পক্ষে নতুন ঋণের আবেদন ড্রাফট ও সাবমিট' },

    // 13-14. Business & Projects
    { key: 'canViewBusinessReports', titleBn: '১৩. বাণিজ্যিক প্রকল্প রিপোর্ট দর্শন (View Business Reports)', category: 'BUSINESS', descBn: 'কৃষি, ডেইরি, হ্যাচারি ও বাণিজ্যিক প্রকল্পের প্রতিবেদন' },
    { key: 'canManageBusinessActivities', titleBn: '১৪. ব্যবসা পরিচালনা দায়িত্ব (Manage Business Activities)', category: 'BUSINESS', descBn: 'বরাদ্দকৃত ব্যবসা প্রকল্পের অপারেশন ও খরচ পরিচালনা' },

    // 15-18. Financial & Partner
    { key: 'canViewFinancialReports', titleBn: '১৫. সাধারণ আর্থিক বিবরণী দর্শন (View Financial Reports)', category: 'FINANCIAL', descBn: 'সমিতির ব্যালেন্স শিট, আয়-ব্যয় ও অডিট স্টেটমেন্ট' },
    { key: 'canViewPartnerFinancials', titleBn: '১৬. পার্টনার আর্থিক তথ্য দর্শন (View Partner Financial Info)', category: 'FINANCIAL', descBn: 'নিজস্ব ৪টি অ্যাকাউন্টের ব্যালেন্স ও লভ্যাংশ খতিয়ান' },
    { key: 'canSubmitDeposits', titleBn: '১৭. ডিপোজিট অনুরোধ জমা (Submit Deposit Requests)', category: 'FINANCIAL', descBn: 'অতিরিক্ত মূলধন বা জমার ভাউচার সাবমিট' },
    { key: 'canSubmitWithdrawals', titleBn: '১৮. মূলধন / মুনাফা উত্তোলন অনুরোধ (Submit Withdrawal Requests)', category: 'FINANCIAL', descBn: 'লভ্যাংশ বা মূলধন ফেরতের রিকোয়েস্ট প্রেরণ' },

    // 19-24. Operational, Delegated Partner Access & Sensitive
    { key: 'canManageStaff', titleBn: '১৯. কর্মকর্তা তদারকি (Manage Assigned Staff)', category: 'OPERATIONAL', descBn: 'দায়িত্বপ্রাপ্ত ফিল্ড অফিসারদের কাজ তদারকি' },
    { key: 'canPublishNotices', titleBn: '২০. নোটিশ জারি করার অনুমতি (Publish Notices)', category: 'OPERATIONAL', descBn: 'সমিতির নোটিশ বোর্ডে বার্তা ও ঘোষণা প্রকাশ' },
    { key: 'canAccessOperationalReports', titleBn: '২১. অপারেশনাল রিপোর্ট দর্শন (Access Operational Reports)', category: 'OPERATIONAL', descBn: 'সমিতির দৈনন্দিন ও ব্রাঞ্চ কার্যপদ্ধতি অ্যানালিটিক্স' },
    { key: 'canViewAllPartners', titleBn: '২২. সকল পার্টনার ব্যবস্থাপনা দর্শন (সকল পার্টনারের জন্য Read-Only)', category: 'FINANCIAL', descBn: 'সমিতির সকল পার্টনারের তথ্য, টোটাল ডিপোজিট, র‍্যাংকিং চার্ট ও শেয়ার % দেখার সুবিধা (এডিট করা যাবে না)' },
    { key: 'canEditAllPartners', titleBn: '২৩. পার্টনার তথ্য এডিট (নিরাপত্তার কারণে পার্টনার পোর্টালে লকড)', category: 'SENSITIVE', descBn: 'নিরাপত্তা নীতিমালা অনুযায়ী পার্টনার আইডি থেকে সকল পার্টনার ব্যবস্থাপনা শুধুমাত্র দেখা যাবে, এডিট কেবল মূল পরিচালনা প্যানেল থেকে হবে' },
    { key: 'canViewSensitivePersonalData', titleBn: '২৪. সংবেদনশীল ব্যক্তিগত ডেটা দর্শন (View Sensitive Personal Data)', category: 'SENSITIVE', descBn: 'সদস্য ও পার্টনারদের গোপনীয় এনআইডি, মোবাইল ও নমিনি তথ্য উন্মোচন' },
  ];

  if (!currentPartner) {
    return (
      <div className="p-12 bg-white rounded-3xl border border-dashed border-slate-300 text-center font-bengali">
        <Shield className="w-12 h-12 text-slate-300 mx-auto mb-2" />
        <h4 className="font-bold text-slate-700">কোনো পার্টনার পাওয়া যায়নি</h4>
      </div>
    );
  }

  const auditHistory: PartnerPermissionAudit[] = currentPartner.permissionAudits || (currentPartner as any).permissionAuditLog || [];

  return (
    <div className="space-y-5 font-bengali">
      {/* Top Header & Partner Selector */}
      <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-purple-700 font-bold uppercase tracking-wider block">
            GRANULAR ACCESS & VISIBILITY CONTROL
          </span>
          <h3 className="text-lg font-black text-slate-900 mt-0.5">
            পার্টনার {permissionItems.length}টি দৃশ্যমানতা ও অ্যাক্সেস পারমিশন ম্যাট্রিক্স
          </h3>
          <p className="text-xs text-slate-500 font-sans mt-0.5">
            প্রতিটি পার্টনারের পোর্টালে কোন কোন মেনু, পৃষ্ঠা ও আর্থিক তথ্য প্রদর্শিত হবে তা এখান থেকে নিয়ন্ত্রণ করতে পারবেন।
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-slate-600 shrink-0">পার্টনার:</label>
          <select
            value={currentPartner.id}
            onChange={(e) => handleSelectPartner(e.target.value)}
            className="p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 cursor-pointer font-sans"
          >
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} — {p.partnerName} ({p.designation || 'পার্টনার'})
              </option>
            ))}
          </select>
        </div>
      </div>

      {saveMessage && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 font-sans ${
            saveMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          {saveMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{saveMessage.text}</span>
        </div>
      )}

      {/* Permissions Matrix Grid */}
      <form onSubmit={handleSave} className="space-y-4">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-700">
              নির্বাচিত পার্টনার:{' '}
              <strong className="text-blue-700 font-black">{currentPartner.partnerName}</strong> ({currentPartner.id})
            </span>
          </div>

          <div className="flex items-center gap-2 font-sans">
            <button
              type="button"
              onClick={handleGrantAll}
              className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              ✓ সবগুলো প্রদান (Grant All)
            </button>
            <button
              type="button"
              onClick={handleResetDefault}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
            >
              ↺ ডিফল্ট পারমিশন
            </button>
          </div>
        </div>

        {/* The 20 Permissions in Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {permissionItems.map((item) => {
            const isGranted = Boolean(permDraft[item.key]);
            const isSensitive = item.category === 'SENSITIVE';

            return (
              <div
                key={item.key}
                onClick={() => handleToggle(item.key)}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 select-none ${
                  isGranted
                    ? isSensitive
                      ? 'bg-amber-50/70 border-amber-300 text-slate-900'
                      : 'bg-blue-50/60 border-blue-300 text-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-300 text-slate-500'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs font-bengali block">{item.titleBn}</span>
                    {isSensitive && (
                      <span className="text-xs font-mono px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 font-bold">
                        সংবেদনশীল
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-sans">{item.descBn}</p>
                </div>

                <div
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 font-bold transition-all ${
                    isGranted ? 'bg-blue-700 text-white shadow-xs' : 'bg-slate-200 text-slate-400'
                  }`}
                >
                  {isGranted ? <Check className="w-3.5 h-3.5" /> : null}
                </div>
              </div>
            );
          })}
        </div>

        {/* Note / Reason & Save Button */}
        <div className="p-4 bg-white rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 max-w-lg">
            <input
              type="text"
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="পারমিশন পরিবর্তনের কারণ (ঐচ্ছিক - অডিট লগে যুক্ত হবে)..."
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-sans"
            />
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-md transition-all self-end sm:self-center"
          >
            <Save className="w-4 h-4" />
            <span>পারমিশন পরিবর্তন সংরক্ষণ করুন</span>
          </button>
        </div>
      </form>

      {/* Permission Audit Log Table */}
      <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-3 font-sans">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 font-bengali">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-purple-700" />
            <h4 className="font-bold text-sm text-slate-900">
              পারমিশন পরিবর্তনের অডিট লগ ({auditHistory.length})
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-400">পার্টনার: {currentPartner.id}</span>
        </div>

        {auditHistory.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4 font-bengali">
            এই অংশীদারের পারমিশন পরিবর্তনের কোনো অতীত লগ পাওয়া যায়নি।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
                <tr>
                  <th className="p-2.5">তারিখ ও সময়</th>
                  <th className="p-2.5">পারমিশন কি (Key)</th>
                  <th className="p-2.5">পূর্বের মান</th>
                  <th className="p-2.5">নতুন মান</th>
                  <th className="p-2.5 font-bengali">মন্তব্য / কারণ</th>
                  <th className="p-2.5">কর্মকর্তা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {auditHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="p-2.5 text-slate-500 text-xs">
                      {new Date(item.timestamp).toLocaleString()}
                    </td>
                    <td className="p-2.5 font-bold text-slate-800">{item.permissionKey}</td>
                    <td className="p-2.5">
                      <span className={`px-1.5 py-0.2 rounded text-xs ${item.oldValue ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                        {String(item.oldValue)}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <span className={`px-1.5 py-0.2 rounded text-xs font-bold ${item.newValue ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                        {String(item.newValue)}
                      </span>
                    </td>
                    <td className="p-2.5 text-slate-700 font-sans font-bengali">{sanitizeAuthorityLabel(item.note, 'পারমিশন আপডেট')}</td>
                    <td className="p-2.5 text-blue-700 font-bold">{sanitizeAuthorityLabel(item.adminId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
