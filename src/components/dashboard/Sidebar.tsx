import React from 'react';
import {
  LayoutDashboard,
  Users,
  Briefcase,
  Building2,
  BookOpen,
  Coins,
  TrendingUp,
  Bell,
  FileText,
  Settings,
  ShieldAlert,
  HelpCircle,
  User,
  LogOut,
  ChevronLeft,
  ChevronRight,
  UserCog,
  X,
} from 'lucide-react';
import { SidebarSection, Language, Role } from '../../types/dashboard';
import { SystemUser, userService } from '../../services/userService';

interface SidebarProps {
  currentSection: SidebarSection;
  onSelectSection: (section: SidebarSection) => void;
  lang: Language;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile?: () => void;
  isMobileDrawer?: boolean;
  pendingApprovalsCount: number;
  pendingVerificationCount?: number;
  pendingCareCount?: number;
  onLogout: () => void;
  currentRole: Role;
  staffUser?: SystemUser | null;
  somitiNameBn: string;
  somitiNameEn: string;
  logoUrl: string | null;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  lang,
  collapsed,
  onToggleCollapse,
  onCloseMobile,
  isMobileDrawer = false,
  pendingApprovalsCount,
  pendingCareCount = 0,
  onLogout,
  staffUser = null,
  somitiNameBn,
  somitiNameEn,
  logoUrl,
}) => {
  const isBn = lang === 'bn';

  const menuItems = [
    {
      id: 'dashboard' as SidebarSection,
      icon: LayoutDashboard,
      labelBn: 'ড্যাশবোর্ড',
      labelEn: 'Dashboard',
    },
    {
      id: 'members' as SidebarSection,
      icon: Users,
      labelBn: 'সদস্য ব্যবস্থাপনা',
      labelEn: 'Member Management',
    },
    {
      id: 'partners' as SidebarSection,
      icon: Briefcase,
      labelBn: 'পার্টনার ব্যবস্থাপনা',
      labelEn: 'Partner Management',
    },
    {
      id: 'business' as SidebarSection,
      icon: Building2,
      labelBn: 'ব্যবসা ও প্রকল্প',
      labelEn: 'Business & Projects',
    },
    {
      id: 'general_ledger' as SidebarSection,
      icon: BookOpen,
      labelBn: 'হিসাব ও লেজার',
      labelEn: 'Accounts & Ledger',
    },
    {
      id: 'profit_management' as SidebarSection,
      icon: Coins,
      labelBn: 'মুনাফা ব্যবস্থাপনা',
      labelEn: 'Profit Management',
    },
    {
      id: 'reports' as SidebarSection,
      icon: TrendingUp,
      labelBn: 'রিপোর্ট ও বিশ্লেষণ',
      labelEn: 'Reports & Analytics',
    },
    {
      id: 'notices' as SidebarSection,
      icon: Bell,
      labelBn: 'নোটিশ ও বার্তা',
      labelEn: 'Notices & Messages',
    },
    {
      id: 'documents' as SidebarSection,
      icon: FileText,
      labelBn: 'ডকুমেন্ট ও অনুমোদন',
      labelEn: 'Approvals & Docs',
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    },
    {
      id: 'users' as SidebarSection,
      icon: UserCog,
      labelBn: 'ম্যানেজার ও রোল পারমিশন',
      labelEn: 'Managers & Roles',
    },
    {
      id: 'settings' as SidebarSection,
      icon: Settings,
      labelBn: 'সিস্টেম সেটিংস',
      labelEn: 'System Settings',
    },
    {
      id: 'audit_log' as SidebarSection,
      icon: ShieldAlert,
      labelBn: 'অডিট লগ',
      labelEn: 'Audit Log',
    },
    {
      id: 'help' as SidebarSection,
      icon: HelpCircle,
      labelBn: 'কাস্টমার কেয়ার ও লাইভ চ্যাট',
      labelEn: 'Customer Care & Live Chat',
      badge: pendingCareCount > 0 ? pendingCareCount : undefined,
    },
    {
      id: 'profile' as SidebarSection,
      icon: User,
      labelBn: 'প্রোফাইল',
      labelEn: 'Profile',
    },
  ];

  const permittedMenuItems = menuItems.filter((item) =>
    userService.canAccessSection(staffUser, item.id)
  );

  return (
    <aside
      className={`relative flex flex-col bg-[#071329] text-slate-100 border-r border-slate-800/80 select-none z-20 shrink-0 h-full min-h-0 overflow-hidden ${
        isMobileDrawer ? 'w-full' : collapsed ? 'w-20' : 'w-64 xl:w-72'
      }`}
    >
      {/* Top Drawer / Collapse Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800/70 bg-[#061022] shrink-0">
        {isMobileDrawer ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-white p-0.5 shrink-0 overflow-hidden border border-emerald-500/70">
              <img
                src={logoUrl || '/bbl-logo.png'}
                alt="BBL Logo"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-black text-white uppercase tracking-tight block truncate font-display">
                {somitiNameEn}
              </span>
              <span className="text-xs font-semibold text-emerald-400 block truncate font-bengali">
                {somitiNameBn}
              </span>
            </div>
          </div>
        ) : (
          !collapsed && (
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider font-bengali px-2">
              {isBn ? 'মেনু নেভিগেশন' : 'Navigation Menu'}
            </span>
          )
        )}

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label={isBn ? 'মেনু বন্ধ করুন' : 'Close menu'}
            className="min-w-[44px] min-h-[44px] -mr-1.5 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 active:scale-95 transition-transform cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors hidden lg:flex items-center justify-center cursor-pointer ml-auto"
            title={
              collapsed
                ? isBn
                  ? 'মেনু বড় করুন'
                  : 'Expand Sidebar'
                : isBn
                ? 'মেনু ছোট করুন'
                : 'Collapse Sidebar'
            }
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Main Scrollable Navigation List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-1 custom-scrollbar overscroll-contain">
        {permittedMenuItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            currentSection === item.id ||
            (item.id === 'partners' && currentSection === 'partner_capital') ||
            (item.id === 'general_ledger' &&
              (currentSection === 'cashbook' ||
                currentSection === 'chart_of_accounts' ||
                currentSection === 'income_expense' ||
                currentSection === 'insurance' ||
                currentSection === 'admission')) ||
            (item.id === 'documents' &&
              (currentSection === 'approvals' || currentSection === 'verification'));

          return (
            <button
              type="button"
              key={item.id}
              onClick={() => onSelectSection(item.id)}
              className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium transition-colors cursor-pointer touch-manipulation ${
                isActive
                  ? 'bg-[#059669] text-white font-bold shadow-md shadow-emerald-700/25 ring-1 ring-emerald-400/50'
                  : 'text-slate-200 hover:text-white hover:bg-slate-800/75 active:bg-slate-800'
              } ${collapsed && !isMobileDrawer ? 'justify-center px-2' : 'justify-between'}`}
              title={isBn ? item.labelBn : item.labelEn}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                {(!collapsed || isMobileDrawer) && (
                  <span className="truncate font-bengali text-sm tracking-normal">
                    {isBn ? item.labelBn : item.labelEn}
                  </span>
                )}
              </div>
              {(!collapsed || isMobileDrawer) && item.badge !== undefined && item.badge > 0 && (
                <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-400 text-slate-950 font-mono tabular-nums shrink-0">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        {/* Logout Item */}
        <button
          type="button"
          onClick={onLogout}
          className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium transition-colors text-rose-300 hover:text-rose-200 hover:bg-rose-950/40 cursor-pointer mt-2 touch-manipulation ${
            collapsed && !isMobileDrawer ? 'justify-center px-2' : ''
          }`}
          title={isBn ? 'লগআউট' : 'Logout'}
        >
          <LogOut className="w-4 h-4 shrink-0 text-rose-400" />
          {(!collapsed || isMobileDrawer) && (
            <span className="truncate font-bengali text-sm font-bold">
              {isBn ? 'লগআউট' : 'Logout'}
            </span>
          )}
        </button>
      </div>

      {/* Bottom BBL Somiti Brand Card (Compact on mobile drawer) */}
      {(!collapsed || isMobileDrawer) && (
        <div className="p-3 m-2.5 rounded-2xl bg-gradient-to-br from-[#0A1A38] via-[#0E244D] to-[#0A1835] border border-blue-900/60 shadow-md text-center shrink-0">
          <p className="text-xs font-bold text-white font-bengali tracking-tight">
            {isBn ? '“সততা, সেবা, একতা, প্রগতি”' : '“Honesty, Service, Unity, Progress”'}
          </p>
          {!isMobileDrawer && (
            <div className="my-2 flex items-center justify-center">
              <svg className="w-20 h-10 text-amber-400" viewBox="0 0 100 50" fill="none">
                <rect x="10" y="35" width="8" height="15" rx="2" fill="#F59E0B" opacity="0.6" />
                <rect x="25" y="27" width="8" height="23" rx="2" fill="#F59E0B" opacity="0.75" />
                <rect x="40" y="20" width="8" height="30" rx="2" fill="#F59E0B" opacity="0.85" />
                <rect x="55" y="12" width="8" height="38" rx="2" fill="#F59E0B" opacity="0.95" />
                <rect x="70" y="5" width="8" height="45" rx="2" fill="#FBBF24" />
                <path d="M10 40 L28 30 L44 24 L59 15 L78 6" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <polygon points="74,4 82,5 80,13" fill="#FEF08A" />
              </svg>
            </div>
          )}
          <h3 className="text-sm font-black text-white uppercase tracking-wider font-display mt-1">
            {somitiNameEn || 'BBL SOMITI'}
          </h3>
          <p className="text-xs font-bold text-emerald-400 font-bengali">
            {isBn ? 'প্রতিষ্ঠা: ০১ জুন ২০২৬' : 'Established: 01 June 2026'}
          </p>
        </div>
      )}
    </aside>
  );
};
