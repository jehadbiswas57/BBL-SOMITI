import { PaymentMethod } from './member';

export type PartnerStatus = 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

export type PartnerDesignation =
  | 'FOUNDING_PARTNER'   // প্রতিষ্ঠাতা অংশীদার
  | 'SENIOR_INVESTOR'    // সিনিয়র বিনিয়োগকারী
  | 'EXECUTIVE_PARTNER'   // নির্বাহী অংশীদার
  | 'MANAGING_PARTNER'    // ব্যবস্থাপনা অংশীদার
  | 'GENERAL_PARTNER'     // সাধারণ অংশীদার
  | 'SILENT_PARTNER'     // নীরব বিনিয়োগকারী
  | string;

export interface MonthlyDepositSlot {
  status: 'PAID' | 'MISSED' | 'PENDING';
  paidDate?: string;
  receiptNo?: string;
}

export type PartnerDocumentSlotKey =
  | 'PROFILE_PHOTO'
  | 'NID_FRONT'
  | 'NID_BACK'
  | 'NOMINEE_PHOTO'
  | 'NOMINEE_NID'
  | 'AGREEMENT';

export interface PartnerDocument {
  id: string;
  slotKey?: PartnerDocumentSlotKey;
  title: string;
  category: 'AGREEMENT' | 'NID' | 'BANK_DOC' | 'NOMINEE_DOC' | 'OTHER';
  fileUrl: string;
  uploadedAt: string;
  uploadedBy?: string;
  notes?: string;
}

export interface PartnerIdChangeLog {
  oldId: string;
  newId: string;
  changedBy: string;
  changedAt: string;
  reason: string;
}

export interface PartnerInvestmentRecord {
  id: string; // e.g. INV-1001
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  date: string;
  createdAt?: string;
  amount: number;
  previousDeposit?: number;
  totalDepositAfter?: number;
  paymentMethod: PaymentMethod;
  transactionReference?: string;
  purpose: string; // e.g. "সমিতি মূলধন বিনিয়োগ", "BBL অ্যাগ্রো প্রকল্প"
  businessId?: string; // e.g. "BUS-01" or "MAIN_SOMITI"
  businessName?: string;
  supportingDocuments?: string[];
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedBy?: string;
  approvedAt?: string;
  postedTransactionId?: string;
  generatedReceiptNumber?: string;
  noReceipt?: boolean;
  adminNote?: string;
  allocatedToInitial?: number;
  allocatedToAdditional?: number;
  allocationNote?: string;
}

export interface PartnerCapitalWithdrawalRecord {
  id: string; // e.g. WTH-1001
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  date: string;
  requestedAmount: number;
  reason: string;
  currentCapitalBalance: number;
  withdrawableAllowed: number;
  paymentMethod: PaymentMethod;
  bankAccountOrWallet?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvedBy?: string;
  approvedAt?: string;
  postedTransactionId?: string;
  generatedReceiptNumber?: string;
  adminNote?: string;
}

export interface PartnerProfitDistributionRecord {
  id: string; // e.g. DIST-2026-01
  distributionCode: string;
  businessId: string; // "ALL" or specific e.g. "BUS-01"
  businessName: string;
  period: string; // e.g. "জুলাই ২০২৬ - সেপ্টেম্বর ২০২৬"
  startDate: string;
  endDate: string;
  totalBusinessRevenue: number;
  totalBusinessCostAndExpense: number;
  actualNetProfit: number;
  statutoryReservePercent: number; // e.g. 10%
  statutoryReserveAmount: number;
  distributableProfit: number;
  calculationMethod: 'NET_PROFIT_SHARE' | 'EQUITY_RATIO' | 'FIXED_AGREEMENT';
  partnerShares: {
    partnerId: string;
    partnerName: string;
    profitSharePercent: number;
    eligibleShareAmount: number;
    previouslyDistributedAmount: number;
    currentDistributionAmount: number;
    paymentMethod: PaymentMethod;
    payoutStatus: 'PAID' | 'ALLOCATED_TO_BALANCE';
    receiptNumber?: string;
    transactionId?: string;
  }[];
  totalDistributedAmount: number;
  distributedBy: string;
  distributedAt: string;
  status: 'COMPLETED' | 'DRAFT';
  notes?: string;
}

export interface PartnerRecord {
  id: string; // e.g. BBL1001
  previousIds?: PartnerIdChangeLog[];
  partnerCode: string; // e.g. PTR-01
  partnerName: string;
  partnerNameEn?: string;
  designation: PartnerDesignation;
  fatherName?: string;
  motherName?: string;
  nid?: string;
  mobileNumber: string;
  email: string;
  linkedGoogleEmail?: string;
  address: string;
  presentAddress?: string;
  permanentAddress?: string;
  photoUrl?: string;
  signatureUrl?: string;
  nominee?: string;
  nomineeFatherName?: string;
  nomineeRelation?: string;
  nomineePhone?: string;
  nomineeNid?: string;
  status: PartnerStatus;
  joinedDate: string;
  initialInvestmentAmount: number;
  sharePercent: number; // e.g. 20% (Equity Share Percentage - লভ্যাংশ বণ্টন এই হারের উপর নির্ভরশীল)
  agreedProfitSharePercent?: number; // Backward compatibility alias
  equityCapital: number; // Current Capital Balance
  totalAdditionalInvestment: number;
  totalCapitalReturned: number;
  totalInvested?: number;
  totalWithdrawn?: number;
  currentBalance?: number;
  totalProfitEarned: number;
  totalProfitWithdrawn: number;
  currentProfitBalance: number; // Remaining Profit Payable
  lossShareTerms?: string;
  
  // Login & Authentication
  loginUserId: string;
  passwordHash?: string;
  hasLoginAccount: boolean;
  forcePasswordChange?: boolean;
  portalUid?: string;
  portalAuthEmail?: string;
  
  // Banking / Wallet
  bankName?: string;
  accountNumber?: string;
  bankBranch?: string;
  routingNumber?: string;
  bkashNumber?: string;
  nagadNumber?: string;
  
  // Documents & Agreements
  documents: PartnerDocument[];
  
  // Cooperative Specific Deposits & 3-Account Architecture
  initialDepositAmount: number; // 10,000 BDT Target
  initialDepositStatus: 'PAID' | 'DUE';
  actualInitialDeposit?: number; // Actual amount deposited into initial target
  additionalBalance?: number; // Account 2: Additional Balance
  totalAdditionalDeposits?: number; // Total external surplus allocated to Additional Balance
  totalMonthlyContributionsPaid?: number; // Total deducted for monthly contributions
  monthlyDepositAmount: number; // 2,500 BDT
  monthlyDeposits: Record<string, MonthlyDepositSlot>;
  agentFloatBalance: number;
  lastTransactionDate?: string;

  // Admin-Assigned Partner Profit (Section 7)
  profitAssignedMode?: 'FIXED' | 'PERCENTAGE';
  profitAssignedPercent?: number;
  profitAssignedAmount?: number;
  profitPeriod?: string;

  // Custom Designation & Change Audit
  designationTitle?: string; // Custom designation (e.g. সভাপতি, কোষাধ্যক্ষ)
  designationHistory?: {
    id: string;
    oldDesignation: string;
    newDesignation: string;
    changedBy: string;
    changedAt: string;
    reason?: string;
  }[];

  // Granular Visibility Permissions (Super Admin Controlled)
  permissions?: PartnerVisibilityPermissions;
  permissionAuditLog?: PartnerPermissionAudit[];
  permissionAudits?: PartnerPermissionAudit[];
  profileAuditLogs?: PartnerProfileAuditLog[];
}

export interface CustomDesignationItem {
  id: string;
  nameBn?: string;
  nameEn?: string;
  titleBn: string;
  titleEn: string;
  descriptionBn?: string;
  descriptionEn?: string;
  description?: string;
  isSystem?: boolean;
  isSystemDefault?: boolean;
  createdAt?: string;
  createdBy?: string;
}

export interface PartnerProfileAuditLog {
  id: string;
  partnerId?: string;
  timestamp: string;
  adminId: string;
  field?: string;
  fieldName?: string;
  fieldLabelBn?: string;
  oldValue: string;
  newValue: string;
  reason?: string;
}

export interface PartnerVisibilityPermissions {
  // 1. Members
  canViewMembersDirectory: boolean;
  canViewMemberProfile: boolean;
  canRegisterMembers: boolean;
  canEditMembers: boolean;
  canViewSensitivePersonalData: boolean; // NID / Nominee unmasked

  // 2. Savings & Collections
  canCollectSavings: boolean;
  canViewSavingsInfo: boolean;
  canViewAdmissionFee: boolean;
  canViewInsuranceFund: boolean;
  canViewMemberTransactions: boolean;

  // 3. Loans & Micro-credit
  canCollectLoanInstallments: boolean;
  canViewLoanDetails: boolean;
  canSubmitLoans: boolean;

  // 4. Business & Projects
  canViewBusinessReports: boolean;
  canManageBusinessActivities: boolean;

  // 5. Financial & Partner Information
  canViewFinancialReports: boolean;
  canViewPartnerFinancials: boolean;
  canViewAllPartners: boolean;
  canEditAllPartners: boolean;
  canSubmitDeposits: boolean;
  canSubmitWithdrawals: boolean;

  // 6. Management & Operational
  canManageStaff: boolean;
  canPublishNotices: boolean;
  canAccessOperationalReports: boolean;
}

export interface PartnerPermissionAudit {
  id: string;
  timestamp: string;
  adminId: string;
  permissionKey: keyof PartnerVisibilityPermissions;
  oldValue: boolean;
  newValue: boolean;
  note?: string;
}

export const DEFAULT_PARTNER_PERMISSIONS: PartnerVisibilityPermissions = {
  canViewMembersDirectory: true,
  canViewMemberProfile: true,
  canRegisterMembers: false,
  canEditMembers: false,
  canViewSensitivePersonalData: false,

  canCollectSavings: false,
  canViewSavingsInfo: true,
  canViewAdmissionFee: true,
  canViewInsuranceFund: true,
  canViewMemberTransactions: true,

  canCollectLoanInstallments: false,
  canViewLoanDetails: true,
  canSubmitLoans: false,

  canViewBusinessReports: true,
  canManageBusinessActivities: false,

  canViewFinancialReports: true,
  canViewPartnerFinancials: true,
  canViewAllPartners: true,
  canEditAllPartners: false,
  canSubmitDeposits: true,
  canSubmitWithdrawals: true,

  canManageStaff: false,
  canPublishNotices: false,
  canAccessOperationalReports: false,
};

export interface PartnerProfitAllocationRecord {
  id: string; // e.g. PAL-1001
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  period: string; // e.g. "জুলাই ২০২৬ - সেপ্টেম্বর ২০২৬"
  allocatedAmount: number;
  allocationDate: string;
  reason: string;
  description: string;
  status: 'POSTED' | 'REVERSED';
  approvedBy: string;
  postedTransactionId?: string;
  reversalReason?: string;
  reversedBy?: string;
  reversedAt?: string;
}

export interface PartnerProfitPaymentRecord {
  id: string; // e.g. PAY-PR-1001
  partnerId: string;
  partnerName: string;
  partnerCode: string;
  paymentDate: string;
  amount: number;
  paymentMethod: PaymentMethod;
  transactionRef: string;
  receiptNumber: string;
  paidBy: string;
  notes?: string;
  status: 'POSTED' | 'REVERSED';
  reversalReason?: string;
  reversedBy?: string;
  reversedAt?: string;
}

export interface PartnerProfileUpdateRequest {
  id: string; // e.g. PUR-1001
  partnerId: string;
  partnerName: string;
  requestDate: string;
  fields: {
    field: string;
    fieldLabel: string;
    oldValue: string;
    newValue: string;
  }[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface PartnerSupportTicket {
  id: string; // e.g. TKT-1001
  partnerId: string;
  partnerName: string;
  subject: string;
  category: 'INVESTMENT' | 'PROFIT' | 'ACCOUNT' | 'PROJECT' | 'OTHER';
  priority: 'NORMAL' | 'HIGH' | 'URGENT';
  message: string;
  createdAt: string;
  status: 'OPEN' | 'RESOLVED';
  reply?: string;
  repliedAt?: string;
  repliedBy?: string;
}

export interface SocietyNotice {
  id: string;
  title: string;
  date: string;
  category: 'GENERAL' | 'FINANCIAL' | 'MEETING' | 'URGENT';
  content: string;
  publishedBy: string;
  isImportant?: boolean;
}

export interface PartnerStatementItem {
  id: string;
  date: string;
  type: 'CAPITAL_DEPOSIT' | 'CAPITAL_RETURN' | 'PROFIT_ALLOCATION' | 'PROFIT_PAYMENT' | 'ADJUSTMENT';
  category: 'CAPITAL' | 'PROFIT';
  description: string;
  reference: string;
  receiptNo?: string;
  debit: number;   // Outflow / payout (e.g. profit paid, capital returned)
  credit: number;  // Inflow / allocation (e.g. capital deposited, profit allocated)
  runningBalance: number;
  runningCapitalBalance: number;
  runningProfitBalance: number;
}

