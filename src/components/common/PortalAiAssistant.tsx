import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  X,
  Send,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  Bot,
  Trash2,
  Zap,
  RotateCcw,
} from 'lucide-react';
import { constitutionService } from '../../services/constitutionService';
import { Language } from '../../types';
import { ModalPortal } from './ModalPortal';

export type PortalAiActionType =
  | 'NONE'
  | 'NAVIGATE_TAB'
  | 'OPEN_DEPOSIT_MODAL'
  | 'OPEN_MONTHLY_PAY_MODAL'
  | 'OPEN_WITHDRAW_MODAL'
  | 'OPEN_LATEST_RECEIPT'
  | 'SUBMIT_PROFILE_UPDATE'
  | 'SUBMIT_PAYMENT_REQUEST'
  | 'SUBMIT_LOAN_REQUEST'
  | 'SUBMIT_SUPPORT_TICKET'
  | 'SEND_SOMITI_EMAIL'
  | 'SUBMIT_CORRECTION_TO_CARE'
  | 'ESCALATE_URGENT_HUMAN'
  | 'MARK_RESOLVED'
  | 'SYNC_CLOUD';

export interface PortalAiAction {
  actionType: PortalAiActionType;
  actionLabelBn?: string;
  actionTab?: string;
  profileField?: string;
  proposedValue?: string;
  amount?: number;
  paymentMethod?: string;
  paymentType?: string;
  monthKey?: string;
  transactionReference?: string;
  tenureMonths?: number;
  purpose?: string;
  ticketSubject?: string;
  ticketCategory?: string;
  ticketMessage?: string;
}

interface AiAssistantResponse extends PortalAiAction {
  replyBn: string;
  detectedIssue?: string;
  solutionSummary?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  detectedIssue?: string;
  solutionSummary?: string;
  action?: PortalAiAction;
  actionExecuted?: boolean;
  actionResult?: { success: boolean; message: string };
}

interface PortalAiAssistantProps {
  role: 'PARTNER' | 'MEMBER';
  userName: string;
  userId: string;
  accountSnapshot: Record<string, unknown>;
  onExecuteAction: (action: PortalAiAction) => Promise<{ success: boolean; message: string } | void>;
  isOpenExternal?: boolean;
  onOpenExternal?: () => void;
  onCloseExternal?: () => void;
  lang?: Language;
}

const PARTNER_SUGGESTIONS_BN = [
  'আমার বর্তমান ব্যালেন্স, প্রাথমিক ও অতিরিক্ত হিসাব চেক করো',
  'কোনো বকেয়া মাসিক চাঁদা বা সিঙ্ক সমস্যা আছে কি?',
  'সমিতির সংবিধান অনুযায়ী পার্টনারদের মূলধন ও নিয়মের ধারা জানাও',
  'আমার সর্বশেষ মূলধন জমার মানি রসিদ দেখাও',
  'মোবাইল বা ব্যাংক তথ্য পরিবর্তনের অনুরোধ পাঠাতে সাহায্য করো',
];

const PARTNER_SUGGESTIONS_EN = [
  'Check my current balance, initial capital, and additional balance',
  'Do I have any unpaid monthly contributions or sync issues?',
  'Explain partner capital rules according to the society constitution',
  'Show my latest capital deposit money receipt',
  'Help me request a mobile or bank account update',
];

const MEMBER_SUGGESTIONS_BN = [
  'আমার সঞ্চয়, ঋণ ও কিস্তির বর্তমান হিসাব বিশ্লেষণ করো',
  'আমি কি নতুন ঋণ নিতে পারব? কোনো সমস্যা থাকলে সমাধান দাও',
  'সমিতির সংবিধান অনুযায়ী সদস্যদের অধিকার ও ঋণের নিয়ম-ধারা জানাও',
  'আমার সর্বশেষ জমার মানি রসিদ দেখাও',
  'আমার প্রোফাইল বা নমিনি তথ্য সংশোধন করতে চাই',
];

const MEMBER_SUGGESTIONS_EN = [
  'Analyze my current savings, loan, and installment account',
  'Am I eligible for a new loan? Show any pending issues',
  'Explain member rights and loan rules under the society constitution',
  'Show my latest deposit money receipt',
  'Help me update my profile or nominee information',
];

export const PortalAiAssistant: React.FC<PortalAiAssistantProps> = ({
  role,
  userName,
  userId,
  accountSnapshot,
  onExecuteAction,
  isOpenExternal,
  onOpenExternal,
  onCloseExternal,
  lang = 'bn',
}) => {
  const isBn = lang === 'bn';
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isOpenExternal !== undefined ? isOpenExternal : internalOpen;

  const setOpen = (next: boolean) => {
    if (isOpenExternal !== undefined) {
      if (next) onOpenExternal?.();
      else onCloseExternal?.();
    } else {
      setInternalOpen(next);
    }
  };

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages, loading]);

  const suggestions =
    role === 'PARTNER'
      ? isBn ? PARTNER_SUGGESTIONS_BN : PARTNER_SUGGESTIONS_EN
      : isBn ? MEMBER_SUGGESTIONS_BN : MEMBER_SUGGESTIONS_EN;
  const isPartner = role === 'PARTNER';

  const sendPrompt = async (promptText: string, isRetry = false) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    setErrorBanner(null);
    setLastFailedPrompt(null);
    if (!isRetry) {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: clean,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
    }
    setLoading(true);

    try {
      const historyPayload = messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const constitutionText = constitutionService.getConstitutionContextForAi();
      const requestBody = JSON.stringify({
        role,
        userId,
        message: clean,
        history: historyPayload,
        accountSnapshot,
        ...(constitutionText ? { constitutionText } : {}),
      });

      let data: (Partial<AiAssistantResponse> & { ok?: boolean; message?: string; error?: string }) | null = null;
      let lastStatus = 0;

      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) => setTimeout(resolve, 450));
        }
        try {
          const res = await fetch('/api/ai/portal-assist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: requestBody,
          });
          lastStatus = res.status;
          const json = (await res.json().catch(() => ({}))) as Partial<AiAssistantResponse> & {
            ok?: boolean;
            message?: string;
            error?: string;
          };
          if (res.ok && json.ok !== false && json.replyBn) {
            data = json;
            break;
          }
          data = json;
          const canRetry = attempt === 0 && (res.status >= 500 || res.status === 429 || !json.replyBn);
          if (!canRetry) break;
        } catch (err) {
          if (attempt === 1) throw err;
        }
      }

      if (!data || data.ok === false || !data.replyBn) {
        setLastFailedPrompt(clean);
        setErrorBanner(
          data?.message ||
            (isBn
              ? `AI সার্ভার থেকে উত্তর পাওয়া যায়নি (কোড: ${lastStatus || 500})। আবার চেষ্টা করুন।`
              : `No response received from AI server (code: ${lastStatus || 500}). Please try again.`)
        );
        return;
      }

      const actionType = (data.actionType || 'NONE') as PortalAiActionType;
      const aiMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: data.replyBn || (isBn ? 'আপনার অ্যাকাউন্টের তথ্য বিশ্লেষণ করা হয়েছে।' : 'Your account details have been analyzed.'),
        detectedIssue: data.detectedIssue || undefined,
        solutionSummary: data.solutionSummary || undefined,
        action:
          actionType !== 'NONE'
            ? {
                actionType,
                actionLabelBn: data.actionLabelBn,
                actionTab: data.actionTab,
                profileField: data.profileField,
                proposedValue: data.proposedValue,
                amount: data.amount,
                paymentMethod: data.paymentMethod,
                paymentType: data.paymentType,
                monthKey: data.monthKey,
                transactionReference: data.transactionReference,
                tenureMonths: data.tenureMonths,
                purpose: data.purpose,
                ticketSubject: data.ticketSubject,
                ticketCategory: data.ticketCategory,
                ticketMessage: data.ticketMessage,
              }
            : undefined,
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      setLastFailedPrompt(clean);
      setErrorBanner(
        isBn
          ? 'সার্ভারের সাথে সংযোগ করা যাচ্ছে না। অনুগ্রহ করে ইন্টারনেট সংযোগ যাচাই করে আবার চেষ্টা করুন।'
          : 'Unable to reach server. Please check your internet connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerAction = async (msgId: string, action: PortalAiAction) => {
    if (executingId) return;
    setExecutingId(msgId);
    try {
      const result = await onExecuteAction(action);
      const outcome = result || {
        success: true,
        message: isBn ? 'কাজটি সফলভাবে সম্পন্ন হয়েছে।' : 'Action completed successfully.',
      };
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, actionExecuted: outcome.success, actionResult: outcome }
            : m
        )
      );
      if (
        outcome.success &&
        (action.actionType === 'NAVIGATE_TAB' ||
          action.actionType === 'OPEN_DEPOSIT_MODAL' ||
          action.actionType === 'OPEN_MONTHLY_PAY_MODAL' ||
          action.actionType === 'OPEN_WITHDRAW_MODAL' ||
          action.actionType === 'OPEN_LATEST_RECEIPT')
      ) {
        setOpen(false);
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                actionExecuted: false,
                actionResult: {
                  success: false,
                  message: isBn
                    ? 'সমাধানটি প্রয়োগ করতে সমস্যা হয়েছে। অনুগ্রহ করে ম্যানুয়ালি চেষ্টা করুন।'
                    : 'Failed to apply action. Please try manually.',
                },
              }
            : m
        )
      );
    } finally {
      setExecutingId(null);
    }
  };

  const formatActionPreview = (action: PortalAiAction): string | null => {
    const parts: string[] = [];
    if (typeof action.amount === 'number' && action.amount > 0) {
      parts.push(`${isBn ? 'পরিমাণ:' : 'Amount:'} ৳${action.amount.toLocaleString('en-US')}`);
    }
    if (action.paymentMethod) {
      parts.push(`${isBn ? 'মাধ্যম:' : 'Method:'} ${action.paymentMethod}`);
    }
    if (action.monthKey) {
      parts.push(`${isBn ? 'মাস:' : 'Month:'} ${action.monthKey}`);
    }
    if (action.profileField && action.proposedValue) {
      parts.push(`${action.profileField}: ${action.proposedValue}`);
    }
    if (action.tenureMonths) {
      parts.push(`${isBn ? 'মেয়াদ:' : 'Tenure:'} ${action.tenureMonths} ${isBn ? 'মাস' : 'mo'}`);
    }
    if (action.ticketSubject) {
      parts.push(`${isBn ? 'বিষয়:' : 'Subject:'} ${action.ticketSubject}`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  };

  return (
    <>
      {/* Floating AI Assistant Trigger (Safe above floating mobile bottom dock) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={isBn ? 'AI হিসাব ও সমস্যা সমাধান সহকারী খুলুন' : 'Open AI Account Assistant'}
          className={`fixed bottom-[5.35rem] right-3 md:bottom-6 md:right-6 z-40 print:hidden flex items-center gap-1.5 sm:gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-full shadow-[0_10px_28px_rgba(4,59,39,0.34)] font-extrabold text-[11px] sm:text-sm text-white cursor-pointer transition-transform active:scale-95 border border-[#aef6ce]/30 bg-gradient-to-r from-[#043b27] via-[#065237] to-[#0a6846] hover:from-[#033220] hover:to-[#08583b] ${isBn ? 'font-bengali' : ''}`}
        >
          <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#c4f241] shrink-0" />
          <span>{isBn ? 'AI সমাধান' : 'AI Solver'}</span>
        </button>
      )}

      {/* Responsive Chat & Problem Solver Drawer/Modal */}
      {isOpen && (
        <ModalPortal>
        <div className={`fixed inset-0 z-[80] flex items-end sm:items-end justify-end bg-slate-950/50 backdrop-blur-xs sm:p-6 print:hidden ${isBn ? 'font-bengali' : ''}`}>
          <div className="w-full h-full sm:w-[440px] sm:h-[640px] sm:max-h-[88vh] bg-white sm:rounded-3xl shadow-2xl border border-[#dceee4] flex flex-col overflow-hidden animate-fadeIn">
            {/* Header */}
            <div className="px-4 py-3.5 text-white flex items-center justify-between gap-2 shrink-0 bg-gradient-to-r from-[#033624] via-[#064e34] to-[#0b6847]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5 text-[#c4f241]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black truncate flex items-center gap-1.5">
                    <span>{isBn ? 'BBL AI সহকারী ও সমাধান' : 'BBL AI Assistant & Solver'}</span>
                  </h3>
                  <p className="text-[11px] text-[#c7eed8] truncate">
                    {userName} ({userId}) ·{' '}
                    {isPartner
                      ? isBn ? 'পার্টনার একাউন্ট' : 'Partner Account'
                      : isBn ? 'সদস্য একাউন্ট' : 'Member Account'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setErrorBanner(null);
                      setLastFailedPrompt(null);
                    }}
                    title={isBn ? 'নতুন কথোপকথন শুরু করুন' : 'Start New Conversation'}
                    className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  className="p-2 rounded-xl text-white/90 hover:text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3 bg-[#f1faf5]">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <div className="p-4 rounded-3xl bg-white border border-[#dceee4] shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#043b27]">
                      <Sparkles className="w-4 h-4 text-[#16a34a] shrink-0" />
                      <span>
                        {isBn
                          ? 'আপনার একাউন্ট থেকে সরাসরি AI সমাধান'
                          : 'Direct AI Account Assistance'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {isBn
                        ? 'আপনার হিসাব, জমা, রসিদ, বকেয়া, ঋণ যোগ্যতা বা প্রোফাইল সংশোধনের যেকোনো প্রশ্ন বা সমস্যা লিখুন—AI আপনার লাইভ একাউন্ট দেখে সমাধান করে দেবে।'
                        : 'Ask about your balances, deposits, receipts, dues, loan eligibility, or profile corrections—AI inspects your live account to help.'}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-[#2b5845] px-1 block">
                      {isBn ? 'দ্রুত প্রশ্ন / সমস্যা নির্বাচন করুন:' : 'Quick Suggestions:'}
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {suggestions.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void sendPrompt(q)}
                          className="text-left p-3 rounded-2xl bg-[#e3f4eb] hover:bg-[#d4ede0] border border-[#cde6d8] text-xs font-semibold text-[#063a28] transition-colors cursor-pointer flex items-center justify-between gap-2"
                        >
                          <span>{q}</span>
                          <Zap className="w-3.5 h-3.5 text-[#0b6847] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs space-y-2 ${
                      msg.role === 'user'
                        ? 'bg-[#064e34] text-white rounded-br-sm'
                        : 'bg-white border border-[#dceee4] text-slate-800 rounded-bl-sm'
                    }`}
                  >
                    {msg.detectedIssue && (
                      <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-1.5 text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold block">
                            {isBn ? 'শনাক্তকৃত সমস্যা/তথ্য:' : 'Detected Finding:'}
                          </span>
                          <span>{msg.detectedIssue}</span>
                        </div>
                      </div>
                    )}

                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {msg.solutionSummary && (
                      <div className="p-2 rounded-xl bg-[#e8f6ee] border border-[#c6e7d4] text-[#05402a] text-[11px] flex items-start gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-[#0a6846] shrink-0 mt-0.5" />
                        <div>
                          <span className="font-extrabold block">
                            {isBn ? 'সমাধানের ধাপ:' : 'Recommended Action:'}
                          </span>
                          <span>{msg.solutionSummary}</span>
                        </div>
                      </div>
                    )}

                    {msg.action && msg.action.actionType !== 'NONE' && (
                      <div className="pt-1 space-y-1.5">
                        {formatActionPreview(msg.action) && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-[#f3faf6] border border-[#dceee4] text-[11px] font-mono text-slate-700">
                            {formatActionPreview(msg.action)}
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!!msg.actionExecuted || executingId === msg.id}
                          onClick={() => void handleTriggerAction(msg.id, msg.action!)}
                          className={`w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-70 ${
                            msg.actionExecuted
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-[#064e34] hover:bg-[#043b27] text-white shadow-xs'
                          }`}
                        >
                          {executingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : msg.actionExecuted ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Wrench className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {msg.actionExecuted
                              ? isBn ? 'সমাধান প্রয়োগ হয়েছে' : 'Action Applied'
                              : msg.action.actionLabelBn || (isBn ? 'AI সমাধান প্রয়োগ করুন' : 'Apply AI Solution')}
                          </span>
                        </button>

                        {msg.actionResult && (
                          <div
                            className={`p-2 rounded-xl text-[11px] font-semibold ${
                              msg.actionResult.success
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-rose-50 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {msg.actionResult.message}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="flex items-start">
                  <div className="bg-white border border-[#dceee4] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-700 flex items-center gap-2 shadow-2xs">
                    <Loader2 className="w-4 h-4 animate-spin text-[#064e34]" />
                    <span>
                      {isBn ? 'আপনার একাউন্ট বিশ্লেষণ ও সমাধান তৈরি হচ্ছে...' : 'Analyzing your account...'}
                    </span>
                  </div>
                </div>
              )}

              {errorBanner && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{errorBanner}</span>
                  </div>
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => void sendPrompt(lastFailedPrompt, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-[11px] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isBn ? 'আবার চেষ্টা করুন' : 'Retry'}</span>
                    </button>
                  )}
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Footer Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendPrompt(input);
              }}
              className="p-3 bg-white border-t border-[#dceee4] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isBn ? 'একাউন্টের তথ্য বা সমস্যা লিখুন...' : 'Ask about your account or issue...'}
                disabled={loading}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#f4fbf7] border border-[#cde6d8] text-xs focus:outline-hidden focus:border-[#064e34]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label={isBn ? 'পাঠান' : 'Send'}
                className="min-w-[44px] min-h-[42px] px-3.5 rounded-xl text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 bg-[#064e34] hover:bg-[#043b27]"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
};
