import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CheckSquare,
  Edit,
  Loader2,
  Mail,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Users,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  noticeService,
  NoticeRecipientSnapshot,
  NoticeTargetMode,
  SomitiNotice,
} from '../../../services/noticeService';
import { partnerService } from '../../../services/partnerService';
import { memberService } from '../../../services/memberService';
import { cloudSyncService } from '../../../services/cloudSyncService';
import {
  clearGmailAuthSession,
  connectGmailWithGoogle,
  getGmailAuthSession,
  OFFICIAL_SOMITI_GMAIL,
  subscribeGmailAuthSession,
} from '../../../firebase';
import {
  BulkGmailSendResponse,
  fetchServerMailStatus,
  GmailAttachmentInput,
  GmailRecipientInput,
  isValidDeliverableEmail,
  sendBulkBrandedEmails,
  ServerMailStatus,
} from '../../../services/gmailService';
import { getActiveBranding } from '../../../data/defaultSettings';
import { Language } from '../../../types/dashboard';
import { BrandedNoticeCard } from '../../common/BrandedNoticeCard';
import { ModalPortal } from '../../common/ModalPortal';

interface NoticesViewProps {
  lang: Language;
}

interface SelectableRecipient {
  id: string;
  secondaryCode?: string;
  name: string;
  mobile: string;
  email: string;
  role: 'PARTNER' | 'MEMBER';
  subtitle: string;
}

const HEADING_PRESETS = [
  'বিশেষ বিজ্ঞপ্তি',
  'জরুরি বিজ্ঞপ্তি',
  'গুরুত্বপূর্ণ ঘোষণা',
  'অভিনন্দন বার্তা',
  'সভার বিজ্ঞপ্তি',
];

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const NoticesView: React.FC<NoticesViewProps> = ({ lang }) => {
  const isBn = lang === 'bn';
  const activeBranding = getActiveBranding();
  const somitiNameEn = activeBranding.englishName || 'BBL SOMITI';

  const [workspaceTab, setWorkspaceTab] = useState<'COMPOSE' | 'ARCHIVE'>('COMPOSE');
  const [notices, setNotices] = useState<SomitiNotice[]>(() => noticeService.getAllNotices());
  const [partners, setPartners] = useState(() => partnerService.getAllPartners());
  const [members, setMembers] = useState(() => memberService.getAllMembers());

  // Archive Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedAudienceFilter, setSelectedAudienceFilter] = useState<
    'ALL' | 'MEMBERS' | 'PARTNERS' | 'STAFF'
  >('ALL');

  // Gmail In-Memory Session & Server Auto-Mailer Status
  const [gmailSession, setGmailSession] = useState(() => getGmailAuthSession());
  const [serverMailStatus, setServerMailStatus] = useState<ServerMailStatus>({
    configured: false,
    senderEmail: OFFICIAL_SOMITI_GMAIL,
    mode: 'OAUTH_OR_SETUP_REQUIRED',
  });
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [emailAttachments, setEmailAttachments] = useState<
    Array<GmailAttachmentInput & { size: number }>
  >([]);

  // Composer State
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<NoticeTargetMode>('SELECTED_PARTNERS');
  const [recipientSearch, setRecipientSearch] = useState('');
  const [checkedPartnerIds, setCheckedPartnerIds] = useState<string[]>([]);
  const [checkedMemberIds, setCheckedMemberIds] = useState<string[]>([]);

  // Inline Email Editor State
  const [inlineEmailTargetId, setInlineEmailTargetId] = useState<string | null>(null);
  const [inlineEmailRole, setInlineEmailRole] = useState<'PARTNER' | 'MEMBER'>('PARTNER');
  const [inlineEmailValue, setInlineEmailValue] = useState('');
  const [inlineEmailMsg, setInlineEmailMsg] = useState<string | null>(null);

  // Delivery Channels
  const [sendToPortal, setSendToPortal] = useState(true);
  const [sendViaGmail, setSendViaGmail] = useState(true);

  // Branded Notice Content
  const [cardHeading, setCardHeading] = useState('বিশেষ বিজ্ঞপ্তি');
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('আসসালামু আলাইকুম।\n');
  const [closingLine, setClosingLine] = useState('ধন্যবাদান্তে,');
  const [authorityLabel, setAuthorityLabel] = useState(`${somitiNameEn} কর্তৃপক্ষ`);
  const [formPriority, setFormPriority] = useState<'URGENT' | 'HIGH' | 'NORMAL'>('NORMAL');
  const [formCategory, setFormCategory] = useState<
    'GENERAL' | 'LOAN_POLICY' | 'MEETING' | 'HOLIDAY' | 'OFFICIAL'
  >('OFFICIAL');
  const [formStatus, setFormStatus] = useState<'PUBLISHED' | 'DRAFT'>('PUBLISHED');

  // Execution / Confirmation State
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<{ done: number; total: number } | null>(null);
  const [noticeFeedback, setNoticeFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [lastEmailReport, setLastEmailReport] = useState<BulkGmailSendResponse | null>(null);

  const refreshData = () => {
    setNotices(noticeService.getAllNotices());
    setPartners(partnerService.getAllPartners());
    setMembers(memberService.getAllMembers());
  };

  useEffect(() => {
    const handleSync = () => refreshData();
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    const unsubGmail = subscribeGmailAuthSession(() => {
      setGmailSession(getGmailAuthSession());
    });
    void fetchServerMailStatus().then((status) => setServerMailStatus(status));
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      unsubGmail();
    };
  }, []);

  const handleAttachmentPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    let totalBytes = emailAttachments.reduce((s, a) => s + a.size, 0);

    files.slice(0, Math.max(0, 5 - emailAttachments.length)).forEach((file) => {
      if (file.size > 5 * 1024 * 1024) {
        setNoticeFeedback({
          type: 'error',
          text: `"${file.name}" ফাইলটি ৫ MB-এর বেশি। ছোট ফাইল নির্বাচন করুন।`,
        });
        return;
      }
      if (totalBytes + file.size > 8 * 1024 * 1024) {
        setNoticeFeedback({
          type: 'error',
          text: 'সংযুক্ত ফাইলের মোট সাইজ ৮ MB-এর বেশি হতে পারবে না।',
        });
        return;
      }
      totalBytes += file.size;
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!result) return;
        setEmailAttachments((prev) => [
          ...prev,
          {
            filename: file.name,
            contentBase64: result,
            contentType: file.type || 'application/octet-stream',
            size: file.size,
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const partnerDirectory: SelectableRecipient[] = useMemo(
    () =>
      partners.map((p) => {
        const candidateEmail = isValidDeliverableEmail(p.linkedGoogleEmail)
          ? String(p.linkedGoogleEmail).trim()
          : isValidDeliverableEmail(p.email)
          ? String(p.email).trim()
          : '';
        return {
          id: p.id,
          secondaryCode: p.partnerCode,
          name: p.partnerName,
          mobile: p.mobileNumber || '',
          email: candidateEmail,
          role: 'PARTNER' as const,
          subtitle: `${p.id} · ${p.designationTitle || p.designation || 'পার্টনার'}`,
        };
      }),
    [partners]
  );

  const memberDirectory: SelectableRecipient[] = useMemo(
    () =>
      members.map((m) => {
        const candidateEmail = isValidDeliverableEmail(m.linkedGoogleEmail)
          ? String(m.linkedGoogleEmail).trim()
          : isValidDeliverableEmail(m.email)
          ? String(m.email).trim()
          : '';
        return {
          id: m.id,
          secondaryCode: m.userId,
          name: m.fullNameBn || m.fullNameEn,
          mobile: m.mobileNumber || '',
          email: candidateEmail,
          role: 'MEMBER' as const,
          subtitle: `${m.id}${m.userId ? ` (${m.userId})` : ''}`,
        };
      }),
    [members]
  );

  const activeDirectory: SelectableRecipient[] = useMemo(() => {
    if (targetMode === 'SELECTED_PARTNERS' || targetMode === 'ALL_PARTNERS') {
      return partnerDirectory;
    }
    if (targetMode === 'SELECTED_MEMBERS' || targetMode === 'ALL_MEMBERS') {
      return memberDirectory;
    }
    if (targetMode === 'ALL') {
      return [...partnerDirectory, ...memberDirectory];
    }
    return [];
  }, [targetMode, partnerDirectory, memberDirectory]);

  const filteredDirectory = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return activeDirectory;
    return activeDirectory.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        (item.secondaryCode || '').toLowerCase().includes(q) ||
        item.mobile.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q)
    );
  }, [activeDirectory, recipientSearch]);

  // Compute resolved recipients based on targetMode & checkboxes
  const resolvedRecipients: SelectableRecipient[] = useMemo(() => {
    if (targetMode === 'SELECTED_PARTNERS') {
      const set = new Set(checkedPartnerIds);
      return partnerDirectory.filter((p) => set.has(p.id));
    }
    if (targetMode === 'ALL_PARTNERS') {
      return partnerDirectory;
    }
    if (targetMode === 'SELECTED_MEMBERS') {
      const set = new Set(checkedMemberIds);
      return memberDirectory.filter((m) => set.has(m.id));
    }
    if (targetMode === 'ALL_MEMBERS') {
      return memberDirectory;
    }
    if (targetMode === 'ALL') {
      return [...partnerDirectory, ...memberDirectory];
    }
    return [];
  }, [targetMode, checkedPartnerIds, checkedMemberIds, partnerDirectory, memberDirectory]);

  const deliverableEmailRecipients: GmailRecipientInput[] = useMemo(
    () =>
      resolvedRecipients
        .filter((r) => isValidDeliverableEmail(r.email))
        .map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          role: r.role,
        })),
    [resolvedRecipients]
  );

  const missingEmailCount = resolvedRecipients.length - deliverableEmailRecipients.length;

  const isIndividualSelectionMode =
    targetMode === 'SELECTED_PARTNERS' || targetMode === 'SELECTED_MEMBERS';

  const currentCheckedIds =
    targetMode === 'SELECTED_PARTNERS'
      ? checkedPartnerIds
      : targetMode === 'SELECTED_MEMBERS'
      ? checkedMemberIds
      : [];

  const toggleSingleRecipient = (id: string) => {
    if (targetMode === 'SELECTED_PARTNERS') {
      setCheckedPartnerIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else if (targetMode === 'SELECTED_MEMBERS') {
      setCheckedMemberIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    }
  };

  const handleSelectAllFiltered = () => {
    const ids = filteredDirectory.map((r) => r.id);
    if (targetMode === 'SELECTED_PARTNERS') {
      setCheckedPartnerIds((prev) => Array.from(new Set([...prev, ...ids])));
    } else if (targetMode === 'SELECTED_MEMBERS') {
      setCheckedMemberIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleSelectOnlyWithEmail = () => {
    const ids = filteredDirectory
      .filter((r) => isValidDeliverableEmail(r.email))
      .map((r) => r.id);
    if (targetMode === 'SELECTED_PARTNERS') {
      setCheckedPartnerIds(ids);
    } else if (targetMode === 'SELECTED_MEMBERS') {
      setCheckedMemberIds(ids);
    }
  };

  const handleClearSelection = () => {
    if (targetMode === 'SELECTED_PARTNERS') {
      setCheckedPartnerIds([]);
    } else if (targetMode === 'SELECTED_MEMBERS') {
      setCheckedMemberIds([]);
    }
  };

  const handleSaveInlineEmail = async (rec: SelectableRecipient) => {
    const trimmed = inlineEmailValue.trim().toLowerCase();
    if (trimmed && !isValidDeliverableEmail(trimmed)) {
      setInlineEmailMsg('সঠিক ইমেইল ঠিকানা লিখুন (যেমন: name@gmail.com)।');
      return;
    }

    if (rec.role === 'PARTNER') {
      const res = partnerService.updatePartnerDetails(
        rec.id,
        { email: trimmed, linkedGoogleEmail: trimmed },
        'সমিতি কর্তৃপক্ষ',
        'নোটিশ ও ইমেইল প্রেরণ কেন্দ্র থেকে ইমেইল হালনাগাদ'
      );
      if (!res.success) {
        setInlineEmailMsg(res.message);
        return;
      }
      // Auto-tick the partner when an email is added cleanly in selection mode
      if (trimmed && targetMode === 'SELECTED_PARTNERS') {
        setCheckedPartnerIds((prev) => (prev.includes(rec.id) ? prev : [...prev, rec.id]));
      }
    } else {
      const updated = memberService.updateMember(
        rec.id,
        { email: trimmed, linkedGoogleEmail: trimmed },
        'সমিতি কর্তৃপক্ষ'
      );
      if (!updated) {
        setInlineEmailMsg('সদস্যের তথ্য আপডেট করা যায়নি।');
        return;
      }
      if (trimmed && targetMode === 'SELECTED_MEMBERS') {
        setCheckedMemberIds((prev) => (prev.includes(rec.id) ? prev : [...prev, rec.id]));
      }
    }

    refreshData();
    setInlineEmailTargetId(null);
    setInlineEmailValue('');
    setInlineEmailMsg(null);
    await cloudSyncService.flushDirtyDomainsNow().catch(() => {});
  };

  const handleConnectGmail = async () => {
    setConnectingGmail(true);
    setNoticeFeedback(null);
    try {
      const res = await connectGmailWithGoogle();
      setGmailSession(getGmailAuthSession());
      setNoticeFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setConnectingGmail(false);
    }
  };

  const handlePrepareSend = (e: React.FormEvent) => {
    e.preventDefault();
    setNoticeFeedback(null);

    if (!formTitle.trim() || !formContent.trim()) {
      setNoticeFeedback({
        type: 'error',
        text: 'অনুগ্রহ করে নোটিশ বা বার্তার শিরোনাম এবং মূল বিবরণ লিখুন।',
      });
      return;
    }

    if (!sendToPortal && !sendViaGmail) {
      setNoticeFeedback({
        type: 'error',
        text: 'পোর্টাল নোটিশ অথবা Gmail ইমেইল — অন্তত একটি প্রেরণ মাধ্যম নির্বাচন করুন।',
      });
      return;
    }

    if (isIndividualSelectionMode && currentCheckedIds.length === 0) {
      setNoticeFeedback({
        type: 'error',
        text:
          targetMode === 'SELECTED_PARTNERS'
            ? 'অনুগ্রহ করে অন্তত একজন পার্টনারকে টিক চিহ্ন দিন।'
            : 'অনুগ্রহ করে অন্তত একজন সদস্যকে টিক চিহ্ন দিন।',
      });
      return;
    }

    if (sendViaGmail && deliverableEmailRecipients.length === 0) {
      setNoticeFeedback({
        type: 'error',
        text: 'নির্বাচিত প্রাপকদের কারও আইডিতে বৈধ ইমেইল ঠিকানা সংরক্ষিত নেই। অনুগ্রহ করে তালিকা থেকে ইমেইল যোগ করুন অথবা Gmail টিক বন্ধ করে শুধু পোর্টাল নোটিশ পাঠান।',
      });
      return;
    }

    if (sendViaGmail && !serverMailStatus.configured && !gmailSession.connected) {
      setNoticeFeedback({
        type: 'error',
        text: `অটোমেটিক ইমেইল পাঠাতে AI Studio Secrets-এ SOMITI_GMAIL_APP_PASSWORD সেট করুন অথবা নিচে Google অ্যাকাউন্ট (${OFFICIAL_SOMITI_GMAIL}) সংযুক্ত করুন।`,
      });
      return;
    }

    setShowConfirmModal(true);
  };

  const mapModeToAudience = (mode: NoticeTargetMode): SomitiNotice['targetAudience'] => {
    if (mode === 'SELECTED_PARTNERS' || mode === 'ALL_PARTNERS') return 'PARTNERS';
    if (mode === 'SELECTED_MEMBERS' || mode === 'ALL_MEMBERS') return 'MEMBERS';
    if (mode === 'STAFF') return 'STAFF';
    return 'ALL';
  };

  const handleConfirmedSend = async () => {
    setShowConfirmModal(false);
    setIsSending(true);
    setLastEmailReport(null);
    setSendProgress(null);

    const noticeId = editingNoticeId || `NOT-${Date.now().toString().slice(-6)}`;
    const todayIso = getTodayIso();

    try {
      let emailResponse: BulkGmailSendResponse | null = null;

      if (sendViaGmail && deliverableEmailRecipients.length > 0) {
        setSendProgress({ done: 0, total: deliverableEmailRecipients.length });
        emailResponse = await sendBulkBrandedEmails({
          recipients: deliverableEmailRecipients,
          cardHeading: cardHeading.trim() || 'বিশেষ বিজ্ঞপ্তি',
          subject: formTitle.trim(),
          body: formContent.trim(),
          closingLine: closingLine.trim() || 'ধন্যবাদান্তে,',
          authorityLabel: authorityLabel.trim() || `${somitiNameEn} কর্তৃপক্ষ`,
          publishedDate: todayIso,
          noticeId,
          attachments: emailAttachments.map(({ filename, contentBase64, contentType }) => ({
            filename,
            contentBase64,
            contentType,
          })),
          onProgress: (done, total) => setSendProgress({ done, total }),
        });
        setLastEmailReport(emailResponse);
        if (emailResponse.sentCount > 0) {
          setEmailAttachments([]);
        }
      }

      if (sendToPortal) {
        const snapshots: NoticeRecipientSnapshot[] = resolvedRecipients.map((r) => ({
          id: r.id,
          name: r.name,
          role: r.role,
          email: r.email || undefined,
        }));

        const targetIdsForPortal = isIndividualSelectionMode
          ? resolvedRecipients.flatMap((r) =>
              [r.id, r.secondaryCode].filter((val): val is string => Boolean(val && val.trim()))
            )
          : undefined;

        const noticeObj: SomitiNotice = {
          id: noticeId,
          title: formTitle.trim(),
          content: formContent.trim(),
          priority: formPriority,
          category: formCategory,
          targetAudience: mapModeToAudience(targetMode),
          targetMode,
          targetRecipientIds:
            targetIdsForPortal && targetIdsForPortal.length > 0
              ? Array.from(new Set(targetIdsForPortal))
              : undefined,
          recipientSnapshots:
            isIndividualSelectionMode && snapshots.length > 0 ? snapshots : undefined,
          useBrandedCard: true,
          cardHeading: cardHeading.trim() || 'বিশেষ বিজ্ঞপ্তি',
          closingLine: closingLine.trim() || 'ধন্যবাদান্তে,',
          authorityLabel: authorityLabel.trim() || `${somitiNameEn} কর্তৃপক্ষ`,
          emailDeliverySummary: emailResponse
            ? {
                sentAt: new Date().toISOString(),
                senderEmail: emailResponse.senderEmail,
                sentCount: emailResponse.sentCount,
                failedCount: emailResponse.failedCount,
                recipients: emailResponse.results.filter((r) => r.ok).map((r) => r.email),
              }
            : undefined,
          publishedDate: todayIso,
          status: formStatus,
          author: 'সমিতি কর্তৃপক্ষ',
        };

        noticeService.saveNotice(noticeObj);
        await cloudSyncService.flushDirtyDomainsNow().catch(() => {});
        refreshData();
      }

      const portalMsg = sendToPortal
        ? isIndividualSelectionMode
          ? `নির্বাচিত ${resolvedRecipients.length} জনের আইডিতে ব্র্যান্ডেড নোটিশ পাঠানো হয়েছে`
          : `সংশ্লিষ্ট সকল পোর্টালে ব্র্যান্ডেড নোটিশ প্রকাশিত হয়েছে`
        : '';

      const gmailMsg = emailResponse
        ? `${emailResponse.sentCount} জনের ইমেইলে অটোমেটিক মেসেজ সফলভাবে পাঠানো হয়েছে${
            emailResponse.failedCount > 0 ? ` (${emailResponse.failedCount}টি ব্যর্থ)` : ''
          }`
        : '';

      setNoticeFeedback({
        type: emailResponse && emailResponse.sentCount === 0 && !sendToPortal ? 'error' : 'success',
        text: [portalMsg, gmailMsg].filter(Boolean).join(' এবং ') + '!',
      });
      setEditingNoticeId(null);
    } catch (err: any) {
      const msg =
        err?.message === 'GMAIL_NOT_CONNECTED'
          ? 'Gmail সংযুক্ত নেই। অনুগ্রহ করে Google অ্যাকাউন্ট দিয়ে সংযুক্ত হয়ে পুনরায় চেষ্টা করুন।'
          : err?.message || 'বার্তা প্রেরণে সমস্যা হয়েছে।';
      setNoticeFeedback({ type: 'error', text: msg });
    } finally {
      setIsSending(false);
      setSendProgress(null);
    }
  };

  const handleLoadIntoComposer = (n: SomitiNotice) => {
    setEditingNoticeId(n.id);
    setFormTitle(n.title);
    setFormContent(n.content);
    setCardHeading(n.cardHeading || 'বিশেষ বিজ্ঞপ্তি');
    setClosingLine(n.closingLine || 'ধন্যবাদান্তে,');
    setAuthorityLabel(n.authorityLabel || `${somitiNameEn} কর্তৃপক্ষ`);
    setFormPriority(n.priority);
    setFormCategory(n.category);
    setFormStatus(n.status === 'ARCHIVED' ? 'DRAFT' : n.status);
    if (n.targetMode) {
      setTargetMode(n.targetMode);
    } else if (n.targetAudience === 'PARTNERS') {
      setTargetMode('ALL_PARTNERS');
    } else if (n.targetAudience === 'MEMBERS') {
      setTargetMode('ALL_MEMBERS');
    } else {
      setTargetMode('ALL');
    }
    if (Array.isArray(n.recipientSnapshots) && n.recipientSnapshots.length > 0) {
      setCheckedPartnerIds(
        n.recipientSnapshots.filter((s) => s.role === 'PARTNER').map((s) => s.id)
      );
      setCheckedMemberIds(
        n.recipientSnapshots.filter((s) => s.role === 'MEMBER').map((s) => s.id)
      );
    }
    setWorkspaceTab('COMPOSE');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleStatus = async (id: string) => {
    const res = noticeService.toggleStatus(id);
    await cloudSyncService.flushDirtyDomainsNow().catch(() => {});
    refreshData();
    if (res.newStatus === 'PUBLISHED') {
      setNoticeFeedback({
        type: 'success',
        text: 'নোটিশটি প্রকাশিত হয়েছে এবং সংশ্লিষ্ট পোর্টালে লাইভ এলার্ট পাঠানো হয়েছে!',
      });
    }
  };

  const handleDelete = async (id: string) => {
    noticeService.deleteNotice(id);
    await cloudSyncService.flushDirtyDomainsNow().catch(() => {});
    refreshData();
    setNoticeFeedback({
      type: 'info',
      text: 'নোটিশটি সফলভাবে মুছে ফেলা হয়েছে।',
    });
  };

  const filteredNotices = notices.filter((n) => {
    const matchesSearch =
      n.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      n.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (n.cardHeading || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesAudience =
      selectedAudienceFilter === 'ALL' ||
      n.targetAudience === 'ALL' ||
      n.targetAudience === selectedAudienceFilter;
    return matchesSearch && matchesAudience;
  });

  const livePreviewNotice: SomitiNotice = {
    id: editingNoticeId || 'PREVIEW',
    title: formTitle || 'নোটিশের বিষয় এখানে দেখাবে',
    content:
      formContent ||
      'আসসালামু আলাইকুম।\nআপনার লেখা আনুষ্ঠানিক বার্তাটি এই প্রিভিউ পোস্টারের ভেতরে সুন্দরভাবে ফুটে উঠবে।',
    priority: formPriority,
    category: formCategory,
    targetAudience: mapModeToAudience(targetMode),
    publishedDate: getTodayIso(),
    status: formStatus,
    author: 'সমিতি কর্তৃপক্ষ',
    cardHeading,
    closingLine,
    authorityLabel,
    targetRecipientIds: isIndividualSelectionMode ? currentCheckedIds : undefined,
  };

  const targetSummaryBadge = useMemo(() => {
    if (targetMode === 'SELECTED_PARTNERS') {
      return checkedPartnerIds.length > 0
        ? `নির্বাচিত ${checkedPartnerIds.length} জন পার্টনারের আইডির জন্য`
        : 'পার্টনার তালিকা থেকে টিক দিন';
    }
    if (targetMode === 'SELECTED_MEMBERS') {
      return checkedMemberIds.length > 0
        ? `নির্বাচিত ${checkedMemberIds.length} জন সদস্যের আইডির জন্য`
        : 'সদস্য তালিকা থেকে টিক দিন';
    }
    if (targetMode === 'ALL_PARTNERS') return `সকল পার্টনার (${partnerDirectory.length} জন)`;
    if (targetMode === 'ALL_MEMBERS') return `সকল সদস্য (${memberDirectory.length} জন)`;
    return 'সমিতির সকল সদস্য ও পার্টনার';
  }, [
    targetMode,
    checkedPartnerIds.length,
    checkedMemberIds.length,
    partnerDirectory.length,
    memberDirectory.length,
  ]);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Banner */}
      <div className="p-5 sm:p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-emerald-700 font-bold uppercase tracking-widest block">
            BBL SOMITI · SMART BULK EMAIL & BRANDED NOTICE STUDIO
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-display mt-0.5">
            {isBn
              ? 'বার্তা, অটোমেটিক ইমেইল ও ব্র্যান্ডেড নোটিশ কেন্দ্র'
              : 'Bulk Partner Email & Branded Notice Studio'}
          </h2>
          <p className="text-xs text-slate-600 font-bengali mt-1">
            {isBn
              ? 'টিক দেওয়া পার্টনার বা সদস্যদের ইমেইলে অটোমেটিক মেসেজ পাঠান এবং একই সাথে সমিতির লোগোসহ অফিশিয়াল নোটিশ সরাসরি তাঁদের আইডিতে পৌঁছে দিন।'
              : 'Tick selected partners or members to send automated emails and branded visual notice cards directly to their accounts.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 font-bengali">
          <button
            type="button"
            onClick={() => setWorkspaceTab('COMPOSE')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
              workspaceTab === 'COMPOSE'
                ? 'bg-[#054A3E] text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Send className="w-4 h-4" />
            <span>নতুন মেসেজ ও নোটিশ পাঠান</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceTab('ARCHIVE')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
              workspaceTab === 'ARCHIVE'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>সকল নোটিশ ({notices.length})</span>
          </button>
        </div>
      </div>

      {noticeFeedback && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-bold font-bengali flex items-start justify-between gap-3 ${
            noticeFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : noticeFeedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {noticeFeedback.type === 'error' ? (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>{noticeFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeFeedback(null)}
            className="cursor-pointer opacity-70 hover:opacity-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Delivery Report Card after bulk Gmail run */}
      {lastEmailReport && (
        <div className="p-5 rounded-3xl bg-white border border-emerald-200 shadow-xs space-y-3 font-bengali">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-700" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Gmail ইমেইল প্রেরণ রিপোর্ট ({lastEmailReport.senderEmail})
              </h3>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900">
                সফল: {lastEmailReport.sentCount}টি
              </span>
              {lastEmailReport.failedCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800">
                  ব্যর্থ: {lastEmailReport.failedCount}টি
                </span>
              )}
              <button
                type="button"
                onClick={() => setLastEmailReport(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
            {lastEmailReport.results.map((r) => (
              <div
                key={`${r.id}-${r.email}`}
                className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  r.ok
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50/70 border-rose-200 text-rose-900'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">
                    {r.name} ({r.id})
                  </p>
                  <p className="font-mono text-[11px] truncate opacity-80">{r.email}</p>
                  {!r.ok && r.error && (
                    <p className="text-[11px] text-rose-700 mt-0.5 truncate">{r.error}</p>
                  )}
                </div>
                <span className="shrink-0 font-bold text-[11px]">
                  {r.ok ? 'পাঠানো হয়েছে' : 'ব্যর্থ'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {workspaceTab === 'COMPOSE' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: Targeting & Composer (7 cols) */}
          <form onSubmit={handlePrepareSend} className="xl:col-span-7 space-y-5 font-bengali">
            {/* Step 1: Target Mode Selector */}
            <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#054A3E]" />
                  <span>১. কাদের কাছে পাঠাবেন নির্বাচন করুন</span>
                </h3>
                {editingNoticeId && (
                  <button
                    type="button"
                    onClick={() => setEditingNoticeId(null)}
                    className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    সম্পাদনা বাতিল
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {(
                  [
                    {
                      id: 'SELECTED_PARTNERS',
                      label: 'পার্টনার (টিক দিয়ে)',
                      count: partnerDirectory.length,
                    },
                    {
                      id: 'ALL_PARTNERS',
                      label: 'সকল পার্টনার',
                      count: partnerDirectory.length,
                    },
                    {
                      id: 'SELECTED_MEMBERS',
                      label: 'সদস্য (টিক দিয়ে)',
                      count: memberDirectory.length,
                    },
                    {
                      id: 'ALL_MEMBERS',
                      label: 'সকল সদস্য',
                      count: memberDirectory.length,
                    },
                    {
                      id: 'ALL',
                      label: 'সকল (পার্টনার + সদস্য)',
                      count: partnerDirectory.length + memberDirectory.length,
                    },
                  ] as const
                ).map((modeOpt) => {
                  const active = targetMode === modeOpt.id;
                  return (
                    <button
                      key={modeOpt.id}
                      type="button"
                      onClick={() => {
                        setTargetMode(modeOpt.id);
                        setInlineEmailTargetId(null);
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-[#054A3E] text-white border-[#054A3E] shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                      }`}
                    >
                      <div className="font-extrabold text-xs leading-snug">{modeOpt.label}</div>
                      <div
                        className={`text-[11px] font-mono mt-0.5 ${
                          active ? 'text-emerald-200' : 'text-slate-500'
                        }`}
                      >
                        মোট {modeOpt.count} জন
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Checkbox Directory for Ticking Partners / Members & Managing Emails */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={recipientSearch}
                      onChange={(e) => setRecipientSearch(e.target.value)}
                      placeholder="নাম, আইডি, মোবাইল বা ইমেইল দিয়ে খুঁজুন..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-emerald-700"
                    />
                  </div>

                  {isIndividualSelectionMode && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={handleSelectAllFiltered}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-bold cursor-pointer"
                      >
                        সবাইকে টিক দিন
                      </button>
                      <button
                        type="button"
                        onClick={handleSelectOnlyWithEmail}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 font-bold cursor-pointer"
                      >
                        শুধু ইমেইলযুক্ত
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        টিক সরান
                      </button>
                    </div>
                  )}
                </div>

                {inlineEmailMsg && (
                  <p className="text-xs font-bold text-rose-600">{inlineEmailMsg}</p>
                )}

                <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-slate-50/40">
                  {filteredDirectory.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      কোনো প্রাপক পাওয়া যায়নি।
                    </div>
                  ) : (
                    filteredDirectory.map((rec) => {
                      const isChecked = isIndividualSelectionMode
                        ? currentCheckedIds.includes(rec.id)
                        : true;
                      const hasValidEmail = isValidDeliverableEmail(rec.email);
                      const isEditingEmail =
                        inlineEmailTargetId === rec.id && inlineEmailRole === rec.role;

                      return (
                        <div
                          key={`${rec.role}-${rec.id}`}
                          className={`p-3 transition-colors ${
                            isChecked ? 'bg-emerald-50/50' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div
                              onClick={() => {
                                if (isIndividualSelectionMode) toggleSingleRecipient(rec.id);
                              }}
                              className={`flex items-start gap-2.5 flex-1 min-w-0 ${
                                isIndividualSelectionMode ? 'cursor-pointer' : ''
                              }`}
                            >
                              {isIndividualSelectionMode ? (
                                isChecked ? (
                                  <CheckSquare className="w-5 h-5 text-[#054A3E] shrink-0 mt-0.5" />
                                ) : (
                                  <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                                )
                              ) : (
                                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-1" />
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-extrabold text-xs sm:text-sm text-slate-900">
                                    {rec.name}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 font-mono text-[11px] font-bold">
                                    {rec.id}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {rec.mobile}
                                  </span>
                                </div>

                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                                  {hasValidEmail ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-800 font-mono text-[11px] font-bold">
                                      <Mail className="w-3 h-3" />
                                      {rec.email}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-bold text-amber-700">
                                      ইমেইল সেভ করা নেই
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                if (isEditingEmail) {
                                  setInlineEmailTargetId(null);
                                  setInlineEmailMsg(null);
                                } else {
                                  setInlineEmailTargetId(rec.id);
                                  setInlineEmailRole(rec.role);
                                  setInlineEmailValue(rec.email);
                                  setInlineEmailMsg(null);
                                }
                              }}
                              className="shrink-0 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                            >
                              {hasValidEmail ? 'ইমেইল বদলান' : '+ ইমেইল যোগ'}
                            </button>
                          </div>

                          {isEditingEmail && (
                            <div className="mt-2.5 pl-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <input
                                type="email"
                                value={inlineEmailValue}
                                onChange={(e) => setInlineEmailValue(e.target.value)}
                                placeholder="partner@gmail.com"
                                className="flex-1 px-3 py-1.5 rounded-lg border border-emerald-400 bg-white text-xs font-mono"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSaveInlineEmail(rec)}
                                  className="px-3 py-1.5 rounded-lg bg-[#054A3E] text-white text-xs font-bold cursor-pointer"
                                >
                                  সেভ করুন
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineEmailTargetId(null);
                                    setInlineEmailMsg(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  বাতিল
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Live Selection Counter Summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-100 text-xs">
                  <span className="font-bold text-slate-800">
                    নির্বাচিত: {resolvedRecipients.length} জন
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-bold">
                    <span className="text-emerald-800">
                      বৈধ ইমেইল: {deliverableEmailRecipients.length} জন
                    </span>
                    {missingEmailCount > 0 && (
                      <span className="text-amber-700">
                        ইমেইল নেই: {missingEmailCount} জন
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Step 2: Delivery Channels + Official Gmail Sign-In */}
            <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                ২. প্রেরণের মাধ্যম ও Gmail সংযোগ
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label
                  className={`p-3.5 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                    sendToPortal
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={sendToPortal}
                    onChange={(e) => setSendToPortal(e.target.checked)}
                    className="mt-0.5 accent-[#054A3E] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-extrabold block">
                      সদস্য/পার্টনার আইডিতে নোটিশ পাঠান
                    </span>
                    <span className="text-[11px] opacity-80 block mt-0.5">
                      লোগোসহ অফিশিয়াল পোস্টার সরাসরি তাঁদের পোর্টাল নোটিশ বোর্ডে যাবে
                    </span>
                  </div>
                </label>

                <label
                  className={`p-3.5 rounded-2xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                    sendViaGmail
                      ? 'bg-sky-50 border-sky-400 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={sendViaGmail}
                    onChange={(e) => setSendViaGmail(e.target.checked)}
                    className="mt-0.5 accent-sky-600 w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-extrabold block">
                      অটোমেটিক ইমেইল পাঠান (Gmail)
                    </span>
                    <span className="text-[11px] opacity-80 block mt-0.5">
                      টিক দেওয়া সবার সংরক্ষিত ইমেইলে অটোমেটিক মেসেজ পৌঁছে যাবে
                    </span>
                  </div>
                </label>
              </div>

              {/* Official Somiti Gmail Auto-Mailer / Google OAuth Control */}
              {sendViaGmail && (
                <div className="space-y-2.5">
                  {serverMailStatus.configured ? (
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold text-emerald-900 block">
                          অটোমেটিক সমিতির Gmail সক্রিয় — কোনো সাইন-ইন ছাড়াই সরাসরি মেইল যাবে
                        </span>
                        <p className="text-xs font-mono text-emerald-800 mt-0.5 truncate">
                          প্রেরক: {serverMailStatus.senderEmail}
                        </p>
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          নোটিশ, যেকোনো বার্তা এবং সংযুক্ত ডকুমেন্ট (PDF/ছবি/ফাইল) সরাসরি সমিতির ইমেইল থেকে অটোমেটিক পাঠানো হবে।
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          {gmailSession.connected ? (
                            <>
                              {gmailSession.senderEmail?.toLowerCase() === OFFICIAL_SOMITI_GMAIL.toLowerCase() ? (
                                <span className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  <span>অফিসিয়াল সমিতি Gmail সংযুক্ত আছে</span>
                                </span>
                              ) : (
                                <span className="text-xs font-extrabold text-amber-800 flex items-center gap-1.5">
                                  <AlertCircle className="w-4 h-4 shrink-0" />
                                  <span>ভিন্ন Gmail সংযুক্ত আছে (অফিসিয়াল: {OFFICIAL_SOMITI_GMAIL})</span>
                                </span>
                              )}
                              <p className="text-xs font-mono text-slate-700 mt-0.5 truncate">
                                প্রেরক ইমেইল: {gmailSession.senderEmail}
                              </p>
                            </>
                          ) : (
                            <>
                              <span className="text-xs font-extrabold text-slate-900 block">
                                সমিতির অফিসিয়াল Gmail সংযুক্ত করুন ({OFFICIAL_SOMITI_GMAIL})
                              </span>
                              <p className="text-[11px] text-slate-600 mt-0.5">
                                নিচের বাটনে ক্লিক করে <span className="font-mono font-bold">{OFFICIAL_SOMITI_GMAIL}</span> নির্বাচন করুন। এতে আপনার মূল অ্যাডমিন লগইন লগআউট হবে না।
                              </p>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {gmailSession.connected ? (
                            <>
                              <button
                                type="button"
                                disabled={connectingGmail}
                                onClick={handleConnectGmail}
                                className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                              >
                                অ্যাকাউন্ট বদলান
                              </button>
                              <button
                                type="button"
                                onClick={() => clearGmailAuthSession()}
                                className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 cursor-pointer"
                              >
                                বিচ্ছিন্ন
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={connectingGmail}
                              onClick={handleConnectGmail}
                              className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 shadow-xs text-slate-800 font-sans font-semibold text-xs cursor-pointer transition-all disabled:opacity-60"
                            >
                              {connectingGmail ? (
                                <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                              ) : (
                                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                                  <path
                                    fill="#EA4335"
                                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                                  />
                                  <path
                                    fill="#4285F4"
                                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                                  />
                                  <path
                                    fill="#FBBC05"
                                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                                  />
                                  <path
                                    fill="#34A853"
                                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                                  />
                                </svg>
                              )}
                              <span>Sign in with Google (Gmail)</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-1 leading-relaxed">
                        <div className="font-extrabold flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          <span>Google সাইন-ইন "ব্লক" দেখালে করণীয়:</span>
                        </div>
                        <p>
                          ১) <strong>স্থায়ী অটোমেটিক ইমেইল (সবচেয়ে সহজ):</strong> Google অ্যাকাউন্টে 2-Step Verification চালু করে একটি <strong>১৬ সংখ্যার App Password</strong> তৈরি করুন এবং AI Studio-র <strong>Secrets</strong> প্যানেলে <span className="font-mono font-bold">SOMITI_GMAIL_APP_PASSWORD</span> নামে সংরক্ষণ করুন। এরপর আর কখনো সাইন-ইন ছাড়াই সরাসরি সমিতির মেইল থেকে নোটিশ ও ডকুমেন্ট যাবে।
                        </p>
                        <p>
                          ২) <strong>Google সাইন-ইন বাটন আনব্লক করতে:</strong> Google Cloud Console → OAuth consent screen → Test users-এ <span className="font-mono font-bold">{OFFICIAL_SOMITI_GMAIL}</span> যোগ করুন।
                        </p>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Step 3: Branded Poster Notice Content */}
            <div className="p-5 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#054A3E]" />
                  <span>৩. ব্র্যান্ডেড নোটিশ ও বার্তার বিবরণ লিখুন</span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setFormContent((prev) =>
                      prev.trim().startsWith('আসসালামু আলাইকুম')
                        ? prev
                        : `আসসালামু আলাইকুম।\n${prev}`
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  + সালাম দিয়ে শুরু
                </button>
              </div>

              {/* Heading Presets */}
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  পোস্টারের মূল হেডিং (সবুজ ব্যানারের শীর্ষে)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {HEADING_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCardHeading(preset)}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                        cardHeading === preset
                          ? 'bg-[#054A3E] text-[#44F2C2]'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={cardHeading}
                  onChange={(e) => setCardHeading(e.target.value)}
                  placeholder="বিশেষ বিজ্ঞপ্তি"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  বিষয় / নোটিশের শিরোনাম (ইমেইল সাবজেক্ট হিসেবেও ব্যবহৃত হবে) *
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="উদাঃ পার্টনার মাসিক মূলধন ও লভ্যাংশ বণ্টন সংক্রান্ত"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  মূল বার্তা / বিজ্ঞপ্তির বিস্তারিত *
                </label>
                <textarea
                  rows={5}
                  required
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="আপনার সম্পূর্ণ বার্তা বা নোটিশ এখানে লিখুন..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">সমাপ্তি বাক্য</label>
                  <input
                    type="text"
                    value={closingLine}
                    onChange={(e) => setClosingLine(e.target.value)}
                    placeholder="ধন্যবাদান্তে,"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">কর্তৃপক্ষের নাম</label>
                  <input
                    type="text"
                    value={authorityLabel}
                    onChange={(e) => setAuthorityLabel(e.target.value)}
                    placeholder={`${somitiNameEn} কর্তৃপক্ষ`}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">অগ্রাধিকার</label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="NORMAL">সাধারণ (NORMAL)</option>
                    <option value="HIGH">গুরুত্বপূর্ণ (HIGH)</option>
                    <option value="URGENT">জরুরি (URGENT)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">ধরন</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="OFFICIAL">অফিশিয়াল (OFFICIAL)</option>
                    <option value="GENERAL">সাধারণ (GENERAL)</option>
                    <option value="LOAN_POLICY">ঋণ নীতিমালা (LOAN)</option>
                    <option value="MEETING">সভা (MEETING)</option>
                    <option value="HOLIDAY">ছুটি (HOLIDAY)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">পোর্টাল অবস্থা</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as any)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="PUBLISHED">সরাসরি প্রকাশ (PUBLISHED)</option>
                    <option value="DRAFT">খসড়া (DRAFT)</option>
                  </select>
                </div>
              </div>

              {/* Optional Document / File Attachment for Email */}
              {sendViaGmail && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-slate-800">
                      <Paperclip className="w-4 h-4 text-[#054A3E]" />
                      <span>ডকুমেন্ট / ফাইল সংযুক্ত করুন (ঐচ্ছিক, সর্বোচ্চ ৫টি · ৮ MB)</span>
                    </div>
                    <label className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-[11px] cursor-pointer">
                      <span>+ ফাইল যোগ করুন</span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt"
                        onChange={handleAttachmentPick}
                        className="hidden"
                        disabled={emailAttachments.length >= 5}
                      />
                    </label>
                  </div>
                  {emailAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {emailAttachments.map((att, idx) => (
                        <span
                          key={`${att.filename}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] text-slate-800"
                        >
                          <Paperclip className="w-3 h-3 text-emerald-700" />
                          <span className="max-w-[180px] truncate font-medium">{att.filename}</span>
                          <span className="text-slate-400">
                            ({Math.max(1, Math.round(att.size / 1024))} KB)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEmailAttachments((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-rose-600 hover:text-rose-800 cursor-pointer"
                            aria-label="Remove attachment"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                <div className="text-[11px] text-slate-500">
                  {sendProgress
                    ? `ইমেইল পাঠানো হচ্ছে: ${sendProgress.done}/${sendProgress.total}`
                    : targetSummaryBadge}
                </div>
                <button
                  type="submit"
                  disabled={isSending}
                  className="px-6 py-3 rounded-2xl bg-[#054A3E] hover:bg-[#066353] text-white font-extrabold text-xs sm:text-sm flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-60"
                >
                  {isSending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {sendViaGmail && sendToPortal
                      ? 'নোটিশ ও অটো-ইমেইল পাঠান'
                      : sendViaGmail
                      ? 'টিক দেওয়া ইমেইলে মেসেজ পাঠান'
                      : 'লোগোসহ ব্র্যান্ডেড নোটিশ পাঠান'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* RIGHT: Live Branded Poster Card Preview (5 cols) */}
          <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3 font-bengali">
            <div className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono font-bold text-emerald-700 uppercase tracking-wider block">
                    LIVE POSTER PREVIEW
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {isBn ? 'লোগোসহ নোটিশ কার্ড প্রিভিউ' : 'Branded Notice Card Preview'}
                  </h3>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold">
                  {targetSummaryBadge}
                </span>
              </div>

              <BrandedNoticeCard
                lang={lang}
                notice={livePreviewNotice}
                branding={activeBranding}
                recipientBadgeText={
                  isIndividualSelectionMode && resolvedRecipients.length === 1
                    ? `${isBn ? 'প্রাপক:' : 'Recipient:'} ${resolvedRecipients[0].name} (${resolvedRecipients[0].id})`
                    : undefined
                }
                showActions
              />

              <p className="text-[11px] text-slate-500 leading-relaxed">
                {isBn
                  ? 'সদস্য ও পার্টনারদের পোর্টালে ঠিক এই রকম সমিতির লোগোসহ অফিশিয়াল ডিজাইনে নোটিশটি প্রদর্শিত হবে এবং তাঁরা চাইলে এটি PNG ছবি হিসেবে ডাউনলোডও করতে পারবেন।'
                  : 'This notice will appear in member and partner portals in this official society-branded layout, and recipients can also download it as a PNG image.'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* ARCHIVE TAB */
        <div className="space-y-5">
          {/* Filter Bar */}
          <div className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isBn ? 'নোটিশের শিরোনাম বা বিষয় খুঁজুন...' : 'Search notices...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bengali focus:outline-emerald-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto text-xs font-bengali">
              {(['ALL', 'MEMBERS', 'PARTNERS', 'STAFF'] as const).map((aud) => (
                <button
                  key={aud}
                  type="button"
                  onClick={() => setSelectedAudienceFilter(aud)}
                  className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-colors ${
                    selectedAudienceFilter === aud
                      ? 'bg-[#054A3E] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {aud === 'ALL' && (isBn ? 'সকল' : 'All')}
                  {aud === 'MEMBERS' && (isBn ? 'সদস্যগণ' : 'Members')}
                  {aud === 'PARTNERS' && (isBn ? 'পার্টনারগণ' : 'Partners')}
                  {aud === 'STAFF' && (isBn ? 'কর্মকর্তাগণ' : 'Staff')}
                </button>
              ))}
            </div>
          </div>

          {filteredNotices.length === 0 ? (
            <div className="p-10 rounded-3xl bg-white border border-slate-200 text-center text-xs text-slate-500 font-bengali">
              {isBn
                ? 'কোনো নোটিশ পাওয়া যায়নি। নতুন নোটিশ পাঠাতে "নতুন মেসেজ ও নোটিশ পাঠান" ট্যাবে যান।'
                : 'No notices found. Go to the "Send New Message & Notice" tab to publish one.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredNotices.map((notice) => {
                const targetedCount = Array.isArray(notice.recipientSnapshots)
                  ? notice.recipientSnapshots.length
                  : Array.isArray(notice.targetRecipientIds)
                  ? notice.targetRecipientIds.length
                  : 0;
                const audienceLabel =
                  targetedCount > 0
                    ? isBn
                      ? `নির্বাচিত ${targetedCount} জন (${notice.targetAudience === 'PARTNERS' ? 'পার্টনার' : 'সদস্য'})`
                      : `${targetedCount} Selected (${notice.targetAudience === 'PARTNERS' ? 'Partners' : 'Members'})`
                    : notice.targetAudience === 'PARTNERS'
                    ? isBn
                      ? 'সকল পার্টনার'
                      : 'All Partners'
                    : notice.targetAudience === 'MEMBERS'
                    ? isBn
                      ? 'সকল সদস্য'
                      : 'All Members'
                    : isBn
                    ? 'সকল (সদস্য ও পার্টনার)'
                    : 'All (Members & Partners)';

                return (
                  <div
                    key={notice.id}
                    className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-2xs space-y-3 flex flex-col justify-between"
                  >
                    <BrandedNoticeCard
                      lang={lang}
                      notice={notice}
                      branding={activeBranding}
                      compact
                      recipientBadgeText={
                        targetedCount > 0 ? `${isBn ? 'প্রাপক:' : 'Recipient:'} ${audienceLabel}` : undefined
                      }
                    />

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bengali">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 font-bold">
                          {audienceLabel}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-lg font-mono font-bold ${
                            notice.status === 'PUBLISHED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {notice.status === 'PUBLISHED' ? 'প্রকাশিত' : 'খসড়া'}
                        </span>
                        {notice.emailDeliverySummary && (
                          <span className="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-900 font-bold inline-flex items-center gap-1">
                            <Mail className="w-3 h-3" />
                            Gmail: {notice.emailDeliverySummary.sentCount} জনে প্রেরিত
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadIntoComposer(notice)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold cursor-pointer inline-flex items-center gap-1 text-slate-700"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>সম্পাদনা</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(notice.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold cursor-pointer text-slate-700"
                        >
                          {notice.status === 'PUBLISHED' ? 'ড্রাফট করুন' : 'প্রকাশ করুন'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(notice.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete Notice"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MANDATORY CONFIRMATION DIALOG BEFORE SENDING EMAILS / NOTICES */}
      {showConfirmModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-xs animate-fadeIn overflow-y-auto">
            <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden font-bengali my-auto">
              <div className="p-5 bg-[#054A3E] text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Send className="w-5 h-5 text-[#44F2C2]" />
                  <h3 className="text-base font-extrabold">প্রেরণ নিশ্চিত করুন</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="text-white/80 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs sm:text-sm max-h-[75dvh] overflow-y-auto">
                <p className="text-slate-700 font-bold leading-relaxed">
                  আপনি কি নিশ্চিতভাবে নিচের প্রাপকদের কাছে এই বার্তা ও নোটিশটি পাঠাতে চান?
                </p>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <p>
                    <span className="font-bold text-slate-600">শিরোনাম:</span>{' '}
                    <span className="font-extrabold text-slate-900">{formTitle}</span>
                  </p>
                  <p>
                    <span className="font-bold text-slate-600">টার্গেট:</span>{' '}
                    <span className="font-extrabold text-[#054A3E]">{targetSummaryBadge}</span>
                  </p>
                  {sendToPortal && (
                    <p className="text-emerald-800 font-bold">
                      ✓ পোর্টাল নোটিশ কার্ড পাঠানো হবে (সাউন্ড অ্যালার্টসহ)
                    </p>
                  )}
                  {sendViaGmail && (
                    <p className="text-sky-800 font-bold">
                      ✓ Gmail ({serverMailStatus.configured ? serverMailStatus.senderEmail : gmailSession.senderEmail}) থেকে {deliverableEmailRecipients.length} জনের ইমেইলে অটোমেটিক পাঠানো হবে
                      {emailAttachments.length > 0 ? ` (${emailAttachments.length}টি ফাইল সংযুক্ত)` : ''}
                    </p>
                  )}
                </div>

                {sendViaGmail && deliverableEmailRecipients.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-xs font-extrabold text-slate-700 block">
                      যাঁদের ইমেইলে মেসেজ যাবে ({deliverableEmailRecipients.length} জন):
                    </span>
                    <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
                      {deliverableEmailRecipients.map((r) => (
                        <div
                          key={`${r.id}-${r.email}`}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-bold text-slate-800 truncate">
                            {r.name} ({r.id})
                          </span>
                          <span className="font-mono text-[11px] text-emerald-800 truncate">
                            {r.email}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sendViaGmail && missingEmailCount > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                    বিঃদ্রঃ {missingEmailCount} জনের ইমেইল ঠিকানা দেওয়া না থাকায় তাঁদের ইমেইল স্কিপ হবে (তবে পোর্টাল টিক দেওয়া থাকলে আইডিতে নোটিশ পৌঁছে যাবে)।
                  </div>
                )}
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  বাতিল করুন
                </button>
                <button
                  type="button"
                  onClick={handleConfirmedSend}
                  className="px-5 py-2.5 rounded-xl bg-[#054A3E] hover:bg-[#066353] text-white text-xs font-extrabold cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>নিশ্চিত করে পাঠান</span>
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
