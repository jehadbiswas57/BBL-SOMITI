import { PaymentMethod } from './member';
import { PartnerDesignation, PartnerStatus } from './partner';

export type PartnerApplicationStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CORRECTION_REQUIRED'
  | 'RESUBMITTED'
  | 'RECOMMENDED'
  | 'APPROVED'
  | 'REJECTED'
  | 'ACTIVE'
  | 'WITHDRAWN'
  | 'EXPIRED'
  | 'INVESTMENT_VERIFICATION';

export interface PartnerNominee {
  id: string;
  fullName: string;
  fullNameEn?: string;
  dob: string;
  age?: number;
  relation: string;
  mobile: string;
  address: string;
  nidNumber: string; // NID or Birth Registration Number
  photoUrl?: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  sharePercentage: number; // Sum across nominees must equal 100%
  isMinor?: boolean;
  guardianName?: string;
  guardianRelation?: string;
  guardianMobile?: string;
  guardianNid?: string;
}

export interface PartnerDocumentItem {
  id: string;
  title: string;
  category:
    | 'APPLICANT_PHOTO'
    | 'APPLICANT_NID_FRONT'
    | 'APPLICANT_NID_BACK'
    | 'PASSPORT'
    | 'NOMINEE_PHOTO'
    | 'NOMINEE_NID'
    | 'ADDRESS_PROOF'
    | 'BUSINESS_DOC'
    | 'PROFESSIONAL_DOC'
    | 'SIGNATURE'
    | 'AGREEMENT_SIGNED'
    | 'OTHER';
  fileUrl: string;
  uploadedAt: string;
  verified: boolean;
  verifiedBy?: string;
  verificationNote?: string;
}

export interface PartnerStatusTransition {
  id: string;
  fromStatus: PartnerApplicationStatus;
  toStatus: PartnerApplicationStatus;
  timestamp: string;
  actor: string;
  actorRole: string;
  reason?: string;
  remarks?: string;
}

export interface PartnerApplicationRecord {
  id: string; // e.g. APP-PTR-2026-1001
  createdAt: string;
  updatedAt: string;
  status: PartnerApplicationStatus;
  partnerId?: string; // e.g. BBL1001 (assigned strictly after Super Admin Final Approval)
  submittedByPartnerId?: string;
  submittedByPartnerName?: string;
  submittedByRole?: 'APPLICANT' | 'PARTNER' | 'ADMIN';

  // STEP 01: PERSONAL INFORMATION
  fullNameBn: string;
  fullNameEn: string;
  fatherName: string;
  motherName: string;
  dob: string;
  age?: number;
  gender?: 'পুরুষ' | 'মহিলা' | 'অন্যান্য' | 'MALE' | 'FEMALE' | 'OTHER';
  maritalStatus?: 'বিবাহিত' | 'অবিবাহিত' | 'অন্যান্য';
  nationality: string;
  bloodGroup?: string;
  occupation: string;
  primaryMobile: string;
  isMobileVerified: boolean;
  altMobile?: string;
  email?: string;
  photoUrl?: string;

  // STEP 02: ADDRESS INFORMATION
  // STEP 02: ADDRESS INFORMATION
  // Current Address
  currentCountry?: string;
  currentDivision?: string;
  currentDistrict?: string;
  currentUpazila?: string;
  currentUnionCity?: string;
  currentVillageArea?: string;
  currentHouseRoad?: string;
  currentPostOffice?: string;
  currentPostCode?: string;
  currentAddress: string; // Compiled full text
  // Permanent Address
  isPermanentSameAsCurrent?: boolean;
  permCountry?: string;
  permDivision?: string;
  permDistrict?: string;
  permUpazila?: string;
  permUnionCity?: string;
  permVillageArea?: string;
  permHouseRoad?: string;
  permPostOffice?: string;
  permPostCode?: string;
  permanentAddress: string; // Compiled full text

  // STEP 03: IDENTITY & DOCUMENTS
  nid: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  passportNumber?: string;
  passportDocUrl?: string;
  applicantSignatureUrl?: string;
  additionalDocTitle?: string;
  additionalDocUrl?: string;

  // STEP 04: FAMILY INFORMATION
  fatherOccupation?: string;
  motherOccupation?: string;
  spouseName?: string;
  spouseMobile?: string;
  childrenCount?: number;
  familyAdditionalInfo?: string;

  // STEP 05: NOMINEE INFORMATION (Multiple Support)
  nominees: PartnerNominee[];

  // STEP 06: EMERGENCY CONTACT
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactMobile?: string;
  emergencyContactAltMobile?: string;
  emergencyContactAddress?: string;
  emergencyContactIsFamily?: boolean;

  // STEP 07: PROFESSIONAL INFORMATION
  companyName?: string;
  companyDesignation?: string;
  companyAddress?: string;
  monthlyIncome?: number;
  sourceOfIncome?: string;
  businessName?: string;
  businessCategory?: string;
  businessAddress?: string;
  professionalDocUrl?: string;
  isForeignEmployment?: boolean;
  foreignCountry?: string;

  // STEP 08: PARTNERSHIP INFORMATION & DECLARATION
  category: PartnerDesignation;
  partnershipPurpose?: string;
  purposeOfJoining?: string;
  proposedResponsibilities?: string;
  previousExperience?: string;
  proposedSharePercent?: number;
  proposedTotalInvestment?: number;
  proposedInitialDeposit?: number;
  investmentSchedule?: 'ONETIME' | 'MONTHLY' | 'QUARTERLY' | 'CUSTOM';
  expectedDepositDate?: string;
  sourceOfFunds?: string;
  preferredPaymentMethod?: 'BANK' | 'CASH' | 'BKASH' | 'NAGAD';
  proposedDurationMonths?: number;
  rulesAgreed?: boolean;
  financialTermsAgreed?: boolean;
  privacyConsentAgreed?: boolean;
  declarationAccepted?: boolean;
  declarationDate?: string;

  // Banking & Payout (Optional)
  bankName?: string;
  accountHolderName?: string;
  accountNumber?: string;
  bankBranch?: string;
  routingNumber?: string;
  mfsProvider?: 'BKASH' | 'NAGAD' | 'ROCKET' | 'UPAY' | string;
  mfsNumber?: string;
  payoutMethod?: 'BANK' | 'MFS' | 'CASH' | string;

  // Terms Agreement Flags
  profitShareTermsAgreed?: boolean;
  lossShareTermsAgreed?: boolean;
  capitalWithdrawalAgreed?: boolean;
  exitPolicyAgreed?: boolean;
  successionAgreed?: boolean;
  disputeResolutionAgreed?: boolean;
  confidentialityAgreed?: boolean;
  dataConsentAgreed?: boolean;

  // STEP 09 & 10: VERIFICATION & AUDIT
  documents: PartnerDocumentItem[];
  submissionTimestamp?: string;
  submissionIp?: string;

  // Admin Review & Workflow
  adminRemarks?: string;
  correctionNotes?: string;
  correctionRequestedFields?: string[];
  verifiedBy?: string;
  verifiedAt?: string;
  recommendedBy?: string;
  recommendedAt?: string;
  recommendedNotes?: string;
  recommendedInvestment?: number;
  recommendedSharePercent?: number;

  // Super Admin Approval
  approvedBy?: string;
  approvedAt?: string;
  superAdminNotes?: string;
  approvedTotalInvestment?: number;
  approvedInitialDeposit?: number;
  approvedSharePercent?: number;
  agreementGenerated?: boolean;
  agreementGeneratedAt?: string;

  // Login Credentials Provisioning & Applicant Preferences
  partnerLoginCreated: boolean;
  partnerLoginUserId?: string;
  partnerInitialPassword?: string;
  preferredLoginUserId?: string;
  preferredPasswordHash?: string;
  hasPreferredCredentials?: boolean;

  // Financial tracking (starts at ZERO, no financial deposits in admission form)
  depositedCapital: number;
  outstandingCommitment: number;

  // Append-only Status History
  statusHistory: PartnerStatusTransition[];
}

export type LifecycleRequestType =
  | 'ADDITIONAL_INVESTMENT'
  | 'CAPITAL_WITHDRAWAL'
  | 'NOMINEE_CHANGE'
  | 'PROFILE_UPDATE'
  | 'PARTNER_EXIT'
  | 'DEATH_SUCCESSION'
  | 'SUSPENSION'
  | 'REINSTATEMENT';

export interface PartnerLifecycleRequest {
  id: string; // e.g. REQ-LC-1001
  partnerId: string;
  partnerName: string;
  partnerCode?: string;
  type: LifecycleRequestType;
  status: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
  requestedAmount?: number;
  reason: string;
  details?: string;
  payload?: any;
  supportingDocuments?: string[];
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  adminNote?: string;
  postedTransactionId?: string;
  receiptNumber?: string;
}
