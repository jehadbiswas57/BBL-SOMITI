import { PartnerRecord } from '../types/partner';
import { PartnerApplicationRecord } from '../types/partnerApplication';
import { partnerApplicationService } from '../services/partnerApplicationService';
import { partnerService } from '../services/partnerService';
import { partnerFinancialService } from '../services/partnerFinancialService';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const BN_MONTHS: Record<number, string> = {
  1: 'জানুয়ারি',
  2: 'ফেব্রুয়ারি',
  3: 'মার্চ',
  4: 'এপ্রিল',
  5: 'মে',
  6: 'জুন',
  7: 'জুলাই',
  8: 'আগস্ট',
  9: 'সেপ্টেম্বর',
  10: 'অক্টোবর',
  11: 'নভেম্বর',
  12: 'ডিসেম্বর',
};

const BN_UNITS_MAP: Record<number, string> = {
  0: 'শূন্য', 1: 'এক', 2: 'দুই', 3: 'তিন', 4: 'চার', 5: 'পাঁচ', 6: 'ছয়', 7: 'সাত', 8: 'আট', 9: 'নয়',
  10: 'দশ', 11: 'এগারো', 12: 'বারো', 13: 'তেরো', 14: 'চৌদ্দ', 15: 'পনেরো', 16: 'ষোলো', 17: 'সতেরো', 18: 'আঠারো', 19: 'উনিশ',
  20: 'বিশ', 21: 'একুশ', 22: 'বাইশ', 23: 'তেইশ', 24: 'চব্বিশ', 25: 'পঁচিশ', 26: 'ছাব্বিশ', 27: 'সাতাশ', 28: 'আটাশ', 29: 'ঊনত্রিশ',
  30: 'ত্রিশ', 31: 'একত্রিশ', 32: 'বত্রিশ', 33: 'তেত্রিশ', 34: 'চৌত্রিশ', 35: 'পঁয়ত্রিশ', 36: 'ছত্রিশ', 37: 'সাইত্রিশ', 38: 'আটত্রিশ', 39: 'ঊনচল্লিশ',
  40: 'চল্লিশ', 41: 'একচল্লিশ', 42: 'বিয়াল্লিশ', 43: 'তেতাল্লিশ', 44: 'চুয়াল্লিশ', 45: 'পঁয়তাল্লিশ', 46: 'ছেচল্লিশ', 47: 'সাতচল্লিশ', 48: 'আটচল্লিশ', 49: 'ঊনপঞ্চাশ',
  50: 'পঞ্চাশ', 51: 'একান্ন', 52: 'বায়ান্ন', 53: 'তিপ্পান্ন', 54: 'চুয়ান্ন', 55: 'পঞ্চান্ন', 56: 'ছাপ্পান্ন', 57: 'সাতান্ন', 58: 'আটান্ন', 59: 'ঊনষাট',
  60: 'ষাট', 61: 'একষট্টি', 62: 'বাষট্টি', 63: 'তেষট্টি', 64: 'চৌষট্টি', 65: 'পঁয়ষট্টি', 66: 'ছেষট্টি', 67: 'সাতষট্টি', 68: 'আটষট্টি', 69: 'ঊনসত্তর',
  70: 'সত্তর', 71: 'একাত্তর', 72: 'বাহাত্তর', 73: 'তিয়াত্তর', 74: 'চুয়াত্তর', 75: 'পঁচাত্তর', 76: 'ছিয়াত্তর', 77: 'সাতাত্তর', 78: 'আটাত্তর', 79: 'ঊনআশি',
  80: 'আশি', 81: 'একাশি', 82: 'বিরাশি', 83: 'তিরাশি', 84: 'চুরাশি', 85: 'পঁচাশি', 86: 'ছিয়াশি', 87: 'সাতাশি', 88: 'আটাশি', 89: 'ঊননব্বই',
  90: 'নব্বই', 91: 'একানব্বই', 92: 'বিরানব্বই', 93: 'তিরানব্বই', 94: 'চুরানব্বই', 95: 'পঁচানব্বই', 96: 'ছিয়ানব্বই', 97: 'সাতানব্বই', 98: 'আটানব্বই', 99: 'নিরানব্বই',
};

export function toBengaliDigits(value: string | number): string {
  return String(value ?? '').replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatBengaliCurrencyNumber(amount: number): string {
  const num = Math.round(Number(amount) || 0);
  return toBengaliDigits(num.toLocaleString('en-IN'));
}

export function numberToBengaliWords(amount: number): string {
  const n = Math.floor(Math.abs(Number(amount) || 0));
  if (n === 0) return 'শূন্য';
  if (n === 2500) return 'পঁচিশ শত';
  if (n === 1500) return 'পনেরো শত';

  const convertBelowThousand = (num: number): string => {
    if (num === 0) return '';
    const hundreds = Math.floor(num / 100);
    const rem = num % 100;
    const parts: string[] = [];
    if (hundreds > 0) {
      parts.push(`${BN_UNITS_MAP[hundreds]} শত`);
    }
    if (rem > 0) {
      parts.push(BN_UNITS_MAP[rem]);
    }
    return parts.join(' ');
  };

  const parts: string[] = [];
  const crores = Math.floor(n / 10000000);
  const lakhs = Math.floor((n % 10000000) / 100000);
  const thousands = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  if (crores > 0) parts.push(`${numberToBengaliWords(crores)} কোটি`);
  if (lakhs > 0) parts.push(`${BN_UNITS_MAP[lakhs] || convertBelowThousand(lakhs)} লক্ষ`);
  if (thousands > 0) parts.push(`${BN_UNITS_MAP[thousands] || convertBelowThousand(thousands)} হাজার`);
  if (rest > 0) parts.push(convertBelowThousand(rest));

  return parts.join(' ').trim();
}

export function formatBengaliAgreementDate(dateInput?: string | null): string {
  if (!dateInput) return '—';
  const clean = String(dateInput).trim().split('T')[0];
  const parts = clean.split('-');
  if (parts.length === 3) {
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${toBengaliDigits(day)}, ${BN_MONTHS[month]} , ${toBengaliDigits(year)}`;
    }
  }
  const parsed = new Date(dateInput);
  if (!Number.isNaN(parsed.getTime())) {
    const day = parsed.getDate();
    const month = parsed.getMonth() + 1;
    const year = parsed.getFullYear();
    return `${toBengaliDigits(day)}, ${BN_MONTHS[month]} , ${toBengaliDigits(year)}`;
  }
  return toBengaliDigits(clean);
}

/**
 * Merges a PartnerRecord with its linked PartnerApplicationRecord & unified documents
 * so every screen (Admin Profile, Partner Portal, Document Panel, Certificate Management)
 * renders the exact same 2-page official Agreement ("অংশীদার সদস্যপদ ও অঙ্গীকারনামা").
 */
export function buildAgreementApplicationForPartner(partner: PartnerRecord): PartnerApplicationRecord {
  const existingApp = partnerApplicationService.getApplicationByPartnerId(partner.id);
  const unifiedDocs = partnerService.getPartnerUnifiedDocuments(partner.id);
  const settings = partnerFinancialService.getFinancialSettings();

  const photoFromDocs = unifiedDocs.slots.find(
    (s) => s.slotKey === 'PROFILE_PHOTO' && Boolean(s.fileUrl)
  )?.fileUrl;
  const sigFromDocs =
    unifiedDocs.extraDocs.find(
      (d) =>
        Boolean(d.fileUrl) &&
        (d.title?.includes('স্বাক্ষর') || d.title?.toLowerCase().includes('signature'))
    )?.fileUrl ||
    unifiedDocs.slots.find(
      (s) =>
        Boolean(s.fileUrl) &&
        (s.titleBn?.includes('স্বাক্ষর') || s.titleEn?.toLowerCase().includes('signature'))
    )?.fileUrl;

  const initialTarget = partner.initialDepositAmount || settings.initialDepositTarget || 10000;
  const monthlyContrib = partner.monthlyDepositAmount || settings.monthlyContributionAmount || 2500;
  const presentAddress =
    partner.presentAddress?.trim() ||
    existingApp?.currentAddress?.trim() ||
    partner.address?.trim() ||
    '';
  const permanentAddress =
    partner.permanentAddress?.trim() ||
    existingApp?.permanentAddress?.trim() ||
    presentAddress;

  const nomineeFatherFromApp =
    (existingApp?.nominees?.[0] as { fatherName?: string } | undefined)?.fatherName || '';

  return {
    ...(existingApp || ({} as PartnerApplicationRecord)),
    id: existingApp?.id || `APP-${partner.id}`,
    createdAt: existingApp?.createdAt || partner.joinedDate || new Date().toISOString(),
    updatedAt: existingApp?.updatedAt || new Date().toISOString(),
    status: existingApp?.status || 'ACTIVE',
    partnerId: partner.id,
    fullNameBn: partner.partnerName || existingApp?.fullNameBn || '',
    fullNameEn: partner.partnerNameEn || existingApp?.fullNameEn || '',
    fatherName: partner.fatherName || existingApp?.fatherName || '',
    motherName: partner.motherName || existingApp?.motherName || '',
    dob: existingApp?.dob || '',
    nationality: existingApp?.nationality || 'বাংলাদেশী',
    occupation: existingApp?.occupation || 'ব্যবসা',
    primaryMobile: partner.mobileNumber || existingApp?.primaryMobile || '',
    isMobileVerified: existingApp?.isMobileVerified ?? true,
    email: partner.email || existingApp?.email || '',
    photoUrl: partner.photoUrl || photoFromDocs || existingApp?.photoUrl || '',
    applicantSignatureUrl:
      partner.signatureUrl || sigFromDocs || existingApp?.applicantSignatureUrl || '',
    currentAddress: presentAddress,
    permanentAddress: permanentAddress,
    nid: partner.nid || existingApp?.nid || '',
    nominees: [
      {
        id: existingApp?.nominees?.[0]?.id || 'NOM-1',
        fullName: partner.nominee || existingApp?.nominees?.[0]?.fullName || '',
        fatherName: partner.nomineeFatherName || nomineeFatherFromApp || '',
        dob: existingApp?.nominees?.[0]?.dob || '',
        relation: partner.nomineeRelation || existingApp?.nominees?.[0]?.relation || '',
        mobile: partner.nomineePhone || existingApp?.nominees?.[0]?.mobile || '',
        address: existingApp?.nominees?.[0]?.address || permanentAddress,
        nidNumber: partner.nomineeNid || existingApp?.nominees?.[0]?.nidNumber || '',
        sharePercentage: existingApp?.nominees?.[0]?.sharePercentage ?? 100,
      } as PartnerApplicationRecord['nominees'][number],
    ],
    category: partner.designation || existingApp?.category || 'GENERAL_PARTNER',
    proposedTotalInvestment: partner.initialInvestmentAmount || partner.equityCapital || initialTarget,
    proposedInitialDeposit: initialTarget,
    approvedTotalInvestment: partner.equityCapital || initialTarget,
    approvedInitialDeposit: initialTarget,
    approvedSharePercent: partner.sharePercent || 0,
    approvedAt: existingApp?.approvedAt || partner.joinedDate,
    approvedBy: existingApp?.approvedBy || 'সমিতি পরিচালনা পর্ষদ',
    bankName: partner.bankName || existingApp?.bankName,
    accountNumber: partner.accountNumber || existingApp?.accountNumber,
    bankBranch: partner.bankBranch || existingApp?.bankBranch,
    routingNumber: partner.routingNumber || existingApp?.routingNumber,
    documents: existingApp?.documents || [],
    partnerLoginCreated: partner.hasLoginAccount,
    partnerLoginUserId: partner.loginUserId,
    depositedCapital: partner.equityCapital || 0,
    outstandingCommitment: 0,
    statusHistory: existingApp?.statusHistory || [],
    monthlyContributionAmount: monthlyContrib,
  } as PartnerApplicationRecord & { monthlyContributionAmount?: number };
}
