import { clearGmailAuthSession, getGmailAuthSession, OFFICIAL_SOMITI_GMAIL } from '../firebase';
import { getActiveBranding, sanitizeSomitiName } from '../data/defaultSettings';

export interface GmailRecipientInput {
  id: string;
  name: string;
  email: string;
  role: 'PARTNER' | 'MEMBER';
}

export interface GmailRecipientSendResult {
  id: string;
  name: string;
  email: string;
  role: 'PARTNER' | 'MEMBER';
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface GmailAttachmentInput {
  filename: string;
  contentBase64: string;
  contentType?: string;
}

export interface ServerMailStatus {
  configured: boolean;
  senderEmail: string;
  mode: 'SMTP_AUTO' | 'OAUTH_OR_SETUP_REQUIRED';
}

export interface BulkGmailSendResponse {
  totalAttempted: number;
  sentCount: number;
  failedCount: number;
  authExpired?: boolean;
  viaServerSmtp?: boolean;
  senderEmail: string;
  results: GmailRecipientSendResult[];
}

export async function fetchServerMailStatus(): Promise<ServerMailStatus> {
  try {
    const res = await fetch('/api/mail/status', { cache: 'no-store' });
    if (!res.ok) {
      return {
        configured: false,
        senderEmail: OFFICIAL_SOMITI_GMAIL,
        mode: 'OAUTH_OR_SETUP_REQUIRED',
      };
    }
    const data = (await res.json()) as Partial<ServerMailStatus>;
    return {
      configured: Boolean(data?.configured),
      senderEmail: String(data?.senderEmail || OFFICIAL_SOMITI_GMAIL),
      mode: data?.configured ? 'SMTP_AUTO' : 'OAUTH_OR_SETUP_REQUIRED',
    };
  } catch {
    return {
      configured: false,
      senderEmail: OFFICIAL_SOMITI_GMAIL,
      mode: 'OAUTH_OR_SETUP_REQUIRED',
    };
  }
}

export function isValidDeliverableEmail(rawEmail?: string | null): boolean {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return false;
  if (email.endsWith('@portal.bblsomiti.app')) return false;
  if (email.endsWith('@somiti.org')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function encodeBase64UrlUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return uint8ArrayToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return `=?UTF-8?B?${uint8ArrayToBase64(bytes)}?=`;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function buildBrandedEmailHtml(params: {
  recipientName: string;
  recipientId: string;
  recipientRole: 'PARTNER' | 'MEMBER';
  cardHeading: string;
  subject: string;
  body: string;
  closingLine: string;
  authorityLabel: string;
  publishedDate: string;
  noticeId?: string;
}): string {
  const branding = getActiveBranding();
  const somitiEn = branding.englishName || 'BBL SOMITI';
  const somitiBn = sanitizeSomitiName(branding.banglaName);
  const roleLabel = params.recipientRole === 'PARTNER' ? 'সম্মানিত অংশীদার (Partner)' : 'সম্মানিত সদস্য (Member)';

  const bodyHtml = escapeHtml(params.body)
    .split(/\n+/)
    .map((line) => (line.trim() ? `<p style="margin:0 0 12px 0;color:#F8FAFC;font-size:15px;line-height:1.72;">${line}</p>` : ''))
    .join('');

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.subject)}</title>
</head>
<body style="margin:0;padding:18px 10px;background-color:#9BAAB0;font-family:'Hind Siliguri','Noto Sans Bengali',Segoe UI,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#054A3E;border-radius:14px;overflow:hidden;box-shadow:0 16px 40px rgba(5,46,82,0.28);">
          <tr>
            <td style="padding:32px 30px 26px 30px;text-align:center;">
              <div style="display:inline-block;padding-bottom:6px;border-bottom:3px solid #3EF0C0;">
                <span style="color:#3EF0C0;font-size:28px;font-weight:800;letter-spacing:0.3px;">
                  ${escapeHtml(params.cardHeading || 'বিশেষ বিজ্ঞপ্তি')}
                </span>
              </div>
              <div style="margin-top:10px;color:#A7F3D0;font-size:13px;font-weight:700;">
                ${escapeHtml(params.subject)}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:0 30px 18px 30px;text-align:left;">
              <div style="margin-bottom:16px;padding:10px 14px;background-color:rgba(255,255,255,0.08);border-left:4px solid #3EF0C0;border-radius:6px;">
                <span style="color:#A7F3D0;font-size:12px;font-weight:700;display:block;">${roleLabel}</span>
                <span style="color:#FFFFFF;font-size:14px;font-weight:700;">${escapeHtml(params.recipientName)} (${escapeHtml(params.recipientId)})</span>
              </div>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:12px 30px 26px 30px;text-align:left;">
              <p style="margin:0 0 4px 0;color:#E2E8F0;font-size:14px;font-weight:600;">${escapeHtml(params.closingLine || 'ধন্যবাদান্তে,')}</p>
              <p style="margin:0;color:#FFFFFF;font-size:16px;font-weight:800;">${escapeHtml(params.authorityLabel || `${somitiEn} কর্তৃপক্ষ`)}</p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#1693D6;height:6px;line-height:6px;font-size:1px;">&nbsp;</td>
          </tr>
          <tr>
            <td style="background-color:#052E52;padding:18px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" style="vertical-align:middle;">
                    <div style="color:#FFFFFF;font-size:15px;font-weight:800;letter-spacing:0.4px;">${escapeHtml(somitiEn)}</div>
                    <div style="color:#93C5FD;font-size:12px;margin-top:2px;">${escapeHtml(somitiBn)} · ${escapeHtml(branding.tagline || '')}</div>
                    <div style="color:#CBD5E1;font-size:11px;margin-top:4px;">তারিখ: ${escapeHtml(params.publishedDate)}${params.noticeId ? ` · নং: ${escapeHtml(params.noticeId)}` : ''}</div>
                    <div style="color:#93C5FD;font-size:11px;margin-top:2px;">অফিসিয়াল ইমেইল: ${escapeHtml(branding.email || OFFICIAL_SOMITI_GMAIL)}</div>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div style="width:58px;height:58px;border-radius:50%;border:3px solid #1693D6;background-color:#054A3E;text-align:center;line-height:52px;color:#3EF0C0;font-weight:900;font-size:16px;">
                      BBL
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function stripBase64DataUrl(raw: string): string {
  const s = String(raw || '').trim();
  const idx = s.indexOf(',');
  return idx >= 0 ? s.slice(idx + 1) : s;
}

function wrapBase64Lines(b64: string): string {
  return b64.replace(/(.{76})/g, '$1\r\n');
}

async function sendSingleEmailViaGmailApi(params: {
  accessToken: string;
  senderEmail: string;
  senderName?: string | null;
  to: string;
  subject: string;
  htmlBody: string;
  attachments?: GmailAttachmentInput[];
}): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  const fromHeader = params.senderName
    ? `${encodeMimeHeaderUtf8(params.senderName)} <${params.senderEmail}>`
    : params.senderEmail;

  const atts = (params.attachments || []).filter((a) => a?.filename && a?.contentBase64);
  const htmlB64 = wrapBase64Lines(uint8ArrayToBase64(new TextEncoder().encode(params.htmlBody)));
  let mimeLines: string[];

  if (atts.length === 0) {
    mimeLines = [
      `From: ${fromHeader}`,
      `Reply-To: ${params.senderEmail || OFFICIAL_SOMITI_GMAIL}`,
      `To: ${params.to}`,
      `Subject: ${encodeMimeHeaderUtf8(params.subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      htmlB64,
    ];
  } else {
    const boundary = `bbl_mixed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    mimeLines = [
      `From: ${fromHeader}`,
      `Reply-To: ${params.senderEmail || OFFICIAL_SOMITI_GMAIL}`,
      `To: ${params.to}`,
      `Subject: ${encodeMimeHeaderUtf8(params.subject)}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      htmlB64,
    ];
    for (const att of atts) {
      const safeName = att.filename.replace(/["\r\n]/g, '_');
      const ct = att.contentType || 'application/octet-stream';
      mimeLines.push(
        `--${boundary}`,
        `Content-Type: ${ct}; name="${safeName}"`,
        `Content-Disposition: attachment; filename="${safeName}"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase64Lines(stripBase64DataUrl(att.contentBase64))
      );
    }
    mimeLines.push(`--${boundary}--`);
  }

  const raw = encodeBase64UrlUtf8(mimeLines.join('\r\n'));

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    let errorText = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      errorText = errJson?.error?.message || errorText;
    } catch {
      // ignore parse failure
    }
    return { ok: false, status: res.status, error: errorText };
  }

  const data = await res.json().catch(() => ({}));
  return { ok: true, status: res.status, messageId: data?.id };
}

export async function sendBulkBrandedEmails(params: {
  recipients: GmailRecipientInput[];
  cardHeading: string;
  subject: string;
  body: string;
  closingLine: string;
  authorityLabel: string;
  publishedDate: string;
  noticeId?: string;
  attachments?: GmailAttachmentInput[];
  onProgress?: (completed: number, total: number) => void;
}): Promise<BulkGmailSendResponse> {
  const deliverable = params.recipients.filter((r) => isValidDeliverableEmail(r.email));
  const preparedHtml = deliverable.map((r) => ({
    ...r,
    email: r.email.trim(),
    htmlBody: buildBrandedEmailHtml({
      recipientName: r.name,
      recipientId: r.id,
      recipientRole: r.role,
      cardHeading: params.cardHeading,
      subject: params.subject,
      body: params.body,
      closingLine: params.closingLine,
      authorityLabel: params.authorityLabel,
      publishedDate: params.publishedDate,
      noticeId: params.noticeId,
    }),
  }));

  // 1. Prefer automatic server-side official Somiti Gmail SMTP (zero popups, works for notices & documents!)
  const serverStatus = await fetchServerMailStatus();
  if (serverStatus.configured) {
    const res = await fetch('/api/mail/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipients: preparedHtml.map((p) => ({
          id: p.id,
          name: p.name,
          email: p.email,
          role: p.role,
          htmlBody: p.htmlBody,
          textBody: params.body,
        })),
        subject: params.subject,
        senderName: getActiveBranding().englishName || 'BBL SOMITI',
        replyTo: serverStatus.senderEmail,
        attachments: params.attachments,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || 'সার্ভার থেকে ইমেইল পাঠাতে সমস্যা হয়েছে।');
    }
    params.onProgress?.(preparedHtml.length, preparedHtml.length);
    return {
      totalAttempted: Number(data?.totalAttempted) || preparedHtml.length,
      sentCount: Number(data?.sentCount) || 0,
      failedCount: Number(data?.failedCount) || 0,
      viaServerSmtp: true,
      senderEmail: String(data?.senderEmail || serverStatus.senderEmail),
      results: Array.isArray(data?.results) ? data.results : [],
    };
  }

  // 2. Fallback: Isolated Google OAuth Gmail session (only if connected in browser)
  const session = getGmailAuthSession();
  if (!session.connected || !session.accessToken || !session.senderEmail) {
    throw new Error('GMAIL_NOT_CONNECTED');
  }

  const results: GmailRecipientSendResult[] = [];
  let sentCount = 0;
  let failedCount = 0;
  let authExpired = false;

  for (let i = 0; i < preparedHtml.length; i++) {
    const r = preparedHtml[i];
    const single = await sendSingleEmailViaGmailApi({
      accessToken: session.accessToken,
      senderEmail: session.senderEmail,
      senderName: session.senderName || 'BBL SOMITI',
      to: r.email,
      subject: params.subject,
      htmlBody: r.htmlBody,
      attachments: params.attachments,
    });

    if (single.ok) {
      sentCount++;
      results.push({
        id: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
        ok: true,
        messageId: single.messageId,
      });
    } else {
      failedCount++;
      if (single.status === 401 || single.status === 403) {
        authExpired = true;
        clearGmailAuthSession();
      }
      results.push({
        id: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
        ok: false,
        error: single.error,
      });
      if (authExpired) {
        for (let j = i + 1; j < preparedHtml.length; j++) {
          failedCount++;
          results.push({
            id: preparedHtml[j].id,
            name: preparedHtml[j].name,
            email: preparedHtml[j].email,
            role: preparedHtml[j].role,
            ok: false,
            error: 'Gmail সেশন মেয়াদোত্তীর্ণ হয়েছে, পুনরায় Google সংযুক্ত করুন।',
          });
        }
        break;
      }
    }

    params.onProgress?.(i + 1, preparedHtml.length);
  }

  return {
    totalAttempted: preparedHtml.length,
    sentCount,
    failedCount,
    authExpired,
    viaServerSmtp: false,
    senderEmail: session.senderEmail,
    results,
  };
}

/**
 * Universal helper so ANY module in the app (notices, letters, receipts, documents, statements)
 * can send emails directly from the official Somiti Gmail (`bblsomiti26info@gmail.com`).
 */
export async function sendUniversalSomitiEmail(params: {
  recipients: GmailRecipientInput[];
  subject: string;
  body: string;
  heading?: string;
  attachments?: GmailAttachmentInput[];
}): Promise<BulkGmailSendResponse> {
  const branding = getActiveBranding();
  const today = new Date().toISOString().split('T')[0];
  return sendBulkBrandedEmails({
    recipients: params.recipients,
    cardHeading: params.heading || 'অফিসিয়াল বার্তা',
    subject: params.subject,
    body: params.body,
    closingLine: 'ধন্যবাদান্তে,',
    authorityLabel: `${branding.englishName || 'BBL SOMITI'} কর্তৃপক্ষ`,
    publishedDate: today,
    attachments: params.attachments,
  });
}
