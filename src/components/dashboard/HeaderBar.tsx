import React, { useState } from 'react';
import {
  Menu,
  Globe,
  Bell,
  Calendar,
  ShieldCheck,
  ChevronDown,
  User,
  LogOut,
  Settings,
  Sparkles,
} from 'lucide-react';
import { SidebarSection, Language, DateRange, DataMode, Role } from '../../types/dashboard';
import { SystemUser, userService } from '../../services/userService';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { CloudSyncButton } from '../common/CloudSyncButton';
import { useMobileDrawer } from '../common/MobileDrawerPortal';
import { sanitizeAuthorityLabel } from '../../utils/authorityLabel';

const AdminMobileMenuTrigger: React.FC<{ isBn: boolean; onOpenMobileMenu?: () => void }> = ({
  isBn,
  onOpenMobileMenu,
}) => {
  const { isOpen, toggleDrawer } = useMobileDrawer();
  return (
    <button
      type="button"
      onClick={() => {
        toggleDrawer();
        onOpenMobileMenu?.();
      }}
      aria-expanded={isOpen}
      aria-label={isBn ? 'মেনু খুলুন' : 'Open mobile navigation'}
      className="min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center rounded-xl text-slate-200 hover:text-white hover:bg-slate-800 active:scale-95 active:bg-slate-700 lg:hidden cursor-pointer shrink-0 transition-transform touch-manipulation"
    >
      <Menu className="w-6 h-6" />
    </button>
  );
};

interface HeaderBarProps {
  currentSection: SidebarSection;
  lang: Language;
  onToggleLang: () => void;
  dateRange: DateRange;
  onChangeDateRange: (range: DateRange) => void;
  dataMode: DataMode;
  onToggleDataMode: () => void;
  pendingCount: number;
  onOpenQuickActions: () => void;
  onOpenMobileMenu?: () => void;
  mobileMenuOpen?: boolean;
  onOpenApprovals: () => void;
  currentRole: Role;
  staffUser?: SystemUser | null;
  somitiNameBn?: string;
  somitiNameEn?: string;
  logoUrl?: string | null;
  onSelectSection?: (section: SidebarSection) => void;
  onLogout?: () => void;
  onOpenAiCopilot?: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  lang,
  onToggleLang,
  pendingCount,
  onOpenMobileMenu,
  onOpenApprovals,
  staffUser = null,
  somitiNameBn = 'বহুমুখী সমবায় সমিতি',
  somitiNameEn = 'BBL SOMITI',
  logoUrl,
  onSelectSection,
  onLogout,
  onOpenAiCopilot,
}) => {
  const isBn = lang === 'bn';
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const staffRoleObj = staffUser ? userService.getRoleById(staffUser.roleId) : null;
  const displayName = staffUser
    ? sanitizeAuthorityLabel(staffUser.fullName)
    : isBn
    ? 'সমিতি কর্তৃপক্ষ'
    : 'Managing Authority';
  const displayRoleTitle = staffUser
    ? sanitizeAuthorityLabel(staffRoleObj?.nameBn || staffUser.roleId)
    : isBn
    ? 'প্রধান পরিচালনা কেন্দ্র'
    : 'Central Operations';

  return (
    <header className="sticky top-0 z-30 bg-[#0C182F] text-white border-b border-slate-800/80 shadow-md">
      <div className="relative px-2 sm:px-6 h-12 sm:h-16 max-w-[1680px] mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Left: Mobile 3-Line Menu Trigger + Brand Emblem */}
        <div className="flex items-center gap-1.5 sm:gap-3.5 flex-1 min-w-0">
          <AdminMobileMenuTrigger isBn={isBn} onOpenMobileMenu={onOpenMobileMenu} />

          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white p-0.5 shadow-sm flex items-center justify-center shrink-0 border-2 border-emerald-500/80 overflow-hidden">
              <img
                src={logoUrl || '/bbl-logo.png'}
                alt="BBL Logo"
                className="w-full h-full object-contain rounded-full"
              />
            </div>

            <div className="min-w-0 flex-1">
              <h1 className="text-xs sm:text-base font-extrabold tracking-tight text-white font-display uppercase leading-tight truncate">
                {somitiNameEn}
              </h1>
              <p className="text-[11px] sm:text-xs font-semibold text-emerald-400 font-bengali leading-tight truncate">
                {somitiNameBn}
              </p>
            </div>
          </div>

          <div className="hidden md:block h-7 w-[1px] bg-slate-700/60 shrink-0 mx-1" />

          <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-emerald-500/30">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/40">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-white block leading-tight font-bengali">
                {staffUser ? displayRoleTitle : isBn ? 'ব্যবস্থাপনা ও পরিচালনা ড্যাশবোর্ড' : 'CENTRAL MANAGEMENT DASHBOARD'}
              </span>
              <span className="text-xs text-emerald-300 font-bengali leading-tight block opacity-90">
                {staffUser
                  ? isBn
                    ? 'অনুমোদিত পারমিশন সক্রিয়'
                    : 'Role-Based Access Active'
                  : isBn
                  ? 'সম্পূর্ণ নিয়ন্ত্রণ ও পর্যবেক্ষণ'
                  : 'Full Control & Monitoring'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Actions & Profile */}
        <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
          <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 text-xs font-bold font-bengali">
            <Calendar className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span>
              {isBn
                ? `আজ: ${new Intl.DateTimeFormat('bn-BD', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())}`
                : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())}
            </span>
          </div>

          <CloudSyncButton lang={lang} compact onDarkHeader />

          {onOpenAiCopilot && (
            <button
              type="button"
              onClick={onOpenAiCopilot}
              className="hidden sm:flex min-h-[36px] items-center gap-1.5 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 hover:text-white text-xs font-extrabold border border-emerald-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={isBn ? 'অফিস ও পার্টনার AI সহকারী খুলুন' : 'Open Management AI Co-Pilot'}
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-bengali">{isBn ? 'AI সহকারী' : 'AI Co-Pilot'}</span>
            </button>
          )}

          <div className="hidden sm:block">
            <PWAInstallButton lang={lang} compact />
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[36px] flex items-center gap-1 px-2 sm:px-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-200 hover:text-white text-[11px] sm:text-xs font-bold border border-slate-700/80 transition-colors cursor-pointer"
            title={isBn ? 'ভাষা পরিবর্তন করুন' : 'Switch Language'}
          >
            <Globe className="w-3.5 h-3.5 text-blue-400" />
            <span>{isBn ? 'English' : 'বাংলা'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenApprovals}
            className="relative min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700/80 transition-colors cursor-pointer"
            title={isBn ? `${pendingCount}টি অপেক্ষমাণ রিকোয়েস্ট` : `${pendingCount} Pending Requests`}
          >
            <Bell className="w-4 h-4" />
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#0C182F] tabular-nums">
                {pendingCount}
              </span>
            )}
          </button>

          {/* Profile Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
              className="min-h-[36px] flex items-center gap-2 px-1 sm:px-2.5 py-1 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-100 transition-colors cursor-pointer"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 ring-2 ring-blue-500/40 shrink-0 flex items-center justify-center">
                <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
              </div>

              <div className="hidden sm:block text-left min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-white leading-tight font-bengali truncate">
                    {displayName}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <span className="text-xs text-slate-400 font-bengali leading-tight block">
                  {displayRoleTitle}
                </span>
              </div>
            </button>

            {profileDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setProfileDropdownOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-[#0F172A] border border-slate-700 shadow-2xl py-2 z-50 text-sm font-bengali animate-fadeIn">
                  <div className="px-4 py-2.5 border-b border-slate-800">
                    <p className="font-bold text-white text-sm">{displayName}</p>
                    <p className="text-xs text-emerald-400 font-mono mt-0.5 truncate">
                      {staffUser ? staffUser.email : 'bblsomiti26info@gmail.com'}
                    </p>
                    <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-900/60 text-emerald-300 text-xs font-bold border border-emerald-700/50">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span>{displayRoleTitle}</span>
                    </div>
                  </div>

                  {(!staffUser || userService.checkPermission(staffUser, 'settings', 'VIEW')) && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        onSelectSection?.('settings');
                      }}
                      className="w-full px-4 py-2.5 min-h-[44px] text-left text-slate-200 hover:text-white hover:bg-slate-800 flex items-center gap-2.5 text-xs font-bold cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-blue-400 shrink-0" />
                      <span>{isBn ? 'সিস্টেম ও ব্র্যান্ডিং সেটিংস' : 'System & Branding Settings'}</span>
                    </button>
                  )}

                  {(!staffUser || userService.checkPermission(staffUser, 'approvals', 'VIEW')) && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDropdownOpen(false);
                        onSelectSection?.('approvals');
                      }}
                      className="w-full px-4 py-2.5 min-h-[44px] text-left text-slate-200 hover:text-white hover:bg-slate-800 flex items-center gap-2.5 text-xs font-bold cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {isBn
                          ? `পেন্ডিং অনুমোদন কেন্দ্র (${pendingCount || 0})`
                          : `Pending Approvals (${pendingCount || 0})`}
                      </span>
                    </button>
                  )}

                  <div className="my-1 border-t border-slate-800" />

                  <button
                    type="button"
                    onClick={() => {
                      setProfileDropdownOpen(false);
                      onLogout?.();
                    }}
                    className="w-full px-4 py-2.5 min-h-[44px] text-left text-rose-400 hover:text-white hover:bg-rose-900/40 flex items-center gap-2.5 text-xs font-bold cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{isBn ? 'লগআউট / লগইন পেজে ফিরুন' : 'Logout / Back to Sign In'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
