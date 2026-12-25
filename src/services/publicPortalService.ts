import {
  collection,
  doc,
  getDoc,
  getDocs,
  deleteDoc,
  orderBy,
  query,
  limit,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { auth, db, storage, handleFirestoreError, OperationType } from '../firebase';
import {
  LoanCalculatorPublicConfig,
  MembershipApplicationRecord,
  MembershipApplicationStatus,
  MembershipFormFieldsConfig,
  PublicPortalConfig,
  UploadedDocMeta,
} from '../types/publicPortal';
import { sanitizeSafeUrl } from '../utils/security';

export const PUBLIC_CONFIG_CACHE_KEY = 'bbl_public_portal_config_v1';
const CONFIG_COLLECTION = 'public_config';
const CONFIG_DOC_ID = 'portal';
const APPLICATIONS_COLLECTION = 'membership_applications';

export const DEFAULT_FORM_FIELDS_CONFIG: MembershipFormFieldsConfig = {
  fullNameEn: 'required',
  fatherName: 'required',
  motherName: 'required',
  dateOfBirth: 'required',
  nidNumber: 'required',
  occupation: 'required',
  education: 'optional',
  whatsappNumber: 'optional',
  email: 'optional',
  presentAddress: 'required',
  permanentAddress: 'required',
  village: 'required',
  postOffice: 'required',
  upazila: 'required',
  district: 'required',
  nomineeName: 'required',
  nomineeRelation: 'required',
  nomineeNid: 'required',
  nomineeMobile: 'required',
  nomineeAddress: 'required',
  nomineePhoto: 'optional',
  applicantPhoto: 'required',
  nidFrontImage: 'required',
  nidBackImage: 'required',
  nomineeNidImage: 'optional',
  reasonForJoining: 'required',
};

export const DEFAULT_LOAN_CALC_CONFIG: LoanCalculatorPublicConfig = {
  defaultInterestRate: 10,
  defaultInterestType: 'YEARLY',
  defaultDurationMonths: 12,
  minDurationMonths: 3,
  maxDurationMonths: 60,
  allowedMethods: ['FLAT', 'REDUCING'],
  defaultMethod: 'FLAT',
  additionalFeeType: 'FIXED',
  defaultAdditionalFee: 0,
};

export const DEFAULT_PUBLIC_PORTAL_CONFIG: PublicPortalConfig = {
  id: 'portal',
  englishName: 'BBL SOMITI',
  banglaName: 'বহুমুখী সমবায় সমিতি',
  taglineBn: 'সমৃদ্ধ, নিরাপদ, সমৃদ্ধ ভবিষ্যৎ',
  taglineEn: 'A Prosperous, Secure and Brighter Future',
  logoUrl: '', // Empty shows clean placeholder unless admin uploads a logo
  youtubeUrl: '',
  facebookUrl: '',
  imoUrl: '',
  membershipFee: 100,
  formConfig: DEFAULT_FORM_FIELDS_CONFIG,
  loanCalcConfig: DEFAULT_LOAN_CALC_CONFIG,
};

function clamp(str: unknown, maxLen: number): string {
  return String(str ?? '').trim().slice(0, maxLen);
}

function normalizeSocialUrl(raw: unknown): string {
  const s = clamp(raw, 300);
  if (!s) return '';
  // Reject placeholder generic root URLs so unconfigured links stay hidden
  if (/^https?:\/\/(www\.)?(facebook\.com|youtube\.com|imo\.im)\/?$/i.test(s)) {
    return '';
  }
  if (/^(https?:\/\/|tel:|mailto:)/i.test(s)) {
    return sanitizeSafeUrl(s, '');
  }
  // Allow bare IMO phone number or link
  if (/^\+?\d{6,15}$/.test(s.replace(/[\s-]/g, ''))) {
    return s.replace(/[^\d+]/g, '');
  }
  return sanitizeSafeUrl(s, '');
}

export function getCachedPublicPortalConfig(): PublicPortalConfig {
  try {
    const raw = localStorage.getItem(PUBLIC_CONFIG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_PUBLIC_PORTAL_CONFIG,
          ...parsed,
          id: 'portal',
          formConfig: {
            ...DEFAULT_FORM_FIELDS_CONFIG,
            ...(parsed.formConfig || {}),
          },
          loanCalcConfig: {
            ...DEFAULT_LOAN_CALC_CONFIG,
            ...(parsed.loanCalcConfig || {}),
            allowedMethods:
              Array.isArray(parsed.loanCalcConfig?.allowedMethods) &&
              parsed.loanCalcConfig.allowedMethods.length > 0
                ? parsed.loanCalcConfig.allowedMethods
                : ['FLAT', 'REDUCING'],
          },
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PUBLIC_PORTAL_CONFIG;
}

export function saveCachedPublicPortalConfig(config: PublicPortalConfig): void {
  try {
    localStorage.setItem(PUBLIC_CONFIG_CACHE_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent('bbl_public_config_updated', { detail: config }));
  } catch {
    // ignore storage errors
  }
}

export async function fetchPublicPortalConfig(): Promise<PublicPortalConfig> {
  const cached = getCachedPublicPortalConfig();
  try {
    const ref = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);
    const snap = await Promise.race([
      getDoc(ref),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('public_config_timeout')), 8000)
      ),
    ]);
    if (snap.exists()) {
      const data = snap.data() || {};
      const merged: PublicPortalConfig = {
        id: 'portal',
        englishName: clamp(data.englishName, 120) || DEFAULT_PUBLIC_PORTAL_CONFIG.englishName,
        banglaName: clamp(data.banglaName, 120) || DEFAULT_PUBLIC_PORTAL_CONFIG.banglaName,
        taglineBn: clamp(data.taglineBn, 200) || DEFAULT_PUBLIC_PORTAL_CONFIG.taglineBn,
        taglineEn: clamp(data.taglineEn, 200) || DEFAULT_PUBLIC_PORTAL_CONFIG.taglineEn,
        logoUrl: typeof data.logoUrl === 'string' ? data.logoUrl : '',
        youtubeUrl: normalizeSocialUrl(data.youtubeUrl),
        facebookUrl: normalizeSocialUrl(data.facebookUrl),
        imoUrl: normalizeSocialUrl(data.imoUrl),
        membershipFee:
          typeof data.membershipFee === 'number' && Number.isFinite(data.membershipFee) && data.membershipFee >= 0
            ? data.membershipFee
            : DEFAULT_PUBLIC_PORTAL_CONFIG.membershipFee,
        formConfig: {
          ...DEFAULT_FORM_FIELDS_CONFIG,
          ...(data.formConfig || {}),
        },
        loanCalcConfig: {
          ...DEFAULT_LOAN_CALC_CONFIG,
          ...(data.loanCalcConfig || {}),
          allowedMethods:
            Array.isArray(data.loanCalcConfig?.allowedMethods) &&
            data.loanCalcConfig.allowedMethods.length > 0
              ? data.loanCalcConfig.allowedMethods.filter((m: any) => m === 'FLAT' || m === 'REDUCING')
              : ['FLAT', 'REDUCING'],
        },
        updatedBy: clamp(data.updatedBy, 120),
      };
      saveCachedPublicPortalConfig(merged);
      return merged;
    }
  } catch {
    // Offline, timeout, or rules not yet deployed — safely fall back to cached config
  }
  return cached;
}

export async function savePublicPortalConfig(config: PublicPortalConfig): Promise<{ ok: boolean; error?: string }> {
  const cleanLogo =
    typeof config.logoUrl === 'string' && config.logoUrl.length <= 400000
      ? config.logoUrl.trim()
      : '';

  const normalized: PublicPortalConfig = {
    id: 'portal',
    englishName: clamp(config.englishName, 120) || DEFAULT_PUBLIC_PORTAL_CONFIG.englishName,
    banglaName: clamp(config.banglaName, 120) || DEFAULT_PUBLIC_PORTAL_CONFIG.banglaName,
    taglineBn: clamp(config.taglineBn, 200) || DEFAULT_PUBLIC_PORTAL_CONFIG.taglineBn,
    taglineEn: clamp(config.taglineEn, 200) || DEFAULT_PUBLIC_PORTAL_CONFIG.taglineEn,
    logoUrl: cleanLogo,
    youtubeUrl: normalizeSocialUrl(config.youtubeUrl),
    facebookUrl: normalizeSocialUrl(config.facebookUrl),
    imoUrl: normalizeSocialUrl(config.imoUrl),
    membershipFee: Math.max(0, Number(config.membershipFee) || 0),
    formConfig: {
      ...DEFAULT_FORM_FIELDS_CONFIG,
      ...(config.formConfig || {}),
    },
    loanCalcConfig: {
      defaultInterestRate: Math.max(0, Math.min(100, Number(config.loanCalcConfig?.defaultInterestRate) || 0)),
      defaultInterestType: config.loanCalcConfig?.defaultInterestType === 'MONTHLY' ? 'MONTHLY' : 'YEARLY',
      defaultDurationMonths: Math.max(1, Math.min(240, Math.round(Number(config.loanCalcConfig?.defaultDurationMonths) || 12))),
      minDurationMonths: Math.max(1, Math.min(120, Math.round(Number(config.loanCalcConfig?.minDurationMonths) || 3))),
      maxDurationMonths: Math.max(1, Math.min(240, Math.round(Number(config.loanCalcConfig?.maxDurationMonths) || 60))),
      allowedMethods:
        Array.isArray(config.loanCalcConfig?.allowedMethods) && config.loanCalcConfig.allowedMethods.length > 0
          ? Array.from(new Set(config.loanCalcConfig.allowedMethods.filter((m) => m === 'FLAT' || m === 'REDUCING')))
          : ['FLAT', 'REDUCING'],
      defaultMethod: config.loanCalcConfig?.defaultMethod === 'REDUCING' ? 'REDUCING' : 'FLAT',
      additionalFeeType: config.loanCalcConfig?.additionalFeeType === 'PERCENT' ? 'PERCENT' : 'FIXED',
      defaultAdditionalFee: Math.max(0, Number(config.loanCalcConfig?.defaultAdditionalFee) || 0),
    },
    updatedBy: clamp(auth.currentUser?.email || auth.currentUser?.uid || 'admin', 120),
  };

  saveCachedPublicPortalConfig(normalized);

  if (!auth.currentUser) {
    return { ok: true };
  }

  try {
    const docRef = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);
    const existsSnap = await getDoc(docRef);
    if (existsSnap.exists()) {
      await updateDoc(docRef, {
        englishName: normalized.englishName,
        banglaName: normalized.banglaName,
        taglineBn: normalized.taglineBn,
        taglineEn: normalized.taglineEn,
        logoUrl: normalized.logoUrl,
        youtubeUrl: normalized.youtubeUrl,
        facebookUrl: normalized.facebookUrl,
        imoUrl: normalized.imoUrl,
        membershipFee: normalized.membershipFee,
        formConfig: normalized.formConfig,
        loanCalcConfig: normalized.loanCalcConfig,
        updatedBy: normalized.updatedBy,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        id: CONFIG_DOC_ID,
        englishName: normalized.englishName,
        banglaName: normalized.banglaName,
        taglineBn: normalized.taglineBn,
        taglineEn: normalized.taglineEn,
        logoUrl: normalized.logoUrl,
        youtubeUrl: normalized.youtubeUrl,
        facebookUrl: normalized.facebookUrl,
        imoUrl: normalized.imoUrl,
        membershipFee: normalized.membershipFee,
        formConfig: normalized.formConfig,
        loanCalcConfig: normalized.loanCalcConfig,
        updatedBy: normalized.updatedBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { ok: true };
  } catch (err: any) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`);
    } catch {
      return {
        ok: false,
        error: err?.message || 'Failed to save public portal settings to Firestore.',
      };
    }
  }
}

export async function uploadBrandingLogoToStorage(file: File): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    const safeExt = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `branding/logo_${Date.now()}.${safeExt}`;
    const ref = storageRef(storage, path);
    await uploadBytes(ref, file, { contentType: file.type });
    return await getDownloadURL(ref);
  } catch {
    return null;
  }
}

export function generateApplicationId(): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const suffix = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .slice(0, 6);
  return `BBL-APP-${ymd}-${suffix}`;
}

async function uploadApplicationDocFile(
  appId: string,
  slot: string,
  file: File | null
): Promise<UploadedDocMeta> {
  if (!file) {
    return {
      storagePath: '',
      fileName: '',
      contentType: '',
      sizeBytes: 0,
      uploadStatus: 'NOT_PROVIDED',
    };
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${APPLICATIONS_COLLECTION}/${appId}/${slot}_${Date.now()}.${ext}`;
  try {
    const fileRef = storageRef(storage, path);
    await uploadBytes(fileRef, file, {
      contentType: file.type || 'image/jpeg',
      customMetadata: { applicationId: appId, slot },
    });
    return {
      storagePath: path,
      fileName: clamp(file.name, 120),
      contentType: clamp(file.type || 'image/jpeg', 60),
      sizeBytes: file.size,
      uploadStatus: 'UPLOADED',
    };
  } catch (err: any) {
    return {
      storagePath: '',
      fileName: clamp(file.name, 120),
      contentType: clamp(file.type || 'image/jpeg', 60),
      sizeBytes: file.size,
      uploadStatus: 'FAILED',
      errorNote: clamp(err?.code || err?.message || 'STORAGE_UPLOAD_FAILED', 120),
    };
  }
}

export interface SubmitApplicationInput {
  personal: MembershipApplicationRecord['personal'];
  address: MembershipApplicationRecord['address'];
  nominee: MembershipApplicationRecord['nominee'];
  files: {
    applicantPhoto: File | null;
    nidFrontImage: File | null;
    nidBackImage: File | null;
    nomineePhoto: File | null;
    nomineeNidImage: File | null;
  };
  declaration: MembershipApplicationRecord['declaration'];
}

export async function submitMembershipApplication(
  input: SubmitApplicationInput
): Promise<{
  ok: boolean;
  applicationId?: string;
  docUploadWarnings?: string[];
  error?: string;
}> {
  const appId = generateApplicationId();
  const docUploadWarnings: string[] = [];

  try {
    const [applicantPhoto, nidFrontImage, nidBackImage, nomineePhoto, nomineeNidImage] =
      await Promise.all([
        uploadApplicationDocFile(appId, 'applicant_photo', input.files.applicantPhoto),
        uploadApplicationDocFile(appId, 'nid_front', input.files.nidFrontImage),
        uploadApplicationDocFile(appId, 'nid_back', input.files.nidBackImage),
        uploadApplicationDocFile(appId, 'nominee_photo', input.files.nomineePhoto),
        uploadApplicationDocFile(appId, 'nominee_nid', input.files.nomineeNidImage),
      ]);

    const entries: Array<[string, UploadedDocMeta]> = [
      ['Applicant Photo', applicantPhoto],
      ['NID Front', nidFrontImage],
      ['NID Back', nidBackImage],
      ['Nominee Photo', nomineePhoto],
      ['Nominee NID', nomineeNidImage],
    ];
    for (const [label, meta] of entries) {
      if (meta.uploadStatus === 'FAILED') {
        docUploadWarnings.push(label);
      }
    }

    const payload = {
      id: appId,
      status: 'PENDING' as const,
      applicantNameBn: clamp(input.personal.fullNameBn, 120),
      applicantNameEn: clamp(input.personal.fullNameEn, 120),
      mobileNumber: clamp(input.personal.mobileNumber, 30),
      nidNumber: clamp(input.personal.nidNumber, 40),
      personal: {
        fullNameBn: clamp(input.personal.fullNameBn, 120),
        fullNameEn: clamp(input.personal.fullNameEn, 120),
        fatherName: clamp(input.personal.fatherName, 120),
        motherName: clamp(input.personal.motherName, 120),
        dateOfBirth: clamp(input.personal.dateOfBirth, 30),
        nidNumber: clamp(input.personal.nidNumber, 40),
        occupation: clamp(input.personal.occupation, 100),
        education: clamp(input.personal.education, 100),
        mobileNumber: clamp(input.personal.mobileNumber, 30),
        whatsappNumber: clamp(input.personal.whatsappNumber, 30),
        email: clamp(input.personal.email, 160),
      },
      address: {
        presentAddress: clamp(input.address.presentAddress, 300),
        permanentAddress: clamp(input.address.permanentAddress, 300),
        village: clamp(input.address.village, 120),
        postOffice: clamp(input.address.postOffice, 120),
        upazila: clamp(input.address.upazila, 120),
        district: clamp(input.address.district, 120),
      },
      nominee: {
        fullName: clamp(input.nominee.fullName, 120),
        relationship: clamp(input.nominee.relationship, 80),
        nidNumber: clamp(input.nominee.nidNumber, 40),
        mobileNumber: clamp(input.nominee.mobileNumber, 30),
        address: clamp(input.nominee.address, 300),
      },
      documents: {
        applicantPhoto,
        nidFrontImage,
        nidBackImage,
        nomineePhoto,
        nomineeNidImage,
      },
      declaration: {
        reasonForJoining: clamp(input.declaration.reasonForJoining, 600),
        membershipFee: Math.max(0, Number(input.declaration.membershipFee) || 0),
        rulesAgreed: Boolean(input.declaration.rulesAgreed),
        accuracyDeclared: Boolean(input.declaration.accuracyDeclared),
      },
      reviewNote: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, APPLICATIONS_COLLECTION, appId), payload);

    return { ok: true, applicationId: appId, docUploadWarnings };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.code || err?.message || 'APPLICATION_SUBMIT_FAILED',
    };
  }
}

export async function listMembershipApplications(maxItems = 100): Promise<{
  ok: boolean;
  items: MembershipApplicationRecord[];
  error?: string;
}> {
  if (!auth.currentUser) {
    return { ok: false, items: [], error: 'ADMIN_AUTH_REQUIRED' };
  }
  try {
    const q = query(
      collection(db, APPLICATIONS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(Math.min(maxItems, 200))
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as MembershipApplicationRecord[];
    return { ok: true, items };
  } catch (err: any) {
    return {
      ok: false,
      items: [],
      error: err?.code || err?.message || 'LOAD_APPLICATIONS_FAILED',
    };
  }
}

export async function updateMembershipApplicationStatus(
  appId: string,
  status: MembershipApplicationStatus,
  reviewNote: string
): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser) {
    return { ok: false, error: 'ADMIN_AUTH_REQUIRED' };
  }
  try {
    await updateDoc(doc(db, APPLICATIONS_COLLECTION, appId), {
      status,
      reviewNote: clamp(reviewNote, 500),
      reviewedBy: clamp(auth.currentUser.email || auth.currentUser.uid, 120),
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.code || err?.message || 'UPDATE_FAILED' };
  }
}

export async function resolveApplicationDocumentUrl(storagePath: string): Promise<string | null> {
  if (!storagePath || !auth.currentUser) return null;
  try {
    return await getDownloadURL(storageRef(storage, storagePath));
  } catch {
    return null;
  }
}

export async function deleteMembershipApplication(app: MembershipApplicationRecord): Promise<{ ok: boolean; error?: string }> {
  if (!auth.currentUser) return { ok: false, error: 'ADMIN_AUTH_REQUIRED' };
  try {
    // Delete associated private storage objects (best effort)
    const paths = [
      app.documents?.applicantPhoto?.storagePath,
      app.documents?.nidFrontImage?.storagePath,
      app.documents?.nidBackImage?.storagePath,
      app.documents?.nomineePhoto?.storagePath,
      app.documents?.nomineeNidImage?.storagePath,
    ].filter(Boolean) as string[];
    await Promise.allSettled(paths.map((p) => deleteObject(storageRef(storage, p))));
    await deleteDoc(doc(db, APPLICATIONS_COLLECTION, app.id));
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.code || err?.message || 'DELETE_FAILED' };
  }
}
