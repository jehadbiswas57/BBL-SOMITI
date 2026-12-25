import React from 'react';
import { PhoneCall, X, MapPin, Mail, Clock, Headphones } from 'lucide-react';
import { Language } from '../types';
import { BrandingSettings } from '../types/dashboard';
import { DEFAULT_BRANDING, getActiveBranding } from '../data/defaultSettings';
import { ModalPortal } from './common/ModalPortal';

interface ContactModalProps {
  lang: Language;
  branding?: BrandingSettings;
  onClose: () => void;
}

export const ContactModal: React.FC<ContactModalProps> = ({ lang, branding, onClose }) => {
  const isBn = lang === 'bn';
  const active = branding || getActiveBranding();
  const orgName = active.englishName || DEFAULT_BRANDING.englishName;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn">
        <div className="relative w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-2 sm:my-6 max-h-[93dvh] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 bg-emerald-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-xs">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                {isBn ? 'যোগাযোগ ও হেল্পডেস্ক' : 'Contact & Helpdesk'}
              </h3>
              <p className="text-xs text-emerald-900 font-bengali">
                {isBn ? `${orgName} কেন্দ্রীয় সহায়তা কেন্দ্র` : `${orgName} Central Support Center`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 space-y-3.5 text-slate-700 font-bengali overflow-y-auto flex-1">
          {/* Head Office */}
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <MapPin className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-slate-900 block">
                {isBn ? 'প্রধান কার্যালয়:' : 'Head Office:'}
              </span>
              <p className="text-slate-600 text-xs mt-0.5">
                {active.address || DEFAULT_BRANDING.address}
              </p>
            </div>
          </div>

          {/* Hotline */}
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <Headphones className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-slate-900 block">
                {isBn ? 'কেন্দ্রীয় হটলাইন ও হোয়াটসঅ্যাপ:' : 'Central Hotline & WhatsApp:'}
              </span>
              <p className="text-slate-700 font-mono font-semibold text-xs mt-0.5">
                {active.phone || DEFAULT_BRANDING.phone}
                {active.whatsappNumber ? ` / WhatsApp: ${active.whatsappNumber}` : ''}
              </p>
            </div>
          </div>

          {/* Email */}
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <Mail className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-slate-900 block">
                {isBn ? 'ইমেইল যোগাযোগ:' : 'Official Email:'}
              </span>
              <p className="text-slate-700 font-mono text-xs mt-0.5">
                {active.email || DEFAULT_BRANDING.email}
              </p>
            </div>
          </div>

          {/* Hours */}
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <Clock className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-slate-900 block">
                {isBn ? 'সেবা সময়সূচি:' : 'Service Hours:'}
              </span>
              <p className="text-slate-600 text-xs mt-0.5">
                {isBn
                  ? 'শনিবার থেকে বৃহস্পতিবার: সকাল ৯:০০ টা থেকে বিকাল ৫:০০ টা (শুক্রবার বন্ধ)'
                  : 'Saturday to Thursday: 9:00 AM – 5:00 PM (Friday Closed)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            {isBn ? 'ঠিক আছে' : 'OK'}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};
