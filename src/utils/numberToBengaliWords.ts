/**
 * Converts numbers and numeric strings to Bengali digits and Bengali words (টাকা মাত্র).
 * Supports South Asian numbering system: শত, হাজার, লক্ষ, কোটি.
 */

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

const ONES_AND_TENS_BN: string[] = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'উনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'উনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'উনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বায়ান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'উনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'উনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'উনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'উননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

function convertBelowThousandBn(n: number): string {
  const num = Math.floor(n);
  if (num <= 0) return '';
  if (num < 100) return ONES_AND_TENS_BN[num];
  const hundreds = Math.floor(num / 100);
  const rem = num % 100;
  const hundredWord = `${ONES_AND_TENS_BN[hundreds]}শত`;
  return rem > 0 ? `${hundredWord} ${ONES_AND_TENS_BN[rem]}` : hundredWord;
}

export function integerToBengaliWords(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (!Number.isFinite(num) || num === 0) return ONES_AND_TENS_BN[0];

  const parts: string[] = [];

  const crore = Math.floor(num / 10000000);
  let rem = num % 10000000;
  if (crore > 0) {
    parts.push(`${crore >= 100 ? integerToBengaliWords(crore) : convertBelowThousandBn(crore)} কোটি`);
  }

  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  if (lakh > 0) {
    parts.push(`${ONES_AND_TENS_BN[lakh]} লক্ষ`);
  }

  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;
  if (thousand > 0) {
    parts.push(`${ONES_AND_TENS_BN[thousand]} হাজার`);
  }

  if (rem > 0) {
    parts.push(convertBelowThousandBn(rem));
  }

  return parts.join(' ').trim();
}

export function formatAmountInBengaliWords(amount: number): string {
  const safe = Number(amount);
  if (!Number.isFinite(safe) || safe <= 0) {
    return 'শূন্য টাকা মাত্র';
  }
  const rounded = Math.round(safe * 100) / 100;
  const taka = Math.floor(rounded);
  const poisha = Math.round((rounded - taka) * 100);

  if (poisha > 0) {
    const takaPart = taka > 0 ? `${integerToBengaliWords(taka)} টাকা ` : '';
    const poishaWord = poisha < 100 ? ONES_AND_TENS_BN[poisha] : integerToBengaliWords(poisha);
    return `${takaPart}${poishaWord} পয়সা মাত্র`.trim();
  }

  return `${integerToBengaliWords(taka)} টাকা মাত্র`;
}
