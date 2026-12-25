import React, { useState, useMemo, useEffect } from 'react';
import {
  PartnerApplicationRecord,
  PartnerApplicationStatus,
} from '../../../types/partnerApplication';
import { partnerApplicationService } from '../../../services/partnerApplicationService';
import { partnerService } from '../../../services/partnerService';
import { Language } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { PartnerAgreementPrintModal } from '../../partner/PartnerAgreementPrintModal';
import {
  Briefcase,
  Users,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Printer,
  Eye,
  ShieldCheck,
  Check,
  X,
  Send,
  DollarSign,
  TrendingUp,
  UserCheck,
  Layers,
  ArrowRight,
  ShieldAlert,
  ChevronRight,
  PlusCircle,
  Phone,
  Building2,
  CreditCard,
  Lock,
  User,
  MapPin,
  Heart,
  Globe,
  PenTool,
  AlertTriangle,
} from 'lucide-react';
import { ModalPortal } from '../../common/ModalPortal';

interface PartnerAdmissionDashboardProps {
  lang: Language;
  onOpenNewApplicationModal: () => void;
  onRefreshPartners?: () => void;
  initialSelectedAppId?: string | null;
  onClearInitialSelectedApp?: () => void;
}

export const PartnerAdmissionDashboard: React.FC<PartnerAdmissionDashboardProps> = ({
  lang,
  onOpenNewApplicationModal,
  onRefreshPartners,
  initialSelectedAppId,
  onClearInitialSelectedApp,
}) => {
  const isBn = lang === 'bn';
  const [applications, setApplications] = useState<PartnerApplicationRecord[]>(() =>
    partnerApplicationService.getAllApplications()
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Selected Application for Detail View
  const [selectedApp, setSelectedApp] = useState<PartnerApplicationRecord | null>(null);

  // Sub-Modals
  const [showAgreementModal, setShowAgreementModal] = useState<boolean>(false);
  const [showSuperAdminModal, setShowSuperAdminModal] = useState<boolean>(false);
  const [showCorrectionModal, setShowCorrectionModal] = useState<boolean>(false);
  const [showRecommendModal, setShowRecommendModal] = useState<boolean>(false);
  const [showRejectModal, setShowRejectModal] = useState<boolean>(false);
  const [showDepositModal, setShowDepositModal] = useState<boolean>(false);

  // Form states for approval/correction/recommendation
  const [correctionNote, setCorrectionNote] = useState('');
  const [correctionFields, setCorrectionFields] = useState<string[]>([]);
  const [recommendNote, setRecommendNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [approvedTotalCapital, setApprovedTotalCapital] = useState<number>(500000);
  const [approvedDepositAmount, setApprovedDepositAmount] = useState<number>(10000);
  const [approvedShare, setApprovedShare] = useState<number>(5);
  const [superAdminNotes, setSuperAdminNotes] = useState('');
  const [customApprovalUserId, setCustomApprovalUserId] = useState('');
  const [customApprovalPassword, setCustomApprovalPassword] = useState('');
  const [customApprovalDesignation, setCustomApprovalDesignation] = useState('সাধারণ অংশীদার');
  const [customApprovalJoinedDate, setCustomApprovalJoinedDate] = useState('2026-06-01');

  // Deposit Form
  const [depositAmount, setDepositAmount] = useState<number>(10000);
  const [depositMethod, setDepositMethod] = useState<'BANK' | 'CASH' | 'BKASH' | 'NAGAD'>('BANK');
  const [depositRef, setDepositRef] = useState('');

  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refreshData = () => {
    const latest = partnerApplicationService.getAllApplications();
    setApplications(latest);
    setSelectedApp((prev) => {
      if (!prev) return null;
      return latest.find((a) => a.id === prev.id) || prev;
    });
    onRefreshPartners?.();
  };

  useEffect(() => {
    const handleSync = () => {
      const latest = partnerApplicationService.getAllApplications();
      setApplications(latest);
      setSelectedApp((prev) => {
        if (!prev) return null;
        return latest.find((a) => a.id === prev.id) || prev;
      });
    };
    window.addEventListener('bbl_partner_applications_updated', handleSync);
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_partners_updated', handleSync);
    window.addEventListener('bbl_partners_wiped', handleSync);
    return () => {
      window.removeEventListener('bbl_partner_applications_updated', handleSync);
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_partners_updated', handleSync);
      window.removeEventListener('bbl_partners_wiped', handleSync);
    };
  }, []);

  useEffect(() => {
    if (initialSelectedAppId) {
      const found = partnerApplicationService.getApplicationById(initialSelectedAppId);
      if (found) {
        setSelectedApp(found);
      }
      onClearInitialSelectedApp?.();
    }
  }, [initialSelectedAppId]);

  // 8 Status Calculations
  const kpis = useMemo(() => {
    const total = applications.length;
    const pending = applications.filter(
      (a) => a.status === 'PENDING' || a.status === 'SUBMITTED'
    ).length;
    const underReview = applications.filter((a) => a.status === 'UNDER_REVIEW').length;
    const correctionNeeded = applications.filter((a) => a.status === 'CORRECTION_REQUIRED').length;
    const resubmitted = applications.filter((a) => a.status === 'RESUBMITTED').length;
    const recommended = applications.filter((a) => a.status === 'RECOMMENDED').length;
    const approved = applications.filter((a) => a.status === 'APPROVED' || a.status === 'ACTIVE').length;
    const rejected = applications.filter((a) => a.status === 'REJECTED').length;

    return { total, pending, underReview, correctionNeeded, resubmitted, recommended, approved, rejected };
  }, [applications]);

  // Filtered Applications Table
  const filteredApps = useMemo(() => {
    return applications.filter((a) => {
      const matchSearch =
        a.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.fullNameBn.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.fullNameEn.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.primaryMobile.includes(searchTerm) ||
        (a.partnerId && a.partnerId.toLowerCase().includes(searchTerm.toLowerCase())) ||
        a.nid.includes(searchTerm);

      let matchStatus = true;
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'PENDING') {
          matchStatus = a.status === 'PENDING' || a.status === 'SUBMITTED';
        } else if (statusFilter === 'APPROVED') {
          matchStatus = a.status === 'APPROVED' || a.status === 'ACTIVE';
        } else {
          matchStatus = a.status === statusFilter;
        }
      }
      return matchSearch && matchStatus;
    });
  }, [applications, searchTerm, statusFilter]);

  // Quick Status Transition
  const handleTransition = (newStatus: PartnerApplicationStatus, remarks?: string) => {
    if (!selectedApp) return;
    const res = partnerApplicationService.transitionStatus({
      applicationId: selectedApp.id,
      newStatus,
      actor: 'যাচাইকারী কর্মকর্তা',
      actorRole: 'ADMIN',
      remarks,
    });
    if (res.success) {
      setActionMessage({ type: 'success', text: res.message });
      refreshData();
      setTimeout(() => setActionMessage(null), 4000);
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  // Correction Request
  const handleSubmitCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp || !correctionNote.trim()) return;

    const res = partnerApplicationService.transitionStatus({
      applicationId: selectedApp.id,
      newStatus: 'CORRECTION_REQUIRED',
      actor: 'যাচাইকারী কর্মকর্তা',
      actorRole: 'ADMIN',
      reason: correctionNote,
      remarks: 'আবেদনপত্রে নির্দিষ্ট কিছু তথ্য/ডকুমেন্ট সংশোধনের অনুরোধ পাঠানো হয়েছে',
      fieldsToCorrect: correctionFields,
    });

    if (res.success) {
      setShowCorrectionModal(false);
      setCorrectionNote('');
      setCorrectionFields([]);
      setActionMessage({ type: 'success', text: 'সংশোধনের অনুরোধ সফলভাবে আবেদনকারীকে পাঠানো হয়েছে।' });
      refreshData();
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  // Recommend Approval
  const handleSubmitRecommend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;

    const res = partnerApplicationService.transitionStatus({
      applicationId: selectedApp.id,
      newStatus: 'RECOMMENDED',
      actor: 'যাচাইকারী কর্মকর্তা (Examiner)',
      actorRole: 'ADMIN',
      remarks: recommendNote || 'সকল তথ্য ও ডকুমেন্ট পরীক্ষা করা হয়েছে এবং পরিচালনা পর্ষদের চূড়ান্ত অনুমোদনের জন্য সুপারিশ করা হলো।',
    });

    if (res.success) {
      setShowRecommendModal(false);
      setRecommendNote('');
      setActionMessage({ type: 'success', text: 'আবেদনটি পরিচালনা পর্ষদের চূড়ান্ত অনুমোদনের জন্য সুপারিশ করা হয়েছে।' });
      refreshData();
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  // Reject Application
  const handleSubmitReject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp || !rejectReason.trim()) return;

    const res = partnerApplicationService.transitionStatus({
      applicationId: selectedApp.id,
      newStatus: 'REJECTED',
      actor: 'যাচাইকারী কর্মকর্তা',
      actorRole: 'ADMIN',
      reason: rejectReason,
      remarks: 'আবেদনপত্র বাতিল করা হয়েছে',
    });

    if (res.success) {
      setShowRejectModal(false);
      setRejectReason('');
      setActionMessage({ type: 'success', text: 'আবেদনটি বাতিল করা হয়েছে।' });
      refreshData();
      setTimeout(() => setActionMessage(null), 4000);
    }
  };

  // Super Admin Final Approval
  const handleSuperAdminApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;

    const res = await partnerApplicationService.superAdminFinalApproval({
      applicationId: selectedApp.id,
      approvedTotalInvestment: Number(approvedTotalCapital),
      approvedInitialDeposit: Number(approvedDepositAmount),
      approvedSharePercent: Number(approvedShare),
      actor: 'সমিতি কর্তৃপক্ষ',
      superAdminNotes,
      customLoginUserId: customApprovalUserId.trim() || undefined,
      customPassword: customApprovalPassword.trim() || undefined,
      designation: customApprovalDesignation.trim() || undefined,
      joinedDate: customApprovalJoinedDate,
    });

    if (res.success) {
      setShowSuperAdminModal(false);
      setActionMessage({
        type: 'success',
        text: `সাফল্যের সাথে অংশীদার অনুমোদিত! পার্টনার আইডি: ${res.partnerId}, প্রাথমিক ব্যালেন্স: ৳ ০, লগইন আইডি: ${res.loginUserId}, পাসওয়ার্ড: ${res.initialPassword}`,
      });
      refreshData();
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  // Post Verified Investment Deposit
  const handlePostDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp || !selectedApp.partnerId) return;

    const res = partnerApplicationService.postInvestmentDeposit({
      partnerId: selectedApp.partnerId,
      amount: Number(depositAmount),
      paymentMethod: depositMethod,
      transactionReference: depositRef,
      actor: 'হিসাব শাখা (Accounts)',
    });

    if (res.success) {
      setShowDepositModal(false);
      setActionMessage({ type: 'success', text: res.message });
      refreshData();
      setTimeout(() => setActionMessage(null), 4000);
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* 1. TOP STATS CARDS (8-Status Workflow) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        <div
          onClick={() => setStatusFilter('ALL')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-blue-600 text-white border-blue-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">মোট আবেদন</span>
          <span className="text-base font-black font-mono">{kpis.total}</span>
        </div>

        <div
          onClick={() => setStatusFilter('PENDING')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'PENDING'
              ? 'bg-amber-600 text-white border-amber-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">অপেক্ষমাণ (Pending)</span>
          <span className="text-base font-black font-mono text-amber-600">{kpis.pending}</span>
        </div>

        <div
          onClick={() => setStatusFilter('UNDER_REVIEW')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'UNDER_REVIEW'
              ? 'bg-indigo-600 text-white border-indigo-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">পর্যালোচনাধীন (Review)</span>
          <span className="text-base font-black font-mono text-indigo-600">{kpis.underReview}</span>
        </div>

        <div
          onClick={() => setStatusFilter('CORRECTION_REQUIRED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'CORRECTION_REQUIRED'
              ? 'bg-rose-600 text-white border-rose-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">সংশোধন প্রয়োজন</span>
          <span className="text-base font-black font-mono text-rose-600">{kpis.correctionNeeded}</span>
        </div>

        <div
          onClick={() => setStatusFilter('RESUBMITTED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'RESUBMITTED'
              ? 'bg-cyan-600 text-white border-cyan-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">পুনঃদাখিলকৃত (Resubmitted)</span>
          <span className="text-base font-black font-mono text-cyan-600">{kpis.resubmitted}</span>
        </div>

        <div
          onClick={() => setStatusFilter('RECOMMENDED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'RECOMMENDED'
              ? 'bg-purple-600 text-white border-purple-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">সুপারিশকৃত (Recommended)</span>
          <span className="text-base font-black font-mono text-purple-600">{kpis.recommended}</span>
        </div>

        <div
          onClick={() => setStatusFilter('APPROVED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'APPROVED'
              ? 'bg-emerald-600 text-white border-emerald-700 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">অনুমোদিত (Approved)</span>
          <span className="text-base font-black font-mono text-emerald-600">{kpis.approved}</span>
        </div>

        <div
          onClick={() => setStatusFilter('REJECTED')}
          className={`p-3 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'REJECTED'
              ? 'bg-slate-700 text-white border-slate-800 shadow-md'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="text-xs font-bengali block">বাতিলকৃত (Rejected)</span>
          <span className="text-base font-black font-mono text-slate-500">{kpis.rejected}</span>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionMessage && (
        <div
          className={`p-3 rounded-xl text-xs font-bengali font-bold flex items-center justify-between ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{actionMessage.text}</span>
          </div>
          <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. SEARCH & CONTROLS BAR */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="flex-1 w-full flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="আবেদন আইডি, নাম, মোবাইল, NID বা পার্টনার কোড দিয়ে অনুসন্ধান..."
            className="w-full bg-transparent text-xs font-bengali outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold font-bengali"
          >
            <option value="ALL">সকল স্ট্যাটাস (All)</option>
            <option value="PENDING">অপেক্ষমাণ (Pending)</option>
            <option value="UNDER_REVIEW">পর্যালোচনাধীন (Under Review)</option>
            <option value="CORRECTION_REQUIRED">সংশোধন প্রয়োজন (Correction)</option>
            <option value="RESUBMITTED">পুনঃদাখিলকৃত (Resubmitted)</option>
            <option value="RECOMMENDED">সুপারিশকৃত (Recommended)</option>
            <option value="APPROVED">অনুমোদিত ও সক্রিয় (Approved)</option>
            <option value="REJECTED">বাতিলকৃত (Rejected)</option>
          </select>

          <button
            onClick={onOpenNewApplicationModal}
            className="px-4 py-2 bg-[#10B981] hover:bg-[#059669] text-white rounded-xl text-xs font-bold font-bengali flex items-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
          >
            <PlusCircle className="w-4 h-4" />
            <span>নতুন পার্টনার ভর্তি ফরম (১০ ধাপ)</span>
          </button>
        </div>
      </div>

      {/* 3. APPLICATIONS TABLE */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredApps.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-2 font-bengali">
            <Users className="w-10 h-10 mx-auto text-slate-300" />
            <p className="font-bold text-slate-600">কোনো আবেদনপত্র পাওয়া যায়নি</p>
            <p className="text-xs">নতুন আবেদন তৈরি করতে 'নতুন পার্টনার ভর্তি ফরম' বোতামে ক্লিক করুন।</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-slate-50 text-slate-500 font-mono text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-3.5">আবেদন নং</th>
                  <th className="py-3 px-3.5">আবেদনকারীর নাম</th>
                  <th className="py-3 px-3.5">ক্যাটাগরি</th>
                  <th className="py-3 px-3.5">মোবাইল নম্বর</th>
                  <th className="py-3 px-3.5 text-center">NID নম্বর</th>
                  <th className="py-3 px-3.5 text-center">নমিনী সংখ্যা</th>
                  <th className="py-3 px-3.5 text-center">স্ট্যাটাস</th>
                  <th className="py-3 px-3.5 text-center">কার্যক্রম</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredApps.map((app) => {
                  const statusColors: Record<string, string> = {
                    DRAFT: 'bg-slate-100 text-slate-700',
                    PENDING: 'bg-amber-100 text-amber-800',
                    SUBMITTED: 'bg-amber-100 text-amber-800',
                    UNDER_REVIEW: 'bg-blue-100 text-blue-800',
                    CORRECTION_REQUIRED: 'bg-rose-100 text-rose-800',
                    RESUBMITTED: 'bg-cyan-100 text-cyan-800',
                    RECOMMENDED: 'bg-purple-100 text-purple-800',
                    APPROVED: 'bg-emerald-100 text-emerald-800 font-bold',
                    ACTIVE: 'bg-emerald-100 text-emerald-800 font-bold',
                    REJECTED: 'bg-slate-200 text-slate-700',
                  };

                  return (
                    <tr
                      key={app.id}
                      onClick={() => setSelectedApp(app)}
                      className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${
                        selectedApp?.id === app.id ? 'bg-blue-50/50' : ''
                      }`}
                    >
                      <td className="py-3 px-3.5 font-mono font-bold text-blue-700">
                        {app.id}
                        {app.partnerId && (
                          <span className="block text-xs text-emerald-700 font-black">
                            ID: {app.partnerId}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5">
                        <span className="font-bold text-slate-900 block font-bengali">{app.fullNameBn}</span>
                        <span className="text-xs text-slate-400 font-mono">{app.fullNameEn}</span>
                      </td>
                      <td className="py-3 px-3.5 font-bengali">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                          {app.category === 'FOUNDING_PARTNER'
                            ? 'প্রতিষ্ঠাতা অংশীদার'
                            : app.category === 'EXECUTIVE_PARTNER'
                            ? 'কার্যনির্বাহী অংশীদার'
                            : app.category === 'MANAGING_PARTNER'
                            ? 'ব্যবস্থাপনা অংশীদার'
                            : 'সাধারণ অংশীদার'}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 font-mono">
                        <span>{app.primaryMobile}</span>
                      </td>
                      <td className="py-3 px-3.5 text-center font-mono font-bold text-slate-800">
                        {app.nid}
                      </td>
                      <td className="py-3 px-3.5 text-center font-mono">
                        {app.nominees?.length || 0} জন
                      </td>
                      <td className="py-3 px-3.5 text-center">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold ${
                            statusColors[app.status] || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {app.status}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedApp(app);
                          }}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold font-bengali flex items-center gap-1 mx-auto cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>বিস্তারিত</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. APPLICATION DETAIL MODAL / DRAWER (ALL 10 STEPS DISPLAY) */}
      {selectedApp && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-end p-0 sm:p-4 animate-fadeIn">
          <div className="bg-white w-full sm:max-w-3xl h-full sm:h-[95dvh] sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-[#1E3A8A] via-[#1E40AF] to-[#0284C7] text-white flex items-center justify-between shrink-0 shadow-md">
              <div>
                <span className="text-xs font-mono text-blue-200 block">আবেদন ট্র্যাকিং কোড: {selectedApp.id}</span>
                <h3 className="font-extrabold text-base sm:text-lg font-bengali">{selectedApp.fullNameBn}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowAgreementModal(true)}
                  className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold font-bengali flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>চুক্তিনামা প্রিন্ট</span>
                </button>
                <button
                  onClick={() => setSelectedApp(null)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/80 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Drawer Content */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4 font-sans text-xs bg-slate-50/50">
              {/* Status Header Bar */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 flex items-center justify-between shadow-xs">
                <div>
                  <span className="text-slate-500 font-bengali block text-xs">বর্তমান আবেদন অবস্থা:</span>
                  <span className="font-mono font-black text-sm text-blue-800">{selectedApp.status}</span>
                </div>
                {selectedApp.partnerId && (
                  <div className="text-right">
                    <span className="text-slate-500 font-bengali block text-xs">অনুমোদিত পার্টনার কোড:</span>
                    <span className="font-mono font-black text-sm text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                      ID: {selectedApp.partnerId}
                    </span>
                  </div>
                )}
              </div>

              {/* Correction Alert Banner if present */}
              {selectedApp.correctionNotes && (
                <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-2xl text-rose-900 text-xs font-bengali space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertCircle className="w-4 h-4 text-rose-600" />
                    <span>সংশোধনের বিবরণ / কারণ:</span>
                  </div>
                  <p className="font-sans pl-5">{selectedApp.correctionNotes}</p>
                </div>
              )}

              {/* WORKFLOW ACTION BAR */}
              <div className="p-4 bg-white rounded-2xl border border-blue-200 shadow-xs space-y-2 font-bengali">
                <span className="font-bold text-slate-800 block text-xs flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>ওয়ার্কফ্লো ও দাপ্তরিক অ্যাকশন:</span>
                </span>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(selectedApp.status === 'PENDING' ||
                    selectedApp.status === 'SUBMITTED' ||
                    selectedApp.status === 'RESUBMITTED') && (
                    <button
                      onClick={() => handleTransition('UNDER_REVIEW', 'পর্যালোচনা ও যাচাই শুরু করা হয়েছে')}
                      className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs"
                    >
                      ✓ পর্যালোচনা শুরু (Under Review)
                    </button>
                  )}

                  {selectedApp.status !== 'APPROVED' && selectedApp.status !== 'ACTIVE' && (
                    <>
                      <button
                        onClick={() => setShowCorrectionModal(true)}
                        className="px-3.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        সংশোধন অনুরোধ পাঠান (Correction Request)
                      </button>

                      <button
                        onClick={() => setShowRecommendModal(true)}
                        className="px-3.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-300 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        সুপারিশ অনুমোদন (Recommend Approval)
                      </button>

                      <button
                        onClick={() => {
                          setApprovedTotalCapital(selectedApp.proposedTotalInvestment || 500000);
                          setApprovedDepositAmount(selectedApp.proposedInitialDeposit || 10000);
                          setApprovedShare(selectedApp.proposedSharePercent || 5);
                          setCustomApprovalUserId(selectedApp.preferredLoginUserId || '');
                          setCustomApprovalPassword('');
                          setCustomApprovalDesignation(selectedApp.category || 'সাধারণ অংশীদার');
                          setShowSuperAdminModal(true);
                        }}
                        className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer shadow-md shadow-emerald-600/20"
                      >
                        ★ চূড়ান্ত অনুমোদন (Final Approve)
                      </button>

                      <button
                        onClick={() => setShowRejectModal(true)}
                        className="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        বাতিল করুন (Reject)
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* 10 STEPS DATA DISPLAY */}
              {/* STEP 1: Personal Information */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3 font-bengali">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-blue-700" />
                    <span>১. ব্যক্তিগত তথ্য (Personal Information)</span>
                  </h4>
                </div>

                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  {selectedApp.photoUrl ? (
                    <img
                      src={selectedApp.photoUrl}
                      alt="Applicant"
                      className="w-20 h-24 rounded-xl object-cover border-2 border-blue-600 shadow-xs shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-24 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                      <User className="w-8 h-8" />
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs flex-1">
                    <div>
                      <span className="text-slate-400 text-xs block font-sans">পূর্ণ নাম (বাংলা)</span>
                      <span className="font-bold text-slate-900 text-sm">{selectedApp.fullNameBn}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-xs block font-sans">Full Name (English)</span>
                      <span className="font-mono font-bold text-slate-800 uppercase">{selectedApp.fullNameEn}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-xs block font-sans">মোবাইল নম্বর</span>
                      <span className="font-mono font-bold text-slate-900">{selectedApp.primaryMobile}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-xs block font-sans">জন্মতারিখ ও বয়স</span>
                      <span className="font-mono font-bold text-slate-800">
                        {selectedApp.dob} ({selectedApp.age ?? 0} বছর)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-xs block font-sans">লিঙ্গ ও বৈবাহিক অবস্থা</span>
                      <span className="font-bold text-slate-800">
                        {selectedApp.gender || 'পুরুষ'} • {selectedApp.maritalStatus || 'বিবাহিত'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-xs block font-sans">রক্তের গ্রুপ ও জাতীয়তা</span>
                      <span className="font-mono font-bold text-slate-800">
                        {selectedApp.bloodGroup || 'O+'} • {selectedApp.nationality || 'বাংলাদেশী'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* STEP 2: Address Information */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <MapPin className="w-4 h-4 text-blue-700" />
                  <span>২. ঠিকানা সংক্রান্ত তথ্য (Address Details)</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-xs font-bold text-slate-500 block">বর্তমান ঠিকানা (Current Address)</span>
                    <span className="font-medium text-slate-900 block mt-1 leading-relaxed">
                      {selectedApp.currentAddress || 'প্রদান করা হয়নি'}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-xs font-bold text-slate-500 block">স্থায়ী ঠিকানা (Permanent Address)</span>
                    <span className="font-medium text-slate-900 block mt-1 leading-relaxed">
                      {selectedApp.isPermanentSameAsCurrent
                        ? 'বর্তমান ঠিকানার অনুরূপ (Same as current address)'
                        : selectedApp.permanentAddress || 'প্রদান করা হয়নি'}
                    </span>
                  </div>
                </div>
              </div>

              {/* STEP 3: Identity & Documents */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <ShieldCheck className="w-4 h-4 text-blue-700" />
                  <span>৩. পরিচয়পত্র ও ডিজিটাল স্বাক্ষর (Identity & Signature)</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-bold text-slate-500 block">
                      NID নম্বর: <strong className="font-mono text-slate-900">{selectedApp.nid}</strong>
                    </span>
                    {selectedApp.nidFrontUrl ? (
                      <img
                        src={selectedApp.nidFrontUrl}
                        alt="NID Front"
                        className="h-24 w-full object-cover rounded-lg border border-slate-300"
                      />
                    ) : (
                      <div className="h-24 rounded-lg bg-slate-200 flex items-center justify-center text-slate-400 text-xs">
                        NID সামনের ছবি নেই
                      </div>
                    )}
                    <span className="text-xs text-slate-500 font-sans block text-center">NID সামনের অংশ</span>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-bold text-slate-500 block font-sans">NID পেছনের অংশ</span>
                    {selectedApp.nidBackUrl ? (
                      <img
                        src={selectedApp.nidBackUrl}
                        alt="NID Back"
                        className="h-24 w-full object-cover rounded-lg border border-slate-300"
                      />
                    ) : (
                      <div className="h-24 rounded-lg bg-slate-200 flex items-center justify-center text-slate-400 text-xs">
                        NID পেছনের ছবি নেই
                      </div>
                    )}
                    <span className="text-xs text-slate-500 font-sans block text-center">NID পেছনের অংশ</span>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-bold text-slate-500 block">আবেদনকারীর ডিজিটাল স্বাক্ষর</span>
                    {selectedApp.applicantSignatureUrl ? (
                      <div className="h-24 bg-white rounded-lg border border-slate-300 flex items-center justify-center p-2">
                        <img
                          src={selectedApp.applicantSignatureUrl}
                          alt="Signature"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="h-24 rounded-lg bg-slate-200 flex items-center justify-center text-slate-400 text-xs">
                        স্বাক্ষর নেই
                      </div>
                    )}
                    <span className="text-xs text-slate-500 font-sans block text-center">Digital Signature</span>
                  </div>
                </div>
              </div>

              {/* STEP 4: Family Details */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Heart className="w-4 h-4 text-blue-700" />
                  <span>৪. পারিবারিক তথ্য (Family Information)</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <span className="text-slate-400 text-xs block">পিতার নাম ও পেশা</span>
                    <span className="font-bold text-slate-800">
                      {selectedApp.fatherName} ({selectedApp.fatherOccupation || 'ব্যবসায়ী'})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">মাতার নাম ও পেশা</span>
                    <span className="font-bold text-slate-800">
                      {selectedApp.motherName} ({selectedApp.motherOccupation || 'গৃহিণী'})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">স্বামী / স্ত্রীর নাম</span>
                    <span className="font-bold text-slate-800">{selectedApp.spouseName || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">সন্তানসংখ্যা</span>
                    <span className="font-mono font-bold text-slate-800">{selectedApp.childrenCount ?? 0} জন</span>
                  </div>
                </div>
              </div>

              {/* STEP 5: Nominees List (100% Share & Minor Details) */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-3 font-bengali">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-700" />
                    <span>৫. মনোনীত নমিনী সংক্রান্ত বিবরণ ({selectedApp.nominees?.length || 0} জন)</span>
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold font-mono">
                    মোট শেয়ার: 100%
                  </span>
                </div>

                <div className="space-y-2.5">
                  {selectedApp.nominees?.map((nom, i) => (
                    <div
                      key={nom.id}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs font-bengali flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <span className="font-bold text-slate-900 block text-sm">
                          #{i + 1}: {nom.fullName} ({nom.relation})
                        </span>
                        <span className="text-slate-500 text-xs font-sans block">
                          মোবাইল: {nom.mobile || 'নেই'} | NID/জন্মনিবন্ধন: {nom.nidNumber} | বয়স: {nom.age ?? 0} বছর
                        </span>
                        {nom.isMinor && (
                          <div className="text-xs text-amber-800 font-bold bg-amber-50 p-1.5 rounded-lg border border-amber-200 mt-1">
                            অভিভাবক: {nom.guardianName} ({nom.guardianRelation}) — মোবাইল: {nom.guardianMobile} | NID: {nom.guardianNid}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-xs text-slate-400 block font-sans">শেয়ার অংশ</span>
                        <span className="px-3 py-1 rounded-lg bg-blue-100 text-blue-800 font-black font-mono text-sm">
                          {nom.sharePercentage}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* STEP 6: Emergency Contact */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Phone className="w-4 h-4 text-blue-700" />
                  <span>৬. জরুরি যোগাযোগ (Emergency Contact)</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 text-xs block">ব্যক্তির নাম</span>
                    <span className="font-bold text-slate-800">{selectedApp.emergencyContactName || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">সম্পর্ক</span>
                    <span className="font-bold text-slate-800">{selectedApp.emergencyContactRelation || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">মোবাইল নম্বর</span>
                    <span className="font-mono font-bold text-slate-800">{selectedApp.emergencyContactMobile || '—'}</span>
                  </div>
                </div>
              </div>

              {/* STEP 7: Professional Information */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Briefcase className="w-4 h-4 text-blue-700" />
                  <span>৭. পেশাগত তথ্য ও বৈদেশিক কর্মসংস্থান</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 text-xs block">পেশা / পদবী</span>
                    <span className="font-bold text-slate-800">{selectedApp.occupation || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">প্রতিষ্ঠান</span>
                    <span className="font-bold text-slate-800">{selectedApp.companyName || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">মাসিক আয়</span>
                    <span className="font-mono font-bold text-emerald-700">
                      ৳ {Number(selectedApp.monthlyIncome || 0).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-xs block">প্রবাসী কর্মসংস্থান</span>
                    <span className="font-bold text-slate-800">
                      {selectedApp.isForeignEmployment ? `হ্যাঁ (${selectedApp.foreignCountry})` : 'না (স্থানীয়)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* STEP 8: Partnership Details & Declarations */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <FileText className="w-4 h-4 text-blue-700" />
                  <span>৮. অংশীদারিত্বের উদ্দেশ্য ও অঙ্গীকারনামা</span>
                </h4>
                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-slate-400 text-xs block">যোগদানের মূল উদ্দেশ্য:</span>
                    <p className="text-slate-800 font-sans">{selectedApp.partnershipPurpose || selectedApp.purposeOfJoining || '—'}</p>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-emerald-700 font-bold">✓ বিধিবদ্ধ নিয়মাবলীতে সম্মত</span>
                    </div>
                    <div>
                      <span className="text-emerald-700 font-bold">✓ আর্থিক নীতিমালায় সম্মত</span>
                    </div>
                    <div>
                      <span className="text-emerald-700 font-bold">✓ তথ্যের গোপনীয়তায় সম্মত</span>
                    </div>
                    <div>
                      <span className="text-emerald-700 font-bold">✓ সত্যতার ঘোষণাপত্র গৃহীত</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Status History (Audit Trail) */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2 font-bengali">
                <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-2">
                  <Layers className="w-4 h-4 text-blue-700" />
                  <span>অডিট ও স্ট্যাটাস রূপান্তর লগ (Audit Log)</span>
                </h4>
                <div className="divide-y divide-slate-100 text-xs font-sans">
                  {selectedApp.statusHistory?.map((tr) => (
                    <div key={tr.id} className="py-2 flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-blue-700">
                          {tr.fromStatus} → {tr.toStatus}
                        </span>
                        <p className="text-slate-600 font-bengali mt-0.5">{tr.remarks || tr.reason}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs text-slate-400 font-mono block">
                          {new Date(tr.timestamp).toLocaleString('bn-BD')}
                        </span>
                        <span className="text-xs font-bold text-slate-600 font-bengali">{tr.actor}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 5. MODAL: SUPER ADMIN FINAL APPROVAL (1-Click zero-balance partner creation) */}
      {showSuperAdminModal && selectedApp && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="font-black text-sm text-slate-900">চূড়ান্ত অনুমোদন</h4>
                <span className="text-xs text-emerald-700 font-bold">অংশীদার একাউন্ট সক্রিয়করণ</span>
              </div>
              <button onClick={() => setShowSuperAdminModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSuperAdminApprove} className="space-y-3 text-xs max-h-[75vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">যোগদানের / ভর্তির তারিখ (Admission Date) *</label>
                  <input
                    type="date"
                    required
                    value={customApprovalJoinedDate}
                    onChange={(e) => setCustomApprovalJoinedDate(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900"
                  />
                  <span className="text-xs text-slate-500 font-sans block mt-0.5">
                    (মাসিক চাঁদা এই ভর্তির তারিখের পরবর্তী মাস থেকে শুরু হবে)
                  </span>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">পার্টনার পদবী *</label>
                  <select
                    value={customApprovalDesignation}
                    onChange={(e) => setCustomApprovalDesignation(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  >
                    {partnerService.getAllDesignations().map((d) => (
                      <option key={d.id} value={d.titleBn}>
                        {d.titleBn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">মালিকানা শেয়ার শতকরা হার (Share %) *</label>
                <input
                  type="number"
                  required
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={approvedShare}
                  onChange={(e) => setApprovedShare(Number(e.target.value))}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                />
                <span className="text-xs text-slate-500 font-sans block mt-0.5">
                  (প্রাপ্য লভ্যাংশ সম্পূর্ণ এই শেয়ার % অনুযায়ী বণ্টিত হবে)
                </span>
              </div>

              <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-200 space-y-2">
                <span className="font-bold text-blue-900 block text-xs flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-blue-700" />
                  <span>লগইন একাউন্ট তথ্য ও ক্রেডেনশিয়াল</span>
                </span>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">ইউজার আইডি (Login User ID)</label>
                    {selectedApp.preferredLoginUserId && (
                      <span className="text-xs text-blue-600 font-bold">আবেদনকারীর প্রস্তাবিত</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={customApprovalUserId}
                    onChange={(e) => setCustomApprovalUserId(e.target.value)}
                    placeholder="খালি রাখলে স্বয়ংক্রিয় ptr_bbl100x তৈরি হবে"
                    className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">পাসওয়ার্ড (Password)</label>
                    {selectedApp.preferredPasswordHash ? (
                      <span className="text-xs text-emerald-600 font-bold">✓ আবেদনকারী সেট করেছেন</span>
                    ) : (
                      <span className="text-xs text-slate-500">ডিফল্ট বা কাস্টম দিন</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={customApprovalPassword}
                    onChange={(e) => setCustomApprovalPassword(e.target.value)}
                    placeholder={
                      selectedApp.preferredPasswordHash
                        ? 'আবেদনকারীর পাসওয়ার্ড সক্রিয় থাকবে (অন্য ফোনে লগইনের জন্য চাইলে পুনরায় লিখুন)'
                        : 'খালি রাখলে ডিফল্ট bbl@id তৈরি হবে'
                    }
                    className="w-full p-2 bg-white border border-slate-300 rounded-xl font-mono"
                  />
                  {selectedApp.preferredPasswordHash && (
                    <span className="text-[11px] text-slate-500 block mt-1">
                      নোট: আবেদনকারীর নির্ধারিত পাসওয়ার্ড সংরক্ষিত আছে। অন্য যেকোনো ডিভাইস থেকেও সাথে সাথে লগইন সচল করতে চাইলে এখানে পাসওয়ার্ডটি লিখে দিন বা ফাঁকা রাখুন।
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">দাপ্তরিক অনুমোদন মন্তব্য</label>
                <textarea
                  value={superAdminNotes}
                  onChange={(e) => setSuperAdminNotes(e.target.value)}
                  rows={2}
                  placeholder="যেমন: ১০টি ধাপের সকল তথ্য ও দলিল সন্তোষজনকভাবে যাচাইকৃত"
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              {/* Critical Rule Confirmation: Starts with ZERO balance */}
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <span className="font-black block text-xs">✓ শূন্য ব্যালেন্সে পার্টনার একাউন্ট তৈরি হবে:</span>
                <p>
                  অনুমোদনের সাথে সাথে ক্রমানুযায়ী পার্টনার আইডি (যেমন: BBL1001, BBL1002...) এবং লগইন আইডি বরাদ্দ হবে। কোনো পূর্ববর্তী বা অনুমানভিত্তিক টাকা অ্যাকাউন্টে জমা হবে না (Balance = 0)।
                </p>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSuperAdminModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  অনুমোদন ও পার্টনার আইডি প্রদান
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 6. MODAL: REQUEST CORRECTION */}
      {showCorrectionModal && selectedApp && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="font-black text-sm text-slate-900">আবেদন সংশোধনের নির্দেশ প্রদান</h4>
              <button onClick={() => setShowCorrectionModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitCorrection} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">কোন তথ্য বা ডকুমেন্ট সংশোধন করতে হবে? *</label>
                <textarea
                  required
                  value={correctionNote}
                  onChange={(e) => setCorrectionNote(e.target.value)}
                  rows={4}
                  placeholder="যেমন: NID পেছনের স্পষ্ট ছবি এবং নমিনীর সঠিক জন্মনিবন্ধন সনদ পুনরায় আপলোড করুন..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCorrectionModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  সংশোধন নির্দেশ পাঠান
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 7. MODAL: RECOMMEND APPROVAL */}
      {showRecommendModal && selectedApp && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="font-black text-sm text-slate-900">চূড়ান্ত অনুমোদনের জন্য সুপারিশ</h4>
              <button onClick={() => setShowRecommendModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRecommend} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">সুপারিশ সংক্রান্ত মন্তব্য (Reviewer Notes)</label>
                <textarea
                  value={recommendNote}
                  onChange={(e) => setRecommendNote(e.target.value)}
                  rows={3}
                  placeholder="যেমন: আবেদনকারীর সকল তথ্য, স্থায়ী ঠিকানা ও নমিনী বিবরণ যাচাই করে অনুমোদনের সুপারিশ করা হলো।"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRecommendModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  সুপারিশ নিশ্চিত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 8. MODAL: REJECT APPLICATION */}
      {showRejectModal && selectedApp && (
        <ModalPortal>
        <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="font-black text-sm text-slate-900">আবেদনপত্র বাতিলকরণ (Reject Application)</h4>
              <button onClick={() => setShowRejectModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReject} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">বাতিলের সুনির্দিষ্ট কারণ *</label>
                <textarea
                  required
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={3}
                  placeholder="যেমন: ভুয়া NID অথবা অসত্য তথ্য প্রদানের কারণে আবেদনটি বাতিল করা হলো।"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRejectModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-slate-800 hover:bg-black text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  বাতিল নিশ্চিত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 9. MODAL: PRINT PARTNERSHIP AGREEMENT */}
      {showAgreementModal && selectedApp && (
        <PartnerAgreementPrintModal
          application={selectedApp}
          lang={lang}
          onClose={() => setShowAgreementModal(false)}
        />
      )}
    </div>
  );
};
