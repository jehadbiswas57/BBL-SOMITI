import React from 'react';
import { PartnerCertificateRecord, PartnerCertificateCustomSettings } from '../../types/partnerCertificate';
import { Language } from '../../types';
import { Award, Shield } from 'lucide-react';

interface PartnerCertificateDocumentProps {
  certificate: PartnerCertificateRecord;
  customSettings?: PartnerCertificateCustomSettings;
  lang?: Language;
  somitiNameBn?: string;
  somitiNameEn?: string;
  logoUrl?: string | null;
  watermarkText?: string;
  showPrintBorder?: boolean;
}

export const PartnerCertificateDocument: React.FC<PartnerCertificateDocumentProps> = ({
  certificate,
  customSettings,
  lang = 'bn',
  somitiNameBn = 'বিবিএল বহুমুখী সমবায় সমিতি',
  somitiNameEn = 'BBL Multipurpose Cooperative Society',
  logoUrl,
  watermarkText = 'BBL SOMITI',
  showPrintBorder = true,
}) => {
  const isBn = lang === 'bn';
  const isRevoked = certificate.status === 'REVOKED';

  // Effective settings: from customSettings or global defaults
  const effectiveSomitiBn = customSettings?.somitiNameBn || somitiNameBn;
  const effectiveSomitiEn = customSettings?.somitiNameEn || somitiNameEn;
  const effectiveSomitiAddress = customSettings?.somitiAddress || (isBn ? 'পাংশা, রাজবাড়ী' : 'Pangsha, Rajbari');
  const effectiveSloganBn = customSettings?.sloganBn || 'সততা • সেবা • একতা • প্রগতি';
  const effectiveSloganEn = customSettings?.sloganEn || 'Honesty • Service • Unity • Progress';
  const effectiveRegNo = customSettings?.regNumber || (isBn ? 'সম/রাজ-০০৮১/২০২৪' : 'COOP/RAJ-0081/2024');
  const effectiveTitleBn = customSettings?.certificateTitleBn || 'অংশীদারিত্ব সদস্যপদ সনদপত্র';
  const effectiveTitleEn = customSettings?.certificateTitleEn || 'PARTNER CERTIFICATE';

  const effectivePartnerName = customSettings?.partnerName || certificate.partnerName;
  const effectivePartnerNameEn = customSettings?.partnerNameEn || certificate.partnerNameEn || '';
  const effectiveFatherName = customSettings?.fatherName || certificate.fatherName;
  const effectiveAddress = customSettings?.address || certificate.address;
  const effectivePartnerId = customSettings?.partnerId || certificate.partnerId;
  const effectiveStatusTitle =
    customSettings?.partnerStatusTitle ||
    (isRevoked
      ? isBn ? 'বাতিলকৃত অংশীদার' : 'Revoked Partner'
      : isBn ? 'নিয়মিত অংশীদার' : 'Running Partner');
  const effectiveAdmissionDate = customSettings?.admissionDate || certificate.admissionDate;
  const effectiveIssueDate = customSettings?.issueDate || certificate.issueDate;
  const effectiveCertNo = customSettings?.certificateNumber || certificate.certificateNumber;

  const effectiveDeclarationBn = customSettings?.declarationTextBn ||
    `এই মর্মে প্রত্যয়ন ও স্বীকৃতি প্রদান করা যাইতেছে যে, নিম্নোক্ত ব্যক্তি অত্র ${effectiveSomitiBn}-এর একজন সম্মানিত, সক্রিয় ও নিবন্ধিত অংশীদার (VIP Partner)। তিনি সমবায় আইন, বিধিমালা ও সমিতির সংবিধি মোতাবেক যৌথ বাণিজ্যিক প্রকল্পে প্রাতিষ্ঠানিক অংশীদারিত্ব লাভ করিয়াছেন:`;
  const effectiveDeclarationEn = customSettings?.declarationTextEn ||
    'This is to certify that the individual named above is an active, verified, and bona fide Partner of BBL Multipurpose Cooperative Society Ltd. (BBL SOMITI). Conferred with all rights, privileges, and institutional responsibilities pursuant to cooperative governance.';

  const effectivePhoto = customSettings?.photoUrl || certificate.photoUrl;
  const effectiveLogo = customSettings?.logoUrl || logoUrl;

  const effectiveTheme = customSettings?.themeColor || 'NAVY_GOLD';
  const effectiveWatermarkEnabled = customSettings?.watermarkEnabled ?? true;
  const effectiveWatermarkText = customSettings?.watermarkText || watermarkText;
  const effectiveWatermarkOpacity = customSettings?.watermarkOpacity ?? 0.045;

  const showChairmanSign = customSettings?.showChairmanSignature ?? true;
  const chairmanName = customSettings?.chairmanName || (isBn ? 'মো: হারুনুর রশিদ' : 'Md. Harunur Rashid');
  const chairmanTitle = customSettings?.chairmanTitle || (isBn ? 'সভাপতি' : 'Chairman');
  const chairmanSignatureUrl = customSettings?.chairmanSignatureUrl;

  const showMdSign = customSettings?.showMdSignature ?? true;
  const mdName = customSettings?.mdName || (isBn ? 'মো: জাহাঙ্গীর আলম' : 'Md. Jahangir Alam');
  const mdTitle = customSettings?.mdTitle || (isBn ? 'ব্যবস্থাপনা পরিচালক' : 'Managing Director');
  const mdSignatureUrl = customSettings?.mdSignatureUrl;

  const showSeal = customSettings?.showOfficialSeal ?? true;
  const sealText = customSettings?.sealText || 'OFFICIAL SEAL • BBL SOMITI';

  // Theme palettes
  const themeStyles = {
    NAVY_GOLD: {
      outerBorder: '#0F2942',
      accentGold: '#D4AF37',
      ribbonBg: 'from-[#0F2942] via-[#1E3A8A] to-[#0F2942]',
      titleColor: '#0F2942',
      innerBorder: '#047857',
    },
    EMERALD_GOLD: {
      outerBorder: '#064E3B',
      accentGold: '#F59E0B',
      ribbonBg: 'from-[#064E3B] via-[#047857] to-[#064E3B]',
      titleColor: '#064E3B',
      innerBorder: '#0F2942',
    },
    CRIMSON_GOLD: {
      outerBorder: '#7F1D1D',
      accentGold: '#F59E0B',
      ribbonBg: 'from-[#7F1D1D] via-[#991B1B] to-[#7F1D1D]',
      titleColor: '#7F1D1D',
      innerBorder: '#047857',
    },
    SLATE_GOLD: {
      outerBorder: '#1E293B',
      accentGold: '#D4AF37',
      ribbonBg: 'from-[#1E293B] via-[#334155] to-[#1E293B]',
      titleColor: '#0F172A',
      innerBorder: '#475569',
    },
  }[effectiveTheme];

  return (
    <div className="certificate-print-container font-sans text-slate-900 select-none">
      {/* Print Specific CSS */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 0;
          }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .certificate-print-container {
            width: 297mm !important;
            height: 210mm !important;
            max-width: 297mm !important;
            max-height: 210mm !important;
            padding: 0 !important;
            margin: 0 auto !important;
            page-break-after: avoid !important;
            page-break-inside: avoid !important;
            overflow: hidden !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* A4 Landscape Certificate Canvas */}
      <div
        className={`relative w-full max-w-[1080px] aspect-[1.414/1] mx-auto bg-[#FDFCF7] rounded-xs shadow-2xl p-6 sm:p-8 flex flex-col justify-between overflow-hidden transition-all`}
        style={{
          boxSizing: 'border-box',
          borderWidth: '12px',
          borderStyle: 'solid',
          borderColor: themeStyles.outerBorder,
          boxShadow: showPrintBorder ? `0 0 0 4px ${themeStyles.accentGold}` : undefined,
        }}
      >
        {/* Intricate Inner Ornamental Border */}
        <div
          className="absolute inset-2 border-2 pointer-events-none rounded-xs"
          style={{ borderColor: themeStyles.accentGold }}
        />
        <div
          className="absolute inset-3 border pointer-events-none rounded-xs opacity-50"
          style={{ borderColor: themeStyles.innerBorder }}
        />

        {/* 4 Corner Traditional Guilloche Ornaments */}
        <div
          className="absolute top-4 left-4 w-12 h-12 border-t-4 border-l-4 pointer-events-none flex items-start justify-start p-1"
          style={{ borderColor: themeStyles.accentGold }}
        >
          <div className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: themeStyles.outerBorder }} />
        </div>
        <div
          className="absolute top-4 right-4 w-12 h-12 border-t-4 border-r-4 pointer-events-none flex items-start justify-end p-1"
          style={{ borderColor: themeStyles.accentGold }}
        >
          <div className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: themeStyles.outerBorder }} />
        </div>
        <div
          className="absolute bottom-4 left-4 w-12 h-12 border-b-4 border-l-4 pointer-events-none flex items-end justify-start p-1"
          style={{ borderColor: themeStyles.accentGold }}
        >
          <div className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: themeStyles.outerBorder }} />
        </div>
        <div
          className="absolute bottom-4 right-4 w-12 h-12 border-b-4 border-r-4 pointer-events-none flex items-end justify-end p-1"
          style={{ borderColor: themeStyles.accentGold }}
        >
          <div className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: themeStyles.outerBorder }} />
        </div>

        {/* Central Subtle Watermark (Adjustable Opacity & Toggle) */}
        {effectiveWatermarkEnabled && (
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden transition-opacity"
            style={{ opacity: effectiveWatermarkOpacity }}
          >
            {effectiveLogo ? (
              <img
                src={effectiveLogo}
                alt="Watermark"
                className="w-[420px] h-[420px] object-contain grayscale"
              />
            ) : (
              <div className="w-[500px] h-[500px] rounded-full border-[28px] border-slate-900 flex flex-col items-center justify-center text-center p-8">
                <Award className="w-48 h-48 text-slate-900" />
                <span className="text-4xl font-black uppercase tracking-widest text-slate-900 mt-4">
                  {effectiveWatermarkText}
                </span>
                <span className="text-lg font-bold text-slate-900">{effectiveRegNo}</span>
              </div>
            )}
          </div>
        )}

        {/* Revoked Warning Diagonal Watermark Overlay */}
        {isRevoked && (
          <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none rotate-[-25deg]">
            <div className="px-12 py-3 bg-rose-600/90 text-white font-black text-3xl sm:text-4xl tracking-widest uppercase border-4 border-white shadow-2xl rounded-2xl">
              {isBn ? 'বাতিলকৃত' : 'REVOKED'}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* 1. TOP HEADER: LOGO, INSTITUTION & MOTTO                            */}
        {/* =================================================================== */}
        <div className="relative z-10 text-center space-y-1">
          {/* Top Reg & Issue Details Micro-Bar */}
          <div
            className="flex items-center justify-between text-[10px] sm:text-[11px] font-mono text-slate-600 px-4 pb-1 border-b"
            style={{ borderColor: `${themeStyles.accentGold}80` }}
          >
            <div className="flex items-center gap-1.5 font-bold" style={{ color: themeStyles.titleColor }}>
              <span>{isBn ? 'রেজিস্ট্রেশন নং' : 'Reg. No'}: {effectiveRegNo}</span>
              <span className="text-slate-300">•</span>
              <span className="text-emerald-800">
                {isBn ? 'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার অনুমোদিত' : 'Approved Cooperative Society'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold" style={{ color: themeStyles.titleColor }}>
                {isBn ? 'সনদ নং' : 'Certificate No'}:{' '}
                <strong className="text-amber-800 font-mono text-xs font-black">{effectiveCertNo}</strong>
              </span>
              <span className="text-slate-300">•</span>
              <span>
                {isBn ? 'ইস্যু তারিখ' : 'Issue Date'}:{' '}
                <strong className="text-slate-900 font-mono">{effectiveIssueDate}</strong>
              </span>
            </div>
          </div>

          {/* Main Institution Title with Somiti Logo */}
          <div className="pt-2 flex items-center justify-center gap-3">
            {effectiveLogo ? (
              <img
                src={effectiveLogo}
                alt="Somiti Logo"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-contain border-2 shadow-sm bg-white p-1"
                style={{ borderColor: themeStyles.accentGold }}
              />
            ) : (
              <div
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr text-white flex flex-col items-center justify-center border-2 shadow-sm font-black font-mono"
                style={{
                  backgroundColor: themeStyles.outerBorder,
                  borderColor: themeStyles.accentGold,
                }}
              >
                <span className="text-sm font-black tracking-tighter" style={{ color: themeStyles.accentGold }}>
                  BBL
                </span>
                <span className="text-[9px] uppercase tracking-widest text-emerald-300">SOMITI</span>
              </div>
            )}

            <div className="text-left font-bengali">
              <h1
                className="text-xl sm:text-2xl lg:text-[28px] font-black tracking-tight leading-none"
                style={{ color: themeStyles.titleColor }}
              >
                {isBn ? effectiveSomitiBn : effectiveSomitiEn}
              </h1>
              <p className="text-xs sm:text-sm font-serif font-bold text-slate-700 tracking-wide mt-0.5">
                {isBn ? effectiveSomitiEn : effectiveSomitiBn} • <span className="font-bengali">{effectiveSomitiAddress}</span>
              </p>
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] text-[#047857] font-semibold mt-0.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#047857]" />
                <span>{isBn ? effectiveSloganBn : effectiveSloganEn}</span>
              </div>
            </div>
          </div>

          {/* Ribbon Title Banner */}
          <div className="pt-2 flex items-center justify-center">
            <div
              className={`relative inline-block px-10 py-1.5 bg-gradient-to-r ${themeStyles.ribbonBg} text-white rounded-md shadow-md border-y-2`}
              style={{ borderColor: themeStyles.accentGold }}
            >
              <span className="text-xs sm:text-sm lg:text-base font-serif font-black tracking-[0.25em] uppercase text-[#FDE68A] block">
                {isBn ? effectiveTitleBn : effectiveTitleEn}
              </span>
              <span className="text-[11px] sm:text-xs font-bengali font-bold tracking-wider text-slate-100 block -mt-0.5">
                {isBn ? effectiveTitleEn : effectiveTitleBn}
              </span>
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* 2. BODY PARTICULARS & PARTNER PROFILE PHOTO (NO QR CODE)            */}
        {/* =================================================================== */}
        <div className="relative z-10 my-auto py-2 grid grid-cols-12 gap-4 items-center">
          {/* Left Column: Certified Statement and Detailed Particulars (9 cols) */}
          <div className="col-span-9 space-y-3 font-bengali">
            {/* Elegant Formal Proclamation */}
            <p className="text-[11px] sm:text-xs text-slate-800 leading-relaxed text-justify">
              {isBn ? effectiveDeclarationBn : effectiveDeclarationEn}
            </p>

            {/* Structured Particulars Box */}
            <div
              className="bg-white/95 rounded-xl border p-3 sm:p-3.5 shadow-2xs space-y-1.5 text-xs"
              style={{ borderColor: `${themeStyles.accentGold}80` }}
            >
              <div className="grid grid-cols-12 items-baseline py-0.5 border-b border-slate-100">
                <span className="col-span-4 text-slate-500 font-semibold text-[11px]">
                  {isBn ? 'অংশীদারের নাম:' : 'Partner Name:'}
                </span>
                <div className="col-span-8 flex items-baseline gap-2">
                  <span className="text-sm sm:text-base font-black" style={{ color: themeStyles.titleColor }}>
                    {isBn ? effectivePartnerName : effectivePartnerNameEn || effectivePartnerName}
                  </span>
                  {isBn && effectivePartnerNameEn && (
                    <span className="text-[11px] font-mono text-slate-600 font-bold uppercase">
                      ({effectivePartnerNameEn})
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-12 items-baseline py-0.5 border-b border-slate-100">
                <span className="col-span-4 text-slate-500 font-semibold text-[11px]">
                  {isBn ? 'পিতা / স্বামীর নাম:' : 'Father / Spouse Name:'}
                </span>
                <span className="col-span-8 font-bold text-slate-800 text-[11px] sm:text-xs">
                  {effectiveFatherName}
                </span>
              </div>

              <div className="grid grid-cols-12 items-baseline py-0.5 border-b border-slate-100">
                <span className="col-span-4 text-slate-500 font-semibold text-[11px]">
                  {isBn ? 'স্থায়ী ঠিকানা:' : 'Permanent Address:'}
                </span>
                <span className="col-span-8 text-slate-800 text-[11px] leading-snug">
                  {effectiveAddress}
                </span>
              </div>

              <div className="grid grid-cols-12 items-center py-0.5 pt-1 text-[11px]">
                <div className="col-span-4 flex items-center gap-1">
                  <span className="text-slate-500 font-semibold">
                    {isBn ? 'অংশীদার আইডি:' : 'Partner ID:'}
                  </span>
                  <span className="font-mono font-black text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {effectivePartnerId}
                  </span>
                </div>
                <div className="col-span-4 flex items-center gap-1">
                  <span className="text-slate-500 font-semibold">
                    {isBn ? 'ভর্তির তারিখ:' : 'Admission:'}
                  </span>
                  <span className="font-mono font-bold text-slate-900">{effectiveAdmissionDate}</span>
                </div>
                <div className="col-span-4 flex items-center justify-end gap-1">
                  <span className="text-slate-500 font-semibold">
                    {isBn ? 'অংশীদার স্থিতি:' : 'Status:'}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                      isRevoked
                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                        : effectiveStatusTitle.includes('অনিয়মিত') || effectiveStatusTitle.includes('Irregular')
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    }`}
                  >
                    {effectiveStatusTitle}
                  </span>
                </div>
              </div>
            </div>

            {/* Secondary Declaratory Note */}
            <p className="text-[9.5px] sm:text-[10px] text-slate-600 font-serif italic leading-tight">
              {isBn ? effectiveDeclarationEn : effectiveDeclarationBn}
            </p>
          </div>

          {/* Right Column: Framed Partner Passport Photo & Recognition Seal */}
          <div className="col-span-3 flex flex-col items-center justify-center space-y-2">
            {/* Passport Photo Frame */}
            <div
              className="relative p-1.5 rounded-xl shadow-md"
              style={{
                background: `linear-gradient(135deg, ${themeStyles.accentGold}, ${themeStyles.outerBorder}, ${themeStyles.accentGold})`,
              }}
            >
              <div className="w-28 h-36 sm:w-32 sm:h-40 bg-slate-100 rounded-lg overflow-hidden border-2 border-white flex items-center justify-center bg-cover bg-center">
                {effectivePhoto ? (
                  <img
                    src={effectivePhoto}
                    alt={effectivePartnerName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className="w-full h-full text-white flex flex-col items-center justify-center font-bold"
                    style={{ backgroundColor: themeStyles.outerBorder }}
                  >
                    <span className="text-3xl font-black">{effectivePartnerName.slice(0, 2)}</span>
                    <span className="text-[9px] uppercase tracking-wider mt-1" style={{ color: themeStyles.accentGold }}>
                      PARTNER
                    </span>
                  </div>
                )}
              </div>
              <div
                className="absolute -bottom-2 inset-x-2 text-[9px] font-mono font-black text-center py-0.5 rounded shadow-sm border"
                style={{
                  backgroundColor: themeStyles.outerBorder,
                  color: '#FDE68A',
                  borderColor: themeStyles.accentGold,
                }}
              >
                {effectivePartnerId}
              </div>
            </div>

            {/* Institutional Membership Verification Stamp */}
            <div className="flex items-center gap-1.5 pt-2 text-center text-slate-600">
              <Shield className="w-3.5 h-3.5 text-emerald-700" />
              <span className="text-[9px] font-mono font-bold tracking-tight uppercase">
                {isBn ? 'যাচাইকৃত অংশীদার রেকর্ড' : 'Verified Partner Record'}
              </span>
            </div>
          </div>
        </div>

        {/* =================================================================== */}
        {/* 3. BOTTOM FOOTER: 3 SIGNATURES & EMBOSSED OFFICIAL SEAL             */}
        {/* =================================================================== */}
        <div
          className="relative z-10 pt-2 border-t grid grid-cols-12 gap-2 items-end font-bengali"
          style={{ borderColor: `${themeStyles.accentGold}80` }}
        >
          {/* Chairman Signature (Left, 4 cols) */}
          <div className="col-span-4 text-center">
            <div className="h-10 flex items-end justify-center pb-0.5">
              {showChairmanSign && (
                chairmanSignatureUrl ? (
                  <img src={chairmanSignatureUrl} alt="Chairman Sign" className="h-8 max-w-[130px] object-contain" />
                ) : (
                  <svg className="w-32 h-8 text-blue-900" viewBox="0 0 160 40">
                    <path
                      d="M10 28 C 30 10, 45 35, 70 15 C 95 35, 120 5, 150 22 M35 25 Q 60 5 90 28"
                      fill="transparent"
                      stroke="#1E3A8A"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                )
              )}
            </div>
            <div className="border-t-2 border-slate-700 pt-0.5">
              <span className="text-[11px] sm:text-xs font-black text-slate-900 block">
                {chairmanName}
              </span>
              <span className="text-[9.5px] sm:text-[10px] text-slate-600 block">
                {chairmanTitle}
              </span>
            </div>
          </div>

          {/* Official Center Seal (Center, 4 cols) */}
          <div className="col-span-4 flex flex-col items-center justify-center">
            {showSeal ? (
              <div className="relative w-18 h-18 sm:w-20 sm:h-20 rounded-full bg-gradient-to-tr from-amber-700 via-amber-500 to-amber-300 p-0.5 shadow-lg border-2 border-amber-600 flex items-center justify-center text-center">
                <div className="w-full h-full rounded-full border border-dashed border-white bg-radial from-[#991B1B] to-[#7F1D1D] text-white flex flex-col items-center justify-center p-1 shadow-inner">
                  <Award className="w-4 h-4 text-[#FDE68A]" />
                  <span className="text-[7.5px] font-black uppercase tracking-tighter text-[#FDE68A] leading-tight">
                    {sealText.split('•')[0] || 'OFFICIAL SEAL'}
                  </span>
                  <span className="text-[6.5px] font-mono text-white tracking-widest uppercase">
                    BBL SOMITI
                  </span>
                  <span className="text-[6px] text-emerald-300 font-bold">★ SEALED ★</span>
                </div>
              </div>
            ) : (
              <div className="w-18 h-18 border-2 border-dashed border-slate-300 rounded-full flex items-center justify-center text-[9px] text-slate-400">
                {isBn ? 'সিলের স্থান' : 'Seal Area'}
              </div>
            )}
            <span className="text-[9px] font-bold text-slate-600 mt-0.5">
              {isBn ? 'সমিতির অফিসিয়াল সিলমোহর' : 'Official Society Seal'}
            </span>
          </div>

          {/* Managing Director Signature (Right, 4 cols) */}
          <div className="col-span-4 text-center">
            <div className="h-10 flex items-end justify-center pb-0.5">
              {showMdSign && (
                mdSignatureUrl ? (
                  <img src={mdSignatureUrl} alt="MD Sign" className="h-8 max-w-[130px] object-contain" />
                ) : (
                  <svg className="w-32 h-8 text-emerald-900" viewBox="0 0 160 40">
                    <path
                      d="M15 25 C 40 5, 60 30, 95 12 C 120 28, 135 15, 155 20 M50 18 Q 80 32 110 12"
                      fill="transparent"
                      stroke="#047857"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                )
              )}
            </div>
            <div className="border-t-2 border-slate-700 pt-0.5">
              <span className="text-[11px] sm:text-xs font-black text-slate-900 block">
                {mdName}
              </span>
              <span className="text-[9.5px] sm:text-[10px] text-slate-600 block">
                {mdTitle}
              </span>
            </div>
          </div>
        </div>

        {/* Micro-Disclaimer Footer */}
        <div className="relative z-10 pt-1 text-center text-[8.5px] font-mono text-slate-500 border-t border-slate-100 flex items-center justify-between">
          <span>{isBn ? 'ইস্যুকারী কর্তৃপক্ষ: সমিতি পরিচালনা পর্ষদ' : 'Issuing Authority: Managing Committee'}</span>
          <span className="text-slate-400">
            {isBn ? 'অংশীদারিত্ব প্রত্যয়নপত্র • কোনো আর্থিক হিসাব অন্তর্ভুক্ত নহে' : 'Partnership Certificate • Excludes Financial Accounts'}
          </span>
          <span>{isBn ? 'নিরাপত্তা টোকেন' : 'Security Token'}: {certificate.id}</span>
        </div>
      </div>
    </div>
  );
};
