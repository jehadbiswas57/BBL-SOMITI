import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Headphones,
  MessageCircle,
  Send,
  Loader2,
  CheckCircle2,
  UserCheck,
  Bot,
  Mail,
  AlertTriangle,
  Unlock,
  RotateCcw,
  Users,
  Phone,
  ShieldCheck,
  Edit3,
} from 'lucide-react';
import { BrandingSettings } from '../../types/dashboard';
import { Language } from '../../types';
import {
  customerCareService,
  CareThread,
  ResponderPresence,
  ResponderRole,
} from '../../services/customerCareService';

interface StaffPartnerLiveChatDeskProps {
  responderRole: ResponderRole;
  responderId: string;
  responderName: string;
  branding?: BrandingSettings;
  onUnreadCountChange?: (count: number) => void;
  onOpenMemberReceipt?: (receiptNumber: string, memberId?: string) => void;
  lang?: Language;
}

type QueueFilter = 'ALL' | 'OPEN' | 'URGENT_AI' | 'EMAIL' | 'RESOLVED';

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

export const StaffPartnerLiveChatDesk: React.FC<StaffPartnerLiveChatDeskProps> = ({
  responderRole,
  responderId,
  responderName,
  onUnreadCountChange,
  onOpenMemberReceipt,
  lang = 'bn',
}) => {
  const isBn = lang === 'bn';
  const storageKey = `bbl_care_free_${responderRole}_${responderId}`;
  const [isFree, setIsFree] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [threads, setThreads] = useState<CareThread[]>([]);
  const [freeResponders, setFreeResponders] = useState<ResponderPresence[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<QueueFilter>('ALL');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Sync unread count to parent Portal / Sidebar badge
  useEffect(() => {
    const unread = threads.reduce(
      (sum, t) => sum + (t.status !== 'RESOLVED' ? t.unreadForResponders || 0 : 0),
      0
    );
    onUnreadCountChange?.(unread);
  }, [threads, onUnreadCountChange]);

  // Publish Free/Busy presence + 30s heartbeat while free
  useEffect(() => {
    let active = true;
    const pushAvailability = (freeFlag: boolean) => {
      void customerCareService
        .setResponderAvailability({
          responderId,
          responderName,
          role: responderRole,
          isFree: freeFlag,
        })
        .then((res) => {
          if (active) setFreeResponders(res.freeResponders || []);
        })
        .catch(() => {});
    };

    pushAvailability(isFree);

    const timer = isFree ? setInterval(() => pushAvailability(true), 30_000) : null;

    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [isFree, responderId, responderName, responderRole]);

  // Load threads & subscribe to real-time SSE
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setLoading(true);
        const res = await customerCareService.fetchThreads({
          role: responderRole,
          actorId: responderId,
        });
        if (!active) return;
        const safeThreads = sanitizeThreads(res?.threads);
        setThreads(safeThreads);
        setFreeResponders(Array.isArray(res?.freeResponders) ? res.freeResponders : []);
        if (safeThreads.length > 0 && !selectedThreadId) {
          setSelectedThreadId(safeThreads[0].id);
        }
      } catch {
        // silent
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();

    const unsubscribe = customerCareService.subscribeCustomerCareEvents({
      role: responderRole,
      actorId: responderId,
      onConnectionChange: (conn) => {
        if (active) setStreamConnected(conn);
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
  }, [responderRole, responderId]);

  const toggleFreeStatus = () => {
    const next = !isFree;
    setIsFree(next);
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {
      // ignore storage errors
    }
  };

  const safeThreads = useMemo(() => sanitizeThreads(threads), [threads]);

  const filteredThreads = useMemo(() => {
    switch (filter) {
      case 'OPEN':
        return safeThreads.filter((t) => t.status === 'OPEN' || t.status === 'CLAIMED');
      case 'URGENT_AI':
        return safeThreads.filter(
          (t) => t.priority === 'URGENT' || t.channel === 'URGENT_AI' || t.aiHandlingActive
        );
      case 'EMAIL':
        return safeThreads.filter((t) => t.channel === 'EMAIL_INQUIRY');
      case 'RESOLVED':
        return safeThreads.filter((t) => t.status === 'RESOLVED');
      default:
        return safeThreads;
    }
  }, [safeThreads, filter]);

  const selectedThread = useMemo(
    () => safeThreads.find((t) => t.id === selectedThreadId) || filteredThreads[0] || null,
    [safeThreads, filteredThreads, selectedThreadId]
  );

  // Mark selected thread read for responders
  useEffect(() => {
    if (selectedThread && selectedThread.unreadForResponders > 0) {
      void customerCareService
        .updateThreadStatus(selectedThread.id, { markReadFor: 'RESPONDER' })
        .then((res) => {
          if (res?.thread?.id) {
            setThreads((prev) =>
              sanitizeThreads(prev).map((t) => (t.id === res.thread.id ? res.thread : t))
            );
          }
        })
        .catch(() => {});
    }
  }, [selectedThread?.id, selectedThread?.unreadForResponders]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedThread?.id, selectedThread?.messages.length]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedThread || !replyText.trim() || sending) return;
    setSending(true);
    setFeedback(null);
    const clean = replyText.trim();
    setReplyText('');
    try {
      const res = await customerCareService.sendMessage(selectedThread.id, {
        senderRole: responderRole,
        senderId: responderId,
        senderName: responderName,
        text: clean,
      });
      if (res?.thread?.id) {
        setThreads((prev) => upsertThreadSafe(prev, res.thread));
      }
    } catch (err) {
      setReplyText(clean);
      setFeedback(
        err instanceof Error
          ? err.message
          : isBn ? 'উত্তর পাঠাতে সমস্যা হয়েছে।' : 'Failed to send reply.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleClaimOrRelease = async (action: 'claim' | 'release') => {
    if (!selectedThread || statusBusy) return;
    setStatusBusy(true);
    try {
      const res = await customerCareService.claimOrReleaseThread(selectedThread.id, {
        action,
        responderId,
        responderName,
        role: responderRole,
      });
      if (res?.thread?.id) {
        setThreads((prev) => upsertThreadSafe(prev, res.thread));
      }
    } catch {
      setFeedback(isBn ? 'দায়িত্ব আপডেট করা যায়নি।' : 'Failed to update assignment.');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleToggleResolve = async () => {
    if (!selectedThread || statusBusy) return;
    setStatusBusy(true);
    const nextStatus = selectedThread.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED';
    try {
      const res = await customerCareService.updateThreadStatus(selectedThread.id, {
        status: nextStatus,
        actorName: responderName,
      });
      if (res?.thread?.id) {
        setThreads((prev) => upsertThreadSafe(prev, res.thread));
      }
    } catch {
      setFeedback(isBn ? 'স্ট্যাটাস পরিবর্তন করা যায়নি।' : 'Failed to update status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const renderSnapshotPills = (snap?: Record<string, unknown>) => {
    if (!snap) return null;
    const pills: string[] = [];
    if (typeof snap.currentSavingsBalance === 'number') {
      pills.push(`${isBn ? 'সঞ্চয়:' : 'Savings:'} ৳${snap.currentSavingsBalance.toLocaleString('en-US')}`);
    }
    if (typeof snap.overdueCount === 'number' && snap.overdueCount > 0) {
      pills.push(isBn ? `বকেয়া কিস্তি: ${snap.overdueCount}টি` : `Overdue: ${snap.overdueCount}`);
    }
    if (Array.isArray(snap.loans)) {
      pills.push(isBn ? `ঋণ হিসাব: ${snap.loans.length}টি` : `Loans: ${snap.loans.length}`);
    }
    if (snap.hasNominee === false || snap.hasGuarantor === false) {
      pills.push(isBn ? 'নমিনি/জামিনদার অসম্পূর্ণ' : 'Nominee/Guarantor Incomplete');
    }
    if (pills.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5 px-4 py-2 bg-blue-50/70 border-b border-blue-100 text-[11px]">
        <span className="font-bold text-blue-900 mr-1">
          {isBn ? 'সদস্য অ্যাকাউন্ট সারসংক্ষেপ:' : 'Member Account Summary:'}
        </span>
        {pills.map((p) => (
          <span
            key={p}
            className="px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-900 font-semibold"
          >
            {p}
          </span>
        ))}
      </div>
    );
  };

  const roleTitle =
    responderRole === 'PARTNER'
      ? isBn ? 'পার্টনার কাস্টমার কেয়ার ডেস্ক (যখন ফ্রি থাকবেন)' : 'Partner Customer Care Desk (When Available)'
      : responderRole === 'MANAGER'
      ? isBn ? 'ম্যানেজার কাস্টমার কেয়ার ও লাইভ চ্যাট' : 'Manager Customer Care & Live Chat'
      : responderRole === 'ADMIN'
      ? isBn ? 'সমিতি অফিস কাস্টমার কেয়ার কেন্দ্র' : 'Society Office Customer Care Desk'
      : isBn ? 'সমিতি স্টাফ লাইভ কাস্টমার কেয়ার' : 'Society Staff Live Customer Care';

  const waitingCount = threads.filter((t) => t.status === 'OPEN').length;
  const urgentCount = threads.filter((t) => t.priority === 'URGENT' && t.status !== 'RESOLVED').length;

  return (
    <div className={`space-y-4 animate-fadeIn ${isBn ? 'font-bengali' : ''}`}>
      {/* Top Presence & Queue Header */}
      <div className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-800 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2 flex-wrap">
                <span>{roleTitle}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    streamConnected
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {streamConnected
                    ? isBn ? 'রিয়েল-টাইম লাইভ' : 'Real-Time Live'
                    : isBn ? 'সংযোগ হচ্ছে' : 'Connecting'}
                </span>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {isBn
                  ? 'সদস্যদের লাইভ চ্যাট, সমিতির ইমেইল বার্তা ও জরুরি AI হ্যান্ডঅফ এখানে সাথে সাথে দেখতে পাবেন।'
                  : 'View member live chats, society email messages, and urgent AI handoffs in real time.'}
              </p>
            </div>
          </div>

          {/* Free/Busy Availability Switch */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleFreeStatus}
              className={`min-h-[44px] px-4 py-2 rounded-2xl border text-xs font-extrabold flex items-center gap-2 cursor-pointer transition-all ${
                isFree
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700 shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${isFree ? 'bg-emerald-300 animate-pulse' : 'bg-slate-400'}`} />
              <span>
                {isFree
                  ? isBn ? 'আমি এখন ফ্রি আছি (লাইভ চ্যাটে উত্তর দিতে প্রস্তুত)' : 'Available (Ready for Live Chat)'
                  : isBn ? 'ব্যস্ত / অফলাইন (ফ্রি মোড চালু করুন)' : 'Busy / Offline (Switch to Available)'}
              </span>
            </button>
          </div>
        </div>

        {/* Team Free Presence Bar + Queue Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-slate-600 flex items-center gap-1 mr-1">
              <Users className="w-3.5 h-3.5 text-emerald-700" />
              <span>{isBn ? `ফ্রি সাপোর্ট টিম (${freeResponders.length}):` : `Available Team (${freeResponders.length}):`}</span>
            </span>
            {freeResponders.length === 0 ? (
              <span className="text-slate-400">{isBn ? 'কেউ ফ্রি নেই' : 'None available'}</span>
            ) : (
              freeResponders.map((r) => (
                <span
                  key={`${r.role}:${r.responderId}`}
                  className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-[11px]"
                >
                  {r.responderName} · {r.roleLabelBn}
                </span>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'ALL' as QueueFilter, label: isBn ? `সব (${threads.length})` : `All (${threads.length})` },
              { id: 'OPEN' as QueueFilter, label: isBn ? `অপেক্ষমাণ (${waitingCount})` : `Open (${waitingCount})` },
              { id: 'URGENT_AI' as QueueFilter, label: isBn ? `জরুরি / AI (${urgentCount})` : `Urgent / AI (${urgentCount})` },
              { id: 'EMAIL' as QueueFilter, label: isBn ? 'ইমেইল বার্তা' : 'Email' },
              { id: 'RESOLVED' as QueueFilter, label: isBn ? 'সমাধানকৃত' : 'Resolved' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                  filter === tab.id
                    ? 'bg-blue-800 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Split Pane: Queue List & Active Thread */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Queue List */}
        <div className="lg:col-span-4 rounded-3xl bg-white border border-slate-200 shadow-xs p-4 flex flex-col gap-2 max-h-[620px]">
          <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wide pb-2 border-b border-slate-100">
            {isBn ? `সদস্য চ্যাট ও ইমেইল কিউ (${filteredThreads.length})` : `Member Chat & Email Queue (${filteredThreads.length})`}
          </h4>
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{isBn ? 'লোড হচ্ছে...' : 'Loading...'}</span>
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {isBn ? 'এই বিভাগে কোনো কাস্টমার কেয়ার বার্তা নেই।' : 'No customer care messages in this filter.'}
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
              {filteredThreads.map((t) => {
                const active = selectedThread?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedThreadId(t.id)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                      active
                        ? 'bg-blue-50 border-blue-400 shadow-2xs'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-extrabold text-xs text-slate-900 truncate">
                        {t.memberName} ({t.memberUserId || t.memberId})
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {t.unreadForResponders > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                            {t.unreadForResponders}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            t.priority === 'URGENT'
                              ? 'bg-rose-100 text-rose-800'
                              : t.status === 'RESOLVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {t.priority === 'URGENT'
                            ? isBn ? 'জরুরি' : 'URGENT'
                            : t.status === 'RESOLVED'
                            ? isBn ? 'সমাধান' : 'RESOLVED'
                            : t.status}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs font-bold text-blue-800 truncate">{t.subject}</p>
                    <p className="text-[11px] text-slate-500 truncate">{t.lastMessagePreview}</p>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span className="flex items-center gap-1">
                        {t.channel === 'EMAIL_INQUIRY' ? (
                          <Mail className="w-3 h-3 text-blue-600" />
                        ) : t.channel === 'URGENT_AI' ? (
                          <Bot className="w-3 h-3 text-indigo-600" />
                        ) : (
                          <MessageCircle className="w-3 h-3 text-emerald-600" />
                        )}
                        <span>{t.channel}</span>
                      </span>
                      <span>
                        {t.claimedByName
                          ? `${isBn ? 'দায়িত্ব:' : 'Assigned:'} ${t.claimedByName}`
                          : isBn ? 'যেকোনো ফ্রি সদস্য/স্টাফ' : 'Unassigned'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Conversation Pane */}
        <div className="lg:col-span-8 rounded-3xl bg-white border border-slate-200 shadow-xs flex flex-col h-[620px] overflow-hidden">
          {!selectedThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 text-xs space-y-2">
              <MessageCircle className="w-10 h-10 text-slate-300" />
              <p className="font-bold text-slate-600">
                {isBn ? 'বাম পাশ থেকে একটি সদস্য কথোপকথন নির্বাচন করুন' : 'Select a member conversation from the left'}
              </p>
              <p>
                {isBn
                  ? 'যেকোনো ফ্রি পার্টনার, ম্যানেজার বা স্টাফ সদস্যদের সরাসরি উত্তর দিতে পারবেন।'
                  : 'Any available partner, manager, or staff member can reply directly.'}
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-extrabold text-slate-900 truncate">
                      {selectedThread.memberName}
                    </h4>
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-mono text-[11px] font-bold">
                      {selectedThread.memberUserId || selectedThread.memberId}
                    </span>
                    {selectedThread.memberMobile && (
                      <span className="text-xs font-mono text-slate-600 flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        {selectedThread.memberMobile}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-700 truncate mt-0.5">
                    {isBn ? 'বিষয়:' : 'Subject:'} {selectedThread.subject}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onOpenMemberReceipt && (() => {
                    const snapRcp =
                      typeof selectedThread.memberContextSnapshot?.receiptNumber === 'string'
                        ? selectedThread.memberContextSnapshot.receiptNumber
                        : null;
                    const subjMatch = /রসিদ\s*#?([A-Za-z0-9-]+)/i.exec(selectedThread.subject || '');
                    const rcpNo = snapRcp || (subjMatch ? subjMatch[1] : null);
                    if (!rcpNo) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => onOpenMemberReceipt(rcpNo, selectedThread.memberId)}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{isBn ? 'রসিদ/ডিপোজিট সংশোধন করুন' : 'Correct Receipt/Deposit'}</span>
                      </button>
                    );
                  })()}
                  {selectedThread.claimedById === responderId ? (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleClaimOrRelease('release')}
                      className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>{isBn ? 'উন্মুক্ত করুন' : 'Release'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleClaimOrRelease('claim')}
                      className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{isBn ? 'দায়িত্ব নিন' : 'Claim'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={statusBusy}
                    onClick={() => void handleToggleResolve()}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      selectedThread.status === 'RESOLVED'
                        ? 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                        : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    }`}
                  >
                    {selectedThread.status === 'RESOLVED' ? (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isBn ? 'পুনরায় খুলুন' : 'Reopen'}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBn ? 'সমাধানকৃত করুন' : 'Mark Resolved'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {renderSnapshotPills(selectedThread.memberContextSnapshot)}

              {/* Messages */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
                {selectedThread.messages.map((msg) => {
                  if (msg.senderRole === 'SYSTEM') {
                    return (
                      <div key={msg.id} className="flex justify-center">
                        <span className="px-3 py-1 rounded-full bg-slate-200/80 text-slate-700 text-[11px] font-semibold">
                          {msg.text}
                        </span>
                      </div>
                    );
                  }

                  const isTeam =
                    msg.senderRole === 'PARTNER' ||
                    msg.senderRole === 'MANAGER' ||
                    msg.senderRole === 'STAFF' ||
                    msg.senderRole === 'ADMIN';
                  const isAi = msg.senderRole === 'AI_AGENT';

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isTeam ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-500">
                        <span className="font-bold text-slate-700">{msg.senderName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                            isAi
                              ? 'bg-indigo-100 text-indigo-800'
                              : isTeam
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {msg.senderRoleLabelBn}
                        </span>
                        <span className="font-mono text-[10px]">
                          {new Date(msg.createdAt).toLocaleTimeString(isBn ? 'bn-BD' : 'en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-2xs space-y-1.5 ${
                          isTeam
                            ? 'bg-blue-800 text-white rounded-br-sm'
                            : isAi
                            ? 'bg-indigo-50 border border-indigo-200 text-indigo-950 rounded-bl-sm'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                        }`}
                      >
                        {msg.detectedIssue && (
                          <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-[11px] flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            <span>{msg.detectedIssue}</span>
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                        {msg.solutionSummary && (
                          <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 text-[11px] flex items-start gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                            <span>{isBn ? 'AI সুপারিশ:' : 'AI Suggestion:'} {msg.solutionSummary}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Reply Input */}
              <form
                onSubmit={handleSendReply}
                className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0"
              >
                {feedback && (
                  <p className="text-xs font-bold text-rose-700 px-1">{feedback}</p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    disabled={sending}
                    placeholder={
                      isBn
                        ? `${responderName} (${roleTitle.split(' ')[0]}) হিসেবে উত্তর লিখুন...`
                        : `Write a reply as ${responderName}...`
                    }
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-xs focus:outline-hidden focus:border-blue-700"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="min-h-[42px] px-4 rounded-xl bg-blue-800 hover:bg-blue-900 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>{isBn ? 'উত্তর পাঠান' : 'Send Reply'}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
