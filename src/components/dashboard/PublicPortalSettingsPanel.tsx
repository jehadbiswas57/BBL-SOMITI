import React, { useState, useEffect } from 'react';
import {
  Save,
  Upload,
  RotateCcw,
  Check,
  AlertCircle,
  Loader2,
  Building2,
  Globe,
  Calculator,
  ClipboardList,
  Youtube,
  Facebook,
  MessageCircle,
  Image as ImageIcon,
} from 'lucide-react';
import { Language } from '../../types/dashboard';
import {
  FieldRequirement,
  LoanCalcMethodOption,
  MembershipFormFieldsConfig,
  PublicPortalConfig,
} from '../../types/publicPortal';
import {
  DEFAULT_FORM_FIELDS_CONFIG,
  DEFAULT_LOAN_CALC_CONFIG,
  DEFAULT_PUBLIC_PORTAL_CONFIG,
  fetchPublicPortalConfig,
  getCachedPublicPortalConfig,
  savePublicPortalConfig,
  uploadBrandingLogoToStorage,
} from '../../services/publicPortalService';
import { compressImageFile } from '../../utils/imageCompressor';
import { validateSafeImageFile } from '../../utils/security';
import { auth } from '../../firebase';
import { CooperativeLogoMark } from '../common/CooperativeLogoMark';

interface PublicPortalSettingsPanelProps {
  lang: Language;
  onConfigUpdated?: (cfg: PublicPortalConfig) => void;
}

interface FieldMeta {
  key: keyof MembershipFormFieldsConfig;
  labelBn: string;
  labelEn: string;
}

const FIELD_GROUPS: Array<{ titleBn: string; titleEn: string; fields: FieldMeta[] }> = [
  {
    titleBn: 'ব্যক্তিগত তথ্য',
    titleEn: 'Personal Information',
    fields: [
      { key: 'fullNameEn', labelBn: 'ইংরেজি নাম', labelEn: 'Full Name (English)' },
      { key: 'fatherName', labelBn: 'পিতার নাম', labelEn: "Father's Name" },
      { key: 'motherName', labelBn: 'মাতার নাম', labelEn: "Mother's Name" },
      { key: 'dateOfBirth', labelBn: 'জন্ম তারিখ', labelEn: 'Date of Birth' },
      { key: 'nidNumber', labelBn: 'জাতীয় পরিচয়পত্র নম্বর (NID)', labelEn: 'NID Number' },
      { key: 'occupation', labelBn: 'পেশা', labelEn: 'Occupation' },
      { key: 'education', labelBn: 'শিক্ষাগত যোগ্যতা', labelEn: 'Education' },
      { key: 'whatsappNumber', labelBn: 'হোয়াটসঅ্যাপ নম্বর', labelEn: 'WhatsApp Number' },
      { key: 'email', labelBn: 'ইমেইল ঠিকানা', labelEn: 'Email Address' },
    ],
  },
  {
    titleBn: 'ঠিকানা সংক্রান্ত তথ্য',
    titleEn: 'Address Details',
    fields: [
      { key: 'presentAddress', labelBn: 'বর্তমান ঠিকানা', labelEn: 'Present Address' },
      { key: 'permanentAddress', labelBn: 'স্থায়ী ঠিকানা', labelEn: 'Permanent Address' },
      { key: 'village', labelBn: 'গ্রাম / এলাকা', labelEn: 'Village / Area' },
      { key: 'postOffice', labelBn: 'ডাকঘর', labelEn: 'Post Office' },
      { key: 'upazila', labelBn: 'উপজেলা / থানা', labelEn: 'Upazila / Thana' },
      { key: 'district', labelBn: 'জেলা', labelEn: 'District' },
    ],
  },
  {
    titleBn: 'নমিনির তথ্য',
    titleEn: 'Nominee Information',
    fields: [
      { key: 'nomineeName', labelBn: 'নমিনির নাম', labelEn: 'Nominee Name' },
      { key: 'nomineeRelation', labelBn: 'আবেদনকারীর সাথে সম্পর্ক', labelEn: 'Relationship' },
      { key: 'nomineeNid', labelBn: 'নমিনির NID নম্বর', labelEn: 'Nominee NID' },
      { key: 'nomineeMobile', labelBn: 'নমিনির মোবাইল নম্বর', labelEn: 'Nominee Mobile' },
      { key: 'nomineeAddress', labelBn: 'নমিনির ঠিকানা', labelEn: 'Nominee Address' },
    ],
  },
  {
    titleBn: 'ডকুমেন্ট আপলোড ও ঘোষণা',
    titleEn: 'Documents & Declaration',
    fields: [
      { key: 'applicantPhoto', labelBn: 'আবেদনকারীর ছবি', labelEn: 'Applicant Photo' },
      { key: 'nidFrontImage', labelBn: 'NID সামনের অংশ', labelEn: 'NID Front Side' },
      { key: 'nidBackImage', labelBn: 'NID পেছনের অংশ', labelEn: 'NID Back Side' },
      { key: 'nomineePhoto', labelBn: 'নমিনির ছবি', labelEn: 'Nominee Photo' },
      { key: 'nomineeNidImage', labelBn: 'নমিনির NID ছবি', labelEn: 'Nominee NID Copy' },
      { key: 'reasonForJoining', labelBn: 'সমিতিতে যোগদানের কারণ', labelEn: 'Reason for Joining' },
    ],
  },
];

export const PublicPortalSettingsPanel: React.FC<PublicPortalSettingsPanelProps> = ({
  lang,
  onConfigUpdated,
}) => {
  const isBn = lang === 'bn';
  const [config, setConfig] = useState<PublicPortalConfig>(() => getCachedPublicPortalConfig());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warn'; msg: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicPortalConfig()
      .then((fetched) => {
        if (active) setConfig(fetched);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateSafeImageFile(file);
    if (!check.valid) {
      setFeedback({
        type: 'error',
        msg: check.error || (isBn ? 'অবৈধ ছবি ফাইল।' : 'Invalid image file.'),
      });
      e.target.value = '';
      return;
    }

    setUploadingLogo(true);
    setFeedback(null);
    try {
      const storageUrl = await uploadBrandingLogoToStorage(file);
      if (storageUrl) {
        setConfig((prev) => ({ ...prev, logoUrl: storageUrl }));
        setFeedback({
          type: 'success',
          msg: isBn
            ? 'লোগো আপলোড হয়েছে। পরিবর্তন কার্যকর করতে "সংরক্ষণ করুন" বাটনে ক্লিক করুন।'
            : 'Logo uploaded. Click "Save Settings" to publish.',
        });
      } else {
        const compressed = await compressImageFile(file, 480, 480, 0.78);
        if (compressed && compressed.length <= 350000) {
          setConfig((prev) => ({ ...prev, logoUrl: compressed }));
          setFeedback({
            type: 'warn',
            msg: isBn
              ? 'ক্লাউড স্টোরেজের পরিবর্তে কম্প্রেসড লোগো প্রস্তুত হয়েছে। সংরক্ষণ করতে বাটনে ক্লিক করুন।'
              : 'Prepared compressed logo fallback. Click "Save Settings" to publish.',
          });
        } else {
          setFeedback({
            type: 'error',
            msg: isBn
              ? 'লোগোটি অনেক বড়। অনুগ্রহ করে ছোট PNG/WebP/JPG ছবি ব্যবহার করুন।'
              : 'Logo file is too large. Please use a smaller PNG/WebP/JPG image.',
          });
        }
      }
    } catch {
      setFeedback({
        type: 'error',
        msg: isBn ? 'লোগো আপলোড করা যায়নি।' : 'Failed to upload logo.',
      });
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleFieldReqChange = (key: keyof MembershipFormFieldsConfig, value: FieldRequirement) => {
    setConfig((prev) => ({
      ...prev,
      formConfig: {
        ...prev.formConfig,
        [key]: value,
      },
    }));
  };

  const toggleAllowedMethod = (method: LoanCalcMethodOption) => {
    setConfig((prev) => {
      const current = prev.loanCalcConfig.allowedMethods || ['FLAT', 'REDUCING'];
      const has = current.includes(method);
      let next: LoanCalcMethodOption[];
      if (has) {
        if (current.length <= 1) return prev; // Keep at least one enabled method
        next = current.filter((m) => m !== method);
      } else {
        next = [...current, method];
      }
      const nextDefault = next.includes(prev.loanCalcConfig.defaultMethod)
        ? prev.loanCalcConfig.defaultMethod
        : next[0];
      return {
        ...prev,
        loanCalcConfig: {
          ...prev.loanCalcConfig,
          allowedMethods: next,
          defaultMethod: nextDefault,
        },
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    const sanitizedMin = Math.max(1, Math.round(Number(config.loanCalcConfig.minDurationMonths) || 1));
    const sanitizedMax = Math.max(sanitizedMin, Math.round(Number(config.loanCalcConfig.maxDurationMonths) || 60));
    const sanitizedDefault = Math.min(
      sanitizedMax,
      Math.max(sanitizedMin, Math.round(Number(config.loanCalcConfig.defaultDurationMonths) || 12))
    );

    const payload: PublicPortalConfig = {
      ...config,
      loanCalcConfig: {
        ...config.loanCalcConfig,
        minDurationMonths: sanitizedMin,
        maxDurationMonths: sanitizedMax,
        defaultDurationMonths: sanitizedDefault,
      },
    };

    const res = await savePublicPortalConfig(payload);
    setSaving(false);

    if (res.ok) {
      setConfig(payload);
      onConfigUpdated?.(payload);
      if (!auth.currentUser) {
        setFeedback({
          type: 'warn',
          msg: isBn
            ? 'এই ডিভাইসে সংরক্ষিত হয়েছে। সকল ডিভাইসে আপডেট করতে Google Admin হিসেবে লগইন করুন।'
            : 'Saved locally on this device. Sign in with Google Admin to sync globally.',
        });
      } else {
        setFeedback({
          type: 'success',
          msg: isBn
            ? 'পাবলিক লগইন, আবেদন ফর্ম, ক্যালকুলেটর ও যোগাযোগের সেটিংস সফলভাবে সংরক্ষিত হয়েছে।'
            : 'Public login, application form, calculator, and contact settings saved to cloud.',
        });
      }
    } else {
      setFeedback({
        type: 'error',
        msg: res.error || (isBn ? 'সংরক্ষণে সমস্যা হয়েছে।' : 'Failed to save settings.'),
      });
    }
  };

  const handleResetDefaults = () => {
    setConfig((prev) => ({
      ...DEFAULT_PUBLIC_PORTAL_CONFIG,
      logoUrl: prev.logoUrl,
      youtubeUrl: prev.youtubeUrl,
      facebookUrl: prev.facebookUrl,
      imoUrl: prev.imoUrl,
      formConfig: { ...DEFAULT_FORM_FIELDS_CONFIG },
      loanCalcConfig: { ...DEFAULT_LOAN_CALC_CONFIG },
    }));
  };

  return (
    <div className="space-y-6 font-bengali">
      {/* Header Bar */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-[#073f1b] to-[#0f6b2c] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <h3 className="text-base font-extrabold flex items-center gap-2">
            <Globe className="w-5 h-5 text-amber-300" />
            <span>
              {isBn
                ? 'পাবলিক মোবাইল পোর্টাল কনফিগারেশন'
                : 'Public Mobile Portal Configuration'}
            </span>
          </h3>
          <p className="text-xs text-emerald-100 mt-1">
            {isBn
              ? 'লোগো, নাম ও স্লোগান, যোগাযোগের লিংক, নতুন সদস্য আবেদন ফর্ম এবং ঋণ ক্যালকুলেটরের নিয়মাবলি এখান থেকে নিয়ন্ত্রণ করুন।'
              : 'Control logo, organization name & tagline, support links, application fields, and loan calculator rules.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isBn ? 'ডিফল্ট রিসেট' : 'Reset Defaults'}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isBn ? 'সেটিংস সংরক্ষণ করুন' : 'Save Settings'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <Check className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-10 rounded-3xl bg-white border border-slate-200 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>{isBn ? 'পোর্টাল সেটিংস লোড হচ্ছে...' : 'Loading portal settings...'}</span>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Section 1: Brand & Logo */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
              <h4 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-700" />
                <span>{isBn ? 'প্রতিষ্ঠানের লোগো' : 'Organization Logo'}</span>
              </h4>

              <div className="flex flex-col sm:flex-row items-center gap-5">
                <div className="w-28 h-24 rounded-2xl border border-emerald-200 bg-emerald-50/40 flex items-center justify-center p-2 shrink-0">
                  <CooperativeLogoMark
                    logoUrl={config.logoUrl}
                    alt={config.englishName}
                    className="h-16"
                  />
                </div>
                <div className="space-y-2.5 flex-1">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isBn
                      ? 'লোগো আপলোড না থাকলে লগইন স্ক্রিনে অস্থায়ী সমবায় প্রতীক দেখানো হবে। PNG/WebP/JPG ব্যবহার করুন (আসল অনুপাত বজায় থাকবে)।'
                      : 'When no logo is uploaded, a clean temporary cooperative mark appears on the login screen. PNG/WebP/JPG supported.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors">
                      {uploadingLogo ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{isBn ? 'লোগো আপলোড' : 'Upload Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {config.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, logoUrl: '' }))}
                        className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                      >
                        {isBn ? 'লোগো রিসেট' : 'Reset to Placeholder'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-3.5">
              <h4 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-700" />
                <span>{isBn ? 'নাম ও স্লোগান (বাংলা ও ইংরেজি)' : 'Organization Name & Tagline'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isBn ? 'ইংরেজি নাম' : 'English Name'}
                  </label>
                  <input
                    type="text"
                    value={config.englishName}
                    onChange={(e) => setConfig((prev) => ({ ...prev, englishName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isBn ? 'বাংলা নাম' : 'Bangla Name'}
                  </label>
                  <input
                    type="text"
                    value={config.banglaName}
                    onChange={(e) => setConfig((prev) => ({ ...prev, banglaName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'স্লোগান (বাংলা)' : 'Tagline (Bangla)'}
                </label>
                <input
                  type="text"
                  value={config.taglineBn}
                  onChange={(e) => setConfig((prev) => ({ ...prev, taglineBn: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'স্লোগান (ইংরেজি)' : 'Tagline (English)'}
                </label>
                <input
                  type="text"
                  value={config.taglineEn}
                  onChange={(e) => setConfig((prev) => ({ ...prev, taglineEn: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Support & Contact Links */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-700" />
                <span>{isBn ? 'যোগাযোগ ও সহায়তা লিংক (শুধুমাত্র ৩টি চ্যানেল)' : 'Support & Contact Links'}</span>
              </h4>
              <span className="text-[11px] text-slate-500">
                {isBn
                  ? 'খালি রাখা চ্যানেলগুলো পাবলিক পেজে স্বয়ংক্রিয়ভাবে লুকানো থাকবে।'
                  : 'Empty links are automatically hidden from the public contact page.'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1">
                  <Youtube className="w-4 h-4 text-red-600" />
                  <span>{isBn ? 'YouTube চ্যানেল লিংক' : 'YouTube Channel URL'}</span>
                </label>
                <input
                  type="url"
                  value={config.youtubeUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, youtubeUrl: e.target.value }))}
                  placeholder="https://youtube.com/@..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1">
                  <Facebook className="w-4 h-4 text-blue-600" />
                  <span>{isBn ? 'Facebook পেজ লিংক' : 'Facebook Page URL'}</span>
                </label>
                <input
                  type="url"
                  value={config.facebookUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, facebookUrl: e.target.value }))}
                  placeholder="https://facebook.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1">
                  <MessageCircle className="w-4 h-4 text-sky-600" />
                  <span>{isBn ? 'IMO লিংক বা নম্বর' : 'IMO Contact Link or Number'}</span>
                </label>
                <input
                  type="text"
                  value={config.imoUrl}
                  onChange={(e) => setConfig((prev) => ({ ...prev, imoUrl: e.target.value }))}
                  placeholder="+8801XXXXXXXXX"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Loan Calculator Public Config */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-4">
            <h4 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-emerald-700" />
              <span>{isBn ? 'ঋণ কিস্তির ক্যালকুলেটর সেটিংস' : 'Public Loan Calculator Rules'}</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'ডিফল্ট মুনাফা/সুদের হার (%)' : 'Default Interest Rate (%)'}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={100}
                  value={config.loanCalcConfig.defaultInterestRate}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      loanCalcConfig: {
                        ...prev.loanCalcConfig,
                        defaultInterestRate: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'সুদের হারের ধরন' : 'Interest Rate Basis'}
                </label>
                <select
                  value={config.loanCalcConfig.defaultInterestType}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      loanCalcConfig: {
                        ...prev.loanCalcConfig,
                        defaultInterestType: e.target.value === 'MONTHLY' ? 'MONTHLY' : 'YEARLY',
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:border-emerald-600"
                >
                  <option value="YEARLY">{isBn ? 'বার্ষিক (%)' : 'Yearly (%)'}</option>
                  <option value="MONTHLY">{isBn ? 'মাসিক (%)' : 'Monthly (%)'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'ডিফল্ট মেয়াদ (মাস)' : 'Default Duration (Months)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={config.loanCalcConfig.defaultDurationMonths}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      loanCalcConfig: {
                        ...prev.loanCalcConfig,
                        defaultDurationMonths: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isBn ? 'সর্বনিম্ন মাস' : 'Min Months'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={config.loanCalcConfig.minDurationMonths}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        loanCalcConfig: {
                          ...prev.loanCalcConfig,
                          minDurationMonths: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isBn ? 'সর্বোচ্চ মাস' : 'Max Months'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={config.loanCalcConfig.maxDurationMonths}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        loanCalcConfig: {
                          ...prev.loanCalcConfig,
                          maxDurationMonths: Number(e.target.value),
                        },
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isBn ? 'অনুমোদিত হিসাব পদ্ধতি' : 'Allowed Calculation Methods'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {(['FLAT', 'REDUCING'] as LoanCalcMethodOption[]).map((m) => {
                    const checked = config.loanCalcConfig.allowedMethods.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => toggleAllowedMethod(m)}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {m === 'FLAT'
                          ? isBn
                            ? 'ফ্ল্যাট রেট (Flat Rate)'
                            : 'Flat Rate'
                          : isBn
                          ? 'কমতে থাকা ব্যালেন্স (Reducing EMI)'
                          : 'Reducing Balance EMI'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'অতিরিক্ত ফি ধরন' : 'Additional Charge Type'}
                </label>
                <select
                  value={config.loanCalcConfig.additionalFeeType}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      loanCalcConfig: {
                        ...prev.loanCalcConfig,
                        additionalFeeType: e.target.value === 'PERCENT' ? 'PERCENT' : 'FIXED',
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white focus:outline-none focus:border-emerald-600"
                >
                  <option value="FIXED">{isBn ? 'নির্দিষ্ট টাকা (৳)' : 'Fixed Amount (BDT)'}</option>
                  <option value="PERCENT">{isBn ? 'শতাংশ (%)' : 'Percentage (%)'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'ডিফল্ট অতিরিক্ত চার্জ' : 'Default Additional Charge'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={config.loanCalcConfig.defaultAdditionalFee}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      loanCalcConfig: {
                        ...prev.loanCalcConfig,
                        defaultAdditionalFee: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Membership Fee & Dynamic Form Field Controls */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs space-y-5">
            <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-emerald-700" />
                  <span>{isBn ? 'নতুন সদস্য আবেদন ফর্ম নিয়ন্ত্রণ' : 'New Member Application Form Control'}</span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? 'প্রতিটি ঘর বাধ্যতামূলক, ঐচ্ছিক অথবা লুকানো হিসেবে নির্ধারণ করুন।'
                    : 'Set each field as Required, Optional, or Hidden.'}
                </p>
              </div>

              <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-2xl px-3 py-2">
                <label className="text-xs font-bold text-emerald-900 whitespace-nowrap">
                  {isBn ? 'ভর্তি / সদস্য ফি (৳):' : 'Membership Fee (BDT):'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={config.membershipFee}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, membershipFee: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-24 px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-xs font-extrabold text-emerald-950 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="space-y-5">
              {FIELD_GROUPS.map((group) => (
                <div key={group.titleEn} className="space-y-2.5">
                  <h5 className="text-xs font-extrabold text-emerald-900 uppercase tracking-wide">
                    {isBn ? group.titleBn : group.titleEn}
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {group.fields.map((field) => {
                      const val = config.formConfig[field.key] || 'optional';
                      return (
                        <div
                          key={field.key}
                          className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {isBn ? field.labelBn : field.labelEn}
                          </span>
                          <select
                            value={val}
                            onChange={(e) =>
                              handleFieldReqChange(field.key, e.target.value as FieldRequirement)
                            }
                            className={`px-2 py-1 rounded-lg border text-[11px] font-bold bg-white focus:outline-none cursor-pointer ${
                              val === 'required'
                                ? 'border-emerald-400 text-emerald-800'
                                : val === 'hidden'
                                ? 'border-slate-300 text-slate-500'
                                : 'border-amber-300 text-amber-800'
                            }`}
                          >
                            <option value="required">{isBn ? 'আবশ্যক' : 'Required'}</option>
                            <option value="optional">{isBn ? 'ঐচ্ছিক' : 'Optional'}</option>
                            <option value="hidden">{isBn ? 'লুকানো' : 'Hidden'}</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
