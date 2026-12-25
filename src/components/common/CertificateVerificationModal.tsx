import React, { useState, useEffect } from 'react';
import { partnerCertificateService } from '../../services/partnerCertificateService';
import { CertificateVerificationResult } from '../../types/partnerCertificate';
import { Language } from '../../types';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ModalPortal } from './ModalPortal';

interface CertificateVerificationModalProps {
  initialCertNumber?: string;
  lang?: Language;
  onClose: () => void;
}

export const CertificateVerificationModal: React.FC<CertificateVerificationModalProps> = ({
  initialCertNumber = '',
  lang = 'bn',
  onClose,
}) => {
  const isBn = lang === 'bn';
  const [query, setQuery] = useState<string>(initialCertNumber);
  const [result, setResult] = useState<CertificateVerificationResult | null>(null);
  const [searched, setSearched] = useState<boolean>(false);

  useEffect(() => {
    if (initialCertNumber) {
      handleVerify(initialCertNumber);
    }
  }, [initialCertNumber]);

  const handleVerify = (certNoToVerify?: string) => {
    const certNum = (certNoToVerify || query || '').trim();
    if (!certNum) return;
    const res = partnerCertificateService.verifyCertificate(certNum);
    setResult(res);
    setSearched(true);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[85] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto animate-fadeIn font-bengali">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[93dvh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-900 to-indigo-800 text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900">
                {isBn ? 'অনলাইন সনদ সত্যতা যাচাই পোর্টাল' : 'Online Certificate Verification Portal'}
              </h3>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'BBL SOMITI – কেন্দ্রীয় ডাটাবেজ ভেরিফিকেশন সিস্টেম'
                  : 'BBL SOMITI – Central Registry Verification System'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleVerify();
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isBn
                  ? 'সনদ নম্বর লিখুন (যেমন: BBL-PC-2026-0001)'
                  : 'Enter certificate number (e.g. BBL-PC-2026-0001)'
              }
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold focus:outline-hidden focus:border-blue-600"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
          >
            {isBn ? 'যাচাই করুন' : 'Verify'}
          </button>
        </form>

        {/* Result Area */}
        {searched && result && (
          <div className="space-y-4 animate-fadeIn">
            {/* Status Card */}
            {result.status === 'VALID' && (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 via-white to-emerald-50 border-2 border-emerald-400 shadow-sm space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-7 h-7 text-emerald-600" />
                  </div>
                  <div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-mono font-black uppercase tracking-wider inline-block">
                      {isBn ? '✓ বৈধ দাপ্তরিক সনদ' : '✓ OFFICIAL VALID CERTIFICATE'}
                    </span>
                    <h4 className="text-base font-black text-emerald-950 mt-0.5">
                      {isBn ? 'বৈধ ও সক্রিয় পার্টনার সনদপত্র' : 'Valid & Active Partner Certificate'}
                    </h4>
                  </div>
                </div>

                <p className="text-xs text-emerald-900 leading-relaxed font-medium">
                  {result.message}
                </p>

                {/* Safe Non-Confidential Particulars */}
                <div className="p-3 bg-white rounded-xl border border-emerald-200 space-y-1.5 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-100 font-mono">
                    <span className="text-slate-500 font-sans">
                      {isBn ? 'সনদপত্র নম্বর:' : 'Certificate No:'}
                    </span>
                    <strong className="text-amber-900 font-black">{result.certificateNumber}</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-500">
                      {isBn ? 'অংশীদারের নাম:' : 'Partner Name:'}
                    </span>
                    <strong className="text-slate-900">
                      {isBn
                        ? `${result.partnerName}${result.partnerNameEn ? ` (${result.partnerNameEn})` : ''}`
                        : result.partnerNameEn || result.partnerName}
                    </strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 font-mono">
                    <span className="text-slate-500 font-sans">
                      {isBn ? 'অংশীদারিত্ব আইডি:' : 'Partner ID:'}
                    </span>
                    <strong className="text-blue-900 font-black">{result.partnerId}</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 font-mono">
                    <span className="text-slate-500 font-sans">
                      {isBn ? 'সমিতিতে ভর্তির তারিখ:' : 'Admission Date:'}
                    </span>
                    <strong className="text-slate-800">{result.admissionDate}</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 font-mono">
                    <span className="text-slate-500 font-sans">
                      {isBn ? 'সনদ ইস্যু তারিখ:' : 'Issue Date:'}
                    </span>
                    <strong className="text-slate-800">{result.issueDate}</strong>
                  </div>
                  <div className="flex justify-between py-1 text-xs text-slate-500">
                    <span>{isBn ? 'অনলাইনে যাচাইয়ের সময়:' : 'Verified At:'}</span>
                    <span className="font-mono">{result.verificationTimestamp}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Revoked Status Card */}
            {result.status === 'REVOKED' && (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-rose-50 via-white to-rose-50 border-2 border-rose-400 shadow-sm space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-800 flex items-center justify-center shrink-0">
                    <XCircle className="w-7 h-7 text-rose-600" />
                  </div>
                  <div>
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-xs font-mono font-black uppercase tracking-wider inline-block">
                      {isBn ? '✕ বাতিলকৃত সনদ' : '✕ REVOKED CERTIFICATE'}
                    </span>
                    <h4 className="text-base font-black text-rose-950 mt-0.5">
                      {isBn ? 'বাতিলকৃত পার্টনার সনদপত্র' : 'Revoked Partner Certificate'}
                    </h4>
                  </div>
                </div>

                <div className="p-3 bg-rose-100/70 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1">
                  <p className="font-bold">{result.message}</p>
                  {result.revokedAt && (
                    <p className="text-xs font-mono text-rose-800">
                      {isBn ? 'বাতিলের তারিখ: ' : 'Revoked At: '}
                      {new Date(result.revokedAt).toLocaleString(isBn ? 'bn-BD' : 'en-US')}
                    </p>
                  )}
                  {result.revokeReason && (
                    <p className="text-xs text-rose-800">
                      {isBn ? 'বাতিলের কারণ: ' : 'Reason: '}
                      <strong>{result.revokeReason}</strong>
                    </p>
                  )}
                </div>

                <div className="p-3 bg-white rounded-xl border border-rose-200 space-y-1 text-xs">
                  <div className="flex justify-between py-0.5 font-mono">
                    <span className="text-slate-500 font-sans">
                      {isBn ? 'সনদ নম্বর:' : 'Certificate No:'}
                    </span>
                    <strong className="text-slate-900">{result.certificateNumber}</strong>
                  </div>
                  <div className="flex justify-between py-0.5">
                    <span className="text-slate-500">
                      {isBn ? 'অংশীদারের নাম:' : 'Partner Name:'}
                    </span>
                    <strong className="text-slate-900">
                      {isBn ? result.partnerName : result.partnerNameEn || result.partnerName}
                    </strong>
                  </div>
                  <div className="flex justify-between py-0.5 font-mono">
                    <span className="text-slate-500 font-sans">
                      {isBn ? 'অংশীদার আইডি:' : 'Partner ID:'}
                    </span>
                    <strong className="text-slate-900">{result.partnerId}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* Not Found Status Card */}
            {result.status === 'NOT_FOUND' && (
              <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-900">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>
                    {isBn ? 'সনদপত্রের কোনো রেকর্ড পাওয়া যায়নি' : 'No Certificate Record Found'}
                  </span>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  {result.message}
                </p>
                <p className="text-xs text-slate-500 font-mono">
                  {isBn
                    ? 'অনুগ্রহ করে সনদ নম্বরটি সঠিকভাবে পুনরায় টাইপ করুন অথবা সমিতির কার্যালয়ে যোগাযোগ করুন।'
                    : 'Please re-enter the certificate number carefully or contact the society office.'}
                </p>
              </div>
            )}

            {/* Privacy Protection Notice */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500 space-y-0.5 leading-relaxed">
              <strong className="text-slate-700 block">
                {isBn ? 'গোপনীয়তা সুরক্ষা নীতি:' : 'Privacy Guard Policy:'}
              </strong>
              <p>
                {isBn
                  ? 'সমবায় নীতিমালা ও ডিজিটাল নিরাপত্তা আইন অনুযায়ী অংশীদারের মোবাইল নম্বর, জাতীয় পরিচয়পত্র (NID), আমানত/বিনিয়োগের পরিমাণ বা আর্থিক মুনাফার মতো সংবেদনশীল তথ্য পাবলিক ভেরিফিকেশনে সম্পূর্ণ গোপন রাখা হয়।'
                  : 'In compliance with cooperative regulations and digital security standards, sensitive partner details such as mobile numbers, NID, capital amounts, and financial profits are strictly omitted from public verification.'}
              </p>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="pt-2 flex items-center justify-between border-t border-slate-100 text-xs font-mono">
          <span className="text-slate-400 text-xs">
            {isBn ? 'BBL SOMITI অনলাইন যাচাই সিস্টেম' : 'BBL SOMITI Online Verification Engine'}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer font-sans"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};
