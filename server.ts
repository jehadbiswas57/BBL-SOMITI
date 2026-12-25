import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'node:crypto';
import mammoth from 'mammoth';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

let sharedAiClient: GoogleGenAI | null = null;
let sharedAiKey = '';

function getConfiguredGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
}

function stripJsonCodeFences(raw: string): string {
  let cleaned = raw.trim();
  const fenced = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced && fenced[1]) {
    cleaned = fenced[1].trim();
  }
  return cleaned;
}

function parseAiJsonResponse(
  rawText: string,
  fallback: Record<string, unknown>
): Record<string, unknown> {
  const cleaned = stripJsonCodeFences(rawText);
  const ensureReply = (obj: Record<string, unknown>): Record<string, unknown> => {
    const reply = typeof obj.replyBn === 'string' ? obj.replyBn.trim() : '';
    if (!reply) {
      return {
        ...fallback,
        ...obj,
        replyBn: String(fallback.replyBn || 'তথ্য বিশ্লেষণ সম্পন্ন হয়েছে।'),
      };
    }
    return { ...fallback, ...obj, replyBn: reply };
  };
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return ensureReply(parsed as Record<string, unknown>);
    }
  } catch {
    // Try extracting the first JSON object if surrounding prose leaked
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return ensureReply(sliced as Record<string, unknown>);
        }
      } catch {
        // fall through to plain text fallback
      }
    }
  }
  return {
    ...fallback,
    replyBn: cleaned || String(fallback.replyBn || 'তথ্য বিশ্লেষণ সম্পন্ন হয়েছে।'),
  };
}

function getAiClient(apiKey: string): GoogleGenAI {
  if (!sharedAiClient || sharedAiKey !== apiKey) {
    sharedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    sharedAiKey = apiKey;
  }
  return sharedAiClient;
}

interface CacheEntry {
  expiresAt: number;
  payload: Record<string, unknown>;
}
const aiResponseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<Record<string, unknown>>>();
let hydrogenCooldownUntil = 0;
const AI_CACHE_TTL_MS = 20_000;
const AI_CACHE_MAX_ENTRIES = 500;

function getCacheKey(
  role: 'PARTNER' | 'MEMBER',
  userId: string,
  snapshotJson: string,
  message: string,
  constitutionHash: string
): string {
  const hash = crypto
    .createHash('sha1')
    .update(`${role}|${userId}|${snapshotJson}|${constitutionHash}|${message.toLowerCase()}`)
    .digest('hex');
  return hash;
}

function setCachedResponse(key: string, payload: Record<string, unknown>): void {
  if (aiResponseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const firstKey = aiResponseCache.keys().next().value;
    if (firstKey) aiResponseCache.delete(firstKey);
  }
  aiResponseCache.set(key, {
    expiresAt: Date.now() + AI_CACHE_TTL_MS,
    payload,
  });
}

function sanitizeSnapshotByRole(
  role: 'PARTNER' | 'MEMBER',
  rawSnapshot?: Record<string, unknown>
): Record<string, unknown> {
  if (!rawSnapshot || typeof rawSnapshot !== 'object') return {};
  if (role === 'PARTNER') {
    const allowedKeys = [
      'partnerId',
      'partnerName',
      'mobileNumber',
      'email',
      'address',
      'bankName',
      'accountNumber',
      'bkashNumber',
      'nominee',
      'nomineePhone',
      'designation',
      'status',
      'accountBreakdown',
      'sharePercent',
      'unpaidMonthsCount',
      'unpaidMonths',
      'profitSummary',
      'recentDeposits',
      'recentInvestments',
      'recentRequests',
      'pendingPaymentRequestsCount',
      'pendingWithdrawalsCount',
      'openTicketsCount',
      'pendingLocalSyncCount',
      'cloudConnected',
      'societyLiveSummary',
    ];
    const clean: Record<string, unknown> = {};
    for (const k of allowedKeys) {
      if (rawSnapshot[k] !== undefined) clean[k] = rawSnapshot[k];
    }
    return clean;
  }

  // Strictly scoped member fields — never expose profit margin formulas or internal admin/partner configs
  const allowedMemberKeys = [
    'memberId',
    'userId',
    'fullNameBn',
    'mobileNumber',
    'status',
    'admissionFeeStatus',
    'insuranceStatus',
    'initialSavingsStatus',
    'initialSavingsPaid',
    'initialSavingsRequired',
    'totalSavingsDeposits',
    'totalSavingsWithdrawals',
    'currentSavingsBalance',
    'hasNominee',
    'hasGuarantor',
    'eligibility',
    'overdueCount',
    'overdueAmount',
    'loans',
    'pendingPaymentRequests',
    'pendingLoanRequests',
    'pendingPaymentRequestsCount',
    'pendingLoanRequestsCount',
    'pendingProfileRequestsCount',
    'recentReceipts',
    'pendingLocalSyncCount',
    'cloudConnected',
  ];
  const cleanMember: Record<string, unknown> = {};
  for (const k of allowedMemberKeys) {
    if (rawSnapshot[k] !== undefined) cleanMember[k] = rawSnapshot[k];
  }
  return cleanMember;
}

function serializeBoundedSnapshot(snapshot: Record<string, unknown>, maxChars: number): string {
  const full = JSON.stringify(snapshot);
  if (full.length <= maxChars) return full;

  const working: Record<string, unknown> = { ...snapshot };
  const trimArrayStep = (obj: Record<string, unknown>): boolean => {
    let longestKey = '';
    let longestLen = 0;
    for (const [k, v] of Object.entries(obj)) {
      if (Array.isArray(v) && v.length > 5) {
        const len = JSON.stringify(v).length;
        if (len > longestLen) {
          longestLen = len;
          longestKey = k;
        }
      }
    }
    if (longestKey) {
      const arr = obj[longestKey] as unknown[];
      obj[longestKey] = arr.slice(0, Math.max(5, Math.floor(arr.length / 2)));
      return true;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const nested = { ...(v as Record<string, unknown>) };
        if (trimArrayStep(nested)) {
          obj[k] = nested;
          return true;
        }
      }
    }
    return false;
  };

  for (let i = 0; i < 20; i++) {
    const attempt = JSON.stringify(working);
    if (attempt.length <= maxChars) return attempt;
    if (!trimArrayStep(working)) break;
  }

  // Fallback: drop largest non-essential keys cleanly while preserving valid JSON
  const keysBySize = Object.entries(working)
    .map(([k, v]) => ({ k, len: JSON.stringify(v).length }))
    .sort((a, b) => b.len - a.len);
  for (const { k } of keysBySize) {
    if (JSON.stringify(working).length <= maxChars) break;
    working[k] = '[truncated_for_size]';
  }
  const finalJson = JSON.stringify(working);
  return finalJson.length <= maxChars ? finalJson : JSON.stringify({ note: 'Snapshot summary too large; core totals omitted.' });
}

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

interface PortalAssistBody {
  role?: 'PARTNER' | 'MEMBER';
  userId?: string;
  message?: string;
  history?: ChatHistoryTurn[];
  accountSnapshot?: Record<string, unknown>;
  constitutionTitle?: unknown;
  constitutionText?: string;
}

const PORTAL_ASSIST_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    replyBn: {
      type: Type.STRING,
      description:
        'Clear, polite, accurate Bengali answer tailored specifically to this partner or member account numbers and rules.',
    },
    detectedIssue: {
      type: Type.STRING,
      description:
        'Optional short Bengali summary if an issue, discrepancy, overdue installment, unpaid month, missing nominee/guarantor, or unsynced item was found.',
    },
    solutionSummary: {
      type: Type.STRING,
      description:
        'Optional concise step-by-step fix summary in Bengali explaining what the recommended action will do.',
    },
    actionType: {
      type: Type.STRING,
      description:
        'One of: NONE, NAVIGATE_TAB, OPEN_DEPOSIT_MODAL, OPEN_MONTHLY_PAY_MODAL, OPEN_WITHDRAW_MODAL, OPEN_LATEST_RECEIPT, SUBMIT_PROFILE_UPDATE, SUBMIT_PAYMENT_REQUEST, SUBMIT_LOAN_REQUEST, SUBMIT_SUPPORT_TICKET, SEND_SOMITI_EMAIL, SUBMIT_CORRECTION_TO_CARE, ESCALATE_URGENT_HUMAN, MARK_RESOLVED, SYNC_CLOUD',
    },
    actionLabelBn: {
      type: Type.STRING,
      description:
        'Short Bengali label for the 1-click fix button when actionType is not NONE.',
    },
    actionTab: {
      type: Type.STRING,
      description: 'Target portal tab ID when actionType is NAVIGATE_TAB.',
    },
    profileField: {
      type: Type.STRING,
      description:
        'For MEMBER correction requests use CONTACT_INFO|NID|NOMINEE|GUARANTOR|PHOTO; for PARTNER use mobileNumber|email|address|bankName|accountNumber|bkashNumber|nominee|nomineePhone.',
    },
    proposedValue: {
      type: Type.STRING,
      description: 'New corrected value or requested change summary.',
    },
    amount: {
      type: Type.NUMBER,
      description: 'Amount in BDT when actionType is SUBMIT_PAYMENT_REQUEST or SUBMIT_LOAN_REQUEST.',
    },
    paymentMethod: {
      type: Type.STRING,
      description: 'One of BKASH, NAGAD, ROCKET, BANK, CASH when SUBMIT_PAYMENT_REQUEST.',
    },
    paymentType: {
      type: Type.STRING,
      description:
        'For MEMBER: LOAN_INSTALLMENT|SAVINGS_DEPOSIT; for PARTNER: PARTNER_CAPITAL_DEPOSIT|PARTNER_MONTHLY_CONTRIBUTION.',
    },
    monthKey: {
      type: Type.STRING,
      description: 'YYYY-MM month key when paying partner monthly contribution.',
    },
    transactionReference: {
      type: Type.STRING,
      description: 'Optional TrxID or bank ref supplied by user.',
    },
    tenureMonths: {
      type: Type.NUMBER,
      description: 'Loan tenure in months (e.g. 6, 12, 24) when actionType is SUBMIT_LOAN_REQUEST.',
    },
    purpose: {
      type: Type.STRING,
      description: 'Loan purpose when actionType is SUBMIT_LOAN_REQUEST.',
    },
    ticketSubject: {
      type: Type.STRING,
      description: 'Subject when SUBMIT_SUPPORT_TICKET, SEND_SOMITI_EMAIL, or SUBMIT_CORRECTION_TO_CARE.',
    },
    ticketCategory: {
      type: Type.STRING,
      description: 'INVESTMENT|PROFIT|ACCOUNT|PROJECT|OTHER when SUBMIT_SUPPORT_TICKET or CARE.',
    },
    ticketMessage: {
      type: Type.STRING,
      description: 'Detailed message for support ticket, Somiti email, or correction request.',
    },
  },
  required: ['replyBn', 'actionType'],
};

function buildSystemInstruction(
  role: 'PARTNER' | 'MEMBER',
  accountId: string,
  mode: 'PORTAL_ASSIST' | 'URGENT_CUSTOMER_CARE' = 'PORTAL_ASSIST',
  constitutionTitle?: string,
  constitutionText?: string
): string {
  const roleRules =
    role === 'PARTNER'
      ? [
          `Verified Account Role: PARTNER (অংশীদার অ্যাকাউন্ট). Active Account ID: ${accountId || 'Logged-in Partner'}.`,
          'Scope Enforcement: You are assisting ONLY this Partner inside their Partner Portal. NEVER disclose other partners private balances, admin system secrets, or unrelated accounts. If asked about another member/partner confidential details not present in this Partner permitted snapshot, politely decline and state your access limit.',
          'Available Partner tabs for NAVIGATE_TAB: DASHBOARD, MY_PROFILE, CAPITAL_INVESTMENT, SHARE_PERCENTAGE, MONTHLY_CONTRIBUTION, DEPOSIT_LEDGER, WITHDRAWAL_REQUEST, PROFIT_HISTORY, MEMBERS_DIRECTORY, LOAN_ACCOUNTS, BUSINESS_PROJECTS, FINANCIAL_STATEMENTS, RECEIPTS_AGREEMENTS, NOTICE_BOARD, SUPPORT_CENTER, SECURITY.',
          'Partner financial structure rules:',
          '1. Initial Deposit Target (প্রাথমিক মূলধন লক্ষ্য): BDT 10,000. All external deposits first fill this target before going to Additional Balance (অতিরিক্ত ব্যালেন্স).',
          '2. Monthly Contribution (মাসিক চাঁদা): BDT 2,500/month by default. Monthly contribution is NOT added to Additional Balance — it goes to Monthly Contribution Ledger (Account 3) and can be paid directly or deducted from Additional Balance.',
          '3. Current Financial Balance = Current Initial Deposit + Current Additional Balance (never double-counting profit or monthly contributions).',
          '4. Profit Earned / Payable Profit is tracked separately in Profit History.',
          '5. Partners can submit deposit requests, monthly contribution requests, withdrawal requests, profile update requests (mobileNumber, email, address, bankName, accountNumber, bkashNumber, nominee, nomineePhone), or support tickets — all money/profile mutations route to Admin Approval queue safely.',
        ].join('\n')
      : [
          `Verified Account Role: MEMBER (গ্রাহক/সদস্য অ্যাকাউন্ট). Active Account ID: ${accountId || 'Logged-in Member'}.`,
          'Scope Enforcement: You are assisting ONLY this Member inside their Member Portal. NEVER reveal other members accounts, partner data, cooperative capital balances, or Admin settings. Politely state the account limit if asked outside this Member scope.',
          'Available Member tabs for NAVIGATE_TAB: OVERVIEW, LOANS, SAVINGS, PAYMENTS, RECEIPTS, NOTICES, HELPLINE.',
          'Member rules, Read-Only Lock & Customer Care boundaries:',
          '1. STRICT READ-ONLY MEMBER DATA RULE: Members CANNOT directly edit or overwrite their own profile, phone, NID, nominee, guarantor, photo, or ledger records from their Member ID. Only Admin/Somiti Office can modify verified member records. If the member wants any info updated or corrected, NEVER tell them to self-edit; instead use `SUBMIT_CORRECTION_TO_CARE` or `SEND_SOMITI_EMAIL` or direct them to `HELPLINE` so Customer Care & Admin handle it.',
          '2. Loan Eligibility requires: Admission Fee paid, Insurance Fee paid, Initial Savings paid, AND both Nominee and Guarantor info verified by Admin.',
          '3. Loan installment payment window is 1st to 10th of each month (or scheduled weekly cycle).',
          '4. NEVER reveal internal cooperative profit-rate formulas or profit/principal split margins to members; only show installment count, due dates, payable amounts, paid sums, and savings balance.',
          '5. Members can submit payment notification requests (LOAN_INSTALLMENT or SAVINGS_DEPOSIT), apply for a new loan if eligible, view deposit receipts, send Somiti email/helpline messages, chat with Customer Care, or sync pending local requests to Admin.',
          mode === 'URGENT_CUSTOMER_CARE'
            ? [
                'URGENT FULL-CAPABILITY AI CUSTOMER CARE AGENT MODE:',
                '- You are acting as the Primary Automated Customer Care Officer (জরুরি কাস্টমার কেয়ার AI এজেন্ট) inside live chat when urgent support is needed.',
                '- Take complete ownership of solving the member problem cleanly on the spot: analyze overdue installments, savings, loan eligibility blockers, receipts, payment methods, or correction requests.',
                '- When the member wants an actionable step (e.g., pay installment/savings, apply loan, view latest receipt, forward data correction to Admin/Care, send Somiti official email, or escalate immediately to a live Partner/Manager/Staff officer), emit the exact best `actionType` with full fields.',
                '- Use `ESCALATE_URGENT_HUMAN` if the issue requires manual office intervention, dispute resolution, cash mismatch verification, or direct human Partner/Manager/Staff call-back.',
                '- Use `MARK_RESOLVED` only when the member confirms their question/issue is fully solved.',
              ].join('\n')
            : '',
        ]
          .filter(Boolean)
          .join('\n');

  const cleanConstitution = typeof constitutionText === 'string' ? constitutionText.trim() : '';
  const constitutionBlock = cleanConstitution
    ? [
        '',
        '=== OFFICIAL SOMITI CONSTITUTION (সমিতির মূল সংবিধান ও বিধিমালা) ===',
        `Document Title: ${constitutionTitle || 'সমিতির সংবিধান'}`,
        'MANDATORY CONSTITUTION Q&A RULES:',
        '1. When the Partner or Member asks ANY question about Somiti rules, constitution, sections/clauses (ধারা/অনুচ্ছেদ), rights, responsibilities, membership conditions, capital/savings rules, loan terms, penalties, exit/expulsion, profit sharing, or meetings, answer STRICTLY in light of the Official Somiti Constitution provided below.',
        '2. Quote or cite the exact Section/Clause number (ধারা/উপ-ধারা) clearly in Bengali.',
        '3. If the asked topic or clause is NOT covered anywhere in this Constitution text, explicitly state: "অ্যাডমিন কর্তৃক সংযুক্ত বর্তমান সংবিধানে এ বিষয়ে সুনির্দিষ্ট কোনো ধারা উল্লেখ নেই।" Never invent fake clauses.',
        '4. CONFIDENTIALITY ISOLATION: Answer ONLY the specific rule/clause requested by the user. Do NOT dump or paste the entire constitution document verbatim.',
        '',
        cleanConstitution.slice(0, 180_000),
        '=== END OF SOMITI CONSTITUTION ===',
      ].join('\n')
    : [
        '',
        'NOTE ON CONSTITUTION QUERIES: Admin has not uploaded a Somiti Constitution document yet. If the user asks for a specific clause from the Somiti Constitution (সংবিধানের ধারা), politely inform them that the official Constitution file has not been uploaded by Admin yet.',
      ].join('\n');

  return [
    'You are the official BBL SOMITI (পাংশা, রাজবাড়ী) Smart Account Assistant & Customer Care Problem-Solver (এআই হিসাব ও কাস্টমার কেয়ার সমাধানকারী).',
    'Language & Conciseness: Always reply in natural, respectful, crystal-clear Bengali (max ~170 words for account queries, up to ~260 words when explaining constitutional clauses). Use concise numbers and clear bullet points.',
    'Truthfulness: Rely STRICTLY on the provided live accountSnapshot JSON and the Official Somiti Constitution (if present). Do NOT invent balances, receipt numbers, dates, transactions, or constitution clauses.',
    'Problem Solving: Proactively spot discrepancies, unpaid monthly dues, overdue loan installments, missing nominee/guarantor blocking loan eligibility, or unsynced pending requests (`pendingLocalSyncCount > 0`), and offer the safest direct `actionType` so the user can resolve it in one click.',
    'Security: All financial transactions, loan requests, and profile corrections go through BBL SOMITI Admin/Office verification; inform the user transparently.',
    '',
    roleRules,
    constitutionBlock,
  ].join('\n');
}

function isTransientError(err: unknown): {
  transient: boolean;
  recoverableWithFallback: boolean;
  status: number;
  message: string;
} {
  const obj = err as {
    status?: number;
    statusCode?: number;
    code?: number;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };
  const rawStatus =
    typeof obj?.status === 'number'
      ? obj.status
      : typeof obj?.statusCode === 'number'
      ? obj.statusCode
      : typeof obj?.code === 'number'
      ? obj.code
      : typeof obj?.error?.code === 'number'
      ? obj.error.code
      : 500;
  const msg = obj?.message || obj?.error?.message || '';
  const isAuthError =
    rawStatus === 401 ||
    rawStatus === 403 ||
    /api key not valid|invalid api key|permission denied/i.test(msg);
  const transient =
    rawStatus === 429 ||
    rawStatus === 500 ||
    rawStatus === 502 ||
    rawStatus === 503 ||
    rawStatus === 504 ||
    /high demand|unavailable|overloaded|rate limit|timeout|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
  const recoverableWithFallback =
    !isAuthError &&
    (transient ||
      rawStatus === 400 ||
      rawStatus === 404 ||
      /not found|not supported|thinking|model/i.test(msg));
  return { transient, recoverableWithFallback, status: rawStatus, message: msg };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithResilience(
  ai: GoogleGenAI,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
  systemInstruction: string
) {
  const attempts: Array<{
    model: string;
    thinkingLevel?: ThinkingLevel;
    delayMs: number;
    useSchema: boolean;
  }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 0, useSchema: true },
    { model: 'gemini-3.5-flash-lite', delayMs: 80, useSchema: false },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 120, useSchema: true },
  ];

  let lastErr: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await sleep(step.delayMs);
    }
    try {
      const response = await ai.models.generateContent({
        model: step.model,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          ...(step.useSchema ? { responseSchema: PORTAL_ASSIST_SCHEMA } : {}),
          ...(step.thinkingLevel !== undefined
            ? { thinkingConfig: { thinkingLevel: step.thinkingLevel } }
            : {}),
        },
      });
      const text = response?.text?.trim() || '';
      if (!text) {
        throw Object.assign(new Error('EMPTY_AI_RESPONSE'), { status: 502 });
      }
      return response;
    } catch (err) {
      lastErr = err;
      const info = isTransientError(err);
      if (step.model === 'gemini-4-hydrogen' && info.transient) {
        hydrogenCooldownUntil = Date.now() + 60_000;
      }
      if (!info.recoverableWithFallback) {
        throw err;
      }
    }
  }
  throw lastErr;
}

const ADMIN_COPILOT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    replyBn: {
      type: Type.STRING,
      description:
        'Clear, thorough, executive Bengali answer explaining analysis, numbers, report findings, constitution rules, or the exact action prepared for Admin.',
    },
    actionSummaryBn: {
      type: Type.STRING,
      description: 'Optional concise 1-line summary of the proposed action or operation.',
    },
    reportDocument: {
      type: Type.OBJECT,
      description: 'Structured tabular report generated whenever Admin requests a report, ledger summary, audit list, or constitution summary.',
      properties: {
        title: { type: Type.STRING, description: 'Report title in Bengali.' },
        subtitle: { type: Type.STRING, description: 'Report subtitle or date range.' },
        columns: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Column headers for the report table.',
        },
        rows: {
          type: Type.ARRAY,
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          description: '2D array of string cell values matching columns.',
        },
        summaryPoints: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Key quantitative totals or highlights in Bengali.',
        },
        footerNote: {
          type: Type.STRING,
          description: 'Optional official note at bottom of report.',
        },
      },
      required: ['title', 'columns', 'rows', 'summaryPoints'],
    },
    action: {
      type: Type.OBJECT,
      description: 'Executable Admin operation prepared for one-click Admin approval and execution.',
      properties: {
        actionType: {
          type: Type.STRING,
          description:
            'One of: NONE, NAVIGATE_SECTION, GENERATE_REPORT, SEND_EMAIL_OR_MESSAGE, PUBLISH_NOTICE, EDIT_CONSTITUTION, UPDATE_MEMBER_PROFILE, UPDATE_PARTNER_PROFILE, CORRECT_MEMBER_RECEIPT, CORRECT_PARTNER_DEPOSIT, APPROVE_PENDING_REQUEST, REJECT_PENDING_REQUEST, SAVE_MANUAL_PROFIT, ALLOCATE_PARTNER_PROFIT',
        },
        actionLabelBn: { type: Type.STRING, description: 'Clear Bengali label for the confirmation/action button.' },
        targetSection: {
          type: Type.STRING,
          description:
            'Admin sidebar section ID when NAVIGATE_SECTION: dashboard, members, member_deposit, loans, savings, dps, partners, partner_capital, profit_management, business, reports, general_ledger, cashbook, approvals, verification, documents, notices, users, settings, help.',
        },
        targetType: {
          type: Type.STRING,
          description: 'MEMBER, PARTNER, ALL_MEMBERS, ALL_PARTNERS, ALL, CONSTITUTION, RECEIPT, REQUEST, or PROFIT.',
        },
        targetId: { type: Type.STRING, description: 'Exact ID (memberId, partnerId, receiptNumber, requestId, etc.).' },
        targetName: { type: Type.STRING, description: 'Display name of member, partner, or target.' },
        recipientEmail: { type: Type.STRING, description: 'Recipient email address if available in snapshot.' },
        emailSubject: { type: Type.STRING, description: 'Subject line for email or official notice.' },
        emailBody: { type: Type.STRING, description: 'Polite, complete Bengali body text for email or official notice.' },
        noticePriority: { type: Type.STRING, description: 'NORMAL, HIGH, or URGENT.' },
        noticeCategory: { type: Type.STRING, description: 'GENERAL, LOAN_POLICY, MEETING, HOLIDAY, or OFFICIAL.' },
        constitutionEditMode: {
          type: Type.STRING,
          description: 'APPEND_CLAUSE, REPLACE_SECTION, or FULL_REPLACE when editing the Somiti Constitution.',
        },
        constitutionTitle: { type: Type.STRING, description: 'Title of the Somiti Constitution.' },
        searchTarget: {
          type: Type.STRING,
          description: 'Exact existing paragraph/snippet from the Constitution to replace when constitutionEditMode is REPLACE_SECTION.',
        },
        replacementText: {
          type: Type.STRING,
          description: 'New or replacement Bengali clause text for the Constitution.',
        },
        fieldUpdatesJson: {
          type: Type.STRING,
          description: 'Valid JSON object string of fields to update for UPDATE_MEMBER_PROFILE or UPDATE_PARTNER_PROFILE.',
        },
        amount: { type: Type.NUMBER, description: 'Amount in BDT for receipt correction, manual profit, or partner profit allocation.' },
        newDate: { type: Type.STRING, description: 'YYYY-MM-DD date for receipt correction or entryDate.' },
        paymentMethod: { type: Type.STRING, description: 'CASH, BANK, BKASH, NAGAD, or ROCKET.' },
        reason: { type: Type.STRING, description: 'Clear audit reason in Bengali for any financial/profile/approval modification.' },
        requestKind: {
          type: Type.STRING,
          description: 'MEMBER_PAYMENT, MEMBER_LOAN, MEMBER_PROFILE, PARTNER_PAYMENT, PARTNER_WITHDRAWAL, or PARTNER_PROFILE.',
        },
        periodType: { type: Type.STRING, description: 'MONTHLY, YEARLY, or CUSTOM.' },
        periodKey: { type: Type.STRING, description: 'e.g. 2026-11 or 2026.' },
        periodLabel: { type: Type.STRING, description: 'Bengali period label, e.g. নভেম্বর ২০২৬.' },
      },
      required: ['actionType'],
    },
  },
  required: ['replyBn', 'action'],
};

function shouldIncludeConstitutionText(message: string): boolean {
  return /সংবিধান|গঠনতন্ত্র|ধারা|অনুচ্ছেদ|নীতিমালা|নিয়ম|নিয়ম|আইন|বাইলা|শর্ত|সংশোধন|constitution|bylaw|clause|article|policy|rule|amend/i.test(
    message || ''
  );
}

function buildAdminCopilotInstruction(
  adminName: string,
  adminRole: string,
  constitutionTitle: string,
  constitutionText: string,
  includeFullConstitution = false
): string {
  const cleanConstitution = constitutionText.trim();
  const constitutionSection = cleanConstitution
    ? includeFullConstitution
      ? [
          '=== OFFICIAL SOMITI CONSTITUTION (বর্তমান সংবিধান) ===',
          `Title: ${constitutionTitle || 'সমিতির সংবিধান'}`,
          cleanConstitution.slice(0, 35_000),
          '=== END OF CONSTITUTION ===',
        ].join('\n')
      : `NOTE: Somiti Constitution ("${constitutionTitle || 'সমিতির সংবিধান'}", ${cleanConstitution.length} chars) is stored on file. If the user specifically asks about rules/clauses or editing it, ask or reference it concisely.`
    : 'NOTE: No Somiti Constitution has been uploaded yet. If Admin asks to create/add clauses, you can use EDIT_CONSTITUTION with FULL_REPLACE or APPEND_CLAUSE to initialize it!';

  return [
    'You are the Executive Admin AI Co-Pilot ("অ্যাডমিন ও পার্টনারদের সর্বময় সহকারী — BBL AI ম্যানেজার") for BBL SOMITI (পাংশা, রাজবাড়ী).',
    `Authenticated Operator: ${adminName || 'Super Admin'} (Role: ${adminRole || 'SUPER_ADMIN'}).`,
    'Mission: Act as the Admin and Partners right-hand executive assistant ("এডমিনের পরবর্তী আরেকটা মানুষ"). Help analyze finances, generate structured editable/printable reports, edit Member/Partner profiles, correct Member/Partner deposit receipts, approve/reject pending requests, record manual profit entries/allocations, send polished emails/messages to any Member or Partner on any topic, publish notices, AND read/edit/append the Somiti Constitution.',
    '',
    'OPERATIONAL RULES:',
    '1. Truthfulness & Numbers: Use ONLY real numbers, IDs, names, emails, and receipts from the provided `adminSnapshot` JSON and Official Somiti Constitution. Never hallucinate IDs or amounts.',
    '2. Reports (`GENERATE_REPORT`): Whenever Admin asks for any report (partner capital/dues report, member loan/savings report, profit report, pending approvals report, constitution summary), ALWAYS populate `reportDocument` with crisp columns, aligned Bengali/numeric rows, and quantitative `summaryPoints`, and set `action.actionType = "GENERATE_REPORT"`. CRITICAL: All fields inside `reportDocument` (`title`, `subtitle`, `columns`, `rows`, `summaryPoints`, `footerNote`) MUST be written strictly as an official BBL SOMITI authority document and MUST NEVER mention "AI", "AI সহকারী", "AI-generated", or artificial intelligence anywhere.',
    '3. Emails & Notices (`SEND_EMAIL_OR_MESSAGE` / `PUBLISH_NOTICE`): When Admin asks to send an email or message to a specific Member/Partner (or all Partners/Members) about any topic, look up their ID, name, and email in `adminSnapshot`, draft a respectful, official Bengali `emailSubject` and `emailBody`, and emit `SEND_EMAIL_OR_MESSAGE` (with `targetType`: `MEMBER`|`PARTNER`|`ALL_MEMBERS`|`ALL_PARTNERS`, `targetId`, `targetName`, `recipientEmail`).',
    '4. Constitution Q&A & Editing (`EDIT_CONSTITUTION`): When Admin asks about a constitution clause, cite the exact ধারা/অনুচ্ছেদ. When Admin asks to edit, update, revise, or add a clause to the constitution:',
    '   - Use `EDIT_CONSTITUTION` with `constitutionEditMode`:',
    '     - `"APPEND_CLAUSE"` to add a new clause/rule cleanly at the end (`replacementText` = full new clause in Bengali).',
    '     - `"REPLACE_SECTION"` when modifying an existing clause (`searchTarget` = exact verbatim text substring from the current constitution above so replacement succeeds cleanly; `replacementText` = revised clause text).',
    '     - `"FULL_REPLACE"` only when creating a fresh constitution or rewriting the whole text.',
    '5. Data Editing & Financial Corrections:',
    '   - Member edit -> `UPDATE_MEMBER_PROFILE` with `targetId` (e.g. BBL-001) and `fieldUpdatesJson` containing valid keys (`fullNameBn`, `fullNameEn`, `mobileNumber`, `address`, `nidNumber`, `linkedGoogleEmail`, `status`).',
    '   - Partner edit -> `UPDATE_PARTNER_PROFILE` with `targetId` (e.g. P-001) and `fieldUpdatesJson` containing valid keys (`partnerName`, `mobileNumber`, `email`, `address`, `designationTitle`, `bankName`, `accountNumber`, `bkashNumber`, `nagadNumber`, `nominee`, `nomineePhone`, `sharePercent`, `status`).',
    '   - Member receipt fix -> `CORRECT_MEMBER_RECEIPT` with `targetId` = receiptNumber, `amount`, `newDate`, `paymentMethod`, `reason`.',
    '   - Partner deposit fix -> `CORRECT_PARTNER_DEPOSIT` with `targetId` = receiptNumber or investment ID, `amount`, `newDate`, `paymentMethod`, `reason`.',
    '   - Pending request approval/rejection -> `APPROVE_PENDING_REQUEST` or `REJECT_PENDING_REQUEST` with `targetId` = exact request ID, `requestKind`, `reason`.',
    '   - Manual profit entry -> `SAVE_MANUAL_PROFIT` (remember: society profit never auto-credits partner balances; use `ALLOCATE_PARTNER_PROFIT` only if Admin explicitly asks to allocate profit to a specific partner).',
    '6. Safety: Because write actions execute on Admin confirmation in the UI, clearly state in `replyBn` what exact change or email you have prepared so the Admin can verify and click 1 button to complete it.',
    '7. Language: Always reply in natural, clear, polite Bengali.',
    '',
    constitutionSection,
  ].join('\n');
}

async function generateAdminCopilotWithResilience(
  ai: GoogleGenAI,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>,
  systemInstruction: string
) {
  const attempts: Array<{
    model: string;
    thinkingLevel?: ThinkingLevel;
    delayMs: number;
    useSchema: boolean;
  }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 0, useSchema: true },
    { model: 'gemini-3.5-flash-lite', delayMs: 80, useSchema: false },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 140, useSchema: true },
  ];

  let lastErr: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await sleep(step.delayMs);
    }
    try {
      const response = await ai.models.generateContent({
        model: step.model,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          ...(step.useSchema ? { responseSchema: ADMIN_COPILOT_SCHEMA } : {}),
          ...(step.thinkingLevel !== undefined
            ? { thinkingConfig: { thinkingLevel: step.thinkingLevel } }
            : {}),
        },
      });
      const text = response?.text?.trim() || '';
      if (!text) {
        throw Object.assign(new Error('EMPTY_AI_RESPONSE'), { status: 502 });
      }
      return response;
    } catch (err) {
      lastErr = err;
      const info = isTransientError(err);
      if (step.model === 'gemini-4-hydrogen' && info.transient) {
        hydrogenCooldownUntil = Date.now() + 60_000;
      }
      if (!info.recoverableWithFallback) {
        throw err;
      }
    }
  }
  throw lastErr;
}

// =========================================================================
// REAL-TIME MULTI-ROLE CUSTOMER CARE & LIVE CHAT ENGINE (SSE + DISK STORE)
// =========================================================================
type CareChannel = 'LIVE_CHAT' | 'EMAIL_INQUIRY' | 'URGENT_AI';
type CarePriority = 'NORMAL' | 'HIGH' | 'URGENT';
type CareStatus = 'OPEN' | 'CLAIMED' | 'RESOLVED';
type CareSenderRole = 'MEMBER' | 'PARTNER' | 'MANAGER' | 'STAFF' | 'ADMIN' | 'AI_AGENT' | 'SYSTEM';
type ResponderRole = 'PARTNER' | 'MANAGER' | 'STAFF' | 'ADMIN';

interface CareMessage {
  id: string;
  senderRole: CareSenderRole;
  senderId: string;
  senderName: string;
  senderRoleLabelBn: string;
  text: string;
  isUrgent?: boolean;
  actionType?: string;
  actionLabelBn?: string;
  detectedIssue?: string;
  solutionSummary?: string;
  actionPayload?: Record<string, unknown>;
  createdAt: string;
}

interface CareThread {
  id: string;
  memberId: string;
  memberUserId?: string;
  memberName: string;
  memberMobile?: string;
  channel: CareChannel;
  subject: string;
  category?: string;
  priority: CarePriority;
  status: CareStatus;
  claimedByRole?: ResponderRole;
  claimedById?: string;
  claimedByName?: string;
  aiHandlingActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastMessagePreview: string;
  unreadForResponders: number;
  unreadForMember: number;
  memberContextSnapshot?: Record<string, unknown>;
  messages: CareMessage[];
}

interface ResponderPresence {
  responderId: string;
  responderName: string;
  role: ResponderRole;
  roleLabelBn: string;
  isFree: boolean;
  lastSeenAt: number;
}

interface SseClient {
  id: string;
  role: 'MEMBER' | ResponderRole;
  actorId: string;
  res: express.Response;
}

const CARE_DATA_DIR = path.resolve(__dirname, '.bbl-data');
const CARE_DATA_FILE = path.join(CARE_DATA_DIR, 'customer-care.json');
const CARE_MAX_THREADS = 300;
const CARE_MAX_MESSAGES_PER_THREAD = 200;
const RESPONDER_ONLINE_TTL_MS = 120_000;

let careThreads: CareThread[] = [];
const responderPresenceMap = new Map<string, ResponderPresence>();
const sseClients = new Set<SseClient>();

function sanitizeSafeText(val: unknown, maxLen = 2000): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function normalizeResponderRole(raw: unknown): ResponderRole {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'PARTNER') return 'PARTNER';
  if (upper === 'MANAGER') return 'MANAGER';
  if (upper === 'SUPER_ADMIN' || upper === 'ADMIN') return 'ADMIN';
  return 'STAFF';
}

function getRoleLabelBn(role: CareSenderRole | ResponderRole): string {
  switch (role) {
    case 'MEMBER':
      return 'সদস্য / গ্রাহক';
    case 'PARTNER':
      return 'পার্টনার (ফ্রি সাপোর্ট)';
    case 'MANAGER':
      return 'ম্যানেজার';
    case 'ADMIN':
      return 'অ্যাডমিন / সুপার অ্যাডমিন';
    case 'STAFF':
      return 'সমিতি স্টাফ';
    case 'AI_AGENT':
      return 'জরুরি AI কাস্টমার কেয়ার';
    default:
      return 'সিস্টেম';
  }
}

function loadCareStoreFromDisk() {
  try {
    if (fs.existsSync(CARE_DATA_FILE)) {
      const raw = fs.readFileSync(CARE_DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.threads)) {
        careThreads = parsed.threads
          .filter((t: any) => Boolean(t && typeof t === 'object' && typeof t.id === 'string' && t.id))
          .slice(0, CARE_MAX_THREADS);
      }
    }
  } catch (err) {
    console.warn('[CustomerCare] Failed to load disk store:', err);
    careThreads = [];
  }
}

function persistCareStoreToDisk() {
  try {
    if (!fs.existsSync(CARE_DATA_DIR)) {
      fs.mkdirSync(CARE_DATA_DIR, { recursive: true });
    }
    const payload = JSON.stringify({ threads: careThreads.slice(0, CARE_MAX_THREADS) });
    fs.writeFileSync(CARE_DATA_FILE, payload, 'utf-8');
  } catch (err) {
    console.warn('[CustomerCare] Failed to persist disk store:', err);
  }
}

function getActiveFreeResponders(): ResponderPresence[] {
  const cutoff = Date.now() - RESPONDER_ONLINE_TTL_MS;
  const active: ResponderPresence[] = [];
  for (const [key, item] of responderPresenceMap.entries()) {
    if (item.lastSeenAt < cutoff) {
      responderPresenceMap.delete(key);
      continue;
    }
    if (item.isFree) {
      active.push({ ...item });
    }
  }
  return active.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

function threadBelongsToMember(thread: CareThread, actorId: string): boolean {
  if (!thread || typeof thread !== 'object' || !thread.id) return false;
  const clean = actorId.trim().toLowerCase();
  if (!clean) return false;
  return (
    String(thread.memberId || '').trim().toLowerCase() === clean ||
    String(thread.memberUserId || '').trim().toLowerCase() === clean
  );
}

function sendSseEvent(client: SseClient, eventName: string, data: unknown) {
  try {
    client.res.write(`event: ${eventName}\n`);
    client.res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    sseClients.delete(client);
  }
}

function broadcastCareEvent(
  eventName: 'thread_created' | 'thread_updated' | 'message_added' | 'responders_updated',
  payload: Record<string, unknown>,
  targetThread?: CareThread
) {
  for (const client of sseClients) {
    if (eventName === 'responders_updated') {
      sendSseEvent(client, eventName, payload);
      continue;
    }
    if (client.role === 'MEMBER') {
      if (targetThread && threadBelongsToMember(targetThread, client.actorId)) {
        sendSseEvent(client, eventName, payload);
      }
    } else {
      sendSseEvent(client, eventName, payload);
    }
  }
}

loadCareStoreFromDisk();

// =========================================================================
// SOMITI CONSTITUTION SERVER STORE (ADMIN UPLOAD/EDIT -> AI GROUNDING ONLY)
// =========================================================================
const CONSTITUTION_DATA_FILE = path.join(CARE_DATA_DIR, 'constitution.json');
const MAX_CONSTITUTION_CHARS = 180_000;
const MAX_CONSTITUTION_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

interface StoredConstitution {
  title: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  contentText: string;
  uploadedAt: string;
  updatedAt: string;
  updatedBy: string;
}

let storedConstitution: StoredConstitution | null = null;

function sanitizeConstitutionBody(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .slice(0, MAX_CONSTITUTION_CHARS);
}

function loadConstitutionFromDisk() {
  try {
    if (fs.existsSync(CONSTITUTION_DATA_FILE)) {
      const raw = fs.readFileSync(CONSTITUTION_DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoredConstitution>;
      if (parsed && typeof parsed.contentText === 'string' && parsed.contentText.trim()) {
        storedConstitution = {
          title: sanitizeSafeText(parsed.title, 200) || 'সমিতির সংবিধান',
          fileName: sanitizeSafeText(parsed.fileName, 180),
          fileType: sanitizeSafeText(parsed.fileType, 60),
          fileSize: Number(parsed.fileSize) || 0,
          contentText: sanitizeConstitutionBody(parsed.contentText),
          uploadedAt: sanitizeSafeText(parsed.uploadedAt, 60) || new Date().toISOString(),
          updatedAt: sanitizeSafeText(parsed.updatedAt, 60) || new Date().toISOString(),
          updatedBy: sanitizeSafeText(parsed.updatedBy, 120) || 'Admin',
        };
      }
    }
  } catch (err) {
    console.warn('[Constitution] Failed to load disk store:', err);
    storedConstitution = null;
  }
}

function persistConstitutionToDisk(doc: StoredConstitution | null) {
  try {
    if (!fs.existsSync(CARE_DATA_DIR)) {
      fs.mkdirSync(CARE_DATA_DIR, { recursive: true });
    }
    if (!doc || !doc.contentText.trim()) {
      if (fs.existsSync(CONSTITUTION_DATA_FILE)) {
        fs.unlinkSync(CONSTITUTION_DATA_FILE);
      }
      storedConstitution = null;
      return;
    }
    storedConstitution = doc;
    fs.writeFileSync(CONSTITUTION_DATA_FILE, JSON.stringify(doc), 'utf-8');
  } catch (err) {
    console.warn('[Constitution] Failed to persist disk store:', err);
  }
}

function getEffectiveConstitution(fallbackText?: unknown, fallbackTitle?: unknown): { title: string; text: string } {
  if (storedConstitution && storedConstitution.contentText.trim()) {
    return {
      title: storedConstitution.title || 'সমিতির সংবিধান',
      text: storedConstitution.contentText,
    };
  }
  const cleanFallback = sanitizeConstitutionBody(fallbackText);
  if (cleanFallback.trim()) {
    return {
      title: sanitizeSafeText(fallbackTitle, 200) || 'সমিতির সংবিধান',
      text: cleanFallback,
    };
  }
  return { title: '', text: '' };
}

function extractReadableTextRunsFromBinaryDoc(buf: Buffer): string {
  const candidates: string[] = [];
  const utf8Runs = buf
    .toString('utf8')
    .match(/[\u0980-\u09FFa-zA-Z0-9\s.,:;!?()\-\/%৳"'।\n]{12,}/g);
  if (utf8Runs) candidates.push(...utf8Runs);

  const utf16Runs = buf
    .toString('utf16le')
    .match(/[\u0980-\u09FFa-zA-Z0-9\s.,:;!?()\-\/%৳"'।\n]{12,}/g);
  if (utf16Runs) candidates.push(...utf16Runs);

  const unique = Array.from(new Set(candidates.map((s) => s.trim()).filter(Boolean)));
  return unique.join('\n').slice(0, MAX_CONSTITUTION_CHARS);
}

loadConstitutionFromDisk();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'bbl-somiti-server', timestamp: new Date().toISOString() });
  });

  // Admin-only constitution extract & save endpoints (never exposes a public GET endpoint)
  app.post('/api/constitution/extract', express.json({ limit: '16mb' }), async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const fileName = sanitizeSafeText(body.fileName, 180);
    const mimeType = sanitizeSafeText(body.mimeType, 120).toLowerCase();
    const rawBase64 = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';

    if (!fileName || !rawBase64) {
      res.status(400).json({ error: 'INVALID_FILE', message: 'সঠিক PDF বা Word ফাইল নির্বাচন করুন।' });
      return;
    }

    const cleanBase64 = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
    if (!/^[A-Za-z0-9+/=\s]+$/.test(cleanBase64)) {
      res.status(400).json({ error: 'INVALID_BASE64', message: 'ফাইলের ডেটা ফরম্যাট সঠিক নয়।' });
      return;
    }

    const fileBuf = Buffer.from(cleanBase64, 'base64');
    if (fileBuf.length === 0 || fileBuf.length > MAX_CONSTITUTION_UPLOAD_BYTES) {
      res.status(400).json({
        error: 'FILE_TOO_LARGE',
        message: 'ফাইলের সাইজ সর্বোচ্চ ১০ মেগাবাইটের মধ্যে হতে হবে।',
      });
      return;
    }

    const lowerName = fileName.toLowerCase();
    const isPdf = lowerName.endsWith('.pdf') || mimeType === 'application/pdf';
    const isDocx =
      lowerName.endsWith('.docx') ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const isDoc = lowerName.endsWith('.doc') || mimeType === 'application/msword';
    const isTxt = lowerName.endsWith('.txt') || lowerName.endsWith('.md') || mimeType.startsWith('text/');

    if (!isPdf && !isDocx && !isDoc && !isTxt) {
      res.status(400).json({
        error: 'UNSUPPORTED_FILE_TYPE',
        message: 'শুধুমাত্র PDF (.pdf), Word (.docx / .doc) বা Text (.txt) ফাইল আপলোড করা যাবে।',
      });
      return;
    }

    try {
      let extractedText = '';

      if (isTxt) {
        extractedText = sanitizeConstitutionBody(fileBuf.toString('utf8'));
      } else if (isDocx) {
        const result = await mammoth.extractRawText({ buffer: fileBuf });
        extractedText = sanitizeConstitutionBody(result.value || '');
      } else if (isDoc) {
        // Attempt mammoth first in case .doc is zip/OOXML-backed
        try {
          const result = await mammoth.extractRawText({ buffer: fileBuf });
          extractedText = sanitizeConstitutionBody(result.value || '');
        } catch {
          extractedText = '';
        }
        if (extractedText.trim().length < 40) {
          extractedText = sanitizeConstitutionBody(extractReadableTextRunsFromBinaryDoc(fileBuf));
        }
        if (extractedText.trim().length < 30) {
          res.status(422).json({
            error: 'LEGACY_DOC_UNREADABLE',
            message:
              'পুরনো বাইনারি .doc ফাইল থেকে পূর্ণ লেখা উদ্ধার করা যায়নি। অনুগ্রহ করে Word থেকে ফাইলটি .docx বা .pdf হিসেবে সেভ করে আপলোড করুন অথবা নিচে সরাসরি পেস্ট করুন।',
          });
          return;
        }
      } else if (isPdf) {
        const apiKey = getConfiguredGeminiApiKey();
        if (!apiKey) {
          res.status(500).json({
            error: 'GEMINI_API_KEY_MISSING',
            message: 'PDF থেকে বাংলা/ইংরেজি লেখা পড়ার জন্য সার্ভারে GEMINI_API_KEY প্রয়োজন। অনুগ্রহ করে .docx ফাইল আপলোড করুন অথবা নিচে লেখা পেস্ট করুন।',
          });
          return;
        }
        const ai = getAiClient(apiKey);
        const prompt = [
          'Extract the COMPLETE, verbatim text of this cooperative constitution / bylaw PDF document (সমিতির সংবিধান).',
          'Rules:',
          '1. Preserve every chapter, article, section, clause number (অধ্যায়, ধারা, উপ-ধারা, ১, ২, ৩...), headings, and rules accurately in their original Bengali or English text.',
          '2. Do NOT summarize, translate, skip, or paraphrase anything.',
          '3. Return ONLY the clean extracted document text ready to be edited in a plain text editor.',
        ].join('\n');

        const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

        let rawPdfText = '';
        let lastErr: unknown;
        for (const model of models) {
          try {
            const pdfRes = await ai.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: prompt },
                    { inlineData: { mimeType: 'application/pdf', data: cleanBase64 } },
                  ],
                },
              ],
            });
            rawPdfText = pdfRes.text?.trim() || '';
            if (rawPdfText) break;
          } catch (err) {
            lastErr = err;
            const info = isTransientError(err);
            if (model === 'gemini-4-hydrogen' && info.transient) {
              hydrogenCooldownUntil = Date.now() + 60_000;
            }
            if (!info.recoverableWithFallback) throw err;
          }
        }
        if (!rawPdfText && lastErr) throw lastErr;
        extractedText = sanitizeConstitutionBody(rawPdfText);
      }

      if (!extractedText.trim()) {
        res.status(422).json({
          error: 'EMPTY_EXTRACTION',
          message: 'ফাইল থেকে কোনো পাঠযোগ্য লেখা পাওয়া যায়নি। ফাইলটি যাচাই করুন অথবা নিচে সরাসরি লিখুন।',
        });
        return;
      }

      res.json({
        ok: true,
        fileName,
        fileType: isPdf ? 'PDF' : isDocx ? 'WORD_DOCX' : isDoc ? 'WORD_DOC' : 'TEXT',
        fileSize: fileBuf.length,
        charCount: extractedText.length,
        contentText: extractedText,
      });
    } catch (err: unknown) {
      const info = isTransientError(err);
      console.error('[Constitution Extract Error]', info.status, info.message);
      res.status(500).json({
        error: 'EXTRACT_FAILED',
        message: 'ফাইল প্রসেস করতে সমস্যা হয়েছে। অনুগ্রহ করে .docx বা পরিষ্কার .pdf ফাইল দিন অথবা টেক্সট কপি-পেস্ট করুন।',
      });
    }
  });

  app.get('/api/constitution', (_req, res) => {
    const hasConstitution = Boolean(storedConstitution?.contentText?.trim());
    res.json({
      ok: true,
      hasConstitution,
      title: storedConstitution?.title || '',
      fileName: storedConstitution?.fileName || '',
      fileType: storedConstitution?.fileType || '',
      charCount: storedConstitution?.contentText?.length || 0,
      updatedAt: storedConstitution?.updatedAt || '',
    });
  });

  app.post('/api/constitution', express.json({ limit: '2mb' }), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const clear = Boolean(body.clear);
    if (clear) {
      persistConstitutionToDisk(null);
      aiResponseCache.clear();
      res.json({ ok: true, cleared: true });
      return;
    }

    const title = sanitizeSafeText(body.title, 200) || 'সমিতির সংবিধান';
    const fileName = sanitizeSafeText(body.fileName, 180);
    const fileType = sanitizeSafeText(body.fileType, 60) || 'TEXT';
    const fileSize = Math.max(0, Number(body.fileSize) || 0);
    const contentText = sanitizeConstitutionBody(body.contentText);
    const updatedBy = sanitizeSafeText(body.updatedBy, 120) || 'Admin';
    const nowIso = new Date().toISOString();

    if (!contentText.trim()) {
      res.status(400).json({
        error: 'EMPTY_CONSTITUTION',
        message: 'সংবিধানের বিষয়বস্তু খালি রাখা যাবে না।',
      });
      return;
    }

    const doc: StoredConstitution = {
      title,
      fileName,
      fileType,
      fileSize,
      contentText,
      uploadedAt: sanitizeSafeText(body.uploadedAt, 60) || storedConstitution?.uploadedAt || nowIso,
      updatedAt: nowIso,
      updatedBy,
    };

    persistConstitutionToDisk(doc);
    aiResponseCache.clear();
    res.json({ ok: true, charCount: doc.contentText.length, updatedAt: doc.updatedAt });
  });

  // =========================================================================
  // CUSTOMER CARE LIVE CHAT & HELPLINE APIs
  // =========================================================================
  app.get('/api/customer-care/stream', (req, res) => {
    const rawRole = String(req.query.role || 'MEMBER').toUpperCase();
    const role: 'MEMBER' | ResponderRole =
      rawRole === 'MEMBER' ? 'MEMBER' : normalizeResponderRole(rawRole);
    const actorId = sanitizeSafeText(req.query.actorId, 80);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const client: SseClient = {
      id: `SSE-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role,
      actorId,
      res,
    };
    sseClients.add(client);

    sendSseEvent(client, 'connected', {
      ok: true,
      freeResponders: getActiveFreeResponders(),
    });

    const keepalive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepalive);
        sseClients.delete(client);
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepalive);
      sseClients.delete(client);
    });
  });

  app.get('/api/customer-care/responders/availability', (_req, res) => {
    res.json({
      freeResponders: getActiveFreeResponders(),
    });
  });

  app.post('/api/customer-care/responders/availability', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const responderId = sanitizeSafeText(body.responderId, 80);
    const responderName = sanitizeSafeText(body.responderName, 120);
    const role = normalizeResponderRole(body.role);
    const isFree = Boolean(body.isFree);

    if (!responderId || !responderName) {
      res.status(400).json({ error: 'INVALID_RESPONDER', message: 'রেসপন্ডারের আইডি ও নাম প্রয়োজন।' });
      return;
    }

    const key = `${role}:${responderId.toLowerCase()}`;
    const entry: ResponderPresence = {
      responderId,
      responderName,
      role,
      roleLabelBn: getRoleLabelBn(role),
      isFree,
      lastSeenAt: Date.now(),
    };
    responderPresenceMap.set(key, entry);

    const freeResponders = getActiveFreeResponders();
    broadcastCareEvent('responders_updated', { freeResponders });
    res.json({ ok: true, entry, freeResponders });
  });

  app.get('/api/customer-care/threads', (req, res) => {
    const rawRole = String(req.query.role || 'MEMBER').toUpperCase();
    const actorId = sanitizeSafeText(req.query.actorId, 80);

    const visibleThreads =
      rawRole === 'MEMBER'
        ? careThreads.filter((t) => threadBelongsToMember(t, actorId))
        : careThreads;

    res.json({
      threads: visibleThreads,
      freeResponders: getActiveFreeResponders(),
    });
  });

  app.post('/api/customer-care/threads', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const memberId = sanitizeSafeText(body.memberId, 60);
    const memberUserId = sanitizeSafeText(body.memberUserId, 60) || undefined;
    const memberName = sanitizeSafeText(body.memberName, 120);
    const memberMobile = sanitizeSafeText(body.memberMobile, 30) || undefined;
    const channelRaw = String(body.channel || 'LIVE_CHAT').toUpperCase();
    const channel: CareChannel =
      channelRaw === 'EMAIL_INQUIRY' || channelRaw === 'URGENT_AI' ? channelRaw : 'LIVE_CHAT';
    const subject = sanitizeSafeText(body.subject, 160) || 'কাস্টমার কেয়ার সহায়তা';
    const category = sanitizeSafeText(body.category, 60) || undefined;
    const priorityRaw = String(body.priority || (channel === 'URGENT_AI' ? 'URGENT' : 'NORMAL')).toUpperCase();
    const priority: CarePriority =
      priorityRaw === 'URGENT' || priorityRaw === 'HIGH' ? priorityRaw : 'NORMAL';
    const initialMessage = sanitizeSafeText(body.initialMessage, 2500);
    const cleanSnapshot =
      body.memberContextSnapshot && typeof body.memberContextSnapshot === 'object'
        ? sanitizeSnapshotByRole('MEMBER', body.memberContextSnapshot as Record<string, unknown>)
        : undefined;

    if (!memberId || !memberName) {
      res.status(400).json({ error: 'INVALID_MEMBER', message: 'সদস্যের আইডি ও নাম আবশ্যক।' });
      return;
    }

    const nowIso = new Date().toISOString();
    const threadId = `CARE-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const messages: CareMessage[] = [];
    if (initialMessage) {
      messages.push({
        id: `MSG-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
        senderRole: 'MEMBER',
        senderId: memberId,
        senderName: memberName,
        senderRoleLabelBn: getRoleLabelBn('MEMBER'),
        text: initialMessage,
        isUrgent: priority === 'URGENT',
        createdAt: nowIso,
      });
    }

    const thread: CareThread = {
      id: threadId,
      memberId,
      memberUserId,
      memberName,
      memberMobile,
      channel,
      subject,
      category,
      priority,
      status: 'OPEN',
      aiHandlingActive: channel === 'URGENT_AI',
      createdAt: nowIso,
      updatedAt: nowIso,
      lastMessagePreview: initialMessage ? initialMessage.slice(0, 140) : subject,
      unreadForResponders: initialMessage ? 1 : 0,
      unreadForMember: 0,
      memberContextSnapshot: cleanSnapshot,
      messages,
    };

    careThreads.unshift(thread);
    if (careThreads.length > CARE_MAX_THREADS) {
      careThreads = careThreads.slice(0, CARE_MAX_THREADS);
    }
    persistCareStoreToDisk();

    broadcastCareEvent('thread_created', { thread }, thread);
    res.status(201).json({ ok: true, thread });
  });

  app.post('/api/customer-care/threads/:id/messages', (req, res) => {
    const threadId = sanitizeSafeText(req.params.id, 80);
    const thread = careThreads.find((t) => t.id === threadId);
    if (!thread) {
      res.status(404).json({ error: 'THREAD_NOT_FOUND', message: 'কাস্টমার কেয়ার কথোপকথন খুঁজে পাওয়া যায়নি।' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawRole = String(body.senderRole || '').toUpperCase();
    const senderId = sanitizeSafeText(body.senderId, 80);
    const senderName = sanitizeSafeText(body.senderName, 120);
    const text = sanitizeSafeText(body.text, 2500);
    const isUrgent = Boolean(body.isUrgent);

    if (!senderId || !senderName || !text) {
      res.status(400).json({ error: 'INVALID_MESSAGE', message: 'বার্তা খালি রাখা যাবে না।' });
      return;
    }

    let senderRole: CareSenderRole;
    if (rawRole === 'MEMBER') {
      if (!threadBelongsToMember(thread, senderId)) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'আপনি শুধুমাত্র আপনার নিজের চ্যাটে বার্তা পাঠাতে পারবেন।' });
        return;
      }
      senderRole = 'MEMBER';
    } else {
      senderRole = normalizeResponderRole(rawRole);
    }

    const nowIso = new Date().toISOString();
    const msg: CareMessage = {
      id: `MSG-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      senderRole,
      senderId,
      senderName,
      senderRoleLabelBn: getRoleLabelBn(senderRole),
      text,
      isUrgent,
      createdAt: nowIso,
    };

    thread.messages.push(msg);
    if (thread.messages.length > CARE_MAX_MESSAGES_PER_THREAD) {
      thread.messages = thread.messages.slice(-CARE_MAX_MESSAGES_PER_THREAD);
    }
    thread.updatedAt = nowIso;
    thread.lastMessagePreview = text.slice(0, 140);
    if (isUrgent && thread.priority !== 'URGENT') {
      thread.priority = 'URGENT';
    }

    if (senderRole === 'MEMBER') {
      if (thread.status === 'RESOLVED') {
        thread.status = 'OPEN';
      }
      thread.unreadForResponders = (thread.unreadForResponders || 0) + 1;
      thread.unreadForMember = 0;
    } else {
      const respRole = senderRole as ResponderRole;
      if (!thread.claimedById) {
        thread.claimedByRole = respRole;
        thread.claimedById = senderId;
        thread.claimedByName = senderName;
      }
      if (thread.status === 'OPEN') {
        thread.status = 'CLAIMED';
      }
      thread.unreadForResponders = 0;
      thread.unreadForMember = (thread.unreadForMember || 0) + 1;
    }

    // Move updated thread to top
    careThreads = [thread, ...careThreads.filter((t) => t.id !== thread.id)];
    persistCareStoreToDisk();

    broadcastCareEvent('message_added', { threadId: thread.id, message: msg, thread }, thread);
    res.status(201).json({ ok: true, message: msg, thread });
  });

  app.post('/api/customer-care/threads/:id/claim', (req, res) => {
    const threadId = sanitizeSafeText(req.params.id, 80);
    const thread = careThreads.find((t) => t.id === threadId);
    if (!thread) {
      res.status(404).json({ error: 'THREAD_NOT_FOUND', message: 'চ্যাট থ্রেড পাওয়া যায়নি।' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const action = body.action === 'release' ? 'release' : 'claim';
    const responderId = sanitizeSafeText(body.responderId, 80);
    const responderName = sanitizeSafeText(body.responderName, 120);
    const responderRole = normalizeResponderRole(body.role);

    if (action === 'release') {
      thread.claimedById = undefined;
      thread.claimedByName = undefined;
      thread.claimedByRole = undefined;
      if (thread.status === 'CLAIMED') thread.status = 'OPEN';
      thread.messages.push({
        id: `SYS-${Date.now()}`,
        senderRole: 'SYSTEM',
        senderId: 'SYSTEM',
        senderName: 'কাস্টমার কেয়ার সিস্টেম',
        senderRoleLabelBn: 'সিস্টেম',
        text: `${responderName || 'প্রতিনিধি'} চ্যাটটি উন্মুক্ত করেছেন — যেকোনো ফ্রি পার্টনার, ম্যানেজার বা স্টাফ উত্তর দিতে পারবেন।`,
        createdAt: new Date().toISOString(),
      });
    } else {
      if (!responderId || !responderName) {
        res.status(400).json({ error: 'INVALID_RESPONDER', message: 'রেসপন্ডার তথ্য আবশ্যক।' });
        return;
      }
      thread.claimedById = responderId;
      thread.claimedByName = responderName;
      thread.claimedByRole = responderRole;
      if (thread.status === 'OPEN') thread.status = 'CLAIMED';
      thread.unreadForResponders = 0;
      thread.messages.push({
        id: `SYS-${Date.now()}`,
        senderRole: 'SYSTEM',
        senderId: 'SYSTEM',
        senderName: 'কাস্টমার কেয়ার সিস্টেম',
        senderRoleLabelBn: 'সিস্টেম',
        text: `${responderName} (${getRoleLabelBn(responderRole)}) এই কথোপকথনের দায়িত্ব গ্রহণ করেছেন।`,
        createdAt: new Date().toISOString(),
      });
    }

    thread.updatedAt = new Date().toISOString();
    persistCareStoreToDisk();
    broadcastCareEvent('thread_updated', { thread }, thread);
    res.json({ ok: true, thread });
  });

  app.post('/api/customer-care/threads/:id/status', (req, res) => {
    const threadId = sanitizeSafeText(req.params.id, 80);
    const thread = careThreads.find((t) => t.id === threadId);
    if (!thread) {
      res.status(404).json({ error: 'THREAD_NOT_FOUND', message: 'চ্যাট থ্রেড পাওয়া যায়নি।' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const statusRaw = String(body.status || '').toUpperCase();
    const priorityRaw = String(body.priority || '').toUpperCase();
    const actorName = sanitizeSafeText(body.actorName, 120) || 'কাস্টমার কেয়ার';
    const markReadFor = String(body.markReadFor || '').toUpperCase();

    if (markReadFor === 'MEMBER') {
      thread.unreadForMember = 0;
    } else if (markReadFor === 'RESPONDER') {
      thread.unreadForResponders = 0;
    }

    if (statusRaw === 'OPEN' || statusRaw === 'CLAIMED' || statusRaw === 'RESOLVED') {
      thread.status = statusRaw;
      thread.messages.push({
        id: `SYS-${Date.now()}`,
        senderRole: 'SYSTEM',
        senderId: 'SYSTEM',
        senderName: 'কাস্টমার কেয়ার সিস্টেম',
        senderRoleLabelBn: 'সিস্টেম',
        text:
          statusRaw === 'RESOLVED'
            ? `${actorName} এই সেবা অনুরোধটি সমাধানকৃত (Resolved) হিসেবে চিহ্নিত করেছেন।`
            : `${actorName} এই চ্যাটটি পুনরায় সক্রিয় (Open) করেছেন।`,
        createdAt: new Date().toISOString(),
      });
    }

    if (priorityRaw === 'NORMAL' || priorityRaw === 'HIGH' || priorityRaw === 'URGENT') {
      thread.priority = priorityRaw;
    }

    thread.updatedAt = new Date().toISOString();
    persistCareStoreToDisk();
    broadcastCareEvent('thread_updated', { thread }, thread);
    res.json({ ok: true, thread });
  });

  app.post('/api/customer-care/ai-resolve', async (req, res) => {
    const apiKey = getConfiguredGeminiApiKey();
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY_MISSING',
        message: 'সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const threadId = sanitizeSafeText(body.threadId, 80);
    const memberId = sanitizeSafeText(body.memberId, 60);
    const memberUserId = sanitizeSafeText(body.memberUserId, 60) || undefined;
    const memberName = sanitizeSafeText(body.memberName, 120) || 'সম্মানিত সদস্য';
    const memberMobile = sanitizeSafeText(body.memberMobile, 30) || undefined;
    const message = sanitizeSafeText(body.message, 2500);
    const isUrgent = body.isUrgent !== false;

    if (!message || !memberId) {
      res.status(400).json({ error: 'EMPTY_MESSAGE', message: 'অনুগ্রহ করে আপনার সমস্যা বা প্রশ্ন লিখুন।' });
      return;
    }

    let thread = threadId ? careThreads.find((t) => t.id === threadId) : undefined;
    const nowIso = new Date().toISOString();

    if (!thread) {
      thread = {
        id: `CARE-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
        memberId,
        memberUserId,
        memberName,
        memberMobile,
        channel: 'URGENT_AI',
        subject: message.slice(0, 65),
        category: 'URGENT_AI_CARE',
        priority: isUrgent ? 'URGENT' : 'HIGH',
        status: 'OPEN',
        aiHandlingActive: true,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastMessagePreview: message.slice(0, 140),
        unreadForResponders: 1,
        unreadForMember: 0,
        memberContextSnapshot:
          body.accountSnapshot && typeof body.accountSnapshot === 'object'
            ? sanitizeSnapshotByRole('MEMBER', body.accountSnapshot as Record<string, unknown>)
            : undefined,
        messages: [],
      };
      careThreads.unshift(thread);
    } else if (!threadBelongsToMember(thread, memberId)) {
      res.status(403).json({ error: 'FORBIDDEN', message: 'অনুমোদিত সদস্য নন।' });
      return;
    }

    const userChatMsg: CareMessage = {
      id: `MSG-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      senderRole: 'MEMBER',
      senderId: memberId,
      senderName: memberName,
      senderRoleLabelBn: getRoleLabelBn('MEMBER'),
      text: message,
      isUrgent,
      createdAt: nowIso,
    };
    thread.messages.push(userChatMsg);
    thread.aiHandlingActive = true;
    if (isUrgent) thread.priority = 'URGENT';
    if (body.accountSnapshot && typeof body.accountSnapshot === 'object') {
      thread.memberContextSnapshot = sanitizeSnapshotByRole('MEMBER', body.accountSnapshot as Record<string, unknown>);
    }

    try {
      const sanitizedSnapshot = sanitizeSnapshotByRole(
        'MEMBER',
        (body.accountSnapshot as Record<string, unknown>) || thread.memberContextSnapshot
      );
      const snapshotJson = serializeBoundedSnapshot(sanitizedSnapshot, 12000);
      const historyTurns = thread.messages
        .slice(-9, -1)
        .filter((m) => m.senderRole === 'MEMBER' || m.senderRole === 'AI_AGENT' || m.senderRole === 'PARTNER' || m.senderRole === 'MANAGER' || m.senderRole === 'STAFF' || m.senderRole === 'ADMIN')
        .map((m) => ({
          role: (m.senderRole === 'MEMBER' ? 'user' : 'model') as 'user' | 'model',
          parts: [{ text: m.text }],
        }));

      const ai = getAiClient(apiKey);
      const contents = [
        ...historyTurns,
        {
          role: 'user' as const,
          parts: [
            {
              text: `জরুরি কাস্টমার কেয়ার মোড: ${isUrgent ? 'URGENT' : 'STANDARD'}\nসদস্য আইডি: ${memberId} (${memberName})\nলাইভ একাউন্ট ডেটা:\n${snapshotJson}\n\nসদস্যের বর্তমান সমস্যা/বার্তা:\n${message}`,
            },
          ],
        },
      ];

      const effectiveConstitution = getEffectiveConstitution(body.constitutionText, body.constitutionTitle);
      const aiResponse = await generateWithResilience(
        ai,
        contents,
        buildSystemInstruction(
          'MEMBER',
          memberId,
          'URGENT_CUSTOMER_CARE',
          effectiveConstitution.title,
          effectiveConstitution.text
        )
      );
      const rawText = aiResponse.text?.trim() || '';
      if (!rawText) {
        throw Object.assign(new Error('EMPTY_AI_RESPONSE'), { status: 502 });
      }

      const parsed = parseAiJsonResponse(rawText, { actionType: 'NONE' });

      const replyText = String(parsed.replyBn || 'আপনার সমস্যার তথ্য যাচাই করা হয়েছে।');
      const actionType = String(parsed.actionType || 'NONE');
      const replyIso = new Date().toISOString();

      const aiChatMsg: CareMessage = {
        id: `AI-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
        senderRole: 'AI_AGENT',
        senderId: 'BBL-AI-CARE',
        senderName: 'BBL জরুরি AI কাস্টমার কেয়ার',
        senderRoleLabelBn: getRoleLabelBn('AI_AGENT'),
        text: replyText,
        isUrgent,
        actionType,
        actionLabelBn: typeof parsed.actionLabelBn === 'string' ? parsed.actionLabelBn : undefined,
        detectedIssue: typeof parsed.detectedIssue === 'string' ? parsed.detectedIssue : undefined,
        solutionSummary: typeof parsed.solutionSummary === 'string' ? parsed.solutionSummary : undefined,
        actionPayload: parsed,
        createdAt: replyIso,
      };

      thread.messages.push(aiChatMsg);
      if (thread.messages.length > CARE_MAX_MESSAGES_PER_THREAD) {
        thread.messages = thread.messages.slice(-CARE_MAX_MESSAGES_PER_THREAD);
      }
      if (actionType === 'ESCALATE_URGENT_HUMAN') {
        thread.priority = 'URGENT';
        thread.status = 'OPEN';
      } else if (actionType === 'MARK_RESOLVED') {
        thread.status = 'RESOLVED';
      }
      thread.updatedAt = replyIso;
      thread.lastMessagePreview = replyText.slice(0, 140);
      thread.unreadForResponders = (thread.unreadForResponders || 0) + 1;

      careThreads = [thread, ...careThreads.filter((t) => t.id !== thread!.id)];
      persistCareStoreToDisk();

      broadcastCareEvent('message_added', { threadId: thread.id, message: aiChatMsg, thread }, thread);
      res.json({ ok: true, thread, userMessage: userChatMsg, aiMessage: aiChatMsg, aiResult: parsed });
    } catch (err: unknown) {
      const info = isTransientError(err);
      const status = info.status >= 400 && info.status < 600 ? info.status : 500;
      console.error('[Customer Care AI Error]', status, info.message);
      thread.updatedAt = new Date().toISOString();
      thread.lastMessagePreview = message.slice(0, 140);
      thread.unreadForResponders = (thread.unreadForResponders || 0) + 1;
      persistCareStoreToDisk();
      broadcastCareEvent('thread_updated', { thread }, thread);
      res.status(status).json({
        error: 'AI_CARE_FAILED',
        thread,
        message:
          status === 429 || status === 503
            ? 'AI সার্ভারে সাময়িক চাপ রয়েছে—আপনার বার্তা ফ্রি পার্টনার ও স্টাফদের লাইভ কিউতে পাঠানো হয়েছে।'
            : 'AI সেবায় সাময়িক ত্রুটি হয়েছে, তবে আপনার বার্তা লাইভ কাস্টমার কেয়ারে পৌঁছেছে।',
      });
    }
  });

  app.post('/api/ai/portal-assist', async (req, res) => {
    const apiKey = getConfiguredGeminiApiKey();
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY_MISSING',
        message: 'সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।',
      });
      return;
    }

    const body = (req.body || {}) as PortalAssistBody;
    const role: 'PARTNER' | 'MEMBER' = body.role === 'PARTNER' ? 'PARTNER' : 'MEMBER';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (!message) {
      res.status(400).json({
        error: 'EMPTY_MESSAGE',
        message: 'অনুগ্রহ করে আপনার প্রশ্ন বা সমস্যার কথা লিখুন।',
      });
      return;
    }

    try {
      const sanitizedSnapshot = sanitizeSnapshotByRole(role, body.accountSnapshot);
      const accountId = String(
        body.userId ||
          (role === 'PARTNER' ? sanitizedSnapshot.partnerId : sanitizedSnapshot.memberId) ||
          ''
      );
      const snapshotJson = serializeBoundedSnapshot(sanitizedSnapshot, 12000);

      const historyTurns = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .filter(
              (h) =>
                h &&
                (h.role === 'user' || h.role === 'model') &&
                typeof h.text === 'string' &&
                h.text.trim().length > 0
            )
            .map((h) => ({
              role: h.role,
              parts: [{ text: h.text.trim() }],
            }))
        : [];

      const effectiveConstitution = getEffectiveConstitution(body.constitutionText, body.constitutionTitle);
      const constitutionHash = crypto
        .createHash('sha1')
        .update(effectiveConstitution.text)
        .digest('hex')
        .slice(0, 12);

      const cacheKey =
        historyTurns.length === 0
          ? getCacheKey(role, accountId, snapshotJson, message, constitutionHash)
          : '';
      if (cacheKey) {
        const hit = aiResponseCache.get(cacheKey);
        if (hit && hit.expiresAt > Date.now()) {
          res.json({ ok: true, ...hit.payload });
          return;
        }
      }

      const runRequest = async (): Promise<Record<string, unknown>> => {
        const ai = getAiClient(apiKey);
        const contents = [
          ...historyTurns,
          {
            role: 'user' as const,
            parts: [
              {
                text: `একাউন্ট ধরন: ${role} | আইডি: ${accountId || 'N/A'}\nলাইভ একাউন্ট ডেটা (Account Snapshot):\n${snapshotJson}\n\nব্যবহারকারীর প্রশ্ন / সমস্যা:\n${message}`,
              },
            ],
          },
        ];

        const response = await generateWithResilience(
          ai,
          contents,
          buildSystemInstruction(
            role,
            accountId,
            'PORTAL_ASSIST',
            effectiveConstitution.title,
            effectiveConstitution.text
          )
        );

        const rawText = response.text?.trim() || '';
        if (!rawText) {
          throw Object.assign(new Error('EMPTY_AI_RESPONSE'), { status: 502 });
        }

        const parsed = parseAiJsonResponse(rawText, { actionType: 'NONE' });

        const payloadWithOk = { ok: true, ...parsed };
        if (cacheKey) {
          setCachedResponse(cacheKey, payloadWithOk);
        }
        return payloadWithOk;
      };

      let parsed: Record<string, unknown>;
      if (cacheKey) {
        let pending = inFlightRequests.get(cacheKey);
        if (!pending) {
          pending = runRequest().finally(() => {
            inFlightRequests.delete(cacheKey);
          });
          inFlightRequests.set(cacheKey, pending);
        }
        parsed = await pending;
      } else {
        parsed = await runRequest();
      }

      res.json({ ok: true, ...parsed });
    } catch (err: unknown) {
      const info = isTransientError(err);
      const status = info.status >= 400 && info.status < 600 ? info.status : 500;
      console.error('[AI Portal Assist Error]', status, info.message);
      res.status(status).json({
        error: 'AI_REQUEST_FAILED',
        message:
          status === 429 || status === 503
            ? 'সার্ভারে এই মুহূর্তে অনেক চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।'
            : `AI সেবায় সাময়িক ত্রুটি হয়েছে। আবার চেষ্টা করুন।`,
      });
    }
  });

  // =========================================================================
  // ADMIN EXECUTIVE AI CO-PILOT (REPORTS, EDITS, EMAILS, CONSTITUTION OPS)
  // =========================================================================
  app.post('/api/ai/admin-copilot', express.json({ limit: '4mb' }), async (req, res) => {
    const apiKey = getConfiguredGeminiApiKey();
    if (!apiKey) {
      res.status(500).json({
        error: 'GEMINI_API_KEY_MISSING',
        message: 'সার্ভারে GEMINI_API_KEY কনফিগার করা নেই।',
      });
      return;
    }

    const body = (req.body || {}) as {
      adminId?: unknown;
      adminName?: unknown;
      adminRole?: unknown;
      message?: unknown;
      history?: ChatHistoryTurn[];
      adminSnapshot?: Record<string, unknown>;
      constitutionTitle?: unknown;
      constitutionText?: unknown;
    };

    const adminId = sanitizeSafeText(body.adminId, 80) || 'SA-01';
    const adminName = sanitizeSafeText(body.adminName, 120) || 'সুপার অ্যাডমিন';
    const adminRole = sanitizeSafeText(body.adminRole, 60).toUpperCase();
    const message = sanitizeSafeText(body.message, 4000);

    const disallowedPortalRoles = new Set(['MEMBER', 'PARTNER', 'GUEST', 'USER', 'PUBLIC']);
    const isValidAdminOrStaffRole =
      Boolean(adminRole) &&
      !disallowedPortalRoles.has(adminRole) &&
      /^[A-Z0-9_-]{2,40}$/.test(adminRole);
    if (!isValidAdminOrStaffRole) {
      res.status(403).json({
        error: 'FORBIDDEN_ADMIN_ONLY',
        message: 'এই AI সহকারীর অ্যাক্সেস শুধুমাত্র অনুমোদিত অ্যাডমিন প্যানেলের জন্য সংরক্ষিত।',
      });
      return;
    }

    if (!message) {
      res.status(400).json({
        error: 'EMPTY_MESSAGE',
        message: 'অনুগ্রহ করে AI-কে কী কাজ বা রিপোর্ট তৈরি করতে হবে তা লিখুন।',
      });
      return;
    }

    try {
      const snapshotRaw =
        body.adminSnapshot && typeof body.adminSnapshot === 'object' ? body.adminSnapshot : {};
      const snapshotJson = serializeBoundedSnapshot(snapshotRaw, 28_000);

      const historyTurns = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .filter(
              (h) =>
                h &&
                (h.role === 'user' || h.role === 'model') &&
                typeof h.text === 'string' &&
                h.text.trim().length > 0
            )
            .map((h) => ({
              role: h.role,
              parts: [{ text: h.text.trim().slice(0, 1800) }],
            }))
        : [];

      const needsFullConstitution = shouldIncludeConstitutionText(message);
      const effectiveConstitution = needsFullConstitution
        ? getEffectiveConstitution(body.constitutionText, body.constitutionTitle)
        : {
            title: sanitizeSafeText(body.constitutionTitle, 120) || 'সমিতির সংবিধান',
            text: typeof body.constitutionText === 'string' ? body.constitutionText : '',
          };

      const isCacheableRead =
        historyTurns.length === 0 &&
        !/সংশোধন|আপডেট|যোগ|মুছে|ইমেইল|নোটিশ|অনুমোদন|বাতিল|edit|update|send|publish|approve|reject|delete/i.test(
          message
        );
      const cacheKey = isCacheableRead
        ? getCacheKey(
            'PARTNER',
            `ADMIN:${adminId}`,
            snapshotJson,
            message,
            needsFullConstitution ? String(effectiveConstitution.text.length) : '0'
          )
        : '';
      if (cacheKey) {
        const hit = aiResponseCache.get(cacheKey);
        if (hit && hit.expiresAt > Date.now()) {
          res.json({ ok: true, ...hit.payload });
          return;
        }
      }

      const ai = getAiClient(apiKey);
      const contents = [
        ...historyTurns,
        {
          role: 'user' as const,
          parts: [
            {
              text: `অ্যাডমিন অপারেটর: ${adminName} (${adminId}, ${adminRole})\nলাইভ সমিতি ডেটা স্ন্যাপশট (adminSnapshot):\n${snapshotJson}\n\nঅ্যাডমিনের নির্দেশ বা প্রশ্ন:\n${message}`,
            },
          ],
        },
      ];

      const aiRes = await generateAdminCopilotWithResilience(
        ai,
        contents,
        buildAdminCopilotInstruction(
          adminName,
          adminRole,
          effectiveConstitution.title,
          effectiveConstitution.text,
          needsFullConstitution
        )
      );

      const rawText = aiRes.text?.trim() || '';
      if (!rawText) {
        throw Object.assign(new Error('EMPTY_AI_RESPONSE'), { status: 502 });
      }

      const parsed = parseAiJsonResponse(rawText, { action: { actionType: 'NONE' } });
      if (cacheKey) {
        setCachedResponse(cacheKey, parsed);
      }

      res.json({ ok: true, ...parsed });
    } catch (err: unknown) {
      const info = isTransientError(err);
      const status = info.status >= 400 && info.status < 600 ? info.status : 500;
      console.error('[AI Admin Co-Pilot Error]', status, info.message);
      res.status(status).json({
        error: 'ADMIN_AI_FAILED',
        message:
          status === 429 || status === 503
            ? 'AI সার্ভারে সাময়িক চাপ রয়েছে। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন।'
            : 'অ্যাডমিন AI সহকারীর সাথে সংযোগে সাময়িক ত্রুটি হয়েছে। আবার চেষ্টা করুন।',
      });
    }
  });

  // =========================================================================
  // OFFICIAL SOMITI GMAIL SMTP MAILER (Server-Side Secret Credentials ONLY)
  // Uses SOMITI_GMAIL_USER + 16-char Google App Password (SOMITI_GMAIL_APP_PASSWORD)
  // stored strictly in environment Secrets — never in source code or client bundles.
  // =========================================================================
  const DEFAULT_OFFICIAL_GMAIL = 'bblsomiti26info@gmail.com';
  const getServerMailConfig = () => {
    const user = (process.env.SOMITI_GMAIL_USER || DEFAULT_OFFICIAL_GMAIL).trim();
    const rawPass = (process.env.SOMITI_GMAIL_APP_PASSWORD || '').replace(/\s+/g, '').trim();
    return {
      user,
      pass: rawPass,
      configured: Boolean(user && rawPass),
    };
  };

  app.get('/api/mail/status', (_req, res) => {
    const cfg = getServerMailConfig();
    res.json({
      configured: cfg.configured,
      senderEmail: cfg.user,
      mode: cfg.configured ? 'SMTP_AUTO' : 'OAUTH_OR_SETUP_REQUIRED',
    });
  });

  app.post('/api/mail/send', express.json({ limit: '14mb' }), async (req, res) => {
    const cfg = getServerMailConfig();
    if (!cfg.configured) {
      res.status(503).json({
        ok: false,
        error: 'SMTP_NOT_CONFIGURED',
        senderEmail: cfg.user,
        message:
          'সার্ভারে সমিতির Gmail App Password এখনো সেট করা হয়নি। AI Studio Secrets-এ SOMITI_GMAIL_APP_PASSWORD যোগ করুন।',
      });
      return;
    }

    const body = (req.body || {}) as {
      recipients?: Array<{
        id?: string;
        name?: string;
        email?: string;
        role?: string;
        htmlBody?: string;
        textBody?: string;
      }>;
      subject?: string;
      senderName?: string;
      replyTo?: string;
      htmlBody?: string;
      textBody?: string;
      attachments?: Array<{
        filename?: string;
        contentBase64?: string;
        contentType?: string;
      }>;
    };

    const subject = sanitizeSafeText(body.subject, 240);
    const senderName = sanitizeSafeText(body.senderName, 100) || 'BBL SOMITI';
    const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
    const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    const validRecipients = rawRecipients
      .map((r) => ({
        id: sanitizeSafeText(r?.id, 80),
        name: sanitizeSafeText(r?.name, 140),
        email: String(r?.email || '').trim(),
        role: String(r?.role || 'MEMBER').toUpperCase() === 'PARTNER' ? 'PARTNER' : 'MEMBER',
        htmlBody: typeof r?.htmlBody === 'string' ? r.htmlBody : undefined,
        textBody: typeof r?.textBody === 'string' ? r.textBody : undefined,
      }))
      .filter((r) => emailRe.test(r.email))
      .slice(0, 50);

    if (!subject || validRecipients.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_MAIL_PAYLOAD',
        message: 'ইমেইলের শিরোনাম এবং অন্তত একজন বৈধ প্রাপকের ইমেইল আবশ্যক।',
      });
      return;
    }

    const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
    const parsedAttachments: Array<{
      filename: string;
      content: Buffer;
      contentType?: string;
    }> = [];
    let totalAttachBytes = 0;

    for (const att of rawAttachments.slice(0, 5)) {
      const filename = sanitizeSafeText(att?.filename, 160).replace(/[\/\\<>:"|?*]/g, '_');
      const b64 = typeof att?.contentBase64 === 'string' ? att.contentBase64.trim() : '';
      if (!filename || !b64) continue;
      const cleanB64 = b64.includes(',') ? b64.split(',').pop() || '' : b64;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0) continue;
      totalAttachBytes += buf.length;
      if (totalAttachBytes > 8 * 1024 * 1024) {
        res.status(413).json({
          ok: false,
          error: 'ATTACHMENT_TOO_LARGE',
          message: 'সংযুক্ত ফাইলের মোট সাইজ ৮ MB-এর বেশি হতে পারবে না।',
        });
        return;
      }
      parsedAttachments.push({
        filename,
        content: buf,
        contentType: sanitizeSafeText(att?.contentType, 120) || undefined,
      });
    }

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });

    const replyToAddr =
      body.replyTo && emailRe.test(String(body.replyTo).trim())
        ? String(body.replyTo).trim()
        : cfg.user;

    const results: Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      ok: boolean;
      messageId?: string;
      error?: string;
    }> = [];
    let sentCount = 0;
    let failedCount = 0;

    for (const r of validRecipients) {
      const html = r.htmlBody || (typeof body.htmlBody === 'string' ? body.htmlBody : undefined);
      const text = r.textBody || (typeof body.textBody === 'string' ? body.textBody : undefined);
      try {
        const info = await transporter.sendMail({
          from: `"${senderName.replace(/"/g, '')}" <${cfg.user}>`,
          replyTo: replyToAddr,
          to: r.email,
          subject,
          html,
          text,
          attachments: parsedAttachments.length > 0 ? parsedAttachments : undefined,
        });
        sentCount++;
        results.push({
          id: r.id,
          name: r.name,
          email: r.email,
          role: r.role,
          ok: true,
          messageId: info?.messageId,
        });
      } catch (err: any) {
        failedCount++;
        const rawMsg = String(err?.message || 'SEND_FAILED');
        const isAuthFail =
          err?.code === 'EAUTH' ||
          /invalid login|bad credentials|username and password not accepted|535/i.test(rawMsg);
        results.push({
          id: r.id,
          name: r.name,
          email: r.email,
          role: r.role,
          ok: false,
          error: isAuthFail
            ? 'Gmail App Password সঠিক নয় অথবা 2-Step Verification চালু নেই।'
            : rawMsg,
        });
        if (isAuthFail) {
          break;
        }
      }
    }

    res.json({
      ok: sentCount > 0,
      totalAttempted: validRecipients.length,
      sentCount,
      failedCount,
      senderEmail: cfg.user,
      results,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`BBL SOMITI server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
