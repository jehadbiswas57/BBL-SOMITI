import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { sanitizeAuthorityLabel } from '../utils/authorityLabel';

export const CONSTITUTION_STORAGE_KEY = 'bbl_somiti_constitution_v1';
export const MAX_CONSTITUTION_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_CONSTITUTION_TEXT_LENGTH = 180_000;

export interface SomitiConstitutionRecord {
  title: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  contentText: string;
  uploadedAt: string;
  updatedAt: string;
  updatedBy: string;
  cleared?: boolean;
}

export interface ExtractConstitutionResult {
  fileName: string;
  fileType: string;
  fileSize: number;
  charCount: number;
  contentText: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',').pop() || '' : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('ফাইলটি পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

export const constitutionService = {
  getConstitution(): SomitiConstitutionRecord | null {
    try {
      const raw = localStorage.getItem(CONSTITUTION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SomitiConstitutionRecord>;
      if (!parsed || parsed.cleared || typeof parsed.contentText !== 'string' || !parsed.contentText.trim()) {
        return null;
      }
      return {
        title: parsed.title?.trim() || 'সমিতির সংবিধান',
        fileName: parsed.fileName || '',
        fileType: parsed.fileType || 'TEXT',
        fileSize: Number(parsed.fileSize) || 0,
        contentText: parsed.contentText,
        uploadedAt: parsed.uploadedAt || parsed.updatedAt || new Date().toISOString(),
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        updatedBy: sanitizeAuthorityLabel(parsed.updatedBy, 'সমিতি কর্তৃপক্ষ'),
      };
    } catch {
      return null;
    }
  },

  getConstitutionContextForAi(): string {
    const rec = this.getConstitution();
    if (!rec?.contentText) return '';
    return rec.contentText.slice(0, MAX_CONSTITUTION_TEXT_LENGTH);
  },

  async pushToServer(record: SomitiConstitutionRecord | null): Promise<void> {
    try {
      if (!record || !record.contentText.trim()) {
        await fetch('/api/constitution', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clear: true }),
        });
        return;
      }
      await fetch('/api/constitution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
    } catch {
      // Non-blocking fallback: client & Firestore copy remain intact
    }
  },

  async saveConstitution(input: {
    title: string;
    fileName?: string;
    fileType?: string;
    fileSize?: number;
    contentText: string;
    updatedBy?: string;
  }): Promise<SomitiConstitutionRecord> {
    const existing = this.getConstitution();
    const nowIso = new Date().toISOString();
    const cleanText = input.contentText.replace(/\u0000/g, '').trim().slice(0, MAX_CONSTITUTION_TEXT_LENGTH);
    if (!cleanText) {
      throw new Error('সংবিধানের লেখা খালি রাখা যাবে না।');
    }

    const record: SomitiConstitutionRecord = {
      title: input.title.trim() || 'সমিতির সংবিধান',
      fileName: input.fileName ?? existing?.fileName ?? '',
      fileType: input.fileType ?? existing?.fileType ?? 'TEXT',
      fileSize: input.fileSize ?? existing?.fileSize ?? cleanText.length,
      contentText: cleanText,
      uploadedAt: existing?.uploadedAt || nowIso,
      updatedAt: nowIso,
      updatedBy: input.updatedBy || 'সমিতি পরিচালনা পর্ষদ',
      cleared: false,
    };

    localStorage.setItem(CONSTITUTION_STORAGE_KEY, JSON.stringify(record));
    emitLocalStorageMutation(CONSTITUTION_STORAGE_KEY);
    await this.pushToServer(record);
    return record;
  },

  async clearConstitution(updatedBy = 'সমিতি পরিচালনা পর্ষদ'): Promise<void> {
    const tombstone: SomitiConstitutionRecord = {
      title: '',
      fileName: '',
      fileType: '',
      fileSize: 0,
      contentText: '',
      uploadedAt: '',
      updatedAt: new Date().toISOString(),
      updatedBy,
      cleared: true,
    };
    localStorage.setItem(CONSTITUTION_STORAGE_KEY, JSON.stringify(tombstone));
    emitLocalStorageMutation(CONSTITUTION_STORAGE_KEY);
    await this.pushToServer(null);
  },

  async extractFromFile(file: File): Promise<ExtractConstitutionResult> {
    if (!file) {
      throw new Error('অনুগ্রহ করে একটি ফাইল নির্বাচন করুন।');
    }
    if (file.size === 0) {
      throw new Error('নির্বাচিত ফাইলটি খালি।');
    }
    if (file.size > MAX_CONSTITUTION_FILE_BYTES) {
      throw new Error('ফাইলের সাইজ সর্বোচ্চ ১০ মেগাবাইটের মধ্যে হতে হবে।');
    }

    const lower = file.name.toLowerCase();
    const allowedExt =
      lower.endsWith('.pdf') ||
      lower.endsWith('.docx') ||
      lower.endsWith('.doc') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md');

    if (!allowedExt) {
      throw new Error('শুধুমাত্র PDF (.pdf), Word (.docx / .doc) বা Text (.txt) ফাইল আপলোড করা যাবে।');
    }

    const base64Data = await fileToBase64(file);
    const res = await fetch('/api/constitution/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || '',
        base64Data,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<ExtractConstitutionResult> & {
      message?: string;
    };

    if (!res.ok || !data.contentText) {
      throw new Error(data.message || 'ফাইল থেকে সংবিধানের লেখা বের করা যায়নি।');
    }

    return {
      fileName: data.fileName || file.name,
      fileType: data.fileType || 'DOCUMENT',
      fileSize: data.fileSize || file.size,
      charCount: data.charCount || data.contentText.length,
      contentText: data.contentText,
    };
  },
};
