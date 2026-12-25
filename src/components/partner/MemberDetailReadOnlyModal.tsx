import React, { useMemo, useState } from 'react';
import { MemberRecord, MemberStatus, OfficialReceipt } from '../../types/member';
import { Language } from '../../types';
import { formatCurrency, formatNumber } from '../../utils/formatters';
import { memberService } from '../../services/memberService';
import { buildMemberPartnerSnapshot, MemberPhotoDocumentItem } from '../../utils/memberOverviewSnapshot';
import { SegmentedProgressBar } from '../common/SegmentedProgressBar';
import { ReceiptModal } from '../common/ReceiptModal';
import { ModalPortal } from '../common/ModalPortal';
import {
  X,
  User,
  Shield,
  CreditCard,
  Lock,
  Edit,
  Save,
  CheckCircle2,
  AlertCircle,
  Landmark,
  PiggyBank,
  Clock,
  Calendar,
  Wallet,
  Image as ImageIcon,
  FileText,
  Users,
  Phone,
  MapPin,
  Briefcase,
  Receipt,
  ZoomIn,
  AlertTriangle,
} from 'lucide-react';

interface MemberDetailReadOnlyModalProps {
  member: MemberRecord;
  lang: Language;
  onClose: () => void;
  canEdit?: boolean;
  onMemberUpdated?: () => void;
  onRequestDeposit?: (member: MemberRecord) => void;
}

type ModalSubTab = 'DASHBOARD' | 'SAVINGS_RECEIPTS' | 'PROFILE_PHOTOS';

export const MemberDetailReadOnlyModal: React.FC<MemberDetailReadOnlyModalProps> = ({
  member,
  lang,
  onClose,
  canEdit = false,
  onMemberUpdated,
  onRequestDeposit,
}) => {
  const isBn = lang === 'bn';
  const [modalTab, setModalTab] = useState<ModalSubTab>('DASHBOARD');
  const [previewPhoto, setPreviewPhoto] = useState<MemberPhotoDocumentItem | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<OfficialReceipt | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editMsg, setEditMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({
    fullNameBn: member.fullNameBn || '',
    fullNameEn: member.fullNameEn || '',
    mobileNumber: member.mobileNumber || '',
    fatherOrHusbandName: member.fatherOrHusbandName || '',
    nidNumber: member.nidNumber || '',
    occupation: member.occupation || '',
    presentAddress: member.presentAddress || member.address || '',
    nomineeName: member.nominee?.name || '',
    nomineeRelation: member.nominee?.relation || '',
    nomineeMobile: member.nominee?.mobile || '',
    status: member.status,
  });

  // Authoritative read-only snapshot matching Member Dashboard & Committee Dashboard calculations
  const snapshot = useMemo(() => {
    const freshMember = memberService.getMemberById(member.id) || member;
    return buildMemberPartnerSnapshot(
      freshMember,
      memberService.getAllLoans(),
      memberService.getAllLoanRequests(),
      memberService.getAllPaymentRequests(),
      memberService.getAllReceipts()
    );
  }, [member]);

  const currentMember = snapshot.member;
  const memberDisplayName = isBn
    ? currentMember.fullNameBn
    : currentMember.fullNameEn || currentMember.fullNameBn;

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!form.fullNameBn.trim() || !form.mobileNumber.trim()) {
      setEditMsg({
        type: 'error',
        text: isBn ? 'সদস্যের নাম ও মোবাইল নম্বর আবশ্যক।' : 'Member name and mobile number are required.',
      });
      return;
    }

    const res = memberService.updateMember(
      currentMember.id,
      {
        fullNameBn: form.fullNameBn.trim(),
        fullNameEn: form.fullNameEn.trim() || form.fullNameBn.trim(),
        mobileNumber: form.mobileNumber.trim(),
        fatherOrHusbandName: form.fatherOrHusbandName.trim(),
        nidNumber: form.nidNumber.trim(),
        occupation: form.occupation.trim(),
        address: form.presentAddress.trim(),
        presentAddress: form.presentAddress.trim(),
        nominee: form.nomineeName.trim()
          ? {
              ...(currentMember.nominee || { nid: '', sharePercent: 100 }),
              name: form.nomineeName.trim(),
              relation: form.nomineeRelation.trim(),
              mobile: form.nomineeMobile.trim(),
            }
          : currentMember.nominee,
        status: form.status,
      },
      isBn ? 'পার্টনার পোর্টাল (অনুমোদিত পার্টনার)' : 'Partner Portal (Authorized Partner)'
    );

    if (res) {
      setEditMsg({
        type: 'success',
        text: isBn ? 'সদস্যের তথ্য সফলভাবে আপডেট করা হয়েছে।' : 'Member profile updated successfully.',
      });
      setIsEditing(false);
      onMemberUpdated?.();
    } else {
      setEditMsg({
        type: 'error',
        text: isBn ? 'আপডেট করতে সমস্যা হয়েছে বা আপনার অনুমোদন নেই।' : 'Failed to update or insufficient permission.',
      });
    }
  };

  const readinessBadgeClass =
    snapshot.readinessCode === 'READY_FOR_LOAN'
      ? 'bg-[#d4f8e5] text-[#033624] border border-[#7beab3]'
      : snapshot.readinessCode === 'PENDING'
      ? 'bg-amber-300/20 text-amber-100 border border-amber-300/40'
      : snapshot.readinessCode === 'ACTIVE_LOAN'
      ? 'bg-white/15 text-[#b9f7d7] border border-emerald-300/30'
      : 'bg-rose-400/20 text-rose-100 border border-rose-300/30';

  const statusLabel =
    currentMember.status === 'ACTIVE'
      ? isBn ? 'সক্রিয় সদস্য' : 'Active Member'
      : currentMember.status === 'ADMISSION_PENDING'
      ? isBn ? 'ভর্তি পেন্ডিং' : 'Admission Pending'
      : currentMember.status === 'SUSPENDED'
      ? isBn ? 'স্থগিত' : 'Suspended'
      : isBn ? 'নিষ্ক্রিয়' : 'Inactive';

  const readinessLabel =
    snapshot.readinessCode === 'READY_FOR_LOAN'
      ? isBn ? snapshot.readinessLabelBn : 'Ready for New Loan'
      : snapshot.readinessCode === 'ACTIVE_LOAN'
      ? isBn ? snapshot.readinessLabelBn : 'Active Loan Running'
      : snapshot.readinessCode === 'PENDING'
      ? isBn ? snapshot.readinessLabelBn : 'Pending Verification'
      : isBn ? snapshot.readinessLabelBn : 'Not Yet Eligible';

  return (
    <ModalPortal>
      <div className={`fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 overflow-y-auto animate-fadeIn ${isBn ? 'font-bengali' : ''}`}>
        <div className="bg-[#f1faf5] rounded-2xl sm:rounded-3xl max-w-5xl w-full shadow-2xl border border-[#cde6d8] max-h-[94dvh] flex flex-col overflow-hidden">
          {/* Deep Forest Emerald Curved Dashboard Header */}
          <div className="relative bg-gradient-to-br from-[#033624] via-[#064e34] to-[#0b6847] text-white px-4 sm:px-7 pt-4 sm:pt-6 pb-8 shrink-0">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(141,246,192,0.18),transparent_55%)]" />

            {/* Top Action Strip */}
            <div className="relative z-10 flex items-center justify-between gap-2 pb-4 border-b border-white/12 mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 text-[#a7f3cd]">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-sm sm:text-base text-white truncate">
                    {canEdit
                      ? isBn ? 'সদস্যের সম্পূর্ণ ড্যাশবোর্ড ও প্রোফাইল' : 'Full Member Dashboard & Profile'
                      : isBn ? 'সদস্যের সম্পূর্ণ ড্যাশবোর্ড ও প্রোফাইল (পর্যবেক্ষণ মোড)' : 'Full Member Dashboard & Profile (View Only)'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-100/85 font-mono">
                    <span>{isBn ? 'কোড:' : 'Code:'} {currentMember.id}</span>
                    {currentMember.userId && (
                      <>
                        <span>·</span>
                        <span>User: {currentMember.userId}</span>
                      </>
                    )}
                    {!canEdit && (
                      <>
                        <span>·</span>
                        <span className={`inline-flex items-center gap-1 text-[#b9f7d7] ${isBn ? 'font-bengali' : ''}`}>
                          <Lock className="w-3 h-3" /> {isBn ? 'কেবল দেখার জন্য' : 'View Only'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {onRequestDeposit && (
                  <button
                    type="button"
                    onClick={() => onRequestDeposit(currentMember)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-[#a7f3cd] text-[#033624] hover:brightness-105 cursor-pointer transition-all"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>{isBn ? 'ডিপোজিট রিকোয়েস্ট' : 'Deposit Request'}</span>
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing((prev) => !prev);
                      setEditMsg(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isEditing
                        ? 'bg-white/20 text-white hover:bg-white/30 border border-white/25'
                        : 'bg-white/15 text-white hover:bg-white/25 border border-white/20'
                    }`}
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>
                      {isEditing
                        ? isBn ? 'ড্যাশবোর্ড মোড' : 'Dashboard Mode'
                        : isBn ? 'তথ্য এডিট' : 'Edit Profile'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="p-2 text-white/80 hover:text-white rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>
            </div>

            {/* Member Photo + Identity + Balance Highlight */}
            <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
                {currentMember.photoUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewPhoto({
                        id: 'member-photo-hero',
                        label: isBn
                          ? `${currentMember.fullNameBn} — প্রোফাইল ছবি`
                          : `${memberDisplayName} — Profile Photo`,
                        category: isBn ? 'সদস্য' : 'Member',
                        url: currentMember.photoUrl,
                      })
                    }
                    className="group relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#a7f3cd]/70 shadow-md shrink-0 cursor-pointer bg-white/10"
                    title={isBn ? 'ছবি বড় করে দেখুন' : 'View Larger Photo'}
                  >
                    <img
                      src={currentMember.photoUrl}
                      alt={memberDisplayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <ZoomIn className="w-5 h-5 text-white" />
                    </span>
                  </button>
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 border-2 border-emerald-200/35 text-[#b9f7d7] font-black flex items-center justify-center text-xl shrink-0">
                    {memberDisplayName.slice(0, 2)}
                  </div>
                )}

                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg sm:text-2xl font-black text-white leading-tight truncate">
                      {memberDisplayName}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-emerald-100 border border-white/20">
                      {statusLabel}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${readinessBadgeClass}`}>
                      {readinessLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-100/85">
                    <span className="font-mono">
                      {isBn ? (currentMember.fullNameEn || '—') : currentMember.fullNameBn}
                    </span>
                    <span className="text-white/30">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-[#8df6c0]" />
                      {currentMember.mobileNumber}
                    </span>
                    <span className="text-white/30">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-[#8df6c0]" />
                      {isBn ? 'ভর্তি:' : 'Joined:'} {currentMember.admissionDate}
                    </span>
                  </div>
                </div>
              </div>

              <div className="md:text-right bg-white/10 md:bg-transparent p-3 md:p-0 rounded-2xl border border-white/15 md:border-0 shrink-0">
                <span className="text-xs text-emerald-100/80 block font-semibold">
                  {isBn ? 'বর্তমান নিট সঞ্চয় স্থিতি' : 'Current Net Savings Balance'}
                </span>
                <div className="text-2xl sm:text-3xl font-black text-white font-mono tabular-nums">
                  {formatCurrency(snapshot.currentSavingsBalance, lang)}
                </div>
                <div className="flex flex-wrap md:justify-end items-center gap-2 text-[11px] text-emerald-100/85 font-mono tabular-nums mt-0.5">
                  <span>
                    {isBn ? 'মোট জমা:' : 'Total Deposited:'}{' '}
                    <strong className="text-[#a7f3cd]">{formatCurrency(snapshot.grandTotalDeposited, lang)}</strong>
                  </span>
                  <span className="text-white/30">·</span>
                  <span>
                    {isBn ? 'লোন বাকি:' : 'Loan Due:'}{' '}
                    <strong className="text-amber-200">{formatCurrency(snapshot.remainingLoanTotal, lang)}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Curved Mint-Mist Scrollable Body */}
          <div className="relative z-10 -mt-4 rounded-t-[24px] sm:rounded-t-[28px] bg-[#f1faf5] border-t border-[#cde6d8] flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {editMsg && (
              <div
                className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                  editMsg.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {editMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{editMsg.text}</span>
              </div>
            )}

            {isEditing && canEdit ? (
              <form
                onSubmit={handleSaveEdit}
                className="space-y-4 p-5 bg-white rounded-3xl border border-[#cde6d8] text-xs shadow-xs"
              >
                <h4 className="font-black text-sm text-[#043b27] border-b border-[#e8f3ed] pb-2">
                  {isBn ? 'সদস্যের তথ্য সম্পাদনা (অনুমোদিত পার্টনার মোড)' : 'Edit Member Details (Authorized Partner)'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'পূর্ণ নাম (বাংলা) *' : 'Full Name (Bangla) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.fullNameBn}
                      onChange={(e) => setForm({ ...form, fullNameBn: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl focus:outline-hidden focus:border-[#064e34]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'পূর্ণ নাম (ইংরেজি)' : 'Full Name (English)'}
                    </label>
                    <input
                      type="text"
                      value={form.fullNameEn}
                      onChange={(e) => setForm({ ...form, fullNameEn: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl font-mono focus:outline-hidden focus:border-[#064e34]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.mobileNumber}
                      onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl font-mono focus:outline-hidden focus:border-[#064e34]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'অবস্থা (Status)' : 'Status'}
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as MemberStatus })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl font-bold focus:outline-hidden focus:border-[#064e34]"
                    >
                      <option value="ACTIVE">{isBn ? 'সক্রিয় (ACTIVE)' : 'Active'}</option>
                      <option value="INACTIVE">{isBn ? 'নিষ্ক্রিয় (INACTIVE)' : 'Inactive'}</option>
                      <option value="SUSPENDED">{isBn ? 'স্থগিত (SUSPENDED)' : 'Suspended'}</option>
                      <option value="ADMISSION_PENDING">{isBn ? 'ভর্তি অপেক্ষমাণ' : 'Admission Pending'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'পিতার / স্বামীর নাম' : "Father's / Husband's Name"}
                    </label>
                    <input
                      type="text"
                      value={form.fatherOrHusbandName}
                      onChange={(e) => setForm({ ...form, fatherOrHusbandName: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'জাতীয় পরিচয়পত্র (NID)' : 'National ID (NID)'}
                    </label>
                    <input
                      type="text"
                      value={form.nidNumber}
                      onChange={(e) => setForm({ ...form, nidNumber: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'পেশা' : 'Occupation'}
                    </label>
                    <input
                      type="text"
                      value={form.occupation}
                      onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'বর্তমান ঠিকানা' : 'Present Address'}
                    </label>
                    <input
                      type="text"
                      value={form.presentAddress}
                      onChange={(e) => setForm({ ...form, presentAddress: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'নমিনীর নাম' : 'Nominee Name'}
                    </label>
                    <input
                      type="text"
                      value={form.nomineeName}
                      onChange={(e) => setForm({ ...form, nomineeName: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'নমিনীর সম্পর্ক' : 'Nominee Relation'}
                    </label>
                    <input
                      type="text"
                      value={form.nomineeRelation}
                      onChange={(e) => setForm({ ...form, nomineeRelation: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#123828] mb-1">
                      {isBn ? 'নমিনীর মোবাইল' : 'Nominee Mobile'}
                    </label>
                    <input
                      type="text"
                      value={form.nomineeMobile}
                      onChange={(e) => setForm({ ...form, nomineeMobile: e.target.value })}
                      className="w-full p-2.5 bg-[#f7fcf9] border border-[#cde6d8] rounded-xl font-mono"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold cursor-pointer"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#064e34] hover:bg-[#043b27] text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isBn ? 'তথ্য সংরক্ষণ করুন' : 'Save Changes'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* 6 Core Financial Metrics Requested by Partner */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {/* 1. Loan Taken */}
                  <div className="p-4 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_20px_-10px_rgba(4,59,39,0.08)] flex flex-col justify-between space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4a6f5d]">
                        {isBn ? 'কত টাকা লোন নিয়েছে' : 'Total Loan Disbursed'}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                        <Landmark className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-xl font-black text-[#043b27] font-mono tabular-nums">
                      {formatCurrency(snapshot.totalLoanTakenAmount, lang)}
                    </div>
                    <p className="text-[11px] text-[#5d806f] font-mono tabular-nums">
                      {snapshot.disbursedLoans.length > 0
                        ? isBn
                          ? `গৃহীত ঋণ: ${formatNumber(snapshot.disbursedLoans.length, lang)}টি${
                              snapshot.primaryLoan?.disbursementDate
                                ? ` · বিতরণ: ${snapshot.primaryLoan.disbursementDate}`
                                : ''
                            }`
                          : `Loans: ${snapshot.disbursedLoans.length}${
                              snapshot.primaryLoan?.disbursementDate
                                ? ` · Disbursed: ${snapshot.primaryLoan.disbursementDate}`
                                : ''
                            }`
                        : snapshot.pendingLoans.length > 0 || snapshot.pendingLoanRequests.length > 0
                        ? `${isBn ? 'আবেদনকৃত/অপেক্ষমাণ:' : 'Requested/Pending:'} ${formatCurrency(
                            snapshot.pendingLoans[0]?.requestedAmount ||
                              snapshot.pendingLoanRequests[0]?.requestedAmount ||
                              0,
                            lang
                          )}`
                        : isBn ? 'এখনো কোনো ঋণ বিতরণ হয়নি' : 'No loan disbursed yet'}
                    </p>
                  </div>

                  {/* 2. Total Payable */}
                  <div className="p-4 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_20px_-10px_rgba(4,59,39,0.08)] flex flex-col justify-between space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4a6f5d]">
                        {isBn ? 'মোট কত টাকা পরিশোধ করবে' : 'Total Payable Amount'}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                        <CreditCard className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-xl font-black text-[#043b27] font-mono tabular-nums">
                      {formatCurrency(snapshot.totalPayableAmount, lang)}
                    </div>
                    <p className="text-[11px] text-[#5d806f] font-mono tabular-nums">
                      {snapshot.totalPayableAmount > 0
                        ? isBn
                          ? `আসল + মুনাফা (${formatCurrency(snapshot.totalProfitAmount, lang)}) · কিস্তি: ${formatCurrency(snapshot.regularInstallmentAmount, lang)}`
                          : `Principal + Profit (${formatCurrency(snapshot.totalProfitAmount, lang)}) · Inst: ${formatCurrency(snapshot.regularInstallmentAmount, lang)}`
                        : isBn ? 'কোনো চলমান পরিশোধযোগ্য ঋণ নেই' : 'No active payable loan'}
                    </p>
                  </div>

                  {/* 3. Installments Paid */}
                  <div className="p-4 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_20px_-10px_rgba(4,59,39,0.08)] flex flex-col justify-between space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4a6f5d]">
                        {isBn ? 'কতগুলো কিস্তি দিয়েছে' : 'Installments Paid'}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xl font-black text-[#064e34] font-mono tabular-nums">
                        {formatNumber(snapshot.paidInstallmentsCount, lang)} / {formatNumber(snapshot.totalInstallmentsCount, lang)} {isBn ? 'টি' : ''}
                      </span>
                      <span className="text-[11px] font-bold text-amber-800 font-mono tabular-nums">
                        {isBn ? 'বাকি:' : 'Left:'} {formatNumber(snapshot.remainingInstallmentsCount, lang)} {isBn ? 'টি' : ''}
                      </span>
                    </div>
                    <SegmentedProgressBar percent={snapshot.installmentProgressPercent} segments={3} />
                  </div>

                  {/* 4. Remaining Loan Amount */}
                  <div className="p-4 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_20px_-10px_rgba(4,59,39,0.08)] flex flex-col justify-between space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4a6f5d]">
                        {isBn ? 'এখনো কত টাকা বাকি আছে' : 'Remaining Loan Balance'}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </span>
                    </div>
                    <div
                      className={`text-xl font-black font-mono tabular-nums ${
                        snapshot.remainingLoanTotal > 0 ? 'text-rose-700' : 'text-[#064e34]'
                      }`}
                    >
                      {formatCurrency(snapshot.remainingLoanTotal, lang)}
                    </div>
                    <p className="text-[11px] text-[#5d806f] font-mono tabular-nums">
                      {isBn ? 'বকেয়া আসল:' : 'Due Principal:'} {formatCurrency(snapshot.remainingLoanPrincipal, lang)}
                      {snapshot.overdueCount > 0 && (
                        <span className="text-rose-700 font-bold">
                          {' '}· {isBn ? `মেয়াদোত্তীর্ণ: ${formatNumber(snapshot.overdueCount, lang)}টি` : `Overdue: ${snapshot.overdueCount}`} ({formatCurrency(snapshot.overdueAmount, lang)})
                        </span>
                      )}
                    </p>
                  </div>

                  {/* 5. Total Installments Repaid */}
                  <div className="p-4 rounded-3xl bg-white border border-[#dceee4] shadow-[0_6px_20px_-10px_rgba(4,59,39,0.08)] flex flex-col justify-between space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#4a6f5d]">
                        {isBn ? 'কত টাকা জমা দিয়েছে (কিস্তি)' : 'Total Paid (Installments)'}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-[#e9f5ef] text-[#064e34] flex items-center justify-center shrink-0">
                        <Wallet className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-xl font-black text-[#064e34] font-mono tabular-nums">
                      {formatCurrency(snapshot.totalInstallmentsPaid, lang)}
                    </div>
                    <p className="text-[11px] text-[#5d806f] font-mono tabular-nums">
                      {isBn ? 'সর্বমোট জমা (কিস্তি+সঞ্চয়+ফি):' : 'Grand Total (Inst+Savings+Fee):'}{' '}
                      <strong className="text-[#043b27]">{formatCurrency(snapshot.grandTotalDeposited, lang)}</strong>
                    </p>
                  </div>

                  {/* 6. Current Savings Balance */}
                  <div className="p-4 rounded-3xl bg-gradient-to-br from-[#043b27] to-[#0a6846] text-white shadow-[0_10px_24px_-10px_rgba(4,59,39,0.4)] flex flex-col justify-between space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-100">
                        {isBn ? 'কত টাকা সঞ্চয় জমা আছে' : 'Current Savings Balance'}
                      </span>
                      <span className="w-8 h-8 rounded-xl bg-white/15 text-[#a7f3cd] flex items-center justify-center shrink-0">
                        <PiggyBank className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-xl font-black text-white font-mono tabular-nums">
                      {formatCurrency(snapshot.currentSavingsBalance, lang)}
                    </div>
                    <p className="text-[11px] text-[#b9f7d7] font-mono tabular-nums">
                      {isBn ? 'মোট জমা:' : 'Deposited:'} {formatCurrency(snapshot.totalSavingsDeposits, lang)} ·{' '}
                      {isBn ? 'উত্তোলন:' : 'Withdrawn:'} {formatCurrency(snapshot.totalSavingsWithdrawals, lang)}
                    </p>
                  </div>
                </div>

                {/* Pending & Loan-Readiness Verification Strip */}
                <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-2xs space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#e8f3ed] pb-3">
                    <div>
                      <h4 className="font-extrabold text-sm text-[#043b27] flex items-center gap-2">
                        <Shield className="w-4 h-4 text-[#0b6847]" />
                        <span>{isBn ? 'সদস্যের পেন্ডিং ও লোন প্রস্তুতি অবস্থা' : 'Member Pending & Loan Readiness Status'}</span>
                      </h4>
                      <p className="text-xs text-[#4a6f5d] mt-0.5">
                        {snapshot.isReadyForNewLoan
                          ? isBn
                            ? 'এই সদস্যের সকল প্রাথমিক ফি, নমিনি, জামিনদার ও KYC তথ্য সম্পূর্ণ — নতুন লোন নেওয়ার জন্য প্রস্তুত।'
                            : 'All initial fees, nominee, guarantor, and KYC items are complete — ready for a new loan.'
                          : snapshot.activeLoans.length > 0 && snapshot.isReadyForLoan
                          ? isBn
                            ? 'সদস্যের সকল প্রাথমিক শর্ত সম্পন্ন এবং বর্তমানে চলমান ঋণ হিসাব সক্রিয় রয়েছে।'
                            : 'All initial requirements are complete and an active loan account is running.'
                          : isBn
                          ? 'নতুন লোন গ্রহণের আগে নিচের নির্ধারিত শর্ত ও পেন্ডিং বিষয়গুলো যাচাই করুন।'
                          : 'Review the required criteria and pending items below before loan approval.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {snapshot.isPending && (
                        <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold">
                          {isBn ? 'পেন্ডিং তালিকাভুক্ত' : 'Pending Items'}
                        </span>
                      )}
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold border ${
                          snapshot.isReadyForNewLoan
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : snapshot.isReadyForLoan
                            ? 'bg-[#e2f3ea] text-[#064e34] border-[#b7dfca]'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {readinessLabel}
                      </span>
                    </div>
                  </div>

                  {/* Checklist grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-xs">
                    {[
                      { label: isBn ? 'সদস্য স্ট্যাটাস' : 'Member Status', ok: currentMember.status === 'ACTIVE', val: statusLabel },
                      { label: isBn ? 'ভর্তি ফি' : 'Admission Fee', ok: snapshot.admissionCleared, val: snapshot.admissionCleared ? (isBn ? 'পরিশোধিত' : 'Paid') : (isBn ? 'বকেয়া' : 'Due') },
                      { label: isBn ? 'ইনস্যুরেন্স ফান্ড' : 'Insurance Fund', ok: snapshot.insuranceCleared, val: snapshot.insuranceCleared ? (isBn ? 'পরিশোধিত' : 'Paid') : (isBn ? 'বকেয়া' : 'Due') },
                      { label: isBn ? 'প্রাথমিক সঞ্চয়' : 'Initial Savings', ok: snapshot.initialSavingsCleared, val: snapshot.initialSavingsCleared ? (isBn ? 'সম্পন্ন' : 'Cleared') : (isBn ? 'বকেয়া' : 'Due') },
                      { label: isBn ? 'নমিনি ও জামিনদার' : 'Nominee & Guarantor', ok: snapshot.hasNominee && snapshot.hasGuarantor, val: snapshot.hasNominee && snapshot.hasGuarantor ? (isBn ? 'সম্পূর্ণ' : 'Complete') : (isBn ? 'অসম্পূর্ণ' : 'Incomplete') },
                      { label: isBn ? 'ছবি ও KYC' : 'Photo & KYC', ok: snapshot.kycCompletionPercent >= 75, val: `${formatNumber(snapshot.kycCompletionPercent, lang)}%` },
                    ].map((chk) => (
                      <div
                        key={chk.label}
                        className={`p-2.5 rounded-2xl border ${
                          chk.ok ? 'bg-[#f4fbf7] border-[#cde6d8]' : 'bg-amber-50/70 border-amber-200'
                        }`}
                      >
                        <span className="text-[11px] text-[#4a6f5d] block">{chk.label}</span>
                        <span
                          className={`font-bold text-xs flex items-center gap-1 mt-0.5 ${
                            chk.ok ? 'text-[#064e34]' : 'text-amber-900'
                          }`}
                        >
                          {chk.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          <span className="truncate">{chk.val}</span>
                        </span>
                      </div>
                    ))}
                  </div>

                  {(snapshot.pendingReasons.length > 0 || snapshot.missingEligibilityReasons.length > 0) && (
                    <div className="flex flex-wrap gap-2 pt-1 text-xs">
                      {snapshot.pendingReasons.map((r, i) => (
                        <span
                          key={`pend-${i}`}
                          className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold"
                        >
                          {isBn ? 'পেন্ডিং:' : 'Pending:'} {r}
                        </span>
                      ))}
                      {snapshot.missingEligibilityReasons.map((r, i) => (
                        <span
                          key={`miss-${i}`}
                          className="px-2.5 py-1 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold"
                        >
                          {isBn ? 'প্রয়োজন:' : 'Required:'} {r}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Inner Modal Navigation Tabs */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      id: 'DASHBOARD' as const,
                      label: isBn
                        ? `ঋণ ও কিস্তি হিসাব (${formatNumber(snapshot.memberLoans.length, lang)})`
                        : `Loans & Installments (${snapshot.memberLoans.length})`,
                      icon: CreditCard,
                    },
                    {
                      id: 'SAVINGS_RECEIPTS' as const,
                      label: isBn
                        ? `সঞ্চয়, জমা ও রশিদ (${formatNumber(snapshot.officialInstallmentReceipts.length + snapshot.disbursementAndFeeReceipts.length, lang)})`
                        : `Savings & Receipts (${snapshot.officialInstallmentReceipts.length + snapshot.disbursementAndFeeReceipts.length})`,
                      icon: Receipt,
                    },
                    {
                      id: 'PROFILE_PHOTOS' as const,
                      label: isBn
                        ? `প্রোফাইল ও ছবি/নথি (${formatNumber(snapshot.uploadedPhotoCount, lang)})`
                        : `Profile & Docs (${snapshot.uploadedPhotoCount})`,
                      icon: ImageIcon,
                    },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = modalTab === tab.id;
                    return (
                      <button
                        type="button"
                        key={tab.id}
                        onClick={() => setModalTab(tab.id)}
                        className={`min-h-[46px] px-3 py-2 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                          active
                            ? 'bg-[#064e34] text-white shadow-sm'
                            : 'bg-[#e2f3ea] hover:bg-[#d3ece0] text-[#053b27] border border-[#cde6d8]'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#a7f3cd]' : 'text-[#064e34]'}`} />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: LOANS & INSTALLMENTS */}
                {modalTab === 'DASHBOARD' && (
                  <div className="space-y-4">
                    {/* Pending Loan Applications */}
                    {snapshot.memberLoanRequests.length > 0 && (
                      <div className="p-4 rounded-3xl bg-amber-50/90 border border-amber-200 space-y-2.5">
                        <h4 className="font-extrabold text-xs text-amber-950 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-amber-700" />
                          <span>
                            {isBn
                              ? `সদস্যের প্রেরিত ঋণ আবেদনসমূহ (${formatNumber(snapshot.memberLoanRequests.length, lang)})`
                              : `Submitted Loan Applications (${snapshot.memberLoanRequests.length})`}
                          </span>
                        </h4>
                        <div className="space-y-2">
                          {snapshot.memberLoanRequests.map((lr) => (
                            <div
                              key={lr.id}
                              className="p-3 rounded-2xl bg-white border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <span className="font-mono font-bold text-[#064e34]">{lr.id}</span>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <strong className="font-mono tabular-nums text-[#043b27]">
                                  {formatCurrency(lr.requestedAmount, lang)}
                                </strong>
                                <span className="text-[#4a6f5d]">
                                  {' '}· {formatNumber(lr.tenureMonths, lang)} {isBn ? 'মাস' : 'Months'} · {lr.purpose} ·{' '}
                                  {isBn ? 'তারিখ:' : 'Date:'} {lr.submittedDate}
                                </span>
                              </div>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold self-start sm:self-center ${
                                  lr.status === 'PENDING'
                                    ? 'bg-amber-100 text-amber-900'
                                    : lr.status === 'APPROVED'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : 'bg-rose-100 text-rose-900'
                                }`}
                              >
                                {lr.status === 'PENDING'
                                  ? isBn ? 'অনুমোদন পেন্ডিং' : 'Pending Approval'
                                  : lr.status === 'APPROVED'
                                  ? isBn ? 'অনুমোদিত' : 'Approved'
                                  : isBn ? 'বাতিল' : 'Rejected'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Loans List & Schedule */}
                    {snapshot.memberLoans.length === 0 ? (
                      <div className="p-8 rounded-3xl bg-white border border-[#dceee4] text-center space-y-2">
                        <CreditCard className="w-9 h-9 text-[#8bb8a2] mx-auto" />
                        <p className="font-bold text-sm text-[#043b27]">
                          {isBn ? 'এই সদস্যের কোনো অনুমোদিত বা চলমান ঋণ নেই' : 'No Approved or Active Loans'}
                        </p>
                        <p className="text-xs text-[#4a6f5d]">
                          {snapshot.isReadyForNewLoan
                            ? isBn
                              ? 'সদস্যের প্রোফাইল ও প্রাথমিক ফি সম্পন্ন রয়েছে — নতুন লোন গ্রহণের জন্য সম্পূর্ণ প্রস্তুত।'
                              : 'Member profile and initial fees are complete — ready for a new loan.'
                            : isBn
                            ? 'লোন অনুমোদনের আগে উপরের শর্তাবলী ও প্রাথমিক ফি যাচাই করুন।'
                            : 'Verify the criteria and initial fees above before loan approval.'}
                        </p>
                      </div>
                    ) : (
                      snapshot.memberLoans.map((loan) => {
                        const payable =
                          loan.totalPayableAmount || (loan.approvedAmount || 0) + (loan.totalProfitAmount || 0);
                        const paidTotal = (loan.totalPrincipalRepaid || 0) + (loan.totalProfitRepaid || 0);
                        const remTotal =
                          typeof loan.outstandingTotal === 'number'
                            ? Math.max(0, loan.outstandingTotal)
                            : Math.max(0, payable - paidTotal);
                        const totalInst = loan.totalInstallments || loan.installmentCount || loan.schedule?.length || 0;
                        const paidInst = loan.installmentsPaidCount || 0;
                        const pct = totalInst > 0 ? Math.min(100, Math.round((paidInst / totalInst) * 100)) : 0;

                        return (
                          <div
                            key={loan.id}
                            className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] shadow-2xs space-y-4"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#e8f3ed] pb-3">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono font-black text-base text-[#043b27]">{loan.id}</span>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                      loan.loanStatus === 'ACTIVE'
                                        ? 'bg-emerald-100 text-emerald-900'
                                        : loan.loanStatus === 'COMPLETED'
                                        ? 'bg-blue-100 text-blue-900'
                                        : loan.loanStatus === 'OVERDUE'
                                        ? 'bg-rose-100 text-rose-900'
                                        : 'bg-amber-100 text-amber-900'
                                    }`}
                                  >
                                    {loan.loanStatus === 'ACTIVE'
                                      ? isBn ? 'চলমান ঋণ' : 'Active Loan'
                                      : loan.loanStatus === 'COMPLETED'
                                      ? isBn ? 'সম্পন্ন' : 'Completed'
                                      : loan.loanStatus === 'OVERDUE'
                                      ? isBn ? 'বকেয়া / খেলাপি' : 'Overdue'
                                      : isBn ? 'প্রক্রিয়াধীন / পেন্ডিং' : 'Pending'}
                                  </span>
                                </div>
                                <p className="text-xs text-[#4a6f5d] mt-1">
                                  {isBn ? 'উদ্দেশ্য:' : 'Purpose:'}{' '}
                                  <strong className="text-[#043b27]">{loan.purpose || (isBn ? 'সাধারণ ঋণ' : 'General Loan')}</strong>
                                  {loan.disbursementDate ? ` · ${isBn ? 'বিতরণ:' : 'Disbursed:'} ${loan.disbursementDate}` : ''}
                                  {loan.nextInstallmentDueDate ? ` · ${isBn ? 'আগামী কিস্তি:' : 'Next Due:'} ${loan.nextInstallmentDueDate}` : ''}
                                </p>
                              </div>

                              <div className="sm:text-right">
                                <span className="text-[11px] text-[#5d806f] block">
                                  {isBn ? 'গৃহীত আসল ঋণ' : 'Approved Principal'}
                                </span>
                                <span className="text-lg font-black text-[#043b27] font-mono tabular-nums">
                                  {formatCurrency(loan.approvedAmount || loan.requestedAmount || 0, lang)}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <SegmentedProgressBar percent={pct} segments={3} />
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#4a6f5d]">
                                <span>
                                  {isBn ? 'কিস্তি দিয়েছে:' : 'Paid:'} {formatNumber(paidInst, lang)} / {formatNumber(totalInst, lang)} {isBn ? 'টি' : ''}{' '}
                                  ({isBn ? 'বাকি' : 'Left'} {formatNumber(Math.max(0, totalInst - paidInst), lang)} {isBn ? 'টি' : ''})
                                </span>
                                <span className="font-bold text-[#064e34]">
                                  {formatNumber(pct, lang)}% {isBn ? 'পরিশোধিত' : 'Paid'}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                              <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                                <span className="text-[11px] text-[#4a6f5d] block">
                                  {isBn ? 'মোট পরিশোধ করবে' : 'Total Payable'}
                                </span>
                                <strong className="font-mono text-sm text-[#043b27] tabular-nums">
                                  {formatCurrency(payable, lang)}
                                </strong>
                              </div>
                              <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                                <span className="text-[11px] text-[#4a6f5d] block">
                                  {isBn ? 'এ পর্যন্ত জমা দিয়েছে' : 'Paid So Far'}
                                </span>
                                <strong className="font-mono text-sm text-[#064e34] tabular-nums">
                                  {formatCurrency(paidTotal, lang)}
                                </strong>
                              </div>
                              <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200">
                                <span className="text-[11px] text-rose-800 block">
                                  {isBn ? 'এখনো বাকি আছে' : 'Remaining Balance'}
                                </span>
                                <strong className="font-mono text-sm text-rose-800 tabular-nums">
                                  {formatCurrency(remTotal, lang)}
                                </strong>
                              </div>
                              <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                                <span className="text-[11px] text-[#4a6f5d] block">
                                  {isBn ? 'প্রতি কিস্তির পরিমাণ' : 'Per Installment'}
                                </span>
                                <strong className="font-mono text-sm text-[#043b27] tabular-nums">
                                  {formatCurrency(
                                    loan.regularInstallmentAmount || loan.monthlyInstallmentAmount || 0,
                                    lang
                                  )}
                                </strong>
                              </div>
                            </div>

                            {loan.schedule && loan.schedule.length > 0 && (
                              <div className="border border-[#dceee4] rounded-2xl overflow-x-auto max-h-60 text-xs">
                                <table className="w-full text-left border-collapse">
                                  <thead className="bg-[#e9f5ef] text-[#063a28] font-bold sticky top-0">
                                    <tr>
                                      <th className="py-2 px-3">{isBn ? 'কিস্তি' : 'Inst'}</th>
                                      <th className="py-2 px-3">{isBn ? 'নির্ধারিত তারিখ' : 'Due Date'}</th>
                                      <th className="py-2 px-3 text-right">{isBn ? 'কিস্তির টাকা' : 'Amount'}</th>
                                      <th className="py-2 px-3 text-right">{isBn ? 'পরিশোধিত' : 'Paid'}</th>
                                      <th className="py-2 px-3">{isBn ? 'জমার তারিখ' : 'Paid Date'}</th>
                                      <th className="py-2 px-3 text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#eef7f2] font-mono tabular-nums">
                                    {loan.schedule.map((inst) => (
                                      <tr key={inst.installmentNumber} className="hover:bg-[#f7fcf9]">
                                        <td className="py-2 px-3 font-bold text-[#043b27]">
                                          {isBn
                                            ? inst.label || `#${formatNumber(inst.installmentNumber, lang)}`
                                            : `#${inst.installmentNumber}`}
                                        </td>
                                        <td className="py-2 px-3 text-[#285440]">{inst.dueDate}</td>
                                        <td className="py-2 px-3 text-right font-bold text-[#043b27]">
                                          {formatCurrency(inst.totalAmount, lang)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-bold text-[#064e34]">
                                          {formatCurrency(inst.paidAmount || 0, lang)}
                                        </td>
                                        <td className="py-2 px-3 text-[#4a6f5d]">{inst.paidDate || '—'}</td>
                                        <td className={`py-2 px-3 text-center ${isBn ? 'font-bengali' : ''}`}>
                                          <span
                                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                              inst.status === 'PAID'
                                                ? 'bg-emerald-100 text-emerald-800'
                                                : inst.status === 'OVERDUE'
                                                ? 'bg-rose-100 text-rose-800'
                                                : 'bg-amber-100 text-amber-800'
                                            }`}
                                          >
                                            {inst.status === 'PAID'
                                              ? isBn ? 'পরিশোধিত' : 'Paid'
                                              : inst.status === 'OVERDUE'
                                              ? isBn ? 'বকেয়া' : 'Overdue'
                                              : isBn ? 'প্রদেয়' : 'Due'}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* TAB 2: SAVINGS, FEES, PAYMENT REQUESTS & RECEIPTS */}
                {modalTab === 'SAVINGS_RECEIPTS' && (
                  <div className="space-y-4">
                    {/* Savings & Fees Breakdown */}
                    <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] space-y-4">
                      <h4 className="font-extrabold text-sm text-[#043b27] flex items-center gap-2">
                        <PiggyBank className="w-4 h-4 text-[#0b6847]" />
                        <span>{isBn ? 'সঞ্চয় ও প্রাথমিক ফি হিসাব' : 'Savings & Initial Fee Ledger'}</span>
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                          <span className="text-[#4a6f5d] block">
                            {isBn ? 'মোট সঞ্চয় জমা' : 'Total Savings Deposited'}
                          </span>
                          <strong className="font-mono text-base text-[#043b27] tabular-nums">
                            {formatCurrency(snapshot.totalSavingsDeposits, lang)}
                          </strong>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                          <span className="text-[#4a6f5d] block">
                            {isBn ? 'মোট সঞ্চয় উত্তোলন' : 'Total Savings Withdrawn'}
                          </span>
                          <strong className="font-mono text-base text-rose-700 tabular-nums">
                            {formatCurrency(snapshot.totalSavingsWithdrawals, lang)}
                          </strong>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#e9f5ef] border border-[#b7dfca]">
                          <span className="text-[#064e34] font-bold block">
                            {isBn ? 'বর্তমান সঞ্চয় স্থিতি' : 'Current Savings Balance'}
                          </span>
                          <strong className="font-mono text-base text-[#043b27] tabular-nums">
                            {formatCurrency(snapshot.currentSavingsBalance, lang)}
                          </strong>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                          <span className="text-[#4a6f5d] block">
                            {isBn ? 'ভর্তি ও ইনস্যুরেন্স ফি' : 'Admission & Insurance Fees'}
                          </span>
                          <strong className="font-mono text-base text-[#043b27] tabular-nums">
                            {formatCurrency(snapshot.totalFeesPaid, lang)}
                          </strong>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                        <div className="p-3 rounded-2xl bg-[#f7fcf9] border border-[#dceee4] flex items-center justify-between">
                          <div>
                            <span className="text-[#4a6f5d] block">{isBn ? 'ভর্তি ফি' : 'Admission Fee'}</span>
                            <strong className="font-mono text-[#043b27] tabular-nums">
                              {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(currentMember.admissionFeePaid || 0, lang)} / {formatCurrency(currentMember.admissionFeeRequired || 0, lang)}
                            </strong>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              snapshot.admissionCleared ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {snapshot.admissionCleared ? (isBn ? 'পরিশোধিত' : 'Paid') : (isBn ? 'বকেয়া' : 'Due')}
                          </span>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#f7fcf9] border border-[#dceee4] flex items-center justify-between">
                          <div>
                            <span className="text-[#4a6f5d] block">{isBn ? 'ইনস্যুরেন্স ফান্ড' : 'Insurance Fund'}</span>
                            <strong className="font-mono text-[#043b27] tabular-nums">
                              {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(currentMember.insuranceFeePaid || 0, lang)} / {formatCurrency(currentMember.insuranceFeeRequired || 0, lang)}
                            </strong>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              snapshot.insuranceCleared ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {snapshot.insuranceCleared ? (isBn ? 'পরিশোধিত' : 'Paid') : (isBn ? 'বকেয়া' : 'Due')}
                          </span>
                        </div>
                        <div className="p-3 rounded-2xl bg-[#f7fcf9] border border-[#dceee4] flex items-center justify-between">
                          <div>
                            <span className="text-[#4a6f5d] block">{isBn ? 'প্রাথমিক সঞ্চয়' : 'Initial Savings'}</span>
                            <strong className="font-mono text-[#043b27] tabular-nums">
                              {isBn ? 'জমা:' : 'Paid:'} {formatCurrency(currentMember.initialSavingsPaid || 0, lang)} / {formatCurrency(currentMember.initialSavingsRequired || 0, lang)}
                            </strong>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              snapshot.initialSavingsCleared ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {snapshot.initialSavingsCleared ? (isBn ? 'পরিশোধিত' : 'Cleared') : (isBn ? 'বকেয়া' : 'Due')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Pending Payment Requests */}
                    {snapshot.pendingPaymentRequests.length > 0 && (
                      <div className="p-4 rounded-3xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                        <h4 className="font-extrabold text-amber-950 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-amber-700" />
                          <span>
                            {isBn
                              ? `অপেক্ষমাণ জমার অনুরোধ (${formatNumber(snapshot.pendingPaymentRequests.length, lang)})`
                              : `Pending Deposit Requests (${snapshot.pendingPaymentRequests.length})`}
                          </span>
                        </h4>
                        <div className="space-y-1.5">
                          {snapshot.pendingPaymentRequests.map((req) => (
                            <div
                              key={req.id}
                              className="p-3 rounded-2xl bg-white border border-amber-200 flex items-center justify-between gap-2"
                            >
                              <div>
                                <span className="font-mono font-bold text-[#064e34]">{req.id}</span>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <span>{req.paymentMethod}</span>
                                <span className="mx-1.5 text-slate-300">·</span>
                                <span className="text-[#4a6f5d]">{req.depositDate || req.submittedDate}</span>
                              </div>
                              <strong className="font-mono tabular-nums text-amber-900">
                                {formatCurrency(req.requestedAmount, lang)} ({isBn ? 'পেন্ডিং' : 'Pending'})
                              </strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Official Receipts Table */}
                    <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] space-y-3">
                      <h4 className="font-extrabold text-sm text-[#043b27] flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-[#0b6847]" />
                        <span>
                          {isBn ? 'সদস্যের কিস্তি ও অফিসিয়াল রশিদ' : 'Installment & Official Receipts'} (
                          {formatNumber(
                            snapshot.officialInstallmentReceipts.length + snapshot.disbursementAndFeeReceipts.length,
                            lang
                          )}
                          )
                        </span>
                      </h4>

                      {snapshot.officialInstallmentReceipts.length + snapshot.disbursementAndFeeReceipts.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#5d806f] bg-[#f7fcf9] rounded-2xl">
                          {isBn ? 'এখনো কোনো অফিসিয়াল রশিদ তৈরি হয়নি।' : 'No official receipts generated yet.'}
                        </div>
                      ) : (
                        <div className="border border-[#dceee4] rounded-2xl overflow-x-auto max-h-64 text-xs">
                          <table className="w-full text-left border-collapse">
                            <thead className="bg-[#e9f5ef] text-[#063a28] font-bold sticky top-0">
                              <tr>
                                <th className="py-2 px-3">{isBn ? 'রশিদ নং' : 'Receipt No'}</th>
                                <th className="py-2 px-3">{isBn ? 'তারিখ' : 'Date'}</th>
                                <th className="py-2 px-3">{isBn ? 'বিবরণ' : 'Description'}</th>
                                <th className="py-2 px-3 text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                                <th className="py-2 px-3 text-right">{isBn ? 'রশিদ দেখুন' : 'View Receipt'}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#eef7f2]">
                              {[...snapshot.officialInstallmentReceipts, ...snapshot.disbursementAndFeeReceipts].map(
                                (r) => (
                                  <tr key={r.receiptNumber} className="hover:bg-[#f7fcf9]">
                                    <td className="py-2 px-3 font-mono font-bold text-[#064e34]">{r.receiptNumber}</td>
                                    <td className="py-2 px-3 font-mono text-[#285440] tabular-nums">{r.paymentDate}</td>
                                    <td className="py-2 px-3 text-[#123828]">{r.detailsNote || r.type}</td>
                                    <td className="py-2 px-3 text-right font-mono font-bold text-[#043b27] tabular-nums">
                                      {formatCurrency(r.amount, lang)}
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedReceipt(r)}
                                        className="px-2.5 py-1 rounded-xl bg-[#e2f3ea] hover:bg-[#cde8da] text-[#064e34] font-bold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Receipt className="w-3 h-3" />
                                        <span>{isBn ? 'রশিদ' : 'Receipt'}</span>
                                      </button>
                                    </td>
                                  </tr>
                                )
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: FULL MEMBER DETAILS WITH ALL PHOTOS & DOCUMENTS */}
                {modalTab === 'PROFILE_PHOTOS' && (
                  <div className="space-y-5">
                    {/* Personal, Family & Contact Details */}
                    <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] space-y-4">
                      <h4 className="font-extrabold text-sm text-[#043b27] flex items-center gap-2 border-b border-[#e8f3ed] pb-2.5">
                        <User className="w-4 h-4 text-[#0b6847]" />
                        <span>{isBn ? 'সদস্যের ব্যক্তিগত ও পারিবারিক বিস্তারিত তথ্য' : 'Personal & Family Profile Details'}</span>
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                        {[
                          { label: isBn ? 'পূর্ণ নাম (বাংলা)' : 'Full Name (Bangla)', value: currentMember.fullNameBn, icon: User },
                          { label: isBn ? 'পূর্ণ নাম (ইংরেজি)' : 'Full Name (English)', value: currentMember.fullNameEn || '—', icon: User },
                          { label: isBn ? 'মোবাইল নম্বর' : 'Mobile Number', value: currentMember.mobileNumber, icon: Phone },
                          { label: isBn ? 'পিতার / স্বামীর নাম' : "Father's / Husband's Name", value: currentMember.fatherOrHusbandName || '—', icon: Users },
                          { label: isBn ? 'মাতার নাম' : "Mother's Name", value: currentMember.motherName || '—', icon: Users },
                          { label: isBn ? 'জাতীয় পরিচয়পত্র (NID)' : 'National ID (NID)', value: currentMember.nidNumber || '—', icon: FileText },
                          { label: isBn ? 'জন্ম তারিখ' : 'Date of Birth', value: currentMember.dateOfBirth || '—', icon: Calendar },
                          { label: isBn ? 'পেশা' : 'Occupation', value: currentMember.occupation || '—', icon: Briefcase },
                          {
                            label: isBn ? 'মাসিক আয়' : 'Monthly Income',
                            value: currentMember.monthlyIncome
                              ? formatCurrency(currentMember.monthlyIncome, lang)
                              : '—',
                            icon: Wallet,
                          },
                          {
                            label: isBn ? 'বর্তমান ঠিকানা' : 'Present Address',
                            value: currentMember.presentAddress || currentMember.address || '—',
                            icon: MapPin,
                          },
                          {
                            label: isBn ? 'স্থায়ী ঠিকানা' : 'Permanent Address',
                            value: currentMember.permanentAddress || currentMember.address || '—',
                            icon: MapPin,
                          },
                          { label: isBn ? 'ভর্তির তারিখ' : 'Admission Date', value: currentMember.admissionDate, icon: Calendar },
                        ].map((item) => {
                          const Icon = item.icon;
                          return (
                            <div key={item.label} className="p-3 rounded-2xl bg-[#f4fbf7] border border-[#dceee4]">
                              <span className="text-[11px] text-[#4a6f5d] flex items-center gap-1">
                                <Icon className="w-3 h-3 text-[#0b6847]" />
                                {item.label}
                              </span>
                              <span className="font-bold text-[#043b27] block mt-0.5 break-words">{item.value}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Nominee & Guarantor Info */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] space-y-2.5">
                        <div className="flex items-center justify-between border-b border-[#e8f3ed] pb-2">
                          <span className="font-extrabold text-sm text-[#043b27]">
                            {isBn ? 'নমিনির বিবরণ' : 'Nominee Details'}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              snapshot.hasNominee ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {snapshot.hasNominee ? (isBn ? 'তথ্য সংযুক্ত' : 'Attached') : (isBn ? 'অসম্পূর্ণ' : 'Incomplete')}
                          </span>
                        </div>
                        {snapshot.hasNominee ? (
                          <div className="space-y-1.5 text-[#123828]">
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'নাম:' : 'Name:'}</span>
                              <strong className="text-[#043b27]">{currentMember.nominee?.name}</strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'সম্পর্ক:' : 'Relation:'}</span>
                              <span>{currentMember.nominee?.relation || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'মোবাইল:' : 'Mobile:'}</span>
                              <span className="font-mono tabular-nums">{currentMember.nominee?.mobile || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'NID নম্বর:' : 'NID Number:'}</span>
                              <span className="font-mono tabular-nums">{currentMember.nominee?.nid || '—'}</span>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[#5d806f] py-2">
                            {isBn ? 'নমিনির কোনো তথ্য এখনো যোগ করা হয়নি।' : 'No nominee information has been added yet.'}
                          </p>
                        )}
                      </div>

                      <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] space-y-2.5">
                        <div className="flex items-center justify-between border-b border-[#e8f3ed] pb-2">
                          <span className="font-extrabold text-sm text-[#043b27]">
                            {isBn ? 'জামিনদারের বিবরণ' : 'Guarantor Details'}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              snapshot.hasGuarantor ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {snapshot.hasGuarantor ? (isBn ? 'তথ্য সংযুক্ত' : 'Attached') : (isBn ? 'অসম্পূর্ণ' : 'Incomplete')}
                          </span>
                        </div>
                        {snapshot.hasGuarantor ? (
                          <div className="space-y-1.5 text-[#123828]">
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'নাম:' : 'Name:'}</span>
                              <strong className="text-[#043b27]">{currentMember.guarantor?.name}</strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'সম্পর্ক:' : 'Relation:'}</span>
                              <span>{currentMember.guarantor?.relation || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'মোবাইল:' : 'Mobile:'}</span>
                              <span className="font-mono tabular-nums">{currentMember.guarantor?.mobile || '—'}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#5d806f]">{isBn ? 'NID নম্বর:' : 'NID Number:'}</span>
                              <span className="font-mono tabular-nums">{currentMember.guarantor?.nid || '—'}</span>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[#5d806f] py-2">
                            {isBn ? 'জামিনদারের কোনো তথ্য এখনো যোগ করা হয়নি।' : 'No guarantor information has been added yet.'}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Photos & Documents Gallery */}
                    <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#dceee4] space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#e8f3ed] pb-2.5">
                        <div>
                          <h4 className="font-extrabold text-sm text-[#043b27] flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-[#0b6847]" />
                            <span>
                              {isBn
                                ? 'সদস্য, NID, নমিনি ও জামিনদারের ছবি ও নথিপত্র'
                                : 'Member, NID, Nominee & Guarantor Photos & Documents'}
                            </span>
                          </h4>
                          <p className="text-[11px] text-[#4a6f5d]">
                            {isBn
                              ? 'যে কোনো ছবিতে ক্লিক করে বড় স্ক্রিনে পরিষ্কারভাবে যাচাই করুন'
                              : 'Click any photo to view and verify in full screen'}
                          </p>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-[#e9f5ef] text-[#064e34] text-xs font-bold font-mono tabular-nums self-start">
                          {isBn ? 'সংযুক্ত ছবি/নথি:' : 'Attached Files:'} {formatNumber(snapshot.uploadedPhotoCount, lang)} {isBn ? 'টি' : ''}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {snapshot.photoItems.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-[#dceee4] bg-[#f7fcf9] overflow-hidden flex flex-col"
                          >
                            {item.url ? (
                              <button
                                type="button"
                                onClick={() => setPreviewPhoto(item)}
                                className="group relative aspect-[4/3] w-full bg-slate-100 overflow-hidden cursor-pointer"
                              >
                                <img
                                  src={item.url}
                                  alt={item.label}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                                <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                  <span className="px-2.5 py-1 rounded-xl bg-white/90 text-[#043b27] text-[11px] font-bold flex items-center gap-1">
                                    <ZoomIn className="w-3.5 h-3.5" />
                                    {isBn ? 'বড় করে দেখুন' : 'Full View'}
                                  </span>
                                </span>
                              </button>
                            ) : (
                              <div className="aspect-[4/3] w-full bg-[#eef7f2] flex flex-col items-center justify-center text-[#7ba38f] gap-1 p-2 text-center">
                                <ImageIcon className="w-6 h-6 opacity-60" />
                                <span className="text-[11px]">
                                  {isBn ? 'আপলোড করা হয়নি' : 'Not Uploaded'}
                                </span>
                              </div>
                            )}
                            <div className="p-2.5 border-t border-[#e3f1e9]">
                              <span className="text-[10px] font-bold text-[#0b6847] block">
                                {isBn
                                  ? item.category
                                  : item.category === 'সদস্য'
                                  ? 'Member'
                                  : item.category === 'নমিনি'
                                  ? 'Nominee'
                                  : item.category === 'জামিনদার'
                                  ? 'Guarantor'
                                  : item.category === 'চুক্তি ও অন্যান্য'
                                  ? 'Agreement & Others'
                                  : item.category}
                              </span>
                              <span className="text-xs font-bold text-[#043b27] line-clamp-1">{item.label}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Read-Only Governance Note */}
                {!canEdit && (
                  <div className="p-3.5 bg-[#e9f5ef] rounded-2xl border border-[#cde6d8] text-xs text-[#064e34] flex items-center gap-2.5">
                    <Shield className="w-4 h-4 shrink-0 text-[#0b6847]" />
                    <span>
                      {isBn
                        ? 'নিরাপত্তা ও স্বচ্ছতা নোট: অংশীদার নীতিমালা অনুযায়ী সদস্যের সম্পূর্ণ ড্যাশবোর্ড, আর্থিক হিসাব এবং ছবি/নথিপত্র কেবল পর্যবেক্ষণের জন্য প্রদর্শিত।'
                        : 'Security & Transparency Note: Per partner policy, the member dashboard, financial ledger, and uploaded documents are shown in view-only mode.'}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Full-Screen Photo Lightbox */}
        {previewPhoto?.url && (
          <div
            onClick={() => setPreviewPhoto(null)}
            className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-3xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl border border-white/20"
            >
              <div className="flex items-center justify-between px-4 py-3 bg-[#043b27] text-white">
                <span className="font-bold text-sm truncate">{previewPhoto.label}</span>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 bg-slate-950 flex items-center justify-center max-h-[80dvh]">
                <img
                  src={previewPhoto.url}
                  alt={previewPhoto.label}
                  referrerPolicy="no-referrer"
                  className="max-h-[75dvh] max-w-full object-contain rounded-xl"
                />
              </div>
            </div>
          </div>
        )}

        {/* Official Receipt Preview Modal */}
        {selectedReceipt && (
          <ReceiptModal
            receipt={selectedReceipt}
            lang={lang}
            onClose={() => setSelectedReceipt(null)}
          />
        )}
      </div>
    </ModalPortal>
  );
};
