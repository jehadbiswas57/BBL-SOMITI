import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ModalPortal } from '../common/ModalPortal';
import { printIsolatedElement } from '../../utils/isolatedPrintUtils';
import {
  Bot,
  CheckCircle2,
  Clipboard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mail,
  Maximize2,
  Minimize2,
  Printer,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApprovalRequest,
  FinancialState,
  Language,
  SidebarSection,
  TransactionRecord,
} from '../../types/dashboard';
import { SystemUser } from '../../services/userService';
import {
  AdminAiAction,
  AdminCopilotChatMessage,
  AdminReportDocument,
  askAdminCopilot,
  buildAdminSnapshot,
  executeAdminAiAction,
} from '../../services/adminAiService';

const stripAiLabel = (val?: string): string =>
  String(val || '')
    .replace(/\(\s*AI\s*সহকারী\s*\)|AI\s*সহকারী|AI-generated|কৃত্রিম\s*বুদ্ধিমত্তা/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

interface AdminAiCopilotProps {
  lang: Language;
  financialState: FinancialState;
  transactions: TransactionRecord[];
  approvals: ApprovalRequest[];
  staffUser?: SystemUser | null;
  isOpenExternal?: boolean;
  onOpenExternal?: () => void;
  onCloseExternal?: () => void;
  onNavigateSection: (section: SidebarSection) => void;
  onAddTransaction?: (trx: TransactionRecord) => void;
  onDataMutated?: () => void;
}

const QUICK_PROMPTS_BN = [
  'সব পার্টনারদের মূলধন, বকেয়া চাঁদা ও বর্তমান স্থিতির পূর্ণাঙ্গ রিপোর্ট তৈরি করো।',
  'সব পেন্ডিং রিকোয়েস্ট ও বকেয়া ঋণের সারসংক্ষেপ রিপোর্ট দেখাও।',
  'সমিতির সংবিধান অনুযায়ী ঋণ খেলাপি ও শেয়ার প্রত্যাহারের নিয়ম কী?',
  'সকল পার্টনারকে মাসিক মূলধন জমা দেওয়ার রিমাইন্ডার ইমেইল/বার্তা ড্রাফট করো।',
];

function csvEscape(val: string): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadReportCsv(report: AdminReportDocument) {
  const lines: string[] = [];
  lines.push(csvEscape(report.title));
  if (report.subtitle) lines.push(csvEscape(report.subtitle));
  lines.push('');
  if (report.columns.length > 0) {
    lines.push(report.columns.map(csvEscape).join(','));
  }
  for (const row of report.rows) {
    lines.push(row.map(csvEscape).join(','));
  }
  if (report.summaryPoints.length > 0) {
    lines.push('');
    lines.push(csvEscape('সারসংক্ষেপ'));
    report.summaryPoints.forEach((pt) => lines.push(csvEscape(pt)));
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `BBL-Report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AdminAiCopilot: React.FC<AdminAiCopilotProps> = ({
  lang,
  financialState,
  transactions,
  approvals,
  staffUser = null,
  isOpenExternal,
  onOpenExternal,
  onCloseExternal,
  onNavigateSection,
  onAddTransaction,
  onDataMutated,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isOpenExternal !== undefined ? isOpenExternal : internalOpen;

  const setOpen = (next: boolean) => {
    if (next) onOpenExternal?.();
    else onCloseExternal?.();
    setInternalOpen(next);
  };

  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [printableReport, setPrintableReport] = useState<AdminReportDocument | null>(null);
  const reportPrintRef = useRef<HTMLDivElement | null>(null);

  // Per-message editable action overrides (email/notice/constitution text before approval)
  const [draftOverrides, setDraftOverrides] = useState<Record<string, Partial<AdminAiAction>>>({});

  const adminId = staffUser?.id || 'OFFICE-01';
  const adminName = staffUser?.fullName || staffUser?.username || 'সমিতি কর্তৃপক্ষ';
  const adminRole = staffUser?.roleId || 'SUPER_ADMIN';

  const initialGreeting: AdminCopilotChatMessage = useMemo(
    () => ({
      id: 'welcome-admin-ai',
      role: 'assistant',
      text:
        lang === 'bn'
          ? `আসসালামু আলাইকুম ${adminName}। আমি বিবিএল সমিতির অফিস ও পার্টনারদের সর্বময় AI সহকারী। আপনি আমাকে বলতে পারেন:\n• যেকোনো আর্থিক/সদস্য/পার্টনার রিপোর্ট তৈরি করতে\n• কোনো সদস্য বা পার্টনারের তথ্য বা রসিদ সংশোধন করতে\n• যেকোনো বিষয়ে পার্টনার/সদস্যকে অফিসিয়াল ইমেইল বা নোটিশ পাঠাতে\n• পেন্ডিং রিকোয়েস্ট অনুমোদন করতে এবং সমিতির সংবিধান পড়ে শোনাতে বা নতুন ধারা যুক্ত/সংশোধন করতে।`
          : `Hello ${adminName}. I am BBL Somiti's Executive Office AI Co-Pilot. Ask me to generate reports, prepare Member/Partner edits or receipt corrections, draft official emails/notices, review approvals, or query and edit the Somiti Constitution.`,
      createdAt: new Date().toISOString(),
    }),
    [adminName, lang]
  );

  const [messages, setMessages] = useState<AdminCopilotChatMessage[]>([initialGreeting]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length, loading]);

  const handleCopy = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSend = async (customText?: string) => {
    const query = (customText ?? input).trim();
    if (!query || loading) return;

    setErrorMsg('');
    if (!customText) setInput('');

    const userMsg: AdminCopilotChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      text: query,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setLoading(true);

    try {
      const snapshot = buildAdminSnapshot({
        financialState,
        transactions,
        approvals,
      });

      const historyPayload = nextMessages
        .slice(-10)
        .filter((m) => m.id !== 'welcome-admin-ai')
        .map((m) => ({
          role: m.role === 'user' ? ('user' as const) : ('model' as const),
          text: m.text,
        }));

      const res = await askAdminCopilot({
        adminId,
        adminName,
        adminRole,
        message: query,
        history: historyPayload.slice(0, -1),
        adminSnapshot: snapshot,
      });

      const botMsg: AdminCopilotChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        text: res.replyBn,
        createdAt: new Date().toISOString(),
        reportDocument: res.reportDocument || null,
        action: res.action,
        actionSummaryBn: res.actionSummaryBn,
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'অফিস AI সহকারীর সাথে সংযোগে সমস্যা হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const getEffectiveAction = (msg: AdminCopilotChatMessage): AdminAiAction | null => {
    if (!msg.action) return null;
    const ov = draftOverrides[msg.id];
    return ov ? { ...msg.action, ...ov } : msg.action;
  };

  const updateDraftOverride = (msgId: string, patch: Partial<AdminAiAction>) => {
    setDraftOverrides((prev) => ({
      ...prev,
      [msgId]: { ...(prev[msgId] || {}), ...patch },
    }));
  };

  const handleExecuteAction = async (msg: AdminCopilotChatMessage) => {
    const effective = getEffectiveAction(msg);
    if (!effective) return;

    setExecutingId(msg.id);
    try {
      const result = await executeAdminAiAction(effective, {
        actorName: adminName,
        onNavigateSection,
        onAddTransaction,
        onDataMutated,
      });
      setMessages((prev) =>
        prev.map((item) =>
          item.id === msg.id ? { ...item, executedResult: result, action: effective } : item
        )
      );
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((item) =>
          item.id === msg.id
            ? {
                ...item,
                executedResult: {
                  success: false,
                  message: err?.message || 'কাজটি সম্পন্ন করা যায়নি।',
                },
              }
            : item
        )
      );
    } finally {
      setExecutingId(null);
    }
  };

  const handlePrintReport = (report: AdminReportDocument) => {
    setPrintableReport(report);
    window.setTimeout(() => {
      printIsolatedElement(reportPrintRef.current, {
        documentTitle: stripAiLabel(report.title) || 'BBL SOMITI Official Report',
        orientation: report.columns.length > 5 ? 'landscape' : 'portrait',
      });
    }, 80);
  };

  return (
    <>
      {/* Hidden off-screen official report sheet cloned cleanly by printIsolatedElement */}
      {printableReport && (
        <div className="fixed -left-[99999px] top-0 w-[820px] pointer-events-none opacity-0 print:hidden">
          <div
            ref={reportPrintRef}
            className="bg-white text-slate-950 p-6 font-bengali"
          >
            <div className="border-b-2 border-slate-900 pb-4 mb-5 flex items-start justify-between">
              <div>
                <h1 className="text-xl font-extrabold uppercase tracking-tight">BBL SOMITI</h1>
                <p className="text-sm font-bold text-slate-700 font-bengali">
                  বহুমুখী সমবায় সমিতি • অফিসিয়াল রিপোর্ট
                </p>
              </div>
              <div className="text-right text-xs text-slate-600 font-bengali">
                <p>প্রস্তুতকারক: {stripAiLabel(adminName) || 'সমিতি কর্তৃপক্ষ'}</p>
                <p>তারিখ: {new Date().toLocaleDateString('bn-BD')}</p>
              </div>
            </div>

            <h2 className="text-lg font-extrabold font-bengali text-slate-900">
              {stripAiLabel(printableReport.title)}
            </h2>
            {printableReport.subtitle && stripAiLabel(printableReport.subtitle) && (
              <p className="text-xs text-slate-600 font-bengali mt-1 mb-4">
                {stripAiLabel(printableReport.subtitle)}
              </p>
            )}

            {printableReport.columns.length > 0 && (
              <table className="w-full border-collapse border border-slate-300 text-xs font-bengali my-4">
                <thead>
                  <tr className="bg-slate-100">
                    {printableReport.columns.map((col, idx) => (
                      <th
                        key={idx}
                        className="border border-slate-300 px-2.5 py-2 text-left font-bold text-slate-900"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {printableReport.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className="border border-slate-300 px-2.5 py-1.5 text-slate-800 tabular-nums"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {printableReport.summaryPoints.length > 0 && (
              <div className="mt-4 p-3 border border-slate-300 rounded bg-slate-50 pdf-avoid-break">
                <p className="text-xs font-bold font-bengali mb-1.5">সারসংক্ষেপ ও ফলাফল:</p>
                <ul className="list-disc pl-5 space-y-1 text-xs font-bengali">
                  {printableReport.summaryPoints.map((pt, i) => (
                    <li key={i}>{stripAiLabel(pt)}</li>
                  ))}
                </ul>
              </div>
            )}

            {printableReport.footerNote && stripAiLabel(printableReport.footerNote) && (
              <p className="mt-6 text-xs text-slate-600 font-bengali border-t border-slate-200 pt-3">
                {stripAiLabel(printableReport.footerNote)}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Floating Executive AI Launch Button when closed */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="অফিস AI সহকারী খুলুন"
          className="fixed bottom-[4.5rem] right-2.5 lg:bottom-6 lg:right-6 z-40 inline-flex items-center gap-1.5 sm:gap-2.5 px-2.5 py-2 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl bg-[#0C182F] hover:bg-[#132547] text-white border border-emerald-500/40 shadow-xl transition-transform active:scale-95 cursor-pointer print:hidden"
        >
          <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
          <div className="text-left leading-tight">
            <span className="sm:hidden block text-[11px] font-extrabold font-bengali whitespace-nowrap">
              AI সহকারী
            </span>
            <span className="hidden sm:block text-xs font-extrabold font-bengali whitespace-nowrap">
              সমিতি অফিস AI সহকারী
            </span>
            <span className="hidden sm:block text-[11px] text-emerald-300 font-bengali whitespace-nowrap">
              রিপোর্ট, ইমেইল, এডিট ও সংবিধান
            </span>
          </div>
        </button>
      )}

      {/* Executive Drawer */}
      {isOpen && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-slate-950/45 backdrop-blur-[1px] print:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <aside
            className={`w-full ${
              expanded ? 'sm:w-[780px]' : 'sm:w-[520px]'
            } h-full bg-[#F8FAFC] flex flex-col border-l border-slate-200 shadow-2xl transition-all duration-200`}
          >
            {/* Header */}
            <div className="bg-[#0C182F] text-white px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold font-bengali truncate">
                    অফিস ও পার্টনার AI সহকারী
                  </h2>
                  <p className="text-xs text-slate-300 font-bengali truncate">
                    রিপোর্ট, তথ্য এডিট, ইমেইল ও সংবিধান ব্যবস্থাপনা
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? 'স্বাভাবিক মাপ' : 'বড় স্ক্রিনে দেখুন'}
                  className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                >
                  {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMessages([initialGreeting]);
                    setDraftOverrides({});
                    setErrorMsg('');
                  }}
                  title="চ্যাট রিসেট করুন"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-rose-300 border border-slate-700 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="বন্ধ করুন"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick Executive Actions Bar */}
            <div className="bg-white border-b border-slate-200 px-3.5 py-2.5 shrink-0">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {QUICK_PROMPTS_BN.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSend(q)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 border border-slate-200 text-xs font-bold text-slate-700 font-bengali transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {idx === 0
                      ? 'পার্টনার রিপোর্ট'
                      : idx === 1
                      ? 'পেন্ডিং ও ঋণ রিপোর্ট'
                      : idx === 2
                      ? 'সংবিধান জিজ্ঞাসা'
                      : 'পার্টনার ইমেইল ড্রাফট'}
                  </button>
                ))}
              </div>
            </div>

            {/* Messages Workspace */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const effectiveAction = getEffectiveAction(msg);
                const hasExecutableAction =
                  effectiveAction &&
                  effectiveAction.actionType !== 'NONE' &&
                  effectiveAction.actionType !== 'GENERATE_REPORT';

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[94%] rounded-2xl px-4 py-3 text-sm font-bengali leading-relaxed shadow-sm ${
                        isUser
                          ? 'bg-[#0C182F] text-white rounded-br-sm'
                          : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                      }`}
                    >
                      <div className="whitespace-pre-line">{msg.text}</div>

                      {/* Structured Report Card */}
                      {!isUser && msg.reportDocument && (
                        <div className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                          <div className="px-3.5 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                              <div className="min-w-0">
                                <h3 className="text-xs font-extrabold truncate">
                                  {msg.reportDocument.title}
                                </h3>
                                {msg.reportDocument.subtitle && (
                                  <p className="text-[11px] text-slate-300 truncate">
                                    {msg.reportDocument.subtitle}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => downloadReportCsv(msg.reportDocument!)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-emerald-300 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>CSV</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePrintReport(msg.reportDocument!)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>প্রিন্ট</span>
                              </button>
                            </div>
                          </div>

                          {msg.reportDocument.columns.length > 0 && (
                            <div className="overflow-x-auto max-h-72">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead className="bg-slate-100 sticky top-0">
                                  <tr>
                                    {msg.reportDocument.columns.map((col, idx) => (
                                      <th
                                        key={idx}
                                        className="px-2.5 py-2 font-bold text-slate-800 border-b border-slate-200 whitespace-nowrap"
                                      >
                                        {col}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 bg-white">
                                  {msg.reportDocument.rows.map((row, rIdx) => (
                                    <tr key={rIdx} className="hover:bg-slate-50">
                                      {row.map((cell, cIdx) => (
                                        <td
                                          key={cIdx}
                                          className="px-2.5 py-2 text-slate-700 tabular-nums whitespace-nowrap"
                                        >
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {msg.reportDocument.summaryPoints.length > 0 && (
                            <div className="p-3 border-t border-slate-200 bg-emerald-50/70 space-y-1">
                              {msg.reportDocument.summaryPoints.map((pt, i) => (
                                <p key={i} className="text-xs font-bold text-emerald-950">
                                  • {pt}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Confirmation & Action Workbench Card */}
                      {!isUser && hasExecutableAction && effectiveAction && (
                        <div className="mt-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-emerald-950 font-extrabold text-xs">
                              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                              <span>
                                {msg.actionSummaryBn ||
                                  effectiveAction.actionLabelBn ||
                                  'প্রস্তুতকৃত অফিস অ্যাকশন'}
                              </span>
                            </div>
                            <span className="text-[11px] font-mono text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                              {effectiveAction.actionType}
                            </span>
                          </div>

                          {/* Editable Email / Notice Composer */}
                          {(effectiveAction.actionType === 'SEND_EMAIL_OR_MESSAGE' ||
                            effectiveAction.actionType === 'PUBLISH_NOTICE') && (
                            <div className="space-y-2 bg-white p-3 rounded-lg border border-slate-200">
                              {effectiveAction.actionType === 'SEND_EMAIL_OR_MESSAGE' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                                      প্রাপক
                                    </label>
                                    <input
                                      type="text"
                                      value={effectiveAction.targetName || effectiveAction.targetType || ''}
                                      onChange={(e) =>
                                        updateDraftOverride(msg.id, { targetName: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                                      প্রাপকের ইমেইল
                                    </label>
                                    <input
                                      type="email"
                                      value={effectiveAction.recipientEmail || ''}
                                      onChange={(e) =>
                                        updateDraftOverride(msg.id, {
                                          recipientEmail: e.target.value,
                                        })
                                      }
                                      placeholder="example@email.com"
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 font-mono"
                                    />
                                  </div>
                                </div>
                              )}
                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                                  বিষয় (Subject)
                                </label>
                                <input
                                  type="text"
                                  value={effectiveAction.emailSubject || ''}
                                  onChange={(e) =>
                                    updateDraftOverride(msg.id, { emailSubject: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                                  বার্তার মূল লেখা
                                </label>
                                <textarea
                                  rows={4}
                                  value={effectiveAction.emailBody || ''}
                                  onChange={(e) =>
                                    updateDraftOverride(msg.id, { emailBody: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-800 leading-relaxed"
                                />
                              </div>
                            </div>
                          )}

                          {/* Editable Constitution Clause Preview */}
                          {effectiveAction.actionType === 'EDIT_CONSTITUTION' && (
                            <div className="space-y-2 bg-white p-3 rounded-lg border border-slate-200">
                              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                                <span className="inline-flex items-center gap-1">
                                  <FileText className="w-3.5 h-3.5 text-emerald-700" />
                                  সংবিধান সংশোধন ধরন: {effectiveAction.constitutionEditMode || 'APPEND_CLAUSE'}
                                </span>
                              </div>
                              <textarea
                                rows={4}
                                value={effectiveAction.replacementText || ''}
                                onChange={(e) =>
                                  updateDraftOverride(msg.id, { replacementText: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 leading-relaxed"
                              />
                            </div>
                          )}

                          {/* Structured Summary for Profile/Financial/Approval Edits */}
                          {effectiveAction.actionType !== 'SEND_EMAIL_OR_MESSAGE' &&
                            effectiveAction.actionType !== 'PUBLISH_NOTICE' &&
                            effectiveAction.actionType !== 'EDIT_CONSTITUTION' && (
                              <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 space-y-1">
                                {effectiveAction.targetId && (
                                  <p>
                                    <span className="font-bold">টার্গেট আইডি:</span>{' '}
                                    <span className="font-mono">{effectiveAction.targetId}</span>
                                    {effectiveAction.targetName
                                      ? ` (${effectiveAction.targetName})`
                                      : ''}
                                  </p>
                                )}
                                {typeof effectiveAction.amount === 'number' &&
                                  effectiveAction.amount > 0 && (
                                    <p className="tabular-nums">
                                      <span className="font-bold">টাকার পরিমাণ:</span> ৳{' '}
                                      {effectiveAction.amount.toLocaleString()}
                                    </p>
                                  )}
                                {effectiveAction.newDate && (
                                  <p>
                                    <span className="font-bold">নতুন তারিখ:</span>{' '}
                                    {effectiveAction.newDate}
                                  </p>
                                )}
                                {effectiveAction.fieldUpdatesJson && (
                                  <p className="font-mono text-[11px] bg-slate-50 p-1.5 rounded border border-slate-200 break-all">
                                    {effectiveAction.fieldUpdatesJson}
                                  </p>
                                )}
                                {effectiveAction.reason && (
                                  <p>
                                    <span className="font-bold">কারণ/নোট:</span>{' '}
                                    {effectiveAction.reason}
                                  </p>
                                )}
                              </div>
                            )}

                          {/* Execute / Result Footer */}
                          {!msg.executedResult ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={executingId === msg.id}
                                onClick={() => handleExecuteAction(msg)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                              >
                                {executingId === msg.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {effectiveAction.actionLabelBn || 'অনুমোদন ও সম্পন্ন করুন'}
                                </span>
                              </button>

                              {effectiveAction.actionType === 'SEND_EMAIL_OR_MESSAGE' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy(
                                      `${msg.id}-mail`,
                                      `${effectiveAction.emailSubject || ''}\n\n${
                                        effectiveAction.emailBody || ''
                                      }`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                                >
                                  <Clipboard className="w-3.5 h-3.5" />
                                  <span>
                                    {copiedKey === `${msg.id}-mail` ? 'কপি হয়েছে' : 'ড্রাফট কপি'}
                                  </span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <div
                              className={`p-2.5 rounded-lg border text-xs font-bold space-y-2 ${
                                msg.executedResult.success
                                  ? 'bg-emerald-100 border-emerald-300 text-emerald-950'
                                  : 'bg-rose-50 border-rose-300 text-rose-800'
                              }`}
                            >
                              <p>{msg.executedResult.message}</p>
                              {msg.executedResult.mailtoHref && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <a
                                    href={msg.executedResult.mailtoHref}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0C182F] text-white text-xs font-bold hover:bg-slate-800"
                                  >
                                    <Mail className="w-3.5 h-3.5 text-emerald-400" />
                                    <span>ইমেইল অ্যাপে পাঠান</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div className="flex items-start">
                  <div className="rounded-2xl rounded-bl-sm bg-white border border-slate-200 px-4 py-3 flex items-center gap-2 text-xs font-bold text-slate-600 font-bengali shadow-sm">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                    <span>হিসাব, সংবিধান ও অ্যাকশন বিশ্লেষণ করা হচ্ছে...</span>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700 font-bengali">
                  {errorMsg}
                </div>
              )}

              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="bg-white border-t border-slate-200 p-3.5 shrink-0"
            >
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="AI-কে আদেশ দিন: যেমন 'সব পার্টনারের রিপোর্ট বানাও', 'BBL-001 এর মোবাইল নম্বর আপডেট করো', বা 'সংবিধানে নতুন ধারা যোগ করো'..."
                  className="flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 font-bengali"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="h-11 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span className="font-bengali">পাঠান</span>
                </button>
              </div>
            </form>
          </aside>
        </div>
        </ModalPortal>
      )}
    </>
  );
};
