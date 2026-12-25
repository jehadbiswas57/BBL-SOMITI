import React from 'react';
import { ArrowLeft, Globe, ExternalLink, Headset } from 'lucide-react';
import { Language } from '../../types';
import { PublicPortalConfig } from '../../types/publicPortal';
import { sanitizeSafeUrl } from '../../utils/security';
import { CooperativeLogoMark } from '../common/CooperativeLogoMark';

interface ContactSupportPageProps {
  lang: Language;
  config: PublicPortalConfig;
  fallbackLogoUrl?: string | null;
  onToggleLang: () => void;
  onBack: () => void;
}

const YouTubeIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 28 20" fill="none" className={className} aria-hidden="true">
    <path
      d="M27.4 3.1C27.1 1.9 26.1 0.9 24.9 0.6C22.7 0 14 0 14 0C14 0 5.3 0 3.1 0.6C1.9 0.9 0.9 1.9 0.6 3.1C0 5.3 0 10 0 10C0 10 0 14.7 0.6 16.9C0.9 18.1 1.9 19.1 3.1 19.4C5.3 20 14 20 14 20C14 20 22.7 20 24.9 19.4C26.1 19.1 27.1 18.1 27.4 16.9C28 14.7 28 10 28 10C28 10 28 5.3 27.4 3.1Z"
      fill="#FF0000"
    />
    <path d="M11.2 14.3L18.5 10L11.2 5.7V14.3Z" fill="#FFFFFF" />
  </svg>
);

const FacebookIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#1877F2" />
    <path
      d="M15.6 12.6L16.1 9.5H13.1V7.5C13.1 6.6 13.5 5.8 14.9 5.8H16.3V3.1C16.3 3.1 15 2.9 13.8 2.9C11.3 2.9 9.7 4.4 9.7 7.1V9.5H7V12.6H9.7V20.1C10.2 20.2 10.8 20.2 11.4 20.2C12 20.2 12.6 20.2 13.1 20.1V12.6H15.6Z"
      fill="#FFFFFF"
    />
  </svg>
);

const ImoIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
    <rect width="40" height="40" rx="11" fill="#0095F6" />
    <text
      x="20"
      y="25"
      textAnchor="middle"
      fill="#FFFFFF"
      fontSize="14.5"
      fontWeight="800"
      fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
    >
      imo
    </text>
  </svg>
);

function buildImoHref(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return sanitizeSafeUrl(clean, '');
  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 6) return `tel:${clean.startsWith('+') ? '+' : ''}${digits}`;
  return '';
}

export const ContactSupportPage: React.FC<ContactSupportPageProps> = ({
  lang,
  config,
  fallbackLogoUrl,
  onToggleLang,
  onBack,
}) => {
  const isBn = lang === 'bn';
  const orgName = config.englishName || 'BBL SOMITI';
  const logoUrl = config.logoUrl?.trim() || fallbackLogoUrl || '';

  const youtubeHref = config.youtubeUrl ? sanitizeSafeUrl(config.youtubeUrl, '') : '';
  const facebookHref = config.facebookUrl ? sanitizeSafeUrl(config.facebookUrl, '') : '';
  const imoHref = config.imoUrl ? buildImoHref(config.imoUrl) : '';

  const options = [
    youtubeHref
      ? {
          key: 'youtube',
          name: isBn ? 'YouTube চ্যানেল' : 'YouTube Channel',
          desc: isBn ? 'অফিসিয়াল ভিডিও ও নির্দেশনা দেখুন' : 'Watch official videos and guides',
          href: youtubeHref,
          icon: YouTubeIcon,
        }
      : null,
    facebookHref
      ? {
          key: 'facebook',
          name: isBn ? 'Facebook পেজ' : 'Facebook Page',
          desc: isBn ? 'সর্বশেষ আপডেট ও সরাসরি বার্তা' : 'Latest updates and direct messaging',
          href: facebookHref,
          icon: FacebookIcon,
        }
      : null,
    imoHref
      ? {
          key: 'imo',
          name: isBn ? 'IMO যোগাযোগ' : 'IMO Contact',
          desc: config.imoUrl.startsWith('http')
            ? isBn
              ? 'সরাসরি IMO-তে যোগাযোগ করুন'
              : 'Connect directly on IMO'
            : config.imoUrl,
          href: imoHref,
          icon: ImoIcon,
        }
      : null,
  ].filter(Boolean) as Array<{
    key: string;
    name: string;
    desc: string;
    href: string;
    icon: React.FC<{ className?: string }>;
  }>;

  return (
    <div className="min-h-screen w-full bg-[#eef7e8] flex flex-col font-bengali">
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 h-14 bg-[#084d20] text-white px-3.5 sm:px-6 flex items-center justify-between gap-2 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-xl hover:bg-white/10 text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>{isBn ? 'লগইন' : 'Login'}</span>
        </button>

        <h1 className="text-[14.5px] sm:text-base font-bold truncate">
          {isBn ? 'যোগাযোগ ও সহায়তা' : 'Contact & Support'}
        </h1>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span>{isBn ? 'EN' : 'বাংলা'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 sm:px-6 py-8 flex flex-col justify-center">
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-[#d4e6d8] space-y-6">
          <div className="text-center space-y-2">
            <div className="flex justify-center">
              <CooperativeLogoMark logoUrl={logoUrl} alt={orgName} size="md" />
            </div>
            <h2 className="text-xl font-extrabold text-[#07481d]">
              {isBn ? 'আমাদের সাথে যোগাযোগ করুন' : 'Connect With Us'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              {isBn
                ? `${orgName}-এর অফিসিয়াল সহায়তা মাধ্যমসমূহ`
                : `Official support channels of ${orgName}`}
            </p>
          </div>

          {options.length > 0 ? (
            <div className="space-y-3">
              {options.map((opt) => {
                const Icon = opt.icon;
                return (
                  <a
                    key={opt.key}
                    href={opt.href}
                    target={opt.href.startsWith('http') ? '_blank' : undefined}
                    rel={opt.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                    className="min-h-[72px] p-4 rounded-2xl bg-[#f7fcf6] hover:bg-[#edf8ec] border border-[#cfe3d3] flex items-center justify-between gap-4 transition-all active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-white shadow-xs border border-[#e3eee5] flex items-center justify-center shrink-0">
                        <Icon className="w-7 h-7" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[15px] font-extrabold text-[#07481d] truncate">
                          {opt.name}
                        </p>
                        <p className="text-xs text-slate-600 truncate mt-0.5">{opt.desc}</p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-[#0c6e2c] shrink-0" />
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-[#f6fbf6] border border-[#d6e7da] text-center space-y-2">
              <Headset className="w-9 h-9 text-[#0c6e2c] mx-auto" />
              <p className="text-sm font-bold text-[#07481d]">
                {isBn
                  ? 'যোগাযোগের লিংক এখনো যুক্ত করা হয়নি'
                  : 'Contact links are not configured yet'}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isBn
                  ? 'প্রশাসক ড্যাশবোর্ড থেকে YouTube, Facebook এবং IMO লিংক যুক্ত করলে এখানে দেখা যাবে।'
                  : 'Once the administrator adds YouTube, Facebook, or IMO links in Settings, they will appear here.'}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onBack}
            className="w-full h-11 rounded-full border border-[#b6d4be] text-[#084d20] hover:bg-[#f0f9f1] font-bold text-sm cursor-pointer"
          >
            {isBn ? 'লগইন পেজে ফিরে যান' : 'Back to Login'}
          </button>
        </div>
      </main>

      <footer className="bg-[#06411b] text-emerald-100 text-center py-3 px-4 text-[11.5px]">
        {isBn ? `© ২০২৬ ${orgName}। সর্বস্বত্ব সংরক্ষিত।` : `© 2026 ${orgName}. All Rights Reserved.`}
      </footer>
    </div>
  );
};
