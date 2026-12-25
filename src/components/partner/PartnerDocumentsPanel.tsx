import React, { useState, useMemo, useEffect, useRef } from 'react';
import { PartnerDocument, PartnerDocumentSlotKey, PartnerRecord } from '../../types/partner';
import { Language } from '../../types/dashboard';
import { partnerService } from '../../services/partnerService';
import { compressImageFile } from '../../utils/imageCompressor';
import { ModalPortal } from '../common/ModalPortal';
import { PartnerAgreementPrintModal } from './PartnerAgreementPrintModal';
import {
  FileText,
  Image as ImageIcon,
  Upload,
  Download,
  Eye,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Plus,
  RefreshCw,
  X,
  FileCheck2,
  FolderOpen,
} from 'lucide-react';

interface PartnerDocumentsPanelProps {
  partner: PartnerRecord;
  lang?: Language;
  actorLabel?: string;
  readOnly?: boolean;
  onUpdated?: () => void;
  compact?: boolean;
}

const MAX_PDF_RAW_BYTES = 320 * 1024; // 320 KB raw PDF keeps base64 safely within Firestore 1MB doc budget

const CATEGORY_LABELS_BN: Record<PartnerDocument['category'], string> = {
  AGREEMENT: 'চুক্তিপত্র',
  NID: 'জাতীয় পরিচয়পত্র',
  BANK_DOC: 'ব্যাংক ডকুমেন্ট',
  NOMINEE_DOC: 'নমিনি নথি',
  OTHER: 'অন্যান্য নথি',
};

const CATEGORY_LABELS_EN: Record<PartnerDocument['category'], string> = {
  AGREEMENT: 'Agreement',
  NID: 'National ID',
  BANK_DOC: 'Bank Document',
  NOMINEE_DOC: 'Nominee Document',
  OTHER: 'Other Document',
};

const isPdfUrl = (url?: string): boolean => {
  if (!url) return false;
  const lower = url.trim().toLowerCase();
  return lower.startsWith('data:application/pdf') || lower.endsWith('.pdf') || lower.includes('application/pdf');
};

const sanitizeFileName = (raw: string, pdf: boolean): string => {
  const cleaned = String(raw || 'partner-document')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim();
  const ext = pdf ? 'pdf' : 'jpg';
  if (cleaned.toLowerCase().endsWith(`.${ext}`)) return cleaned;
  return `${cleaned}.${ext}`;
};

const triggerSafeDownload = async (fileUrl: string, fileNameBase: string) => {
  if (!fileUrl || typeof document === 'undefined') return;
  const pdf = isPdfUrl(fileUrl);
  const fileName = sanitizeFileName(fileNameBase, pdf);
  try {
    let hrefToDownload = fileUrl;
    let revokeUrl: string | null = null;
    if (fileUrl.startsWith('data:')) {
      const res = await fetch(fileUrl);
      const blob = await res.blob();
      revokeUrl = URL.createObjectURL(blob);
      hrefToDownload = revokeUrl;
    }
    const anchor = document.createElement('a');
    anchor.href = hrefToDownload;
    anchor.download = fileName;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    if (revokeUrl) {
      setTimeout(() => URL.revokeObjectURL(revokeUrl!), 2000);
    }
  } catch {
    const anchor = document.createElement('a');
    anchor.href = fileUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }
};

export const PartnerDocumentsPanel: React.FC<PartnerDocumentsPanelProps> = ({
  partner,
  lang = 'bn',
  actorLabel,
  readOnly = false,
  onUpdated,
  compact = false,
}) => {
  const isBn = lang === 'bn';
  const categoryLabels = isBn ? CATEGORY_LABELS_BN : CATEGORY_LABELS_EN;
  const [refreshTick, setRefreshTick] = useState(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; subtitle?: string } | null>(null);
  const [showOfficialAgreementModal, setShowOfficialAgreementModal] = useState(false);

  // Add Extra Document modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [extraTitle, setExtraTitle] = useState('');
  const [extraCategory, setExtraCategory] = useState<PartnerDocument['category']>('OTHER');
  const [extraFile, setExtraFile] = useState<File | null>(null);

  // Hidden file input refs keyed by slotKey or extra docId
  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    const handleSync = () => setRefreshTick((t) => t + 1);
    window.addEventListener('bbl_partners_updated', handleSync);
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    window.addEventListener('bbl_local_storage_mutated', handleSync);
    return () => {
      window.removeEventListener('bbl_partners_updated', handleSync);
      window.removeEventListener('bbl_cloud_sync_updated', handleSync);
      window.removeEventListener('bbl_local_storage_mutated', handleSync);
    };
  }, []);

  const unified = useMemo(() => {
    return partnerService.getPartnerUnifiedDocuments(partner.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner.id, partner.photoUrl, partner.documents, refreshTick]);

  const readFileAsDataUrl = async (file: File): Promise<{ ok: boolean; dataUrl?: string; error?: string }> => {
    const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name);
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

    if (!isImg && !isPdf) {
      return {
        ok: false,
        error: isBn
          ? 'শুধুমাত্র ছবি বা পিডিএফ ফাইল আপলোড করা যাবে।'
          : 'Only image (JPG/PNG/WebP) or PDF files can be uploaded.',
      };
    }

    if (isPdf) {
      if (file.size > MAX_PDF_RAW_BYTES) {
        return {
          ok: false,
          error: isBn
            ? 'পিডিএফ ফাইলের সাইজ ৩২০ কিলোবাইটের কম হতে হবে। বড় হলে ছবি হিসেবে আপলোড করুন।'
            : 'PDF file size must be under 320 KB. Upload as an image if larger.',
        };
      }
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          if (result.startsWith('data:application/pdf') || result.startsWith('data:')) {
            resolve({ ok: true, dataUrl: result });
          } else {
            resolve({
              ok: false,
              error: isBn ? 'পিডিএফ ফাইল পড়া সম্ভব হয়নি।' : 'Unable to read PDF file.',
            });
          }
        };
        reader.onerror = () =>
          resolve({
            ok: false,
            error: isBn ? 'পিডিএফ ফাইল পড়া সম্ভব হয়নি।' : 'Unable to read PDF file.',
          });
        reader.readAsDataURL(file);
      });
    }

    const compressed = await compressImageFile(file, 800, 800, 0.65, 135_000);
    if (!compressed || !compressed.startsWith('data:image/')) {
      return {
        ok: false,
        error: isBn
          ? 'ছবি প্রক্রিয়াকরণ করা সম্ভব হয়নি। অন্য একটি ছবি চেষ্টা করুন।'
          : 'Unable to process image. Please try another image.',
      };
    }
    return { ok: true, dataUrl: compressed };
  };

  const handleSlotFileSelected = async (
    file: File | undefined,
    params: {
      key: string;
      slotKey?: PartnerDocumentSlotKey;
      existingDocId?: string;
      title: string;
      category: PartnerDocument['category'];
    }
  ) => {
    if (!file) return;
    setFeedback(null);
    setBusyKey(params.key);
    try {
      const parsed = await readFileAsDataUrl(file);
      if (!parsed.ok || !parsed.dataUrl) {
        setFeedback({
          type: 'error',
          text: parsed.error || (isBn ? 'ফাইল প্রসেস করা যায়নি।' : 'Failed to process file.'),
        });
        return;
      }

      const res = await partnerService.upsertPartnerDocumentSlot(partner.id, {
        slotKey: params.slotKey,
        existingDocId: params.existingDocId,
        title: params.title,
        category: params.category,
        fileUrl: parsed.dataUrl,
        uploadedBy: actorLabel || partner.partnerName || partner.id,
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          text: isBn ? res.message : 'Document saved and uploaded successfully.',
        });
        setRefreshTick((t) => t + 1);
        onUpdated?.();
      } else {
        setFeedback({
          type: 'error',
          text: isBn ? res.message : 'Failed to save document.',
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveDocument = async (params: {
    confirmKey: string;
    slotKey?: PartnerDocumentSlotKey;
    docId?: string;
    title: string;
  }) => {
    setFeedback(null);
    setBusyKey(params.confirmKey);
    try {
      const res = await partnerService.removePartnerDocumentSlot(partner.id, {
        slotKey: params.slotKey,
        docId: params.docId,
        title: params.title,
        actor: actorLabel || partner.partnerName || partner.id,
      });
      setConfirmRemoveKey(null);
      if (res.success) {
        setFeedback({
          type: 'success',
          text: isBn ? res.message : 'Document removed successfully.',
        });
        setRefreshTick((t) => t + 1);
        onUpdated?.();
      } else {
        setFeedback({
          type: 'error',
          text: isBn ? res.message : 'Failed to remove document.',
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddExtraDocumentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraTitle.trim() || !extraFile) {
      setFeedback({
        type: 'error',
        text: isBn
          ? 'ডকুমেন্টের নাম এবং ফাইল উভয়ই নির্বাচন করুন।'
          : 'Please enter both document title and select a file.',
      });
      return;
    }
    setBusyKey('ADD_EXTRA');
    setFeedback(null);
    try {
      const parsed = await readFileAsDataUrl(extraFile);
      if (!parsed.ok || !parsed.dataUrl) {
        setFeedback({
          type: 'error',
          text: parsed.error || (isBn ? 'ফাইল প্রসেস করা যায়নি।' : 'Failed to process file.'),
        });
        return;
      }
      const res = await partnerService.upsertPartnerDocumentSlot(partner.id, {
        title: extraTitle.trim(),
        category: extraCategory,
        fileUrl: parsed.dataUrl,
        uploadedBy: actorLabel || partner.partnerName || partner.id,
      });
      if (res.success) {
        setFeedback({
          type: 'success',
          text: isBn ? res.message : 'Additional document uploaded successfully.',
        });
        setShowAddModal(false);
        setExtraTitle('');
        setExtraCategory('OTHER');
        setExtraFile(null);
        setRefreshTick((t) => t + 1);
        onUpdated?.();
      } else {
        setFeedback({
          type: 'error',
          text: isBn ? res.message : 'Failed to upload document.',
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const completionPercent =
    unified.totalSlotsCount > 0
      ? Math.round((unified.uploadedSlotsCount / unified.totalSlotsCount) * 100)
      : 0;

  return (
    <div className={`bg-white rounded-3xl border border-slate-200 shadow-2xs ${isBn ? 'font-bengali' : ''} ${compact ? 'p-4 space-y-4' : 'p-4 sm:p-6 space-y-5'}`}>
      {/* Header & Checklist Progress */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-black text-sm sm:text-base text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-emerald-700" />
              <span>{isBn ? 'পার্টনারের কাগজপত্র ও নথি ব্যবস্থাপনা' : 'Partner Documents & KYC Records'}</span>
            </h4>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold tabular-nums">
              {isBn
                ? `${unified.uploadedSlotsCount} / ${unified.totalSlotsCount} স্ট্যান্ডার্ড নথি সংযুক্ত`
                : `${unified.uploadedSlotsCount} / ${unified.totalSlotsCount} Standard Docs Attached`}
            </span>
            {unified.extraDocs.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold tabular-nums">
                {isBn ? `+ ${unified.extraDocs.length}টি অতিরিক্ত নথি` : `+ ${unified.extraDocs.length} Extra Docs`}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {isBn
              ? 'কোনো কাগজ বাকি থাকলেও সমস্যা নেই — যেকোনো সময় আপলোড, দেখা, ডাউনলোড বা পরিবর্তন করা যাবে।'
              : 'Optional or missing items can be uploaded, viewed, downloaded, or replaced anytime.'}
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="w-full sm:w-auto px-3.5 py-2 bg-[#064e34] hover:bg-[#043b27] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? 'নতুন / অতিরিক্ত কাগজপত্র যোগ করুন' : 'Add New / Extra Document'}</span>
          </button>
        )}
      </div>

      {/* Checklist Progress Bar */}
      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-700">
            {isBn ? 'নথি সংযুক্তির অগ্রগতি' : 'Document Completion Progress'}
          </span>
          <span className="font-mono font-black text-emerald-700 tabular-nums">{completionPercent}%</span>
        </div>
        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 transition-all duration-300"
            style={{ width: `${completionPercent}%` }}
          />
        </div>
      </div>

      {/* Inline Feedback */}
      {feedback && (
        <div
          className={`p-3 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6 Standard KYC / Admission Checklist Slots */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {unified.slots.map((slot) => {
          const hasFile = Boolean(slot.fileUrl);
          const pdf = isPdfUrl(slot.fileUrl);
          const isBusy = busyKey === slot.slotKey;
          const isConfirmingRemove = confirmRemoveKey === slot.slotKey;
          const slotTitle = isBn ? slot.titleBn : slot.titleEn;
          const slotSubtitle = isBn ? slot.subtitleBn : slot.subtitleEn;

          return (
            <div
              key={slot.slotKey}
              className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                hasFile
                  ? 'bg-white border-emerald-200/90 shadow-2xs'
                  : 'bg-slate-50/70 border-dashed border-slate-300'
              }`}
            >
              <input
                ref={(el) => {
                  slotInputRefs.current[slot.slotKey] = el;
                }}
                type="file"
                accept={slot.accept}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleSlotFileSelected(file, {
                    key: slot.slotKey,
                    slotKey: slot.slotKey,
                    existingDocId: slot.docId,
                    title: slot.titleBn,
                    category: slot.category,
                  });
                }}
              />

              {/* Top Title + Status */}
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h5 className="font-extrabold text-xs sm:text-sm text-slate-900 leading-snug">
                    {slotTitle}
                  </h5>
                  {hasFile ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {isBn ? 'আপলোডকৃত' : 'Uploaded'}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                      {isBn ? 'আপলোড করা হয়নি' : 'Not Uploaded'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">{slotSubtitle}</p>
              </div>

              {/* Thumbnail / Upload Area */}
              {hasFile && slot.fileUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewDoc({
                      title: slotTitle,
                      subtitle: slot.uploadedAt
                        ? `${isBn ? 'আপলোড তারিখ' : 'Uploaded Date'}: ${slot.uploadedAt}`
                        : undefined,
                      url: slot.fileUrl!,
                    })
                  }
                  className="group relative h-32 w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  {pdf ? (
                    <div className="flex flex-col items-center gap-1.5 text-rose-700">
                      <FileText className="w-9 h-9" />
                      <span className="text-xs font-bold">
                        {isBn ? 'পিডিএফ নথি — দেখতে ক্লিক করুন' : 'PDF Document — Click to View'}
                      </span>
                    </div>
                  ) : (
                    <img
                      src={slot.fileUrl}
                      alt={slotTitle}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  )}
                  <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/25 transition-colors flex items-center justify-center">
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-lg bg-white/95 text-slate-900 text-[11px] font-bold flex items-center gap-1 shadow-sm">
                      <Eye className="w-3.5 h-3.5" />
                      {isBn ? 'বড় করে দেখুন' : 'View Full'}
                    </span>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={readOnly || isBusy}
                  onClick={() => slotInputRefs.current[slot.slotKey]?.click()}
                  className="h-32 w-full rounded-xl border border-dashed border-slate-300 bg-white/70 hover:bg-emerald-50/60 hover:border-emerald-400 transition-colors flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:text-emerald-800 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isBusy ? (
                    <RefreshCw className="w-6 h-6 animate-spin text-emerald-700" />
                  ) : (
                    <Upload className="w-6 h-6 text-slate-400" />
                  )}
                  <span className="text-xs font-bold">
                    {isBusy
                      ? isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'
                      : readOnly
                      ? isBn ? 'নথি সংযুক্ত নেই' : 'No Document Attached'
                      : isBn ? 'আপলোড করতে ক্লিক করুন' : 'Click to Upload'}
                  </span>
                </button>
              )}

              {/* Bottom Action Bar */}
              <div className="space-y-1.5">
                {hasFile && slot.fileUrl ? (
                  <>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({
                            title: slotTitle,
                            subtitle: slot.uploadedAt
                              ? `${isBn ? 'আপলোড তারিখ' : 'Uploaded Date'}: ${slot.uploadedAt}`
                              : undefined,
                            url: slot.fileUrl!,
                          })
                        }
                        className="py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isBn ? 'দেখুন' : 'View'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void triggerSafeDownload(
                            slot.fileUrl!,
                            `${partner.id}-${slot.slotKey.toLowerCase()}`
                          )
                        }
                        className="py-1.5 px-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
                      </button>
                    </div>

                    {!readOnly && (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => slotInputRefs.current[slot.slotKey]?.click()}
                          className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                          <span>
                            {isBusy
                              ? isBn ? 'আপলোড হচ্ছে...' : 'Uploading...'
                              : isBn ? 'পরিবর্তন করুন' : 'Replace'}
                          </span>
                        </button>

                        {isConfirmingRemove ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleRemoveDocument({
                                  confirmKey: slot.slotKey,
                                  slotKey: slot.slotKey,
                                  docId: slot.docId,
                                  title: slotTitle,
                                })
                              }
                              className="py-1.5 px-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                            >
                              {isBn ? 'মুছুন?' : 'Remove?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveKey(null)}
                              className="py-1.5 px-2 rounded-xl bg-slate-200 text-slate-700 cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveKey(slot.slotKey)}
                            title={isBn ? 'নথি সরান' : 'Remove Document'}
                            className="py-1.5 px-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  !readOnly && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => slotInputRefs.current[slot.slotKey]?.click()}
                      className="w-full py-2 px-3 rounded-xl bg-[#064e34] hover:bg-[#043b27] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {isBusy
                          ? isBn ? 'আপলোড হচ্ছে...' : 'Uploading...'
                          : isBn ? 'আপলোড করুন' : 'Upload'}
                      </span>
                    </button>
                  )
                )}
                {slot.slotKey === 'AGREEMENT' && (
                  <button
                    type="button"
                    onClick={() => setShowOfficialAgreementModal(true)}
                    className="w-full py-2 px-3 rounded-xl bg-[#14532d] hover:bg-[#0f3f22] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>
                      {isBn
                        ? 'অফিশিয়াল অঙ্গীকারনামা দেখুন ও প্রিন্ট'
                        : 'View & Print Official Agreement'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Extra / Additional Documents */}
      {unified.extraDocs.length > 0 && (
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <h5 className="font-extrabold text-xs sm:text-sm text-slate-900 flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-indigo-600" />
            <span>
              {isBn
                ? `অতিরিক্ত ও অন্যান্য সংযুক্ত নথিপত্র (${unified.extraDocs.length})`
                : `Extra & Additional Attached Documents (${unified.extraDocs.length})`}
            </span>
          </h5>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {unified.extraDocs.map((doc) => {
              const pdf = isPdfUrl(doc.fileUrl);
              const extraKey = `EXTRA-${doc.id}`;
              const isBusy = busyKey === extraKey;
              const isConfirming = confirmRemoveKey === extraKey;
              return (
                <div
                  key={doc.id}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2.5"
                >
                  <input
                    ref={(el) => {
                      slotInputRefs.current[extraKey] = el;
                    }}
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleSlotFileSelected(file, {
                        key: extraKey,
                        existingDocId: doc.id,
                        title: doc.title,
                        category: doc.category,
                      });
                    }}
                  />

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-bold mb-1">
                        {categoryLabels[doc.category] || (isBn ? 'অন্যান্য' : 'Other')}
                      </span>
                      <h6 className="font-bold text-xs text-slate-900 leading-snug">{doc.title}</h6>
                      {doc.uploadedAt && (
                        <p className="text-[10px] text-slate-500 font-mono mt-0.5">{doc.uploadedAt}</p>
                      )}
                    </div>
                    <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
                      {pdf ? (
                        <FileText className="w-6 h-6 text-rose-600" />
                      ) : (
                        <img src={doc.fileUrl} alt={doc.title} className="w-full h-full object-cover" />
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          title: doc.title,
                          subtitle: doc.uploadedAt
                            ? `${isBn ? 'আপলোড তারিখ' : 'Uploaded Date'}: ${doc.uploadedAt}`
                            : undefined,
                          url: doc.fileUrl,
                        })
                      }
                      className="flex-1 py-1.5 px-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isBn ? 'দেখুন' : 'View'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void triggerSafeDownload(doc.fileUrl, `${partner.id}-${doc.title}`)
                      }
                      className="flex-1 py-1.5 px-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
                    </button>
                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => slotInputRefs.current[extraKey]?.click()}
                          className="py-1.5 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                          <span>{isBn ? 'পরিবর্তন' : 'Replace'}</span>
                        </button>
                        {isConfirming ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleRemoveDocument({
                                confirmKey: extraKey,
                                docId: doc.id,
                                title: doc.title,
                              })
                            }
                            className="py-1.5 px-2 rounded-xl bg-rose-600 text-white cursor-pointer"
                          >
                            {isBn ? 'মুছুন?' : 'Remove?'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveKey(extraKey)}
                            className="py-1.5 px-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Lightbox Preview Modal */}
      {previewDoc && (
        <ModalPortal>
          <div className={`fixed inset-0 z-[110] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 ${isBn ? 'font-bengali' : ''}`}>
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh]">
              <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm truncate">{previewDoc.title}</h4>
                  {previewDoc.subtitle && (
                    <p className="text-[11px] text-slate-300 font-mono">{previewDoc.subtitle}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void triggerSafeDownload(previewDoc.url, `${partner.id}-${previewDoc.title}`)
                    }
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-3 sm:p-5 bg-slate-100 overflow-auto flex-1 flex items-center justify-center min-h-[260px]">
                {isPdfUrl(previewDoc.url) ? (
                  <iframe
                    src={previewDoc.url}
                    title={previewDoc.title}
                    className="w-full h-[70dvh] rounded-xl border border-slate-300 bg-white"
                  />
                ) : (
                  <img
                    src={previewDoc.url}
                    alt={previewDoc.title}
                    className="max-w-full max-h-[75dvh] rounded-xl shadow-md object-contain bg-white"
                  />
                )}
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Add Extra Document Modal */}
      {showAddModal && (
        <ModalPortal>
          <div className={`fixed inset-0 z-[105] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 ${isBn ? 'font-bengali' : ''}`}>
            <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="font-black text-sm sm:text-base text-slate-900 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-emerald-700" />
                  <span>{isBn ? 'অতিরিক্ত কাগজপত্র আপলোড' : 'Upload Additional Document'}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAddExtraDocumentSubmit} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'কাগজপত্রের নাম *' : 'Document Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={extraTitle}
                    onChange={(e) => setExtraTitle(e.target.value)}
                    placeholder={
                      isBn
                        ? 'যেমন: ব্যাংক চেকের পাতা / পাসপোর্ট কপি / অঙ্গীকারনামা'
                        : 'e.g., Bank Cheque Leaf / Passport Copy / Undertaking'
                    }
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'কাগজের ধরন' : 'Document Category'}
                  </label>
                  <select
                    value={extraCategory}
                    onChange={(e) => setExtraCategory(e.target.value as PartnerDocument['category'])}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    <option value="AGREEMENT">{isBn ? 'চুক্তিপত্র / এগ্রিমেন্ট' : 'Partnership Agreement'}</option>
                    <option value="NID">{isBn ? 'জাতীয় পরিচয়পত্র / পাসপোর্ট' : 'National ID / Passport'}</option>
                    <option value="BANK_DOC">{isBn ? 'ব্যাংক ডকুমেন্ট / চেক' : 'Bank Document / Cheque'}</option>
                    <option value="NOMINEE_DOC">{isBn ? 'নমিনি সংক্রান্ত নথি' : 'Nominee Related Document'}</option>
                    <option value="OTHER">{isBn ? 'অন্যান্য কাগজপত্র' : 'Other Documents'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isBn ? 'ছবি বা পিডিএফ ফাইল নির্বাচন করুন *' : 'Select Image or PDF File *'}
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    required
                    onChange={(e) => setExtraFile(e.target.files?.[0] || null)}
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:text-white file:text-xs file:font-bold cursor-pointer"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isBn
                      ? 'ছবি স্বয়ংক্রিয়ভাবে অপ্টিমাইজ হয়ে সংরক্ষিত হবে (পিডিএফ হলে ৩২০ কিলোবাইটের মধ্যে)।'
                      : 'Images are automatically optimized (PDF must be under 320 KB).'}
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === 'ADD_EXTRA'}
                    className="px-5 py-2 rounded-xl bg-[#064e34] hover:bg-[#043b27] disabled:opacity-50 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {busyKey === 'ADD_EXTRA'
                        ? isBn ? 'আপলোড হচ্ছে...' : 'Uploading...'
                        : isBn ? 'সংরক্ষণ ও আপলোড' : 'Save & Upload'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {showOfficialAgreementModal && (
        <PartnerAgreementPrintModal
          partner={partner}
          lang={lang}
          onClose={() => setShowOfficialAgreementModal(false)}
        />
      )}
    </div>
  );
};
