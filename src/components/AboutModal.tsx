import React from 'react';
import { Info, X, Check, Award } from 'lucide-react';
import { Language } from '../types';
import { BrandingSettings } from '../types/dashboard';
import {
  DEFAULT_ABOUT_PILLARS,
  DEFAULT_BRANDING,
  getActiveBranding,
} from '../data/defaultSettings';
import { ModalPortal } from './common/ModalPortal';

interface AboutModalProps {
  lang: Language;
  branding?: BrandingSettings;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ lang, branding, onClose }) => {
  const isBn = lang === 'bn';
  const active = branding || getActiveBranding();

  const title = isBn
    ? active.aboutTitleBn || DEFAULT_BRANDING.aboutTitleBn
    : active.aboutTitleEn || DEFAULT_BRANDING.aboutTitleEn;
  const subtitle = isBn
    ? active.aboutSubtitleBn || active.banglaName || DEFAULT_BRANDING.aboutSubtitleBn
    : active.aboutSubtitleEn || DEFAULT_BRANDING.aboutSubtitleEn;
  const missionTitle = isBn
    ? active.aboutMissionTitleBn || DEFAULT_BRANDING.aboutMissionTitleBn
    : active.aboutMissionTitleEn || DEFAULT_BRANDING.aboutMissionTitleEn;
  const description = isBn
    ? active.aboutDescriptionBn || DEFAULT_BRANDING.aboutDescriptionBn
    : active.aboutDescriptionEn || DEFAULT_BRANDING.aboutDescriptionEn;
  const pillars =
    Array.isArray(active.aboutPillars) && active.aboutPillars.length > 0
      ? active.aboutPillars
      : DEFAULT_ABOUT_PILLARS;
  const foundingDate = active.establishmentDate || DEFAULT_BRANDING.establishmentDate;
  const jurisdiction = isBn
    ? active.aboutJurisdictionBn || DEFAULT_BRANDING.aboutJurisdictionBn
    : active.aboutJurisdictionEn || DEFAULT_BRANDING.aboutJurisdictionEn;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn">
        <div className="relative w-full max-w-xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-2 sm:my-6 max-h-[93dvh] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 bg-emerald-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-xs">
              <Info className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 font-display">{title}</h3>
              <p className="text-xs text-emerald-900 font-bengali">{subtitle}</p>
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
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 text-slate-700 text-sm font-bengali overflow-y-auto flex-1">
          <div>
            <h4 className="text-base font-bold text-slate-900 mb-1.5 flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-600" />
              <span>{missionTitle}</span>
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {description}
            </p>
          </div>

          {/* Core Pillars */}
          {pillars.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                {isBn ? 'আমাদের মূল স্তম্ভসমূহ' : 'Our Core Pillars'}
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {pillars.map((pillar, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-bold text-slate-900 block text-xs">
                        {isBn ? pillar.titleBn || pillar.titleEn : pillar.titleEn || pillar.titleBn}
                      </span>
                      <span className="text-xs text-slate-500">
                        {isBn ? pillar.descBn || pillar.descEn : pillar.descEn || pillar.descBn}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs pt-1">
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
              <span className="text-blue-900 font-bold block">{isBn ? 'প্রতিষ্ঠা তারিখ:' : 'Founding Date:'}</span>
              <span className="text-slate-600">{foundingDate}</span>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-emerald-950 font-bold block">{isBn ? 'কার্যপরিধি:' : 'Jurisdiction:'}</span>
              <span className="text-slate-600">{jurisdiction}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            {isBn ? 'বুঝেছি' : 'Understood'}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};
