export const DEFAULT_AUTHORITY_LABEL = 'সমিতি কর্তৃপক্ষ';

/**
 * Sanitizes any legacy "Super Admin / Admin / SA-01" strings stored in
 * historical receipts, transactions, audit logs, or reports so that
 * user-facing documents never display "সুপার অ্যাডমিন" or "অ্যাডমিন" titles.
 */
export function sanitizeAuthorityLabel(
  raw?: string | null,
  fallbackOrLang?: string,
  langArg?: 'bn' | 'en'
): string {
  const lang: 'bn' | 'en' =
    langArg === 'en' || langArg === 'bn'
      ? langArg
      : fallbackOrLang === 'en' || fallbackOrLang === 'bn'
      ? fallbackOrLang
      : 'bn';
  const fallback =
    fallbackOrLang !== undefined && fallbackOrLang !== 'bn' && fallbackOrLang !== 'en'
      ? fallbackOrLang
      : lang === 'en'
      ? 'Managing Authority'
      : DEFAULT_AUTHORITY_LABEL;

  const input = String(raw || '').trim();
  if (!input) return fallback;

  const isEn = lang === 'en';
  const authText = isEn ? 'Managing Authority' : 'সমিতি কর্তৃপক্ষ';
  const boardText = isEn ? 'Managing Committee' : 'পরিচালনা পর্ষদ';

  const out = input
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিন\s*\(SA-01\)/gi, authText)
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিন\s*\(SUPER_ADMIN\)/gi, authText)
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিন\s*\(মাস্টার কন্ট্রোলার\)/gi, boardText)
    .replace(
      /সুপার\s*(?:অ্যা|এ)ডমিন\s*\(ব্যাচ অনুমোদন\)/gi,
      isEn ? 'Managing Authority (Batch Approval)' : 'সমিতি কর্তৃপক্ষ (ব্যাচ অনুমোদন)'
    )
    .replace(
      /সুপার\s*(?:অ্যা|এ)ডমিন\s*\(ভর্তি ফরম\)/gi,
      isEn ? 'Somiti Office (Admission Form)' : 'সমিতি অফিস (ভর্তি ফরম)'
    )
    .replace(
      /সুপার\s*(?:অ্যা|এ)ডমিন\s*\(সদস্যের উপস্থিতিতে যাচাইকৃত\)/gi,
      isEn ? 'Managing Authority (Verified in Person)' : 'সমিতি কর্তৃপক্ষ (সদস্যের উপস্থিতিতে যাচাইকৃত)'
    )
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিন\s*\(প্রধান প্রশাসক\)/gi, boardText)
    .replace(
      /সুপার\s*(?:অ্যা|এ)ডমিন\s*অটো-পোস্টিং/gi,
      isEn ? 'Auto Ledger Posting' : 'স্বয়ংক্রিয় হিসাব পোস্টিং'
    )
    .replace(/(?:অ্যা|এ)ডমিন\s*ও\s*সুপার\s*(?:অ্যা|এ)ডমিন/gi, authText)
    .replace(
      /সভাপতি\s*\/\s*সুপার\s*(?:অ্যা|এ)ডমিন/gi,
      isEn ? 'President / Managing Committee' : 'সভাপতি / পরিচালনা পর্ষদ'
    )
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিনের/gi, isEn ? 'Managing Authority' : 'সমিতি কর্তৃপক্ষের')
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিনকে/gi, isEn ? 'Somiti Office' : 'সমিতি অফিসে')
    .replace(/সুপার\s*(?:অ্যা|এ)ডমিন/gi, authText)
    .replace(/কো-(?:অ্যা|এ)ডমিন/gi, isEn ? 'Co-Manager' : 'সহ-পরিচালক')
    .replace(/সহ-(?:অ্যা|এ)ডমিন/gi, isEn ? 'Co-Manager' : 'সহ-পরিচালক')
    .replace(/(?:অ্যা|এ)ডমিনের/gi, isEn ? 'Somiti Office' : 'সমিতি অফিসের')
    .replace(/(?:অ্যা|এ)ডমিনকে/gi, isEn ? 'Somiti Office' : 'সমিতি অফিসে')
    .replace(/(?:অ্যা|এ)ডমিন/gi, authText)
    .replace(/Super\s*Admin\s*\/\s*Owner/gi, 'Managing Authority')
    .replace(/Super\s*Admin/gi, 'Managing Authority')
    .replace(/SUPER_ADMIN/g, isEn ? 'Managing Authority' : 'সমিতি কর্তৃপক্ষ')
    .replace(/Co-Admin/gi, 'Co-Manager')
    .replace(/\bAdmin\b/gi, 'Management')
    .replace(/\(SA-01\)/gi, '')
    .replace(/\bSA-01\b/gi, authText)
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!out) return fallback;
  return out;
}
