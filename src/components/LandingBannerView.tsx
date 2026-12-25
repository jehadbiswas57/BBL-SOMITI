import React, { useState, useEffect } from 'react';
import { ArrowRight, Clock, Globe, ShieldCheck, UserPlus, Phone, Play, Facebook, CheckCircle2, MessageCircle } from 'lucide-react';
import { BrandingSettings } from '../types/dashboard';
import { Language } from '../types';
import { sanitizeSomitiName } from '../data/defaultSettings';
import { sanitizeSafeUrl } from '../utils/security';
import { PWAInstallButton } from './common/PWAInstallButton';
import { HeroArtwork } from './common/HeroArtwork';

const LEGACY_MOCKUP_BANNER = '/assets/aistudio/5a82fa2f-e4d8-4897-9ea7-a237fc18141d_d7fba7cb.png';

interface LandingBannerViewProps {
  branding: BrandingSettings;
  lang: Language;
  onEnterLogin: () => void;
  onOpenRegister: () => void;
  onToggleLang: () => void;
}

export const LandingBannerView: React.FC<LandingBannerViewProps> = ({
  branding,
  lang,
  onEnterLogin,
  onOpenRegister,
  onToggleLang,
}) => {
  const isBn = lang === 'bn';
  const timerDuration = branding.introBannerTimerSeconds ?? 0;
  const allowSkip = branding.introBannerAllowSkip ?? true;

  const [timeLeft, setTimeLeft] = useState(timerDuration);
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    if (timerDuration <= 0) return;

    const intervalMs = 100;
    const totalMs = timerDuration * 1000;
    let elapsedMs = 0;

    const interval = setInterval(() => {
      elapsedMs += intervalMs;
      const remainingSec = Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));
      const remainingPercent = Math.max(0, 100 - (elapsedMs / totalMs) * 100);

      setTimeLeft(remainingSec);
      setProgress(remainingPercent);

      if (elapsedMs >= totalMs) {
        clearInterval(interval);
        onEnterLogin();
      }
    }, intervalMs);

    return () => clearInterval(interval);
  }, [timerDuration, onEnterLogin]);

  const customBannerImg =
    branding.bannerIllustrationUrl && branding.bannerIllustrationUrl !== LEGACY_MOCKUP_BANNER
      ? branding.bannerIllustrationUrl
      : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#E2F1F8] via-[#F4F9FD] to-[#D9EDF7] flex flex-col justify-between font-sans selection:bg-emerald-600 selection:text-white font-bengali relative overflow-hidden">
      {/* Background Decorative Ambient Circles */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-200/30 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-96 h-96 bg-blue-200/40 rounded-full blur-3xl pointer-events-none" />

      {/* Top Navbar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white font-extrabold flex items-center justify-center shadow-md border border-emerald-200 shrink-0 overflow-hidden p-0.5">
            <img
              src={branding.logoUrl || '/bbl-logo.png'}
              alt="BBL Logo"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-tight truncate">
              {branding.englishName || 'BBL SOMITI'}
            </h1>
            <p className="text-xs font-bold text-emerald-800 truncate">
              {isBn
                ? branding.bannerSubtitle || sanitizeSomitiName(branding.banglaName) || 'সহযোগিতায় সমৃদ্ধি'
                : 'Multipurpose Cooperative Society'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <PWAInstallButton lang={lang} compact />

          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-full bg-white/90 hover:bg-white text-slate-700 text-xs font-semibold shadow-xs border border-slate-200 cursor-pointer transition-all whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-emerald-700" />
            <span className="font-bold text-emerald-800">{isBn ? 'বাংলা' : 'EN'}</span>
          </button>

          {allowSkip && (
            <button
              type="button"
              onClick={onEnterLogin}
              className="px-4 py-2 min-h-[40px] rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition-all shadow-xs whitespace-nowrap shrink-0"
            >
              {timerDuration > 0 ? (isBn ? 'স্কিপ' : 'Skip') : isBn ? 'লগইন' : 'Login'}
            </button>
          )}
        </div>
      </header>

      {/* Main Hero Card Container */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-4 sm:py-8">
        <div className="w-full max-w-4xl bg-white/95 rounded-3xl sm:rounded-4xl shadow-2xl border border-slate-200/90 overflow-hidden flex flex-col md:flex-row items-stretch transition-all backdrop-blur-xs">
          {/* Left Column: Clean Cooperative Visual Artwork */}
          <div className="w-full md:w-1/2 relative bg-gradient-to-b from-emerald-900 to-emerald-950 min-h-[240px] sm:min-h-[360px] md:min-h-[460px] flex items-center justify-center overflow-hidden">
            {customBannerImg ? (
              <img
                src={customBannerImg}
                alt="BBL Somiti Hero"
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <HeroArtwork variant="card" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-emerald-950/45 via-transparent to-transparent pointer-events-none" />

            <div className="absolute bottom-4 left-4 z-10 flex items-center gap-2 bg-emerald-900/90 text-white px-3.5 py-1.5 rounded-full shadow-lg border border-emerald-400/30 backdrop-blur-xs">
              <div className="w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
                <svg className="w-3 h-3 text-white" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17 8C8 10 5.9 16.17 3.82 21.34L5.71 22l1-2.3A9.49 9.49 0 0 0 12 21c7 0 11-8 11-8s-2.5-3-6-5zm-5 11c-2.4 0-4.53-.94-6.14-2.49 1.4-3.5 3.32-6.52 7.74-7.51-1.12 3.51-.15 7.18-1.6 10z"/>
                </svg>
              </div>
              <span className="text-xs font-bold font-bengali">
                {isBn ? branding.bannerBadgeText || 'একসাথে চলি, সমৃদ্ধির পথে' : 'Together on the Path to Prosperity'}
              </span>
            </div>
          </div>

          {/* Right Column: Hero Headline, Universal Portal Highlights & Actions */}
          <div className="w-full md:w-1/2 p-6 sm:p-10 flex flex-col justify-between bg-white space-y-6">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {branding.englishName || 'BBL SOMITI'} ·{' '}
                  {isBn ? branding.bannerSubtitle || 'সহযোগিতায় সমৃদ্ধি' : 'Prosperity in Cooperation'}
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#005B5C] leading-tight font-display tracking-tight">
                {isBn ? branding.bannerTitle || 'নিরাপদ সঞ্চয়, সমৃদ্ধ ভবিষ্যৎ' : 'Safe Savings, Prosperous Future'}
              </h2>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-bengali">
                {isBn
                  ? branding.bannerPromoText ||
                    'BBL SOMITI -এর সাথে আজই শুরু করুন আপনার আর্থিক নিরাপত্তার যাত্রা।'
                  : 'Transparent cooperative savings, member credit, and digital ledger in one unified app.'}
              </p>

              {/* Public Member Highlights List */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs font-bold text-slate-700 font-bengali">
                <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isBn ? 'দৈনিক ও মাসিক সঞ্চয় হিসাব' : 'Daily & Monthly Savings'}</span>
                </div>
                <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isBn ? 'সহজ শর্তে ঋণ ও কিস্তি সুবিধা' : 'Easy Loan & Installments'}</span>
                </div>
                <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isBn ? 'স্বচ্ছ ডিজিটাল লেজার ও রসিদ' : 'Transparent Ledger & Receipts'}</span>
                </div>
                <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isBn ? 'যেকোনো ডিভাইস থেকে প্রবেশ' : 'Secure Multi-Device Access'}</span>
                </div>
              </div>
            </div>

            {/* Bottom Actions & Optional Admin Countdown */}
            <div className="space-y-4 pt-2">
              {timerDuration > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-bengali">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-emerald-600 animate-spin" />
                      <span>{isBn ? `${timeLeft} সেকেন্ডের মধ্যে লগইনে যাওয়া হচ্ছে...` : `Redirecting to login in ${timeLeft}s...`}</span>
                    </span>
                    <span className="font-mono font-bold text-emerald-800">{timeLeft}s</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-100 ease-linear rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={onEnterLogin}
                  className="flex-1 py-3 px-6 rounded-2xl bg-[#007A4D] hover:bg-[#006640] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-emerald-700/25 cursor-pointer transition-all active:scale-98 whitespace-nowrap"
                >
                  <span>{isBn ? 'লগইন করুন' : 'Login Now'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="py-3 px-5 rounded-2xl border-2 border-[#007A4D] hover:bg-emerald-50 text-[#007A4D] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-all whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>{isBn ? 'নতুন আবেদন করুন' : 'Apply / Register'}</span>
                </button>
              </div>

              {/* Social / Contact Links */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500 font-bengali">
                  {isBn ? 'আমাদের সাথে যুক্ত থাকুন:' : 'Connect with us:'}
                </span>
                <div className="flex items-center gap-2">
                  {branding.facebookUrl && (
                    <a
                      href={sanitizeSafeUrl(branding.facebookUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center transition-all shadow-xs"
                      title="Facebook"
                    >
                      <Facebook className="w-4 h-4 fill-current" />
                    </a>
                  )}
                  {branding.youtubeUrl && (
                    <a
                      href={sanitizeSafeUrl(branding.youtubeUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-8 h-8 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-all shadow-xs"
                      title="YouTube"
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </a>
                  )}
                  {branding.whatsappNumber && (
                    <a
                      href={`https://wa.me/${branding.whatsappNumber.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-8 h-8 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition-all shadow-xs"
                      title="WhatsApp"
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                  {branding.imoUrl && (
                    <a
                      href={branding.imoUrl.startsWith('http') ? sanitizeSafeUrl(branding.imoUrl, 'https://imo.im') : `https://imo.im`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-9 h-9 rounded-full bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center transition-all shadow-xs font-mono text-xs font-black"
                      title="Imo (ইমু)"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer minimal info */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-4 py-3 text-center text-xs text-slate-500 font-bengali">
        <span>{branding.englishName || 'BBL SOMITI'} — {sanitizeSomitiName(branding.banglaName)} · {branding.copyrightText || 'সর্বস্বত্ব সংরক্ষিত।'}</span>
      </footer>
    </div>
  );
};
