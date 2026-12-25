import { AboutPillar, BrandingSettings, FinancialFormulaConfig } from '../types/dashboard';

export const DEFAULT_ABOUT_PILLARS: AboutPillar[] = [
  {
    titleBn: 'সততা (Honesty)',
    descBn: 'শতভাগ স্বচ্ছ হিসাব ব্যবস্থাপনা',
    titleEn: 'Honesty',
    descEn: '100% transparent accounting',
  },
  {
    titleBn: 'সেবা (Service)',
    descBn: 'সদস্যবান্ধব সার্বক্ষণিক সেবা',
    titleEn: 'Service',
    descEn: 'Dedicated member assistance',
  },
  {
    titleBn: 'একতা (Unity)',
    descBn: 'সমবায়ের শক্তিতে ঐক্যবদ্ধ',
    titleEn: 'Unity',
    descEn: 'United cooperative power',
  },
  {
    titleBn: 'প্রগতি (Progress)',
    descBn: 'টেকসই আর্থিক প্রবৃদ্ধি',
    titleEn: 'Progress',
    descEn: 'Sustainable financial growth',
  },
];

export const DEFAULT_RULES_BN: string[] = [
  'প্রত্যেক সদস্যকে সমিতির অনুমোদিত আবেদনপত্রের মাধ্যমে বৈধ সদস্যপদ গ্রহণ করতে হবে।',
  'নিয়মিত সাপ্তাহিক বা মাসিক সঞ্চয় নির্ধারিত সময়ের মধ্যে জমা প্রদান বাধ্যতামূলক।',
  'ঋণ সুবিধার জন্য ন্যূনতম ৩ মাস নিয়মিত সঞ্চয় ও শেয়ার মূলধন জমা থাকা আবশ্যক।',
  'ঋণের কিস্তি লোন বিতরণের তারিখ অনুযায়ী পরবর্তী প্রতি মাসের একই তারিখের মধ্যে পরিশোধ করতে হবে।',
  'সদস্যপদ প্রত্যাহারের ক্ষেত্রে ন্যূনতম ৩০ দিন পূর্বে লিখিত নোটিশ প্রদান করতে হবে।',
  'সমিতির বার্ষিক সাধারণ সভায় (AGM) প্রতি সদস্য একটি ভোটের অধিকারী হবেন।',
];

export const DEFAULT_RULES_EN: string[] = [
  'Every member must hold valid membership through the officially approved application form.',
  'Regular weekly or monthly savings deposits must be submitted within the scheduled window.',
  'To be eligible for credit assistance, at least 3 months of regular active savings are required.',
  'Loan installments must be deposited on the corresponding monthly date based on the loan disbursement date.',
  'Voluntary withdrawal of membership requires a minimum 30-day prior written notice.',
  'Each member holds one vote in the Annual General Meeting (AGM) as per cooperative bylaws.',
];

export const DEFAULT_BRANDING: BrandingSettings = {
  primaryBlue: '#0B5DB3',
  primaryGreen: '#087443',
  lightBackground: '#F4F8FC',
  darkText: '#17212B',
  englishName: 'BBL SOMITI',
  banglaName: 'বহুমুখী সমবায় সমিতি',
  tagline: 'সততা, সেবা, একতা, প্রগতি',
  establishmentDate: '০১ জুন ২০২৬',
  logoUrl: '/bbl-logo.png', // official BBL Somiti circular seal emblem
  bannerUrl: null,
  phone: '+880 1711-000000',
  email: 'bblsomiti26info@gmail.com',
  address: 'পাংশা, রাজবাড়ী',
  footerText: 'BBL SOMITI — একটি আধুনিক ও দায়িত্বশীল বহুমুখী সমবায় প্রতিষ্ঠান।',
  copyrightText: '© ২০২৬। সর্বস্বত্ব সংরক্ষিত।',
  admissionFeeDefault: 100, // 100 BDT default as requested
  insuranceRatePercent: 0.5,
  initialSavingsRatePercent: 5.0,
  loanProfitRatePercent: 10.0,
  allowedLoanInstallments: [11, 11.5, 12, 12.5, 13, 15, 18, 24],
  defaultLoanCalculationMethod: 'FLAT',
  memberIdPrefix: 'BBL-',
  partnerIdPrefix: 'BBL100',
  loanIdPrefix: 'LN-',
  transactionIdPrefix: 'TRX-',
  receiptIdPrefix: 'RCP-',
  // Public Website & Login Banner Branding (Matching BBL Somiti reference)
  bannerTitle: 'নিরাপদ সঞ্চয়, সমৃদ্ধ ভবিষ্যৎ',
  bannerSubtitle: 'সহযোগিতায় সমৃদ্ধি',
  bannerPromoText: 'BBL SOMITI -এর সাথে আজই শুরু করুন আপনার আর্থিক নিরাপত্তার যাত্রা।',
  bannerBadgeText: 'একসাথে চলি, সমৃদ্ধির পথে',
  bannerIllustrationUrl: '/assets/aistudio/5a82fa2f-e4d8-4897-9ea7-a237fc18141d_d7fba7cb.png',
  showIntroBanner: true,
  introBannerTimerSeconds: 0,
  introBannerAllowSkip: true,
  facebookUrl: 'https://facebook.com',
  youtubeUrl: 'https://youtube.com',
  whatsappNumber: '+8801711000000',
  imoUrl: 'https://imo.im',
  loginBadgeText: 'নিরাপদ সদস্য লগইন',
  loginGreetingTitle: 'স্বাগতম!',
  loginGreetingSubtitle: 'আপনার ইউজার আইডি বা মোবাইল নম্বর দিয়ে অ্যাকাউন্টে লগইন করুন',
  loginFooterNote: 'সদস্য তথ্য নিরাপদ ও সুরক্ষিত',

  // About Us & Rules Defaults
  aboutTitleBn: 'আমাদের পরিচিতি — BBL SOMITI',
  aboutTitleEn: 'About Us — BBL SOMITI',
  aboutSubtitleBn: 'বহুমুখী সমবায় সমিতি',
  aboutSubtitleEn: 'Multipurpose Cooperative Society',
  aboutMissionTitleBn: 'প্রতিষ্ঠা ও মূল উদ্দেশ্য',
  aboutMissionTitleEn: 'Establishment & Mission',
  aboutDescriptionBn:
    'BBL SOMITI (বিবি এল সমিতি) দেশের প্রান্তিক ও কর্মঠ মানুষের অর্থনৈতিক স্বাবলম্বিতা অর্জনের লক্ষ্যে প্রতিষ্ঠিত একটি নিবন্ধিত বহুমুখী সমবায় সমিতি। ক্ষুদ্র সঞ্চয় গড়ে তোলা, সহজ শর্তে সমবায় ঋণ সহায়তা এবং সদস্যদের মধ্যে পারস্পরিক আর্থিক নিরাপত্তা বিধান করাই আমাদের অঙ্গীকার।',
  aboutDescriptionEn:
    'BBL SOMITI is a registered multipurpose cooperative society founded to empower members with financial self-reliance, systematic savings, low-interest microcredit facilities, and shared socioeconomic growth.',
  aboutPillars: DEFAULT_ABOUT_PILLARS,
  aboutJurisdictionBn: 'সমগ্র বাংলাদেশ',
  aboutJurisdictionEn: 'Nationwide Bangladesh',

  rulesTitleBn: 'সমিতির নিয়মাবলী ও নীতিমালা',
  rulesTitleEn: 'Rules & Cooperative By-Laws',
  rulesSubtitleBn: 'সদস্যগণের অবশ্য পালনীয় নির্দেশিকা',
  rulesSubtitleEn: 'Essential guidelines for registered members',
  rulesListBn: DEFAULT_RULES_BN,
  rulesListEn: DEFAULT_RULES_EN,
  rulesNoteBn: 'বিশেষ দ্রষ্টব্য: বাংলাদেশ সমবায় অধিদপ্তর ও সমবায় আইন ২০০১ (সংশোধিত ২০১৩)-এর বিধিমালা অনুযায়ী সমিতি পরিচালিত হয়।',
  rulesNoteEn: 'Note: Managed strictly in compliance with Bangladesh Cooperative Societies Act 2001 (Amended 2013).',
};

const LEGACY_MEMBER_ONLY_SUBTITLE = 'আপনার ইউজার আইডি বা সদস্য নম্বর দিয়ে অ্যাকাউন্টে লগইন করুন';
const LEGACY_INTERNAL_SUBTITLE = 'সদস্য, পার্টনার ও এডমিন — সবার জন্য এক পোর্টাল। আপনার ইউজার আইডি, মোবাইল বা ইমেইল দিয়ে লগইন করুন';
const LEGACY_PORTAL_BADGE = 'নিরাপদ পোর্টাল লগইন';
const LEGACY_PORTAL_FOOTER = 'সকল পোর্টাল পাসওয়ার্ড-সুরক্ষিত';
const LEGACY_DHAKA_ADDRESS = 'প্লট-২৪, ব্লক-বি, সমবায় ভবন রোড, ঢাকা-১২১৬, বাংলাদেশ';

export function normalizeSomitiAddress(address?: string | null): string {
  const trimmed = (address || '').trim();
  if (!trimmed || trimmed === LEGACY_DHAKA_ADDRESS || trimmed.includes('ঢাকা-১২১৬')) {
    return DEFAULT_BRANDING.address;
  }
  return trimmed;
}

export function normalizeLoginSubtitle(subtitle?: string | null): string {
  const trimmed = (subtitle || '').trim();
  if (
    !trimmed ||
    trimmed === LEGACY_MEMBER_ONLY_SUBTITLE ||
    trimmed === LEGACY_INTERNAL_SUBTITLE ||
    trimmed.includes('পার্টনার') ||
    trimmed.includes('এডমিন') ||
    trimmed.includes('অ্যাডমিন')
  ) {
    return DEFAULT_BRANDING.loginGreetingSubtitle || '';
  }
  return trimmed;
}

export function normalizeLoginBadgeText(badgeText?: string | null): string {
  const trimmed = (badgeText || '').trim();
  if (!trimmed || trimmed === LEGACY_PORTAL_BADGE) {
    return DEFAULT_BRANDING.loginBadgeText || 'নিরাপদ সদস্য লগইন';
  }
  return trimmed;
}

export function normalizeLoginFooterNote(note?: string | null): string {
  const trimmed = (note || '').trim();
  if (!trimmed || trimmed === LEGACY_PORTAL_FOOTER || trimmed.includes('সকল পোর্টাল')) {
    return DEFAULT_BRANDING.loginFooterNote || 'সদস্য তথ্য নিরাপদ ও সুরক্ষিত';
  }
  return trimmed;
}

export function sanitizeSomitiName(name?: string | null): string {
  if (!name) return 'বহুমুখী সমবায় সমিতি';
  return name.replace(/\s*লিঃ\.?/g, '').trim();
}

export function normalizeSomitiEmail(email?: string | null): string {
  const trimmed = String(email || '').trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed || lower === 'info@bblsomiti.org.bd' || lower === 'office@bblsomiti.org') {
    return DEFAULT_BRANDING.email;
  }
  return trimmed;
}

export function getActiveBranding(): BrandingSettings {
  try {
    const saved = localStorage.getItem('bbl_branding_settings');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        const merged = { ...DEFAULT_BRANDING, ...parsed };
        merged.loginBadgeText = normalizeLoginBadgeText(merged.loginBadgeText);
        merged.loginGreetingSubtitle = normalizeLoginSubtitle(merged.loginGreetingSubtitle);
        merged.loginFooterNote = normalizeLoginFooterNote(merged.loginFooterNote);
        merged.address = normalizeSomitiAddress(merged.address);
        merged.email = normalizeSomitiEmail(merged.email);
        if (merged.banglaName) {
          merged.banglaName = sanitizeSomitiName(merged.banglaName);
        }
        if (!merged.logoUrl) {
          merged.logoUrl = DEFAULT_BRANDING.logoUrl;
        }
        return merged;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_BRANDING;
}

export const DEFAULT_FORMULA_CONFIG: FinancialFormulaConfig = {
  formulaAEnabled: true,
  formulaAName: 'User Formula A (বর্তমান ক্যাশ)',
  formulaBEnabled: true,
  formulaBName: 'User Formula B (টোটাল ক্যাশ)',
  ledgerReconciliationStrict: true,
  effectiveDate: '2026-06-01',
};
