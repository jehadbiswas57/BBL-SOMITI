export type FieldRequirement = 'required' | 'optional' | 'hidden';

export type LoanCalcInterestType = 'MONTHLY' | 'YEARLY';
export type LoanCalcMethodOption = 'FLAT' | 'REDUCING';
export type AdditionalFeeType = 'FIXED' | 'PERCENT';

export interface MembershipFormFieldsConfig {
  fullNameEn: FieldRequirement;
  fatherName: FieldRequirement;
  motherName: FieldRequirement;
  dateOfBirth: FieldRequirement;
  nidNumber: FieldRequirement;
  occupation: FieldRequirement;
  education: FieldRequirement;
  whatsappNumber: FieldRequirement;
  email: FieldRequirement;
  presentAddress: FieldRequirement;
  permanentAddress: FieldRequirement;
  village: FieldRequirement;
  postOffice: FieldRequirement;
  upazila: FieldRequirement;
  district: FieldRequirement;
  nomineeName: FieldRequirement;
  nomineeRelation: FieldRequirement;
  nomineeNid: FieldRequirement;
  nomineeMobile: FieldRequirement;
  nomineeAddress: FieldRequirement;
  nomineePhoto: FieldRequirement;
  applicantPhoto: FieldRequirement;
  nidFrontImage: FieldRequirement;
  nidBackImage: FieldRequirement;
  nomineeNidImage: FieldRequirement;
  reasonForJoining: FieldRequirement;
}

export interface LoanCalculatorPublicConfig {
  defaultInterestRate: number;
  defaultInterestType: LoanCalcInterestType;
  defaultDurationMonths: number;
  minDurationMonths: number;
  maxDurationMonths: number;
  allowedMethods: LoanCalcMethodOption[];
  defaultMethod: LoanCalcMethodOption;
  additionalFeeType: AdditionalFeeType;
  defaultAdditionalFee: number;
}

export interface PublicPortalConfig {
  id: 'portal';
  englishName: string;
  banglaName: string;
  taglineBn: string;
  taglineEn: string;
  logoUrl: string; // empty string shows temporary placeholder
  youtubeUrl: string;
  facebookUrl: string;
  imoUrl: string;
  membershipFee: number;
  formConfig: MembershipFormFieldsConfig;
  loanCalcConfig: LoanCalculatorPublicConfig;
  updatedBy?: string;
}

export type MembershipApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface UploadedDocMeta {
  storagePath: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadStatus: 'UPLOADED' | 'FAILED' | 'NOT_PROVIDED';
  errorNote?: string;
}

export interface MembershipApplicationRecord {
  id: string;
  status: MembershipApplicationStatus;
  applicantNameBn: string;
  applicantNameEn: string;
  mobileNumber: string;
  nidNumber: string;
  personal: {
    fullNameBn: string;
    fullNameEn: string;
    fatherName: string;
    motherName: string;
    dateOfBirth: string;
    nidNumber: string;
    occupation: string;
    education: string;
    mobileNumber: string;
    whatsappNumber: string;
    email: string;
  };
  address: {
    presentAddress: string;
    permanentAddress: string;
    village: string;
    postOffice: string;
    upazila: string;
    district: string;
  };
  nominee: {
    fullName: string;
    relationship: string;
    nidNumber: string;
    mobileNumber: string;
    address: string;
  };
  documents: {
    applicantPhoto: UploadedDocMeta;
    nidFrontImage: UploadedDocMeta;
    nidBackImage: UploadedDocMeta;
    nomineePhoto: UploadedDocMeta;
    nomineeNidImage: UploadedDocMeta;
  };
  declaration: {
    reasonForJoining: string;
    membershipFee: number;
    rulesAgreed: boolean;
    accuracyDeclared: boolean;
  };
  reviewNote: string;
  reviewedBy: string;
  createdAt?: any;
  updatedAt?: any;
}
