import React, { useState, useEffect, useMemo } from 'react';
import {
  SidebarSection,
  Language,
  DateRange,
  DataMode,
  Role,
  BrandingSettings,
  FinancialFormulaConfig,
  FinancialState,
  TransactionRecord,
  ApprovalRequest,
} from '../../types/dashboard';
import { Sidebar } from './Sidebar';
import { HeaderBar } from './HeaderBar';
import { DashboardMainView } from './DashboardMainView';
import { SettingsView } from './SettingsView';
import { ModuleDetailView } from './ModuleDetailView';
import { QuickActionsModal } from './QuickActionsModal';
import { GoogleSheetsSchemaModal } from './GoogleSheetsSchemaModal';
import { AdminMemberDashboard } from './members/AdminMemberDashboard';
import { MemberProfileDetail } from './members/MemberProfileDetail';
import { AdminPaymentApprovalsView } from './members/AdminPaymentApprovalsView';
import { PaymentVerificationView } from './payments/PaymentVerificationView';
import { DatabaseAuditModal } from './DatabaseAuditModal';
import { ReceiptModal } from '../common/ReceiptModal';
import { memberService } from '../../services/memberService';
import { partnerService } from '../../services/partnerService';
import { partnerFinancialService } from '../../services/partnerFinancialService';
import { partnerApplicationService } from '../../services/partnerApplicationService';
import { OfficialReceipt } from '../../types/member';
import { UsersRolesView } from './users/UsersRolesView';
import { PartnerManagementView } from './partners/PartnerManagementView';
import { ProfitManagementView } from './profit/ProfitManagementView';
import { ReportsAnalyticsView } from './reports/ReportsAnalyticsView';
import { BusinessCenterView } from './business/BusinessCenterView';
import { NoticesView } from './notices/NoticesView';
import { FundAccountingView } from './accounting/FundAccountingView';
import { MemberDepositCollectionCenter } from './members/MemberDepositCollectionCenter';
import { LoansManagementView } from './members/LoansManagementView';
import { SystemUser, userService } from '../../services/userService';
import { LiveNoticeToast } from '../common/LiveNoticeToast';
import { StaffPartnerLiveChatDesk } from '../common/StaffPartnerLiveChatDesk';
import { AdminAiCopilot } from './AdminAiCopilot';
import { customerCareService, ResponderRole } from '../../services/customerCareService';
import {
  MobileDrawerProvider,
  MobileDrawerPortal,
  useMobileDrawer,
} from '../common/MobileDrawerPortal';
import {
  CheckCircle2,
  KeyRound,
  LayoutDashboard,
  Users,
  ShieldCheck,
  BookOpen,
  Menu,
} from 'lucide-react';

const REQUEST_MUTATION_KEYS = new Set([
  'bbl_somiti_payment_requests_v1',
  'bbl_somiti_loan_requests_v1',
  'bbl_somiti_profile_requests_v1',
  'bbl_somiti_admission_requests_v1',
  'bbl_partner_payments_v3',
  'bbl_partner_withdrawals_v1',
  'bbl_partner_profile_requests_v1',
  'bbl_partner_support_tickets_v1',
  'bbl_partner_applications_v1',
]);

const AdminMobileBottomMenuBtn: React.FC<{ lang: Language }> = ({ lang }) => {
  const { isOpen, openDrawer } = useMobileDrawer();
  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-expanded={isOpen}
      className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer touch-manipulation ${
        isOpen ? 'text-emerald-700 font-bold' : 'text-slate-500'
      }`}
    >
      <Menu className="w-5 h-5" />
      <span className="text-xs leading-tight font-bengali">
        {lang === 'bn' ? 'মেনু' : 'Menu'}
      </span>
    </button>
  );
};

interface AdminMobileDrawerProps {
  currentSection: SidebarSection;
  onSelectSection: (section: SidebarSection) => void;
  lang: Language;
  pendingApprovalsCount: number;
  pendingCareCount: number;
  onLogout: () => void;
  currentRole: Role;
  staffUser: SystemUser | null;
  somitiNameBn: string;
  somitiNameEn: string;
  logoUrl: string | null;
}

const AdminMobileDrawer: React.FC<AdminMobileDrawerProps> = ({
  currentSection,
  onSelectSection,
  lang,
  pendingApprovalsCount,
  pendingCareCount,
  onLogout,
  currentRole,
  staffUser,
  somitiNameBn,
  somitiNameEn,
  logoUrl,
}) => {
  const { closeDrawer } = useMobileDrawer();
  return (
    <MobileDrawerPortal
      drawerBgClass="bg-[#071329]"
      hideBelowClass="lg:hidden"
      ariaLabel={lang === 'bn' ? 'মূল নেভিগেশন মেনু' : 'Main Navigation Menu'}
    >
      <Sidebar
        currentSection={currentSection}
        onSelectSection={(sec) => {
          closeDrawer();
          onSelectSection(sec);
        }}
        lang={lang}
        collapsed={false}
        isMobileDrawer
        onToggleCollapse={closeDrawer}
        onCloseMobile={closeDrawer}
        pendingApprovalsCount={pendingApprovalsCount}
        pendingVerificationCount={pendingApprovalsCount}
        pendingCareCount={pendingCareCount}
        onLogout={() => {
          closeDrawer();
          onLogout();
        }}
        currentRole={currentRole}
        staffUser={staffUser}
        somitiNameBn={somitiNameBn}
        somitiNameEn={somitiNameEn}
        logoUrl={logoUrl}
      />
    </MobileDrawerPortal>
  );
};

interface DashboardLayoutProps {
  lang: Language;
  onToggleLang: () => void;
  branding: BrandingSettings;
  formulaConfig: FinancialFormulaConfig;
  onSaveBranding: (updated: BrandingSettings) => void;
  onSaveFormulaConfig: (updated: FinancialFormulaConfig) => void;
  financialState: FinancialState;
  onUpdateFinancialState: (updated: FinancialState) => void;
  transactions: TransactionRecord[];
  approvals: ApprovalRequest[];
  dataMode: DataMode;
  onToggleDataMode: () => void;
  onLogout: () => void;
  onAddTransaction: (trx: TransactionRecord) => void;
  onApproveRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
  onRevisionRequest: (id: string) => void;
  onSubmitTransactionRequest: (data: {
    type: string;
    targetId: string;
    amount: number;
    paymentMethod: string;
    reference: string;
    notes: string;
  }) => void;
  staffUser?: SystemUser | null;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  lang,
  onToggleLang,
  branding,
  formulaConfig,
  onSaveBranding,
  onSaveFormulaConfig,
  financialState,
  onUpdateFinancialState,
  transactions,
  approvals,
  dataMode,
  onToggleDataMode,
  onLogout,
  onAddTransaction,
  onApproveRequest,
  onRejectRequest,
  onRevisionRequest,
  onSubmitTransactionRequest,
  staffUser = null,
}) => {
  const [currentSection, setCurrentSection] = useState<SidebarSection>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [dateRange, setDateRange] = useState<DateRange>('month');
  const [showQuickActions, setShowQuickActions] = useState<boolean>(false);
  const [showSheetsSchema, setShowSheetsSchema] = useState<boolean>(false);
  const [showDatabaseAudit, setShowDatabaseAudit] = useState<boolean>(false);
  const [showAiCopilot, setShowAiCopilot] = useState<boolean>(false);

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<OfficialReceipt | null>(null);
  const [pendingRefreshTick, setPendingRefreshTick] = useState(0);

  useEffect(() => {
    const refreshBadges = () => setPendingRefreshTick((t) => t + 1);
    const handleStorageMutated = (ev: Event) => {
      const key = (ev as CustomEvent<{ key?: string }>).detail?.key;
      if (key && REQUEST_MUTATION_KEYS.has(key)) {
        setPendingRefreshTick((t) => t + 1);
      }
    };
    window.addEventListener('bbl_cloud_sync_updated', refreshBadges);
    window.addEventListener('bbl_local_storage_mutated', handleStorageMutated);
    window.addEventListener('bbl_receipts_updated', refreshBadges);
    window.addEventListener('bbl_partners_updated', refreshBadges);
    return () => {
      window.removeEventListener('bbl_cloud_sync_updated', refreshBadges);
      window.removeEventListener('bbl_local_storage_mutated', handleStorageMutated);
      window.removeEventListener('bbl_receipts_updated', refreshBadges);
      window.removeEventListener('bbl_partners_updated', refreshBadges);
    };
  }, []);

  const { pendingPartnerCount, pendingApprovalsCount } = useMemo(() => {
    void pendingRefreshTick;
    const memberCount =
      memberService.getAllPaymentRequests().filter((p) => p.status === 'PENDING').length +
      memberService.getAllLoanRequests().filter((l) => l.status === 'PENDING').length +
      memberService.getAllProfileRequests().filter((p) => p.status === 'PENDING').length +
      memberService.getAllAdmissionRequests().filter((a) => a.status === 'PENDING').length;

    const partnerCount =
      partnerService.getAllPartnerPaymentRequests().filter((p) => p.status === 'PENDING').length +
      partnerService.getAllWithdrawals().filter((w) => w.status === 'PENDING').length +
      partnerService.getAllProfileUpdateRequests().filter((p) => p.status === 'PENDING').length +
      partnerService.getAllSupportTickets().filter((t) => t.status === 'OPEN').length +
      partnerApplicationService
        .getAllApplications()
        .filter((a) =>
          ['PENDING', 'SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED', 'INVESTMENT_VERIFICATION'].includes(
            a.status
          )
        ).length;

    return {
      pendingPartnerCount: partnerCount,
      pendingApprovalsCount: memberCount + partnerCount,
    };
  }, [pendingRefreshTick]);

  const activeRole: Role = (staffUser?.roleId as Role) || 'SUPER_ADMIN';
  const careResponderRole: ResponderRole =
    staffUser?.roleId === 'MANAGER'
      ? 'MANAGER'
      : !staffUser || staffUser.roleId === 'SUPER_ADMIN' || staffUser.roleId === 'ADMIN'
      ? 'ADMIN'
      : 'STAFF';
  const careResponderId = staffUser?.id || 'OFFICE-01';
  const careResponderName = staffUser?.fullName || staffUser?.username || 'সমিতি কর্তৃপক্ষ';
  const [pendingCareCount, setPendingCareCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const syncUnread = () => {
      void customerCareService
        .fetchThreads({ role: careResponderRole, actorId: careResponderId })
        .then((res) => {
          if (!active) return;
          const unread = (res.threads || []).reduce(
            (sum, t) => sum + (t.status !== 'RESOLVED' ? t.unreadForResponders || 0 : 0),
            0
          );
          setPendingCareCount(unread);
        })
        .catch(() => {});
    };
    syncUnread();
    const unsub = customerCareService.subscribeCustomerCareEvents({
      role: careResponderRole,
      actorId: careResponderId,
      onEvent: (ev) => {
        if (ev.type === 'thread_created' || ev.type === 'thread_updated' || ev.type === 'message_added') {
          syncUnread();
        }
      },
    });
    return () => {
      active = false;
      unsub();
    };
  }, [careResponderRole, careResponderId]);

  useEffect(() => {
    if (staffUser && !userService.canAccessSection(staffUser, currentSection)) {
      const candidateSections: SidebarSection[] = [
        'dashboard',
        'members',
        'partners',
        'documents',
        'approvals',
        'general_ledger',
        'loans',
        'savings',
        'notices',
        'reports',
        'business',
        'users',
        'settings',
        'profile',
      ];
      const firstAllowed = candidateSections.find((sec) => userService.canAccessSection(staffUser, sec));
      if (firstAllowed) {
        setCurrentSection(firstAllowed);
      }
    }
  }, [staffUser, currentSection]);

  const handleSelectSection = (section: SidebarSection) => {
    if (!userService.canAccessSection(staffUser, section)) {
      return;
    }
    if (section === 'members') {
      setSelectedMemberId(null);
    }
    if (section === 'sheets_schema') {
      setShowSheetsSchema(true);
    } else {
      setCurrentSection(section);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <MobileDrawerProvider desktopBreakpointPx={1024}>
      <div className="min-h-screen flex flex-col bg-[#F0F4F8] text-[#17212B] font-sans antialiased">
        <LiveNoticeToast
          lang={lang}
          audienceFilter={['ALL', 'STAFF']}
          onActionClick={() => setCurrentSection('approvals')}
        />

        {/* Top Navigation Bar */}
        <HeaderBar
          currentSection={currentSection}
          lang={lang}
          onToggleLang={onToggleLang}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          dataMode={dataMode}
          onToggleDataMode={onToggleDataMode}
          pendingCount={pendingApprovalsCount}
          onOpenQuickActions={() => setShowQuickActions(true)}
          onOpenApprovals={() => handleSelectSection('approvals')}
          currentRole={activeRole}
          staffUser={staffUser}
          somitiNameBn={branding.banglaName}
          somitiNameEn={branding.englishName}
          logoUrl={branding.logoUrl}
          onSelectSection={handleSelectSection}
          onLogout={onLogout}
          onOpenAiCopilot={() => setShowAiCopilot(true)}
        />

        {/* Body Workspace: Desktop Sidebar + Main Content */}
        <div className="flex-1 flex flex-col lg:flex-row min-w-0">
          {/* Desktop Collapsible Sidebar */}
          <div className="hidden lg:flex shrink-0">
            <Sidebar
              currentSection={currentSection}
              onSelectSection={handleSelectSection}
              lang={lang}
              collapsed={sidebarCollapsed}
              onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
              pendingApprovalsCount={pendingApprovalsCount}
              pendingVerificationCount={pendingApprovalsCount}
              pendingCareCount={pendingCareCount}
              onLogout={onLogout}
              currentRole={activeRole}
              staffUser={staffUser}
              somitiNameBn={branding.banglaName}
              somitiNameEn={branding.englishName}
              logoUrl={branding.logoUrl}
            />
          </div>

          <AdminMobileDrawer
            currentSection={currentSection}
            onSelectSection={handleSelectSection}
            lang={lang}
            pendingApprovalsCount={pendingApprovalsCount}
            pendingCareCount={pendingCareCount}
            onLogout={onLogout}
            currentRole={activeRole}
            staffUser={staffUser}
            somitiNameBn={branding.banglaName}
            somitiNameEn={branding.englishName}
            logoUrl={branding.logoUrl}
          />

        {/* Main Viewport Content Area */}
        <main className="flex-1 px-3 py-3.5 sm:p-5 lg:p-6 pb-24 lg:pb-6 min-w-0 max-w-[1680px] mx-auto w-full">
          {currentSection === 'dashboard' && (
            <DashboardMainView
              financialState={financialState}
              onUpdateFinancialState={onUpdateFinancialState}
              transactions={transactions}
              approvals={approvals}
              lang={lang}
              dateRange={dateRange}
              dataMode={dataMode}
              onOpenQuickActions={() => setShowQuickActions(true)}
              onOpenDatabaseAudit={() => setShowDatabaseAudit(true)}
              onApproveRequest={onApproveRequest}
              onRejectRequest={onRejectRequest}
              onRevisionRequest={onRevisionRequest}
              onNavigateTo={handleSelectSection}
            />
          )}

          {currentSection === 'members' && (
            selectedMemberId ? (
              <MemberProfileDetail
                memberId={selectedMemberId}
                lang={lang}
                branding={branding}
                onBack={() => setSelectedMemberId(null)}
                onMemberIdChanged={(newId) => setSelectedMemberId(newId)}
                onAddTransaction={onAddTransaction}
                onViewReceipt={(rNo) => {
                  const r = memberService.getReceiptByNumber(rNo);
                  if (r) setActiveReceipt({ ...r, variant: 'MEMBER' });
                }}
              />
            ) : (
              <AdminMemberDashboard
                lang={lang}
                branding={branding}
                onSelectMember={(id) => setSelectedMemberId(id)}
                onNavigateToApprovals={() => handleSelectSection('approvals')}
              />
            )
          )}

          {(currentSection === 'approvals' || currentSection === 'documents') && (
            <AdminPaymentApprovalsView
              lang={lang}
              initialSector={pendingPartnerCount > 0 ? 'PARTNER' : 'MEMBER'}
              onViewReceipt={(rNo, domain) => {
                const r =
                  domain === 'PARTNER'
                    ? partnerFinancialService.getReceiptByNumber(rNo)
                    : domain === 'MEMBER'
                    ? memberService.getReceiptByNumber(rNo)
                    : memberService.getReceiptByNumber(rNo) || partnerFinancialService.getReceiptByNumber(rNo);
                if (r) {
                  setActiveReceipt(
                    domain ? { ...r, variant: domain } : r
                  );
                }
              }}
            />
          )}

          {currentSection === 'verification' && (
            <PaymentVerificationView
              lang={lang}
              branding={branding}
              onViewReceipt={(rNo, domain) => {
                const r =
                  domain === 'PARTNER'
                    ? partnerFinancialService.getReceiptByNumber(rNo)
                    : domain === 'MEMBER'
                    ? memberService.getReceiptByNumber(rNo)
                    : memberService.getReceiptByNumber(rNo) || partnerFinancialService.getReceiptByNumber(rNo);
                if (r) {
                  setActiveReceipt(
                    domain ? { ...r, variant: domain } : r
                  );
                }
              }}
            />
          )}

          {currentSection === 'settings' && (
            <SettingsView
              branding={branding}
              formulaConfig={formulaConfig}
              onSaveBranding={onSaveBranding}
              onSaveFormulaConfig={onSaveFormulaConfig}
              lang={lang}
            />
          )}

          {currentSection === 'users' && <UsersRolesView lang={lang} />}

          {(currentSection === 'partners' || currentSection === 'partner_capital') && (
            <PartnerManagementView
              lang={lang}
              onViewReceipt={(rNo) => {
                const r = partnerFinancialService.getReceiptByNumber(rNo);
                if (r) setActiveReceipt({ ...r, variant: 'PARTNER' });
              }}
              onAddTransaction={onAddTransaction}
              onNavigateToProfit={() => handleSelectSection('profit_management')}
            />
          )}

          {currentSection === 'profit_management' && (
            <ProfitManagementView
              lang={lang}
              onAddTransaction={onAddTransaction}
              onViewReceipt={(rNo) => {
                const r = partnerFinancialService.getReceiptByNumber(rNo);
                if (r) setActiveReceipt({ ...r, variant: 'PARTNER' });
              }}
            />
          )}

          {currentSection === 'business' && <BusinessCenterView lang={lang} />}

          {currentSection === 'member_deposit' && (
            <MemberDepositCollectionCenter
              lang={lang}
              branding={branding}
              onViewReceipt={(rNo) => {
                const r = memberService.getReceiptByNumber(rNo);
                if (r) setActiveReceipt({ ...r, variant: 'MEMBER' });
              }}
              onAddTransaction={onAddTransaction}
            />
          )}

          {currentSection === 'notices' && <NoticesView lang={lang} />}

          {(currentSection === 'cashbook' ||
            currentSection === 'chart_of_accounts' ||
            currentSection === 'general_ledger' ||
            currentSection === 'income_expense' ||
            currentSection === 'insurance' ||
            currentSection === 'admission') && (
            <FundAccountingView
              financialState={financialState}
              transactions={transactions}
              lang={lang}
              onAddTransaction={onAddTransaction}
              initialSection={currentSection}
            />
          )}

          {currentSection === 'reports' && (
            <ReportsAnalyticsView
              financialState={financialState}
              transactions={transactions}
              lang={lang}
              branding={branding}
              generatedBy={careResponderName}
            />
          )}

          {(currentSection === 'loans' ||
            currentSection === 'savings' ||
            currentSection === 'dps') && (
            <LoansManagementView
              viewMode={currentSection}
              lang={lang}
              branding={branding}
              onViewReceipt={(rNo) => {
                const r = memberService.getReceiptByNumber(rNo);
                if (r) setActiveReceipt({ ...r, variant: 'MEMBER' });
              }}
              onAddTransaction={onAddTransaction}
            />
          )}

          {currentSection === 'profile' && (
            <div className="max-w-3xl mx-auto space-y-5 animate-fadeIn">
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-blue-700 to-indigo-600 text-white font-bold flex items-center justify-center text-xl shadow-md border-2 border-white shrink-0">
                    BB
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 font-display truncate">
                      {lang === 'bn' ? 'সমিতি পরিচালনা পর্ষদ (প্রধান কার্যালয়)' : 'Society Executive Profile'}
                    </h2>
                    <p className="text-xs sm:text-sm font-bold text-emerald-600 font-bengali">
                      {lang === 'bn'
                        ? 'সমিতির শীর্ষ নির্বাহী ক্ষমতা ও আর্থিক অনুমোদনকারী'
                        : 'Chief Executive Authority & Financial Approver'}
                    </p>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">bblsomiti26info@gmail.com</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-sm font-bengali">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 font-bold block text-xs">
                      {lang === 'bn' ? 'নিরাপত্তা রোল:' : 'Security Role:'}
                    </span>
                    <span className="font-extrabold text-slate-900 font-mono text-sm">
                      {lang === 'bn' ? 'প্রধান নির্বাহী কর্তৃপক্ষ (স্তর ১)' : 'Executive Authority (Level 1)'}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 font-bold block text-xs">
                      {lang === 'bn' ? 'দ্বৈত অনুমোদন ক্ষমতা:' : 'Dual Approval Authority:'}
                    </span>
                    <span className="font-extrabold text-emerald-700 text-sm">
                      {lang === 'bn' ? 'অনুমোদিত (সক্রিয়)' : 'Authorized (Active)'}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => handleSelectSection('settings')}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm font-bengali cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন ও সেটিংস' : 'Change Password & Settings'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {currentSection === 'help' && (
            <div className="space-y-4 animate-fadeIn">
              <StaffPartnerLiveChatDesk
                lang={lang}
                responderRole={careResponderRole}
                responderId={careResponderId}
                responderName={careResponderName}
                branding={branding}
                onUnreadCountChange={setPendingCareCount}
                onOpenMemberReceipt={(rNo, mId) => {
                  const r = memberService.getReceiptByNumber(rNo);
                  if (r) {
                    setActiveReceipt({ ...r, variant: 'MEMBER' });
                  } else if (mId) {
                    setSelectedMemberId(mId);
                    handleSelectSection('members');
                  }
                }}
              />
            </div>
          )}

          {currentSection !== 'dashboard' &&
            currentSection !== 'settings' &&
            currentSection !== 'members' &&
            currentSection !== 'member_deposit' &&
            currentSection !== 'loans' &&
            currentSection !== 'savings' &&
            currentSection !== 'dps' &&
            currentSection !== 'approvals' &&
            currentSection !== 'documents' &&
            currentSection !== 'verification' &&
            currentSection !== 'users' &&
            currentSection !== 'partners' &&
            currentSection !== 'partner_capital' &&
            currentSection !== 'profit_management' &&
            currentSection !== 'business' &&
            currentSection !== 'notices' &&
            currentSection !== 'cashbook' &&
            currentSection !== 'chart_of_accounts' &&
            currentSection !== 'general_ledger' &&
            currentSection !== 'reports' &&
            currentSection !== 'income_expense' &&
            currentSection !== 'insurance' &&
            currentSection !== 'admission' &&
            currentSection !== 'help' &&
            currentSection !== 'profile' && (
              <ModuleDetailView
                section={currentSection}
                financialState={financialState}
                transactions={transactions}
                approvals={approvals}
                lang={lang}
                onOpenQuickActions={() => setShowQuickActions(true)}
              />
            )}
        </main>
      </div>

      {/* Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          lang={lang}
          branding={branding}
          canEditMetadata={true}
          onReceiptUpdated={(updated) => {
            setActiveReceipt(updated);
            setPendingRefreshTick((t) => t + 1);
          }}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {/* Desktop Footer (Hidden below lg where fixed bottom mobile bar lives) */}
      <footer className="hidden lg:flex py-2.5 px-6 bg-[#08152D] text-slate-300 border-t border-slate-800/80 text-xs flex-row items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 font-bengali font-bold text-white text-xs">
          <span className="font-extrabold tracking-wide uppercase font-display">
            {lang === 'bn' ? branding.banglaName || 'বহুমুখী সমবায় সমিতি' : branding.englishName || 'BBL SOMITI'}
          </span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-300 font-normal">
            {lang === 'bn' ? `“${branding.tagline || 'সততা, সেবা, একতা, প্রগতি'}”` : '“Honesty, Service, Unity, Progress”'}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              {lang === 'bn'
                ? `${branding.banglaName || 'BBL SOMITI'} দ্বারা পরিচালিত`
                : `Powered by ${branding.englishName || 'BBL SOMITI'}`}
            </span>
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono text-slate-400">{lang === 'bn' ? 'সংস্করণ: ২.০' : 'Version: 2.0'}</span>
        </div>
      </footer>

      {/* Mobile Native Bottom Tab Navigation Bar */}
      <nav
        aria-label={lang === 'bn' ? 'মোবাইল নেভিগেশন' : 'Mobile Navigation'}
        className="fixed bottom-0 left-0 right-0 z-30 lg:hidden bg-white/95 border-t border-slate-200 shadow-[0_-4px_18px_rgba(15,23,42,0.08)] pb-safe print:hidden"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          <button
            type="button"
            onClick={() => handleSelectSection('dashboard')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer touch-manipulation ${
              currentSection === 'dashboard' ? 'text-emerald-700 font-bold' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-xs leading-tight font-bengali">
              {lang === 'bn' ? 'হোম' : 'Home'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSection('members')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer touch-manipulation ${
              currentSection === 'members' ? 'text-emerald-700 font-bold' : 'text-slate-500'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-xs leading-tight font-bengali">
              {lang === 'bn' ? 'সদস্য' : 'Members'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSection('approvals')}
            className={`relative flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer touch-manipulation ${
              currentSection === 'approvals' || currentSection === 'documents'
                ? 'text-emerald-700 font-bold'
                : 'text-slate-500'
            }`}
          >
            <div className="relative">
              <ShieldCheck className="w-5 h-5" />
              {pendingApprovalsCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                  {pendingApprovalsCount}
                </span>
              )}
            </div>
            <span className="text-xs leading-tight font-bengali">
              {lang === 'bn' ? 'অনুমোদন' : 'Approvals'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSection('general_ledger')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 cursor-pointer touch-manipulation ${
              currentSection === 'general_ledger' ||
              currentSection === 'cashbook' ||
              currentSection === 'reports'
                ? 'text-emerald-700 font-bold'
                : 'text-slate-500'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-xs leading-tight font-bengali">
              {lang === 'bn' ? 'হিসাব' : 'Accounts'}
            </span>
          </button>

          <AdminMobileBottomMenuBtn lang={lang} />
        </div>
      </nav>

      {/* Modals */}
      {showQuickActions && (
        <QuickActionsModal
          lang={lang}
          onClose={() => setShowQuickActions(false)}
          onSubmitTransactionRequest={(data) => {
            onSubmitTransactionRequest(data);
            setShowQuickActions(false);
          }}
        />
      )}

      {showSheetsSchema && (
        <GoogleSheetsSchemaModal lang={lang} onClose={() => setShowSheetsSchema(false)} />
      )}

      {showDatabaseAudit && (
        <DatabaseAuditModal
          isOpen={showDatabaseAudit}
          onClose={() => setShowDatabaseAudit(false)}
          lang={lang}
        />
      )}

      <AdminAiCopilot
        lang={lang}
        financialState={financialState}
        transactions={transactions}
        approvals={approvals}
        staffUser={staffUser}
        isOpenExternal={showAiCopilot}
        onOpenExternal={() => setShowAiCopilot(true)}
        onCloseExternal={() => setShowAiCopilot(false)}
        onNavigateSection={handleSelectSection}
        onAddTransaction={onAddTransaction}
        onDataMutated={() => setPendingRefreshTick((t) => t + 1)}
      />
    </div>
    </MobileDrawerProvider>
  );
};
