import React, { useState } from 'react';
import { PartnerRecord, CustomDesignationItem } from '../../../../types/partner';
import { Language } from '../../../../types';
import { partnerService } from '../../../../services/partnerService';
import {
  Briefcase,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  Trash2,
  History,
  Shield,
  Layers,
  UserCheck,
  X,
} from 'lucide-react';
import { ModalPortal } from '../../../common/ModalPortal';
import { sanitizeAuthorityLabel } from '../../../../utils/authorityLabel';

interface PartnerDesignationsTabProps {
  lang: Language;
  partners: PartnerRecord[];
  onRefresh: () => void;
}

export const PartnerDesignationsTab: React.FC<PartnerDesignationsTabProps> = ({
  lang,
  partners,
  onRefresh,
}) => {
  const isBn = lang === 'bn';
  const designations = partnerService.getAllDesignations();

  // Create Designation Form Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [titleBn, setTitleBn] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [desc, setDesc] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [bannerFeedback, setBannerFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteDesigId, setConfirmDeleteDesigId] = useState<string | null>(null);

  // Assign Designation Form
  const [assignPartnerId, setAssignPartnerId] = useState<string>(partners[0]?.id || '');
  const [assignDesigTitle, setAssignDesigTitle] = useState<string>(designations[0]?.titleBn || 'সাধারণ অংশীদার');
  const [assignReason, setAssignReason] = useState<string>('');

  const handleCreateDesignation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleBn.trim() || !titleEn.trim()) {
      setMessage({ type: 'error', text: 'পদবীর বাংলা ও ইংরেজি উভয় নাম প্রদান করুন।' });
      return;
    }

    const res = partnerService.createDesignation({
      titleBn: titleBn.trim(),
      titleEn: titleEn.trim(),
      description: desc.trim(),
      actor: 'সমিতি কর্তৃপক্ষ',
    });

    if (res.success) {
      setMessage({ type: 'success', text: res.message });
      setTitleBn('');
      setTitleEn('');
      setDesc('');
      onRefresh();
      setTimeout(() => {
        setShowAddModal(false);
        setMessage(null);
      }, 1500);
    } else {
      setMessage({ type: 'error', text: res.message });
    }
  };

  const handleDeleteDesignation = (id: string) => {
    setConfirmDeleteDesigId(id);
  };

  const confirmDeleteDesignation = () => {
    if (!confirmDeleteDesigId) return;
    const res = partnerService.deleteDesignation(confirmDeleteDesigId, 'সমিতি কর্তৃপক্ষ');
    setConfirmDeleteDesigId(null);
    if (res.success) {
      setBannerFeedback({ type: 'success', text: res.message || 'পদবী সফলভাবে মুছে ফেলা হয়েছে।' });
      onRefresh();
    } else {
      setBannerFeedback({ type: 'error', text: res.message });
    }
    setTimeout(() => setBannerFeedback(null), 4000);
  };

  const handleAssignDesignation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignPartnerId) {
      setBannerFeedback({ type: 'error', text: 'অনুগ্রহ করে একজন পার্টনার নির্বাচন করুন।' });
      return;
    }

    const res = partnerService.assignPartnerDesignation(
      assignPartnerId,
      assignDesigTitle,
      'সমিতি কর্তৃপক্ষ',
      assignReason || 'দাপ্তরিক পদবী সমন্বয়'
    );

    setBannerFeedback({ type: res.success ? 'success' : 'error', text: res.message });
    setTimeout(() => setBannerFeedback(null), 4000);
    if (res.success) {
      setAssignReason('');
      onRefresh();
    }
  };

  // Collect all designation change logs across all partners
  const designationLogs = partners.flatMap((p) =>
    (p.profileAuditLogs || [])
      .filter((log) => log.field === 'designation')
      .map((log) => ({
        ...log,
        partnerId: p.id,
        partnerName: p.partnerName,
      }))
  );

  return (
    <div className="space-y-5 font-bengali">
      {bannerFeedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold border flex items-center justify-between ${
            bannerFeedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          <span>{bannerFeedback.text}</span>
          <button type="button" onClick={() => setBannerFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {confirmDeleteDesigId && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-bold text-rose-950">আপনি কি নিশ্চিতভাবে এই কাস্টম পদবীটি মুছে ফেলতে চান?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteDesigId(null)}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="button"
              onClick={confirmDeleteDesignation}
              className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
            >
              হ্যাঁ, মুছে ফেলুন
            </button>
          </div>
        </div>
      )}

      {/* Top Banner */}
      <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-purple-700 font-bold uppercase tracking-wider block">
            ROLES & DESIGNATIONS GOVERNANCE
          </span>
          <h3 className="text-lg font-black text-slate-900 mt-0.5">
            অংশীদার পদবী ও দাপ্তরিক ভূমিকা ব্যবস্থাপনা
          </h3>
          <p className="text-xs text-slate-500 font-sans mt-0.5">
            সিস্টেম ডিফল্ট পদবী এবং কাস্টম পদবী তৈরি, পরিবর্তন ও পার্টনারকে পদবী অর্পণের পূর্ণাঙ্গ খতিয়ান।
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>+ নতুন কাস্টম পদবী তৈরি করুন</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left 2 Columns: Designations Catalog */}
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-700" />
              <h4 className="font-bold text-sm text-slate-900">
                স্বীকৃত পদবী তালিকা (Designation Directory - {designations.length} টি)
              </h4>
            </div>
            <span className="text-xs font-mono text-slate-400">
              ডিফল্ট: {designations.filter((d) => d.isSystem).length} | কাস্টম:{' '}
              {designations.filter((d) => !d.isSystem).length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-sans">
            {designations.map((d) => (
              <div
                key={d.id}
                className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-2 hover:border-purple-300 transition-colors"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-xs text-slate-900 font-bengali block truncate">
                      {d.titleBn}
                    </span>
                    {d.isSystem ? (
                      <span className="px-1.5 py-0.2 bg-purple-100 text-purple-800 text-xs font-mono font-bold rounded">
                        SYSTEM
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 text-xs font-mono font-bold rounded">
                        CUSTOM
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-500 font-mono block truncate">{d.titleEn}</span>
                  {d.description && (
                    <p className="text-xs text-slate-400 font-bengali line-clamp-1">{d.description}</p>
                  )}
                </div>

                {!d.isSystem && (
                  <button
                    type="button"
                    onClick={() => handleDeleteDesignation(d.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-white cursor-pointer transition-colors"
                    title="পদবী মুছুন"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Assign Designation to Partner Form */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="border-b border-slate-100 pb-2">
            <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-blue-600" />
              <span>অংশীদারকে পদবী অর্পণ</span>
            </h4>
            <p className="text-xs text-slate-500">পদবী পরিবর্তন স্বয়ংক্রিয় অডিট ট্রেইলে যুক্ত হবে।</p>
          </div>

          <form onSubmit={handleAssignDesignation} className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">অংশীদার নির্বাচন করুন *</label>
              <select
                value={assignPartnerId}
                onChange={(e) => setAssignPartnerId(e.target.value)}
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold font-sans"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {p.partnerName} (বর্তমান: {p.designation})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">নতুন পদবী নির্ধারণ করুন *</label>
              <select
                value={assignDesigTitle}
                onChange={(e) => setAssignDesigTitle(e.target.value)}
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-bold font-sans"
              >
                {designations.map((d) => (
                  <option key={d.id} value={d.titleBn}>
                    {d.titleBn} ({d.titleEn})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">পদবী পরিবর্তনের কারণ *</label>
              <input
                type="text"
                required
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="যেমন: সাধারণ সভা ২০২৬-এর সিদ্ধান্ত অনুসারে"
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl font-sans text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer shadow-md transition-all mt-2"
            >
              পদবী পরিবর্তন ও নিশ্চিত করুন
            </button>
          </form>
        </div>
      </div>

      {/* Designation Change Audit Logs Table */}
      <div className="p-5 bg-white rounded-3xl border border-slate-200 shadow-2xs space-y-3 font-sans">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 font-bengali">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-purple-700" />
            <h4 className="font-bold text-sm text-slate-900">
              পদবী পরিবর্তনের ইতিহাস ও অডিট ট্রেইল ({designationLogs.length})
            </h4>
          </div>
        </div>

        {designationLogs.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4 font-bengali">
            এখনো কোনো পদবী পরিবর্তনের দাপ্তরিক অডিট লগ তৈরি হয়নি।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
                <tr>
                  <th className="p-2.5">তারিখ</th>
                  <th className="p-2.5 font-bengali">পার্টনার</th>
                  <th className="p-2.5 font-bengali">পূর্বের পদবী</th>
                  <th className="p-2.5 font-bengali">নতুন পদবী</th>
                  <th className="p-2.5 font-bengali">সংশোধনের কারণ</th>
                  <th className="p-2.5 font-bengali">কর্মকর্তা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {designationLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="p-2.5 font-mono text-slate-500">
                      {log.timestamp ? new Date(log.timestamp).toLocaleDateString() : '—'}
                    </td>
                    <td className="p-2.5 font-bold font-bengali">
                      {log.partnerName} ({log.partnerId})
                    </td>
                    <td className="p-2.5 text-slate-500 font-bengali">{String(log.oldValue || '—')}</td>
                    <td className="p-2.5 text-purple-800 font-bold font-bengali">{String(log.newValue || '—')}</td>
                    <td className="p-2.5 text-slate-700 font-bengali">{sanitizeAuthorityLabel(log.reason, 'অফিস কর্তৃক পরিবর্তন')}</td>
                    <td className="p-2.5 font-mono text-blue-700">{sanitizeAuthorityLabel(log.adminId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Create Custom Designation */}
      {showAddModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="font-extrabold text-sm sm:text-base text-slate-900">নতুন কাস্টম পদবী তৈরি করুন</h4>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {message && (
              <div
                className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  message.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {message.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            <form onSubmit={handleCreateDesignation} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">পদবীর নাম (বাংলায়) *</label>
                <input
                  type="text"
                  required
                  value={titleBn}
                  onChange={(e) => setTitleBn(e.target.value)}
                  placeholder="যেমন: সম্মানীয় উপদেষ্টা অংশীদার"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">পদবীর নাম (ইংরেজিতে) *</label>
                <input
                  type="text"
                  required
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="e.g. Honorary Advisory Partner"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">দায়িত্ব বা বিবরণ (ঐচ্ছিক)</label>
                <textarea
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  rows={2}
                  placeholder="পদবীর দায়িত্ব ও কার্যপরিধি..."
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  পদবী সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
