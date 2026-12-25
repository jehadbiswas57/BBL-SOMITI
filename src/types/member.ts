export type MemberStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'ADMISSION_PENDING' | 'ARCHIVED';

export type AccountLoginStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED' | 'PASSWORD_RESET_REQUIRED';

export type FeePaymentStatus = 'PAID' | 'PARTIAL' | 'PENDING' | 'DUE' | 'WAIVED';

export type LoanStatus = 
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'READY_FOR_DISBURSEMENT'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'OVERDUE'
  | 'CANCELLED';

export type PaymentMethod = 'CASH' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'BANK';

export type PaymentRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type ProfileUpdateRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface MemberDocument {
  id: string;
  type: 
    | 'MEMBER_PHOTO'
    | 'MEMBER_NID_FRONT'
    | 'MEMBER_NID_BACK'
    | 'MEMBER_AGREEMENT'
    | 'NOMINEE_PHOTO'
    | 'NOMINEE_NID_FRONT'
    | 'NOMINEE_NID_BACK'
    | 'GUARANTOR_PHOTO'
    | 'GUARANTOR_NID_FRONT'
    | 'GUARANTOR_NID_BACK'
    | 'LOAN_DOC'
    | 'OTHER';
  category: 'MEMBER' | 'NOMINEE' | 'GUARANTOR' | 'LOAN';
  title: string;
  fileUrl: string;
  uploadedAt: string;
  uploadedBy: string;
  fileSize?: string;
}

export interface NomineeInfo {
  name: string;
  relation: string;
  mobile: string;
  nid: string;
  address?: string;
  sharePercent: number;
  photoUrl?: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  documentUrl?: string;
}

export interface GuarantorInfo {
  name: string;
  relation: string;
  mobile: string;
  nid: string;
  address?: string;
  occupation?: string;
  memberId?: string; // If guarantor is an existing BBL SOMITI member
  photoUrl?: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  documentUrl?: string;
}

export interface MemberRecord {
  id: string; // Member ID, e.g. BBL-001
  userId?: string; // Unique Login User ID, e.g. mem_001
  hasLoginAccount: boolean;
  loginStatus?: AccountLoginStatus;
  passwordHash?: string; // SHA-256 hash (never stored or sent in plaintext)
  forcePasswordChange?: boolean;
  
  // Personal Info
  fullNameBn: string;
  fullNameEn: string;
  fatherOrHusbandName: string;
  motherName: string;
  dateOfBirth: string;
  mobileNumber: string;
  secondaryMobile?: string;
  email?: string;
  linkedGoogleEmail?: string;
  portalUid?: string;
  portalAuthEmail?: string;
  nidNumber: string;
  address: string;
  presentAddress?: string;
  permanentAddress?: string;
  occupation: string;
  gender?: string;
  maritalStatus?: string;
  bloodGroup?: string;
  monthlyIncome?: number;
  familyMembersCount?: number;
  photoUrl?: string; // Member profile photo (automatically synced from admission upload)
  nidFrontUrl?: string;
  nidBackUrl?: string;
  agreementDocUrl?: string;
  admissionDate: string;
  status: MemberStatus;

  // Bank / Payout & KYC Verification Details
  payoutAccountType?: PaymentMethod;
  payoutAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  bankBranch?: string;
  kycVerified?: boolean;
  kycVerifiedBy?: string;
  kycVerifiedAt?: string;
  adminNotes?: string;

  // Requested Initial Loan during admission
  requestedInitialLoanAmount?: number;

  // Admission & Initial Fees
  admissionFeeRequired: number; // default e.g. 100
  admissionFeePaid: number;
  admissionFeeStatus: FeePaymentStatus;
  admissionReceiptRef?: string;
  admissionFeeWaived?: boolean;

  insuranceFeeRequired: number;
  insuranceFeePaid: number;
  insuranceStatus: FeePaymentStatus;
  insuranceReceiptRef?: string;
  insuranceFeeWaived?: boolean;

  initialSavingsRequired: number;
  initialSavingsPaid: number;
  initialSavingsStatus: FeePaymentStatus;
  initialSavingsReceiptRef?: string;
  initialSavingsWaived?: boolean;

  // Nominee & Guarantor
  nominee?: NomineeInfo;
  guarantor?: GuarantorInfo;

  // Documents
  documents: MemberDocument[];

  // Loan Snapshot (derived or current active loan)
  activeLoanId?: string;
  totalLoansTakenCount: number;
  totalLoanDisbursedAmount: number;
  totalLoanPrincipalPaid: number;
  totalLoanProfitPaid: number;
  currentLoanOutstanding: number;
  nextInstallmentDate?: string;
  nextInstallmentAmount?: number;

  // Savings Snapshot
  totalSavingsDeposits: number;
  totalSavingsWithdrawals: number;
  currentSavingsBalance: number;
  currentDpsBalance?: number;
  totalDpsDeposits?: number;

  createdAt: string;
  updatedAt: string;
}

export type CreditPerformanceGrade = 'NEW_BORROWER' | 'EXCELLENT' | 'GOOD' | 'FAIR' | 'RISKY';

export interface MemberLoanVerificationReport {
  found: boolean;
  memberId: string;
  member?: MemberRecord;

  // Identity & KYC Check
  hasPhoto: boolean;
  hasNidNumber: boolean;
  hasNidFront: boolean;
  hasNidBack: boolean;
  hasAgreement: boolean;
  hasNominee: boolean;
  hasNomineeNid: boolean;
  hasGuarantor: boolean;
  hasGuarantorNid: boolean;
  hasMobile: boolean;
  hasLoginAccount: boolean;
  kycVerified: boolean;
  kycCompletionPercent: number;
  kycMissingItems: string[];

  // Previous Dues & Savings
  admissionRequired: number;
  admissionPaid: number;
  admissionDue: number;
  admissionCleared: boolean;

  insuranceRequired: number;
  insurancePaid: number;
  insuranceDue: number;
  insuranceCleared: boolean;

  initialSavingsRequired: number;
  initialSavingsPaid: number;
  initialSavingsDue: number;
  initialSavingsCleared: boolean;

  totalSavingsDeposited: number;
  totalSavingsWithdrawn: number;
  currentSavingsBalance: number;
  dpsBalance: number;

  totalFeeAndSavingsDue: number;
  overdueInstallmentDueAmount: number;
  totalPreviousDueAmount: number;

  // Previous Loan History & Performance
  isNewBorrower: boolean;
  previousLoansCount: number;
  activeLoansCount: number;
  completedLoansCount: number;
  pendingApplicationsCount: number;
  activeLoans: MemberLoan[];
  completedLoans: MemberLoan[];
  pendingLoans: MemberLoan[];
  totalPreviouslyDisbursed: number;
  totalPrincipalRepaid: number;
  totalProfitRepaid: number;
  currentOutstandingPrincipal: number;
  currentOutstandingTotal: number;
  totalInstallmentsDueSoFar: number;
  paidInstallmentsCount: number;
  overdueInstallmentsCount: number;
  onTimeRepaymentPercent: number;
  creditScore: number;
  performanceGrade: CreditPerformanceGrade;
  performanceLabelBn: string;
  performanceSummaryBn: string;

  // Requested Loan Info
  requestedInitialLoanAmount: number;
  pendingLoanRequests: LoanRequest[];
  latestRequestedAmount: number;

  // Overall Underwriting Verdict
  isFeeAndKycComplete: boolean;
  hasActiveUnpaidLoan: boolean;
  canIssueLoan: boolean;
  canDisburseImmediately: boolean;
  blockers: string[];
  warnings: string[];
  netFinancialPosition: number;
  suggestedMaxLoanLimit: number;
}

export interface LoanScheduleInstallment {
  installmentNumber: number;
  label?: string; // e.g. "১ম কিস্তি", "শেষ কিস্তি (অর্ধেক কিস্তি)"
  dueDate: string;
  isFractional?: boolean;
  fractionWeight?: number; // 1 for full, 0.5 for half
  principalAmount: number;
  profitAmount: number;
  totalAmount: number;
  paidAmount: number;
  paidDate?: string;
  status: 'PENDING' | 'PAID' | 'OVERDUE' | 'PARTIAL';
}

export type RepaymentFrequency = 'MONTHLY' | 'WEEKLY';

export type LoanDueDayRule = 'DISBURSEMENT_DAY' | 'RANGE_1_TO_7' | 'RANGE_1_TO_10' | 'CUSTOM_DAY';

export interface MemberLoan {
  id: string; // Loan ID, e.g. LN-000001
  memberId: string;
  memberName: string;
  requestedAmount: number;
  approvedAmount: number;
  tenureMonths: number;
  durationMonths?: number; // Explicit term length in months, e.g. 6 (6 months) or 12 (1 year)
  repaymentFrequency?: RepaymentFrequency; // 'MONTHLY' or 'WEEKLY'
  dueDayRule?: LoanDueDayRule; // Schedule rule (disbursement day, 1-7 window, 10th/1-10, or custom day)
  customDueDay?: number; // Custom day of month (1..31), e.g. 7 or 10
  dueWindowLabel?: string; // Human-readable rule label
  plannedDisbursementDate?: string; // Manually entered planned/given loan date before disbursement
  installmentCount: number; // e.g. 6, 11, 11.5, 12, 26, 52
  calculationMethod: 'FLAT' | 'REDUCING';
  profitRatePercent: number; // e.g. 10%
  totalProfitAmount: number;
  totalPayableAmount: number; // Principal + Profit
  monthlyInstallmentAmount: number; // regular installment amount
  regularInstallmentAmount?: number;
  lastInstallmentAmount?: number; // adjusted / fractional last installment
  totalInstallments: number; // count of installment payments
  installmentsPaidCount: number;
  firstInstallmentDate?: string;
  schedule?: LoanScheduleInstallment[];
  
  disbursementDate?: string;
  loanStatus: LoanStatus;
  purpose: string;
  
  // Member Consent
  memberConsentStatus?: 'PENDING' | 'CONSENTED' | 'REJECTED';
  memberConsentDate?: string;
  memberConsentNote?: string;
  memberConsentGivenBy?: string;

  // Super Admin Final Approval & Disbursement
  finalApprovedBy?: string;
  finalApprovalDate?: string;
  disbursedBy?: string;
  disbursementMethod?: PaymentMethod;
  disbursementRef?: string;

  totalPrincipalRepaid: number;
  totalProfitRepaid: number;
  outstandingPrincipal: number;
  outstandingTotal: number;
  
  nextInstallmentDueDate?: string;
  supportingDocuments?: string[];
  approvedBy?: string;
  approvalDate?: string;
  rejectionReason?: string;
}

export interface PaymentRequest {
  id: string; // e.g. REQ-PAY-001
  idempotencyKey: string; // Client-generated unique UUID to prevent double-submit
  memberId: string;
  memberName: string;
  memberUserId?: string;
  loanId?: string;
  type: 'LOAN_INSTALLMENT' | 'SAVINGS_DEPOSIT' | 'COMBINED' | 'ADMISSION_FEE' | 'INSURANCE_FEE';
  installmentNumber?: number;
  installmentAmount?: number;
  savingsAmount?: number;
  dueAmount: number;
  requestedAmount: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string; // Optional for bKash/Nagad/Rocket/Bank, not required for Cash
  paymentEvidenceUrl?: string; // Image/document of receipt/slip
  depositDate?: string; // User/Admin entered deposit date (YYYY-MM-DD)
  submittedDate: string;
  submittedTime: string;
  status: PaymentRequestStatus;
  submittedByPartnerId?: string;
  submittedByPartnerName?: string;
  submittedByRole?: 'MEMBER' | 'PARTNER' | 'ADMIN';
  
  // Review & Approval details
  adminReviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  postedTransactionId?: string;
  generatedReceiptNumber?: string;
}

export interface MemberAdmissionRequest {
  id: string; // e.g. ADM-MEM-123456
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  fullNameBn: string;
  fullNameEn?: string;
  fatherOrHusbandName: string;
  motherName: string;
  dateOfBirth: string;
  mobileNumber: string;
  nidNumber: string;
  address: string;
  occupation: string;
  photoUrl?: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  admissionDate?: string;
  requestedInitialLoanAmount?: number;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeMobile?: string;
  nomineeNid?: string;
  guarantorName?: string;
  guarantorRelation?: string;
  guarantorMobile?: string;
  guarantorNid?: string;
  guarantorMemberId?: string;
  notes?: string;
  submittedByPartnerId?: string;
  submittedByPartnerName?: string;
  submittedByRole?: 'PARTNER' | 'ADMIN';
  submittedDate: string;
  submittedTime: string;
  reviewedBy?: string;
  reviewedAt?: string;
  adminReviewNote?: string;
  createdMemberId?: string;
}

export interface ProfileUpdateRequest {
  id: string; // e.g. REQ-PRF-001
  memberId: string;
  memberName: string;
  requestType: 'PHOTO' | 'NID' | 'CONTACT_INFO' | 'NOMINEE' | 'GUARANTOR' | 'DOCUMENT';
  oldValue: string;
  proposedValue: string;
  supportingDocumentUrl?: string;
  requestDate: string;
  status: ProfileUpdateRequestStatus;
  adminReviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export type LoanRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface LoanRequest {
  id: string; // e.g. REQ-LON-001
  memberId: string;
  memberName: string;
  memberUserId?: string;
  requestedAmount: number;
  tenureMonths: number;
  durationMonths?: number;
  repaymentFrequency?: RepaymentFrequency;
  installmentCount: number;
  calculationMethod: 'FLAT' | 'REDUCING';
  profitRatePercent: number;
  purpose: string;
  supportingDocuments?: string[];
  submittedDate: string;
  submittedTime: string;
  status: LoanRequestStatus;
  adminReviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdLoanId?: string;
}

export interface OfficialReceiptItemizedLine {
  label: string;
  amount: number;
  totalAfter?: number;
}

export interface OfficialReceipt {
  receiptNumber: string; // e.g. RCP-000123
  transactionId: string; // e.g. TRX-000456
  memberId: string;
  memberName: string;
  memberMobile?: string;
  variant?: 'MEMBER' | 'PARTNER';
  type: 'LOAN_INSTALLMENT' | 'SAVINGS_DEPOSIT' | 'ADMISSION_FEE' | 'INSURANCE_FEE';
  loanId?: string;
  installmentNumber?: number;
  amount: number;
  previousDeposit?: number;
  totalDepositAfter?: number;
  // Detailed snapshots for installment & combined receipts
  previousInstallmentPaid?: number;
  currentInstallmentPaid?: number;
  totalInstallmentPaidAfter?: number;
  remainingLoanDueAfter?: number;
  previousSavingsBalance?: number;
  currentSavingsDeposit?: number;
  totalSavingsAfter?: number;
  itemizedLines?: OfficialReceiptItemizedLine[];
  referenceNumber?: string;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  paymentTime?: string;
  transactionReference?: string;
  receivedBy: string;
  approvedBy?: string;
  postedStatus: 'POSTED' | 'REVERSED';
  detailsNote: string;
  principalComponent?: number;
  profitComponent?: number;
  metadataEdited?: boolean;
  authoritySignatureUrl?: string;
  customerSignatureUrl?: string;
}
