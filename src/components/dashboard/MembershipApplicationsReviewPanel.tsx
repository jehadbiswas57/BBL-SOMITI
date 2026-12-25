import React, { useState, useEffect, useMemo } from 'react';
import {
  UserCheck,
  Search,
  RefreshCw,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  AlertCircle,
  Loader2,
  X,
  FileImage,
  ShieldAlert,
} from 'lucide-react';
import { Language } from '../../types/dashboard';
import {
  MembershipApplicationRecord,
  MembershipApplicationStatus,
  UploadedDocMeta,
} from '../../types/publicPortal';
import {
  deleteMembershipApplication,
  listMembershipApplications,
  resolveApplicationDocumentUrl,
  updateMembershipApplicationStatus,
} from '../../services/publicPortalService';
import { auth } from '../../firebase';
import { ModalPortal } from '../common/ModalPortal';

interface MembershipApplicationsReviewPanelProps {
  lang: Language;
}

const DOC_SLOTS: Array<{
  key: keyof MembershipApplicationRecord['documents'];
  labelBn: string;
  labelEn: string;
}> = [
  { key: 'applicantPhoto', labelBn: 'আবেদনকারীর ছবি', labelEn: 'Applicant Photo' },
  { key: 'nidFrontImage', labelBn: 'NID সামনের অংশ', labelEn: 'NID Front' },
  { key: 'nidBackImage', labelBn: 'NID পেছনের অংশ', labelEn: 'NID Back' },
  { key: 'nomineePhoto', labelBn: 'নমিনির ছবি', labelEn: 'Nominee Photo' },
  { key: 'nomineeNidImage', labelBn: 'নমিনির NID', labelEn: 'Nominee NID' },
];

export const MembershipApplicationsReviewPanel: React.FC<MembershipApplicationsReviewPanelProps> = ({
  lang,
}) => {
  const isBn = lang === 'bn';
  const [items, setItems] = useState<MembershipApplicationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | MembershipApplicationStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedApp, setSelectedApp] = useState<MembershipApplicationRecord | null>(null);
  const [docUrls, setDocUrls] = useState<Record<string, string | null>>({});
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [zoomedImg, setZoomedImg] = useState<{ url: string; label: string } | null>(null);

  const loadApplications = async () => {
    setLoading(true);
    setErrorMsg(null);
    if (!auth.currentUser) {
      setItems([]);
      setLoading(false);
      setErrorMsg(
        isBn
          ? 'আবেদনপত্র দেখার জন্য Google Admin অ্যাকাউন্টে লগইন থাকা প্রয়োজন।'
          : 'Please sign in with the verified Google Admin account to review membership applications.'
      );
      return;
    }
    const res = await listMembershipApplications(150);
    setLoading(false);
    if (res.ok) {
      setItems(res.items);
    } else {
      setErrorMsg(
        res.error === 'permission-denied'
          ? isBn
            ? 'শুধুমাত্র অনুমোদিত অ্যাডমিন আবেদনপত্রগুলো দেখতে পারবেন।'
            : 'Only verified administrators can access membership applications.'
          : res.error || (isBn ? 'আবেদনপত্র লোড করা যায়নি।' : 'Failed to load applications.')
      );
    }
  };

  useEffect(() => {
    void loadApplications();
  }, []);

  const counts = useMemo(() => {
    return {
      ALL: items.length,
      PENDING: items.filter((a) => a.status === 'PENDING').length,
      APPROVED: items.filter((a) => a.status === 'APPROVED').length,
      REJECTED: items.filter((a) => a.status === 'REJECTED').length,
    };
  }, [items]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'ALL' && item.status !== filter) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        (item.applicantNameBn || '').toLowerCase().includes(q) ||
        (item.applicantNameEn || '').toLowerCase().includes(q) ||
        (item.mobileNumber || '').toLowerCase().includes(q) ||
        (item.nidNumber || '').toLowerCase().includes(q)
      );
    });
  }, [items, filter, searchTerm]);

  const openDetails = async (app: MembershipApplicationRecord) => {
    setSelectedApp(app);
    setReviewNote(app.reviewNote || '');
    setConfirmDeleteId(null);
    setDocUrls({});
    setLoadingDocs(true);
    const resolved: Record<string, string | null> = {};
    await Promise.all(
      DOC_SLOTS.map(async (slot) => {
        const meta: UploadedDocMeta | undefined = app.documents?.[slot.key];
        if (meta?.storagePath) {
          resolved[slot.key] = await resolveApplicationDocumentUrl(meta.storagePath);
        } else {
          resolved[slot.key] = null;
        }
      })
    );
    setDocUrls(resolved);
    setLoadingDocs(false);
  };

  const handleUpdateStatus = async (status: MembershipApplicationStatus) => {
    if (!selectedApp) return;
    setSubmittingAction(true);
    const res = await updateMembershipApplicationStatus(selectedApp.id, status, reviewNote);
    setSubmittingAction(false);
    if (res.ok) {
      setItems((prev) =>
        prev.map((a) =>
          a.id === selectedApp.id
            ? {
                ...a,
                status,
                reviewNote: reviewNote.trim(),
                reviewedBy: auth.currentUser?.email || auth.currentUser?.uid || 'admin',
              }
            : a
        )
      );
      setSelectedApp((prev) =>
        prev ? { ...prev, status, reviewNote: reviewNote.trim() } : null
      );
    } else {
      setErrorMsg(res.error || (isBn ? 'স্ট্যাটাস আপডেট ব্যর্থ হয়েছে।' : 'Failed to update status.'));
    }
  };

  const handleDelete = async (app: MembershipApplicationRecord) => {
    setSubmittingAction(true);
    const res = await deleteMembershipApplication(app);
    setSubmittingAction(false);
    if (res.ok) {
      setItems((prev) => prev.filter((a) => a.id !== app.id));
      setSelectedApp(null);
      setConfirmDeleteId(null);
    } else {
      setErrorMsg(res.error || (isBn ? 'আবেদন মুছে ফেলা যায়নি।' : 'Failed to delete application.'));
    }
  };

  const formatDate = (val: any): string => {
    if (!val) return '-';
    try {
      const d = typeof val?.toDate === 'function' ? val.toDate() : new Date(val);
      if (Number.isNaN(d.getTime())) return '-';
      return d.toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '-';
    }
  };

  const renderStatusBadge = (status: MembershipApplicationStatus) => {
    if (status === 'APPROVED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{isBn ? 'অনুমোদিত' : 'Approved'}</span>
        </span>
      );
    }
    if (status === 'REJECTED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[11px] font-bold">
          <XCircle className="w-3.5 h-3.5" />
          <span>{isBn ? 'বাতিল' : 'Rejected'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
        <Clock className="w-3.5 h-3.5" />
        <span>{isBn ? 'অপেক্ষমাণ' : 'Pending'}</span>
      </span>
    );
  };

  return (
    <div className="space-y-5 font-bengali">
      {/* Header */}
      <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-emerald-700" />
            <span>{isBn ? 'নতুন সদস্য আবেদন পর্যালোচনা' : 'Membership Applications Review'}</span>
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {isBn
              ? 'সব আবেদন গোপনীয় ও শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত। অনুমোদনের আগে কোনো সদস্য অ্যাকাউন্ট স্বয়ংক্রিয়ভাবে চালু হয় না।'
              : 'All applications and NID documents are strictly admin-only. No member account is activated automatically.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadApplications()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isBn ? 'তালিকা রিফ্রেশ' : 'Refresh'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                filter === tab
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab === 'ALL'
                ? isBn
                  ? `সব (${counts.ALL})`
                  : `All (${counts.ALL})`
                : tab === 'PENDING'
                ? isBn
                  ? `অপেক্ষমাণ (${counts.PENDING})`
                  : `Pending (${counts.PENDING})`
                : tab === 'APPROVED'
                ? isBn
                  ? `অনুমোদিত (${counts.APPROVED})`
                  : `Approved (${counts.APPROVED})`
                : isBn
                ? `বাতিল (${counts.REJECTED})`
                : `Rejected (${counts.REJECTED})`}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isBn ? 'নাম, মোবাইল, NID বা ID খুঁজুন' : 'Search name, mobile, NID or ID'}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Applications List */}
      {loading ? (
        <div className="p-12 rounded-3xl bg-white border border-slate-200 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>{isBn ? 'আবেদনপত্র লোড হচ্ছে...' : 'Loading applications...'}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-3xl bg-white border border-slate-200 text-center space-y-2">
          <UserCheck className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-600">
            {isBn ? 'কোনো আবেদনপত্র পাওয়া যায়নি।' : 'No membership applications found.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wide">
              <tr>
                <th className="py-3 px-4 font-bold">{isBn ? 'আবেদন আইডি' : 'Application ID'}</th>
                <th className="py-3 px-4 font-bold">{isBn ? 'আবেদনকারী' : 'Applicant'}</th>
                <th className="py-3 px-4 font-bold">{isBn ? 'মোবাইল' : 'Mobile'}</th>
                <th className="py-3 px-4 font-bold">{isBn ? 'তারিখ' : 'Date'}</th>
                <th className="py-3 px-4 font-bold">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="py-3 px-4 font-bold text-right">{isBn ? 'পদক্ষেপ' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((app) => (
                <tr key={app.id} className="hover:bg-emerald-50/30 transition-colors">
                  <td className="py-3 px-4 font-mono font-bold text-emerald-900 whitespace-nowrap">
                    {app.id}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-bold text-slate-900">
                      {app.applicantNameBn || app.applicantNameEn || '-'}
                    </div>
                    {app.applicantNameEn && app.applicantNameBn && (
                      <div className="text-[11px] text-slate-500">{app.applicantNameEn}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {app.mobileNumber || '-'}
                  </td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                    {formatDate(app.createdAt)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">{renderStatusBadge(app.status)}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => void openDetails(app)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isBn ? 'পর্যালোচনা' : 'Review'}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Details Modal */}
      {selectedApp && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-emerald-200 max-h-[92vh] flex flex-col overflow-hidden font-bengali">
              {/* Modal Header */}
              <div className="px-5 py-4 bg-gradient-to-r from-[#073f1b] to-[#0f6b2c] text-white flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-base font-extrabold">{selectedApp.id}</h4>
                    {renderStatusBadge(selectedApp.status)}
                  </div>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    {selectedApp.applicantNameBn || selectedApp.applicantNameEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-5 text-xs">
                {/* Personal & Address */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                    <h5 className="font-extrabold text-emerald-900 border-b border-slate-200 pb-1.5 mb-2">
                      {isBn ? 'ব্যক্তিগত তথ্য' : 'Personal Info'}
                    </h5>
                    <p><strong>{isBn ? 'নাম (বাংলা):' : 'Name (BN):'}</strong> {selectedApp.personal?.fullNameBn || '-'}</p>
                    <p><strong>{isBn ? 'নাম (ইংরেজি):' : 'Name (EN):'}</strong> {selectedApp.personal?.fullNameEn || '-'}</p>
                    <p><strong>{isBn ? 'পিতা:' : 'Father:'}</strong> {selectedApp.personal?.fatherName || '-'}</p>
                    <p><strong>{isBn ? 'মাতা:' : 'Mother:'}</strong> {selectedApp.personal?.motherName || '-'}</p>
                    <p><strong>{isBn ? 'জন্ম তারিখ:' : 'DOB:'}</strong> {selectedApp.personal?.dateOfBirth || '-'}</p>
                    <p><strong>{isBn ? 'NID:' : 'NID:'}</strong> <span className="font-mono">{selectedApp.personal?.nidNumber || '-'}</span></p>
                    <p><strong>{isBn ? 'পেশা:' : 'Occupation:'}</strong> {selectedApp.personal?.occupation || '-'}</p>
                    <p><strong>{isBn ? 'শিক্ষা:' : 'Education:'}</strong> {selectedApp.personal?.education || '-'}</p>
                    <p><strong>{isBn ? 'মোবাইল:' : 'Mobile:'}</strong> <span className="font-mono">{selectedApp.personal?.mobileNumber || '-'}</span></p>
                    <p><strong>WhatsApp:</strong> <span className="font-mono">{selectedApp.personal?.whatsappNumber || '-'}</span></p>
                    <p><strong>Email:</strong> {selectedApp.personal?.email || '-'}</p>
                  </div>

                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                      <h5 className="font-extrabold text-emerald-900 border-b border-slate-200 pb-1.5 mb-2">
                        {isBn ? 'ঠিকানা' : 'Address'}
                      </h5>
                      <p><strong>{isBn ? 'বর্তমান:' : 'Present:'}</strong> {selectedApp.address?.presentAddress || '-'}</p>
                      <p><strong>{isBn ? 'স্থায়ী:' : 'Permanent:'}</strong> {selectedApp.address?.permanentAddress || '-'}</p>
                      <p>
                        <strong>{isBn ? 'গ্রাম / ডাকঘর:' : 'Village / PO:'}</strong>{' '}
                        {selectedApp.address?.village || '-'}, {selectedApp.address?.postOffice || '-'}
                      </p>
                      <p>
                        <strong>{isBn ? 'উপজেলা / জেলা:' : 'Upazila / District:'}</strong>{' '}
                        {selectedApp.address?.upazila || '-'}, {selectedApp.address?.district || '-'}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                      <h5 className="font-extrabold text-emerald-900 border-b border-slate-200 pb-1.5 mb-2">
                        {isBn ? 'নমিনি ও ঘোষণা' : 'Nominee & Declaration'}
                      </h5>
                      <p><strong>{isBn ? 'নমিনির নাম:' : 'Nominee:'}</strong> {selectedApp.nominee?.fullName || '-'} ({selectedApp.nominee?.relationship || '-'})</p>
                      <p><strong>{isBn ? 'নমিনির মোবাইল:' : 'Mobile:'}</strong> <span className="font-mono">{selectedApp.nominee?.mobileNumber || '-'}</span></p>
                      <p><strong>{isBn ? 'নমিনির NID:' : 'NID:'}</strong> <span className="font-mono">{selectedApp.nominee?.nidNumber || '-'}</span></p>
                      <p><strong>{isBn ? 'আবেদন ফি:' : 'Fee:'}</strong> ৳{selectedApp.declaration?.membershipFee ?? 0}</p>
                      <p><strong>{isBn ? 'যোগদানের কারণ:' : 'Reason:'}</strong> {selectedApp.declaration?.reasonForJoining || '-'}</p>
                    </div>
                  </div>
                </div>

                {/* Documents Preview */}
                <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                      <FileImage className="w-4 h-4 text-emerald-700" />
                      <span>{isBn ? 'নিরাপদ ডকুমেন্ট প্রিভিউ (শুধুমাত্র অ্যাডমিন)' : 'Private Documents (Admin Only)'}</span>
                    </h5>
                    {loadingDocs && <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {DOC_SLOTS.map((slot) => {
                      const meta = selectedApp.documents?.[slot.key];
                      const url = docUrls[slot.key];
                      return (
                        <div
                          key={slot.key}
                          className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
                        >
                          <div className="h-24 bg-slate-100 flex items-center justify-center relative">
                            {url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomedImg({ url, label: isBn ? slot.labelBn : slot.labelEn })
                                }
                                className="w-full h-full cursor-pointer"
                              >
                                <img
                                  src={url}
                                  alt={slot.labelEn}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 px-2 text-center">
                                {meta?.uploadStatus === 'FAILED'
                                  ? isBn
                                    ? 'আপলোড ব্যর্থ'
                                    : 'Upload failed'
                                  : isBn
                                  ? 'সংযুক্ত নয়'
                                  : 'Not provided'}
                              </span>
                            )}
                          </div>
                          <div className="px-2 py-1.5 text-[10px] font-bold text-slate-700 text-center truncate border-t border-slate-100">
                            {isBn ? slot.labelBn : slot.labelEn}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Review Note & Actions */}
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {isBn
                        ? 'নিরাপত্তার স্বার্থে "অনুমোদন" দিলে কেবল আবেদনের স্ট্যাটাস পরিবর্তিত হবে। নতুন সদস্য অ্যাকাউন্ট তৈরি করতে হলে "সদস্য ব্যবস্থাপনা" মেনু থেকে যাচাই করে যুক্ত করুন।'
                        : 'Approving updates the application status only. Create the active member account manually under Member Management after verification.'}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {isBn ? 'অ্যাডমিন মন্তব্য (Review Note)' : 'Admin Review Note'}
                    </label>
                    <textarea
                      rows={2}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder={
                        isBn
                          ? 'যাচাই সংক্রান্ত মন্তব্য লিখুন...'
                          : 'Add verification remarks...'
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-emerald-600 resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() => void handleUpdateStatus('APPROVED')}
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isBn ? 'অনুমোদন করুন' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() => void handleUpdateStatus('REJECTED')}
                        className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{isBn ? 'বাতিল করুন' : 'Reject'}</span>
                      </button>
                    </div>

                    {confirmDeleteId === selectedApp.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={submittingAction}
                          onClick={() => void handleDelete(selectedApp)}
                          className="px-3 py-2 rounded-xl bg-red-700 text-white font-bold cursor-pointer"
                        >
                          {isBn ? 'নিশ্চিতভাবে মুছুন' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold cursor-pointer"
                        >
                          {isBn ? 'না' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedApp.id)}
                        className="px-3 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isBn ? 'মুছে ফেলুন' : 'Delete'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Lightbox Image Zoom */}
      {zoomedImg && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
            onClick={() => setZoomedImg(null)}
          >
            <div className="max-w-3xl w-full space-y-2" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between text-white text-sm font-bold">
                <span>{zoomedImg.label}</span>
                <button
                  type="button"
                  onClick={() => setZoomedImg(null)}
                  className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={zoomedImg.url}
                alt={zoomedImg.label}
                className="w-full max-h-[80vh] object-contain rounded-2xl bg-black"
              />
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
