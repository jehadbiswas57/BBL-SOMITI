import React, { useState, useEffect } from 'react';
import {
  Settings,
  Upload,
  RotateCcw,
  Check,
  Palette,
  Calculator,
  Percent,
  Hash,
  Shield,
  Save,
  Building,
  Phone,
  Mail,
  MapPin,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertCircle,
  Facebook,
  Play,
  Clock,
  Sparkles,
  X,
  Send,
  MessageCircle,
  Info,
  BookOpen,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  FileText,
  Search,
  Scale,
  Loader2,
  UserCheck,
  Globe,
} from 'lucide-react';
import { AboutPillar, BrandingSettings, FinancialFormulaConfig, Language } from '../../types/dashboard';
import { constitutionService, MAX_CONSTITUTION_TEXT_LENGTH } from '../../services/constitutionService';
import {
  DEFAULT_ABOUT_PILLARS,
  DEFAULT_BRANDING,
  DEFAULT_RULES_BN,
  DEFAULT_RULES_EN,
} from '../../data/defaultSettings';
import {
  getAdminUserId,
  verifyAdminPasswordOnly,
  updateAdminCredentials,
  validateSafeImageFile,
  sanitizeSafeUrl,
} from '../../utils/security';
import { compressImageFile } from '../../utils/imageCompressor';
import { ModalPortal } from '../common/ModalPortal';
import { PortalUsageSettingsTab } from './PortalUsageSettingsTab';
import { PublicPortalSettingsPanel } from './PublicPortalSettingsPanel';
import { MembershipApplicationsReviewPanel } from './MembershipApplicationsReviewPanel';

interface SettingsViewProps {
  branding: BrandingSettings;
  formulaConfig: FinancialFormulaConfig;
  onSaveBranding: (updated: BrandingSettings) => void;
  onSaveFormulaConfig: (updated: FinancialFormulaConfig) => void;
  lang: Language;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  branding,
  formulaConfig,
  onSaveBranding,
  onSaveFormulaConfig,
  lang,
}) => {
  const isBn = lang === 'bn';

  const [activeTab, setActiveTab] = useState<'public_portal' | 'member_apps' | 'public_branding' | 'about_rules' | 'constitution' | 'branding' | 'rates' | 'formulas' | 'ids' | 'usage_limits' | 'security'>('public_portal');
  const [formData, setFormData] = useState<BrandingSettings>({ ...branding });
  const [formConfig, setFormConfig] = useState<FinancialFormulaConfig>({ ...formulaConfig });
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [draftMessage, setDraftMessage] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);

  // Somiti Constitution (Admin-only upload & editor; portals query via AI only)
  const [constitutionTitle, setConstitutionTitle] = useState<string>(() => constitutionService.getConstitution()?.title || 'সমিতির সংবিধান ও বিধিমালা');
  const [constitutionText, setConstitutionText] = useState<string>(() => constitutionService.getConstitution()?.contentText || '');
  const [constitutionFileName, setConstitutionFileName] = useState<string>(() => constitutionService.getConstitution()?.fileName || '');
  const [constitutionFileType, setConstitutionFileType] = useState<string>(() => constitutionService.getConstitution()?.fileType || '');
  const [constitutionUpdatedAt, setConstitutionUpdatedAt] = useState<string>(() => constitutionService.getConstitution()?.updatedAt || '');
  const [constitutionExtracting, setConstitutionExtracting] = useState(false);
  const [constitutionSaving, setConstitutionSaving] = useState(false);
  const [constitutionFeedback, setConstitutionFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [constitutionSearch, setConstitutionSearch] = useState('');
  const [confirmClearConstitution, setConfirmClearConstitution] = useState(false);
  const constitutionTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const constitutionFileInputRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncConstitutionFromStore = () => {
      const rec = constitutionService.getConstitution();
      setConstitutionTitle(rec?.title || 'সমিতির সংবিধান ও বিধিমালা');
      setConstitutionText(rec?.contentText || '');
      setConstitutionFileName(rec?.fileName || '');
      setConstitutionFileType(rec?.fileType || '');
      setConstitutionUpdatedAt(rec?.updatedAt || '');
    };
    window.addEventListener('bbl_cloud_sync_updated', syncConstitutionFromStore);
    return () => window.removeEventListener('bbl_cloud_sync_updated', syncConstitutionFromStore);
  }, []);

  useEffect(() => {
    setFormData({ ...branding });
  }, [branding]);

  useEffect(() => {
    setFormConfig({ ...formulaConfig });
  }, [formulaConfig]);

  // Security Credentials State (Zero plaintext password stored in memory/storage)
  const [adminUserId, setAdminUserId] = useState<string>(() => getAdminUserId());
  const [currentAdminPassword, setCurrentAdminPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const sanitizeBrandingForSave = (input: BrandingSettings): BrandingSettings => ({
    ...input,
    facebookUrl: input.facebookUrl ? sanitizeSafeUrl(input.facebookUrl, '') : '',
    youtubeUrl: input.youtubeUrl ? sanitizeSafeUrl(input.youtubeUrl, '') : '',
    imoUrl: input.imoUrl ? (input.imoUrl.startsWith('http') ? sanitizeSafeUrl(input.imoUrl, '') : input.imoUrl.replace(/[<>"'()]/g, '')) : '',
  });

  const handleBannerIllustrationUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const check = validateSafeImageFile(file);
      if (!check.valid) {
        setDraftMessage(check.error || 'অবৈধ ইমেজ ফাইল।');
        e.target.value = '';
        return;
      }
      try {
        const compressed = await compressImageFile(file, 960, 720, 0.65);
        if (compressed) {
          setFormData((prev) => ({ ...prev, bannerIllustrationUrl: compressed }));
          return;
        }
      } catch {
        // Fallback below
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFormData((prev) => ({ ...prev, bannerIllustrationUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveDraft = () => {
    try {
      const cleanData = sanitizeBrandingForSave(formData);
      localStorage.setItem('bbl_branding_draft', JSON.stringify(cleanData));
      setDraftMessage('ড্রাফট সফলভাবে কম্পিউটারে সংরক্ষিত হয়েছে।');
      setTimeout(() => setDraftMessage(null), 3000);
    } catch {
      setDraftMessage('ড্রাফট সংরক্ষণ ব্যর্থ হয়েছে।');
    }
  };

  const handlePublish = () => {
    const cleanData = sanitizeBrandingForSave(formData);
    setFormData(cleanData);
    onSaveBranding(cleanData);
    onSaveFormulaConfig(formConfig);
    try {
      localStorage.setItem('bbl_branding_draft', JSON.stringify(cleanData));
    } catch {}
    setSaveSuccess(true);
    setDraftMessage('অভিনন্দন! নতুন ব্র্যান্ডিং সফলভাবে ওয়েবসাইটে প্রকাশিত হয়েছে।');
    setTimeout(() => {
      setSaveSuccess(false);
      setDraftMessage(null);
    }, 3500);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const check = validateSafeImageFile(file);
      if (!check.valid) {
        setDraftMessage(check.error || 'অবৈধ ইমেজ ফাইল।');
        e.target.value = '';
        return;
      }
      try {
        const compressed = await compressImageFile(file, 480, 480, 0.72);
        if (compressed) {
          setFormData((prev) => ({ ...prev, logoUrl: compressed }));
          return;
        }
      } catch {
        // Fallback below
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFormData((prev) => ({ ...prev, logoUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const check = validateSafeImageFile(file);
      if (!check.valid) {
        setDraftMessage(check.error || 'অবৈধ ইমেজ ফাইল।');
        e.target.value = '';
        return;
      }
      try {
        const compressed = await compressImageFile(file, 960, 720, 0.65);
        if (compressed) {
          setFormData((prev) => ({ ...prev, bannerUrl: compressed }));
          return;
        }
      } catch {
        // Fallback below
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFormData((prev) => ({ ...prev, bannerUrl: reader.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveAll = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanData = sanitizeBrandingForSave(formData);
    setFormData(cleanData);
    onSaveBranding(cleanData);
    onSaveFormulaConfig(formConfig);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight font-display">
            {isBn ? 'সিস্টেম কনফিগারেশন সেটিংস (System Settings)' : 'Society System Configuration'}
          </h2>
          <p className="text-xs text-slate-500 font-bengali">
            {isBn
              ? 'কোড পরিবর্তন ছাড়াই ব্র্যান্ডিং, লোগো, রং, সুদের হার ও আর্থিক সূত্র কনফিগার করার সম্পূর্ণ নিয়ন্ত্রণ'
              : 'Zero-code runtime management of branding, logos, colors, fees, interest rates, and financial formulas'}
          </p>
        </div>

        <button
          onClick={handleSaveAll}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-md shadow-emerald-700/20 transition-all cursor-pointer font-bengali self-start sm:self-auto"
        >
          {saveSuccess ? (
            <>
              <Check className="w-4 h-4 text-emerald-300" />
              <span>{isBn ? 'সংরক্ষিত হয়েছে!' : 'Saved Successfully!'}</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>{isBn ? 'সমস্ত পরিবর্তন সংরক্ষণ করুন' : 'Save All Changes'}</span>
            </>
          )}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-xs font-semibold font-bengali">
        <button
          onClick={() => setActiveTab('public_portal')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'public_portal'
              ? 'bg-[#0b5c25] text-white border-[#0b5c25] shadow-xs'
              : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>{isBn ? 'মোবাইল লগইন ও পোর্টাল সেটিংস' : 'Mobile Login & Portal'}</span>
        </button>

        <button
          onClick={() => setActiveTab('member_apps')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'member_apps'
              ? 'bg-[#073f1b] text-white border-[#073f1b] shadow-xs'
              : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>{isBn ? 'নতুন সদস্য আবেদনসমূহ' : 'Member Applications'}</span>
        </button>

        <button
          onClick={() => setActiveTab('public_branding')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'public_branding'
              ? 'bg-[#007A4D] text-white border-[#007A4D] shadow-xs'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Sparkles className="w-4 h-4 text-emerald-300" />
          <span>{isBn ? 'পাবলিক ওয়েবসাইট ও ব্যানার' : 'Public Banner & Login'}</span>
        </button>

        <button
          onClick={() => setActiveTab('about_rules')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'about_rules'
              ? 'bg-emerald-800 text-white border-emerald-800 shadow-xs'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>{isBn ? 'পরিচিতি ও নীতিমালা' : 'About & Rules'}</span>
        </button>

        <button
          onClick={() => setActiveTab('constitution')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'constitution'
              ? 'bg-indigo-900 text-white border-indigo-900 shadow-xs'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Scale className="w-4 h-4" />
          <span>{isBn ? 'সমিতির সংবিধান (PDF/Word ও AI)' : 'Constitution (PDF/Word & AI)'}</span>
        </button>

        <button
          onClick={() => setActiveTab('branding')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'branding'
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Building className="w-4 h-4" />
          <span>{isBn ? 'ব্র্যান্ডিং ও পরিচিতি' : 'Branding & Identity'}</span>
        </button>

        <button
          onClick={() => setActiveTab('rates')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'rates'
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Percent className="w-4 h-4" />
          <span>{isBn ? 'ফি ও মুনাফার হার' : 'Fees & Rates'}</span>
        </button>

        <button
          onClick={() => setActiveTab('formulas')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'formulas'
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Calculator className="w-4 h-4" />
          <span>{isBn ? 'ক্যাশ ফর্মুলা পলিসি' : 'Cash Formula Policy'}</span>
        </button>

        <button
          onClick={() => setActiveTab('ids')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'ids'
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Hash className="w-4 h-4" />
          <span>{isBn ? 'আইডি প্রিফিক্স ও সিকোয়েন্স' : 'ID Prefixes'}</span>
        </button>

        <button
          onClick={() => setActiveTab('usage_limits')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'usage_limits'
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{isBn ? 'ব্যবহার লিমিট ও কোটা' : 'Usage Limits & Quota'}</span>
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`px-4 py-2 rounded-xl border transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'security'
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span>{isBn ? 'নিরাপত্তা ও পাসওয়ার্ড' : 'Security & Password'}</span>
        </button>
      </div>

      {draftMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-between font-bengali">
          <span>{draftMessage}</span>
          <button onClick={() => setDraftMessage(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ========================================================
          TAB 0: PUBLIC WEBSITE & LOGIN BRANDING SETTINGS (Dedicated User Request)
          ======================================================== */}
      {activeTab === 'public_branding' && (
        <div className="space-y-6">
          {/* Top Control Bar: Live Preview, Save Draft & Publish */}
          <div className="p-5 rounded-3xl bg-gradient-to-r from-emerald-900 to-teal-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm font-bengali">
            <div>
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-400" />
                <span>পাবলিক ওয়েবসাইট ও লগইন ব্যানার ম্যানেজমেন্ট</span>
              </h3>
              <p className="text-xs text-emerald-200 mt-1">
                এখানে করা পরিবর্তনগুলো আপনার অ্যাপের মূল প্রবেশদ্বার ও লগইন ব্যানারে লাইভ প্রকাশিত হবে।
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPreviewModal(true)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>প্রিভিউ দেখুন</span>
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ড্রাফট সংরক্ষণ</span>
              </button>
              <button
                type="button"
                onClick={handlePublish}
                className="px-5 py-2 rounded-xl bg-[#007A4D] hover:bg-[#006640] text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-700/30 cursor-pointer transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>প্রকাশ করুন (Publish)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Headlines, Slogan & Copywriting */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <Building className="w-4 h-4 text-emerald-700" />
                <span>ব্যানার শিরোনাম, স্লোগান ও প্রচারমূলক বার্তা</span>
              </h4>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  মূল ব্যানার শিরোনাম (Headline) *
                </label>
                <input
                  type="text"
                  value={formData.bannerTitle ?? 'নিরাপদ সঞ্চয়, সমৃদ্ধ ভবিষ্যৎ'}
                  onChange={(e) => setFormData({ ...formData, bannerTitle: e.target.value })}
                  placeholder="যেমন: নিরাপদ সঞ্চয়, সমৃদ্ধ ভবিষ্যৎ"
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  উপ-শিরোনাম / স্লোগান (Tagline) *
                </label>
                <input
                  type="text"
                  value={formData.bannerSubtitle ?? 'সহযোগিতায় সমৃদ্ধি'}
                  onChange={(e) => setFormData({ ...formData, bannerSubtitle: e.target.value })}
                  placeholder="যেমন: সহযোগিতায় সমৃদ্ধি"
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  প্রচারমূলক পূর্ণ বিবরণ (Promotional Text)
                </label>
                <textarea
                  rows={3}
                  value={formData.bannerPromoText ?? 'BBL SOMITI -এর সাথে আজই শুরু করুন আপনার আর্থিক নিরাপত্তার যাত্রা।'}
                  onChange={(e) => setFormData({ ...formData, bannerPromoText: e.target.value })}
                  placeholder="ব্যানারের প্রধান পরিচিতিমূলক বার্তা লিখুন"
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-emerald-600 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  কোণার ব্যাজ লেখা (Corner Leaf Badge Text)
                </label>
                <input
                  type="text"
                  value={formData.bannerBadgeText ?? 'একসাথে চলি, সমৃদ্ধির পথে'}
                  onChange={(e) => setFormData({ ...formData, bannerBadgeText: e.target.value })}
                  placeholder="যেমন: একসাথে চলি, সমৃদ্ধির পথে"
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-bold text-emerald-800 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            {/* 2. Visual Artwork & Image Asset */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-teal-700" />
                <span>ব্যানার ছবি ও ভিজ্যুয়াল আর্টওয়ার্ক</span>
              </h4>

              {/* Current Preview */}
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 h-44 flex items-center justify-center">
                <img
                  src={formData.bannerIllustrationUrl || '/assets/aistudio/5a82fa2f-e4d8-4897-9ea7-a237fc18141d_d7fba7cb.png'}
                  alt="Banner Art Preview"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
                <span className="absolute bottom-2.5 left-3 text-xs text-white font-bold bg-black/40 px-2.5 py-1 rounded-lg backdrop-blur-xs">
                  বর্তমান আর্টওয়ার্ক প্রিভিউ
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <label className="cursor-pointer py-2 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs flex items-center gap-1.5 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>নতুন ব্যানার ছবি আপলোড করুন</span>
                  <input type="file" accept="image/*" onChange={handleBannerIllustrationUpload} className="hidden" />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      bannerIllustrationUrl: '/assets/aistudio/5a82fa2f-e4d8-4897-9ea7-a237fc18141d_d7fba7cb.png',
                    }))
                  }
                  className="py-2 px-3 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs transition-colors"
                >
                  ডিফল্ট রেফারেন্স ছবি প্রয়োগ করুন
                </button>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                * পরামর্শ: আপলোড করা ছবি কম্পিউটার ও মোবাইল উভয় ডিভাইসে রেসপনসিভভাবে প্রদর্শিত হবে।
              </p>
            </div>

            {/* 3. Transition & Display Controls */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-700" />
                <span>ব্যানার প্রদর্শন ও অটো-লগইন ট্রানজিশন সেটিংস</span>
              </h4>

              <div className="space-y-3 text-xs">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.showIntroBanner ?? true}
                    onChange={(e) => setFormData({ ...formData, showIntroBanner: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 mt-0.5"
                  />
                  <div>
                    <span className="font-bold text-slate-800 block">
                      প্রথমে ব্যানার স্ক্রিন প্রদর্শন করুন (Enable Intro Banner)
                    </span>
                    <span className="text-slate-500 text-xs">
                      অ্যাপ বা ওয়েবসাইট ভিজিট করলে প্রথমে ব্যানার অংশটি পূর্ণ স্ক্রিনে সুন্দরভাবে দেখাবে।
                    </span>
                  </div>
                </label>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      অটো-লগইনে যাওয়ার টাইমার (সেকেন্ড)
                    </span>
                    <span className="font-mono font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded text-xs">
                      {formData.introBannerTimerSeconds ?? 0} সেকেন্ড
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={15}
                    step={1}
                    value={formData.introBannerTimerSeconds ?? 0}
                    onChange={(e) =>
                      setFormData({ ...formData, introBannerTimerSeconds: Number(e.target.value) })
                    }
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                  <span className="text-xs text-slate-400 block">
                    (০ নির্ধারণ করলে স্বয়ংক্রিয়ভাবে যাবে না; ব্যবহারকারী 'লগইন করুন' বাটনে ক্লিক করলে তবেই যাবে।)
                  </span>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.introBannerAllowSkip ?? true}
                    onChange={(e) => setFormData({ ...formData, introBannerAllowSkip: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 mt-0.5"
                  />
                  <div>
                    <span className="font-bold text-slate-800 block">
                      স্কিপ (Skip) বাটন রাখুন
                    </span>
                    <span className="text-slate-500 text-xs">
                      ব্যবহারকারী চাইলে টাইমার শেষ হওয়ার আগেই এক ক্লিকে সরাসরি লগইনে প্রবেশ করতে পারবেন।
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* 4. Social & Contact Information (Facebook, YouTube, WhatsApp, Imo) */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <Phone className="w-4 h-4 text-purple-700" />
                <span>সোশ্যাল মিডিয়া ও যোগাযোগের লিংক (লগইন ও ব্যানার)</span>
              </h4>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Facebook className="w-3.5 h-3.5 text-blue-600" />
                    <span>Facebook পেজ লিংক</span>
                  </label>
                  <input
                    type="url"
                    value={formData.facebookUrl ?? ''}
                    onChange={(e) => setFormData({ ...formData, facebookUrl: e.target.value })}
                    placeholder="https://facebook.com/your-somiti"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5 text-red-600 fill-current" />
                    <span>YouTube চ্যানেল লিংক</span>
                  </label>
                  <input
                    type="url"
                    value={formData.youtubeUrl ?? ''}
                    onChange={(e) => setFormData({ ...formData, youtubeUrl: e.target.value })}
                    placeholder="https://youtube.com/@your-somiti"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WhatsApp নম্বর / লিংক</span>
                  </label>
                  <input
                    type="text"
                    value={formData.whatsappNumber ?? ''}
                    onChange={(e) => setFormData({ ...formData, whatsappNumber: e.target.value })}
                    placeholder="+8801711000000"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-sky-600" />
                    <span>Imo (ইমু) লিংক বা আইডি</span>
                  </label>
                  <input
                    type="text"
                    value={formData.imoUrl ?? ''}
                    onChange={(e) => setFormData({ ...formData, imoUrl: e.target.value })}
                    placeholder="https://imo.im অথবা ইমু লিংক"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono text-slate-800 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>
            </div>

            {/* 5. Login Page Logo & All Editable Texts */}
            <div className="lg:col-span-2 p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 font-bengali">
              <h4 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>লগইন পেজের লোগো, সমিতির নাম ও সম্পূর্ণ লেখা সম্পাদনা</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-2xl bg-white border border-slate-300 flex items-center justify-center overflow-hidden p-1 shrink-0">
                    {formData.logoUrl ? (
                      <img src={formData.logoUrl} alt="Somiti Logo" className="w-full h-full object-contain" />
                    ) : (
                      <span className="text-xs font-bold text-emerald-800 text-center">Default Logo</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-800 block">অফিসিয়াল সমিতি লোগো</span>
                    <div className="flex flex-wrap gap-1.5">
                      <label className="cursor-pointer py-1 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1">
                        <Upload className="w-3 h-3" />
                        <span>আপলোড</span>
                        <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                      </label>
                      {formData.logoUrl && (
                        <button
                          type="button"
                          onClick={() => setFormData((p) => ({ ...p, logoUrl: null }))}
                          className="py-1 px-2.5 rounded-lg border border-slate-300 text-slate-600 text-xs font-bold hover:bg-slate-200 cursor-pointer"
                        >
                          রিসেট
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">সমিতির বাংলা নাম</label>
                  <input
                    type="text"
                    value={formData.banglaName}
                    onChange={(e) => setFormData({ ...formData, banglaName: e.target.value.replace(/\s*লিঃ\.?/g, '') })}
                    placeholder="বহুমুখী সমবায় সমিতি"
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">সমিতির ইংরেজি নাম</label>
                  <input
                    type="text"
                    value={formData.englishName}
                    onChange={(e) => setFormData({ ...formData, englishName: e.target.value })}
                    placeholder="BBL SOMITI"
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 font-display bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লগইন কার্ড শিরোনাম (Greeting Title)</label>
                  <input
                    type="text"
                    value={formData.loginGreetingTitle ?? 'স্বাগতম!'}
                    onChange={(e) => setFormData({ ...formData, loginGreetingTitle: e.target.value })}
                    placeholder="স্বাগতম!"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">উপরের ব্যাজ লেখা (Portal Badge)</label>
                  <input
                    type="text"
                    value={formData.loginBadgeText ?? 'নিরাপদ পোর্টাল লগইন'}
                    onChange={(e) => setFormData({ ...formData, loginBadgeText: e.target.value })}
                    placeholder="নিরাপদ পোর্টাল লগইন"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-emerald-800"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">লগইন উপ-শিরোনাম / নির্দেশনা (Subtitle)</label>
                  <input
                    type="text"
                    value={formData.loginGreetingSubtitle ?? 'সদস্য ও পার্টনার — সবার জন্য এক পোর্টাল। আপনার ইউজার আইডি, মোবাইল বা ইমেইল দিয়ে লগইন করুন'}
                    onChange={(e) => setFormData({ ...formData, loginGreetingSubtitle: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-800"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">নিচের নিরাপত্তা বার্তা (Footer Security Note)</label>
                  <input
                    type="text"
                    value={formData.loginFooterNote ?? 'সকল পোর্টাল পাসওয়ার্ড-সুরক্ষিত'}
                    onChange={(e) => setFormData({ ...formData, loginFooterNote: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-800"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Save Bar */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 font-bengali">
            <span className="text-xs text-slate-500">
              * সেটিংস 'প্রকাশ করুন' বাটনে ক্লিক করলেই অবিলম্বে সকল ব্যবহারকারীর জন্য কার্যকর হবে।
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 cursor-pointer"
              >
                ড্রাফট সংরক্ষণ
              </button>
              <button
                type="button"
                onClick={handlePublish}
                className="px-5 py-2 rounded-xl bg-[#007A4D] hover:bg-[#006640] text-white font-bold text-xs shadow-md shadow-emerald-700/20 cursor-pointer"
              >
                প্রকাশ করুন (Publish)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: LIVE PREVIEW MODAL */}
      {showPreviewModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-6 bg-slate-950/80 backdrop-blur-sm overflow-y-auto font-bengali">
            <div className="relative w-full max-w-4xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-2 sm:my-4 max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between p-4 bg-slate-900 text-white shrink-0">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-sm">লাইভ প্রিভিউ — ব্যানার ও লগইন ইন্টারফেস</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto bg-slate-100 space-y-6">
              <div className="text-center text-xs text-slate-500 font-bold">
                (১) ব্যানার স্ক্রিনের প্রিভিউ:
              </div>
              <div className="rounded-3xl overflow-hidden border border-slate-300 shadow-sm bg-white p-4">
                <div className="max-w-md mx-auto text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-700 text-white font-bold flex items-center justify-center mx-auto">
                    {formData.logoUrl ? <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-contain" /> : 'BBL'}
                  </div>
                  <h3 className="text-xl font-black text-[#005B5C]">{formData.bannerTitle}</h3>
                  <p className="text-xs text-slate-600">{formData.bannerPromoText}</p>
                  <img
                    src={formData.bannerIllustrationUrl || '/assets/aistudio/5a82fa2f-e4d8-4897-9ea7-a237fc18141d_d7fba7cb.png'}
                    alt="Illustration"
                    className="w-full h-36 object-cover rounded-2xl"
                  />
                  <div className="pt-2">
                    <span className="inline-block bg-[#007A4D] text-white px-5 py-2 rounded-xl text-xs font-bold">
                      লগইন করুন ➔
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3 bg-white border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-xs"
              >
                প্রিভিউ বন্ধ করুন
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ========================================================
          TAB 0B: EDITABLE ABOUT US & RULES / POLICIES
          ======================================================== */}
      {activeTab === 'about_rules' && (() => {
        const pillars: AboutPillar[] =
          formData.aboutPillars && formData.aboutPillars.length > 0
            ? formData.aboutPillars
            : DEFAULT_ABOUT_PILLARS;
        const rulesBn: string[] =
          formData.rulesListBn && formData.rulesListBn.length > 0
            ? formData.rulesListBn
            : DEFAULT_RULES_BN;
        const rulesEn: string[] =
          formData.rulesListEn && formData.rulesListEn.length > 0
            ? formData.rulesListEn
            : DEFAULT_RULES_EN;

        const updatePillar = (idx: number, patch: Partial<AboutPillar>) => {
          const next = pillars.map((p, i) => (i === idx ? { ...p, ...patch } : p));
          setFormData((prev) => ({ ...prev, aboutPillars: next }));
        };

        const addPillar = () => {
          setFormData((prev) => ({
            ...prev,
            aboutPillars: [
              ...pillars,
              {
                titleBn: 'নতুন মূলনীতি',
                descBn: 'সংক্ষিপ্ত বিবরণ লিখুন',
                titleEn: 'New Pillar',
                descEn: 'Short description',
              },
            ],
          }));
        };

        const removePillar = (idx: number) => {
          const next = pillars.filter((_, i) => i !== idx);
          setFormData((prev) => ({ ...prev, aboutPillars: next }));
        };

        const maxRuleLen = Math.max(rulesBn.length, rulesEn.length);
        const rulePairs = Array.from({ length: maxRuleLen }, (_, idx) => ({
          bn: rulesBn[idx] ?? '',
          en: rulesEn[idx] ?? '',
        }));

        const updateRulePair = (idx: number, langKey: 'bn' | 'en', value: string) => {
          const nextBn = rulePairs.map((r) => r.bn);
          const nextEn = rulePairs.map((r) => r.en);
          if (langKey === 'bn') nextBn[idx] = value;
          else nextEn[idx] = value;
          setFormData((prev) => ({
            ...prev,
            rulesListBn: nextBn,
            rulesListEn: nextEn,
          }));
        };

        const addRule = () => {
          setFormData((prev) => ({
            ...prev,
            rulesListBn: [...rulePairs.map((r) => r.bn), 'নতুন নিয়মাবলি ও শর্ত এখানে লিখুন...'],
            rulesListEn: [...rulePairs.map((r) => r.en), 'Enter new cooperative rule or policy here...'],
          }));
        };

        const removeRule = (idx: number) => {
          const nextBn = rulePairs.filter((_, i) => i !== idx).map((r) => r.bn);
          const nextEn = rulePairs.filter((_, i) => i !== idx).map((r) => r.en);
          setFormData((prev) => ({
            ...prev,
            rulesListBn: nextBn,
            rulesListEn: nextEn,
          }));
        };

        const moveRule = (idx: number, dir: -1 | 1) => {
          const target = idx + dir;
          if (target < 0 || target >= rulePairs.length) return;
          const next = [...rulePairs];
          const [moved] = next.splice(idx, 1);
          next.splice(target, 0, moved);
          setFormData((prev) => ({
            ...prev,
            rulesListBn: next.map((r) => r.bn),
            rulesListEn: next.map((r) => r.en),
          }));
        };

        const handleResetAboutRulesDefaults = () => {
          setFormData((prev) => ({
            ...prev,
            aboutTitleBn: DEFAULT_BRANDING.aboutTitleBn,
            aboutTitleEn: DEFAULT_BRANDING.aboutTitleEn,
            aboutSubtitleBn: DEFAULT_BRANDING.aboutSubtitleBn,
            aboutSubtitleEn: DEFAULT_BRANDING.aboutSubtitleEn,
            aboutMissionTitleBn: DEFAULT_BRANDING.aboutMissionTitleBn,
            aboutMissionTitleEn: DEFAULT_BRANDING.aboutMissionTitleEn,
            aboutDescriptionBn: DEFAULT_BRANDING.aboutDescriptionBn,
            aboutDescriptionEn: DEFAULT_BRANDING.aboutDescriptionEn,
            aboutPillars: DEFAULT_ABOUT_PILLARS,
            aboutJurisdictionBn: DEFAULT_BRANDING.aboutJurisdictionBn,
            aboutJurisdictionEn: DEFAULT_BRANDING.aboutJurisdictionEn,
            rulesTitleBn: DEFAULT_BRANDING.rulesTitleBn,
            rulesTitleEn: DEFAULT_BRANDING.rulesTitleEn,
            rulesSubtitleBn: DEFAULT_BRANDING.rulesSubtitleBn,
            rulesSubtitleEn: DEFAULT_BRANDING.rulesSubtitleEn,
            rulesListBn: DEFAULT_RULES_BN,
            rulesListEn: DEFAULT_RULES_EN,
            rulesNoteBn: DEFAULT_BRANDING.rulesNoteBn,
            rulesNoteEn: DEFAULT_BRANDING.rulesNoteEn,
          }));
          setDraftMessage('পরিচিতি ও নীতিমালার ডিফল্ট লেখা পুনর্বহাল করা হয়েছে। কার্যকর করতে "প্রকাশ করুন" বাটনে ক্লিক করুন।');
        };

        return (
          <div className="space-y-6 font-bengali">
            {/* Top Action Banner */}
            <div className="p-5 rounded-3xl bg-gradient-to-r from-emerald-900 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div>
                <h3 className="text-base font-extrabold flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-emerald-400" />
                  <span>{isBn ? 'আমাদের পরিচিতি ও নীতিমালা সম্পাদনা কেন্দ্র' : 'About Us & Cooperative Rules Editor'}</span>
                </h3>
                <p className="text-xs text-emerald-100/90 mt-1">
                  {isBn
                    ? 'এখান থেকে আপনার সমিতির পরিচিতি, মূল স্তম্ভ এবং নিয়মাবলি ও নীতিমালা পরিবর্তন করে প্রকাশ করুন — সব ডিভাইসে ও ফুটারে সাথে সাথে আপডেট হবে।'
                    : 'Edit About Us and Cooperative Policies; saved changes publish immediately across all devices.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetAboutRulesDefaults}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isBn ? 'ডিফল্ট রিসেট' : 'Reset Default'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePublish}
                  className="px-5 py-2 rounded-xl bg-[#007A4D] hover:bg-[#006640] text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isBn ? 'সংরক্ষণ ও প্রকাশ করুন' : 'Save & Publish'}</span>
                </button>
              </div>
            </div>

            {/* SECTION 1: ABOUT US (আমাদের পরিচিতি) */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                  <Info className="w-4 h-4 text-emerald-700" />
                  <span>১. আমাদের পরিচিতি (About Us) সম্পাদনা</span>
                </h4>
                <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  ফুটার "আমাদের পরিচিতি" পাতায় প্রদর্শিত হবে
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পরিচিতি শিরোনাম (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.aboutTitleBn ?? DEFAULT_BRANDING.aboutTitleBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutTitleBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">উপ-শিরোনাম (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.aboutSubtitleBn ?? DEFAULT_BRANDING.aboutSubtitleBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutSubtitleBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">উদ্দেশ্য ও প্রতিষ্ঠা শিরোনাম (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.aboutMissionTitleBn ?? DEFAULT_BRANDING.aboutMissionTitleBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutMissionTitleBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mission Title (English - Optional)</label>
                  <input
                    type="text"
                    value={formData.aboutMissionTitleEn ?? DEFAULT_BRANDING.aboutMissionTitleEn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutMissionTitleEn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-sans text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">সমিতির বিস্তারিত পরিচিতি (বাংলা) *</label>
                  <textarea
                    rows={4}
                    value={formData.aboutDescriptionBn ?? DEFAULT_BRANDING.aboutDescriptionBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutDescriptionBn: e.target.value })}
                    className="w-full p-3 rounded-xl border border-slate-300 text-slate-900 leading-relaxed focus:outline-none focus:border-emerald-600"
                    placeholder="আপনার সমিতির প্রতিষ্ঠার লক্ষ্য, উদ্দেশ্য ও কার্যক্রম লিখুন..."
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">About Description (English - Optional)</label>
                  <textarea
                    rows={4}
                    value={formData.aboutDescriptionEn ?? DEFAULT_BRANDING.aboutDescriptionEn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutDescriptionEn: e.target.value })}
                    className="w-full p-3 rounded-xl border border-slate-300 font-sans text-slate-900 leading-relaxed focus:outline-none focus:border-emerald-600"
                    placeholder="English description..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">প্রতিষ্ঠা তারিখ (Founding Date)</label>
                  <input
                    type="text"
                    value={formData.establishmentDate}
                    onChange={(e) => setFormData({ ...formData, establishmentDate: e.target.value })}
                    placeholder="০১ জুন ২০২৬"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">কার্যপরিধি (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.aboutJurisdictionBn ?? DEFAULT_BRANDING.aboutJurisdictionBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutJurisdictionBn: e.target.value })}
                    placeholder="সমগ্র বাংলাদেশ / পাংশা, রাজবাড়ী"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jurisdiction (English)</label>
                  <input
                    type="text"
                    value={formData.aboutJurisdictionEn ?? DEFAULT_BRANDING.aboutJurisdictionEn ?? ''}
                    onChange={(e) => setFormData({ ...formData, aboutJurisdictionEn: e.target.value })}
                    placeholder="Nationwide Bangladesh"
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-sans text-slate-900"
                  />
                </div>
              </div>

              {/* Core Pillars Editor */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    মূল স্তম্ভসমূহ (Core Pillars - যেমন: সততা, সেবা, একতা, প্রগতি)
                  </span>
                  <button
                    type="button"
                    onClick={addPillar}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>নতুন স্তম্ভ যোগ করুন</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {pillars.map((pillar, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-800 text-xs">স্তম্ভ #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => removePillar(idx)}
                          className="text-rose-600 hover:text-rose-800 p-1 rounded cursor-pointer"
                          title="মুছে ফেলুন"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={pillar.titleBn}
                          onChange={(e) => updatePillar(idx, { titleBn: e.target.value })}
                          placeholder="বাংলা শিরোনাম"
                          className="p-2 rounded-lg border border-slate-300 font-bold"
                        />
                        <input
                          type="text"
                          value={pillar.titleEn}
                          onChange={(e) => updatePillar(idx, { titleEn: e.target.value })}
                          placeholder="English Title"
                          className="p-2 rounded-lg border border-slate-300 font-sans"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={pillar.descBn}
                          onChange={(e) => updatePillar(idx, { descBn: e.target.value })}
                          placeholder="বাংলা বিবরণ"
                          className="p-2 rounded-lg border border-slate-300 text-xs"
                        />
                        <input
                          type="text"
                          value={pillar.descEn}
                          onChange={(e) => updatePillar(idx, { descEn: e.target.value })}
                          placeholder="English Description"
                          className="p-2 rounded-lg border border-slate-300 font-sans text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* SECTION 2: RULES & POLICIES (নীতিমালা ও নিয়মাবলি) */}
            <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-700" />
                  <span>২. নীতিমালা ও নিয়মাবলি (Rules & Policies) সম্পাদনা</span>
                </h4>
                <span className="text-xs font-bold text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                  ফুটার "নীতিমালা ও নিয়মাবলি" পাতায় প্রদর্শিত হবে
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">নীতিমালা শিরোনাম (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.rulesTitleBn ?? DEFAULT_BRANDING.rulesTitleBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, rulesTitleBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">উপ-শিরোনাম (বাংলা)</label>
                  <input
                    type="text"
                    value={formData.rulesSubtitleBn ?? DEFAULT_BRANDING.rulesSubtitleBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, rulesSubtitleBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Rules Title (English)</label>
                  <input
                    type="text"
                    value={formData.rulesTitleEn ?? DEFAULT_BRANDING.rulesTitleEn ?? ''}
                    onChange={(e) => setFormData({ ...formData, rulesTitleEn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-sans font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Rules Subtitle (English)</label>
                  <input
                    type="text"
                    value={formData.rulesSubtitleEn ?? DEFAULT_BRANDING.rulesSubtitleEn ?? ''}
                    onChange={(e) => setFormData({ ...formData, rulesSubtitleEn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-sans text-slate-900"
                  />
                </div>
              </div>

              {/* Dynamic Rules List */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    সদস্য ও সমিতির নিয়মাবলির তালিকা ({rulePairs.length}টি ধারা)
                  </span>
                  <button
                    type="button"
                    onClick={addRule}
                    className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>নতুন নিয়ম যোগ করুন</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {rulePairs.map((pair, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col gap-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-800">ধারা #{idx + 1}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveRule(idx, -1)}
                            className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            title="উপরে তুলুন"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === rulePairs.length - 1}
                            onClick={() => moveRule(idx, 1)}
                            className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                            title="নিচে নামান"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeRule(idx)}
                            className="p-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={pair.bn}
                          onChange={(e) => updateRulePair(idx, 'bn', e.target.value)}
                          placeholder="বাংলা নিয়ম লিখুন..."
                          className="w-full p-2 rounded-lg border border-slate-300 text-slate-900"
                        />
                        <input
                          type="text"
                          value={pair.en}
                          onChange={(e) => updateRulePair(idx, 'en', e.target.value)}
                          placeholder="English rule text (optional)..."
                          className="w-full p-2 rounded-lg border border-slate-300 font-sans text-slate-800"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বিশেষ দ্রষ্টব্য / আইনি নোট (বাংলা)</label>
                  <textarea
                    rows={2}
                    value={formData.rulesNoteBn ?? DEFAULT_BRANDING.rulesNoteBn ?? ''}
                    onChange={(e) => setFormData({ ...formData, rulesNoteBn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Special Legal Note (English)</label>
                  <textarea
                    rows={2}
                    value={formData.rulesNoteEn ?? DEFAULT_BRANDING.rulesNoteEn ?? ''}
                    onChange={(e) => setFormData({ ...formData, rulesNoteEn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-sans text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Save Bar */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                * "সংরক্ষণ ও প্রকাশ করুন" বাটনে ক্লিক করলে পরিবর্তনগুলো লাইভ ওয়েবসাইট ও ক্লাউড ডাটাবেসে সেভ হবে।
              </span>
              <button
                type="button"
                onClick={handlePublish}
                className="px-5 py-2.5 rounded-xl bg-[#007A4D] hover:bg-[#006640] text-white font-bold text-xs shadow-md shadow-emerald-700/20 flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isBn ? 'সংরক্ষণ ও প্রকাশ করুন' : 'Save & Publish'}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Tab 1: Branding & Identity */}
      {activeTab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Logo & Banner Section */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
            <h3 className="text-sm font-bold text-slate-900 font-bengali flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-700" />
              <span>{isBn ? 'সমিতির লোগো ও ব্যানার ইমেজ' : 'Society Logo & Banner Assets'}</span>
            </h3>

            {/* Logo Upload Card */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="w-20 h-20 rounded-2xl bg-white p-1 border border-slate-300 shadow-sm flex items-center justify-center overflow-hidden shrink-0">
                {formData.logoUrl ? (
                  <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-xs font-bold text-emerald-800">Default Logo</span>
                )}
              </div>
              <div className="space-y-2 text-xs font-bengali flex-1">
                <span className="font-bold text-slate-900 block">
                  {isBn ? 'অফিসিয়াল লোগো পরিবর্তন' : 'Official Logo Upload'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <label className="cursor-pointer py-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-1.5 transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isBn ? 'লোগো ফাইল আপলোড' : 'Upload File'}</span>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={() => setFormData((p) => ({ ...p, logoUrl: null }))}
                    className="py-1.5 px-3 rounded-lg border border-slate-300 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
                  >
                    {isBn ? 'রিসেট' : 'Reset'}
                  </button>
                </div>
              </div>
            </div>

            {/* Palette Colors */}
            <div className="space-y-3 pt-2">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider font-bengali flex items-center gap-2">
                <Palette className="w-4 h-4 text-blue-700" />
                <span>{isBn ? 'থিম কালার কনফিগারেশন' : 'Theme Color Codes'}</span>
              </h4>
              <div className="grid grid-cols-2 gap-3 text-xs font-bengali">
                <div>
                  <label className="block text-slate-600 mb-1">{isBn ? 'Primary Blue:' : 'Primary Blue:'}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formData.primaryBlue}
                      onChange={(e) => setFormData({ ...formData, primaryBlue: e.target.value })}
                      className="w-8 h-8 rounded border cursor-pointer"
                    />
                    <input
                      type="text"
                      value={formData.primaryBlue}
                      onChange={(e) => setFormData({ ...formData, primaryBlue: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-600 mb-1">{isBn ? 'Primary Green:' : 'Primary Green:'}</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formData.primaryGreen}
                      onChange={(e) => setFormData({ ...formData, primaryGreen: e.target.value })}
                      className="w-8 h-8 rounded border cursor-pointer"
                    />
                    <input
                      type="text"
                      value={formData.primaryGreen}
                      onChange={(e) => setFormData({ ...formData, primaryGreen: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg border text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Names & Contact Details */}
          <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'সমিতির নাম ও যোগাযোগের তথ্য' : 'Society Identity & Contact Info'}
            </h3>

            <div className="space-y-3 text-xs font-bengali">
              <div>
                <label className="block font-bold text-slate-700 mb-1">{isBn ? 'ইংরেজি নাম' : 'English Name'}</label>
                <input
                  type="text"
                  value={formData.englishName}
                  onChange={(e) => setFormData({ ...formData, englishName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isBn ? 'বাংলা নাম' : 'Bangla Name'}</label>
                <input
                  type="text"
                  value={formData.banglaName}
                  onChange={(e) => setFormData({ ...formData, banglaName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isBn ? 'স্লোগান / ট্যাগলাইন' : 'Tagline / Slogan'}</label>
                <input
                  type="text"
                  value={formData.tagline}
                  onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{isBn ? 'প্রতিষ্ঠা তারিখ' : 'Established Date'}</label>
                  <input
                    type="text"
                    value={formData.establishmentDate}
                    onChange={(e) => setFormData({ ...formData, establishmentDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{isBn ? 'হটলাইন ফোন' : 'Contact Phone'}</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isBn ? 'অফিসিয়াল ইমেইল' : 'Email Address'}</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isBn ? 'প্রধান কার্যালয়ের ঠিকানা' : 'Head Office Address'}</label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Fees & Rates */}
      {activeTab === 'rates' && (
        <div className="max-w-2xl p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 font-bengali">
            {isBn ? 'সমবায় ফি, সঞ্চয় ও ঋণের সুদের হার' : 'Cooperative Fees, Savings & Loan Rates'}
          </h3>

          <div className="space-y-4 text-xs font-bengali">
            {/* Admission Fee */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="block font-bold text-slate-900">
                {isBn ? 'সদস্য ভর্তি ফি (Default Admission Fee)' : 'Member Admission Fee (Default 100 BDT)'}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={formData.admissionFeeDefault}
                  onChange={(e) => setFormData({ ...formData, admissionFeeDefault: Number(e.target.value) })}
                  className="w-48 px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                />
                <span className="font-bold text-slate-700">BDT / টাকা</span>
              </div>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'নতুন সদস্যের প্রাথমিক নিবন্ধন ফি। ডিফল্ট মান ১০০ টাকা।'
                  : 'Default onboarding fee assessed for each new applicant.'}
              </p>
            </div>

            {/* Insurance Rate */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="block font-bold text-slate-900">
                {isBn ? 'ঋণ ইনস্যুরেন্স প্রিমিয়াম হার (Insurance Rate %)' : 'Loan Insurance Rate (%)'}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.1"
                  value={formData.insuranceRatePercent}
                  onChange={(e) => setFormData({ ...formData, insuranceRatePercent: Number(e.target.value) })}
                  className="w-48 px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                />
                <span className="font-bold text-slate-700">%</span>
              </div>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'ঋণ বিতরণের সময় ইনস্যুরেন্স ফান্ডে কর্তনযোগ্য শতাংশ।'
                  : 'Percentage retained from loan sanction towards member risk safety fund.'}
              </p>
            </div>

            {/* Initial Savings Rate */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="block font-bold text-slate-900">
                {isBn ? 'প্রাথমিক বাধ্যতামূলক সঞ্চয় হার (Initial Savings Rate %)' : 'Mandatory Initial Savings (%)'}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="0"
                  max="25"
                  step="0.5"
                  value={formData.initialSavingsRatePercent}
                  onChange={(e) => setFormData({ ...formData, initialSavingsRatePercent: Number(e.target.value) })}
                  className="w-48 px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                />
                <span className="font-bold text-slate-700">%</span>
              </div>
            </div>

              {/* Loan Profit Rate */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="block font-bold text-slate-900">
                {isBn ? 'ঋণের বার্ষিক সার্ভিস চার্জ / মুনাফার হার (Loan Rate %)' : 'Annual Loan Profit / Service Charge (%)'}
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  max="30"
                  step="0.5"
                  value={formData.loanProfitRatePercent}
                  onChange={(e) => setFormData({ ...formData, loanProfitRatePercent: Number(e.target.value) })}
                  className="w-48 px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold text-sm"
                />
                <span className="font-bold text-slate-700">% বার্ষিক / p.a.</span>
              </div>
            </div>

            {/* Allowed Loan Installment Options */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="block font-bold text-slate-900">
                {isBn ? 'অনুমোদিত ঋণের কিস্তির সংখ্যা বিকল্পসমূহ (Allowed Installment Options)' : 'Allowed Loan Installment Options'}
              </label>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'লোন ক্যালকুলেটরে ড্রপডাউন ও বাটনে প্রদর্শিত কিস্তির সংখ্যা (কমা দিয়ে পৃথককৃত সংখ্যা, যেমন ১১, ১১.৫, ১২, ১২.৫, ১৩, ১৫, ১৮, ২৪)'
                  : 'Comma-separated list of allowed installment counts (e.g. 11, 11.5, 12, 12.5, 13, 15, 18, 24).'}
              </p>
              <input
                type="text"
                value={(formData.allowedLoanInstallments || [11, 11.5, 12, 12.5, 13, 15, 18, 24]).join(', ')}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw
                    .split(',')
                    .map((s) => parseFloat(s.trim()))
                    .filter((n) => !isNaN(n) && n > 0);
                  setFormData({ ...formData, allowedLoanInstallments: parsed });
                }}
                placeholder="11, 11.5, 12, 12.5, 13, 15, 18, 24"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs font-bold text-blue-900 bg-white"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(formData.allowedLoanInstallments || [11, 11.5, 12, 12.5, 13, 15, 18, 24]).map((inst) => (
                  <span
                    key={inst}
                    className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-700 shadow-2xs"
                  >
                    {inst} কিস্তি
                  </span>
                ))}
              </div>
            </div>

            {/* Default Calculation Method */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="block font-bold text-slate-900">
                {isBn ? 'মুনাফা গণনার প্রাথমিক পদ্ধতি (Default Calculation Method)' : 'Default Profit Calculation Method'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className={`flex items-center gap-2 p-3 rounded-xl border cursor-pointer ${
                  (formData.defaultLoanCalculationMethod || 'FLAT') === 'FLAT'
                    ? 'border-blue-600 bg-blue-50 text-blue-950 font-bold'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}>
                  <input
                    type="radio"
                    name="calcMethod"
                    value="FLAT"
                    checked={(formData.defaultLoanCalculationMethod || 'FLAT') === 'FLAT'}
                    onChange={() => setFormData({ ...formData, defaultLoanCalculationMethod: 'FLAT' })}
                    className="accent-blue-600"
                  />
                  <span>{isBn ? 'সরল মুনাফা পদ্ধতি (Flat Method)' : 'Flat Rate Method'}</span>
                </label>

                <label className={`flex items-center gap-2 p-3 rounded-xl border cursor-pointer ${
                  formData.defaultLoanCalculationMethod === 'REDUCING'
                    ? 'border-blue-600 bg-blue-50 text-blue-950 font-bold'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}>
                  <input
                    type="radio"
                    name="calcMethod"
                    value="REDUCING"
                    checked={formData.defaultLoanCalculationMethod === 'REDUCING'}
                    onChange={() => setFormData({ ...formData, defaultLoanCalculationMethod: 'REDUCING' })}
                    className="accent-blue-600"
                  />
                  <span>{isBn ? 'হ্রাসমান ব্যালেন্স (Reducing Balance EMI)' : 'Reducing Balance EMI'}</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Financial Formulas */}
      {activeTab === 'formulas' && (
        <div className="max-w-3xl p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
          <div className="flex items-center gap-3">
            <Calculator className="w-5 h-5 text-blue-700" />
            <h3 className="text-sm font-bold text-slate-900 font-bengali">
              {isBn ? 'ব্যবহারকারী-সংজ্ঞায়িত ক্যাশ ফর্মুলা কনফিগারেশন' : 'User-Defined Cash Formula Governance'}
            </h3>
          </div>

          <div className="space-y-4 text-xs font-bengali">
            {/* Formula 1 */}
            <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-blue-950 text-sm">{isBn ? 'সূত্র ১: বর্তমান ব্যালেন্স (Present Balance)' : 'Formula 1: Present Balance'}</span>
                <span className="px-2 py-0.5 rounded bg-blue-200 text-blue-900 font-bold text-xs">অপরিবর্তনীয় সূত্র</span>
              </div>
              <p className="font-mono text-slate-800 text-xs bg-white p-2.5 rounded-xl border border-blue-200 leading-relaxed">
                বর্তমান ব্যালেন্স = পার্টনার ডিপোজিট − পার্টনার মূলধন উত্তোলন + ভর্তি ফি + বীমা ফি + কিস্তি জমা + সঞ্চয় জমা − লোন বিতরণ − ইত্যাদি খরচ − সঞ্চয় উত্তোলন + ব্যবসায় লাভ − ব্যবসার ডিপোজিট
              </p>
            </div>

            {/* Formula 2 */}
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-indigo-950 text-sm">{isBn ? 'সূত্র ২: মেইন ফান্ড / টোটাল ব্যালেন্স (Main Fund)' : 'Formula 2: Main Fund / Total Balance'}</span>
                <span className="px-2 py-0.5 rounded bg-indigo-200 text-indigo-900 font-bold text-xs">অপরিবর্তনীয় সূত্র</span>
              </div>
              <p className="font-mono text-slate-800 text-xs bg-white p-2.5 rounded-xl border border-indigo-200 leading-relaxed">
                মেইন ফান্ড / টোটাল ব্যালেন্স = পার্টনার ডিপোজিট − পার্টনার মূলধন উত্তোলন + সঞ্চয় জমা + বীমা জমা + ভর্তি ফি + ব্যবসায়িক লাভ − ব্যবসার ডিপোজিট − সঞ্চয় উত্তোলন
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 font-bold text-emerald-950">
                <Shield className="w-4 h-4 text-emerald-700" />
                <span>{isBn ? 'ডাবল এন্ট্রি সাধারণ লেজার এনফোর্সমেন্ট' : 'Double-Entry General Ledger Balance'}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isBn
                  ? 'আপনার দেওয়া ফর্মুলার পাশাপাশি সিস্টেম সবসময় অনুমোদিত ডেবিট ও ক্রেডিটের সমন্বয়ে প্রকৃত লেজার ক্যাশ ব্যালেন্স প্রদর্শন করবে এবং উভয়ের মধ্যে পার্থক্য থাকলে স্বয়ংক্রিয় রিকনসিলিয়েশন রিপোর্ট উপস্থাপন করবে।'
                  : 'Alongside your formulas, the system continuously tracks posted double-entry journal items and flags any variances in the reconciliation bridge.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: ID Prefixes */}
      {activeTab === 'ids' && (
        <div className="max-w-2xl p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 font-bengali">
            {isBn ? 'আইডি প্রিফিক্স ও সিকোয়েন্স ফরম্যাট' : 'Sequential Identifier Prefix Rules'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-bengali">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সদস্য আইডি প্রিফিক্স' : 'Member ID Prefix'}</label>
              <input
                type="text"
                value={formData.memberIdPrefix}
                onChange={(e) => setFormData({ ...formData, memberIdPrefix: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
              <span className="text-xs text-slate-400 font-mono mt-1 block">Example: {formData.memberIdPrefix}001</span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'পার্টনার আইডি প্রিফিক্স' : 'Partner ID Prefix'}</label>
              <input
                type="text"
                value={formData.partnerIdPrefix}
                onChange={(e) => setFormData({ ...formData, partnerIdPrefix: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
              <span className="text-xs text-slate-400 font-mono mt-1 block">Example: {formData.partnerIdPrefix}1</span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'ঋণ আইডি প্রিফিক্স' : 'Loan ID Prefix'}</label>
              <input
                type="text"
                value={formData.loanIdPrefix}
                onChange={(e) => setFormData({ ...formData, loanIdPrefix: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
              <span className="text-xs text-slate-400 font-mono mt-1 block">Example: {formData.loanIdPrefix}000001</span>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'লেনদেন আইডি প্রিফিক্স' : 'Transaction Prefix'}</label>
              <input
                type="text"
                value={formData.transactionIdPrefix}
                onChange={(e) => setFormData({ ...formData, transactionIdPrefix: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
              />
              <span className="text-xs text-slate-400 font-mono mt-1 block">Example: {formData.transactionIdPrefix}000001</span>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Somiti Constitution (Admin Upload & Editor, AI-Only Grounding) */}
      {activeTab === 'constitution' && (
        <div className="space-y-5 font-bengali">
          <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-800 border border-indigo-200 flex items-center justify-center shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    {isBn ? 'সমিতির মূল সংবিধান আপলোড ও সম্পাদনা' : 'Somiti Constitution Upload & Editor'}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {isBn
                      ? 'এখানে সংবিধানের সম্পূর্ণ PDF বা Word (.docx / .doc) ফাইল আপলোড করুন এবং প্রয়োজনে যেকোনো সময় এডিট করুন। এটি শুধুমাত্র পরিচালনা পর্ষদ প্যানেলে সংরক্ষিত থাকবে—সদস্য বা পার্টনারদের পোর্টালে সরাসরি প্রদর্শিত হবে না; তারা কেবল AI সহকারীকে ধারা সম্পর্কে জিজ্ঞেস করলে AI এই সংবিধানের আলোকে উত্তর দেবে।'
                      : 'Upload your full cooperative constitution (PDF or Word) and edit it anytime here. It stays private inside Executive Settings and is never displayed on Member or Partner portals—AI answers their clause questions directly from this document.'}
                  </p>
                </div>
              </div>
            </div>

            {constitutionFeedback && (
              <div
                className={`p-3.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 border ${
                  constitutionFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-rose-50 text-rose-900 border-rose-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {constitutionFeedback.type === 'success' ? (
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{constitutionFeedback.msg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setConstitutionFeedback(null)}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Upload PDF / Word Card */}
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 text-indigo-700">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                    {isBn ? 'PDF বা Word ফাইল আপলোড করুন (.pdf, .docx, .doc, .txt)' : 'Upload PDF or Word File (.pdf, .docx, .doc, .txt)'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isBn
                      ? 'সর্বোচ্চ ১০ মেগাবাইট। ফাইল থেকে স্বয়ংক্রিয়ভাবে সব অধ্যায় ও ধারা নিচের এডিটরে চলে আসবে।'
                      : 'Max 10 MB. Full text and clause numbers are extracted automatically into the editor below.'}
                  </p>
                  {constitutionFileName && (
                    <p className="text-xs text-indigo-800 font-semibold mt-1">
                      সংযুক্ত ফাইল: {constitutionFileName} {constitutionFileType ? `(${constitutionFileType})` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0">
                <input
                  ref={constitutionFileInputRef}
                  type="file"
                  accept=".pdf,.docx,.doc,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,text/plain"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setConstitutionExtracting(true);
                    setConstitutionFeedback(null);
                    try {
                      const extracted = await constitutionService.extractFromFile(file);
                      const nextTitle = constitutionTitle.trim() || file.name.replace(/\.[^.]+$/, '') || 'সমিতির সংবিধান';
                      setConstitutionTitle(nextTitle);
                      setConstitutionText(extracted.contentText);
                      setConstitutionFileName(extracted.fileName);
                      setConstitutionFileType(extracted.fileType);
                      const saved = await constitutionService.saveConstitution({
                        title: nextTitle,
                        fileName: extracted.fileName,
                        fileType: extracted.fileType,
                        fileSize: extracted.fileSize,
                        contentText: extracted.contentText,
                        updatedBy: getAdminUserId() || 'সমিতি কর্তৃপক্ষ',
                      });
                      setConstitutionUpdatedAt(saved.updatedAt);
                      setConstitutionFeedback({
                        type: 'success',
                        msg: `"${extracted.fileName}" থেকে সম্পূর্ণ সংবিধান (${extracted.charCount.toLocaleString('bn-BD')} অক্ষর) সফলভাবে আপলোড ও সংরক্ষণ হয়েছে!`,
                      });
                    } catch (err: unknown) {
                      const msg = err instanceof Error ? err.message : 'ফাইল প্রসেস করতে সমস্যা হয়েছে।';
                      setConstitutionFeedback({ type: 'error', msg });
                    } finally {
                      setConstitutionExtracting(false);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={constitutionExtracting}
                  onClick={() => constitutionFileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-800 hover:bg-indigo-900 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  {constitutionExtracting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>ফাইল পড়া হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>{constitutionText ? 'নতুন PDF / Word আপলোড করুন' : 'PDF / Word নির্বাচন করুন'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Title + Find in Constitution */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isBn ? 'সংবিধানের শিরোনাম' : 'Constitution Title'}
                </label>
                <input
                  type="text"
                  value={constitutionTitle}
                  onChange={(e) => setConstitutionTitle(e.target.value)}
                  placeholder="যেমন: BBL সমিতি মূল সংবিধান ও বিধিমালা"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:border-indigo-700 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isBn ? 'সংবিধানের ভেতরে ধারা / শব্দ খুঁজুন (দ্রুত এডিটের জন্য)' : 'Find Clause or Keyword'}
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={constitutionSearch}
                      onChange={(e) => setConstitutionSearch(e.target.value)}
                      placeholder="যেমন: ধারা ৫, ঋণ, সদস্যপদ..."
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-800 focus:border-indigo-700 focus:outline-hidden"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!constitutionSearch.trim() || !constitutionText}
                    onClick={() => {
                      const needle = constitutionSearch.trim().toLowerCase();
                      const ta = constitutionTextareaRef.current;
                      if (!needle || !ta) return;
                      const hay = constitutionText.toLowerCase();
                      const startFrom = ta.selectionEnd && ta.selectionEnd < hay.length ? ta.selectionEnd : 0;
                      let idx = hay.indexOf(needle, startFrom);
                      if (idx === -1 && startFrom > 0) {
                        idx = hay.indexOf(needle, 0);
                      }
                      if (idx >= 0) {
                        ta.focus();
                        ta.setSelectionRange(idx, idx + needle.length);
                        const linesBefore = constitutionText.slice(0, idx).split('\n').length;
                        ta.scrollTop = Math.max(0, (linesBefore - 4) * 22);
                      } else {
                        setConstitutionFeedback({ type: 'error', msg: `"${constitutionSearch}" শব্দটি সংবিধানে পাওয়া যায়নি।` });
                      }
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold cursor-pointer shrink-0"
                  >
                    খুঁজুন
                  </button>
                </div>
              </div>
            </div>

            {/* Full Editable Constitution Content */}
            <div className="text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="font-bold text-slate-700">
                  {isBn ? 'সংবিধানের সম্পূর্ণ ধারা ও বিষয়বস্তু (এখান থেকে সরাসরি এডিট করতে পারবেন)' : 'Full Constitution Clauses & Text'}
                </label>
                <span className="text-slate-500 tabular-nums">
                  {constitutionText.length.toLocaleString('en-US')} / {MAX_CONSTITUTION_TEXT_LENGTH.toLocaleString('en-US')} অক্ষর
                  {constitutionUpdatedAt
                    ? ` · সর্বশেষ আপডেট: ${new Date(constitutionUpdatedAt).toLocaleString('bn-BD', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}`
                    : ''}
                </span>
              </div>
              <textarea
                ref={constitutionTextareaRef}
                rows={18}
                value={constitutionText}
                onChange={(e) => setConstitutionText(e.target.value.slice(0, MAX_CONSTITUTION_TEXT_LENGTH))}
                placeholder="উপরে PDF বা Word ফাইল আপলোড করলে সম্পূর্ণ লেখা এখানে চলে আসবে, অথবা এখানে সরাসরি সংবিধানের ধারা লিখতে/পেস্ট করতে ও এডিট করতে পারবেন..."
                className="w-full p-4 rounded-2xl border border-slate-300 bg-white text-sm text-slate-900 leading-relaxed focus:border-indigo-700 focus:ring-2 focus:ring-indigo-100 focus:outline-hidden font-bengali"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2">
                {constitutionText.trim() && (
                  confirmClearConstitution ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await constitutionService.clearConstitution(getAdminUserId() || 'সমিতি কর্তৃপক্ষ');
                          setConstitutionText('');
                          setConstitutionFileName('');
                          setConstitutionFileType('');
                          setConstitutionUpdatedAt('');
                          setConfirmClearConstitution(false);
                          setConstitutionFeedback({
                            type: 'success',
                            msg: 'সংবিধানের তথ্য মুছে ফেলা হয়েছে।',
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
                      >
                        নিশ্চিত: মুছে ফেলুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearConstitution(false)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        বাতিল
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearConstitution(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>সংবিধান মুছুন</span>
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                disabled={constitutionSaving || !constitutionText.trim()}
                onClick={async () => {
                  setConstitutionSaving(true);
                  setConstitutionFeedback(null);
                  try {
                    const saved = await constitutionService.saveConstitution({
                      title: constitutionTitle,
                      fileName: constitutionFileName,
                      fileType: constitutionFileType || 'TEXT',
                      fileSize: constitutionText.length,
                      contentText: constitutionText,
                      updatedBy: getAdminUserId() || 'সমিতি কর্তৃপক্ষ',
                    });
                    setConstitutionUpdatedAt(saved.updatedAt);
                    setConstitutionFeedback({
                      type: 'success',
                      msg: 'সমিতির সংবিধান সফলভাবে সংরক্ষিত ও AI সহকারীর জন্য আপডেট হয়েছে! এখন পার্টনার ও সদস্যরা AI-কে জিজ্ঞেস করলে এই সংবিধানের আলোকে উত্তর পাবেন।',
                    });
                  } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।';
                    setConstitutionFeedback({ type: 'error', msg });
                  } finally {
                    setConstitutionSaving(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-xs shadow-sm cursor-pointer transition-colors"
              >
                {constitutionSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>সংরক্ষণ হচ্ছে...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{isBn ? 'সংবিধান সংরক্ষণ ও আপডেট করুন' : 'Save Constitution'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Security & Password */}
      {activeTab === 'security' && (
        <div className="max-w-2xl p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 font-display">
                {isBn ? 'পরিচালনা পর্ষদ লগইন আইডি ও পাসওয়ার্ড সেট করুন' : 'Set Executive Login Credentials'}
              </h3>
              <p className="text-xs text-slate-500 font-bengali">
                {isBn ? 'ড্যাশবোর্ড ও লগইন পেজে প্রবেশের মাস্টার পাসওয়ার্ড নিয়ন্ত্রণ' : 'Configure master authentication credentials for system access'}
              </p>
            </div>
          </div>

          {passwordFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-bengali flex items-center gap-2 ${
                passwordFeedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {passwordFeedback.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{passwordFeedback.msg}</span>
            </div>
          )}

          <div className="space-y-4 text-xs font-bengali">
            {/* Executive User ID */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {isBn ? 'অফিস ইউজার আইডি / মোবাইল নম্বর' : 'Office User ID / Mobile'} *
              </label>
              <input
                type="text"
                value={adminUserId}
                onChange={(e) => setAdminUserId(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono font-bold text-slate-900 text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
              <span className="text-xs text-slate-500 mt-1 block">
                {isBn ? 'ডিফল্ট আইডি: admin (অথবা আপনার ফোন নম্বর ব্যবহার করতে পারেন)' : 'Default ID: admin (or your mobile number)'}
              </span>
            </div>

            {/* Security status badge */}
            <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <span className="text-emerald-900 font-bold block text-xs">
                    {isBn ? 'এনক্রিপশন ও হ্যাশ সুরক্ষা সক্রিয় (Salted SHA-256)' : 'Encryption & Hash Protection Active (Salted SHA-256)'}
                  </span>
                  <span className="text-xs text-emerald-700 block">
                    {isBn ? 'পাসওয়ার্ড কখনো প্লেইনটেক্সটে সংরক্ষণ বা প্রদর্শন করা হয় না।' : 'Passwords are never stored or displayed in plaintext.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="px-2.5 py-1 text-slate-600 hover:text-slate-900 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showPassword ? (isBn ? 'লুকান' : 'Hide') : (isBn ? 'দেখুন' : 'Show')}</span>
              </button>
            </div>

            {/* Current Password Verification */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {isBn ? 'বর্তমান অফিস পাসওয়ার্ড যাচাই করুন' : 'Verify Current Password'} *
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={currentAdminPassword}
                onChange={(e) => setCurrentAdminPassword(e.target.value)}
                placeholder={isBn ? 'পরিবর্তন করতে বর্তমান পাসওয়ার্ড দিন' : 'Enter current password to authorize change'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* New Password input */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {isBn ? 'নতুন পাসওয়ার্ড নির্ধারণ করুন' : 'Set New Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={isBn ? 'নতুন পাসওয়ার্ড লিখুন (কমপক্ষে ৬ অক্ষর)' : 'Enter new password (min 6 chars)'}
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            {/* Confirm Password input */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {isBn ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={isBn ? 'পুনরায় নতুন পাসওয়ার্ড লিখুন' : 'Re-enter new password'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* Action Button */}
            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={async () => {
                  if (!adminUserId.trim()) {
                    setPasswordFeedback({
                      type: 'error',
                      msg: isBn ? 'ইউজার আইডি খালি রাখা যাবে না।' : 'User ID cannot be empty.',
                    });
                    return;
                  }
                  if (!currentAdminPassword) {
                    setPasswordFeedback({
                      type: 'error',
                      msg: isBn ? 'নিরাপত্তার জন্য প্রথমে বর্তমান পাসওয়ার্ড দিন।' : 'Please enter your current password.',
                    });
                    return;
                  }
                  const verified = await verifyAdminPasswordOnly(currentAdminPassword);
                  if (!verified) {
                    setPasswordFeedback({
                      type: 'error',
                      msg: isBn ? 'বর্তমান পাসওয়ার্ডটি সঠিক নয়।' : 'Current password is incorrect.',
                    });
                    return;
                  }

                  if (newPassword) {
                    if (newPassword.length < 6) {
                      setPasswordFeedback({
                        type: 'error',
                        msg: isBn ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Password must be at least 6 characters.',
                      });
                      return;
                    }
                    if (newPassword === 'admin123' || newPassword === '123456') {
                      setPasswordFeedback({
                        type: 'error',
                        msg: isBn ? 'নিরাপত্তার স্বার্থে দুর্বল পাসওয়ার্ড (admin123 / 123456) ব্যবহার করা যাবে না।' : 'Weak default passwords are not allowed.',
                      });
                      return;
                    }
                    if (newPassword !== confirmPassword) {
                      setPasswordFeedback({
                        type: 'error',
                        msg: isBn ? 'উভয় পাসওয়ার্ড হুবহু মিলতে হবে।' : 'Passwords do not match.',
                      });
                      return;
                    }
                  }

                  await updateAdminCredentials(adminUserId.trim(), newPassword || undefined);
                  setCurrentAdminPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPasswordFeedback({
                    type: 'success',
                    msg: isBn
                      ? 'অফিস লগইন আইডি ও এনক্রিপ্টেড পাসওয়ার্ড সফলভাবে সংরক্ষিত হয়েছে!'
                      : 'Executive credentials securely saved!',
                  });
                  setTimeout(() => setPasswordFeedback(null), 3500);
                }}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shadow-md shadow-blue-700/20 transition-all cursor-pointer font-bengali"
              >
                {isBn ? 'আইডি ও পাসওয়ার্ড নিরাপদে সংরক্ষণ করুন' : 'Save Encrypted Credentials'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 8: PORTAL USAGE LIMITS & QUOTA PROTECTION
          ======================================================== */}
      {activeTab === 'usage_limits' && <PortalUsageSettingsTab lang={lang} />}

      {/* ========================================================
          NEW: PUBLIC MOBILE LOGIN PORTAL CONFIGURATION
          ======================================================== */}
      {activeTab === 'public_portal' && <PublicPortalSettingsPanel lang={lang} />}

      {/* ========================================================
          NEW: MEMBERSHIP APPLICATIONS ADMIN REVIEW
          ======================================================== */}
      {activeTab === 'member_apps' && <MembershipApplicationsReviewPanel lang={lang} />}
    </div>
  );
};
