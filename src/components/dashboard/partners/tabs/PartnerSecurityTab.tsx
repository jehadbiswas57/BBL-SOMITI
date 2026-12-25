import React, { useState, useEffect } from 'react';
import { PartnerRecord, PartnerStatus } from '../../../../types/partner';
import { Language } from '../../../../types';
import { partnerService } from '../../../../services/partnerService';
import { cloudSyncService } from '../../../../services/cloudSyncService';
import {
  Key,
  Lock,
  Unlock,
  Shield,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Edit,
  RotateCcw,
  UserCheck,
  X,
  Search,
  Eye,
  EyeOff,
} from 'lucide-react';
import { ModalPortal } from '../../../common/ModalPortal';

interface PartnerSecurityTabProps {
  lang: Language;
  partners: PartnerRecord[];
  onRefresh: () => void;
}

export const PartnerSecurityTab: React.FC<PartnerSecurityTabProps> = ({
  lang,
  partners,
  onRefresh,
}) => {
  const isBn = lang === 'bn';
  const [searchTerm, setSearchTerm] = useState('');

  // Edit User ID Modal
  const [targetPartnerForUserId, setTargetPartnerForUserId] = useState<PartnerRecord | null>(null);
  const [newUserIdInput, setNewUserIdInput] = useState('');
  const [userIdStatus, setUserIdStatus] = useState<'IDLE' | 'AVAILABLE' | 'TAKEN'>('IDLE');

  // Reset Password Modal
  const [targetPartnerForPass, setTargetPartnerForPass] = useState<PartnerRecord | null>(null);
  const [newPlainPassword, setNewPlainPassword] = useState('partner123');
  const [forcePassChange, setForcePassChange] = useState(true);
  const [showPass, setShowPass] = useState(false);

  // Change Partner ID Modal
  const [targetPartnerForId, setTargetPartnerForId] = useState<PartnerRecord | null>(null);
  const [newPartnerIdInput, setNewPartnerIdInput] = useState('');
  const [idChangeReason, setIdChangeReason] = useState('');

  // Status message
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Live uniqueness check for User ID
  useEffect(() => {
    if (!newUserIdInput.trim() || !targetPartnerForUserId) {
      setUserIdStatus('IDLE');
      return;
    }
    const clean = newUserIdInput.trim();
    if (clean.toLowerCase() === (targetPartnerForUserId.loginUserId || '').toLowerCase()) {
      setUserIdStatus('AVAILABLE');
      return;
    }
    const timer = setTimeout(() => {
      const isAvail = partnerService.isLoginUserIdAvailable(clean, targetPartnerForUserId.id);
      setUserIdStatus(isAvail ? 'AVAILABLE' : 'TAKEN');
    }, 250);
    return () => clearTimeout(timer);
  }, [newUserIdInput, targetPartnerForUserId]);

  const filtered = partners.filter((p) => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    return (
      p.id.toLowerCase().includes(q) ||
      p.partnerName.toLowerCase().includes(q) ||
      (p.loginUserId && p.loginUserId.toLowerCase().includes(q)) ||
      p.mobileNumber.includes(q)
    );
  });

  const handleStatusToggle = (partnerId: string, currentStatus: PartnerStatus) => {
    const nextStatus: PartnerStatus =
      currentStatus === 'ACTIVE' ? 'SUSPENDED' : currentStatus === 'SUSPENDED' ? 'INACTIVE' : 'ACTIVE';
    const res = partnerService.updatePartnerStatus(partnerId, nextStatus, 'সমিতি কর্তৃপক্ষ');
    if (res.success) {
      setActionMessage({ type: 'success', text: res.message });
      onRefresh();
      setTimeout(() => setActionMessage(null), 3000);
    }
  };

  const handleToggleForcePassword = (partner: PartnerRecord) => {
    const next = !partner.forcePasswordChange;
    partnerService.adminUpdatePartnerCredentials({
      partnerId: partner.id,
      forcePasswordChange: next,
      actor: 'সমিতি কর্তৃপক্ষ',
    }).then((res) => {
      if (res.success) {
        setActionMessage({ type: 'success', text: res.message });
        onRefresh();
        setTimeout(() => setActionMessage(null), 3000);
      }
    });
  };

  const handleSaveUserId = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPartnerForUserId || !newUserIdInput.trim()) return;

    const res = await partnerService.adminUpdatePartnerCredentials({
      partnerId: targetPartnerForUserId.id,
      newLoginUserId: newUserIdInput.trim(),
      actor: 'সমিতি কর্তৃপক্ষ',
    });

    if (res.success) {
      setActionMessage({
        type: res.cloudSynced === false ? 'error' : 'success',
        text: res.message,
      });
      setTargetPartnerForUserId(null);
      onRefresh();
      setTimeout(() => setActionMessage(null), res.cloudSynced === false ? 8000 : 4000);
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  const handleSaveResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPartnerForPass || !newPlainPassword.trim()) return;

    const res = await partnerService.adminUpdatePartnerCredentials({
      partnerId: targetPartnerForPass.id,
      newPlainPassword: newPlainPassword.trim(),
      forcePasswordChange: forcePassChange,
      actor: 'সমিতি কর্তৃপক্ষ',
    });

    if (res.success) {
      setActionMessage({
        type: res.cloudSynced === false ? 'error' : 'success',
        text: res.message,
      });
      setTargetPartnerForPass(null);
      onRefresh();
      setTimeout(() => setActionMessage(null), res.cloudSynced === false ? 8000 : 4000);
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  const handleSaveChangePartnerId = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetPartnerForId || !newPartnerIdInput.trim()) return;

    const res = partnerService.updatePartnerId(
      targetPartnerForId.id,
      newPartnerIdInput.trim(),
      'সমিতি কর্তৃপক্ষ',
      idChangeReason || 'অফিস কর্তৃক আইডি সংশোধন'
    );

    if (res.success) {
      setActionMessage({ type: 'success', text: res.message });
      setTargetPartnerForId(null);
      onRefresh();
      setTimeout(() => setActionMessage(null), 4000);
    } else {
      setActionMessage({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="space-y-5 font-bengali">
      {/* Top Banner */}
      <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-amber-700 font-bold uppercase tracking-wider block">
            CREDENTIALS & SECURITY MANAGEMENT
          </span>
          <h3 className="text-lg font-black text-slate-900 mt-0.5">
            পার্টনার লগইন আইডি ও সিকিউরিটি নিয়ন্ত্রণ
          </h3>
          <p className="text-xs text-slate-500 font-sans mt-0.5">
            ইউজার আইডি পরিবর্তন, হ্যাশড পাসওয়ার্ড রিসেট, পাসওয়ার্ড বাধ্যতামূলক পরিবর্তন ও অ্যাকাউন্ট স্থগিতকরণ।
          </p>
        </div>

        <div className="flex items-center gap-2 max-w-xs w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 font-sans">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="পার্টনার আইডি বা নাম খুঁজুন..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
      </div>

      {partners.some((p) => p.hasLoginAccount !== false && !p.portalUid) && (
        <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50/95 text-amber-950 text-xs flex items-start gap-2.5 shadow-2xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5 font-sans">
            <span className="font-bold font-bengali block">
              কিছু পার্টনারের অন্য মোবাইলে লগইন এখনো ক্লাউডে সিঙ্ক হয়নি (&ldquo;সিঙ্ক বাকি&rdquo;)
            </span>
            <p className="text-amber-900 leading-relaxed">
              অফিসের <strong>Google ক্লাউড সিঙ্ক</strong> যুক্ত অবস্থায় নিচের তালিকায় হলুদ &ldquo;সিঙ্ক বাকি&rdquo; ব্যাজে ক্লিক করে ওই পার্টনারের বর্তমান বা নতুন পাসওয়ার্ড একবার সেভ করে দিন — সাথে সাথেই যেকোনো মোবাইল থেকে লগইন সচল হয়ে যাবে।
            </p>
          </div>
        </div>
      )}

      {actionMessage && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 font-sans ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          {actionMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* Partners Security Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs font-sans">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
              <tr>
                <th className="p-3.5 font-bold">পার্টনার আইডি</th>
                <th className="p-3.5 font-bold font-bengali">অংশীদার</th>
                <th className="p-3.5 font-bold">লগইন ইউজার আইডি</th>
                <th className="p-3.5 font-bold font-bengali">পাসওয়ার্ড স্ট্যাটাস</th>
                <th className="p-3.5 font-bold font-bengali">পাসওয়ার্ড পরিবর্তন বাধ্যতামূলক</th>
                <th className="p-3.5 font-bold font-bengali">একাউন্ট স্ট্যাটাস</th>
                <th className="p-3.5 font-bold text-right font-bengali">নিরাপত্তা অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="p-3.5 font-mono">
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-blue-700">{p.id}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetPartnerForId(p);
                          setNewPartnerIdInput(p.id);
                          setIdChangeReason('');
                        }}
                        className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer"
                        title="পার্টনার আইডি সংশোধন করুন"
                      >
                        <Edit className="w-3 h-3" />
                      </button>
                    </div>
                    {p.previousIds && p.previousIds.length > 0 && (
                      <span className="text-xs text-amber-600 font-mono block">
                        সাবেক: {p.previousIds[0].oldId}
                      </span>
                    )}
                  </td>

                  <td className="p-3.5">
                    <span className="font-bold text-slate-900 block font-bengali">{p.partnerName}</span>
                    <span className="text-xs text-slate-400 font-mono">{p.mobileNumber}</span>
                  </td>

                  <td className="p-3.5 font-mono">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-800">{p.loginUserId || '—'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetPartnerForUserId(p);
                          setNewUserIdInput(p.loginUserId || '');
                        }}
                        className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer"
                        title="লগইন ইউজার আইডি পরিবর্তন করুন"
                      >
                        <Edit className="w-3 h-3" />
                      </button>
                    </div>
                  </td>

                  <td className="p-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-mono font-bold flex items-center gap-1">
                        <Lock className="w-3 h-3" /> SHA-256 সুরক্ষিত
                      </span>
                      {p.portalUid ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                          সব মোবাইলে সচল
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setTargetPartnerForPass(p);
                            setNewPlainPassword('');
                            setForcePassChange(false);
                          }}
                          title="অন্য মোবাইলে লগইনের জন্য ক্লিক করে পাসওয়ার্ড সেভ করুন"
                          className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <AlertTriangle className="w-3 h-3 text-amber-600" />
                          <span>সিঙ্ক বাকি</span>
                        </button>
                      )}
                    </div>
                  </td>

                  <td className="p-3.5">
                    <button
                      type="button"
                      onClick={() => handleToggleForcePassword(p)}
                      className={`px-2.5 py-1 rounded-full text-xs font-bold cursor-pointer transition-all ${
                        p.forcePasswordChange
                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {p.forcePasswordChange ? '✓ বাধ্যতামূলক সক্রিয়' : 'নিষ্ক্রিয়'}
                    </button>
                  </td>

                  <td className="p-3.5">
                    <button
                      type="button"
                      onClick={() => handleStatusToggle(p.id, p.status)}
                      className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold border cursor-pointer hover:opacity-80 transition-all ${
                        p.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : p.status === 'SUSPENDED'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {p.status}
                    </button>
                  </td>

                  <td className="p-3.5 text-right font-bengali">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetPartnerForPass(p);
                        setNewPlainPassword('partner123');
                        setForcePassChange(true);
                      }}
                      className="px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>পাসওয়ার্ড রিসেট</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: Edit Login User ID */}
      {targetPartnerForUserId && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="font-extrabold text-sm sm:text-base text-slate-900">লগইন ইউজার আইডি পরিবর্তন</h4>
                <p className="text-xs text-slate-500 font-sans">পার্টনার: {targetPartnerForUserId.partnerName} ({targetPartnerForUserId.id})</p>
              </div>
              <button
                type="button"
                onClick={() => setTargetPartnerForUserId(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUserId} className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">নতুন ইউজার আইডি (Login User ID) *</label>
                  {userIdStatus === 'AVAILABLE' && (
                    <span className="text-xs text-emerald-600 font-bold font-mono">✓ ফাঁকা আছে (Available)</span>
                  )}
                  {userIdStatus === 'TAKEN' && (
                    <span className="text-xs text-rose-600 font-bold font-mono">⚠️ ব্যবহৃত হচ্ছে (Taken)</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={newUserIdInput}
                  onChange={(e) => setNewUserIdInput(e.target.value)}
                  placeholder="যেমন: ptr_bbl1005"
                  className={`w-full p-2.5 bg-slate-50 border rounded-xl font-mono text-xs font-bold ${
                    userIdStatus === 'AVAILABLE'
                      ? 'border-emerald-400 ring-2 ring-emerald-100'
                      : userIdStatus === 'TAKEN'
                      ? 'border-rose-400 ring-2 ring-rose-100'
                      : 'border-slate-300'
                  }`}
                />
              </div>

              <p className="text-xs text-slate-500 font-sans">
                * ইউজার আইডি পরিবর্তন সাথে সাথে সংরক্ষিত হবে এবং পার্টনার এই নতুন আইডি দিয়ে লগইন করতে পারবেন।
              </p>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTargetPartnerForUserId(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={userIdStatus === 'TAKEN'}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  আইডি সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 2: Reset Password */}
      {targetPartnerForPass && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="font-extrabold text-sm sm:text-base text-slate-900">পার্টনার পাসওয়ার্ড রিসেট</h4>
                <p className="text-xs text-slate-500 font-sans">{targetPartnerForPass.partnerName} ({targetPartnerForPass.id})</p>
              </div>
              <button
                type="button"
                onClick={() => setTargetPartnerForPass(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveResetPassword} className="space-y-3 text-xs">
              {!cloudSyncService.getState().isCloudAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    পার্টনারের নিজের মোবাইল থেকে লগইন চালু করতে অফিসের <strong>Google ক্লাউড সিঙ্ক</strong> যুক্ত রেখে পাসওয়ার্ড সেভ করুন।
                  </span>
                </div>
              )}

              {!targetPartnerForPass.portalUid && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    এই পার্টনার অ্যাকাউন্টটি এখনো অন্য মোবাইলে লগইনের জন্য ক্লাউডে সিঙ্ক হয়নি। নিচে বর্তমান বা নতুন পাসওয়ার্ড লিখে রিসেট/সেভ করলেই সব মোবাইলে লগইন চালু হবে।
                  </span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *</label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={newPlainPassword}
                    onChange={(e) => setNewPlainPassword(e.target.value)}
                    placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড লিখুন"
                    className="w-full p-2.5 pr-9 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 flex items-center justify-between">
                <div>
                  <span className="font-bold text-amber-900 block text-xs">পরবর্তী লগইনে পাসওয়ার্ড পরিবর্তন বাধ্যবাধকতা</span>
                  <span className="text-xs text-amber-700">পার্টনার লগইন করার পর নতুন পাসওয়ার্ড সেট করতে বাধ্য হবেন</span>
                </div>
                <input
                  type="checkbox"
                  checked={forcePassChange}
                  onChange={(e) => setForcePassChange(e.target.checked)}
                  className="w-4 h-4 text-amber-600 rounded cursor-pointer"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTargetPartnerForPass(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  পাসওয়ার্ড রিসেট করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL 3: Change Partner ID */}
      {targetPartnerForId && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-4 sm:p-6 shadow-2xl border border-slate-200 space-y-4 font-bengali max-h-[93dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h4 className="font-extrabold text-sm sm:text-base text-slate-900">পার্টনার আইডি পরিবর্তন</h4>
                <p className="text-xs text-slate-500 font-sans">বর্তমান আইডি: {targetPartnerForId.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setTargetPartnerForId(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveChangePartnerId} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">নতুন পার্টনার আইডি (যেমন: BBL1008) *</label>
                <input
                  type="text"
                  required
                  value={newPartnerIdInput}
                  onChange={(e) => setNewPartnerIdInput(e.target.value.toUpperCase())}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs font-bold uppercase"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">আইডি পরিবর্তনের দাপ্তরিক কারণ *</label>
                <input
                  type="text"
                  required
                  value={idChangeReason}
                  onChange={(e) => setIdChangeReason(e.target.value)}
                  placeholder="যেমন: টাইপিং ভুল সংশোধন অথবা রেজিস্ট্রেশন কোড সমন্বয়"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                />
              </div>

              <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-xs text-blue-900 space-y-1">
                <span className="font-bold block">✓ স্বয়ংক্রিয় ক্যাসকেড আপডেট:</span>
                <p>আইডি পরিবর্তনের সাথে সাথে সকল যুক্ত বিনিয়োগ, খতিয়ান ও আবেদন রেকর্ড স্বয়ংক্রিয়ভাবে নতুন আইডিতে স্থানান্তরিত হবে এবং অতীত আইডি লগে থাকবে।</p>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setTargetPartnerForId(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  আইডি স্থানান্তর করুন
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
