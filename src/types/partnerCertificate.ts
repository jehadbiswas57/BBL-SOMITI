export type CertificateStatus = 'VALID' | 'REVOKED';

export type CertificateAuditAction =
  | 'GENERATED'
  | 'PRINTED'
  | 'DOWNLOADED'
  | 'REPRINTED'
  | 'REVOKED'
  | 'REISSUED';

export interface CertificateAuditLog {
  id: string;
  action: CertificateAuditAction;
  actor: string;
  timestamp: string;
  details?: string;
  ipOrUserAgent?: string;
}

export interface PartnerCertificateRecord {
  id: string; // e.g. 'CERT-PTR-1001-V1'
  certificateNumber: string; // e.g. 'BBL-PC-2026-0001'
  partnerId: string;
  partnerName: string;
  partnerNameEn?: string;
  fatherName: string;
  motherName?: string;
  address: string;
  mobileNumber: string; // Internal record, omitted in public QR verification
  nid?: string; // Internal record, omitted in public QR verification
  photoUrl?: string;
  admissionDate: string; // '2026-06-01'
  issueDate: string; // '2026-06-01' or current date
  status: CertificateStatus;
  version: number;
  issuedBy: string;
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
  qrVerificationUrl: string;
  qrCodeDataUrl?: string;
  auditLogs: CertificateAuditLog[];
}

export interface CertificateGenerationParams {
  partnerId: string;
  actor: string;
  customIssueDate?: string;
  customNotes?: string;
}

export interface CertificateVerificationResult {
  found: boolean;
  status: 'VALID' | 'REVOKED' | 'NOT_FOUND';
  certificateNumber?: string;
  partnerId?: string;
  partnerName?: string;
  partnerNameEn?: string;
  admissionDate?: string;
  issueDate?: string;
  institutionNameBn: string;
  institutionNameEn: string;
  verificationTimestamp: string;
  revokedAt?: string;
  revokeReason?: string;
  message: string;
}

export interface PartnerCertificateCustomSettings {
  somitiNameBn: string;
  somitiNameEn: string;
  somitiAddress?: string;
  sloganBn: string;
  sloganEn: string;
  regNumber: string;
  certificateTitleBn: string;
  certificateTitleEn: string;
  partnerName: string;
  partnerNameEn: string;
  fatherName: string;
  address: string;
  partnerId: string;
  partnerStatusTitle: string; // 'নিয়মিত অংশীদার (Running Partner)' vs 'অনিয়মিত অংশীদার (Irregular Partner)'
  admissionDate: string;
  issueDate: string;
  certificateNumber: string;
  declarationTextBn: string;
  declarationTextEn: string;
  photoUrl: string;
  logoUrl: string;
  themeColor: 'NAVY_GOLD' | 'EMERALD_GOLD' | 'CRIMSON_GOLD' | 'SLATE_GOLD';
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkOpacity: number; // 0.02 to 0.25
  showChairmanSignature: boolean;
  chairmanName: string;
  chairmanTitle: string;
  chairmanSignatureUrl?: string;
  showMdSignature: boolean;
  mdName: string;
  mdTitle: string;
  mdSignatureUrl?: string;
  showOfficialSeal: boolean;
  sealText: string;
}
