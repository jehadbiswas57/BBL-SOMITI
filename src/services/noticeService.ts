import { broadcastNotificationEvent, playNotificationChime } from '../utils/notificationSound';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';

export type NoticeTargetMode =
  | 'ALL'
  | 'ALL_MEMBERS'
  | 'ALL_PARTNERS'
  | 'SELECTED_MEMBERS'
  | 'SELECTED_PARTNERS'
  | 'STAFF';

export interface NoticeRecipientSnapshot {
  id: string;
  name: string;
  role: 'PARTNER' | 'MEMBER';
  email?: string;
}

export interface NoticeEmailDeliverySummary {
  sentAt: string;
  senderEmail: string;
  sentCount: number;
  failedCount: number;
  recipients: string[];
}

export interface SomitiNotice {
  id: string;
  title: string;
  content: string;
  priority: 'URGENT' | 'HIGH' | 'NORMAL';
  category: 'GENERAL' | 'LOAN_POLICY' | 'MEETING' | 'HOLIDAY' | 'OFFICIAL';
  targetAudience: 'ALL' | 'MEMBERS' | 'PARTNERS' | 'STAFF';
  targetMode?: NoticeTargetMode;
  targetRecipientIds?: string[];
  recipientSnapshots?: NoticeRecipientSnapshot[];
  useBrandedCard?: boolean;
  cardHeading?: string;
  closingLine?: string;
  authorityLabel?: string;
  emailDeliverySummary?: NoticeEmailDeliverySummary;
  publishedDate: string;
  expiryDate?: string;
  status: 'PUBLISHED' | 'DRAFT' | 'ARCHIVED';
  author: string;
}

const STORAGE_KEY_NOTICES = 'bbl_notices_v1';

const INITIAL_NOTICES: SomitiNotice[] = [
  {
    id: 'NOT-001',
    title: 'মাসিক কিস্তি পরিশোধের সময়সীমা (লোন বিতরণের তারিখ অনুযায়ী)',
    content: 'সকল সম্মানিত সদস্যদের অবগতির জন্য জানানো যাচ্ছে যে, আপনার লোন যে তারিখে বিতরণ করা হয়েছে, ঠিক তার পরবর্তী প্রতি মাসের সেই নির্ধারিত তারিখের মধ্যে নিয়মিত ঋণের কিস্তি ও মাসিক সঞ্চয় জমা প্রদান করার জন্য অনুরোধ করা হলো।',
    priority: 'HIGH',
    category: 'LOAN_POLICY',
    targetAudience: 'MEMBERS',
    targetMode: 'ALL_MEMBERS',
    useBrandedCard: true,
    cardHeading: 'বিশেষ বিজ্ঞপ্তি',
    closingLine: 'ধন্যবাদান্তে,',
    authorityLabel: 'BBL SOMITI কর্তৃপক্ষ',
    publishedDate: '2026-06-01',
    status: 'PUBLISHED',
    author: 'BBL SOMITI কর্তৃপক্ষ',
  },
  {
    id: 'NOT-002',
    title: 'পার্টনারদের মাসিক ২,৫০০ টাকা মূলধন জমা সংক্রান্ত',
    content: 'সমিতির সকল সম্মানিত অংশীদারদের প্রতি মাসের ১০ তারিখের মধ্যে নির্ধারিত ২,৫০০ টাকা মাসিক মূলধন ফান্ডে জমা নিশ্চিত করার অনুরোধ করা হচ্ছে।',
    priority: 'NORMAL',
    category: 'OFFICIAL',
    targetAudience: 'PARTNERS',
    targetMode: 'ALL_PARTNERS',
    useBrandedCard: true,
    cardHeading: 'বিশেষ বিজ্ঞপ্তি',
    closingLine: 'ধন্যবাদান্তে,',
    authorityLabel: 'BBL SOMITI কর্তৃপক্ষ',
    publishedDate: '2026-06-01',
    status: 'PUBLISHED',
    author: 'হিসাব বিভাগ',
  },
  {
    id: 'NOT-003',
    title: 'জরুরি নোটিশ: পবিত্র ঈদুল আযহা উপলক্ষে অফিস ছুটির বিজ্ঞপ্তি',
    content: 'আগামী মাসের নির্দিষ্ট তারিখে সমিতির প্রধান কার্যালয় বন্ধ থাকবে। তবে বিকাশ বা অনলাইন মাধ্যমে কিস্তি জমা গ্রহণ স্বয়ংক্রিয়ভাবে সক্রিয় থাকবে।',
    priority: 'URGENT',
    category: 'HOLIDAY',
    targetAudience: 'ALL',
    targetMode: 'ALL',
    useBrandedCard: true,
    cardHeading: 'জরুরি বিজ্ঞপ্তি',
    closingLine: 'ধন্যবাদান্তে,',
    authorityLabel: 'BBL SOMITI কর্তৃপক্ষ',
    publishedDate: '2026-06-15',
    status: 'PUBLISHED',
    author: 'সাধারণ সম্পাদক',
  },
];

function normalizeActorIdList(actorIdOrIds?: string | string[]): Set<string> {
  const list = Array.isArray(actorIdOrIds)
    ? actorIdOrIds
    : actorIdOrIds
    ? [actorIdOrIds]
    : [];
  const out = new Set<string>();
  for (const item of list) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean) out.add(clean);
  }
  return out;
}

class NoticeService {
  private notices: SomitiNotice[] = [];

  constructor() {
    this.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.load();
      });
    }
  }

  private load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_NOTICES);
      if (saved === null) {
        this.notices = INITIAL_NOTICES;
        this.save();
      } else {
        const parsed = JSON.parse(saved);
        this.notices = Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      this.notices = [];
    }
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY_NOTICES, JSON.stringify(this.notices));
      emitLocalStorageMutation(STORAGE_KEY_NOTICES);
    } catch {}
  }

  public getAllNotices(): SomitiNotice[] {
    return [...this.notices];
  }

  public isNoticeVisibleToActor(
    notice: SomitiNotice,
    audience?: 'ALL' | 'MEMBERS' | 'PARTNERS' | 'STAFF',
    actorIdOrIds?: string | string[]
  ): boolean {
    if (notice.status !== 'PUBLISHED') return false;
    if (!audience || audience === 'ALL') return true;
    if (notice.targetAudience !== 'ALL' && notice.targetAudience !== audience) {
      return false;
    }

    const targets = Array.isArray(notice.targetRecipientIds)
      ? notice.targetRecipientIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean)
      : [];

    if (targets.length === 0) {
      return true;
    }

    const actorSet = normalizeActorIdList(actorIdOrIds);
    if (actorSet.size === 0) return false;
    return targets.some((t) => actorSet.has(t));
  }

  public getPublishedNotices(
    audience?: 'ALL' | 'MEMBERS' | 'PARTNERS' | 'STAFF',
    actorIdOrIds?: string | string[]
  ): SomitiNotice[] {
    return this.notices.filter((n) => this.isNoticeVisibleToActor(n, audience, actorIdOrIds));
  }

  public saveNotice(notice: SomitiNotice) {
    const idx = this.notices.findIndex((n) => n.id === notice.id);
    if (idx >= 0) {
      this.notices[idx] = notice;
    } else {
      this.notices.unshift(notice);
    }
    this.save();

    if (notice.status === 'PUBLISHED') {
      broadcastNotificationEvent({
        id: `${notice.id}-${Date.now()}`,
        kind: 'NOTICE',
        title: notice.title,
        message: notice.content,
        audience: notice.targetAudience,
        targetRecipientIds: notice.targetRecipientIds,
        priority: notice.priority,
      });
      playNotificationChime(notice.priority === 'URGENT' ? 'urgent' : 'notice');
    }
  }

  public deleteNotice(id: string): { success: boolean; message: string } {
    this.notices = this.notices.filter((n) => n.id !== id);
    this.save();
    return { success: true, message: 'নোটিশ সফলভাবে মুছে ফেলা হয়েছে।' };
  }

  public toggleStatus(id: string): { success: boolean; newStatus: string } {
    const n = this.notices.find((item) => item.id === id);
    if (!n) return { success: false, newStatus: '' };
    n.status = n.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    this.save();

    if (n.status === 'PUBLISHED') {
      broadcastNotificationEvent({
        id: `${n.id}-${Date.now()}`,
        kind: 'NOTICE',
        title: n.title,
        message: n.content,
        audience: n.targetAudience,
        targetRecipientIds: n.targetRecipientIds,
        priority: n.priority,
      });
      playNotificationChime(n.priority === 'URGENT' ? 'urgent' : 'notice');
    }

    return { success: true, newStatus: n.status };
  }
}

export const noticeService = new NoticeService();
