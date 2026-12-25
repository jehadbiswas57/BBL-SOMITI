import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Headphones,
  Phone,
  Mail,
  MessageCircle,
  MapPin,
  Clock,
  ShieldAlert,
  Send,
  Bot,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Wrench,
  ExternalLink,
  UserCheck,
  Lock,
  Zap,
  FileText,
} from 'lucide-react';
import { MemberRecord, ProfileUpdateRequest } from '../../types/member';
import { getActiveBranding, normalizeSomitiAddress, sanitizeSomitiName } from '../../data/defaultSettings';
import {
  customerCareService,
  CareThread,
  CareMessage,
  ResponderPresence,
} from '../../services/customerCareService';
import { PortalAiAction, PortalAiActionType } from './PortalAiAssistant';

interface MemberCustomerCareViewProps {
  member: MemberRecord;
  accountSnapshot: Record<string, unknown>;
  profileRequests?: ProfileUpdateRequest[];
  initialSubTab?: 'HELPLINE' | 'EMAIL' | 'LIVE_CHAT';
  onExecuteAiAction: (action: PortalAiAction) => Promise<{ success: boolean; message: string }>;
  onUnreadCountChange?: (count: number) => void;
}

const CARE_CATEGORIES = [
  'তথ্য সংশোধন অনুরোধ',
  'ঋণ ও কিস্তি সহায়তা',
  'সঞ্চয় ও রসিদ সমস্যা',
  'অভিযোগ ও পরামর্শ',
  'অন্যান্য',
];

const QUICK_CHAT_TOPICS = [
  {
    label: 'তথ্য সংশোধনের অনুরোধ',
    subject: 'প্রোফাইল / নমিনি / জামিনদার তথ্য সংশোধন',
    text: 'আমার প্রোফাইলের তথ্য (মোবাইল/ঠিকানা/নমিনি/জামিনদার) যাচাই ও সংশোধনের জন্য সহায়তা প্রয়োজন।',
    urgent: false,
  },
  {
    label: 'কিস্তি বা জমার হিসাব সমস্যা',
    subject: 'কিস্তি ও সঞ্চয় হিসাব সংক্রান্ত প্রশ্ন',
    text: 'আমার কিস্তির তারিখ, জমার পরিমাণ বা রসিদ সম্পর্কে বিস্তারিত জানতে চাই।',
    urgent: false,
  },
  {
    label: 'জরুরি AI সমাধান ও অনুমোদন',
    subject: 'জরুরি অ্যাকাউন্ট সমস্যা সমাধান',
    text: 'আমার অ্যাকাউন্ট ও ঋণ/কিস্তির বর্তমান অবস্থা পরীক্ষা করে জরুরি সমাধান দিন।',
    urgent: true,
  },
];

function sanitizeThreads(list?: CareThread[] | null): CareThread[] {
  return (Array.isArray(list) ? list : []).filter(
    (t): t is CareThread => Boolean(t && typeof t === 'object' && typeof t.id === 'string' && t.id)
  );
}

function upsertThreadSafe(prev: CareThread[], incoming?: CareThread | null): CareThread[] {
  const cleanPrev = sanitizeThreads(prev);
  if (!incoming || typeof incoming !== 'object' || !incoming.id) {
    return cleanPrev;
  }
  return [incoming, ...cleanPrev.filter((t) => t.id !== incoming.id)];
}

export const MemberCustomerCareView: React.FC<MemberCustomerCareViewProps> = ({
  member,
  accountSnapshot,
  profileRequests = [],
  initialSubTab = 'HELPLINE',
  onExecuteAiAction,
  onUnreadCountChange,
}) => {
  const branding = getActiveBranding();
  const somitiNameBn = sanitizeSomitiName(branding.banglaName);
  const somitiAddress = normalizeSomitiAddress(branding.address);

  const [subTab, setSubTab] = useState<'HELPLINE' | 'EMAIL' | 'LIVE_CHAT'>(initialSubTab);

  // Live Chat + Email shared threads
  const [threads, setThreads] = useState<CareThread[]>([]);
  const [freeResponders, setFreeResponders] = useState<ResponderPresence[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);

  // Live chat composer state
  const [chatInput, setChatInput] = useState('');
  const [useUrgentAiMode, setUseUrgentAiMode] = useState(true);
  const [sendingChat, setSendingChat] = useState(false);
  const [chatFeedback, setChatFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // AI Action execution state per message
  const [executingMsgId, setExecutingMsgId] = useState<string | null>(null);
  const [executedMsgResults, setExecutedMsgResults] = useState<
    Record<string, { success: boolean; message: string }>
  >({});

  // Somiti Email Composer state
  const [emailCategory, setEmailCategory] = useState(CARE_CATEGORIES[0]);
  const [emailPriority, setEmailPriority] = useState<'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    mailtoHref?: string;
  } | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Update unread badge for parent tab
  useEffect(() => {
    const unreadTotal = sanitizeThreads(threads).reduce(
      (sum, t) => sum + (t.unreadForMember || 0),
      0
    );
    onUnreadCountChange?.(unreadTotal);
  }, [threads, onUnreadCountChange]);

  // Initial load + SSE real-time subscription
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setLoadingThreads(true);
        const res = await customerCareService.fetchThreads({
          role: 'MEMBER',
          actorId: member.id,
        });
        if (!active) return;
        const safeThreads = sanitizeThreads(res?.threads);
        setThreads(safeThreads);
        setFreeResponders(Array.isArray(res?.freeResponders) ? res.freeResponders : []);
        if (safeThreads.length > 0 && !selectedThreadId) {
          setSelectedThreadId(safeThreads[0].id);
        }
      } catch {
        // silent fallback
      } finally {
        if (active) setLoadingThreads(false);
      }
    };
    void load();

    const unsubscribe = customerCareService.subscribeCustomerCareEvents({
      role: 'MEMBER',
      actorId: member.id,
      onConnectionChange: (connected) => {
        if (active) setStreamConnected(connected);
      },
      onEvent: (ev) => {
        if (!active) return;
        if (ev.type === 'connected' || ev.type === 'responders_updated') {
          setFreeResponders(Array.isArray(ev.freeResponders) ? ev.freeResponders : []);
        } else if (ev.type === 'thread_created') {
          if (ev.thread?.id) {
            setThreads((prev) => upsertThreadSafe(prev, ev.thread));
            setSelectedThreadId((curr) => curr || ev.thread.id);
          }
        } else if (ev.type === 'thread_updated' || ev.type === 'message_added') {
          if (ev.thread?.id) {
            setThreads((prev) => upsertThreadSafe(prev, ev.thread));
          }
        }
      },
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [member.id]);

  const selectedThread = useMemo(
    () => threads.find((t) => Boolean(t && t.id === selectedThreadId)) || null,
    [threads, selectedThreadId]
  );

  // Mark thread read when member views it
  useEffect(() => {
    if (subTab === 'LIVE_CHAT' && selectedThread && selectedThread.unreadForMember > 0) {
      void customerCareService
        .updateThreadStatus(selectedThread.id, { markReadFor: 'MEMBER' })
        .then((res) => {
          if (res?.thread?.id) {
            setThreads((prev) =>
              sanitizeThreads(prev).map((t) => (t.id === res.thread.id ? res.thread : t))
            );
          }
        })
        .catch(() => {});
    }
  }, [subTab, selectedThread?.id, selectedThread?.unreadForMember]);

  useEffect(() => {
    if (subTab === 'LIVE_CHAT') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [subTab, selectedThread?.messages?.length, sendingChat]);

  const buildWhatsappHref = (customMsg?: string) => {
    const raw = branding.whatsappNumber || branding.phone || '';
    const digits = raw.replace(/\D/g, '');
    if (!digits) return null;
    const normalized = digits.startsWith('01') ? `88${digits}` : digits;
    const text =
      customMsg ||
      `আসসালামু আলাইকুম, আমি ${member.fullNameBn} (ID: ${member.userId || member.id})। BBL SOMITI হেল্পলাইন থেকে সহায়তা চাচ্ছি।`;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
  };

  const buildMailtoHref = (subject: string, bodyText: string) => {
    const to = branding.email || 'bblsomiti26info@gmail.com';
    const fullBody = `${bodyText}\n\n---\nসদস্য: ${member.fullNameBn}\nআইডি: ${member.userId || member.id}\nমোবাইল: ${member.mobileNumber}`;
    return `mailto:${to}?subject=${encodeURIComponent(`[BBL SOMITI] ${subject}`)}&body=${encodeURIComponent(fullBody)}`;
  };

  const handleSendSomitiEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubj = emailSubject.trim();
    const cleanBody = emailMessage.trim();
    if (!cleanSubj || !cleanBody) {
      setEmailFeedback({ type: 'error', text: 'বিষয় এবং বিস্তারিত বার্তা পূরণ করুন।' });
      return;
    }

    setSendingEmail(true);
    setEmailFeedback(null);
    try {
      const res = await customerCareService.createThread({
        memberId: member.id,
        memberUserId: member.userId,
        memberName: member.fullNameBn,
        memberMobile: member.mobileNumber,
        channel: 'EMAIL_INQUIRY',
        subject: cleanSubj,
        category: emailCategory,
        priority: emailPriority,
        initialMessage: cleanBody,
        memberContextSnapshot: accountSnapshot,
      });
      if (res?.thread?.id) {
        setThreads((prev) => upsertThreadSafe(prev, res.thread));
        setSelectedThreadId(res.thread.id);
        setEmailFeedback({
          type: 'success',
          text: `আপনার বার্তা সমিতির অফিসিয়াল কাস্টমার কেয়ার ও অফিস ইনবক্সে সফলভাবে পাঠানো হয়েছে (থ্রেড: ${res.thread.id})।`,
          mailtoHref: buildMailtoHref(cleanSubj, cleanBody),
        });
        setEmailSubject('');
        setEmailMessage('');
      } else {
        setEmailFeedback({
          type: 'error',
          text: 'বার্তা সংরক্ষণের সঠিক তথ্য পাওয়া যায়নি। নিচের ইমেইল অ্যাপ লিংক ব্যবহার করতে পারেন।',
          mailtoHref: buildMailtoHref(cleanSubj, cleanBody),
        });
      }
    } catch (err) {
      setEmailFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'বার্তা পাঠাতে সমস্যা হয়েছে। নিচের ইমেইল অ্যাপ লিংক ব্যবহার করতে পারেন।',
        mailtoHref: buildMailtoHref(cleanSubj, cleanBody),
      });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSendLiveChat = async (textOverride?: string, forceUrgentAi?: boolean) => {
    const cleanText = (textOverride ?? chatInput).trim();
    if (!cleanText || sendingChat) return;

    const shouldUseAi = forceUrgentAi ?? useUrgentAiMode;
    setSendingChat(true);
    setChatFeedback(null);
    if (!textOverride) setChatInput('');

    try {
      if (shouldUseAi) {
        const res = await customerCareService.invokeUrgentAiResolve({
          threadId: selectedThread?.id,
          memberId: member.id,
          memberUserId: member.userId,
          memberName: member.fullNameBn,
          memberMobile: member.mobileNumber,
          message: cleanText,
          accountSnapshot,
          isUrgent: true,
        });
        if (res?.thread?.id) {
          setThreads((prev) => upsertThreadSafe(prev, res.thread));
          setSelectedThreadId(res.thread.id);
        }
      } else if (selectedThread) {
        const res = await customerCareService.sendMessage(selectedThread.id, {
          senderRole: 'MEMBER',
          senderId: member.id,
          senderName: member.fullNameBn,
          text: cleanText,
        });
        if (res?.thread?.id) {
          setThreads((prev) => upsertThreadSafe(prev, res.thread));
        }
      } else {
        const res = await customerCareService.createThread({
          memberId: member.id,
          memberUserId: member.userId,
          memberName: member.fullNameBn,
          memberMobile: member.mobileNumber,
          channel: 'LIVE_CHAT',
          subject: cleanText.slice(0, 60),
          category: 'লাইভ কাস্টমার কেয়ার',
          priority: 'HIGH',
          initialMessage: cleanText,
          memberContextSnapshot: accountSnapshot,
        });
        if (res?.thread?.id) {
          setThreads((prev) => upsertThreadSafe(prev, res.thread));
          setSelectedThreadId(res.thread.id);
        }
      }
    } catch (err: unknown) {
      const errObj = err as { message?: string; data?: { thread?: CareThread } };
      if (errObj?.data?.thread?.id) {
        const fallbackThread = errObj.data.thread;
        setThreads((prev) => upsertThreadSafe(prev, fallbackThread));
        setSelectedThreadId(fallbackThread.id);
      }
      setChatFeedback({
        type: 'error',
        text: errObj?.message || 'বার্তা পাঠাতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
    } finally {
      setSendingChat(false);
    }
  };

  const handleStartTopic = async (topic: (typeof QUICK_CHAT_TOPICS)[number]) => {
    setSubTab('LIVE_CHAT');
    if (topic.urgent) {
      setUseUrgentAiMode(true);
      await handleSendLiveChat(topic.text, true);
    } else {
      setSendingChat(true);
      try {
        const res = await customerCareService.createThread({
          memberId: member.id,
          memberUserId: member.userId,
          memberName: member.fullNameBn,
          memberMobile: member.mobileNumber,
          channel: 'LIVE_CHAT',
          subject: topic.subject,
          category: topic.label,
          priority: 'HIGH',
          initialMessage: topic.text,
          memberContextSnapshot: accountSnapshot,
        });
        if (res?.thread?.id) {
          setThreads((prev) => upsertThreadSafe(prev, res.thread));
          setSelectedThreadId(res.thread.id);
        }
      } catch {
        // ignore
      } finally {
        setSendingChat(false);
      }
    }
  };

  const handleEscalateUrgentHuman = async () => {
    if (!selectedThread) return;
    try {
      const statusRes = await customerCareService.updateThreadStatus(selectedThread.id, {
        status: 'OPEN',
        priority: 'URGENT',
        actorName: member.fullNameBn,
      });
      const msgRes = await customerCareService.sendMessage(selectedThread.id, {
        senderRole: 'MEMBER',
        senderId: member.id,
        senderName: member.fullNameBn,
        text: 'জরুরি অনুরোধ: অনুগ্রহ করে একজন ফ্রি পার্টনার, ম্যানেজার বা স্টাফ এই চ্যাটে দ্রুত যুক্ত হোন।',
        isUrgent: true,
      });
      const updatedThread = msgRes?.thread?.id ? msgRes.thread : statusRes?.thread;
      if (updatedThread?.id) {
        setThreads((prev) => upsertThreadSafe(prev, updatedThread));
      }
      setChatFeedback({
        type: 'success',
        text: 'জরুরি মানবিক সহায়তার অনুরোধ সব ফ্রি পার্টনার, ম্যানেজার ও স্টাফদের কাছে পাঠানো হয়েছে।',
      });
    } catch {
      setChatFeedback({ type: 'error', text: 'জরুরি অনুরোধ পাঠাতে সমস্যা হয়েছে।' });
    }
  };

  const handleExecuteMessageAction = async (msg: CareMessage) => {
    if (!msg.actionType || msg.actionType === 'NONE' || executingMsgId) return;
    setExecutingMsgId(msg.id);
    try {
      const payload = (msg.actionPayload || {}) as Record<string, unknown>;
      const action: PortalAiAction = {
        actionType: msg.actionType as PortalAiActionType,
        actionLabelBn: msg.actionLabelBn,
        actionTab: typeof payload.actionTab === 'string' ? payload.actionTab : undefined,
        profileField: typeof payload.profileField === 'string' ? payload.profileField : undefined,
        proposedValue: typeof payload.proposedValue === 'string' ? payload.proposedValue : undefined,
        amount: typeof payload.amount === 'number' ? payload.amount : undefined,
        paymentMethod: typeof payload.paymentMethod === 'string' ? payload.paymentMethod : undefined,
        paymentType: typeof payload.paymentType === 'string' ? payload.paymentType : undefined,
        monthKey: typeof payload.monthKey === 'string' ? payload.monthKey : undefined,
        transactionReference:
          typeof payload.transactionReference === 'string' ? payload.transactionReference : undefined,
        tenureMonths: typeof payload.tenureMonths === 'number' ? payload.tenureMonths : undefined,
        purpose: typeof payload.purpose === 'string' ? payload.purpose : undefined,
        ticketSubject: typeof payload.ticketSubject === 'string' ? payload.ticketSubject : undefined,
        ticketCategory: typeof payload.ticketCategory === 'string' ? payload.ticketCategory : undefined,
        ticketMessage: typeof payload.ticketMessage === 'string' ? payload.ticketMessage : undefined,
      };
      const outcome = await onExecuteAiAction(action);
      setExecutedMsgResults((prev) => ({ ...prev, [msg.id]: outcome }));
    } catch {
      setExecutedMsgResults((prev) => ({
        ...prev,
        [msg.id]: { success: false, message: 'সমাধানটি প্রয়োগ করা যায়নি।' },
      }));
    } finally {
      setExecutingMsgId(null);
    }
  };

  const whatsappHref = buildWhatsappHref();
  const safeThreads = useMemo(() => sanitizeThreads(threads), [threads]);
  const totalUnread = safeThreads.reduce((sum, t) => sum + (t.unreadForMember || 0), 0);
  const emailThreads = safeThreads.filter((t) => t.channel === 'EMAIL_INQUIRY');

  return (
    <div className="space-y-5 animate-fadeIn font-bengali">
      {/* Top Customer Care Banner & Sub-navigation */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-800 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                {somitiNameBn} · হেল্পলাইন ও কাস্টমার কেয়ার
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                সরাসরি হেল্পলাইন, সমিতির অফিসিয়াল ইমেইল বার্তা, অথবা ফ্রি পার্টনার, ম্যানেজার, স্টাফ ও জরুরি AI-এর সাথে লাইভ চ্যাট করুন।
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1.5 ${
                freeResponders.length > 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-800'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  freeResponders.length > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-500'
                }`}
              />
              {freeResponders.length > 0
                ? `${freeResponders.length} জন প্রতিনিধি অনলাইনে ফ্রি`
                : 'AI কাস্টমার কেয়ার ২৪/৭ সক্রিয়'}
            </span>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSubTab('HELPLINE')}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              subTab === 'HELPLINE'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Phone className="w-4 h-4" />
            <span>হেল্পলাইন আইটেম ও তথ্য</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('EMAIL')}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              subTab === 'EMAIL'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>সমিতির ইমেইলে মেসেজ</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('LIVE_CHAT')}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              subTab === 'LIVE_CHAT'
                ? 'bg-indigo-700 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>লাইভ চ্যাট ও জরুরি AI</span>
            {totalUnread > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono text-[11px] font-black">
                {totalUnread}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-TAB 1: HELPLINE DIRECTORY & READ-ONLY SECURITY POLICY              */}
      {/* ===================================================================== */}
      {subTab === 'HELPLINE' && (
        <div className="space-y-5">
          {/* Read-Only Account Protection Notice */}
          <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-extrabold text-sm">
                  সদস্য আইডি থেকে সরাসরি ডেটা পরিবর্তন সুরক্ষা (Read-Only Protection)
                </p>
                <p className="text-amber-900 leading-relaxed">
                  নিরাপত্তা ও হিসাবের স্বচ্ছতার জন্য সদস্য আইডি থেকে ব্যক্তিগত প্রোফাইল, মোবাইল, এনআইডি, নমিনি, জামিনদার বা জমার হিসাব সরাসরি এডিট করা যায় না। কোনো তথ্য সংশোধনের প্রয়োজন হলে সমিতির ইমেইল বার্তা বা লাইভ চ্যাটে জানালে যাচাই করে আপডেট করা হবে।
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEmailCategory('তথ্য সংশোধন অনুরোধ');
                  setEmailSubject('সদস্য প্রোফাইল / নমিনি / জামিনদার তথ্য সংশোধন অনুরোধ');
                  setSubTab('EMAIL');
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs cursor-pointer"
              >
                সংশোধনের মেসেজ পাঠান
              </button>
              <button
                type="button"
                onClick={() => setSubTab('LIVE_CHAT')}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs cursor-pointer"
              >
                লাইভ চ্যাট খুলুন
              </button>
            </div>
          </div>

          {/* Helpline Items Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Phone Call Helpline */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Phone className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">সরাসরি ফোন হেল্পলাইন</h4>
                <p className="text-xs font-mono font-bold text-emerald-800">
                  {branding.phone || '+880 1711-000000'}
                </p>
                <p className="text-xs text-slate-500">কিস্তি, ঋণ বা জরুরি পরামর্শের জন্য কল করুন</p>
              </div>
              <a
                href={`tel:${(branding.phone || '+8801711000000').replace(/\s+/g, '')}`}
                className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>কল করুন</span>
              </a>
            </div>

            {/* WhatsApp Helpline */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-green-50 text-green-700 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">হোয়াটসঅ্যাপ সাপোর্ট</h4>
                <p className="text-xs font-mono font-bold text-green-800">
                  {branding.whatsappNumber || branding.phone || '+8801711000000'}
                </p>
                <p className="text-xs text-slate-500">পেমেন্ট স্লিপ বা নথি ছবি পাঠাতে ব্যবহার করুন</p>
              </div>
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>WhatsApp-এ বার্তা দিন</span>
                </a>
              )}
            </div>

            {/* Official Somiti Email */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <Mail className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">সমিতির অফিসিয়াল ইমেইল</h4>
                <p className="text-xs font-mono font-bold text-blue-800 break-all">
                  {branding.email || 'bblsomiti26info@gmail.com'}
                </p>
                <p className="text-xs text-slate-500">লিখিত অভিযোগ, তথ্য সংশোধন ও অফিসিয়াল চিঠি</p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('EMAIL')}
                className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>সমিতিকে ইমেইল মেসেজ দিন</span>
              </button>
            </div>

            {/* Office Address & Hours */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <MapPin className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">প্রধান কার্যালয় ও সময়</h4>
                <p className="text-xs font-bold text-slate-800">{somitiAddress}</p>
                <p className="text-xs text-slate-500 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>শনি – বৃহস্পতি (সকাল ৯টা – রাত ৮টা)</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('LIVE_CHAT')}
                className="w-full py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>তাৎক্ষণিক লাইভ চ্যাট</span>
              </button>
            </div>
          </div>

          {/* Cooperative Key Helpline Rules & Live Responders Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" />
                <span>সদস্যদের প্রয়োজনীয় নিয়মাবলী ও তথ্য</span>
              </h4>
              <ul className="space-y-2 text-xs text-slate-700">
                <li className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <strong>১. কিস্তি পরিশোধ সময়:</strong> প্রতি মাসের ১ থেকে ১০ তারিখের মধ্যে (অথবা সাপ্তাহিক নির্ধারিত দিনে) কিস্তি পরিশোধ করুন।
                </li>
                <li className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <strong>২. নতুন ঋণের শর্ত:</strong> ভর্তি ফি, কল্যাণ তহবিল, প্রাথমিক সঞ্চয় এবং নমিনি ও জামিনদারের তথ্য অফিস থেকে যাচাইকৃত হতে হবে।
                </li>
                <li className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <strong>৩. তথ্য সংশোধন পদ্ধতি:</strong> আপনার নাম, মোবাইল, ঠিকানা, নমিনি বা জামিনদার বদলাতে চাইলে এখান থেকে মেসেজ দিন — অফিস থেকে যাচাই করে আপডেট করা হবে।
                </li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-700" />
                  <span>কাস্টমার কেয়ার ও ফ্রি সাপোর্ট টিম</span>
                </h4>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {freeResponders.length} জন ফ্রি
                </span>
              </div>
              {freeResponders.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {freeResponders.map((r) => (
                    <div
                      key={`${r.role}:${r.responderId}`}
                      className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center gap-2"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <div>
                        <span className="font-bold text-slate-900 block">{r.responderName}</span>
                        <span className="text-[11px] text-emerald-800">{r.roleLabelBn}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-700" />
                    <span>এই মুহূর্তে পার্টনার বা স্টাফরা ব্যস্ত — তবে জরুরি AI কাস্টমার কেয়ার সম্পূর্ণ সক্রিয়!</span>
                  </p>
                  <p className="text-indigo-800">
                    যেকোনো জরুরি সমস্যার জন্য লাইভ চ্যাটে লিখুন — আমাদের সর্বক্ষমতাসম্পন্ন AI তাৎক্ষণিক সমাধান দেবে এবং আপনার বার্তা ফ্রি পার্টনার/ম্যানেজার/স্টাফদের কিউতেও থাকবে।
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_CHAT_TOPICS.map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    onClick={() => void handleStartTopic(topic)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-xs font-bold text-slate-800 cursor-pointer flex items-center gap-1"
                  >
                    <Zap className="w-3 h-3 text-amber-500" />
                    <span>{topic.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Read-Only History of Previous Admin Profile Requests (View Only) */}
          {profileRequests.length > 0 && (
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
              <h4 className="text-sm font-extrabold text-slate-900">
                পূর্বে দাখিলকৃত তথ্য সংশোধন আবেদনের অবস্থা (শুধুমাত্র দেখার জন্য)
              </h4>
              <div className="space-y-2">
                {profileRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-blue-700 mr-2">{req.id}</span>
                      <span className="font-bold text-slate-800">{req.requestType}</span>
                      <span className="text-slate-500 ml-2 font-mono">{req.requestDate}</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded font-mono font-bold text-xs self-start sm:self-auto ${
                        req.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : req.status === 'PENDING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 2: SOMITI OFFICIAL EMAIL / MESSAGE COMPOSER                    */}
      {/* ===================================================================== */}
      {subTab === 'EMAIL' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 p-5 sm:p-6 rounded-3xl bg-white border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-700" />
                  <span>সমিতির অফিসিয়াল ইমেইলে বার্তা পাঠান</span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  প্রাপক: <strong className="font-mono text-blue-800">{branding.email || 'bblsomiti26info@gmail.com'}</strong> (অফিস ও কাস্টমার কেয়ার ডেস্ক)
                </p>
              </div>
            </div>

            {emailFeedback && (
              <div
                className={`p-3.5 rounded-2xl text-xs space-y-2 border ${
                  emailFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <p className="font-bold">{emailFeedback.text}</p>
                {emailFeedback.mailtoHref && (
                  <a
                    href={emailFeedback.mailtoHref}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>ইমেইল অ্যাপ দিয়ে সরাসরি পাঠান</span>
                  </a>
                )}
              </div>
            )}

            <form onSubmit={handleSendSomitiEmail} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">বার্তার বিভাগ *</label>
                  <select
                    value={emailCategory}
                    onChange={(e) => setEmailCategory(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    {CARE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">গুরুত্ব (Priority) *</label>
                  <select
                    value={emailPriority}
                    onChange={(e) => setEmailPriority(e.target.value as 'NORMAL' | 'HIGH' | 'URGENT')}
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    <option value="NORMAL">সাধারণ (Normal)</option>
                    <option value="HIGH">গুরুত্বপূর্ণ (High)</option>
                    <option value="URGENT">অতি জরুরি (Urgent)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">বিষয় (Subject) *</label>
                <input
                  type="text"
                  required
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="যেমন: মোবাইল নম্বর বা নমিনি তথ্য সংশোধন অনুরোধ"
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">বিস্তারিত বার্তা *</label>
                <textarea
                  rows={5}
                  required
                  value={emailMessage}
                  onChange={(e) => setEmailMessage(e.target.value)}
                  placeholder="আপনার সদস্য আইডি, যে তথ্য বা হিসাব নিয়ে সাহায্য/সংশোধন চান তা বিস্তারিত লিখুন..."
                  className="w-full p-3 rounded-xl border border-slate-300 focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <a
                  href={buildMailtoHref(
                    emailSubject || emailCategory,
                    emailMessage || 'সম্মানিত কর্তৃপক্ষ, আমার অ্যাকাউন্ট সংক্রান্ত সহায়তা প্রয়োজন।'
                  )}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>নিজস্ব Mail App খুলুন</span>
                </a>

                <button
                  type="submit"
                  disabled={sendingEmail}
                  className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {sendingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>সমিতির ইমেইল ইনবক্সে পাঠান</span>
                </button>
              </div>
            </form>
          </div>

          {/* Sent Email Inquiries List */}
          <div className="p-5 rounded-3xl bg-white border border-slate-200 shadow-xs space-y-3">
            <h4 className="text-sm font-extrabold text-slate-900">
              প্রেরিত ইমেইল বার্তাসমূহ ({emailThreads.length})
            </h4>
            {emailThreads.length === 0 ? (
              <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
                এখনো কোনো ইমেইল বার্তা পাঠানো হয়নি।
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {emailThreads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(t.id);
                      setSubTab('LIVE_CHAT');
                    }}
                    className="w-full text-left p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 transition-colors space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-blue-700 text-xs">{t.id}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          t.status === 'RESOLVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : t.status === 'CLAIMED'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {t.status === 'RESOLVED' ? 'সমাধানকৃত' : t.status === 'CLAIMED' ? 'চলমান' : 'অপেক্ষমাণ'}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 truncate">{t.subject}</p>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{t.lastMessagePreview}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUB-TAB 3: REAL-TIME LIVE CHAT + URGENT FULL-CAPABILITY AI CARE        */}
      {/* ===================================================================== */}
      {subTab === 'LIVE_CHAT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Thread List */}
          <div className="lg:col-span-4 rounded-3xl bg-white border border-slate-200 shadow-xs p-4 flex flex-col gap-3 max-h-[650px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-extrabold text-slate-900">কথোপকথন ({safeThreads.length})</h4>
                <span
                  className={`w-2 h-2 rounded-full ${streamConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  title={streamConnected ? 'রিয়েল-টাইম সংযুক্ত' : 'পুনঃসংযোগ হচ্ছে'}
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedThreadId(null)}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন চ্যাট</span>
              </button>
            </div>

            {loadingThreads ? (
              <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>লোড হচ্ছে...</span>
              </div>
            ) : safeThreads.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2 text-center">
                <p>এখনো কোনো লাইভ চ্যাট শুরু হয়নি।</p>
                <p>ডানদিকে বার্তা লিখলেই সরাসরি ফ্রি পার্টনার, ম্যানেজার, স্টাফ বা জরুরি AI যুক্ত হবে।</p>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                {safeThreads.map((t) => {
                  const active = selectedThread?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedThreadId(t.id)}
                      className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer space-y-1 ${
                        active
                          ? 'bg-indigo-50 border-indigo-400 shadow-2xs'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-mono font-bold text-indigo-700">
                          {t.channel === 'URGENT_AI'
                            ? 'জরুরি AI'
                            : t.channel === 'EMAIL_INQUIRY'
                            ? 'ইমেইল'
                            : 'লাইভ চ্যাট'}
                        </span>
                        <div className="flex items-center gap-1">
                          {t.unreadForMember > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                              {t.unreadForMember}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              t.status === 'RESOLVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : t.priority === 'URGENT'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {t.status === 'RESOLVED' ? 'সমাধান' : t.claimedByName ? 'চলমান' : 'অপেক্ষমাণ'}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs font-extrabold text-slate-900 truncate">{t.subject}</p>
                      <p className="text-[11px] text-slate-500 truncate">{t.lastMessagePreview}</p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Active Chat Window */}
          <div className="lg:col-span-8 rounded-3xl bg-white border border-slate-200 shadow-xs flex flex-col h-[650px] overflow-hidden">
            {/* Chat Header */}
            <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h4 className="text-sm font-extrabold text-slate-900 truncate">
                  {selectedThread ? selectedThread.subject : 'নতুন কাস্টমার কেয়ার কথোপকথন'}
                </h4>
                <p className="text-[11px] text-slate-600 truncate">
                  {selectedThread?.claimedByName
                    ? `দায়িত্বে আছেন: ${selectedThread.claimedByName} (${selectedThread.claimedByRole || ''})`
                    : freeResponders.length > 0
                    ? `ফ্রি আছেন: ${freeResponders.slice(0, 3).map((r) => r.responderName).join(', ')}`
                    : 'জরুরি হলে AI নিজেই আপনার অ্যাকাউন্ট পরীক্ষা করে সমাধান দেবে'}
                </p>
              </div>

              {selectedThread && selectedThread.status !== 'RESOLVED' && (
                <button
                  type="button"
                  onClick={() => void handleEscalateUrgentHuman()}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>জরুরি মানবিক সহায়তা চান</span>
                </button>
              )}
            </div>

            {/* Messages Area */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
              {(!selectedThread || (selectedThread.messages?.length ?? 0) === 0) && (
                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs space-y-1.5">
                    <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>লাইভ কাস্টমার কেয়ার ও জরুরি AI সহায়তা</span>
                    </p>
                    <p className="text-slate-600 leading-relaxed">
                      আপনার সমস্যার কথা লিখুন। যেকোনো ফ্রি পার্টনার, ম্যানেজার বা সমিতি স্টাফ সরাসরি এখানে উত্তর দেবেন। আর অতি জরুরি হলে <strong>“জরুরি AI সমাধান”</strong> মোড চালু রাখলে AI আপনার অ্যাকাউন্ট দেখে সাথে সাথে সমাধান দিয়ে দেবে।
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {QUICK_CHAT_TOPICS.map((topic) => (
                      <button
                        key={topic.label}
                        type="button"
                        onClick={() => void handleStartTopic(topic)}
                        className="text-left p-3 rounded-2xl bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs font-bold text-slate-800 cursor-pointer space-y-1"
                      >
                        <span className="block">{topic.label}</span>
                        <span className="text-[11px] font-normal text-slate-500 block line-clamp-2">
                          {topic.text}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedThread?.messages.map((msg) => {
                if (msg.senderRole === 'SYSTEM') {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <span className="px-3 py-1 rounded-full bg-slate-200/80 text-slate-700 text-[11px] font-semibold">
                        {msg.text}
                      </span>
                    </div>
                  );
                }

                const isMember = msg.senderRole === 'MEMBER';
                const isAi = msg.senderRole === 'AI_AGENT';
                const actionOutcome = executedMsgResults[msg.id];

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMember ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-500">
                      <span className="font-bold text-slate-700">{msg.senderName}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                          isAi
                            ? 'bg-indigo-100 text-indigo-800'
                            : isMember
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {msg.senderRoleLabelBn}
                      </span>
                      <span className="font-mono text-[10px]">
                        {new Date(msg.createdAt).toLocaleTimeString('bn-BD', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div
                      className={`max-w-[90%] sm:max-w-[80%] rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-2xs space-y-2 ${
                        isMember
                          ? 'bg-emerald-700 text-white rounded-br-sm'
                          : isAi
                          ? 'bg-white border-2 border-indigo-200 text-slate-800 rounded-bl-sm'
                          : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                      }`}
                    >
                      {msg.detectedIssue && (
                        <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[11px] flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <strong className="block">শনাক্তকৃত সমস্যা:</strong>
                            <span>{msg.detectedIssue}</span>
                          </div>
                        </div>
                      )}

                      <p className="whitespace-pre-wrap">{msg.text}</p>

                      {msg.solutionSummary && (
                        <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-[11px] flex items-start gap-1.5">
                          <Wrench className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <div>
                            <strong className="block">সমাধান:</strong>
                            <span>{msg.solutionSummary}</span>
                          </div>
                        </div>
                      )}

                      {isAi && msg.actionType && msg.actionType !== 'NONE' && (
                        <div className="pt-1 space-y-1.5">
                          <button
                            type="button"
                            disabled={!!actionOutcome?.success || executingMsgId === msg.id}
                            onClick={() => void handleExecuteMessageAction(msg)}
                            className={`w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-70 ${
                              actionOutcome?.success
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-indigo-700 hover:bg-indigo-800 text-white'
                            }`}
                          >
                            {executingMsgId === msg.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : actionOutcome?.success ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <Wrench className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {actionOutcome?.success
                                ? 'সমাধান কার্যকর হয়েছে'
                                : msg.actionLabelBn || 'AI সমাধান কার্যকর করুন'}
                            </span>
                          </button>

                          {actionOutcome && (
                            <div
                              className={`p-2 rounded-xl text-[11px] font-semibold ${
                                actionOutcome.success
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-800 border border-rose-200'
                              }`}
                            >
                              {actionOutcome.message}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {sendingChat && (
                <div className="flex items-start">
                  <div className="bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5 text-xs text-slate-600 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-700" />
                    <span>
                      {useUrgentAiMode
                        ? 'জরুরি AI আপনার অ্যাকাউন্ট বিশ্লেষণ ও সমাধান তৈরি করছে...'
                        : 'বার্তা পাঠানো হচ্ছে...'}
                    </span>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Chat Mode Switch + Input */}
            <div className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0">
              {chatFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-semibold ${
                    chatFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {chatFeedback.text}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setUseUrgentAiMode(false)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                      !useUrgentAiMode
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    মানবিক লাইভ চ্যাট (পার্টনার/স্টাফ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseUrgentAiMode(true)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer flex items-center gap-1 transition-colors ${
                      useUrgentAiMode
                        ? 'bg-indigo-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>জরুরি AI কাস্টমার কেয়ার</span>
                  </button>
                </div>
                <span className="text-slate-500">
                  {useUrgentAiMode
                    ? 'AI নিজেই সমাধান দেবে ও কিউতে সংরক্ষিত থাকবে'
                    : 'ফ্রি পার্টনার, ম্যানেজার ও স্টাফদের কাছে যাবে'}
                </span>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendLiveChat();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={sendingChat}
                  placeholder={
                    useUrgentAiMode
                      ? 'জরুরি সমস্যা লিখুন — AI এখনই সমাধান দেবে...'
                      : 'কাস্টমার কেয়ারে লাইভ বার্তা লিখুন...'
                  }
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs focus:outline-hidden focus:border-indigo-600"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  className={`min-h-[42px] px-4 rounded-xl text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    useUrgentAiMode ? 'bg-indigo-700 hover:bg-indigo-800' : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  {sendingChat ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span className="hidden sm:inline">পাঠান</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
