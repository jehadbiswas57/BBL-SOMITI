import React from 'react';
import { BookOpen, X, CheckSquare } from 'lucide-react';
import { Language } from '../types';
import { BrandingSettings } from '../types/dashboard';
import {
  DEFAULT_BRANDING,
  DEFAULT_RULES_BN,
  DEFAULT_RULES_EN,
  getActiveBranding,
} from '../data/defaultSettings';
import { ModalPortal } from './common/ModalPortal';

interface RulesModalProps {
  lang: Language;
  branding?: BrandingSettings;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ lang, branding, onClose }) => {
  const isBn = lang === 'bn';
  const active = branding || getActiveBranding();

  const title = isBn
    ? active.rulesTitleBn || DEFAULT_BRANDING.rulesTitleBn
    : active.rulesTitleEn || DEFAULT_BRANDING.rulesTitleEn;
  const subtitle = isBn
    ? active.rulesSubtitleBn || DEFAULT_BRANDING.rulesSubtitleBn
    : active.rulesSubtitleEn || DEFAULT_BRANDING.rulesSubtitleEn;

  const rawList = isBn
    ? active.rulesListBn && active.rulesListBn.length > 0
      ? active.rulesListBn
      : DEFAULT_RULES_BN
    : active.rulesListEn && active.rulesListEn.length > 0
    ? active.rulesListEn
    : DEFAULT_RULES_EN;

  const list = rawList.filter((item) => typeof item === 'string' && item.trim().length > 0);
  const note = isBn
    ? active.rulesNoteBn ?? DEFAULT_BRANDING.rulesNoteBn
    : active.rulesNoteEn ?? DEFAULT_BRANDING.rulesNoteEn;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-fadeIn">
        <div className="relative w-full max-w-xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-2 sm:my-6 max-h-[93dvh] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 bg-emerald-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-xs">
              <BookOpen className="w-5 h-5" />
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

        {/* List of rules */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <ul className="space-y-3">
            {list.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-slate-700 font-bengali leading-relaxed">
                <CheckSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>

          {note && note.trim().length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bengali leading-relaxed whitespace-pre-line">
              {note}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs sm:text-sm transition-colors font-bengali cursor-pointer"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
};
