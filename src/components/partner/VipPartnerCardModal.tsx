import React from 'react';
import { Language } from '../../types';
import { PartnerRecord } from '../../types/partner';
import { PartnerShareCalculation } from '../../types/partnerFinancial';
import { Printer, X, Shield, Award, CheckCircle2, QrCode } from 'lucide-react';
import { formatNumber } from '../../utils/formatters';
import { ModalPortal } from '../common/ModalPortal';

interface VipPartnerCardModalProps {
  partner: PartnerRecord;
  shareCalc: PartnerShareCalculation;
  lang: Language;
  onClose: () => void;
  somitiNameBn?: string;
  somitiNameEn?: string;
  logoUrl?: string | null;
}

export const VipPartnerCardModal: React.FC<VipPartnerCardModalProps> = ({
  partner,
  shareCalc,
  lang,
  onClose,
  somitiNameBn = 'BBL SOMITI',
  somitiNameEn = 'BBL SOMITI MULTIPURPOSE COOPERATIVE',
  logoUrl,
}) => {
  const isBn = lang === 'bn';
  const displayName = isBn ? partner.partnerName : partner.partnerNameEn || partner.partnerName;
  const somitiDisplay = isBn ? somitiNameBn : somitiNameEn;

  const handlePrint = () => {
    window.print();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto print:p-0 print:bg-white animate-fadeIn">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full p-3.5 sm:p-8 shadow-2xl border border-slate-200 max-h-[93dvh] overflow-y-auto print:max-h-none print:shadow-none print:border-none print:p-0">
        {/* Controls */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-6 print:hidden">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-700" />
            <div>
              <h3 className={`font-extrabold text-base text-slate-900 ${isBn ? 'font-bengali' : ''}`}>
                {isBn ? 'ভিআইপি ডিজিটাল পার্টনার কার্ড' : 'VIP Digital Partner Card'}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {isBn ? 'আইডি:' : 'ID:'} {partner.id}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className={`px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md shadow-blue-700/20 cursor-pointer ${isBn ? 'font-bengali' : ''}`}
            >
              <Printer className="w-4 h-4" />
              <span>{isBn ? 'কার্ড প্রিন্ট করুন' : 'Print Card'}</span>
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

        {/* Card Views (Front & Back) */}
        <div className="space-y-6">
          {/* FRONT OF THE CARD */}
          <div className="relative w-full max-w-md mx-auto aspect-[1.586/1] bg-gradient-to-tr from-[#0F172A] via-[#1E293B] to-[#1E3A8A] text-white rounded-2xl p-5 shadow-2xl border border-amber-400/40 overflow-hidden flex flex-col justify-between">
            {/* Holographic / Gold Shine accents */}
            <div className="absolute top-0 right-0 w-36 h-36 bg-radial from-amber-400/20 to-transparent rounded-full -mr-12 -mt-12 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-40 h-40 bg-radial from-blue-500/20 to-transparent rounded-full -ml-12 -mb-12 pointer-events-none" />

            {/* Top Bar */}
            <div className="relative z-10 flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-black text-xs flex items-center justify-center shadow-xs">
                  BBL
                </div>
                <div>
                  <h4 className={`font-extrabold text-xs tracking-tight text-white ${isBn ? 'font-bengali' : ''}`}>
                    {somitiDisplay}
                  </h4>
                  <span className="text-[8px] font-mono tracking-widest text-amber-300 block uppercase">
                    {isBn ? 'ভিআইপি পার্টনার সদস্যপদ' : 'VIP PARTNER MEMBERSHIP'}
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[9px] font-mono font-black tracking-wider uppercase">
                ★ VIP PARTNER
              </span>
            </div>

            {/* Middle Section: Photo + Details + Chip */}
            <div className="relative z-10 flex items-center gap-3.5 my-auto">
              <div className="relative shrink-0">
                {partner.photoUrl ? (
                  <img
                    src={partner.photoUrl}
                    alt={displayName}
                    className="w-16 h-20 sm:w-18 sm:h-22 rounded-xl object-cover border-2 border-amber-400 shadow-md"
                  />
                ) : (
                  <div className="w-16 h-20 sm:w-18 sm:h-22 rounded-xl bg-slate-800 border-2 border-amber-400 flex items-center justify-center text-amber-300 font-bold text-base shadow-md">
                    {displayName.slice(0, 2)}
                  </div>
                )}
                <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 ring-2 ring-slate-900 flex items-center justify-center">
                  <CheckCircle2 className="w-3 h-3 text-white" />
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <h3 className={`font-extrabold text-sm sm:text-base text-white truncate leading-tight ${isBn ? 'font-bengali' : ''}`}>
                  {displayName}
                </h3>
                <p className="text-[10px] font-mono font-medium text-slate-300 uppercase truncate">
                  {isBn ? (partner.partnerNameEn || 'VIP EXECUTIVE') : partner.partnerName}
                </p>

                <div className="pt-1 grid grid-cols-2 gap-1.5 text-[9px] font-mono">
                  <div>
                    <span className="text-slate-400 block text-[8px]">
                      {isBn ? 'পার্টনার আইডি' : 'PARTNER ID'}
                    </span>
                    <span className="font-black text-amber-300 text-[11px]">{partner.id}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[8px]">
                      {isBn ? 'শেয়ার মালিকানা' : 'SHARE OWNERSHIP'}
                    </span>
                    <span className="font-bold text-emerald-300 text-[10px]">
                      {formatNumber(shareCalc.calculatedSharePercent, lang)}%
                    </span>
                  </div>
                </div>

                <div className={`text-[9px] text-slate-300 flex items-center gap-2 ${isBn ? 'font-bengali' : ''}`}>
                  <span>
                    {isBn ? 'পদবি:' : 'Designation:'}{' '}
                    <strong className="text-white">{shareCalc.designationTitle || partner.designation}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Bar */}
            <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-2 text-[9px] font-mono">
              <div>
                <span className="text-slate-400 block text-[8px]">
                  {isBn ? 'যোগদানের তারিখ' : 'JOINED DATE'}
                </span>
                <span className="text-slate-200">{partner.joinedDate || '2026-06-01'}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block text-[8px]">
                  {isBn ? 'যাচাইকরণ কোড' : 'VERIFICATION CODE'}
                </span>
                <span className="text-amber-400 font-bold tracking-widest">VERIFIED-SECURE</span>
              </div>
            </div>
          </div>

          {/* BACK OF THE CARD */}
          <div className="relative w-full max-w-md mx-auto aspect-[1.586/1] bg-slate-900 text-slate-200 rounded-2xl p-5 shadow-xl border border-slate-700 flex flex-col justify-between">
            {/* Magnetic Stripe representation */}
            <div className="-mx-5 -mt-5 h-8 bg-slate-950 border-b border-slate-800" />

            <div className={`space-y-2 text-[9px] text-slate-400 leading-relaxed pt-2 ${isBn ? 'font-bengali' : ''}`}>
              <p>
                {isBn
                  ? `১. এই কার্ডটি ${somitiNameBn}-এর সম্পত্তি এবং কেবলমাত্র নির্দিষ্ট অংশীদারের জন্য প্রযোজ্য।`
                  : `1. This card is the property of ${somitiNameEn} and is valid solely for the named partner.`}
              </p>
              <p>
                {isBn
                  ? '২. অংশীদারের ইকুইটি শেয়ার ও হিসাব সমবায় সমিতি আইনের বিধি মোতাবেক ডিজিটাল পদ্ধতিতে সংরক্ষিত।'
                  : '2. Equity share holdings and balances are digitally maintained under Cooperative Society Bylaws.'}
              </p>
              <p>
                {isBn
                  ? '৩. কার্ডটি পাওয়া গেলে অনুগ্রহপূর্বক নিকটস্থ শাখা কার্যালয়ে জমা দিন।'
                  : '3. If found, please return it to the nearest society branch office.'}
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-slate-800 pt-2">
              <div className="text-[9px] font-mono">
                <span className="text-slate-400 block text-[8px]">
                  {isBn ? 'জরুরি হটলাইন' : 'EMERGENCY HOTLINE'}
                </span>
                <span className="text-emerald-400 font-bold">+880 1800-000000</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white rounded-lg text-slate-950">
                  <QrCode className="w-7 h-7" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
