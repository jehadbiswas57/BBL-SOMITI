import React, { useState, useMemo } from 'react';
import { partnerService } from '../../../services/partnerService';
import {
  partnerCertificateService,
  GlobalCertificateTemplateSettings,
} from '../../../services/partnerCertificateService';
import { partnerFinancialService } from '../../../services/partnerFinancialService';
import { PartnerRecord } from '../../../types/partner';
import { PartnerCertificateRecord, CertificateAuditLog } from '../../../types/partnerCertificate';
import { PartnerAgreementTemplate } from '../../../types/partnerFinancial';
import { Language } from '../../../types';
import { formatNumber } from '../../../utils/formatters';
import { PartnerCertificateModal } from '../../partner/PartnerCertificateModal';
import { CertificateVerificationModal } from '../../common/CertificateVerificationModal';
import {
  Award,
  Search,
  CheckCircle2,
  XCircle,
  Printer,
  ShieldCheck,
  RefreshCw,
  FileText,
  History,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  SlidersHorizontal,
  ScrollText,
} from 'lucide-react';
import { ModalPortal } from '../../common/ModalPortal';
import { sanitizeAuthorityLabel } from '../../../utils/authorityLabel';

interface PartnerCertificateManagementViewProps {
  lang?: Language;
  onSelectPartner?: (partnerId: string) => void;
}

export const PartnerCertificateManagementView: React.FC<PartnerCertificateManagementViewProps> = ({
  lang = 'bn',
  onSelectPartner: _onSelectPartner,
}) => {
  const isBn = lang === 'bn';
  const [subTab, setSubTab] = useState<'CERT_LIST' | 'CERT_SETTINGS' | 'AGREEMENT_SETTINGS'>('CERT_LIST');

  const [partners, setPartners] = useState<PartnerRecord[]>(() =>
    partnerService.getAllPartners()
  );
  const [certificates, setCertificates] = useState<PartnerCertificateRecord[]>(() =>
    partnerCertificateService.getAllCertificates()
  );
  const [auditLogs, setAuditLogs] = useState<CertificateAuditLog[]>(() =>
    partnerCertificateService.getAllAuditLogs()
  );

  // Global Certificate Template Settings state
  const [certSettings, setCertSettings] = useState<GlobalCertificateTemplateSettings>(() =>
    partnerCertificateService.getGlobalCertificateSettings()
  );

  // Partnership Agreement Template state
  const [agreementForm, setAgreementForm] = useState<PartnerAgreementTemplate>(() =>
    partnerFinancialService.getAgreementTemplate()
  );

  // Filters
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ISSUED' | 'NOT_ISSUED' | 'REVOKED'>('ALL');

  // Modals
  const [selectedCert, setSelectedCert] = useState<PartnerCertificateRecord | null>(null);
  const [verifyCertNumber, setVerifyCertNumber] = useState<string | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [reissueConfirmPartnerId, setReissueConfirmPartnerId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refreshData = () => {
    setPartners(partnerService.getAllPartners());
    setCertificates(partnerCertificateService.getAllCertificates());
    setAuditLogs(partnerCertificateService.getAllAuditLogs());
  };

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  // Generate Certificate handler
  const handleGenerate = async (partnerId: string) => {
    const res = await partnerCertificateService.generateCertificate({
      partnerId,
      actor: isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
    });

    if (res.success && res.certificate) {
      showToast(res.message, 'success');
      refreshData();
      setSelectedCert(res.certificate);
    } else {
      showToast(res.message, 'error');
    }
  };

  // Re-issue Certificate handler (opens in-app confirmation modal)
  const handleReissue = (partnerId: string) => {
    setReissueConfirmPartnerId(partnerId);
  };

  const confirmReissueCertificate = async () => {
    if (!reissueConfirmPartnerId) return;
    const partnerId = reissueConfirmPartnerId;
    setReissueConfirmPartnerId(null);
    const res = await partnerCertificateService.reissueCertificate(
      partnerId,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority',
      isBn ? 'দাপ্তরিক ড্যাশবোর্ড থেকে পুনঃইস্যু' : 'Re-issued from management dashboard'
    );
    if (res.success && res.certificate) {
      showToast(res.message, 'success');
      refreshData();
      setSelectedCert(res.certificate);
    } else {
      showToast(res.message, 'error');
    }
  };

  // Save Global Certificate Defaults
  const handleSaveGlobalCertSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const res = partnerCertificateService.updateGlobalCertificateSettings(
      certSettings,
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    setCertSettings(res.settings);
    showToast(res.message, 'success');
  };

  const handleResetGlobalCertSettings = () => {
    const res = partnerCertificateService.resetGlobalCertificateSettings(
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    setCertSettings(res.settings);
    showToast(
      isBn ? 'সনদপত্রের ডিফল্ট সেটিংস রিসেট করা হয়েছে।' : 'Certificate default settings have been reset.',
      'success'
    );
  };

  // Save Agreement Template
  const handleSaveAgreementTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedClauses = agreementForm.clauses.map((cl, idx) => ({
      ...cl,
      clauseNumber: idx + 1,
    }));
    const res = partnerFinancialService.updateAgreementTemplate(
      {
        ...agreementForm,
        clauses: normalizedClauses,
      },
      isBn ? 'সমিতি কর্তৃপক্ষ' : 'Managing Authority'
    );
    setAgreementForm(res.template);
    showToast(res.message, 'success');
  };

  const handleAddClause = () => {
    const nextNum = agreementForm.clauses.length + 1;
    setAgreementForm({
      ...agreementForm,
      clauses: [
        ...agreementForm.clauses,
        {
          id: `cl-${Date.now()}`,
          clauseNumber: nextNum,
          titleBn: isBn ? `${nextNum}. নতুন শর্তাবলী` : `${nextNum}. New Clause`,
          contentBn: '',
          isMandatory: false,
        },
      ],
    });
  };

  const handleDeleteClause = (clauseId: string) => {
    const remaining = agreementForm.clauses
      .filter((c) => c.id !== clauseId)
      .map((c, idx) => ({ ...c, clauseNumber: idx + 1 }));
    setAgreementForm({ ...agreementForm, clauses: remaining });
  };

  // KPI Calculations
  const activePartners = partners.filter((p) => p.status === 'ACTIVE').length;
  const validCerts = certificates.filter((c) => c.status === 'VALID').length;
  const revokedCerts = certificates.filter((c) => c.status === 'REVOKED').length;
  const pendingIssueCount = activePartners - validCerts;

  // Filtered List
  const filteredList = useMemo(() => {
    return partners
      .map((partner) => {
        const cert = partnerCertificateService.getCertificateByPartnerId(partner.id);
        return {
          partner,
          certificate: cert,
          hasCert: !!cert && cert.status === 'VALID',
          isRevoked: !!cert && cert.status === 'REVOKED',
        };
      })
      .filter(({ partner, certificate, hasCert, isRevoked }) => {
        if (statusFilter === 'ISSUED' && !hasCert) return false;
        if (statusFilter === 'NOT_ISSUED' && (hasCert || isRevoked)) return false;
        if (statusFilter === 'REVOKED' && !isRevoked) return false;

        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase();
          const matchName =
            partner.partnerName.toLowerCase().includes(q) ||
            (partner.partnerNameEn || '').toLowerCase().includes(q);
          const matchId = partner.id.toLowerCase().includes(q);
          const matchCertNo = certificate?.certificateNumber.toLowerCase().includes(q);
          return matchName || matchId || matchCertNo;
        }

        return true;
      });
  }, [partners, certificates, searchTerm, statusFilter]);

  return (
    <div className="space-y-6 font-bengali">
      {/* Toast Feedback */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center justify-between border animate-fadeIn ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="cursor-pointer font-black px-1">
            &times;
          </button>
        </div>
      )}

      {/* Top Banner & Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0F2942] via-[#1E3A8A] to-[#0F2942] text-white p-6 shadow-xl border border-[#D4AF37]/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-black font-mono tracking-widest uppercase">
              {isBn ? 'সনদ ও চুক্তিনামা কেন্দ্র' : 'CERTIFICATES & AGREEMENTS'}
            </span>
            <span className="text-slate-300 text-xs font-mono">
              {isBn ? 'BBL SOMITI • পাংশা, রাজবাড়ী' : 'BBL SOMITI • Pangsha, Rajbari'}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black">
            {isBn ? 'সনদপত্র ও চুক্তিনামা ব্যবস্থাপনা কেন্দ্র' : 'Certificate & Agreement Management Center'}
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            {isBn
              ? 'পার্টনারদের সনদপত্র ইস্যু ও যাচাইয়ের পাশাপাশি সমিতির ডিফল্ট সনদপত্রের লেখা/স্বাক্ষর/সিল এবং অংশীদারিত্ব চুক্তিনামার সকল শর্তাবলী এখান থেকে সরাসরি এডিট করুন।'
              : 'Issue and verify partner certificates, and customize global certificate defaults, signatures, official seals, and partnership agreement clauses.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setVerifyCertNumber('')}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold border border-white/20 flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            <span>{isBn ? 'সনদপত্র যাচাই' : 'Verify Certificate'}</span>
          </button>
          <button
            onClick={() => setShowHistoryModal(true)}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer transition-all"
          >
            <History className="w-4 h-4" />
            <span>
              {isBn ? `সনদ অডিট লগ (${formatNumber(auditLogs.length, lang)})` : `Audit Log (${formatNumber(auditLogs.length, lang)})`}
            </span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-100 rounded-2xl text-xs font-bold">
        <button
          type="button"
          onClick={() => setSubTab('CERT_LIST')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition-all ${
            subTab === 'CERT_LIST'
              ? 'bg-white text-blue-900 shadow-xs font-extrabold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Award className="w-4 h-4 text-amber-600" />
          <span>
            {isBn ? `পার্টনার সনদ তালিকা (${formatNumber(partners.length, lang)})` : `Partner Certificates (${formatNumber(partners.length, lang)})`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('CERT_SETTINGS')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition-all ${
            subTab === 'CERT_SETTINGS'
              ? 'bg-white text-blue-900 shadow-xs font-extrabold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4 text-blue-700" />
          <span>{isBn ? 'সনদপত্র সেটিংস ও এডিট' : 'Certificate Template Settings'}</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('AGREEMENT_SETTINGS')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition-all ${
            subTab === 'AGREEMENT_SETTINGS'
              ? 'bg-white text-emerald-900 shadow-xs font-extrabold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ScrollText className="w-4 h-4 text-emerald-700" />
          <span>
            {isBn
              ? `চুক্তিনামা সেটিংস ও এডিট (${formatNumber(agreementForm.clauses.length, lang)} শর্ত)`
              : `Agreement Clauses Editor (${formatNumber(agreementForm.clauses.length, lang)})`}
          </span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* SUB-TAB 1: PARTNER CERTIFICATES LIST                                */}
      {/* =================================================================== */}
      {subTab === 'CERT_LIST' && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-1">
              <span className="text-xs font-bold text-slate-500 block">
                {isBn ? 'মোট সক্রিয় অংশীদার' : 'Total Active Partners'}
              </span>
              <span className="text-xl sm:text-2xl font-black font-mono text-slate-900 block">
                {formatNumber(activePartners, lang)}
              </span>
              <span className="text-xs text-emerald-700 font-bold block">
                {isBn ? 'অনুমোদিত অংশীদার' : 'Approved Partners'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-emerald-200 shadow-2xs space-y-1">
              <span className="text-xs font-bold text-emerald-800 block">
                {isBn ? 'বৈধ ইস্যুকৃত সনদ' : 'Valid Issued Certificates'}
              </span>
              <span className="text-xl sm:text-2xl font-black font-mono text-emerald-700 block">
                {formatNumber(validCerts, lang)}
              </span>
              <span className="text-xs text-emerald-600 font-bold block">
                {isBn ? '✓ সক্রিয় ও প্রত্যয়িত' : '✓ Active & Certified'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-amber-200 shadow-2xs space-y-1">
              <span className="text-xs font-bold text-amber-800 block">
                {isBn ? 'সনদ ইস্যু বাকি' : 'Pending Issuance'}
              </span>
              <span className="text-xl sm:text-2xl font-black font-mono text-amber-700 block">
                {formatNumber(Math.max(0, pendingIssueCount), lang)}
              </span>
              <span className="text-xs text-amber-600 font-bold block">
                {isBn ? 'ইস্যুযোগ্য অংশীদার' : 'Eligible Partners'}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-rose-200 shadow-2xs space-y-1">
              <span className="text-xs font-bold text-rose-800 block">
                {isBn ? 'বাতিলকৃত সনদ' : 'Revoked Certificates'}
              </span>
              <span className="text-xl sm:text-2xl font-black font-mono text-rose-700 block">
                {formatNumber(revokedCerts, lang)}
              </span>
              <span className="text-xs text-rose-600 font-bold block">
                {isBn ? 'অনলাইনে অবৈধ' : 'Invalidated Online'}
              </span>
            </div>
          </div>

          {/* Controls & Search */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    isBn
                      ? 'অংশীদার নাম, আইডি বা সনদ নং খুঁজুন...'
                      : 'Search partner name, ID, or certificate no...'
                  }
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-hidden focus:border-blue-700"
                />
              </div>

              <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl text-xs font-bold w-full sm:w-auto overflow-x-auto">
                <button
                  onClick={() => setStatusFilter('ALL')}
                  className={`px-3 py-1.5 rounded-xl cursor-pointer transition-all ${
                    statusFilter === 'ALL'
                      ? 'bg-white shadow-xs text-blue-900 font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isBn ? `সকল (${formatNumber(partners.length, lang)})` : `All (${formatNumber(partners.length, lang)})`}
                </button>
                <button
                  onClick={() => setStatusFilter('ISSUED')}
                  className={`px-3 py-1.5 rounded-xl cursor-pointer transition-all ${
                    statusFilter === 'ISSUED'
                      ? 'bg-white shadow-xs text-emerald-800 font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isBn ? `ইস্যুকৃত (${formatNumber(validCerts, lang)})` : `Issued (${formatNumber(validCerts, lang)})`}
                </button>
                <button
                  onClick={() => setStatusFilter('NOT_ISSUED')}
                  className={`px-3 py-1.5 rounded-xl cursor-pointer transition-all ${
                    statusFilter === 'NOT_ISSUED'
                      ? 'bg-white shadow-xs text-amber-800 font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isBn
                    ? `ইস্যু বাকি (${formatNumber(Math.max(0, pendingIssueCount), lang)})`
                    : `Pending (${formatNumber(Math.max(0, pendingIssueCount), lang)})`}
                </button>
                <button
                  onClick={() => setStatusFilter('REVOKED')}
                  className={`px-3 py-1.5 rounded-xl cursor-pointer transition-all ${
                    statusFilter === 'REVOKED'
                      ? 'bg-white shadow-xs text-rose-800 font-black'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isBn ? `বাতিলকৃত (${formatNumber(revokedCerts, lang)})` : `Revoked (${formatNumber(revokedCerts, lang)})`}
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-2xl overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="py-3 px-3">{isBn ? 'অংশীদার বিবরণ' : 'Partner Details'}</th>
                    <th className="py-3 px-3">{isBn ? 'ভর্তির তারিখ' : 'Admission Date'}</th>
                    <th className="py-3 px-3">{isBn ? 'সনদ নম্বর' : 'Certificate No'}</th>
                    <th className="py-3 px-3">{isBn ? 'ইস্যুর তারিখ' : 'Issue Date'}</th>
                    <th className="py-3 px-3">{isBn ? 'সনদ স্থিতি' : 'Status'}</th>
                    <th className="py-3 px-3 text-right">{isBn ? 'সনদপত্র কার্যক্রম' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        {isBn ? 'কোনো অংশীদারের রেকর্ড পাওয়া যায়নি।' : 'No partner records found.'}
                      </td>
                    </tr>
                  ) : (
                    filteredList.map(({ partner, certificate }) => (
                      <tr key={partner.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            {partner.photoUrl ? (
                              <img
                                src={partner.photoUrl}
                                alt={partner.partnerName}
                                className="w-9 h-9 rounded-xl object-cover border border-[#D4AF37]"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-900 font-bold flex items-center justify-center text-xs">
                                {partner.partnerName.slice(0, 2)}
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-900">
                                  {isBn ? partner.partnerName : partner.partnerNameEn || partner.partnerName}
                                </span>
                                <span className="font-mono text-xs bg-blue-50 text-blue-800 px-1.5 py-0.2 rounded border border-blue-200">
                                  {partner.id}
                                </span>
                              </div>
                              <span className="text-xs text-slate-500 font-mono">
                                {isBn ? 'পিতা' : 'Father'}: {partner.fatherName || (isBn ? 'সংরক্ষিত' : 'Protected')} • {partner.mobileNumber}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-slate-700">
                          {partner.joinedDate || '2026-06-01'}
                        </td>

                        <td className="py-3 px-3 font-mono">
                          {certificate ? (
                            <span className="font-black text-amber-900 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              {certificate.certificateNumber}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-sans italic">
                              {isBn ? 'ইস্যু করা হয়নি' : 'Not Issued'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 font-mono text-slate-600">
                          {certificate?.issueDate || '—'}
                        </td>

                        <td className="py-3 px-3">
                          {certificate ? (
                            certificate.status === 'VALID' ? (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                {isBn ? 'বৈধ ও সক্রিয়' : 'Valid & Active'}
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 inline-flex items-center gap-1">
                                <XCircle className="w-3 h-3" />
                                {isBn ? 'বাতিলকৃত' : 'Revoked'}
                              </span>
                            )
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 inline-flex items-center gap-1">
                              {isBn ? 'অপেক্ষমাণ' : 'Pending'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {certificate ? (
                              <>
                                <button
                                  onClick={() => setSelectedCert(certificate)}
                                  className="px-2.5 py-1 bg-gradient-to-r from-blue-900 to-indigo-900 hover:from-blue-950 hover:to-indigo-950 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>{isBn ? 'প্রিভিউ ও এডিট' : 'Preview & Edit'}</span>
                                </button>
                                <button
                                  onClick={() => setVerifyCertNumber(certificate.certificateNumber)}
                                  className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-bold border border-blue-200 flex items-center gap-1 cursor-pointer"
                                >
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>{isBn ? 'যাচাই' : 'Verify'}</span>
                                </button>
                                <button
                                  onClick={() => handleReissue(partner.id)}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-0.5 cursor-pointer"
                                  title={isBn ? 'নতুন সংস্করণ পুনঃইস্যু' : 'Reissue New Version'}
                                >
                                  <RefreshCw className="w-3 h-3" />
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => handleGenerate(partner.id)}
                                className="px-3 py-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                              >
                                <Award className="w-3.5 h-3.5 text-amber-300" />
                                <span>{isBn ? 'সনদ তৈরি করুন' : 'Generate Certificate'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 2: GLOBAL CERTIFICATE TEMPLATE EDITOR                       */}
      {/* =================================================================== */}
      {subTab === 'CERT_SETTINGS' && (
        <form
          onSubmit={handleSaveGlobalCertSettings}
          className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-black text-slate-900">
                {isBn ? 'সকল পার্টনার সনদপত্রের ডিফল্ট সেটিংস এডিটর' : 'Default Certificate Settings Editor'}
              </h3>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'এখানে সংরক্ষিত তথ্য সকল নতুন ও পূর্বে ইস্যুকৃত সনদপত্রে (কাস্টম পরিবর্তন ছাড়া) প্রযোজ্য হবে।'
                  : 'Settings saved here apply to all newly and previously issued certificates without custom overrides.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetGlobalCertSettings}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isBn ? 'ডিফল্ট রিসেট' : 'Reset Default'}</span>
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isBn ? 'সনদ সেটিংস সংরক্ষণ' : 'Save Certificate Settings'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সমিতির বাংলা নাম' : 'Society Name (Bengali)'}</label>
              <input
                type="text"
                value={certSettings.somitiNameBn}
                onChange={(e) => setCertSettings({ ...certSettings, somitiNameBn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সমিতির ইংরেজি নাম' : 'Society Name (English)'}</label>
              <input
                type="text"
                value={certSettings.somitiNameEn}
                onChange={(e) => setCertSettings({ ...certSettings, somitiNameEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সমিতির ঠিকানা' : 'Society Address'}</label>
              <input
                type="text"
                value={certSettings.somitiAddress}
                onChange={(e) => setCertSettings({ ...certSettings, somitiAddress: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'রেজিস্ট্রেশন নম্বর' : 'Registration Number'}</label>
              <input
                type="text"
                value={certSettings.regNumber}
                onChange={(e) => setCertSettings({ ...certSettings, regNumber: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সনদপত্র শিরোনাম (বাংলা)' : 'Certificate Title (Bengali)'}</label>
              <input
                type="text"
                value={certSettings.certificateTitleBn}
                onChange={(e) => setCertSettings({ ...certSettings, certificateTitleBn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সনদপত্র শিরোনাম (ইংরেজি)' : 'Certificate Title (English)'}</label>
              <input
                type="text"
                value={certSettings.certificateTitleEn}
                onChange={(e) => setCertSettings({ ...certSettings, certificateTitleEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'স্লোগান (বাংলা)' : 'Slogan (Bengali)'}</label>
              <input
                type="text"
                value={certSettings.sloganBn}
                onChange={(e) => setCertSettings({ ...certSettings, sloganBn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'থিম ও বর্ডার প্যালেট' : 'Theme & Border Palette'}</label>
              <select
                value={certSettings.themeColor}
                onChange={(e) =>
                  setCertSettings({
                    ...certSettings,
                    themeColor: e.target.value as GlobalCertificateTemplateSettings['themeColor'],
                  })
                }
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
              >
                <option value="NAVY_GOLD">{isBn ? 'রয়্যাল নেভি ও গোল্ড' : 'Royal Navy & Gold'}</option>
                <option value="EMERALD_GOLD">{isBn ? 'এমারেল্ড গ্রিন ও গোল্ড' : 'Emerald Green & Gold'}</option>
                <option value="CRIMSON_GOLD">{isBn ? 'রয়্যাল ক্রিমসন ও গোল্ড' : 'Royal Crimson & Gold'}</option>
                <option value="SLATE_GOLD">{isBn ? 'ক্লাসিক স্লেট ও সিলভার' : 'Classic Slate & Silver'}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'ঘোষণাপত্র (বাংলা বিবৃতি)' : 'Declaration Statement (Bengali)'}</label>
              <textarea
                rows={4}
                value={certSettings.declarationTextBn}
                onChange={(e) => setCertSettings({ ...certSettings, declarationTextBn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl leading-relaxed"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'ঘোষণাপত্র (ইংরেজি বিবৃতি)' : 'Declaration Statement (English)'}</label>
              <textarea
                rows={4}
                value={certSettings.declarationTextEn}
                onChange={(e) => setCertSettings({ ...certSettings, declarationTextEn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-sans leading-relaxed"
              />
            </div>
          </div>

          {/* Signatures & Seal Settings */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
            <div className="space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={certSettings.showChairmanSignature}
                  onChange={(e) => setCertSettings({ ...certSettings, showChairmanSignature: e.target.checked })}
                />
                <span>{isBn ? 'সভাপতির স্বাক্ষর দেখান' : 'Show Chairman Signature'}</span>
              </label>
              <input
                type="text"
                value={certSettings.chairmanName}
                onChange={(e) => setCertSettings({ ...certSettings, chairmanName: e.target.value })}
                placeholder={isBn ? 'সভাপতির নাম' : 'Chairman Name'}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                value={certSettings.chairmanTitle}
                onChange={(e) => setCertSettings({ ...certSettings, chairmanTitle: e.target.value })}
                placeholder={isBn ? 'পদবি' : 'Designation'}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={certSettings.showMdSignature}
                  onChange={(e) => setCertSettings({ ...certSettings, showMdSignature: e.target.checked })}
                />
                <span>{isBn ? 'পরিচালকের স্বাক্ষর দেখান' : 'Show Director Signature'}</span>
              </label>
              <input
                type="text"
                value={certSettings.mdName}
                onChange={(e) => setCertSettings({ ...certSettings, mdName: e.target.value })}
                placeholder={isBn ? 'পরিচালকের নাম' : 'Director Name'}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                value={certSettings.mdTitle}
                onChange={(e) => setCertSettings({ ...certSettings, mdTitle: e.target.value })}
                placeholder={isBn ? 'পদবি' : 'Designation'}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={certSettings.showOfficialSeal}
                  onChange={(e) => setCertSettings({ ...certSettings, showOfficialSeal: e.target.checked })}
                />
                <span>{isBn ? 'অফিশিয়াল সিল দেখান' : 'Show Official Seal'}</span>
              </label>
              <input
                type="text"
                value={certSettings.sealText}
                onChange={(e) => setCertSettings({ ...certSettings, sealText: e.target.value })}
                placeholder={isBn ? 'সিলের লেখা' : 'Seal Text'}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono"
              />
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={certSettings.watermarkEnabled}
                  onChange={(e) => setCertSettings({ ...certSettings, watermarkEnabled: e.target.checked })}
                />
                <span>{isBn ? `ওয়াটারমার্ক (${certSettings.watermarkText})` : `Watermark (${certSettings.watermarkText})`}</span>
              </label>
            </div>
          </div>
        </form>
      )}

      {/* =================================================================== */}
      {/* SUB-TAB 3: PARTNERSHIP AGREEMENT EDITOR                             */}
      {/* =================================================================== */}
      {subTab === 'AGREEMENT_SETTINGS' && (
        <form
          onSubmit={handleSaveAgreementTemplate}
          className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-black text-slate-900">
                {isBn ? 'অংশীদারিত্ব চুক্তিনামা টেমপ্লেট এডিটর' : 'Partnership Agreement Template Editor'}
              </h3>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'এখানে সংরক্ষিত শিরোনাম, ঠিকানা, রেজিস্ট্রেশন নম্বর ও সকল শর্তাবলী পার্টনার চুক্তিনামা প্রিন্ট ও পোর্টালে প্রদর্শিত হবে।'
                  : 'Title, address, registration number, and clauses saved here will appear in printed agreements and the portal.'}
              </p>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isBn ? 'চুক্তিনামা সংরক্ষণ করুন' : 'Save Agreement'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'চুক্তিনামার শিরোনাম' : 'Agreement Title'}</label>
              <input
                type="text"
                value={agreementForm.titleBn}
                onChange={(e) => setAgreementForm({ ...agreementForm, titleBn: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সংস্করণ' : 'Version'}</label>
              <input
                type="text"
                value={agreementForm.version}
                onChange={(e) => setAgreementForm({ ...agreementForm, version: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'সমিতির ঠিকানা' : 'Society Address'}</label>
              <input
                type="text"
                value={agreementForm.somitiAddress || (isBn ? 'পাংশা, রাজবাড়ী' : 'Pangsha, Rajbari')}
                onChange={(e) => setAgreementForm({ ...agreementForm, somitiAddress: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'রেজিস্ট্রেশন নম্বর' : 'Registration Number'}</label>
              <input
                type="text"
                value={agreementForm.regNumber || 'সমবায়-২০২৬-০৮৯১'}
                onChange={(e) => setAgreementForm({ ...agreementForm, regNumber: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{isBn ? 'কার্যকর তারিখ' : 'Effective Date'}</label>
              <input
                type="date"
                value={agreementForm.effectiveDate}
                onChange={(e) => setAgreementForm({ ...agreementForm, effectiveDate: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">{isBn ? 'চুক্তিনামার নিচের নোট' : 'Agreement Footer Note'}</label>
            <input
              type="text"
              value={agreementForm.footerNoteBn || ''}
              onChange={(e) => setAgreementForm({ ...agreementForm, footerNoteBn: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>

          {/* Editable Clauses List */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-sm text-slate-900 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-emerald-700" />
                <span>
                  {isBn
                    ? `চুক্তির ধারাসমূহ ও শর্তাবলী (${formatNumber(agreementForm.clauses.length, lang)})`
                    : `Agreement Clauses & Terms (${formatNumber(agreementForm.clauses.length, lang)})`}
                </span>
              </h4>
              <button
                type="button"
                onClick={handleAddClause}
                className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isBn ? 'নতুন শর্ত যোগ' : 'Add Clause'}</span>
              </button>
            </div>

            <div className="space-y-3">
              {agreementForm.clauses.map((clause, index) => (
                <div
                  key={clause.id}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold text-slate-500">
                      {isBn ? `ধারা #${formatNumber(index + 1, lang)}` : `Clause #${index + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteClause(clause.id)}
                      className="px-2 py-1 rounded-lg text-rose-700 hover:bg-rose-100 flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{isBn ? 'মুছুন' : 'Delete'}</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    value={clause.titleBn}
                    onChange={(e) => {
                      const next = agreementForm.clauses.map((c) =>
                        c.id === clause.id ? { ...c, titleBn: e.target.value } : c
                      );
                      setAgreementForm({ ...agreementForm, clauses: next });
                    }}
                    placeholder={isBn ? 'ধারার শিরোনাম' : 'Clause title'}
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-900"
                  />

                  <textarea
                    rows={3}
                    value={clause.contentBn}
                    onChange={(e) => {
                      const next = agreementForm.clauses.map((c) =>
                        c.id === clause.id ? { ...c, contentBn: e.target.value } : c
                      );
                      setAgreementForm({ ...agreementForm, clauses: next });
                    }}
                    placeholder={isBn ? 'ধারার বিস্তারিত শর্তাবলী...' : 'Detailed terms of this clause...'}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl leading-relaxed"
                  />
                </div>
              ))}
            </div>
          </div>
        </form>
      )}

      {/* Certificate Modal */}
      {selectedCert && (
        <PartnerCertificateModal
          certificate={selectedCert}
          onClose={() => setSelectedCert(null)}
          isAdmin={true}
          lang={lang}
          onRefresh={refreshData}
          onVerify={(certNum) => setVerifyCertNumber(certNum)}
        />
      )}

      {/* Online Verification Modal */}
      {verifyCertNumber !== null && (
        <CertificateVerificationModal
          initialCertNumber={verifyCertNumber}
          lang={lang}
          onClose={() => setVerifyCertNumber(null)}
        />
      )}

      {/* Audit Log Modal */}
      {showHistoryModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92dvh] flex flex-col font-bengali">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <History className="w-5 h-5 text-amber-600 shrink-0" />
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                  {isBn ? 'সনদপত্র ইস্যু ও অ্যাকশন হিস্ট্রি' : 'Certificate Issuance & Action History'}
                </h3>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 text-xs">
              {auditLogs.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  {isBn ? 'কোনো হিস্ট্রি রেকর্ড পাওয়া যায়নি।' : 'No history records found.'}
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 font-mono"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          log.action === 'GENERATED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : log.action === 'PRINTED'
                            ? 'bg-blue-100 text-blue-800'
                            : log.action === 'REVOKED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {log.action}
                      </span>
                      <span className="text-xs text-slate-400">
                        {new Date(log.timestamp).toLocaleString(isBn ? 'bn-BD' : 'en-US')}
                      </span>
                    </div>
                    <p className="text-slate-700 font-sans text-xs">{log.details}</p>
                    <span className="text-xs text-slate-500 block">
                      {isBn ? 'কার্যকারী' : 'Actor'}: {sanitizeAuthorityLabel(log.actor, lang)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 flex justify-end border-t border-slate-100">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                {isBn ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {reissueConfirmPartnerId && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs font-bengali overflow-y-auto">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
              {isBn ? 'সনদপত্র পুনঃইস্যু নিশ্চিত করুন' : 'Confirm Certificate Reissue'}
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isBn
                ? 'আপনি কি এই অংশীদারের জন্য একটি নতুন সনদপত্র পুনঃইস্যু করতে চান? পূর্বের সনদপত্রটি বাতিল হিসেবে চিহ্নিত হবে।'
                : 'Do you want to reissue a new certificate for this partner? The previous certificate will be marked as revoked.'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReissueConfirmPartnerId(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void confirmReissueCertificate()}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
              >
                {isBn ? 'নিশ্চিত ও পুনঃইস্যু করুন' : 'Confirm & Reissue'}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
