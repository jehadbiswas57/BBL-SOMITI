import React, { useState } from 'react';
import { PartnerApplicationRecord } from '../../types/partnerApplication';
import { PartnerRecord } from '../../types/partner';
import { Language } from '../../types';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { partnerService } from '../../services/partnerService';
import { getActiveBranding, normalizeSomitiAddress } from '../../data/defaultSettings';
import {
  buildAgreementApplicationForPartner,
  formatBengaliAgreementDate,
  formatBengaliCurrencyNumber,
  numberToBengaliWords,
  toBengaliDigits,
} from '../../utils/partnerAgreementHelper';
import { Printer, X, FileCheck2 } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';

interface PartnerAgreementPrintModalProps {
  application?: PartnerApplicationRecord;
  partner?: PartnerRecord;
  lang: Language;
  onClose: () => void;
  somitiNameBn?: string;
  somitiNameEn?: string;
}

export const PartnerAgreementPrintModal: React.FC<PartnerAgreementPrintModalProps> = ({
  application: rawApplication,
  partner: rawPartner,
  lang: initialLang,
  onClose,
}) => {
  const [docLang, setDocLang] = useState<Language>(initialLang || 'bn');
  const isBn = docLang === 'bn';

  const resolvedPartner =
    rawPartner ||
    (rawApplication?.partnerId ? partnerService.getPartnerById(rawApplication.partnerId) : undefined);

  const application: PartnerApplicationRecord = React.useMemo(() => {
    if (resolvedPartner) {
      const merged = buildAgreementApplicationForPartner(resolvedPartner);
      if (rawApplication) {
        return {
          ...merged,
          ...rawApplication,
          fullNameBn: resolvedPartner.partnerName || rawApplication.fullNameBn,
          fullNameEn: resolvedPartner.partnerNameEn || rawApplication.fullNameEn,
          fatherName: resolvedPartner.fatherName || rawApplication.fatherName,
          primaryMobile: resolvedPartner.mobileNumber || rawApplication.primaryMobile,
          nid: resolvedPartner.nid || rawApplication.nid,
          currentAddress:
            resolvedPartner.presentAddress ||
            rawApplication.currentAddress ||
            resolvedPartner.address ||
            merged.currentAddress,
          permanentAddress:
            resolvedPartner.permanentAddress ||
            rawApplication.permanentAddress ||
            resolvedPartner.address ||
            merged.permanentAddress,
          photoUrl: resolvedPartner.photoUrl || rawApplication.photoUrl || merged.photoUrl,
          applicantSignatureUrl:
            resolvedPartner.signatureUrl ||
            rawApplication.applicantSignatureUrl ||
            merged.applicantSignatureUrl,
          nominees: [
            {
              ...(merged.nominees?.[0] || rawApplication.nominees?.[0]),
              fullName: resolvedPartner.nominee || rawApplication.nominees?.[0]?.fullName || '',
              fatherName:
                resolvedPartner.nomineeFatherName ||
                (rawApplication.nominees?.[0] as { fatherName?: string } | undefined)?.fatherName ||
                '',
              relation:
                resolvedPartner.nomineeRelation || rawApplication.nominees?.[0]?.relation || '',
              mobile: resolvedPartner.nomineePhone || rawApplication.nominees?.[0]?.mobile || '',
              nidNumber:
                resolvedPartner.nomineeNid || rawApplication.nominees?.[0]?.nidNumber || '',
            } as PartnerApplicationRecord['nominees'][number],
          ],
        };
      }
      return merged;
    }
    if (rawApplication) return rawApplication;
    return {
      id: 'APP-NEW',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'DRAFT',
      fullNameBn: '',
      fullNameEn: '',
      fatherName: '',
      motherName: '',
      dob: '',
      nationality: 'বাংলাদেশী',
      occupation: '',
      primaryMobile: '',
      isMobileVerified: false,
      currentAddress: '',
      permanentAddress: '',
      nid: '',
      nominees: [],
      category: 'GENERAL_PARTNER',
      documents: [],
      partnerLoginCreated: false,
      depositedCapital: 0,
      outstandingCommitment: 0,
      statusHistory: [],
    };
  }, [resolvedPartner, rawApplication]);

  const template = partnerFinancialService.getAgreementTemplate();
  const settings = partnerFinancialService.getFinancialSettings();
  const activeBranding = getActiveBranding();

  const logoSrc = activeBranding.logoUrl || '/bbl-logo.png';
  const somitiAddress =
    template.somitiAddress?.trim() ||
    normalizeSomitiAddress(activeBranding.address) ||
    (isBn ? 'থানা: পাংশা, জেলা: রাজবাড়ী' : 'Pangsha, Rajbari');

  const displayAddressLine = somitiAddress.includes('থানা:')
    ? somitiAddress
    : isBn
    ? `থানা: পাংশা, জেলা: ${somitiAddress}`
    : somitiAddress;

  const partnerNumberDisplay =
    resolvedPartner?.partnerCode && resolvedPartner.partnerCode !== resolvedPartner.id
      ? resolvedPartner.id
      : application.partnerId || resolvedPartner?.id || (isBn ? 'নতুন আবেদন' : 'PENDING');

  const initialInvestAmount =
    resolvedPartner?.initialDepositAmount ||
    application.approvedInitialDeposit ||
    application.proposedInitialDeposit ||
    settings.initialDepositTarget ||
    10000;

  const monthlyDepositAmount =
    resolvedPartner?.monthlyDepositAmount ||
    (application as PartnerApplicationRecord & { monthlyContributionAmount?: number })
      .monthlyContributionAmount ||
    settings.monthlyContributionAmount ||
    2500;

  const joinDateIso =
    resolvedPartner?.joinedDate ||
    application.approvedAt ||
    template.effectiveDate ||
    application.createdAt;

  const nomineePrimary = application.nominees?.[0] as
    | (PartnerApplicationRecord['nominees'][number] & { fatherName?: string })
    | undefined;

  const nomineeName = resolvedPartner?.nominee || nomineePrimary?.fullName || '—';
  const nomineeFather =
    resolvedPartner?.nomineeFatherName || nomineePrimary?.fatherName || '—';
  const nomineeRelation =
    resolvedPartner?.nomineeRelation || nomineePrimary?.relation || '—';
  const nomineeMobile =
    resolvedPartner?.nomineePhone || nomineePrimary?.mobile || '—';
  const nomineeNid =
    resolvedPartner?.nomineeNid || nomineePrimary?.nidNumber || '—';

  const memberDisplayName =
    application.fullNameEn && application.fullNameBn
      ? `${application.fullNameBn} (${application.fullNameEn})`
      : application.fullNameBn || application.fullNameEn || '—';

  const allClauses = template.clauses || [];
  const page1Clauses = allClauses.slice(0, 5);
  const page2Clauses = allClauses.slice(5);

  const formatClauseText = (text: string, idxNumber: number) => {
    if (idxNumber === 3 && text.includes('২,৫০০') && monthlyDepositAmount !== 2500) {
      return text.replace(/২,৫০০/g, formatBengaliCurrencyNumber(monthlyDepositAmount));
    }
    return text;
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[95] bg-slate-900/75 backdrop-blur-xs flex items-start justify-center p-2 sm:p-5 overflow-y-auto print:static print:inset-auto print:p-0 print:bg-white animate-fadeIn">
        <div className="bg-slate-100 rounded-2xl sm:rounded-3xl max-w-[230mm] w-full p-3 sm:p-6 shadow-2xl border border-slate-300 max-h-[95dvh] overflow-y-auto print:max-h-none print:shadow-none print:border-none print:bg-white print:p-0 space-y-5 print:space-y-0">
          {/* Modal Controls (Hidden in Print) */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs sticky top-0 z-20 print:hidden">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[#14532d]" />
              <div>
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 font-bengali">
                  {isBn
                    ? `অংশীদার সদস্যপদ ও অঙ্গীকারনামা — ${partnerNumberDisplay}`
                    : `Partner Membership Agreement — ${partnerNumberDisplay}`}
                </h3>
                <p className="text-[11px] text-slate-500 font-bengali">
                  {isBn
                    ? 'অফিশিয়াল ২ পৃষ্ঠার প্রিন্ট ফরম্যাট (A4) — পিডিএফ বা প্রিন্টের জন্য প্রস্তুত'
                    : 'Official 2-Page A4 Format — Ready to print or save as PDF'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDocLang(isBn ? 'en' : 'bn')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
              >
                {isBn ? 'EN' : 'বাংলা'}
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 bg-[#14532d] hover:bg-[#0f3f22] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer font-bengali"
              >
                <Printer className="w-4 h-4" />
                <span>{isBn ? 'প্রিন্ট / PDF ডাউনলোড' : 'Print / Save PDF'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-500 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* =============================================================== */}
          {/* PAGE 1                                                          */}
          {/* =============================================================== */}
          <div className="relative bg-white mx-auto w-full max-w-[210mm] p-4 sm:p-7 print:p-[8mm] shadow-md print:shadow-none print:break-after-page font-bengali text-slate-900">
            <div className="relative border-2 border-[#14532d] min-h-[268mm] p-5 sm:p-8 flex flex-col justify-between overflow-hidden">
              {/* Centered Faint Circular Watermark */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
              >
                <img
                  src={logoSrc}
                  alt=""
                  className="w-[125mm] h-[125mm] object-contain opacity-[0.07]"
                />
              </div>

              <div className="relative z-10 space-y-4">
                {/* Top Header: Emblem Left + Centered Green Organization Title */}
                <div className="relative flex items-center justify-center pt-1 pb-2">
                  <img
                    src={logoSrc}
                    alt="BBL SOMITI Logo"
                    className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-full sm:absolute sm:left-0 sm:top-0"
                  />
                  <div className="text-center space-y-1 px-2">
                    <h1 className="text-xl sm:text-3xl font-black text-[#14532d] tracking-tight">
                      {isBn ? 'বিবিএল সমিতি ( BBL SOMITI )' : 'BBL SOMITI'}
                    </h1>
                    <p className="text-xs sm:text-sm font-bold text-[#14532d]">
                      {displayAddressLine}
                    </p>
                  </div>
                </div>

                {/* Centered Dark Green Title Banner */}
                <div className="flex justify-center pt-1">
                  <div className="bg-[#14532d] text-white font-extrabold text-sm sm:text-base px-8 py-2 tracking-wide text-center min-w-[240px] sm:min-w-[300px]">
                    {isBn
                      ? template.titleBn || 'অংশীদার সদস্যপদ ও অঙ্গীকারনামা'
                      : 'Partner Membership & Pledge Agreement'}
                  </div>
                </div>

                {/* Partner ID & Passport Photo Row */}
                <div className="flex items-end justify-between gap-4 pt-2">
                  <div className="pb-1">
                    <p className="text-sm sm:text-base font-extrabold text-[#14532d]">
                      {isBn ? 'অংশীদার সদস্য নং' : 'Partner Member No.'} :{' '}
                      <span className="font-mono font-black tracking-wide">
                        {partnerNumberDisplay}
                      </span>
                    </p>
                  </div>
                  <div className="w-24 h-28 sm:w-28 sm:h-32 border border-slate-700 bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {application.photoUrl ? (
                      <img
                        src={application.photoUrl}
                        alt={application.fullNameBn}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] text-slate-400 text-center px-2">
                        {isBn ? 'পাসপোর্ট সাইজ ছবি' : 'Passport Photo'}
                      </span>
                    )}
                  </div>
                </div>

                {/* SECTION 1: PERSONAL INFORMATION */}
                <div className="space-y-3">
                  <div className="bg-[#14532d] text-white font-bold text-xs sm:text-sm px-3 py-1.5">
                    {isBn ? '১. ব্যক্তিগত তথ্য' : '1. Personal Information'}
                  </div>
                  <div className="space-y-2.5 text-xs sm:text-sm px-1">
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'সদস্যের নাম' : 'Member Name'}
                      </span>
                      <span className="font-medium text-slate-900">
                        : {memberDisplayName}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'পিতার নাম' : "Father's Name"}
                      </span>
                      <span className="font-medium text-slate-900">
                        : {application.fatherName || '—'}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'জাতীয় পরিচয়পত্র (NID)' : 'National ID (NID)'}
                      </span>
                      <span className="font-mono font-medium text-slate-900">
                        : {application.nid || '—'}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}
                      </span>
                      <span className="font-mono font-medium text-slate-900">
                        : {application.primaryMobile || '—'}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'বর্তমান ঠিকানা' : 'Present Address'}
                      </span>
                      <span className="font-medium text-slate-900">
                        : {application.currentAddress || '—'}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address'}
                      </span>
                      <span className="font-medium text-slate-900">
                        : {application.permanentAddress || application.currentAddress || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* SECTION 2: INVESTMENT & INSTALLMENT DETAILS */}
                <div className="space-y-3 pt-1">
                  <div className="bg-[#14532d] text-white font-bold text-xs sm:text-sm px-3 py-1.5">
                    {isBn ? '২. বিনিয়োগ ও কিস্তির তথ্য' : '2. Investment & Installment Details'}
                  </div>
                  <div className="space-y-2.5 text-xs sm:text-sm px-1">
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'প্রাথমিক বিনিয়োগ' : 'Initial Investment'}
                      </span>
                      <span className="font-medium text-slate-900">
                        :{' '}
                        {isBn
                          ? `${formatBengaliCurrencyNumber(initialInvestAmount)} (${numberToBengaliWords(initialInvestAmount)}) টাকা`
                          : `৳ ${initialInvestAmount.toLocaleString('en-US')}`}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'মাসিক জমার পরিমাণ' : 'Monthly Deposit'}
                      </span>
                      <span className="font-medium text-slate-900">
                        :{' '}
                        {isBn
                          ? `${formatBengaliCurrencyNumber(monthlyDepositAmount)} (${numberToBengaliWords(monthlyDepositAmount)}) টাকা (প্রতি মাসে পরিশোধযোগ্য)`
                          : `৳ ${monthlyDepositAmount.toLocaleString('en-US')} (Payable monthly)`}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'যোগদানের তারিখ' : 'Joining Date'}
                      </span>
                      <span className="font-medium text-slate-900">
                        : {isBn ? formatBengaliAgreementDate(joinDateIso) : joinDateIso || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: PLEDGE / UNDERTAKING (Clauses 1-5 on Page 1) */}
                <div className="space-y-2.5 pt-1">
                  <div className="bg-[#14532d] text-white font-bold text-xs sm:text-sm px-3 py-1.5">
                    {isBn ? '৩. অঙ্গীকারনামা' : '3. Undertaking & Pledge'}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-900 leading-relaxed px-1">
                    {isBn
                      ? 'আমি, উপরোল্লিখিত তথ্য প্রদানকারী, স্বেচ্ছায় BBL SOMITI-এর একজন অংশীদার সদস্য হিসেবে যোগদান করলাম। আমি সমিতির সকল নিয়ম-কানুন, সিদ্ধান্ত ও ভবিষ্যতে প্রণীত বিধি-বিধান মেনে চলতে অঙ্গীকার করছি যে—'
                      : 'I, the undersigned provider of the above details, voluntarily join BBL SOMITI as a partner member. I pledge to abide by all rules, decisions, and future bylaws of the society:'}
                  </p>
                  <div className="space-y-2 text-xs sm:text-sm text-slate-900 px-1 pt-1 leading-relaxed">
                    {page1Clauses.map((clause, idx) => {
                      const num = clause.clauseNumber || idx + 1;
                      const body = formatClauseText(clause.contentBn, num);
                      return (
                        <p key={clause.id}>
                          <span className="font-semibold mr-1">{num}.</span>
                          {body}
                        </p>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Page 1 Footer */}
              <div className="relative z-10 flex items-center justify-between pt-6 text-xs text-slate-700">
                <span className="w-12" />
                <span className="font-serif text-[11px]">Page01</span>
                <span className="w-12 text-right font-serif text-sm font-semibold tracking-wider">
                  PTO
                </span>
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* PAGE 2                                                          */}
          {/* =============================================================== */}
          <div className="relative bg-white mx-auto w-full max-w-[210mm] p-4 sm:p-7 print:p-[8mm] shadow-md print:shadow-none font-bengali text-slate-900">
            <div className="relative border-2 border-[#14532d] min-h-[268mm] p-5 sm:p-8 flex flex-col justify-between overflow-hidden">
              {/* Centered Faint Circular Watermark */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0"
              >
                <img
                  src={logoSrc}
                  alt=""
                  className="w-[125mm] h-[125mm] object-contain opacity-[0.07]"
                />
              </div>

              <div className="relative z-10 space-y-6 pt-2">
                {/* Continuation Clauses 6-8+ */}
                <div className="space-y-2.5 text-xs sm:text-sm text-slate-900 px-1 leading-relaxed">
                  {page2Clauses.map((clause, idx) => {
                    const num = clause.clauseNumber || idx + 6;
                    const body = formatClauseText(clause.contentBn, num);
                    return (
                      <p key={clause.id}>
                        <span className="font-semibold mr-1">{num}.</span>
                        {body}
                      </p>
                    );
                  })}
                </div>

                {/* Declaration & Partner Signature Block (Right-Aligned matching reference PDF) */}
                <div className="space-y-4 pt-2 px-1">
                  <p className="text-right text-xs sm:text-sm font-extrabold text-slate-900">
                    {isBn
                      ? template.footerNoteBn || 'আমি সুস্থ মস্তিষ্কে ও স্বেচ্ছায় এই অঙ্গীকারনামায় স্বাক্ষর করলাম।'
                      : 'I sign this pledge in sound mind and of my own free will.'}
                  </p>
                  <div className="flex justify-end pt-2">
                    <div className="w-52 text-center space-y-1">
                      {application.applicantSignatureUrl ? (
                        <img
                          src={application.applicantSignatureUrl}
                          alt={isBn ? 'অংশীদারের স্বাক্ষর' : 'Partner Signature'}
                          className="h-14 mx-auto object-contain"
                        />
                      ) : (
                        <div className="h-14" />
                      )}
                      <div className="border-t border-dotted border-slate-700 pt-1 text-xs sm:text-sm font-extrabold text-slate-900">
                        {isBn ? 'অংশীদারের স্বাক্ষর' : "Partner's Signature"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 4: NOMINEE INFORMATION */}
                <div className="space-y-3 pt-2">
                  <div className="bg-[#14532d] text-white font-bold text-xs sm:text-sm px-3 py-1.5">
                    {isBn ? '৪. নমিনি (Nominee) সংক্রান্ত তথ্য' : '4. Nominee Information'}
                  </div>
                  <div className="space-y-2.5 text-xs sm:text-sm px-1">
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'নমিনির নাম' : 'Nominee Name'}
                      </span>
                      <span className="font-medium text-slate-900">: {nomineeName}</span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'পিতার নাম' : "Father's Name"}
                      </span>
                      <span className="font-medium text-slate-900">: {nomineeFather}</span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'সম্পর্ক' : 'Relationship'}
                      </span>
                      <span className="font-medium text-slate-900">: {nomineeRelation}</span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}
                      </span>
                      <span className="font-mono font-medium text-slate-900">
                        : {nomineeMobile}
                      </span>
                    </div>
                    <div className="grid grid-cols-[150px_1fr] sm:grid-cols-[190px_1fr] gap-2 items-baseline">
                      <span className="font-bold text-slate-900">
                        {isBn ? 'NID নম্বর' : 'NID Number'}
                      </span>
                      <span className="font-mono font-medium text-slate-900">
                        : {nomineeNid}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Authority Signature & Page 02 Footer */}
              <div className="relative z-10 space-y-6 pt-10 px-1">
                <div className="flex justify-end">
                  <div className="w-64 text-center space-y-1">
                    {activeBranding.defaultReceiptSignatureUrl ? (
                      <img
                        src={activeBranding.defaultReceiptSignatureUrl}
                        alt={isBn ? 'সভাপতি/সাধারণ সম্পাদকের স্বাক্ষর' : 'Authority Signature'}
                        className="h-14 mx-auto object-contain"
                      />
                    ) : (
                      <div className="h-14" />
                    )}
                    <div className="border-t border-dotted border-slate-700 pt-1 text-xs sm:text-sm font-extrabold text-slate-900">
                      {isBn
                        ? 'সভাপতি/সাধারণ সম্পাদকের স্বাক্ষর'
                        : 'President / General Secretary Signature'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 text-[11px] text-slate-600">
                  <span className="font-mono text-[10px] text-slate-400">
                    {toBengaliDigits(partnerNumberDisplay)}
                  </span>
                  <span className="font-serif text-[11px]">Page02</span>
                  <span className="w-12" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
