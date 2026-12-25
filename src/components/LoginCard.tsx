import React, { useState, useEffect } from 'react';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  Globe,
  Loader2,
  AlertCircle,
  UserPlus,
  Headset,
  Check,
} from 'lucide-react';
import { Language } from '../types';
import { BrandingSettings } from '../types/dashboard';
import { PublicPortalConfig } from '../types/publicPortal';
import { CooperativeLogoMark } from './common/CooperativeLogoMark';
import loginHeroImg from '../assets/images/login_hero_nature_coins_1797844816237.jpg';
import loginFooterImg from '../assets/images/login_footer_leaves_1797844815741.jpg';

interface LoginCardProps {
  lang: Language;
  branding?: BrandingSettings;
  publicConfig?: PublicPortalConfig;
  externalError?: string | null;
  onClearError?: () => void;
  onToggleLang: () => void;
  onOpenForgotPassword: () => void;
  onOpenRegister: () => void;
  onOpenCalculator: () => void;
  onOpenContact: () => void;
  onLoginAttempt: (credentials: {
    userId: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<void> | void;
  onGoogleLogin?: () => Promise<void> | void;
  googleLoading?: boolean;
}

const TakaCoinHandIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    {/* Coin circle */}
    <circle cx="26" cy="14" r="10" fill="#0d6e2c" />
    {/* Bengali Taka glyph */}
    <text
      x="26"
      y="18.6"
      textAnchor="middle"
      fill="#ffffff"
      fontSize="13.5"
      fontWeight="700"
      fontFamily="'Hind Siliguri', 'Noto Sans Bengali', sans-serif"
    >
      ৳
    </text>
    {/* Cupped supporting hand */}
    <path
      d="M7 27H12V39H7C5.9 39 5 38.1 5 37V29C5 27.9 5.9 27 7 27Z"
      fill="#0d6e2c"
    />
    <path
      d="M14 29.5C16.2 28.2 19.6 27.8 23.2 28.6L28.8 30C30.4 30.4 31.2 31.7 30.8 33.1C30.4 34.4 29 35.1 27.4 34.8L22.5 33.8C22 33.7 21.8 34.4 22.3 34.7C24 35.6 26.2 35.7 29.4 35L38.2 32C39.8 31.4 41.6 32.1 42.3 33.5C42.9 34.9 42.2 36.6 40.6 37.3L28.8 41.8C26.4 42.7 23.7 42.8 21.1 42.1L14 39.8V29.5Z"
      fill="#0d6e2c"
    />
  </svg>
);

const GoogleLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const LoginCard: React.FC<LoginCardProps> = ({
  lang,
  branding,
  publicConfig,
  externalError,
  onClearError,
  onToggleLang,
  onOpenForgotPassword,
  onOpenRegister,
  onOpenCalculator,
  onOpenContact,
  onLoginAttempt,
  onGoogleLogin,
  googleLoading = false,
}) => {
  const isBn = lang === 'bn';

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedUser = localStorage.getItem('bbl_somiti_saved_user');
      if (savedUser) {
        setUserId(savedUser);
        setRememberMe(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const orgName =
    publicConfig?.englishName || branding?.englishName || 'BBL SOMITI';
  const taglineText = isBn
    ? publicConfig?.taglineBn || 'সমৃদ্ধ, নিরাপদ, সমৃদ্ধ ভবিষ্যৎ'
    : publicConfig?.taglineEn || 'A Prosperous, Secure and Brighter Future';
  // Use uploaded logo if configured in publicConfig or branding; respect explicit reset when publicConfig has been synced
  const hasSyncedPublicLogo = Boolean(publicConfig && typeof publicConfig.updatedBy === 'string' && publicConfig.updatedBy.length > 0);
  const resolvedLogoUrl = hasSyncedPublicLogo
    ? (publicConfig?.logoUrl || '').trim()
    : publicConfig && typeof publicConfig.logoUrl === 'string' && publicConfig.logoUrl.trim()
      ? publicConfig.logoUrl.trim()
      : branding?.logoUrl || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    onClearError?.();

    const cleanUserId = userId.trim();
    if (!cleanUserId) {
      setErrorMessage(
        isBn
          ? 'অনুগ্রহ করে আপনার সদস্য আইডি বা ইউজারনেম লিখুন।'
          : 'Please enter your Member ID or Username.'
      );
      return;
    }
    if (!password) {
      setErrorMessage(
        isBn ? 'অনুগ্রহ করে আপনার পাসওয়ার্ড লিখুন।' : 'Please enter your password.'
      );
      return;
    }

    try {
      if (rememberMe) {
        localStorage.setItem('bbl_somiti_saved_user', cleanUserId);
      } else {
        localStorage.removeItem('bbl_somiti_saved_user');
      }
    } catch {
      // ignore storage errors
    }

    setIsLoading(true);
    try {
      await onLoginAttempt({ userId: cleanUserId, password, rememberMe });
    } finally {
      setIsLoading(false);
    }
  };

  const activeError = errorMessage || externalError;

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#eef8e6] lg:bg-gradient-to-br lg:from-[#e6f5de] lg:via-[#f4fbf0] lg:to-[#dff1d6] font-bengali">
      {/* Main Responsive Frame: Edge-to-edge native mobile app look on phones, elegant split banking portal on desktop */}
      <div className="flex-1 w-full lg:max-w-5xl lg:mx-auto lg:my-auto lg:px-6 lg:py-8 flex flex-col justify-center">
        <div className="w-full flex-1 lg:flex-none lg:grid lg:grid-cols-12 lg:rounded-[34px] lg:overflow-hidden lg:shadow-[0_24px_70px_-20px_rgba(7,65,28,0.28)] lg:border lg:border-emerald-900/10 bg-[#f6fcf2] flex flex-col">
          {/* ================================================================
              TOP HERO (Mobile) / LEFT VISUAL PANEL (Desktop)
              Lush leaves + sunlit bokeh + stacked gold coins & sprouting plant
              ================================================================ */}
          <div className="relative lg:col-span-5 h-[220px] sm:h-[248px] lg:h-auto lg:min-h-[640px] overflow-hidden bg-[#eaf8df] shrink-0">
            <img
              src={loginHeroImg}
              alt={isBn ? 'সমৃদ্ধ ভবিষ্যতের প্রতীক — সবুজ চারা ও স্বর্ণমুদ্রা' : 'Symbol of prosperous cooperative growth'}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-[72%_center] lg:object-[68%_65%] scale-[1.03]"
            />

            {/* Soft feather overlay melting left bokeh seamlessly for razor-sharp dark-green typography */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(100deg, rgba(244,252,236,0.96) 0%, rgba(240,250,231,0.88) 40%, rgba(235,248,224,0.28) 58%, rgba(255,255,255,0.02) 76%)',
              }}
            />
            <div
              className="hidden lg:block absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(242,251,234,0.92) 0%, rgba(242,251,234,0.72) 34%, rgba(6,74,30,0.08) 70%, rgba(5,56,22,0.72) 100%)',
              }}
            />

            {/* Top-right Language Switch (Mobile inside hero; Desktop inside form top row) */}
            <div className="relative z-20 flex items-center justify-end px-4 pt-3.5 lg:hidden">
              <button
                type="button"
                onClick={onToggleLang}
                aria-label={isBn ? 'Switch to English' : 'বাংলায় দেখুন'}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-full bg-white/90 hover:bg-white text-[#084d20] text-xs font-bold shadow-sm border border-[#cbe2cf] backdrop-blur-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-[#0d6e2c] shrink-0" />
                <span>{isBn ? 'English' : 'বাংলা'}</span>
              </button>
            </div>

            {/* Brand Wordmark & Tagline */}
            <div className="relative z-10 px-5 pt-4 sm:px-7 sm:pt-5 lg:p-9 max-w-[65%] lg:max-w-none flex flex-col justify-between lg:h-full">
              <div>
                <h1 className="text-[28px] sm:text-[34px] lg:text-[40px] font-extrabold tracking-tight text-[#07471e] leading-[1.08] font-display">
                  {orgName}
                </h1>
                <p className="mt-1.5 text-[13.5px] sm:text-[15px] lg:text-[16px] font-semibold text-[#0c5625] leading-snug max-w-[260px]">
                  {taglineText}
                </p>
                {/* Signature curved green accent stroke matching the reference */}
                <svg
                  viewBox="0 0 180 12"
                  fill="none"
                  className="w-32 sm:w-40 h-3 mt-1 text-[#0f7d2e]"
                  aria-hidden="true"
                >
                  <path
                    d="M4 9C52 1.5 118 2 174 7.5"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              {/* Desktop-only quiet security note along bottom of visual panel */}
              <div className="hidden lg:flex items-center gap-2 text-xs text-emerald-50/95 font-medium">
                <ShieldCheck className="w-4 h-4 text-[#f0cf6b] shrink-0" />
                <span>
                  {isBn
                    ? 'আপনার অ্যাকাউন্ট তথ্য সম্পূর্ণ সুরক্ষিত'
                    : 'Your account information is securely protected'}
                </span>
              </div>
            </div>

            {/* Curving Green + Gold Ribbon Wave transitioning into the main white login card (Mobile / Tablet) */}
            <svg
              viewBox="0 0 430 68"
              preserveAspectRatio="none"
              className="lg:hidden absolute bottom-0 left-0 right-0 w-full h-[54px] sm:h-[62px] z-10 pointer-events-none"
              aria-hidden="true"
            >
              {/* Subtle gold outer arc */}
              <path
                d="M0 44 C95 44, 152 6, 215 6 C278 6, 335 44, 430 44 L430 68 L0 68 Z"
                fill="#d8ab35"
                opacity="0.72"
              />
              {/* Bright cooperative emerald edge */}
              <path
                d="M0 48 C96 48, 153 10, 215 10 C277 10, 334 48, 430 48 L430 68 L0 68 Z"
                fill="#2aa43c"
              />
              {/* Soft mint-white card arch */}
              <path
                d="M0 54 C98 54, 155 17, 215 17 C275 17, 332 54, 430 54 L430 68 L0 68 Z"
                fill="#f6fcf2"
              />
            </svg>
          </div>

          {/* ================================================================
              MAIN LOGIN CONTENT (Mobile bottom card / Desktop right column)
              ================================================================ */}
          <div className="relative lg:col-span-7 flex-1 flex flex-col justify-between bg-[#f6fcf2] lg:bg-white">
            {/* Desktop Language Switch Row */}
            <div className="hidden lg:flex items-center justify-end px-8 pt-6">
              <button
                type="button"
                onClick={onToggleLang}
                aria-label={isBn ? 'Switch to English' : 'বাংলায় দেখুন'}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#f1f9ee] hover:bg-[#e5f4df] text-[#084d20] text-xs font-bold border border-[#cbe2cf] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-[#0d6e2c] shrink-0" />
                <span>{isBn ? 'English' : 'বাংলা'}</span>
              </button>
            </div>

            <div className="w-full max-w-[420px] mx-auto px-5 sm:px-6 lg:px-8 pt-1 lg:pt-2 pb-5 flex-1 flex flex-col justify-center">
              {/* Organization Logo (Admin-uploaded or clean temporary cooperative placeholder) */}
              <div className="-mt-7 lg:mt-0 flex justify-center relative z-20">
                <CooperativeLogoMark
                  logoUrl={resolvedLogoUrl}
                  alt={isBn ? `${orgName} লোগো` : `${orgName} Logo`}
                  size="lg"
                />
              </div>

              {/* Welcome Heading */}
              <div className="text-center mt-2.5 mb-5">
                <h2 className="text-[24px] sm:text-[26px] font-extrabold text-[#06481d] tracking-tight leading-snug">
                  {isBn ? 'বিবিএল সমিতিতে স্বাগতম' : `Welcome to ${orgName}`}
                </h2>
                <p className="text-[13.5px] sm:text-[14px] text-slate-600 mt-1">
                  {isBn
                    ? 'আপনার অ্যাকাউন্টে প্রবেশ করতে লগইন করুন'
                    : 'Please login to access your account'}
                </p>
              </div>

              {/* Auth Error Banner */}
              {activeError && (
                <div
                  role="alert"
                  className="mb-3.5 px-3.5 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2 animate-fadeIn"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{activeError}</span>
                </div>
              )}

              {/* Primary Login Form */}
              <form onSubmit={handleSubmit} className="space-y-3" noValidate>
                {/* Member ID / Username */}
                <div className="relative flex items-center bg-white rounded-2xl border border-[#cfe3d3] focus-within:border-[#0c6e2c] focus-within:ring-2 focus-within:ring-[#0c6e2c]/15 transition-all shadow-[0_2px_8px_rgba(8,70,29,0.04)] overflow-hidden">
                  <div className="w-12 h-12 flex items-center justify-center bg-[#f0f9f1] text-[#0b6127] shrink-0 border-r border-[#e4f0e6]">
                    <User className="w-5 h-5" />
                  </div>
                  <input
                    id="member-login-id"
                    type="text"
                    autoComplete="username"
                    value={userId}
                    onChange={(e) => {
                      setUserId(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                      if (externalError) onClearError?.();
                    }}
                    placeholder={isBn ? 'সদস্য আইডি / ইউজারনেম' : 'Member ID / Username'}
                    aria-label={isBn ? 'সদস্য আইডি / ইউজারনেম' : 'Member ID / Username'}
                    className="flex-1 min-w-0 h-12 px-3.5 bg-transparent text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>

                {/* Password with Show / Hide Toggle */}
                <div className="relative flex items-center bg-white rounded-2xl border border-[#cfe3d3] focus-within:border-[#0c6e2c] focus-within:ring-2 focus-within:ring-[#0c6e2c]/15 transition-all shadow-[0_2px_8px_rgba(8,70,29,0.04)] overflow-hidden">
                  <div className="w-12 h-12 flex items-center justify-center bg-[#f0f9f1] text-[#0b6127] shrink-0 border-r border-[#e4f0e6]">
                    <Lock className="w-5 h-5" />
                  </div>
                  <input
                    id="member-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                      if (externalError) onClearError?.();
                    }}
                    placeholder={isBn ? 'পাসওয়ার্ড' : 'Password'}
                    aria-label={isBn ? 'পাসওয়ার্ড' : 'Password'}
                    className="flex-1 min-w-0 h-12 px-3.5 bg-transparent text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? isBn
                          ? 'পাসওয়ার্ড লুকান'
                          : 'Hide password'
                        : isBn
                        ? 'পাসওয়ার্ড দেখুন'
                        : 'Show password'
                    }
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#0b5c25] hover:bg-[#f0f9f1] transition-colors cursor-pointer shrink-0"
                  >
                    {showPassword ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                  </button>
                </div>

                {/* Remember Me & Forgot Password */}
                <div className="flex items-center justify-between pt-0.5 pb-1 text-[13px]">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={rememberMe}
                    onClick={() => setRememberMe((prev) => !prev)}
                    className="inline-flex items-center gap-2 min-h-[36px] text-slate-800 font-medium cursor-pointer select-none"
                  >
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors ${
                        rememberMe
                          ? 'bg-[#0b6829] border-[#0b6829] text-white'
                          : 'bg-white border-slate-300 text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                    <span>{isBn ? 'মনে রাখুন' : 'Remember Me'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenForgotPassword}
                    className="min-h-[36px] text-[#096426] hover:text-[#05441a] hover:underline font-semibold cursor-pointer transition-colors"
                  >
                    {isBn ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot Password?'}
                  </button>
                </div>

                {/* Primary Login Button */}
                <button
                  type="submit"
                  disabled={isLoading || googleLoading}
                  className="w-full h-[50px] rounded-full bg-gradient-to-b from-[#137f35] via-[#0b6627] to-[#06451a] hover:brightness-105 text-white font-bold text-[15.5px] flex items-center justify-center gap-2.5 shadow-[0_8px_20px_-6px_rgba(6,69,26,0.55)] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin text-white" />
                      <span>{isBn ? 'লগইন হচ্ছে...' : 'Signing in...'}</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-5 h-5" />
                      <span>{isBn ? 'লগইন' : 'Login'}</span>
                    </>
                  )}
                </button>
              </form>

              {/* Continue with Google Button */}
              {onGoogleLogin && (
                <button
                  type="button"
                  disabled={isLoading || googleLoading}
                  onClick={() => {
                    setErrorMessage(null);
                    onClearError?.();
                    void onGoogleLogin();
                  }}
                  className="mt-3 w-full h-[48px] rounded-full bg-white hover:bg-[#f7fbf7] text-slate-800 border border-[#d7e5da] shadow-[0_4px_12px_rgba(8,64,26,0.08)] font-semibold text-[14.5px] flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                >
                  {googleLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin text-[#0b6627]" />
                      <span>{isBn ? 'যাচাই হচ্ছে...' : 'Verifying...'}</span>
                    </>
                  ) : (
                    <>
                      <GoogleLogoIcon className="w-5 h-5 shrink-0" />
                      <span>{isBn ? 'Google দিয়ে লগইন করুন' : 'Continue with Google'}</span>
                    </>
                  )}
                </button>
              )}

              {/* ================================================================
                  EXACTLY THREE SHORTCUT CARDS (No extra shortcuts)
                  ================================================================ */}
              <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
                {/* Shortcut 1: New Member Application */}
                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="min-h-[104px] p-2.5 rounded-2xl bg-white hover:bg-[#f0f9f1] border border-[#dceade] shadow-[0_4px_14px_rgba(8,70,28,0.07)] flex flex-col items-center justify-center gap-2 text-center active:scale-[0.97] transition-all cursor-pointer"
                >
                  <UserPlus className="w-7 h-7 sm:w-8 sm:h-8 text-[#0c6b2a] shrink-0" strokeWidth={2.2} />
                  <span className="text-[12px] sm:text-[12.5px] font-bold text-[#07481d] leading-tight">
                    {isBn ? 'নতুন সদস্য আবেদন' : 'New Member Application'}
                  </span>
                </button>

                {/* Shortcut 2: Loan & Installment Calculator */}
                <button
                  type="button"
                  onClick={onOpenCalculator}
                  className="min-h-[104px] p-2.5 rounded-2xl bg-white hover:bg-[#f0f9f1] border border-[#dceade] shadow-[0_4px_14px_rgba(8,70,28,0.07)] flex flex-col items-center justify-center gap-2 text-center active:scale-[0.97] transition-all cursor-pointer"
                >
                  <TakaCoinHandIcon className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
                  <span className="text-[12px] sm:text-[12.5px] font-bold text-[#07481d] leading-tight">
                    {isBn ? 'ঋণ কিস্তির হিসাব' : 'Loan & Installment Calculator'}
                  </span>
                </button>

                {/* Shortcut 3: Contact & Support */}
                <button
                  type="button"
                  onClick={onOpenContact}
                  className="min-h-[104px] p-2.5 rounded-2xl bg-white hover:bg-[#f0f9f1] border border-[#dceade] shadow-[0_4px_14px_rgba(8,70,28,0.07)] flex flex-col items-center justify-center gap-2 text-center active:scale-[0.97] transition-all cursor-pointer"
                >
                  <Headset className="w-7 h-7 sm:w-8 sm:h-8 text-[#0c6b2a] shrink-0" strokeWidth={2.2} />
                  <span className="text-[12px] sm:text-[12.5px] font-bold text-[#07481d] leading-tight">
                    {isBn ? 'যোগাযোগ ও সহায়তা' : 'Contact & Support'}
                  </span>
                </button>
              </div>
            </div>

            {/* ================================================================
                COMPACT DARK-GREEN WAVE FOOTER (Mobile full wave / Desktop compact)
                ================================================================ */}
            <footer className="relative overflow-hidden bg-[#06411b] text-white shrink-0">
              <img
                src={loginFooterImg}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-95 lg:hidden"
              />
              <div className="relative z-10 px-4 pt-6 pb-4 lg:py-3.5 text-center space-y-0.5 bg-gradient-to-t from-[#032a11]/65 via-transparent to-transparent lg:bg-none">
                <p className="text-[11px] sm:text-[11.5px] text-emerald-100/90 flex items-center justify-center gap-1.5 lg:hidden">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#eccf6e] shrink-0" />
                  <span>
                    {isBn
                      ? 'আপনার অ্যাকাউন্ট তথ্য সম্পূর্ণ সুরক্ষিত'
                      : 'Your account information is securely protected'}
                  </span>
                </p>
                <p className="text-[11.5px] sm:text-[12px] font-medium text-emerald-50/95 tracking-wide">
                  {isBn
                    ? `© ২০২৬ ${orgName}। সর্বস্বত্ব সংরক্ষিত।`
                    : `© 2026 ${orgName}. All Rights Reserved.`}
                </p>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
};
