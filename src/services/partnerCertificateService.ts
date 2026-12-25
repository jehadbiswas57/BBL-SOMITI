import QRCode from 'qrcode';
import { partnerService } from './partnerService';
import { PartnerRecord } from '../types/partner';
import {
  PartnerCertificateRecord,
  PartnerCertificateCustomSettings,
  CertificateGenerationParams,
  CertificateVerificationResult,
  CertificateAuditLog,
} from '../types/partnerCertificate';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';

const STORAGE_KEY = 'bbl_partner_certificates_v2';
const AUDIT_STORAGE_KEY = 'bbl_partner_cert_audit_v2';
const GLOBAL_CERT_SETTINGS_KEY = 'bbl_partner_cert_global_settings_v1';

export type GlobalCertificateTemplateSettings = Omit<
  PartnerCertificateCustomSettings,
  | 'partnerName'
  | 'partnerNameEn'
  | 'fatherName'
  | 'address'
  | 'partnerId'
  | 'partnerStatusTitle'
  | 'admissionDate'
  | 'issueDate'
  | 'certificateNumber'
  | 'photoUrl'
> & {
  somitiAddress: string;
  updatedAt?: string;
  updatedBy?: string;
};

export const DEFAULT_GLOBAL_CERT_SETTINGS: GlobalCertificateTemplateSettings = {
  somitiNameBn: 'বিবিএল বহুমুখী সমবায় সমিতি',
  somitiNameEn: 'BBL Multipurpose Cooperative Society',
  somitiAddress: 'পাংশা, রাজবাড়ী',
  sloganBn: 'সততা • সেবা • একতা • প্রগতি',
  sloganEn: 'Honesty • Service • Unity • Progress',
  regNumber: 'সম/রাজ-০০৮১/২০২৪',
  certificateTitleBn: 'অংশীদারিত্ব সদস্যপদ সনদপত্র',
  certificateTitleEn: 'PARTNER CERTIFICATE',
  declarationTextBn:
    'এই মর্মে প্রত্যয়ন ও স্বীকৃতি প্রদান করা যাইতেছে যে, নিম্নোক্ত ব্যক্তি অত্র বিবিএল বহুমুখী সমবায় সমিতি (পাংশা, রাজবাড়ী)-এর একজন সম্মানিত, সক্রিয় ও নিবন্ধিত অংশীদার (VIP Partner)। তিনি সমবায় আইন, বিধিমালা ও সমিতির সংবিধি মোতাবেক যৌথ বাণিজ্যিক প্রকল্পে প্রাতিষ্ঠানিক অংশীদারিত্ব লাভ করিয়াছেন:',
  declarationTextEn:
    'This is to certify that the individual named above is an active, verified, and bona fide Partner of BBL Multipurpose Cooperative Society (BBL SOMITI), Pangsha, Rajbari. Conferred with all rights, privileges, and institutional responsibilities pursuant to cooperative governance.',
  logoUrl: '',
  themeColor: 'NAVY_GOLD',
  watermarkEnabled: true,
  watermarkText: 'BBL SOMITI',
  watermarkOpacity: 0.045,
  showChairmanSignature: true,
  chairmanName: 'মো: হারুনুর রশিদ',
  chairmanTitle: 'সভাপতি (Chairman)',
  chairmanSignatureUrl: '',
  showMdSignature: true,
  mdName: 'মো: জাহাঙ্গীর আলম',
  mdTitle: 'ব্যবস্থাপনা পরিচালক (Managing Director)',
  mdSignatureUrl: '',
  showOfficialSeal: true,
  sealText: 'OFFICIAL SEAL • BBL SOMITI',
};

class PartnerCertificateService {
  private certificates: PartnerCertificateRecord[] = [];
  private auditLogs: CertificateAuditLog[] = [];

  constructor() {
    this.loadCertificates();
    this.loadAuditLogs();
    this.autoInitializeForActivePartners();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.loadCertificates();
        this.loadAuditLogs();
      });
    }
  }

  public getGlobalCertificateSettings(): GlobalCertificateTemplateSettings {
    try {
      const raw = localStorage.getItem(GLOBAL_CERT_SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_GLOBAL_CERT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {}
    return { ...DEFAULT_GLOBAL_CERT_SETTINGS };
  }

  public updateGlobalCertificateSettings(
    updates: Partial<GlobalCertificateTemplateSettings>,
    actor: string
  ): { success: boolean; message: string; settings: GlobalCertificateTemplateSettings } {
    const next: GlobalCertificateTemplateSettings = {
      ...this.getGlobalCertificateSettings(),
      ...updates,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    try {
      localStorage.setItem(GLOBAL_CERT_SETTINGS_KEY, JSON.stringify(next));
      emitLocalStorageMutation(GLOBAL_CERT_SETTINGS_KEY);
    } catch {}
    return {
      success: true,
      message: 'পার্টনার সনদপত্রের ডিফল্ট টেমপ্লেট সফলভাবে হালনাগাদ হয়েছে।',
      settings: next,
    };
  }

  public resetGlobalCertificateSettings(actor: string): {
    success: boolean;
    message: string;
    settings: GlobalCertificateTemplateSettings;
  } {
    const next: GlobalCertificateTemplateSettings = {
      ...DEFAULT_GLOBAL_CERT_SETTINGS,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };
    try {
      localStorage.setItem(GLOBAL_CERT_SETTINGS_KEY, JSON.stringify(next));
      emitLocalStorageMutation(GLOBAL_CERT_SETTINGS_KEY);
    } catch {}
    return {
      success: true,
      message: 'সনদপত্রের টেমপ্লেট ডিফল্ট অবস্থায় রিসেট করা হয়েছে।',
      settings: next,
    };
  }

  private loadCertificates(): void {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        this.certificates = JSON.parse(data);
      } else {
        this.certificates = [];
      }
    } catch (e) {
      console.error('Error loading partner certificates:', e);
      this.certificates = [];
    }
  }

  private saveCertificates(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.certificates));
      emitLocalStorageMutation(STORAGE_KEY);
    } catch (e) {
      console.error('Error saving partner certificates:', e);
    }
  }

  private loadAuditLogs(): void {
    try {
      const data = localStorage.getItem(AUDIT_STORAGE_KEY);
      if (data) {
        this.auditLogs = JSON.parse(data);
      } else {
        this.auditLogs = [];
      }
    } catch (e) {
      console.error('Error loading certificate audit logs:', e);
      this.auditLogs = [];
    }
  }

  private saveAuditLogs(): void {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(this.auditLogs));
      emitLocalStorageMutation(AUDIT_STORAGE_KEY);
    } catch (e) {
      console.error('Error saving certificate audit logs:', e);
    }
  }

  // Generates next unique Certificate Number: BBL-PC-YYYY-XXXX
  public generateNextCertificateNumber(): string {
    const year = new Date().getFullYear();
    const existingForYear = this.certificates.filter((c) =>
      c.certificateNumber.startsWith(`BBL-PC-${year}`)
    );
    const nextSeq = existingForYear.length + 1;
    return `BBL-PC-${year}-${String(nextSeq).padStart(4, '0')}`;
  }

  // Auto initialize certificate for active partners on first load if none exists
  private async autoInitializeForActivePartners(): Promise<void> {
    try {
      const activePartners = partnerService.getAllPartners().filter((p) => p.status === 'ACTIVE');
      for (const partner of activePartners) {
        const existing = this.certificates.find((c) => c.partnerId === partner.id);
        if (!existing) {
          await this.generateCertificate({
            partnerId: partner.id,
            actor: 'সিস্টেম ইনিশিয়ালাইজার (System)',
            customIssueDate: partner.joinedDate || '2026-06-01',
          });
        }
      }
    } catch (e) {
      console.error('Auto initialize certificates failed:', e);
    }
  }

  // Get all certificates
  public getAllCertificates(): PartnerCertificateRecord[] {
    this.loadCertificates();
    return [...this.certificates].sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }

  // Get active certificate for a specific partner
  public getCertificateByPartnerId(partnerId: string): PartnerCertificateRecord | null {
    this.loadCertificates();
    const list = this.certificates.filter((c) => c.partnerId === partnerId);
    if (list.length === 0) return null;
    // Return latest valid certificate or latest record
    const valid = list.find((c) => c.status === 'VALID');
    return valid || list[list.length - 1];
  }

  // Get certificate by unique number
  public getCertificateByNumber(certificateNumber: string): PartnerCertificateRecord | null {
    this.loadCertificates();
    const trimmed = (certificateNumber || '').trim().toUpperCase();
    return this.certificates.find((c) => c.certificateNumber.toUpperCase() === trimmed) || null;
  }

  // Generate QR Code data URL asynchronously
  private async generateQRCode(url: string): Promise<string> {
    try {
      return await QRCode.toDataURL(url, {
        errorCorrectionLevel: 'H',
        margin: 1,
        width: 256,
        color: {
          dark: '#0f2942',
          light: '#ffffff',
        },
      });
    } catch (e) {
      console.error('Failed to generate QR code:', e);
      return '';
    }
  }

  // Generate a new Certificate for an APPROVED and ACTIVE partner
  public async generateCertificate(
    params: CertificateGenerationParams
  ): Promise<{ success: boolean; message: string; certificate?: PartnerCertificateRecord }> {
    const partner = partnerService.getPartnerById(params.partnerId);

    if (!partner) {
      return { success: false, message: 'অংশীদার রেকর্ড খুঁজে পাওয়া যায়নি।' };
    }

    // Strict Rule 3: Only Approved and Active Partners can receive a Certificate
    if (partner.status !== 'ACTIVE') {
      return {
        success: false,
        message: `শুধুমাত্র অনুমোদিত ও সক্রিয় অংশীদারদের সনদ ইস্যু করা যাবে। এই অংশীদারের বর্তমান অবস্থা: "${partner.status}"।`,
      };
    }

    // Check if partner already has a VALID certificate
    const existing = this.certificates.find(
      (c) => c.partnerId === partner.id && c.status === 'VALID'
    );
    if (existing) {
      return {
        success: true,
        message: 'অংশীদারের ইতিমধ্যে একটি সক্রিয় সনদপত্র রয়েছে।',
        certificate: existing,
      };
    }

    const certNumber = this.generateNextCertificateNumber();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://bblsomiti.org';
    const qrVerificationUrl = `${origin}/?verify_cert=${certNumber}`;
    const qrCodeDataUrl = await this.generateQRCode(qrVerificationUrl);

    const issueDate = params.customIssueDate || new Date().toISOString().split('T')[0];
    const admissionDate = partner.joinedDate || '2026-06-01';

    const auditLog: CertificateAuditLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      action: 'GENERATED',
      actor: params.actor || 'সমিতি পরিচালনা পর্ষদ',
      timestamp: new Date().toISOString(),
      details: `অংশীদার ${partner.partnerName} (${partner.id})-এর জন্য নতুন সনদপত্র ইস্যু করা হয়েছে।`,
    };

    const newCert: PartnerCertificateRecord = {
      id: `CERT-${partner.id}-V1`,
      certificateNumber: certNumber,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerNameEn: partner.partnerNameEn || partner.partnerName,
      fatherName: partner.fatherName || 'তথ্য সংরক্ষিত',
      motherName: partner.motherName || 'তথ্য সংরক্ষিত',
      address: partner.address || 'পাংশা, রাজবাড়ী, বাংলাদেশ',
      mobileNumber: partner.mobileNumber,
      nid: partner.nid || 'যাচাইকৃত',
      photoUrl: partner.photoUrl || '',
      admissionDate,
      issueDate,
      status: 'VALID',
      version: 1,
      issuedBy: params.actor || 'সমিতি পরিচালনা পর্ষদ',
      qrVerificationUrl,
      qrCodeDataUrl,
      auditLogs: [auditLog],
    };

    this.certificates.push(newCert);
    this.saveCertificates();

    this.auditLogs.unshift(auditLog);
    this.saveAuditLogs();

    return {
      success: true,
      message: `অংশীদার ${partner.partnerName}-এর পার্টনার সনদপত্র সফলভাবে ইস্যু করা হয়েছে (সনদ নং: ${certNumber})।`,
      certificate: newCert,
    };
  }

  // Re-issue Certificate (e.g. after profile update, reprinting with new version)
  public async reissueCertificate(
    partnerId: string,
    actor: string,
    reason: string = 'তথ্য হালনাগাদ বা সনদ পুনঃইস্যু'
  ): Promise<{ success: boolean; message: string; certificate?: PartnerCertificateRecord }> {
    const partner = partnerService.getPartnerById(partnerId);
    if (!partner || partner.status !== 'ACTIVE') {
      return { success: false, message: 'সক্রিয় অংশীদার ছাড়া সনদ পুনঃইস্যু করা সম্ভব নয়।' };
    }

    const currentCert = this.getCertificateByPartnerId(partnerId);
    const nextVersion = (currentCert?.version || 1) + 1;
    const certNumber = this.generateNextCertificateNumber();
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://bblsomiti.org';
    const qrVerificationUrl = `${origin}/?verify_cert=${certNumber}`;
    const qrCodeDataUrl = await this.generateQRCode(qrVerificationUrl);

    // Revoke previous certificate if active
    if (currentCert && currentCert.status === 'VALID') {
      currentCert.status = 'REVOKED';
      currentCert.revokedAt = new Date().toISOString();
      currentCert.revokedBy = actor;
      currentCert.revokeReason = `নতুন সনদ (${certNumber}) পুনঃইস্যুর কারণে পূর্বের সনদ বাতিল।`;
    }

    const auditLog: CertificateAuditLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      action: 'REISSUED',
      actor,
      timestamp: new Date().toISOString(),
      details: `সনদ পুনঃইস্যু (সংস্করণ ${nextVersion}): ${reason}`,
    };

    const newCert: PartnerCertificateRecord = {
      id: `CERT-${partner.id}-V${nextVersion}`,
      certificateNumber: certNumber,
      partnerId: partner.id,
      partnerName: partner.partnerName,
      partnerNameEn: partner.partnerNameEn || partner.partnerName,
      fatherName: partner.fatherName || 'তথ্য সংরক্ষিত',
      motherName: partner.motherName || 'তথ্য সংরক্ষিত',
      address: partner.address || 'পাংশা, রাজবাড়ী, বাংলাদেশ',
      mobileNumber: partner.mobileNumber,
      nid: partner.nid || 'যাচাইকৃত',
      photoUrl: partner.photoUrl || '',
      admissionDate: partner.joinedDate || '2026-06-01',
      issueDate: new Date().toISOString().split('T')[0],
      status: 'VALID',
      version: nextVersion,
      issuedBy: actor,
      qrVerificationUrl,
      qrCodeDataUrl,
      auditLogs: currentCert ? [...currentCert.auditLogs, auditLog] : [auditLog],
    };

    this.certificates.push(newCert);
    this.saveCertificates();

    this.auditLogs.unshift(auditLog);
    this.saveAuditLogs();

    return {
      success: true,
      message: `সনদপত্র সফলভাবে পুনঃইস্যু করা হয়েছে (নতুন সনদ নং: ${certNumber}, সংস্করণ: v${nextVersion})।`,
      certificate: newCert,
    };
  }

  // Revoke Certificate
  public revokeCertificate(
    certificateNumber: string,
    reason: string,
    actor: string
  ): { success: boolean; message: string } {
    const cert = this.getCertificateByNumber(certificateNumber);
    if (!cert) {
      return { success: false, message: 'সনদপত্র খুঁজে পাওয়া যায়নি।' };
    }

    if (cert.status === 'REVOKED') {
      return { success: false, message: 'এই সনদপত্রটি ইতিমধ্যে বাতিল করা হয়েছে।' };
    }

    cert.status = 'REVOKED';
    cert.revokedAt = new Date().toISOString();
    cert.revokedBy = actor || 'সমিতি পরিচালনা পর্ষদ';
    cert.revokeReason = reason || 'কর্তৃপক্ষের সিদ্ধান্ত মোতাবেক বাতিল';

    const auditLog: CertificateAuditLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      action: 'REVOKED',
      actor: cert.revokedBy,
      timestamp: cert.revokedAt,
      details: `সনদপত্র (${cert.certificateNumber}) বাতিল করা হয়েছে। কারণ: ${cert.revokeReason}`,
    };

    cert.auditLogs.push(auditLog);
    this.saveCertificates();

    this.auditLogs.unshift(auditLog);
    this.saveAuditLogs();

    return {
      success: true,
      message: `সনদপত্র (${certificateNumber}) সফলভাবে বাতিল করা হয়েছে। অনলাইনে এখন এটি 'REVOKED' দেখাবে।`,
    };
  }

  // Log Certificate actions (PRINTED, DOWNLOADED, REPRINTED)
  public logCertificateAction(
    certificateNumber: string,
    action: 'PRINTED' | 'DOWNLOADED' | 'REPRINTED',
    actor: string
  ): void {
    const cert = this.getCertificateByNumber(certificateNumber);
    if (!cert) return;

    const auditLog: CertificateAuditLog = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      action,
      actor: actor || 'ব্যবহারকারী',
      timestamp: new Date().toISOString(),
      details: `সনদপত্র ${action === 'PRINTED' ? 'প্রিন্ট' : action === 'DOWNLOADED' ? 'ডাউনলোড' : 'পুনরায় প্রিন্ট'} করা হয়েছে।`,
    };

    cert.auditLogs.push(auditLog);
    this.saveCertificates();

    this.auditLogs.unshift(auditLog);
    this.saveAuditLogs();
  }

  // Get full audit logs across all certificates
  public getAllAuditLogs(): CertificateAuditLog[] {
    this.loadAuditLogs();
    return [...this.auditLogs];
  }

  // Verify Certificate publicly by QR code scan or manual certificate number query
  // Strictly protects private info: NO mobile, NO NID, NO financial figures!
  public verifyCertificate(certificateNumberOrQuery: string): CertificateVerificationResult {
    const defaultInstitution = {
      institutionNameBn: 'বিবিএল বহুমুখী সমবায় সমিতি (BBL SOMITI)',
      institutionNameEn: 'BBL Multipurpose Cooperative Society',
      verificationTimestamp: new Date().toLocaleString('bn-BD', {
        dateStyle: 'full',
        timeStyle: 'medium',
      }),
    };

    if (!certificateNumberOrQuery) {
      return {
        found: false,
        status: 'NOT_FOUND',
        ...defaultInstitution,
        message: 'কোনো সনদ নম্বর প্রদান করা হয়নি।',
      };
    }

    const cert = this.getCertificateByNumber(certificateNumberOrQuery);

    if (!cert) {
      return {
        found: false,
        status: 'NOT_FOUND',
        ...defaultInstitution,
        certificateNumber: certificateNumberOrQuery,
        message: 'প্রদত্ত সনদ নম্বরের কোনো রেকর্ড বিবিএল সমবায় সমিতির কেন্দ্রীয় ডাটাবেজে পাওয়া যায়নি। এটি একটি অননুমোদিত সনদ হতে পারে।',
      };
    }

    if (cert.status === 'REVOKED') {
      return {
        found: true,
        status: 'REVOKED',
        certificateNumber: cert.certificateNumber,
        partnerId: cert.partnerId,
        partnerName: cert.partnerName,
        partnerNameEn: cert.partnerNameEn,
        admissionDate: cert.admissionDate,
        issueDate: cert.issueDate,
        revokedAt: cert.revokedAt,
        revokeReason: cert.revokeReason,
        ...defaultInstitution,
        message: 'সতর্কতা: এই সনদপত্রটি সমিতি কর্তৃপক্ষ কর্তৃক বাতিল (REVOKED) করা হয়েছে। এটি আর কোনো কাজের জন্য বৈধ নয়।',
      };
    }

    return {
      found: true,
      status: 'VALID',
      certificateNumber: cert.certificateNumber,
      partnerId: cert.partnerId,
      partnerName: cert.partnerName,
      partnerNameEn: cert.partnerNameEn,
      admissionDate: cert.admissionDate,
      issueDate: cert.issueDate,
      ...defaultInstitution,
      message: 'অভিনন্দন! এটি বিবিএল সমবায় সমিতির ডাটাবেজে নিবন্ধিত একটি সম্পূর্ণ আসল ও বৈধ (VALID) পার্টনার সনদপত্র।',
    };
  }
}

export const partnerCertificateService = new PartnerCertificateService();
