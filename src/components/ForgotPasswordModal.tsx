import React, { useState } from 'react';
import { KeyRound, X, CheckCircle2, ArrowRight, Phone, User, MessageCircle } from 'lucide-react';
import { Language } from '../types';
import { BrandingSettings } from '../types/dashboard';
import { getActiveBranding } from '../data/defaultSettings';
import { broadcastNotificationEvent } from '../utils/notificationSound';
import { ModalPortal } from './common/ModalPortal';

interface ForgotPasswordModalProps {
  lang: Language;
  branding?: BrandingSettings;
  onClose: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({
  lang,
  branding,
  onClose,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [userId, setUserId] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [error, setError] = useState('');

  const isBn = lang === 'bn';
  const activeBranding = branding || getActiveBranding();
  const orgNameEn = activeBranding.englishName || 'BBL SOMITI';
  const whatsappDigits = (activeBranding.whatsappNumber || '').replace(/\D/g, '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = userId.trim();
    const cleanMobile = mobileNumber.trim();

    if (!cleanId && !cleanMobile) {
      setError(isBn ? 'ইউজার আইডি অথবা মোবাইল নম্বর দিন।' : 'Please enter your User ID or mobile number.');
      return;
    }

    if (cleanMobile && cleanMobile.replace(/\D/g, '').length < 10) {
      setError(isBn ? 'সঠিক মোবাইল নম্বর দিন।' : 'Please enter a valid mobile number.');
      return;
    }

    setError('');

    broadcastNotificationEvent({
      id: `PWD-REQ-${Date.now()}`,
      kind: 'MEMBER_REQUEST',
      title: isBn ? 'পাসওয়ার্ড রিসেট আবেদন' : 'Password Reset Request',
      message: [cleanId && `আইডি: ${cleanId}`, cleanMobile && `নম্বর: ${cleanMobile}`]
        .filter(Boolean)
        .join(' • '),
      audience: 'STAFF',
      priority: 'HIGH',
    });

    setStep(2);
  };

  const whatsappResetUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
        `আসসালামু আলাইকুম, ${orgNameEn} পাসওয়ার্ড রিসেট অনুরোধ\n${
          userId.trim() ? `ইউজার আইডি: ${userId.trim()}\n` : ''
        }${mobileNumber.trim() ? `মোবাইল: ${mobileNumber.trim()}` : ''}`
      )}`
    : null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
        <div className="relative w-full max-w-sm bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden max-h-[93dvh] overflow-y-auto">
        {/* Compact Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <h3 className="text-base font-bold text-slate-900 font-display">
              {isBn ? 'পাসওয়ার্ড পুনরুদ্ধার' : 'Password Recovery'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5">
          {error && (
            <div className="mb-3 p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium border border-rose-200 font-bengali">
              {error}
            </div>
          )}

          {step === 1 && (
            <form onSubmit={handleSubmit} className="space-y-3.5 font-bengali">
              <p className="text-xs text-slate-500 leading-relaxed">
                {isBn
                  ? 'আপনার ইউজার আইডি ও নিবন্ধিত মোবাইল নম্বর দিয়ে অফিসে পাসওয়ার্ড রিসেটের অনুরোধ পাঠান।'
                  : 'Submit your User ID and registered mobile number to request a password reset from the office.'}
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'ইউজার আইডি' : 'User ID'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder={isBn ? 'আপনার ইউজার আইডি' : 'Enter User ID'}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isBn ? 'মোবাইল নম্বর' : 'Mobile Number'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition-all cursor-pointer"
              >
                <span>{isBn ? 'অনুরোধ প্রস্তুত করুন' : 'Submit Request'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {step === 2 && (
            <div className="text-center py-3 space-y-3 font-bengali">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">
                {isBn ? 'অনুরোধ নথিভুক্ত হয়েছে' : 'Request Recorded'}
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isBn
                  ? `অন্য ডিভাইস থেকে দ্রুত সহায়তা পেতে সরাসরি ${orgNameEn} অফিসে WhatsApp অথবা হটলাইনে যোগাযোগ করুন:`
                  : `For fast assistance from another device, message the ${orgNameEn} office on WhatsApp or call the helpline:`}
              </p>

              {activeBranding.phone && (
                <div className="py-2 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-800">
                  {activeBranding.phone}
                </div>
              )}

              {whatsappResetUrl && (
                <a
                  href={whatsappResetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1FB857] text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{isBn ? 'WhatsApp-এ রিসেট অনুরোধ পাঠান' : 'Send via WhatsApp'}</span>
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                {isBn ? 'ঠিক আছে' : 'OK'}
              </button>
            </div>
          )}
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};
