import React, { useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { Download, Maximize2, X, Loader2, Sparkles } from 'lucide-react';
import { getActiveBranding, sanitizeSomitiName } from '../../data/defaultSettings';
import { BrandingSettings } from '../../types/dashboard';
import { SomitiNotice } from '../../services/noticeService';
import { sanitizeAuthorityLabel } from '../../utils/authorityLabel';
import { Language } from '../../types';
import { ModalPortal } from './ModalPortal';

export interface BrandedNoticeCardProps {
  notice: Pick<
    SomitiNotice,
    | 'id'
    | 'title'
    | 'content'
    | 'priority'
    | 'publishedDate'
    | 'cardHeading'
    | 'closingLine'
    | 'authorityLabel'
    | 'targetRecipientIds'
  >;
  branding?: BrandingSettings;
  recipientBadgeText?: string;
  compact?: boolean;
  showActions?: boolean;
  lang?: Language;
}

export const BrandedNoticeCard: React.FC<BrandedNoticeCardProps> = ({
  notice,
  branding,
  recipientBadgeText,
  compact = false,
  showActions = true,
  lang = 'bn',
}) => {
  const isBn = lang === 'bn';
  const activeBranding = branding || getActiveBranding();
  const somitiEn = (activeBranding.englishName || 'BBL SOMITI').trim();
  const somitiBn = sanitizeSomitiName(activeBranding.banglaName);
  const logoSrc = activeBranding.logoUrl || '/bbl-logo.png';

  const posterRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [showFullscreen, setShowFullscreen] = useState(false);

  const resolvedHeading =
    (notice.cardHeading || '').trim() ||
    (notice.priority === 'URGENT'
      ? isBn ? 'জরুরি বিজ্ঞপ্তি' : 'Urgent Notice'
      : isBn ? 'বিশেষ বিজ্ঞপ্তি' : 'Special Notice');
  const resolvedClosing = (notice.closingLine || '').trim() || (isBn ? 'ধন্যবাদান্তে,' : 'Sincerely,');
  const resolvedAuthority = sanitizeAuthorityLabel(
    (notice.authorityLabel || '').trim(),
    isBn ? `${somitiEn} কর্তৃপক্ষ` : `${somitiEn} Authority`,
    lang
  );

  const showSubtitle =
    Boolean(notice.title?.trim()) &&
    notice.title.trim() !== resolvedHeading.trim();

  const handleDownloadPng = async () => {
    if (!posterRef.current || downloading) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(posterRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#9BAAB0',
        logging: false,
      });
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${somitiEn.replace(/\s+/g, '_')}_Notice_${notice.id || Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.warn('Notice PNG export error:', err);
    } finally {
      setDownloading(false);
    }
  };

  const renderPoster = (isModal = false) => (
    <div
      ref={isModal ? undefined : posterRef}
      className={`bg-[#9BAAB0] ${
        isModal
          ? 'p-5 sm:p-7'
          : compact
          ? 'p-3 sm:p-4'
          : 'p-4 sm:p-6'
      } shadow-md select-text`}
    >
      <div className="bg-[#054A3E] text-white shadow-[0_14px_34px_rgba(3,30,52,0.28)] overflow-hidden relative flex flex-col justify-between">
        {/* Upper Deep Emerald Canvas */}
        <div
          className={`${
            isModal
              ? 'px-6 sm:px-9 pt-7 sm:pt-9 pb-5'
              : compact
              ? 'px-4 sm:px-6 pt-5 pb-3'
              : 'px-5 sm:px-8 pt-6 sm:pt-8 pb-4'
          }`}
        >
          {/* Centered Mint Underlined Header */}
          <div className="text-center">
            <h3
              className={`inline-block font-bengali font-extrabold text-[#44F2C2] border-b-[2.5px] border-[#44F2C2] pb-1 tracking-tight ${
                isModal
                  ? 'text-2xl sm:text-3xl'
                  : compact
                  ? 'text-xl sm:text-2xl'
                  : 'text-2xl sm:text-[26px]'
              }`}
            >
              {resolvedHeading}
            </h3>
            {showSubtitle && (
              <p
                className={`mt-2.5 font-bengali font-bold text-[#B8F8E3] ${
                  isModal ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
                }`}
              >
                {notice.title}
              </p>
            )}
          </div>

          {/* Optional Targeted Recipient Indicator */}
          {recipientBadgeText && (
            <div className="mt-3.5 px-3 py-1.5 rounded-lg bg-white/10 border-l-4 border-[#44F2C2] text-left">
              <span className="text-[11px] sm:text-xs font-bold text-[#B8F8E3] font-bengali">
                {recipientBadgeText}
              </span>
            </div>
          )}

          {/* Main Notice Body */}
          <div
            className={`mt-4 sm:mt-5 text-white/95 font-bengali whitespace-pre-line text-left ${
              isModal
                ? 'text-sm sm:text-base leading-[1.82]'
                : compact
                ? 'text-xs sm:text-[13.5px] leading-[1.72]'
                : 'text-xs sm:text-[14.5px] leading-[1.76]'
            }`}
          >
            {notice.content || (isBn ? 'নোটিশের বার্তা এখানে প্রদর্শিত হবে...' : 'Notice message will appear here...')}
          </div>

          {/* Closing Signature Block (Bottom-Left) */}
          <div
            className={`text-left ${isBn ? 'font-bengali' : ''} ${
              isModal ? 'mt-7 mb-2' : compact ? 'mt-5 mb-1' : 'mt-6 mb-1.5'
            }`}
          >
            <p className="text-xs sm:text-sm text-slate-100 font-medium">
              {resolvedClosing}
            </p>
            <p
              className={`font-extrabold text-white mt-0.5 ${
                isModal ? 'text-base sm:text-lg' : 'text-sm sm:text-base'
              }`}
            >
              {resolvedAuthority}
            </p>
          </div>
        </div>

        {/* Sweeping Sky-Blue Wave + Deep Navy Footer + Circular Somiti Logo Badge */}
        <div className="relative pt-2 bg-[#054A3E]">
          {/* Curved Wave SVG separating Deep Emerald (#054A3E) -> Sky Blue (#1693D6) -> Deep Navy (#052E52) */}
          <svg
            viewBox="0 0 800 105"
            preserveAspectRatio="none"
            className="w-full h-11 sm:h-14 block"
            aria-hidden="true"
          >
            <path
              d="M0,74 C290,72 560,52 800,14 L800,105 L0,105 Z"
              fill="#1693D6"
            />
            <path
              d="M0,84 C295,82 565,64 800,28 L800,105 L0,105 Z"
              fill="#052E52"
            />
          </svg>

          {/* Deep Navy Bottom Band */}
          <div
            className={`bg-[#052E52] relative flex items-end justify-between ${
              isModal
                ? 'px-6 sm:px-9 pb-5 pt-1 min-h-[58px]'
                : compact
                ? 'px-4 sm:px-6 pb-3.5 pt-0.5 min-h-[46px]'
                : 'px-5 sm:px-8 pb-4 pt-1 min-h-[52px]'
            }`}
          >
            <div className="pr-24 sm:pr-28 text-left">
              <p className="text-[11px] sm:text-xs font-extrabold text-white tracking-wide uppercase">
                {somitiEn}
              </p>
              <p className={`text-[10px] sm:text-[11px] text-sky-200/90 ${isBn ? 'font-bengali' : ''}`}>
                {isBn ? somitiBn : somitiEn} · {notice.publishedDate || ''}
              </p>
            </div>

            {/* Circular Somiti Logo Seal straddling the Wave on Bottom-Right */}
            <div
              className={`absolute right-4 sm:right-6 ${
                isModal
                  ? '-top-11 w-20 h-20 sm:w-24 sm:h-24'
                  : compact
                  ? '-top-9 w-16 h-16 sm:w-20 sm:h-20'
                  : '-top-10 w-[72px] h-[72px] sm:w-[88px] sm:h-[88px]'
              } rounded-full border-[4px] border-[#1693D6] bg-[#054A3E] shadow-[0_10px_25px_rgba(0,0,0,0.45)] flex items-center justify-center p-1.5 overflow-hidden`}
            >
              <div className="w-full h-full rounded-full bg-white flex items-center justify-center overflow-hidden p-0.5">
                <img
                  src={logoSrc}
                  alt={somitiEn}
                  crossOrigin="anonymous"
                  className="w-full h-full object-contain rounded-full"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xs flex flex-col">
      {renderPoster(false)}

      {showActions && (
        <div className={`px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden ${isBn ? 'font-bengali' : ''}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold ${
                notice.priority === 'URGENT'
                  ? 'bg-rose-100 text-rose-800'
                  : notice.priority === 'HIGH'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {notice.priority === 'URGENT'
                ? isBn ? 'জরুরি' : 'URGENT'
                : notice.priority === 'HIGH'
                ? isBn ? 'গুরুত্বপূর্ণ' : 'HIGH'
                : isBn ? 'সাধারণ' : 'NORMAL'}
            </span>
            <span className="text-[11px] text-slate-500 font-mono truncate">
              {notice.id}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowFullscreen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold cursor-pointer transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{isBn ? 'বড় করে দেখুন' : 'Full View'}</span>
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#054A3E] hover:bg-[#066353] text-white font-bold cursor-pointer transition-colors disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isBn ? 'ছবি ডাউনলোড' : 'Download Image'}</span>
            </button>
          </div>
        </div>
      )}

      {showFullscreen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-xs animate-fadeIn overflow-y-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowFullscreen(false);
            }}
          >
            <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className={`flex items-center gap-2 text-slate-900 ${isBn ? 'font-bengali' : ''}`}>
                  <Sparkles className="w-4 h-4 text-[#054A3E]" />
                  <span className="font-extrabold text-sm">
                    {isBn ? 'অফিশিয়াল নোটিশ প্রিভিউ' : 'Official Notice Preview'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownloadPng}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#054A3E] hover:bg-[#066353] text-white text-xs font-bold cursor-pointer ${isBn ? 'font-bengali' : ''}`}
                  >
                    {downloading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{isBn ? 'PNG ডাউনলোড' : 'Download PNG'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFullscreen(false)}
                    className="w-8 h-8 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
                    aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="max-h-[82dvh] overflow-y-auto">
                {renderPoster(true)}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
