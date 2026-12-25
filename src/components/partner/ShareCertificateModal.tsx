import React from 'react';
import { Language } from '../../types';
import { PartnerRecord } from '../../types/partner';
import { PartnerShareCalculation } from '../../types/partnerFinancial';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { Printer, X, Download, ShieldCheck, Award, CheckCircle2 } from 'lucide-react';
import { ModalPortal } from '../common/ModalPortal';

interface ShareCertificateModalProps {
  partner: PartnerRecord;
  shareCalc: PartnerShareCalculation;
  lang: Language;
  onClose: () => void;
  somitiNameBn?: string;
  somitiNameEn?: string;
}

export const ShareCertificateModal: React.FC<ShareCertificateModalProps> = ({
  partner,
  shareCalc,
  lang,
  onClose,
  somitiNameBn = 'BBL SOMITI (বহুমুখী সমবায় সমিতি)',
  somitiNameEn = 'BBL SOMITI MULTIPURPOSE COOPERATIVE SOCIETY',
}) => {
  const isBn = lang === 'bn';
  const issueDate = new Date().toISOString().split('T')[0];
  const certNumber = `CERT-SH-${partner.id}-${new Date().getFullYear()}`;
  const displayName = isBn ? partner.partnerName : partner.partnerNameEn || partner.partnerName;
  const somitiDisplay = isBn ? somitiNameBn : somitiNameEn;

  const handlePrint = () => {
    window.print();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6 overflow-y-auto print:p-0 print:bg-white animate-fadeIn">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-4xl w-full p-3.5 sm:p-8 shadow-2xl border border-amber-300 max-h-[94dvh] overflow-y-auto print:max-h-none print:shadow-none print:border-none print:p-0">
        {/* Controls - Hidden in Print */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-6 print:hidden">
          <div className="flex items-center gap-2">
            <Award className="w-6 h-6 text-amber-600" />
            <div>
              <h3 className={`font-extrabold text-base text-slate-900 ${isBn ? 'font-bengali' : ''}`}>
                {isBn
                  ? 'অফিশিয়াল শেয়ার মালিকানা সনদপত্র'
                  : 'Certificate of Share Ownership'}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {isBn ? 'সনদ নং:' : 'Certificate No:'} {certNumber}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className={`px-4 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-amber-600/20 cursor-pointer ${isBn ? 'font-bengali' : ''}`}
            >
              <Printer className="w-4 h-4" />
              <span>{isBn ? 'সনদপত্র প্রিন্ট / PDF' : 'Print / Save PDF'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Royal Certificate */}
        <div className={`relative bg-[#FFFDF7] border-8 border-double border-amber-700/80 rounded-2xl p-6 sm:p-12 text-slate-900 shadow-inner print:border-amber-800 ${isBn ? 'font-bengali' : ''}`}>
          {/* Corner Ornaments */}
          <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2 border-amber-600" />
          <div className="absolute top-3 right-3 w-8 h-8 border-t-2 border-r-2 border-amber-600" />
          <div className="absolute bottom-3 left-3 w-8 h-8 border-b-2 border-l-2 border-amber-600" />
          <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2 border-amber-600" />

          {/* Watermark Crest */}
          <div className="absolute inset-0 flex items-center justify-center opacity-4 pointer-events-none">
            <Award className="w-96 h-96 text-amber-900" />
          </div>

          <div className="relative z-10 text-center space-y-4">
            {/* Header */}
            <div className="space-y-1 pb-3 border-b-2 border-amber-600/40">
              <span className="inline-block px-3 py-1 bg-amber-100 text-amber-900 text-[11px] font-black rounded-full font-mono uppercase tracking-widest border border-amber-300">
                {isBn
                  ? 'গণপ্রজাতন্ত্রী বাংলাদেশ সমবায় অধিদপ্তর নিবন্ধিত'
                  : 'REGISTERED UNDER COOPERATIVE DEPARTMENT, BANGLADESH'}
              </span>
              <h1 className="text-2xl sm:text-4xl font-black text-slate-900 font-display tracking-tight pt-1">
                {somitiDisplay}
              </h1>
              <p className="text-xs font-bold text-slate-600 uppercase font-mono tracking-wider">
                {isBn ? somitiNameEn : somitiNameBn}
              </p>
              <p className="text-[11px] text-slate-500 italic">
                {isBn
                  ? 'রেজিস্ট্রেশন নং: সমবায়-২০২৬-০৮৯১ · সততা, সেবা, একতা ও প্রগতি'
                  : 'Registration No: COOP-2026-0891 · Honesty, Service, Unity & Progress'}
              </p>
            </div>

            {/* Certificate Title */}
            <div className="py-2">
              <span className="inline-block px-6 py-2 bg-gradient-to-r from-amber-700 to-amber-900 text-amber-50 text-sm sm:text-base font-black rounded-xl shadow-md uppercase tracking-wider">
                {isBn
                  ? 'অংশীদারিত্ব ও শেয়ার মালিকানা সনদপত্র'
                  : 'PARTNERSHIP & EQUITY SHARE CERTIFICATE'}
              </span>
              <p className="text-xs text-amber-800 font-mono mt-1 font-bold">
                CERTIFICATE OF EQUITY SHARE OWNERSHIP
              </p>
            </div>

            {/* Certificate Body Text */}
            <div className="max-w-2xl mx-auto text-xs sm:text-sm text-slate-800 leading-relaxed space-y-3 pt-2">
              <p>
                {isBn
                  ? 'এতদ্বারা প্রত্যয়ন করা যাইতেছে যে, অত্র সমিতির নিবন্ধিত ও আইনসম্মত অংশীদার:'
                  : 'This is to certify that the registered and lawful partner of this cooperative society:'}
              </p>
              <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl shadow-xs">
                <h2 className="text-xl sm:text-2xl font-black text-blue-950 font-serif">
                  {displayName}
                </h2>
                {isBn && partner.partnerNameEn && (
                  <p className="text-xs font-mono font-bold text-slate-600 uppercase">
                    {partner.partnerNameEn}
                  </p>
                )}
                {!isBn && partner.partnerName && (
                  <p className="text-xs font-bengali font-bold text-slate-600">
                    {partner.partnerName}
                  </p>
                )}
                <div className="flex flex-wrap justify-center items-center gap-3 mt-2 text-xs font-mono">
                  <span className="px-2.5 py-1 bg-white rounded-lg border border-amber-300 text-slate-800 font-bold">
                    {isBn ? 'আইডি:' : 'ID:'} <strong className="text-blue-800 font-black">{partner.id}</strong>
                  </span>
                  <span className="px-2.5 py-1 bg-white rounded-lg border border-amber-300 text-slate-800">
                    {isBn ? 'জাতীয় পরিচয়পত্র:' : 'National ID:'} <strong>{partner.nid || (isBn ? 'যাচাইকৃত' : 'Verified')}</strong>
                  </span>
                  <span className="px-2.5 py-1 bg-white rounded-lg border border-amber-300 text-slate-800">
                    {isBn ? 'পদবি:' : 'Designation:'} <strong>{shareCalc.designationTitle || partner.designation}</strong>
                  </span>
                </div>
              </div>

              <p>
                {isBn
                  ? 'তিনি অত্র সমিতির মূলধন তহবিলে সফলভাবে শেয়ার-যোগ্য মূলধন সরবরাহ করিয়াছেন এবং সমবায় আইন ও সমিতির উপ-আইন মোতাবেক নিম্নলিখিত হারে ইকুইটি শেয়ারের স্থায়ী ও প্রত্যয়িত মালিকানা অর্জন করিয়াছেন:'
                  : 'Has duly contributed share-eligible capital to the society fund and has acquired permanent and certified ownership of equity shares under the Cooperative Societies Act and society bylaws as detailed below:'}
              </p>

              {/* Share Percentage Highlight Box */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-gradient-to-br from-amber-100/60 to-white border-2 border-amber-400 rounded-2xl">
                <div>
                  <span className="text-[11px] text-slate-600 block">
                    {isBn ? 'শেয়ার-যোগ্য বিনিয়োগকৃত মূলধন' : 'Share-Eligible Capital'}
                  </span>
                  <span className="text-lg font-black font-mono text-emerald-800">
                    {formatCurrency(shareCalc.shareEligibleCapital, lang)}
                  </span>
                </div>
                <div className="sm:border-x sm:border-amber-300 px-2">
                  <span className="text-[11px] text-amber-900 font-bold block">
                    {isBn ? 'অনুমোদিত শেয়ার মালিকানা হার' : 'Approved Share Ownership'}
                  </span>
                  <span className="text-2xl sm:text-3xl font-black font-mono text-amber-900 tracking-tight">
                    {formatNumber(shareCalc.calculatedSharePercent, lang)}%
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-600 block">
                    {isBn ? 'সমিতির মোট মূলধনে অবস্থান' : 'Capital Standing'}
                  </span>
                  <span className="text-lg font-black font-mono text-blue-900">
                    {isBn ? `মর্যাদা: #${formatNumber(shareCalc.rank, lang)}` : `Rank: #${shareCalc.rank}`}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-600 italic">
                {isBn
                  ? 'উক্ত শেয়ারের অংশীদার হিসেবে তিনি সমিতির বাণিজ্যিক প্রকল্পের নিট লভ্যাংশ, বার্ষিক সাধারণ সভায় ভোটাধিকার এবং সমবায় আইনের আওতাধীন যাবতীয় আইনসম্মত অধিকার ভোগ করিতে অধিকারী।'
                  : 'As an equity shareholder, the holder is entitled to net dividends from commercial ventures, voting rights at the Annual General Meeting, and all lawful privileges under cooperative regulations.'}
              </p>
            </div>

            {/* Signature & Seal Section */}
            <div className="pt-10 grid grid-cols-3 items-end gap-4 text-center text-xs">
              <div className="space-y-1">
                <div className="h-10 flex items-center justify-center font-serif text-slate-400 italic">
                  {isBn ? '[ডিজিটাল সিল]' : '[Digital Seal]'}
                </div>
                <div className="pt-1 border-t border-slate-700 font-bold text-slate-800">
                  {isBn ? 'কোষাধ্যক্ষ' : 'Treasurer'}
                </div>
                <p className="text-[10px] text-slate-500">BBL SOMITI</p>
              </div>

              <div className="flex flex-col items-center justify-center space-y-1">
                <div className="w-16 h-16 rounded-full border-2 border-dashed border-amber-600 bg-amber-50 flex items-center justify-center text-[10px] text-amber-900 font-bold text-center p-1">
                  {isBn ? 'অফিশিয়াল সমবায় সিলমোহর' : 'OFFICIAL SOCIETY SEAL'}
                </div>
                <p className="text-[10px] font-mono text-slate-500">
                  {isBn ? 'তারিখ:' : 'Date:'} {issueDate}
                </p>
              </div>

              <div className="space-y-1">
                <div className="h-10 flex items-center justify-center font-serif text-slate-400 italic">
                  {isBn ? '[অনুমোদিত স্বাক্ষর]' : '[Authorized Signature]'}
                </div>
                <div className="pt-1 border-t border-slate-700 font-bold text-slate-800">
                  {isBn ? 'সভাপতি / সাধারণ সম্পাদক' : 'President / General Secretary'}
                </div>
                <p className="text-[10px] text-slate-500">
                  {isBn ? 'পরিচালনা পর্ষদ' : 'Managing Committee'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
