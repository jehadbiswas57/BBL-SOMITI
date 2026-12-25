import { constitutionService } from './constitutionService';

export type CareChannel = 'LIVE_CHAT' | 'EMAIL_INQUIRY' | 'URGENT_AI';
export type CarePriority = 'NORMAL' | 'HIGH' | 'URGENT';
export type CareStatus = 'OPEN' | 'CLAIMED' | 'RESOLVED';
export type CareSenderRole = 'MEMBER' | 'PARTNER' | 'MANAGER' | 'STAFF' | 'ADMIN' | 'AI_AGENT' | 'SYSTEM';
export type ResponderRole = 'PARTNER' | 'MANAGER' | 'STAFF' | 'ADMIN';

export interface CareMessage {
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

export interface CareThread {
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

export interface ResponderPresence {
  responderId: string;
  responderName: string;
  role: ResponderRole;
  roleLabelBn: string;
  isFree: boolean;
  lastSeenAt: number;
}

export type CustomerCareStreamEvent =
  | { type: 'connected'; freeResponders: ResponderPresence[] }
  | { type: 'thread_created'; thread: CareThread }
  | { type: 'thread_updated'; thread: CareThread }
  | { type: 'message_added'; threadId: string; message: CareMessage; thread: CareThread }
  | { type: 'responders_updated'; freeResponders: ResponderPresence[] };

async function readJsonSafe<T>(res: Response): Promise<T & { message?: string; error?: string }> {
  const contentType = res.headers.get('content-type') || '';
  const data = (await res.json().catch(() => null)) as (T & { message?: string; error?: string }) | null;
  if (!res.ok) {
    throw Object.assign(
      new Error(data?.message || `সার্ভার ত্রুটি (${res.status})`),
      { status: res.status, data: data || {} }
    );
  }
  if (!data || (!contentType.includes('application/json') && Object.keys(data).length === 0)) {
    throw Object.assign(
      new Error('কাস্টমার কেয়ার সার্ভার থেকে সঠিক ডেটা পাওয়া যায়নি।'),
      { status: res.status, data: {} }
    );
  }
  return data;
}

export const customerCareService = {
  async fetchThreads(params: {
    role: 'MEMBER' | ResponderRole;
    actorId: string;
  }): Promise<{ threads: CareThread[]; freeResponders: ResponderPresence[] }> {
    const qs = new URLSearchParams({
      role: params.role,
      actorId: params.actorId,
    });
    const res = await fetch(`/api/customer-care/threads?${qs.toString()}`);
    return readJsonSafe<{ threads: CareThread[]; freeResponders: ResponderPresence[] }>(res);
  },

  async createThread(payload: {
    memberId: string;
    memberUserId?: string;
    memberName: string;
    memberMobile?: string;
    channel: CareChannel;
    subject: string;
    category?: string;
    priority?: CarePriority;
    initialMessage?: string;
    memberContextSnapshot?: Record<string, unknown>;
  }): Promise<{ ok: boolean; thread: CareThread }> {
    const res = await fetch('/api/customer-care/threads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return readJsonSafe<{ ok: boolean; thread: CareThread }>(res);
  },

  async sendMessage(
    threadId: string,
    payload: {
      senderRole: 'MEMBER' | ResponderRole;
      senderId: string;
      senderName: string;
      text: string;
      isUrgent?: boolean;
    }
  ): Promise<{ ok: boolean; message: CareMessage; thread: CareThread }> {
    const res = await fetch(`/api/customer-care/threads/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return readJsonSafe<{ ok: boolean; message: CareMessage; thread: CareThread }>(res);
  },

  async claimOrReleaseThread(
    threadId: string,
    payload: {
      action: 'claim' | 'release';
      responderId: string;
      responderName: string;
      role: ResponderRole;
    }
  ): Promise<{ ok: boolean; thread: CareThread }> {
    const res = await fetch(`/api/customer-care/threads/${encodeURIComponent(threadId)}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return readJsonSafe<{ ok: boolean; thread: CareThread }>(res);
  },

  async updateThreadStatus(
    threadId: string,
    payload: {
      status?: CareStatus;
      priority?: CarePriority;
      actorName?: string;
      markReadFor?: 'MEMBER' | 'RESPONDER';
    }
  ): Promise<{ ok: boolean; thread: CareThread }> {
    const res = await fetch(`/api/customer-care/threads/${encodeURIComponent(threadId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return readJsonSafe<{ ok: boolean; thread: CareThread }>(res);
  },

  async fetchFreeResponders(): Promise<{ freeResponders: ResponderPresence[] }> {
    const res = await fetch('/api/customer-care/responders/availability');
    return readJsonSafe<{ freeResponders: ResponderPresence[] }>(res);
  },

  async setResponderAvailability(payload: {
    responderId: string;
    responderName: string;
    role: ResponderRole;
    isFree: boolean;
  }): Promise<{ ok: boolean; entry: ResponderPresence; freeResponders: ResponderPresence[] }> {
    const res = await fetch('/api/customer-care/responders/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return readJsonSafe<{ ok: boolean; entry: ResponderPresence; freeResponders: ResponderPresence[] }>(res);
  },

  async invokeUrgentAiResolve(payload: {
    threadId?: string;
    memberId: string;
    memberUserId?: string;
    memberName: string;
    memberMobile?: string;
    message: string;
    accountSnapshot: Record<string, unknown>;
    isUrgent?: boolean;
  }): Promise<{
    ok: boolean;
    thread: CareThread;
    userMessage: CareMessage;
    aiMessage: CareMessage;
    aiResult: Record<string, unknown>;
  }> {
    const constitutionText = constitutionService.getConstitutionContextForAi();
    const res = await fetch('/api/customer-care/ai-resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        ...(constitutionText ? { constitutionText } : {}),
      }),
    });
    return readJsonSafe<{
      ok: boolean;
      thread: CareThread;
      userMessage: CareMessage;
      aiMessage: CareMessage;
      aiResult: Record<string, unknown>;
    }>(res);
  },

  subscribeCustomerCareEvents(params: {
    role: 'MEMBER' | ResponderRole;
    actorId: string;
    onEvent: (event: CustomerCareStreamEvent) => void;
    onConnectionChange?: (connected: boolean) => void;
  }): () => void {
    let closed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const qs = new URLSearchParams({
        role: params.role,
        actorId: params.actorId,
      });
      source = new EventSource(`/api/customer-care/stream?${qs.toString()}`);

      source.addEventListener('connected', (ev) => {
        params.onConnectionChange?.(true);
        try {
          const parsed = JSON.parse((ev as MessageEvent).data);
          params.onEvent({ type: 'connected', freeResponders: parsed.freeResponders || [] });
        } catch {
          // ignore malformed payload
        }
      });

      source.addEventListener('thread_created', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data);
          if (parsed?.thread?.id) {
            params.onEvent({ type: 'thread_created', thread: parsed.thread });
          }
        } catch {
          // ignore
        }
      });

      source.addEventListener('thread_updated', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data);
          if (parsed?.thread?.id) {
            params.onEvent({ type: 'thread_updated', thread: parsed.thread });
          }
        } catch {
          // ignore
        }
      });

      source.addEventListener('message_added', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data);
          if (parsed?.thread?.id && parsed?.message?.id) {
            params.onEvent({
              type: 'message_added',
              threadId: parsed.threadId || parsed.thread.id,
              message: parsed.message,
              thread: parsed.thread,
            });
          }
        } catch {
          // ignore
        }
      });

      source.addEventListener('responders_updated', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data);
          params.onEvent({
            type: 'responders_updated',
            freeResponders: parsed?.freeResponders || [],
          });
        } catch {
          // ignore
        }
      });

      source.onerror = () => {
        params.onConnectionChange?.(false);
        source?.close();
        source = null;
        if (!closed && !reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 3500);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      source?.close();
      source = null;
    };
  },
};
