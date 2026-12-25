import React, { useState, useEffect } from 'react';
import { PartnerCertificateRecord, PartnerCertificateCustomSettings } from '../../types/partnerCertificate';
import { PartnerRecord } from '../../types/partner';
import { Language } from '../../types';
import { partnerCertificateService } from '../../services/partnerCertificateService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { PartnerCertificateDocument } from './PartnerCertificateDocument';
import { compressImageFile } from '../../utils/imageCompressor';
import { formatCurrency } from '../../utils/formatters';
import {
  Printer,
  Download,
  X,
  RefreshCw,
  AlertTriangle,
  Award,
  SlidersHorizontal,
  Lock,
  RotateCcw,
  Save,
  CheckCircle2,
  Eye,
  Type,
  Image as ImageIcon,
  PenTool,
  Palette,
} from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';

interface PartnerCertificateModalProps {
  certificate?: PartnerCertificateRecord | null;
  partner?: PartnerRecord | null;
  lang?: Language;
  onClose: () => void;
  isAdmin?: boolean;
  onRefresh?: () => void;
  onVerify?: (certNumber: string) => void;
}

export const PartnerCertificateModal: React.FC<PartnerCertificateModalProps> = ({
  certificate: initialCertificate,
  partner,
  lang = 'bn',
  onClose,
  isAdmin = false,
  onRefresh,
}) => {
  const isBn = lang === 'bn';
  const [cert, setCert] = useState<PartnerCertificateRecord | null>(() => {
    if (initialCertificate) return initialCertificate;
    if (partner) {
      return partnerCertificateService.getCertificateByPartnerId(partner.id);
    }
    return null;
  });

  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [showRevokeModal, setShowRevokeModal] = useState<boolean>(false);
  const [revokeReason, setRevokeReason] = useState<string>(
    isBn
      ? 'সমিতির পরিচালনা পর্ষদের সিদ্ধান্ত অনুযায়ী বাতিল'
      : 'Revoked by managing committee decision'
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  // Live Editor State
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [editorTab, setEditorTab] = useState<'TEXT' | 'MEDIA' | 'WATERMARK' | 'SIGNATURE' | 'THEME'>('TEXT');

  const targetPartnerId = cert?.partnerId || partner?.id || '';
  const breakdown = targetPartnerId ? partnerFinancialService.getPartnerAccountBreakdown(targetPartnerId) : null;
  const initialPaid = breakdown?.currentInitialDeposit || 0;
  const hasPaidInitialDeposit = initialPaid >= 10000 || breakdown?.initialDepositStatus === 'COMPLETED';

  // Determine dynamic running vs irregular status
  const isIrregular = (breakdown?.unpaidMonthsCount || 0) > 1 || (partner && partner.status !== 'ACTIVE');
  const defaultStatusTitle = isIrregular
    ? isBn ? 'অনিয়মিত অংশীদার' : 'Irregular Partner'
    : isBn ? 'নিয়মিত অংশীদার' : 'Running Partner';

  const getDefaultSettings = (c: PartnerCertificateRecord): PartnerCertificateCustomSettings => {
    const globalDefaults = partnerCertificateService.getGlobalCertificateSettings();
    return {
      somitiNameBn: globalDefaults.somitiNameBn,
      somitiNameEn: globalDefaults.somitiNameEn,
      somitiAddress: globalDefaults.somitiAddress || (isBn ? 'পাংশা, রাজবাড়ী' : 'Pangsha, Rajbari'),
      sloganBn: globalDefaults.sloganBn,
      sloganEn: globalDefaults.sloganEn,
      regNumber: globalDefaults.regNumber,
      certificateTitleBn: globalDefaults.certificateTitleBn,
      certificateTitleEn: globalDefaults.certificateTitleEn,
      partnerName: c.partnerName,
      partnerNameEn: c.partnerNameEn || '',
      fatherName: c.fatherName,
      address: c.address,
      partnerId: c.partnerId,
      partnerStatusTitle: defaultStatusTitle,
      admissionDate: c.admissionDate,
      issueDate: c.issueDate,
      certificateNumber: c.certificateNumber,
      declarationTextBn: globalDefaults.declarationTextBn,
      declarationTextEn: globalDefaults.declarationTextEn,
      photoUrl: c.photoUrl || '',
      logoUrl: globalDefaults.logoUrl || '',
      themeColor: globalDefaults.themeColor,
      watermarkEnabled: globalDefaults.watermarkEnabled,
      watermarkText: globalDefaults.watermarkText,
      watermarkOpacity: globalDefaults.watermarkOpacity,
      showChairmanSignature: globalDefaults.showChairmanSignature,
      chairmanName: globalDefaults.chairmanName,
      chairmanTitle: globalDefaults.chairmanTitle,
      chairmanSignatureUrl: globalDefaults.chairmanSignatureUrl || '',
      showMdSignature: globalDefaults.showMdSignature,
      mdName: globalDefaults.mdName,
      mdTitle: globalDefaults.mdTitle,
      mdSignatureUrl: globalDefaults.mdSignatureUrl || '',
      showOfficialSeal: globalDefaults.showOfficialSeal,
      sealText: globalDefaults.sealText,
    };
  };

  // Custom settings loaded from localStorage if previously customized
  const [customSettings, setCustomSettings] = useState<PartnerCertificateCustomSettings | null>(() => {
    if (!targetPartnerId) return null;
    try {
      const saved = localStorage.getItem(`bbl_custom_cert_${targetPartnerId}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });

  // If partner is passed and no certificate existed yet, try to auto-generate
  useEffect(() => {
    if (!cert && partner && partner.status === 'ACTIVE') {
      partnerCertificateService
        .generateCertificate({
          partnerId: partner.id,
          actor: isAdmin
            ? isBn ? 'সমিতি পরিচালনা পর্ষদ' : 'Managing Committee'
            : isBn ? `${partner.partnerName} (অংশীদার)` : `${partner.partnerNameEn || partner.partnerName} (Partner)`,
        })
        .then((res) => {
          if (res.success && res.certificate) {
            setCert(res.certificate);
          }
        });
    }
  }, [cert, partner, isAdmin, isBn]);

  // Sync customSettings once cert is available
  useEffect(() => {
    if (cert && !customSettings) {
      try {
        const saved = localStorage.getItem(`bbl_custom_cert_${cert.partnerId}`);
        if (saved) {
          setCustomSettings(JSON.parse(saved));
          return;
        }
      } catch {}
      setCustomSettings(getDefaultSettings(cert));
    }
  }, [cert, customSettings]);

  // Check initial deposit restriction: must have paid 10,000 to view certificate
  if (!isAdmin && !hasPaidInitialDeposit) {
    return (
      <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 font-bengali animate-fadeIn overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 text-center space-y-4 shadow-2xl border border-slate-200">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto shadow-xs">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-black text-slate-900">
              {isBn ? 'অংশীদারিত্ব সনদপত্র এখনও সংরক্ষিত' : 'Partner Certificate Locked'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isBn
                ? 'সমিতির নিয়ম অনুযায়ী প্রাথমিক মূলধন জমা (১০,০০০ টাকা) সম্পূর্ণ পরিশোধিত হওয়ার পরই কেবল অফিশিয়াল অংশীদারিত্ব সনদপত্র সক্রিয় ও প্রদান করা হয়।'
                : 'Per society policy, the official Partner Certificate is activated only after completing the initial capital deposit target (৳ 10,000).'}
            </p>
          </div>
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-2 text-left">
            <div className="flex justify-between">
              <span className="text-slate-500">
                {isBn ? 'নির্ধারিত প্রাথমিক মূলধন:' : 'Required Initial Capital:'}
              </span>
              <span className="font-bold font-mono">{formatCurrency(10000, lang)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">
                {isBn ? 'আপনার বর্তমান প্রাথমিক জমা:' : 'Your Current Initial Deposit:'}
              </span>
              <span className="font-black text-emerald-700 font-mono">{formatCurrency(initialPaid, lang)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold">
              <span className="text-slate-700">
                {isBn ? 'অবশিষ্ট প্রয়োজনীয় জমা:' : 'Remaining Required:'}
              </span>
              <span className="text-rose-600 font-mono">{formatCurrency(Math.max(0, 10000 - initialPaid), lang)}</span>
            </div>
          </div>
          <p className="text-[11px] text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200 leading-relaxed">
            {isBn
              ? '💡 অনুগ্রহ করে আপনার ড্যাশবোর্ড থেকে প্রাথমিক মূলধন ডিপোজিট সম্পন্ন করুন। অনুমোদন করলেই স্বয়ংক্রিয়ভাবে আপনার সনদপত্র উন্মুক্ত হয়ে যাবে।'
              : '💡 Please complete your initial deposit from your dashboard. Your certificate will unlock automatically once approved.'}
          </p>
          <button
            onClick={onClose}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
          </div>
        </div>
      </ModalPortal>
    );
  }

  if (!cert) {
    return (
      <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 font-bengali">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Award className="w-6 h-6 animate-pulse" />
            </div>
            <h3 className="text-base font-black text-slate-900">
              {isBn ? 'সনদপত্র লোড হচ্ছে...' : 'Loading Certificate...'}
            </h3>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'অংশীদারের তথ্য যাচাই করে অফিসিয়াল সনদপত্র প্রস্তুত করা হচ্ছে। অনুগ্রহ করে অপেক্ষা করুন।'
                : 'Verifying partner details and preparing the official certificate. Please wait.'}
            </p>
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              {isBn ? 'বন্ধ করুন' : 'Close'}
            </button>
          </div>
        </div>
      </ModalPortal>
    );
  }

  const handlePrint = () => {
    setIsPrinting(true);
    partnerCertificateService.logCertificateAction(
      cert.certificateNumber,
      'PRINTED',
      isAdmin
        ? isBn ? 'সমিতি পরিচালনা পর্ষদ' : 'Managing Committee'
        : isBn ? `${cert.partnerName} (অংশীদার)` : `${cert.partnerNameEn || cert.partnerName} (Partner)`
    );

    setTimeout(() => {
      window.print();
      setIsPrinting(false);
    }, 250);
  };

  const handleDownload = () => {
    partnerCertificateService.logCertificateAction(
      cert.certificateNumber,
      'DOWNLOADED',
      isAdmin
        ? isBn ? 'সমিতি পরিচালনা পর্ষদ' : 'Managing Committee'
        : isBn ? `${cert.partnerName} (অংশীদার)` : `${cert.partnerNameEn || cert.partnerName} (Partner)`
    );
    window.print();
  };

  const handleSaveCustomization = () => {
    if (!customSettings) return;
    try {
      localStorage.setItem(`bbl_custom_cert_${cert.partnerId}`, JSON.stringify(customSettings));
      setFeedback(
        isBn ? 'সনদপত্রের সকল পরিবর্তন সফলভাবে সংরক্ষিত হয়েছে!' : 'Certificate customizations saved successfully!'
      );
      setTimeout(() => setFeedback(null), 3000);
    } catch {
      setFeedback(
        isBn
          ? 'ছবি আকার বড় হওয়ায় লোকালে সংরক্ষণ সীমা অতিক্রম করেছে, তবে সরাসরি প্রিন্ট করতে পারবেন।'
          : 'Image size exceeded local storage quota, though you can still print directly.'
      );
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleResetCustomization = () => {
    const def = getDefaultSettings(cert);
    setCustomSettings(def);
    try {
      localStorage.removeItem(`bbl_custom_cert_${cert.partnerId}`);
    } catch {}
    setFeedback(
      isBn ? 'সনদপত্রটি মূল ডিফল্ট ফরম্যাটে রিসেট করা হয়েছে।' : 'Certificate reset to default template.'
    );
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleRevokeConfirm = () => {
    const res = partnerCertificateService.revokeCertificate(
      cert.certificateNumber,
      revokeReason,
      isBn ? 'সমিতি পরিচালনা পর্ষদ' : 'Managing Committee'
    );

    if (res.success) {
      const updated = partnerCertificateService.getCertificateByNumber(cert.certificateNumber);
      if (updated) {
        setCert(updated);
      }
      setFeedback(isBn ? 'সনদপত্রটি সফলভাবে বাতিল করা হয়েছে।' : 'Certificate revoked successfully.');
      setShowRevokeModal(false);
      if (onRefresh) onRefresh();
    } else {
      setFeedback(res.message);
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  const handleReissue = async () => {
    const res = await partnerCertificateService.reissueCertificate(
      cert.partnerId,
      isBn ? 'সমিতি পরিচালনা পর্ষদ' : 'Managing Committee',
      isBn ? 'প্রাতিষ্ঠানিক অনুরোধে নতুন সংস্করণ ইস্যু' : 'Re-issued per institutional request'
    );

    if (res.success && res.certificate) {
      setCert(res.certificate);
      setFeedback(isBn ? 'নতুন সনদপত্র সফলভাবে ইস্যু করা হয়েছে!' : 'New certificate issued successfully!');
      if (onRefresh) onRefresh();
    } else {
      setFeedback(res.message);
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  // Image Upload helper (with auto-compression)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'photoUrl' | 'logoUrl' | 'chairmanSignatureUrl' | 'mdSignatureUrl') => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.type.startsWith('image/')) {
        try {
          const compressed = await compressImageFile(file, 640, 640, 0.7);
          if (compressed) {
            setCustomSettings((prev) => (prev ? { ...prev, [field]: compressed } : null));
            return;
          }
        } catch {
          // Fallback below
        }
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setCustomSettings((prev) => (prev ? { ...prev, [field]: reader.result as string } : null));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-6xl w-full p-3.5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[94dvh] flex flex-col">
        {/* Top Header Actions Bar (Hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center border border-amber-200 shrink-0">
              <Award className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900">
                  {isBn ? 'অংশীদারিত্ব সনদপত্র' : 'BBL Partner Certificate'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-blue-50 text-blue-800 border border-blue-200">
                  {cert.certificateNumber}
                </span>
                {cert.status === 'REVOKED' ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                    {isBn ? 'বাতিলকৃত' : 'Revoked'}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    {isBn ? 'বৈধ ও অনুমোদিত' : 'Valid & Approved'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {isBn ? 'অংশীদার' : 'Partner'}:{' '}
                <strong className="text-slate-800">
                  {isBn ? cert.partnerName : cert.partnerNameEn || cert.partnerName}
                </strong>{' '}
                ({cert.partnerId}) • {isBn ? 'ইস্যু তারিখ' : 'Issued'}: {cert.issueDate}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Customizer / Editor Toggle Button */}
            <button
              onClick={() => setIsEditorOpen(!isEditorOpen)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
                isEditorOpen
                  ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-sm'
                  : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {isEditorOpen
                  ? isBn ? 'এডিটর বন্ধ করুন' : 'Close Editor'
                  : isBn ? 'সনদপত্র এডিট ও কাস্টমাইজ' : 'Customize Certificate'}
              </span>
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              disabled={isPrinting}
              className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isBn ? 'প্রিন্ট করুন' : 'Print'}</span>
            </button>

            {/* Download PDF Button */}
            <button
              onClick={handleDownload}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isBn ? 'PDF ডাউনলোড' : 'Download PDF'}</span>
            </button>

            {/* Authority Management Actions */}
            {isAdmin && (
              <>
                <button
                  onClick={handleReissue}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-slate-200"
                  title={isBn ? 'নতুন সংস্করণ পুনঃইস্যু' : 'Reissue New Version'}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isBn ? 'পুনঃইস্যু' : 'Reissue'}</span>
                </button>
                {cert.status !== 'REVOKED' && (
                  <button
                    onClick={() => setShowRevokeModal(true)}
                    className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-rose-200"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{isBn ? 'বাতিল' : 'Revoke'}</span>
                  </button>
                )}
              </>
            )}

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Feedback Alert Banner */}
        {feedback && (
          <div className="no-print p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{feedback}</span>
            </div>
            <button onClick={() => setFeedback(null)} className="text-emerald-700 hover:text-emerald-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* =================================================================== */}
        {/* INTERACTIVE LIVE CUSTOMIZER DRAWER / ACCORDION                      */}
        {/* =================================================================== */}
        {isEditorOpen && customSettings && (
          <div className="no-print bg-slate-50 border border-amber-300 rounded-2xl p-4 shadow-sm space-y-3 animate-fadeIn">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-600" />
                <span className="font-bold text-slate-900 text-xs">
                  {isBn
                    ? 'লাইভ সনদপত্র এডিটর (লেখা, ছবি, ব্যাকগ্রাউন্ড ওয়াটারমার্ক, স্বাক্ষর ও ডিজাইন পরিবর্তন করুন)'
                    : 'Live Certificate Editor (Customize text, photo, background watermark, signatures, and theme)'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveCustomization}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                >
                  <Save className="w-3 h-3" />
                  <span>{isBn ? 'পরিবর্তন সংরক্ষণ করুন' : 'Save Changes'}</span>
                </button>
                <button
                  onClick={handleResetCustomization}
                  className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isBn ? 'ডিফল্টে রিসেট' : 'Reset to Default'}</span>
                </button>
              </div>
            </div>

            {/* Editor Sub-Tabs */}
            <div className="flex flex-wrap gap-1.5 text-xs">
              <button
                onClick={() => setEditorTab('TEXT')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorTab === 'TEXT' ? 'bg-amber-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Type className="w-3 h-3" />
                <span>{isBn ? 'লেখা ও বিবরণ' : 'Text & Details'}</span>
              </button>
              <button
                onClick={() => setEditorTab('MEDIA')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorTab === 'MEDIA' ? 'bg-amber-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                <span>{isBn ? 'লোগো ও ছবি' : 'Logo & Photo'}</span>
              </button>
              <button
                onClick={() => setEditorTab('WATERMARK')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorTab === 'WATERMARK' ? 'bg-amber-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>{isBn ? 'ঝাপসা লোগো ও ওয়াটারমার্ক' : 'Background & Watermark'}</span>
              </button>
              <button
                onClick={() => setEditorTab('SIGNATURE')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorTab === 'SIGNATURE' ? 'bg-amber-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <PenTool className="w-3 h-3" />
                <span>{isBn ? 'স্বাক্ষর ও সিল' : 'Signatures & Seal'}</span>
              </button>
              <button
                onClick={() => setEditorTab('THEME')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer ${
                  editorTab === 'THEME' ? 'bg-amber-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Palette className="w-3 h-3" />
                <span>{isBn ? 'থিম ও কালার' : 'Theme & Colors'}</span>
              </button>
            </div>

            {/* TAB 1: TEXT EDITING */}
            {editorTab === 'TEXT' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs pt-1">
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'সমিতির নাম (বাংলা)' : 'Society Name (Bengali)'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.somitiNameBn}
                    onChange={(e) => setCustomSettings({ ...customSettings, somitiNameBn: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'সমিতির নাম (ইংরেজি)' : 'Society Name (English)'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.somitiNameEn}
                    onChange={(e) => setCustomSettings({ ...customSettings, somitiNameEn: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'স্লোগান' : 'Slogan'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.sloganBn}
                    onChange={(e) => setCustomSettings({ ...customSettings, sloganBn: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'সনদের মূল শিরোনাম' : 'Certificate Title'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.certificateTitleBn}
                    onChange={(e) => setCustomSettings({ ...customSettings, certificateTitleBn: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'অংশীদারের নাম (বাংলা)' : 'Partner Name (Bengali)'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.partnerName}
                    onChange={(e) => setCustomSettings({ ...customSettings, partnerName: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'অংশীদারের নাম (ইংরেজি)' : 'Partner Name (English)'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.partnerNameEn}
                    onChange={(e) => setCustomSettings({ ...customSettings, partnerNameEn: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'পিতা / স্বামীর নাম' : 'Father / Spouse Name'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.fatherName}
                    onChange={(e) => setCustomSettings({ ...customSettings, fatherName: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.address}
                    onChange={(e) => setCustomSettings({ ...customSettings, address: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'অংশীদার স্থিতি' : 'Partner Status Badge'}
                  </label>
                  <select
                    value={customSettings.partnerStatusTitle}
                    onChange={(e) => setCustomSettings({ ...customSettings, partnerStatusTitle: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                  >
                    <option value="নিয়মিত অংশীদার (Running Partner)">{isBn ? 'নিয়মিত অংশীদার' : 'Running Partner'}</option>
                    <option value="অনিয়মিত অংশীদার (Irregular Partner)">{isBn ? 'অনিয়মিত অংশীদার' : 'Irregular Partner'}</option>
                    <option value="সাময়িক অংশীদার (Provisional Partner)">{isBn ? 'সাময়িক অংশীদার' : 'Provisional Partner'}</option>
                    <option value="আজীবন অংশীদার (Life VIP Partner)">{isBn ? 'আজীবন অংশীদার' : 'Life VIP Partner'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'সনদ নং' : 'Certificate No.'}
                  </label>
                  <input
                    type="text"
                    value={customSettings.certificateNumber}
                    onChange={(e) => setCustomSettings({ ...customSettings, certificateNumber: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'ইস্যু তারিখ' : 'Issue Date'}
                  </label>
                  <input
                    type="date"
                    value={customSettings.issueDate}
                    onChange={(e) => setCustomSettings({ ...customSettings, issueDate: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'ভর্তির তারিখ' : 'Admission Date'}
                  </label>
                  <input
                    type="date"
                    value={customSettings.admissionDate}
                    onChange={(e) => setCustomSettings({ ...customSettings, admissionDate: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2 md:col-span-3">
                  <label className="block text-slate-600 font-bold mb-1">
                    {isBn ? 'মূল প্রত্যয়ন বক্তব্য' : 'Declaration Statement'}
                  </label>
                  <textarea
                    rows={2}
                    value={customSettings.declarationTextBn}
                    onChange={(e) => setCustomSettings({ ...customSettings, declarationTextBn: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: LOGO & PHOTO */}
            {editorTab === 'MEDIA' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-1">
                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-blue-600" />
                    <span>{isBn ? 'অংশীদারের পাসপোর্ট ছবি' : 'Partner Passport Photo'}</span>
                  </h4>
                  {customSettings.photoUrl ? (
                    <div className="flex items-center gap-3">
                      <img src={customSettings.photoUrl} alt="Partner" className="w-16 h-20 object-cover rounded-lg border border-slate-300" />
                      <button
                        onClick={() => setCustomSettings({ ...customSettings, photoUrl: '' })}
                        className="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded text-xs font-bold"
                      >
                        {isBn ? 'ছবি সরান' : 'Remove Photo'}
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 border-2 border-dashed border-slate-200 rounded-lg text-center text-slate-500">
                      {isBn ? 'ছবি যুক্ত করা নেই (ডিফল্ট মনোগ্রাম প্রদর্শিত হবে)' : 'No photo set (default monogram will appear)'}
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="block text-slate-500 text-[11px]">
                      {isBn ? 'ছবির সরাসরি ওয়েব লিংক' : 'Direct Image URL'}
                    </label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={customSettings.photoUrl}
                      onChange={(e) => setCustomSettings({ ...customSettings, photoUrl: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px] mb-1">
                      {isBn ? 'অথবা কম্পিউটার/ফোন থেকে ছবি আপলোড করুন' : 'Or upload photo from device'}
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'photoUrl')}
                      className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                    />
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-600" />
                    <span>{isBn ? 'সমিতির অফিসিয়াল লোগো' : 'Society Official Logo'}</span>
                  </h4>
                  {customSettings.logoUrl ? (
                    <div className="flex items-center gap-3">
                      <img src={customSettings.logoUrl} alt="Logo" className="w-16 h-16 object-contain rounded-lg border border-slate-300 bg-slate-50 p-1" />
                      <button
                        onClick={() => setCustomSettings({ ...customSettings, logoUrl: '' })}
                        className="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded text-xs font-bold"
                      >
                        {isBn ? 'ডিফল্ট লোগোতে ফিরুন' : 'Restore Default Logo'}
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 border-2 border-dashed border-slate-200 rounded-lg text-center text-slate-500">
                      {isBn ? 'ডিফল্ট BBL লোগো সক্রিয় রয়েছে' : 'Default BBL logo is active'}
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="block text-slate-500 text-[11px]">
                      {isBn ? 'লোগো ওয়েব লিংক' : 'Logo Image URL'}
                    </label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={customSettings.logoUrl}
                      onChange={(e) => setCustomSettings({ ...customSettings, logoUrl: e.target.value })}
                      className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px] mb-1">
                      {isBn ? 'অথবা নতুন লোগো আপলোড করুন' : 'Or upload new logo'}
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'logoUrl')}
                      className="text-xs text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-amber-50 file:text-amber-800 hover:file:bg-amber-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: WATERMARK */}
            {editorTab === 'WATERMARK' && (
              <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-slate-900">
                      {isBn ? 'ব্যাকগ্রাউন্ড ঝাপসা লোগো ও ওয়াটারমার্ক' : 'Background Faint Logo & Watermark'}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {isBn ? 'সনদপত্রের পেছনে হালকা দৃশ্যমান ব্যাকগ্রাউন্ড ওয়াটারমার্ক নিয়ন্ত্রণ করুন' : 'Control the subtle background watermark behind the certificate'}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customSettings.watermarkEnabled}
                      onChange={(e) => setCustomSettings({ ...customSettings, watermarkEnabled: e.target.checked })}
                      className="w-4 h-4 text-amber-600 rounded"
                    />
                    <span className="font-bold text-slate-800 text-xs">
                      {isBn ? 'ওয়াটারমার্ক সক্রিয়' : 'Enable Watermark'}
                    </span>
                  </label>
                </div>

                {customSettings.watermarkEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                    <div>
                      <label className="block text-slate-600 font-bold mb-1">
                        {isBn ? 'ওয়াটারমার্ক টেক্সট' : 'Watermark Text'}
                      </label>
                      <input
                        type="text"
                        value={customSettings.watermarkText}
                        onChange={(e) => setCustomSettings({ ...customSettings, watermarkText: e.target.value })}
                        className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <label className="text-slate-600 font-bold">
                          {isBn ? 'ঝাপসা লোগোর দৃশ্যমানতা' : 'Watermark Opacity'}
                        </label>
                        <span className="font-mono font-bold text-amber-700">
                          {Math.round(customSettings.watermarkOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.01"
                        max="0.25"
                        step="0.005"
                        value={customSettings.watermarkOpacity}
                        onChange={(e) => setCustomSettings({ ...customSettings, watermarkOpacity: parseFloat(e.target.value) })}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-600"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                        <span>{isBn ? 'হালকা' : 'Light'}</span>
                        <span>{isBn ? 'মাঝারি' : 'Medium'}</span>
                        <span>{isBn ? 'স্পষ্ট' : 'Clear'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: SIGNATURES & SEAL */}
            {editorTab === 'SIGNATURE' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                {/* Chairman */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {isBn ? 'সভাপতি / চেয়ারম্যান স্বাক্ষর' : 'Chairman Signature'}
                    </span>
                    <input
                      type="checkbox"
                      checked={customSettings.showChairmanSignature}
                      onChange={(e) => setCustomSettings({ ...customSettings, showChairmanSignature: e.target.checked })}
                      className="w-4 h-4 text-blue-600 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px]">{isBn ? 'নাম' : 'Name'}</label>
                    <input
                      type="text"
                      value={customSettings.chairmanName}
                      onChange={(e) => setCustomSettings({ ...customSettings, chairmanName: e.target.value })}
                      className="w-full p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px]">{isBn ? 'পদবি' : 'Designation'}</label>
                    <input
                      type="text"
                      value={customSettings.chairmanTitle}
                      onChange={(e) => setCustomSettings({ ...customSettings, chairmanTitle: e.target.value })}
                      className="w-full p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[10px] mb-1">
                      {isBn ? 'কাস্টম স্বাক্ষর ছবি (ঐচ্ছিক)' : 'Custom Signature Image (Optional)'}
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'chairmanSignatureUrl')}
                      className="text-[11px] text-slate-600 file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[10px] file:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Official Seal */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {isBn ? 'অফিসিয়াল মোমের সিলমোহর' : 'Official Wax Seal'}
                    </span>
                    <input
                      type="checkbox"
                      checked={customSettings.showOfficialSeal}
                      onChange={(e) => setCustomSettings({ ...customSettings, showOfficialSeal: e.target.checked })}
                      className="w-4 h-4 text-amber-600 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px]">{isBn ? 'সিলের টেক্সট' : 'Seal Text'}</label>
                    <input
                      type="text"
                      value={customSettings.sealText}
                      onChange={(e) => setCustomSettings({ ...customSettings, sealText: e.target.value })}
                      className="w-full p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono"
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 leading-tight">
                    {isBn
                      ? 'সিল অন রাখলে গোল্ড ও ক্রিমসন এমবসড মোমের সিলমোহর প্রদর্শিত হবে। আনচেক করলে ফিজিক্যাল রাবার সিল মারার ফাঁকা স্থান থাকবে।'
                      : 'Keep enabled to show the embossed seal. Uncheck to leave blank space for a physical stamp.'}
                  </p>
                </div>

                {/* Managing Director */}
                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {isBn ? 'ব্যবস্থাপনা পরিচালক স্বাক্ষর' : 'Managing Director Signature'}
                    </span>
                    <input
                      type="checkbox"
                      checked={customSettings.showMdSignature}
                      onChange={(e) => setCustomSettings({ ...customSettings, showMdSignature: e.target.checked })}
                      className="w-4 h-4 text-emerald-600 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px]">{isBn ? 'নাম' : 'Name'}</label>
                    <input
                      type="text"
                      value={customSettings.mdName}
                      onChange={(e) => setCustomSettings({ ...customSettings, mdName: e.target.value })}
                      className="w-full p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[11px]">{isBn ? 'পদবি' : 'Designation'}</label>
                    <input
                      type="text"
                      value={customSettings.mdTitle}
                      onChange={(e) => setCustomSettings({ ...customSettings, mdTitle: e.target.value })}
                      className="w-full p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 text-[10px] mb-1">
                      {isBn ? 'কাস্টম স্বাক্ষর ছবি (ঐচ্ছিক)' : 'Custom Signature Image (Optional)'}
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'mdSignatureUrl')}
                      className="text-[11px] text-slate-600 file:mr-2 file:py-0.5 file:px-2 file:rounded file:border-0 file:text-[10px] file:bg-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: THEME & COLOR */}
            {editorTab === 'THEME' && (
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-3 text-xs">
                <h4 className="font-bold text-slate-900">
                  {isBn ? 'সার্টিফিকেট বর্ডার ও থিম প্যালেট নির্বাচন' : 'Select Certificate Border & Theme Palette'}
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    onClick={() => setCustomSettings({ ...customSettings, themeColor: 'NAVY_GOLD' })}
                    className={`p-3 rounded-xl border-2 text-left space-y-1 transition-all cursor-pointer ${
                      customSettings.themeColor === 'NAVY_GOLD' ? 'border-[#D4AF37] bg-slate-900 text-white shadow-md' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="w-full h-3 rounded bg-[#0F2942] border border-[#D4AF37]" />
                    <span className="font-bold text-xs block">{isBn ? 'রয়্যাল নেভি ও গোল্ড' : 'Royal Navy & Gold'}</span>
                    <span className="text-[10px] opacity-75 block">{isBn ? 'ক্লাসিক ব্যাংকিং স্টাইল' : 'Classic banking style'}</span>
                  </button>

                  <button
                    onClick={() => setCustomSettings({ ...customSettings, themeColor: 'EMERALD_GOLD' })}
                    className={`p-3 rounded-xl border-2 text-left space-y-1 transition-all cursor-pointer ${
                      customSettings.themeColor === 'EMERALD_GOLD' ? 'border-[#F59E0B] bg-emerald-950 text-white shadow-md' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="w-full h-3 rounded bg-[#064E3B] border border-[#F59E0B]" />
                    <span className="font-bold text-xs block">{isBn ? 'এমারেল্ড গ্রিন ও গোল্ড' : 'Emerald Green & Gold'}</span>
                    <span className="text-[10px] opacity-75 block">{isBn ? 'সমবায় ঐতিহ্যবাহী গ্রিন' : 'Traditional cooperative green'}</span>
                  </button>

                  <button
                    onClick={() => setCustomSettings({ ...customSettings, themeColor: 'CRIMSON_GOLD' })}
                    className={`p-3 rounded-xl border-2 text-left space-y-1 transition-all cursor-pointer ${
                      customSettings.themeColor === 'CRIMSON_GOLD' ? 'border-[#F59E0B] bg-red-950 text-white shadow-md' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="w-full h-3 rounded bg-[#7F1D1D] border border-[#F59E0B]" />
                    <span className="font-bold text-xs block">{isBn ? 'রয়্যাল ক্রিমসন ও গোল্ড' : 'Royal Crimson & Gold'}</span>
                    <span className="text-[10px] opacity-75 block">{isBn ? 'মর্যাদাপূর্ণ মেরুন থিম' : 'Prestigious maroon theme'}</span>
                  </button>

                  <button
                    onClick={() => setCustomSettings({ ...customSettings, themeColor: 'SLATE_GOLD' })}
                    className={`p-3 rounded-xl border-2 text-left space-y-1 transition-all cursor-pointer ${
                      customSettings.themeColor === 'SLATE_GOLD' ? 'border-[#D4AF37] bg-slate-800 text-white shadow-md' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="w-full h-3 rounded bg-[#1E293B] border border-[#D4AF37]" />
                    <span className="font-bold text-xs block">{isBn ? 'ক্লাসিক স্লেট ও সিলভার' : 'Classic Slate & Silver'}</span>
                    <span className="text-[10px] opacity-75 block">{isBn ? 'মিনিমালিস্ট এলিগেন্ট' : 'Minimalist elegant'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Certificate Printable Canvas Component with Live Custom Settings */}
        <div className="flex-1 overflow-auto bg-slate-200/60 p-2 sm:p-4 rounded-2xl border border-slate-300/80 flex items-center justify-center">
          <PartnerCertificateDocument
            certificate={cert}
            customSettings={customSettings || undefined}
            lang={lang}
          />
        </div>

        {/* Revoke Confirmation Modal */}
        {showRevokeModal && (
          <div className="fixed inset-0 z-[90] bg-black/60 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl space-y-4">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="w-6 h-6" />
                <h4 className="text-base font-black">
                  {isBn ? 'সনদপত্র বাতিল নিশ্চিতকরণ' : 'Confirm Certificate Revocation'}
                </h4>
              </div>
              <p className="text-xs text-slate-600">
                {isBn ? (
                  <>
                    আপনি কি নিশ্চিত যে আপনি সনদপত্র নং <strong>{cert.certificateNumber}</strong> বাতিল করতে চান?
                  </>
                ) : (
                  <>
                    Are you sure you want to revoke certificate no. <strong>{cert.certificateNumber}</strong>?
                  </>
                )}
              </p>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'বাতিলের সুনির্দিষ্ট কারণ' : 'Specific Reason for Revocation'}
                </label>
                <textarea
                  rows={3}
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setShowRevokeModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
                >
                  {isBn ? 'ফিরে যান' : 'Go Back'}
                </button>
                <button
                  onClick={handleRevokeConfirm}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold"
                >
                  {isBn ? 'হ্যাঁ, বাতিল করুন' : 'Yes, Revoke'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
};
