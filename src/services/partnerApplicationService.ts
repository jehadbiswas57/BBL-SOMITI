import {
  PartnerApplicationRecord,
  PartnerApplicationStatus,
  PartnerNominee,
  PartnerDocumentItem,
  PartnerStatusTransition,
} from '../types/partnerApplication';
import { partnerService, PartnerRecord, DEFAULT_PARTNER_PERMISSIONS } from './partnerService';
import { partnerFinancialService } from './partnerFinancialService';
import { memberService, hashPassword } from './memberService';
import { PaymentMethod, OfficialReceipt } from '../types/member';
import { TransactionRecord } from '../types/dashboard';

import { idbGetAllApplications, idbSaveAllApplications, idbClearAllApplications } from '../utils/partnerApplicationDb';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { cloudSyncService } from './cloudSyncService';
import { broadcastNotificationEvent } from '../utils/notificationSound';

const STORAGE_APPLICATIONS = 'bbl_partner_applications_v1';
const STORAGE_APP_COUNTER = 'bbl_partner_app_counter_v1';
const STORAGE_OTP_STORE = 'bbl_partner_otp_verification_v1';

// Creates a lightweight copy for localStorage by trimming any oversized base64 data strings
function sanitizeForLocalStorage(apps: PartnerApplicationRecord[]): PartnerApplicationRecord[] {
  return apps.map((app) => {
    const cleanPhoto = app.photoUrl && app.photoUrl.length > 30000 ? app.photoUrl.slice(0, 100) + '...' : app.photoUrl;
    const cleanNidFront = app.nidFrontUrl && app.nidFrontUrl.length > 30000 ? app.nidFrontUrl.slice(0, 100) + '...' : app.nidFrontUrl;
    const cleanNidBack = app.nidBackUrl && app.nidBackUrl.length > 30000 ? app.nidBackUrl.slice(0, 100) + '...' : app.nidBackUrl;
    const cleanSig = app.applicantSignatureUrl && app.applicantSignatureUrl.length > 30000 ? app.applicantSignatureUrl.slice(0, 100) + '...' : app.applicantSignatureUrl;

    const cleanNominees = app.nominees?.map((n) => ({
      ...n,
      photoUrl: n.photoUrl && n.photoUrl.length > 30000 ? n.photoUrl.slice(0, 100) + '...' : n.photoUrl,
      nidFrontUrl: n.nidFrontUrl && n.nidFrontUrl.length > 30000 ? n.nidFrontUrl.slice(0, 100) + '...' : n.nidFrontUrl,
      nidBackUrl: n.nidBackUrl && n.nidBackUrl.length > 30000 ? n.nidBackUrl.slice(0, 100) + '...' : n.nidBackUrl,
    }));

    return {
      ...app,
      photoUrl: cleanPhoto,
      nidFrontUrl: cleanNidFront,
      nidBackUrl: cleanNidBack,
      applicantSignatureUrl: cleanSig,
      nominees: cleanNominees,
    };
  });
}

class PartnerApplicationRepository {
  private applications: PartnerApplicationRecord[] = [];

  constructor() {
    this.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.load(true);
      });
    }
  }

  private load(fromCloudSync = false) {
    try {
      const data = localStorage.getItem(STORAGE_APPLICATIONS);
      this.applications = data ? JSON.parse(data) : [];
    } catch {
      this.applications = [];
    }

    // Hydrate full image fields from IndexedDB asynchronously; NEVER resurrect deleted apps after cloud sync
    if (typeof window !== 'undefined') {
      const allowMissingIdbRestore =
        !fromCloudSync &&
        !localStorage.getItem('bbl_cloud_admin_uid_hint_v1') &&
        localStorage.getItem('bbl_active_view') !== 'PARTNER_PORTAL' &&
        localStorage.getItem('bbl_active_view') !== 'MEMBER_PORTAL';
      idbGetAllApplications()
        .then((idbApps) => {
          if (idbApps && idbApps.length > 0) {
            const map = new Map<string, PartnerApplicationRecord>();
            for (const app of this.applications) {
              map.set(app.id, app);
            }
            for (const idbApp of idbApps) {
              const existing = map.get(idbApp.id);
              if (!existing) {
                if (allowMissingIdbRestore && this.applications.length === 0) {
                  map.set(idbApp.id, idbApp);
                }
              } else {
                // Restore complete image data if localStorage had trimmed placeholders
                if (idbApp.photoUrl && existing.photoUrl?.includes('...')) existing.photoUrl = idbApp.photoUrl;
                if (idbApp.nidFrontUrl && existing.nidFrontUrl?.includes('...')) existing.nidFrontUrl = idbApp.nidFrontUrl;
                if (idbApp.nidBackUrl && existing.nidBackUrl?.includes('...')) existing.nidBackUrl = idbApp.nidBackUrl;
                if (idbApp.applicantSignatureUrl && existing.applicantSignatureUrl?.includes('...')) existing.applicantSignatureUrl = idbApp.applicantSignatureUrl;
                if (idbApp.nominees && existing.nominees) {
                  existing.nominees = idbApp.nominees;
                }
              }
            }
            this.applications = Array.from(map.values());
            if (!allowMissingIdbRestore) {
              idbSaveAllApplications(this.applications).catch(() => {});
            }
            try {
              window.dispatchEvent(new CustomEvent('bbl_partner_applications_updated'));
            } catch {}
          }
        })
        .catch(() => {});
    }
  }

  private save(skipEmit = false) {
    // 1. Always persist full data to IndexedDB (safe from 5MB quota limit)
    idbSaveAllApplications(this.applications).catch(() => {});

    // 2. Persist to localStorage with multi-tiered quota protection
    try {
      localStorage.setItem(STORAGE_APPLICATIONS, JSON.stringify(this.applications));
    } catch {
      // Tier 1: QuotaExceededError - sanitize large base64 strings
      try {
        const sanitized = sanitizeForLocalStorage(this.applications);
        localStorage.setItem(STORAGE_APPLICATIONS, JSON.stringify(sanitized));
      } catch {
        // Tier 2: Extreme quota pressure - store 20 most recent sanitized records
        try {
          const minimal = sanitizeForLocalStorage(this.applications.slice(0, 20));
          localStorage.setItem(STORAGE_APPLICATIONS, JSON.stringify(minimal));
        } catch {
          // Tier 3: Silently pass, full data remains safely stored in-memory and IndexedDB
        }
      }
    }
    if (!skipEmit) {
      emitLocalStorageMutation(STORAGE_APPLICATIONS);
    }
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('bbl_partner_applications_updated'));
      } catch {}
    }
  }

  // Generate unique Application ID (e.g. APP-PTR-2026-1001)
  public generateNextApplicationId(): string {
    let nextNum = 1001;
    try {
      const savedCounter = localStorage.getItem(STORAGE_APP_COUNTER);
      if (savedCounter) {
        nextNum = parseInt(savedCounter, 10) + 1;
      } else {
        // Calculate from existing applications
        for (const app of this.applications) {
          const match = app.id.match(/APP-PTR-\d+-(\d+)/);
          if (match) {
            const n = parseInt(match[1], 10);
            if (n >= nextNum) nextNum = n + 1;
          }
        }
      }
      localStorage.setItem(STORAGE_APP_COUNTER, String(nextNum));
    } catch {}
    return `APP-PTR-2026-${nextNum}`;
  }

  // All applications
  public getAllApplications(): PartnerApplicationRecord[] {
    return [...this.applications];
  }

  public persistApplications(skipEmit = false): void {
    this.save(skipEmit);
  }

  public clearAllApplications(): void {
    this.applications = [];
    try {
      localStorage.removeItem(STORAGE_APPLICATIONS);
      localStorage.removeItem(STORAGE_APP_COUNTER);
      localStorage.removeItem(STORAGE_OTP_STORE);
    } catch {}
    idbClearAllApplications().catch(() => {});
  }

  public getApplicationById(id: string): PartnerApplicationRecord | undefined {
    return this.applications.find((a) => a.id.toUpperCase() === id.trim().toUpperCase());
  }

  public getApplicationByPartnerId(partnerId: string): PartnerApplicationRecord | undefined {
    return this.applications.find((a) => a.partnerId?.toUpperCase() === partnerId.trim().toUpperCase());
  }

  // Find existing partner or active application matching NID for recovery UI
  public findExistingByNid(
    nid: string,
    excludeAppId?: string
  ):
    | { type: 'PARTNER'; partner: PartnerRecord }
    | { type: 'APPLICATION'; application: PartnerApplicationRecord }
    | null {
    const cleanNid = nid.trim();
    if (!cleanNid) return null;

    const existingPartner = partnerService.getAllPartners().find((p) => p.nid?.trim() === cleanNid);
    if (existingPartner) {
      return { type: 'PARTNER', partner: existingPartner };
    }

    const existingApp = this.applications.find(
      (a) =>
        a.id !== excludeAppId &&
        a.nid?.trim() === cleanNid &&
        a.status !== 'REJECTED' &&
        a.status !== 'WITHDRAWN' &&
        a.status !== 'EXPIRED'
    );
    if (existingApp) {
      return { type: 'APPLICATION', application: existingApp };
    }

    return null;
  }

  // Duplicate NID Detection
  public checkNidDuplicate(nid: string, excludeAppId?: string): { isDuplicate: boolean; message?: string } {
    const match = this.findExistingByNid(nid, excludeAppId);
    if (!match) return { isDuplicate: false };

    if (match.type === 'PARTNER') {
      return {
        isDuplicate: true,
        message: `এই জাতীয় পরিচয়পত্র (NID: ${nid.trim()}) নম্বরটি ইতিমধ্যে নিবন্ধিত অংশীদার "${match.partner.partnerName}" (${match.partner.id})-এর সাথে সংরক্ষিত রয়েছে।`,
      };
    }

    return {
      isDuplicate: true,
      message: `এই জাতীয় পরিচয়পত্র (NID: ${nid.trim()}) দিয়ে আবেদন #${match.application.id} (${match.application.fullNameBn}) ইতিমধ্যে জমা বা প্রক্রিয়াধীন রয়েছে।`,
    };
  }

  // OTP Verification Simulation & Storage
  public sendOtp(mobileNumber: string): { success: boolean; message: string; otpCode?: string } {
    const clean = mobileNumber.trim();
    if (!clean || clean.length < 11) {
      return { success: false, message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।' };
    }

    // Generate cryptographically random 6-digit OTP
    let code = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      code = String(100000 + (arr[0] % 900000));
    } else {
      code = Math.floor(100000 + Math.random() * 900000).toString();
    }
    try {
      const store = {
        mobile: clean,
        code,
        attempts: 0,
        expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes
      };
      localStorage.setItem(`${STORAGE_OTP_STORE}_${clean}`, JSON.stringify(store));
    } catch {}

    return {
      success: true,
      message: `${clean} নম্বরে ৬-সংখ্যার যাচাইকরণ কোড (OTP) পাঠানো হয়েছে।`,
      otpCode: code,
    };
  }

  public verifyOtp(mobileNumber: string, inputCode: string): { success: boolean; message: string } {
    const clean = mobileNumber.trim();
    try {
      const raw = localStorage.getItem(`${STORAGE_OTP_STORE}_${clean}`);
      if (!raw) {
        return { success: false, message: 'কোনো সক্রিয় ওটিপি পাওয়া যায়নি। পুনরায় ওটিপি পাঠান।' };
      }

      const store = JSON.parse(raw);
      if (Date.now() > store.expiresAt) {
        localStorage.removeItem(`${STORAGE_OTP_STORE}_${clean}`);
        return { success: false, message: 'ওটিপির মেয়াদ শেষ হয়েছে। নতুন ওটিপি গ্রহণ করুন।' };
      }

      if ((store.attempts || 0) >= 5) {
        localStorage.removeItem(`${STORAGE_OTP_STORE}_${clean}`);
        return { success: false, message: 'অতিরিক্ত ভুল চেষ্টার কারণে ওটিপি বাতিল করা হয়েছে। নতুন ওটিপি পাঠান।' };
      }

      if (store.code === inputCode.trim()) {
        localStorage.removeItem(`${STORAGE_OTP_STORE}_${clean}`);
        return { success: true, message: 'মোবাইল নম্বর সফলভাবে যাচাইকৃত হয়েছে।' };
      }

      store.attempts = (store.attempts || 0) + 1;
      localStorage.setItem(`${STORAGE_OTP_STORE}_${clean}`, JSON.stringify(store));
      return { success: false, message: `ভুল ওটিপি কোড। আর ${5 - store.attempts} বার চেষ্টা বাকি।` };
    } catch {
      return { success: false, message: 'ওটিপি যাচাইকরণের সময় ত্রুটি ঘটেছে।' };
    }
  }

  // Save Draft (New or Existing)
  public saveDraft(data: Partial<PartnerApplicationRecord>, actor: string): PartnerApplicationRecord {
    const now = new Date().toISOString();
    let app: PartnerApplicationRecord;

    if (data.id && this.getApplicationById(data.id)) {
      app = this.getApplicationById(data.id)!;
      Object.assign(app, data);
      app.updatedAt = now;
      if (!app.status || app.status === 'DRAFT') {
        app.status = 'DRAFT';
      }
    } else {
      const newId = data.id || this.generateNextApplicationId();
      app = {
        id: newId,
        createdAt: now,
        updatedAt: now,
        status: 'DRAFT',
        // Step 1: Personal
        fullNameBn: data.fullNameBn || '',
        fullNameEn: data.fullNameEn || '',
        fatherName: data.fatherName || '',
        motherName: data.motherName || '',
        dob: data.dob || '1995-01-01',
        age: data.age || 30,
        gender: data.gender || 'পুরুষ',
        maritalStatus: data.maritalStatus || 'বিবাহিত',
        nationality: data.nationality || 'বাংলাদেশী',
        bloodGroup: data.bloodGroup || 'O+',
        occupation: data.occupation || '',
        primaryMobile: data.primaryMobile || '',
        isMobileVerified: !!data.isMobileVerified,
        altMobile: data.altMobile || '',
        email: data.email || '',
        photoUrl: data.photoUrl || '',

        // Step 2: Address
        currentCountry: data.currentCountry || 'বাংলাদেশ',
        currentDivision: data.currentDivision || 'ঢাকা',
        currentDistrict: data.currentDistrict || 'ঢাকা',
        currentUpazila: data.currentUpazila || '',
        currentUnionCity: data.currentUnionCity || '',
        currentVillageArea: data.currentVillageArea || '',
        currentHouseRoad: data.currentHouseRoad || '',
        currentPostOffice: data.currentPostOffice || '',
        currentPostCode: data.currentPostCode || '',
        currentAddress: data.currentAddress || '',
        isPermanentSameAsCurrent: data.isPermanentSameAsCurrent !== false,
        permCountry: data.permCountry || 'বাংলাদেশ',
        permDivision: data.permDivision || 'ঢাকা',
        permDistrict: data.permDistrict || 'ঢাকা',
        permUpazila: data.permUpazila || '',
        permUnionCity: data.permUnionCity || '',
        permVillageArea: data.permVillageArea || '',
        permHouseRoad: data.permHouseRoad || '',
        permPostOffice: data.permPostOffice || '',
        permPostCode: data.permPostCode || '',
        permanentAddress: data.permanentAddress || '',

        // Step 3: Identity & Documents
        nid: data.nid || '',
        nidFrontUrl: data.nidFrontUrl || '',
        nidBackUrl: data.nidBackUrl || '',
        passportNumber: data.passportNumber || '',
        passportDocUrl: data.passportDocUrl || '',
        applicantSignatureUrl: data.applicantSignatureUrl || '',
        additionalDocTitle: data.additionalDocTitle || '',
        additionalDocUrl: data.additionalDocUrl || '',

        // Step 4: Family
        fatherOccupation: data.fatherOccupation || '',
        motherOccupation: data.motherOccupation || '',
        spouseName: data.spouseName || '',
        spouseMobile: data.spouseMobile || '',
        childrenCount: data.childrenCount || 0,
        familyAdditionalInfo: data.familyAdditionalInfo || '',

        // Step 5: Nominees
        nominees: data.nominees && data.nominees.length > 0 ? data.nominees : [
          {
            id: `NOM-${Date.now()}`,
            fullName: '',
            fullNameEn: '',
            dob: '1998-01-01',
            age: 28,
            relation: 'স্ত্রী',
            mobile: '',
            address: '',
            nidNumber: '',
            sharePercentage: 100,
            isMinor: false,
          },
        ],

        // Step 6: Emergency Contact
        emergencyContactName: data.emergencyContactName || '',
        emergencyContactRelation: data.emergencyContactRelation || '',
        emergencyContactMobile: data.emergencyContactMobile || '',
        emergencyContactAltMobile: data.emergencyContactAltMobile || '',
        emergencyContactAddress: data.emergencyContactAddress || '',
        emergencyContactIsFamily: data.emergencyContactIsFamily !== false,

        // Step 7: Professional Info
        companyName: data.companyName || '',
        companyDesignation: data.companyDesignation || '',
        companyAddress: data.companyAddress || '',
        monthlyIncome: data.monthlyIncome || 0,
        sourceOfIncome: data.sourceOfIncome || '',
        businessName: data.businessName || '',
        businessCategory: data.businessCategory || '',
        businessAddress: data.businessAddress || '',
        professionalDocUrl: data.professionalDocUrl || '',
        isForeignEmployment: !!data.isForeignEmployment,
        foreignCountry: data.foreignCountry || '',

        // Step 8: Partnership Details & Declarations
        category: data.category || 'GENERAL_PARTNER',
        partnershipPurpose: data.partnershipPurpose || '',
        proposedResponsibilities: data.proposedResponsibilities || '',
        proposedSharePercent: Number(data.proposedSharePercent || 0),
        rulesAgreed: !!data.rulesAgreed,
        financialTermsAgreed: !!data.financialTermsAgreed,
        privacyConsentAgreed: !!data.privacyConsentAgreed,
        declarationAccepted: !!data.declarationAccepted,
        declarationDate: data.declarationDate || now.split('T')[0],
        submittedByPartnerId: data.submittedByPartnerId,
        submittedByPartnerName: data.submittedByPartnerName,
        submittedByRole: data.submittedByRole || (data.submittedByPartnerId ? 'PARTNER' : 'APPLICANT'),

        // Step 9 & 10: Verification & Submission
        documents: data.documents || [],
        partnerLoginCreated: false,
        depositedCapital: 0,
        outstandingCommitment: 0,
        statusHistory: [
          {
            id: `TR-${Date.now()}-1`,
            fromStatus: 'DRAFT',
            toStatus: 'DRAFT',
            timestamp: now,
            actor,
            actorRole: 'APPLICANT',
            remarks: 'খসড়া আবেদন সংরক্ষণ করা হয়েছে',
          },
        ],
      };
      this.applications.unshift(app);
    }

    this.save();
    return app;
  }

  // Submit Formal Application (Starts as PENDING or RESUBMITTED)
  public submitApplication(id: string, actor: string): { success: boolean; message: string; application?: PartnerApplicationRecord } {
    const app = this.getApplicationById(id);
    if (!app) return { success: false, message: 'আবেদনপত্র পাওয়া যায়নি।' };

    // Required fields check
    if (!app.fullNameBn.trim() || !app.primaryMobile.trim() || !app.nid.trim()) {
      return { success: false, message: 'আবেদনকারীর নাম (বাংলা), মোবাইল নম্বর এবং জাতীয় পরিচয়পত্র নম্বর আবশ্যক।' };
    }

    // Duplicate check
    const dupCheck = this.checkNidDuplicate(app.nid, app.id);
    if (dupCheck.isDuplicate) {
      return { success: false, message: dupCheck.message || 'ডুপ্লিকেট NID সনাক্ত হয়েছে।' };
    }

    // Terms validation
    if (!app.declarationAccepted) {
      return { success: false, message: 'সমিতির শর্তাবলী ও অঙ্গীকারপত্রে সম্মতি প্রদান আবশ্যক।' };
    }

    const now = new Date().toISOString();
    const prevStatus = app.status;
    const targetStatus: PartnerApplicationStatus = prevStatus === 'CORRECTION_REQUIRED' ? 'RESUBMITTED' : 'PENDING';
    app.status = targetStatus;
    app.submissionTimestamp = now;
    app.updatedAt = now;

    app.statusHistory.unshift({
      id: `TR-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      fromStatus: prevStatus,
      toStatus: targetStatus,
      timestamp: now,
      actor,
      actorRole: app.submittedByPartnerId ? 'PARTNER' : 'APPLICANT',
      remarks:
        targetStatus === 'RESUBMITTED'
          ? 'সংশোধিত আবেদন পুনরায় দাখিল করা হয়েছে'
          : app.submittedByPartnerName
          ? `অংশীদার (${app.submittedByPartnerName}) কর্তৃক নতুন পার্টনার ভর্তির আবেদন দাখিল করা হয়েছে`
          : 'চূড়ান্তভাবে অংশীদারিত্ব আবেদন দাখিল করা হয়েছে',
    });

    this.save();
    broadcastNotificationEvent({
      id: app.id,
      kind: 'PARTNER_REQUEST',
      title: `নতুন পার্টনার ভর্তি আবেদন: ${app.fullNameBn}${app.submittedByPartnerName ? ` (অনুরোধকারী: ${app.submittedByPartnerName})` : ''}`,
      message: `মোবাইল: ${app.primaryMobile} — যাচাই ও অনুমোদনের জন্য অপেক্ষমান।`,
      audience: 'STAFF',
      priority: 'HIGH',
    });
    return {
      success: true,
      message: targetStatus === 'RESUBMITTED'
        ? 'সংশোধিত আবেদনপত্র সফলভাবে পুনরায় দাখিল করা হয়েছে।'
        : 'অংশীদারিত্ব আবেদন সফলভাবে দাখিল হয়েছে। আবেদন আইডি: ' + app.id,
      application: app,
    };
  }

  // State Transition with Strict Workflow Control
  public transitionStatus(params: {
    applicationId: string;
    newStatus: PartnerApplicationStatus;
    actor: string;
    actorRole: string;
    reason?: string;
    remarks?: string;
    fieldsToCorrect?: string[];
  }): { success: boolean; message: string; application?: PartnerApplicationRecord } {
    const app = this.getApplicationById(params.applicationId);
    if (!app) return { success: false, message: 'আবেদনপত্র পাওয়া যায়নি।' };

    const prevStatus = app.status;
    const now = new Date().toISOString();

    app.status = params.newStatus;
    app.updatedAt = now;

    if (params.remarks) {
      app.adminRemarks = params.remarks;
    }
    if (params.newStatus === 'CORRECTION_REQUIRED') {
      if (params.reason) app.correctionNotes = params.reason;
      if (params.fieldsToCorrect) app.correctionRequestedFields = params.fieldsToCorrect;
    }

    app.statusHistory.unshift({
      id: `TR-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      fromStatus: prevStatus,
      toStatus: params.newStatus,
      timestamp: now,
      actor: params.actor,
      actorRole: params.actorRole,
      reason: params.reason,
      remarks: params.remarks,
    });

    this.save();
    return {
      success: true,
      message: `আবেদনের স্ট্যাটাস "${prevStatus}" থেকে "${params.newStatus}"-এ সফলভাবে পরিবর্তিত হয়েছে।`,
      application: app,
    };
  }

  // Document Verification Toggle
  public verifyDocument(
    applicationId: string,
    docId: string,
    verified: boolean,
    actor: string,
    note?: string
  ): { success: boolean; message: string } {
    const app = this.getApplicationById(applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    const doc = app.documents.find((d) => d.id === docId);
    if (!doc) return { success: false, message: 'ডকুমেন্ট পাওয়া যায়নি।' };

    doc.verified = verified;
    doc.verifiedBy = actor;
    doc.verificationNote = note;
    app.updatedAt = new Date().toISOString();

    this.save();
    return {
      success: true,
      message: `ডকুমেন্ট "${doc.title}" ${verified ? 'সফলভাবে যাচাইকৃত' : 'অননুমোদিত'} হিসেবে চিহ্নিত হয়েছে।`,
    };
  }

  // Recommend Terms (ADMIN / EXAMINER)
  public setRecommendedTerms(
    applicationId: string,
    recommendedInvestment: number,
    recommendedSharePercent: number,
    actor: string,
    remarks?: string
  ): { success: boolean; message: string } {
    const app = this.getApplicationById(applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    app.recommendedInvestment = recommendedInvestment;
    app.recommendedSharePercent = recommendedSharePercent;
    app.verifiedBy = actor;
    app.verifiedAt = new Date().toISOString();
    if (remarks) app.adminRemarks = remarks;
    app.updatedAt = new Date().toISOString();

    this.save();
    return { success: true, message: 'সুপারিশকৃত বিনিয়োগ শর্তাবলী সফলভাবে সংরক্ষিত হয়েছে।' };
  }

  // SUPER ADMIN FINAL APPROVAL & PARTNER PROVISIONING
  public async superAdminFinalApproval(params: {
    applicationId: string;
    approvedTotalInvestment: number;
    approvedInitialDeposit: number;
    approvedSharePercent: number;
    actor: string;
    superAdminNotes?: string;
    customLoginUserId?: string;
    customPassword?: string;
    preferredPlainPassword?: string;
    forcePasswordChange?: boolean;
    designation?: string;
    joinedDate?: string;
  }): Promise<{
    success: boolean;
    message: string;
    partnerId?: string;
    loginUserId?: string;
    initialPassword?: string;
    application?: PartnerApplicationRecord;
  }> {
    const app = this.getApplicationById(params.applicationId);
    if (!app) return { success: false, message: 'আবেদন পাওয়া যায়নি।' };

    if (app.status === 'ACTIVE' || app.status === 'APPROVED' || app.partnerId) {
      return {
        success: false,
        message: `এই আবেদন থেকে ইতিমধ্যে অংশীদার অ্যাকাউন্ট (${app.partnerId || 'বিদ্যমান'}) তৈরি করা হয়েছে। একই আবেদন থেকে একাধিক Partner Account তৈরি করা যাবে না।`,
      };
    }

    // Duplicate check
    const dup = this.checkNidDuplicate(app.nid, app.id);
    if (dup.isDuplicate) {
      return { success: false, message: dup.message || 'ডুপ্লিকেট অংশীদার বিদ্যমান।' };
    }

    const now = new Date().toISOString();
    const dateOnly = now.split('T')[0];

    // 1. Atomic Partner ID Generation (BBL1001, BBL1002...)
    const newPartnerId = partnerService.generateNextPartnerId();
    const newPartnerCode = partnerService.generateNextPartnerCode();

    // 2. Resolve Login User ID (Honoring Admin Custom -> Applicant Preferred -> Auto Generated)
    let loginUser = `ptr_${newPartnerId.toLowerCase()}`;
    if (params.customLoginUserId?.trim()) {
      const cleanCustom = params.customLoginUserId.trim();
      if (partnerService.isLoginUserIdAvailable(cleanCustom, app.id)) {
        loginUser = cleanCustom;
      }
    } else if (app.preferredLoginUserId?.trim()) {
      const cleanPref = app.preferredLoginUserId.trim();
      if (partnerService.isLoginUserIdAvailable(cleanPref, app.id)) {
        loginUser = cleanPref;
      }
    }

    // 3. Resolve Password & Hash (Admin Custom -> Applicant Preferred -> Auto Generated)
    let initialPlainPass = `bbl@${newPartnerId.toLowerCase()}`;
    let cloudPlainPass = '';
    let passHash = '';
    let forcePassChange = true;

    if (params.customPassword?.trim()) {
      initialPlainPass = params.customPassword.trim();
      cloudPlainPass = initialPlainPass;
      passHash = await hashPassword(initialPlainPass);
      forcePassChange = params.forcePasswordChange ?? true;
    } else if (app.preferredPasswordHash) {
      passHash = app.preferredPasswordHash;
      if (params.preferredPlainPassword?.trim()) {
        cloudPlainPass = params.preferredPlainPassword.trim();
        initialPlainPass = cloudPlainPass;
      } else {
        initialPlainPass = '*** (আবেদনকারীর প্রদত্ত পাসওয়ার্ড) ***';
      }
      forcePassChange = params.forcePasswordChange ?? false;
    } else {
      cloudPlainPass = initialPlainPass;
      passHash = await hashPassword(initialPlainPass);
      forcePassChange = params.forcePasswordChange ?? true;
    }

    // 4. Set Approved Figures (Proposed are NEVER auto-credited into cash/equity)
    app.partnerId = newPartnerId;
    app.approvedTotalInvestment = params.approvedTotalInvestment;
    app.approvedInitialDeposit = params.approvedInitialDeposit;
    app.approvedSharePercent = params.approvedSharePercent;
    app.approvedBy = params.actor;
    app.approvedAt = now;
    app.superAdminNotes = params.superAdminNotes;
    app.status = 'ACTIVE';
    app.agreementGenerated = true;
    app.agreementGeneratedAt = now;
    app.partnerLoginCreated = true;
    app.partnerLoginUserId = loginUser;
    app.partnerInitialPassword = initialPlainPass;
    app.depositedCapital = 0; // ZERO until verified payment is posted!
    app.outstandingCommitment = params.approvedTotalInvestment;
    app.updatedAt = now;

    // 5. Status History Entry
    app.statusHistory.unshift({
      id: `TR-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      fromStatus: app.status,
      toStatus: 'ACTIVE',
      timestamp: now,
      actor: params.actor,
      actorRole: 'SUPER_ADMIN',
      remarks: `সমিতির পরিচালনা পর্ষদ কর্তৃক চূড়ান্ত অনুমোদন ও অংশীদার আইডি ${newPartnerId} প্রদান সম্পন্ন। অনুমোদিত শেয়ার: ${params.approvedSharePercent}%, মূলধন প্রতিশ্রুতি: ৳ ${params.approvedTotalInvestment.toLocaleString()}।`,
    });

    // 6. Create Official Partner Record in partnerService
    const primaryNominee = app.nominees[0];
    const newPartnerRecord: PartnerRecord = {
      id: newPartnerId,
      partnerCode: newPartnerCode,
      partnerName: app.fullNameBn,
      partnerNameEn: app.fullNameEn,
      designation: params.designation || app.category || 'সাধারণ অংশীদার',
      fatherName: app.fatherName,
      motherName: app.motherName,
      nid: app.nid,
      mobileNumber: app.primaryMobile,
      email: app.email || '',
      linkedGoogleEmail:
        app.email && !app.email.toLowerCase().endsWith('@somiti.org')
          ? app.email.trim().toLowerCase()
          : '',
      address: app.currentAddress,
      photoUrl: app.photoUrl,
      nominee: primaryNominee?.fullName || '',
      nomineeRelation: primaryNominee?.relation || '',
      nomineePhone: primaryNominee?.mobile || '',
      nomineeNid: primaryNominee?.nidNumber || '',
      status: 'ACTIVE',
      joinedDate: params.joinedDate || dateOnly,
      initialInvestmentAmount: 0, // Starts at 0 until verified deposit
      sharePercent: 0, // Dynamically calculated automatically from net deposited capital
      agreedProfitSharePercent: 0,
      equityCapital: 0, // No fake capital
      totalAdditionalInvestment: 0,
      totalCapitalReturned: 0,
      totalProfitEarned: 0,
      totalProfitWithdrawn: 0,
      currentProfitBalance: 0,
      lossShareTerms: 'মূলধন অনুপাতে স্বয়ংক্রিয়ভাবে নির্ধারিত লভ্যাংশ ও লোকসান বণ্টন নীতি',
      loginUserId: loginUser,
      passwordHash: passHash,
      hasLoginAccount: true,
      forcePasswordChange: forcePassChange,
      bankName: app.bankName,
      accountNumber: app.accountNumber,
      bankBranch: app.bankBranch,
      routingNumber: app.routingNumber,
      bkashNumber: app.mfsProvider === 'BKASH' ? app.mfsNumber : undefined,
      nagadNumber: app.mfsProvider === 'NAGAD' ? app.mfsNumber : undefined,
      documents: [
        ...(app.nidFrontUrl
          ? [{
              id: `DOC-NIDF-${newPartnerId}`,
              slotKey: 'NID_FRONT' as const,
              title: 'জাতীয় পরিচয়পত্র (সামনের অংশ)',
              category: 'NID' as const,
              fileUrl: app.nidFrontUrl,
              uploadedAt: dateOnly,
              uploadedBy: params.actor,
            }]
          : []),
        ...(app.nidBackUrl
          ? [{
              id: `DOC-NIDB-${newPartnerId}`,
              slotKey: 'NID_BACK' as const,
              title: 'জাতীয় পরিচয়পত্র (পেছনের অংশ)',
              category: 'NID' as const,
              fileUrl: app.nidBackUrl,
              uploadedAt: dateOnly,
              uploadedBy: params.actor,
            }]
          : []),
        ...(primaryNominee?.photoUrl
          ? [{
              id: `DOC-NOMP-${newPartnerId}`,
              slotKey: 'NOMINEE_PHOTO' as const,
              title: 'নমিনীর ছবি',
              category: 'NOMINEE_DOC' as const,
              fileUrl: primaryNominee.photoUrl,
              uploadedAt: dateOnly,
              uploadedBy: params.actor,
            }]
          : []),
        ...((primaryNominee?.nidFrontUrl || primaryNominee?.nidBackUrl)
          ? [{
              id: `DOC-NOMN-${newPartnerId}`,
              slotKey: 'NOMINEE_NID' as const,
              title: 'নমিনীর জাতীয় পরিচয়পত্র',
              category: 'NOMINEE_DOC' as const,
              fileUrl: primaryNominee.nidFrontUrl || primaryNominee.nidBackUrl || '',
              uploadedAt: dateOnly,
              uploadedBy: params.actor,
            }]
          : []),
        ...app.documents.map((d) => ({
          id: d.id,
          slotKey: d.category === 'AGREEMENT_SIGNED' ? ('AGREEMENT' as const) : undefined,
          title: d.title,
          category:
            d.category === 'AGREEMENT_SIGNED'
              ? ('AGREEMENT' as const)
              : d.category === 'APPLICANT_NID_FRONT' || d.category === 'APPLICANT_NID_BACK' || d.category === 'PASSPORT'
              ? ('NID' as const)
              : d.category === 'NOMINEE_PHOTO' || d.category === 'NOMINEE_NID'
              ? ('NOMINEE_DOC' as const)
              : ('OTHER' as const),
          fileUrl: d.fileUrl,
          uploadedAt: d.uploadedAt,
          uploadedBy: params.actor,
        })),
      ],
      initialDepositAmount: params.approvedInitialDeposit || 10000,
      initialDepositStatus: 'DUE',
      monthlyDepositAmount: 2500,
      monthlyDeposits: {},
      agentFloatBalance: 0,
      permissions: { ...DEFAULT_PARTNER_PERMISSIONS },
      profileAuditLogs: [
        {
          id: `LOG-INIT-${Date.now()}`,
          timestamp: now,
          adminId: params.actor,
          field: 'account_created',
          oldValue: 'N/A',
          newValue: `Approved via App ${app.id} with ID ${newPartnerId}`,
          reason: 'Initial Partner Account Creation from Approved Application',
        },
      ],
    };

    if (cloudPlainPass) {
      try {
        const prov = await cloudSyncService.provisionPartnerPortalCredentials(newPartnerRecord, cloudPlainPass);
        newPartnerRecord.portalAuthEmail = prov.portalAuthEmail;
        if (prov.cloudSynced && prov.portalUid) {
          newPartnerRecord.portalUid = prov.portalUid;
        }
      } catch {
        // Non-blocking fallback if offline
      }
    }

    const { findMatchingExistingPartner } = await import('../utils/partnerIdentityHelper');
    const existingDup = findMatchingExistingPartner(partnerService.getAllPartners(), newPartnerRecord);
    if (existingDup) {
      return {
        success: false,
        message: `এই আবেদনকারীর নামে বা মোবাইল/NID নম্বরে ইতিমধ্যেই পার্টনার একাউন্ট (${existingDup.id} - ${existingDup.partnerName}) বিদ্যমান রয়েছে।`,
      };
    }

    partnerService.savePartner(newPartnerRecord);
    this.save();
    void cloudSyncService.flushDirtyDomainsNow();

    return {
      success: true,
      message: `সাফল্যের সাথে অংশীদার ${app.fullNameBn}-কে চূড়ান্ত অনুমোদন প্রদান এবং একাউন্ট (${newPartnerId}) সক্রিয় করা হয়েছে।`,
      partnerId: newPartnerId,
      loginUserId: loginUser,
      initialPassword: initialPlainPass,
      application: app,
    };
  }

  // Post Actual Investment Deposit (REQUEST -> APPROVAL -> POSTING -> RECEIPT)
  public postInvestmentDeposit(params: {
    applicationId?: string;
    partnerId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    transactionReference?: string;
    paymentEvidenceUrl?: string;
    purpose?: string;
    depositDate?: string;
    actor: string;
  }): {
    success: boolean;
    message: string;
    receipt?: OfficialReceipt;
    transaction?: TransactionRecord;
  } {
    const partner = partnerService.getPartnerById(params.partnerId);
    if (!partner) return { success: false, message: 'অংশীদার পাওয়া যায়নি।' };

    if (params.amount <= 0) return { success: false, message: 'টাকার পরিমাণ ০ টাকার বেশি হতে হবে।' };

    // Record verified deposit through cascading allocation
    const allocRes = partnerFinancialService.allocateAndRecordDeposit({
      partnerId: partner.id,
      amount: params.amount,
      paymentMethod: params.paymentMethod,
      transactionReference: params.transactionReference || `INV-DEP-${Date.now().toString().slice(-4)}`,
      purpose: params.purpose || 'অংশীদারিত্ব অনুমোদিত মূলধন জমা',
      actor: params.actor,
      depositDate: params.depositDate,
    });

    if (allocRes.success) {
      // Sync outstanding commitment in application if present
      const app = this.applications.find((a) => a.partnerId === partner.id);
      if (app) {
        app.depositedCapital += params.amount;
        app.outstandingCommitment = Math.max(0, (app.approvedTotalInvestment || 0) - app.depositedCapital);
        this.save();
      }
    }

    return {
      success: allocRes.success,
      message: allocRes.message,
      receipt: allocRes.receipt,
      transaction: allocRes.transaction,
    };
  }
}

export const partnerApplicationService = new PartnerApplicationRepository();
