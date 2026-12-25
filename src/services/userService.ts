import { SidebarSection } from '../types/dashboard';
import { emitLocalStorageMutation } from '../utils/cloudSyncBus';
import { sanitizeAuthorityLabel } from '../utils/authorityLabel';

export type PermissionAction = 
  | 'VIEW' 
  | 'ADD' 
  | 'EDIT' 
  | 'DELETE' 
  | 'APPROVE' 
  | 'REJECT' 
  | 'EXPORT' 
  | 'PRINT';

export type SystemModuleKey = 
  | 'dashboard'
  | 'members'
  | 'loans'
  | 'partners'
  | 'savings'
  | 'business'
  | 'accounting'
  | 'approvals'
  | 'reports'
  | 'notices'
  | 'users'
  | 'settings';

export interface ModulePermission {
  moduleKey: SystemModuleKey;
  moduleNameBn: string;
  moduleNameEn: string;
  actions: Record<PermissionAction, boolean>;
}

export interface SystemRoleConfig {
  id: string;
  nameBn: string;
  nameEn: string;
  descriptionBn: string;
  isSystemDefault: boolean;
  color: string;
  permissions: Record<SystemModuleKey, Record<PermissionAction, boolean>>;
}

export interface SystemUser {
  id: string; // e.g. USR-001
  username: string;
  fullName: string;
  phone: string;
  email: string;
  roleId: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  passwordHash?: string;
  linkedMemberId?: string;
  linkedPartnerId?: string;
  profilePhotoUrl?: string;
  createdDate: string;
  lastLogin?: string;
}

export async function hashStaffPassword(password: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
      const msgBuffer = new TextEncoder().encode(password);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < password.length; i++) {
    const ch = password.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'fb_' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const SIDEBAR_MODULE_MAP: Record<SidebarSection, SystemModuleKey | null> = {
  dashboard: 'dashboard',
  members: 'members',
  member_deposit: 'savings',
  partners: 'partners',
  partner_capital: 'partners',
  profit_management: 'partners',
  loans: 'loans',
  savings: 'savings',
  dps: 'savings',
  insurance: 'accounting',
  admission: 'members',
  verification: 'approvals',
  approvals: 'approvals',
  cashbook: 'accounting',
  chart_of_accounts: 'accounting',
  general_ledger: 'accounting',
  transactions: 'accounting',
  income_expense: 'accounting',
  business: 'business',
  reports: 'reports',
  documents: 'approvals',
  notices: 'notices',
  users: 'users',
  audit_log: 'reports',
  settings: 'settings',
  sheets_schema: 'settings',
  help: null,
  profile: null,
};

const ALL_ACTIONS: PermissionAction[] = ['VIEW', 'ADD', 'EDIT', 'DELETE', 'APPROVE', 'REJECT', 'EXPORT', 'PRINT'];

const ALL_MODULES: { key: SystemModuleKey; nameBn: string; nameEn: string }[] = [
  { key: 'dashboard', nameBn: 'মূল ড্যাশবোর্ড', nameEn: 'Dashboard Overview' },
  { key: 'members', nameBn: 'সদস্য ব্যবস্থাপনা', nameEn: 'Members Management' },
  { key: 'loans', nameBn: 'ঋণ ও কিস্তি কার্যক্রম', nameEn: 'Loans & Installments' },
  { key: 'partners', nameBn: 'অংশীদার ও মূলধন', nameEn: 'Partners & Capital' },
  { key: 'savings', nameBn: 'সঞ্চয় ও ডিপিএস হিসাব', nameEn: 'Savings & DPS Accounts' },
  { key: 'business', nameBn: 'ব্যবসায়িক প্রকল্প কেন্দ্র', nameEn: 'Business Projects' },
  { key: 'accounting', nameBn: 'হিসাব ও খতিয়ান (লেজার)', nameEn: 'Accounting & Ledger' },
  { key: 'approvals', nameBn: 'অনুমোদন ও পেমেন্ট যাচাই', nameEn: 'Approvals & Verification' },
  { key: 'reports', nameBn: 'আর্থিক অডিট রিপোর্ট', nameEn: 'Financial Reports' },
  { key: 'notices', nameBn: 'নোটিশ ও ঘোষণা', nameEn: 'Notices & Announcements' },
  { key: 'users', nameBn: 'ব্যবহারকারী ও রোল নিয়ন্ত্রণ', nameEn: 'Users & Roles' },
  { key: 'settings', nameBn: 'সিস্টেম সেটিংস ও ব্র্যান্ডিং', nameEn: 'System Settings' },
];

function createPermissionsRecord(full: boolean): Record<SystemModuleKey, Record<PermissionAction, boolean>> {
  const result: any = {};
  for (const m of ALL_MODULES) {
    result[m.key] = {
      VIEW: full,
      ADD: full,
      EDIT: full,
      DELETE: full,
      APPROVE: full,
      REJECT: full,
      EXPORT: full,
      PRINT: full,
    };
  }
  return result;
}

const DEFAULT_ROLES: SystemRoleConfig[] = [
  {
    id: 'SUPER_ADMIN',
    nameBn: 'প্রতিষ্ঠাতা ও প্রধান পরিচালক',
    nameEn: 'Founder & Chief Director',
    descriptionBn: 'সিস্টেমের সমস্ত মডিউল, ব্যালেন্স, সেটিংস এবং রোল নির্ধারণে পূর্ণ ক্ষমতা।',
    isSystemDefault: true,
    color: 'emerald',
    permissions: createPermissionsRecord(true),
  },
  {
    id: 'ADMIN',
    nameBn: 'সাধারণ সম্পাদক / পরিচালনা পর্ষদ',
    nameEn: 'General Secretary / Managing Board',
    descriptionBn: 'দৈনিক কার্যক্রম পরিচালনা, অনুমোদন, হিসাব ও সদস্য তথ্য পরিবর্তনের অধিকার।',
    isSystemDefault: true,
    color: 'blue',
    permissions: (() => {
      const p = createPermissionsRecord(true);
      p.settings.DELETE = false;
      p.users.DELETE = false;
      return p;
    })(),
  },
  {
    id: 'MANAGER',
    nameBn: 'শাখা ব্যবস্থাপক (ম্যানেজার)',
    nameEn: 'Branch Manager',
    descriptionBn: 'সদস্য ভর্তি, ঋণ অনুমোদন প্রস্তুতি, ক্যাশ যাচাই ও নোটিশ জারি।',
    isSystemDefault: true,
    color: 'indigo',
    permissions: (() => {
      const p = createPermissionsRecord(false);
      p.dashboard = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: true, PRINT: true };
      p.members = { VIEW: true, ADD: true, EDIT: true, DELETE: false, APPROVE: true, REJECT: true, EXPORT: true, PRINT: true };
      p.loans = { VIEW: true, ADD: true, EDIT: true, DELETE: false, APPROVE: true, REJECT: false, EXPORT: true, PRINT: true };
      p.savings = { VIEW: true, ADD: true, EDIT: true, DELETE: false, APPROVE: true, REJECT: false, EXPORT: true, PRINT: true };
      p.approvals = { VIEW: true, ADD: true, EDIT: true, DELETE: false, APPROVE: true, REJECT: true, EXPORT: true, PRINT: true };
      p.reports = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: true, PRINT: true };
      p.notices = { VIEW: true, ADD: true, EDIT: true, DELETE: false, APPROVE: true, REJECT: false, EXPORT: false, PRINT: true };
      return p;
    })(),
  },
  {
    id: 'ACCOUNTANT',
    nameBn: 'হিসাবরক্ষক (অ্যাকাউন্ট্যান্ট)',
    nameEn: 'Accountant',
    descriptionBn: 'ভাউচার পোস্টিং, ক্যাশ বুক এন্ট্রি, লেজার সমন্বয় ও আর্থিক স্টেটমেন্ট প্রিন্ট।',
    isSystemDefault: true,
    color: 'amber',
    permissions: (() => {
      const p = createPermissionsRecord(false);
      p.dashboard.VIEW = true;
      p.accounting = { VIEW: true, ADD: true, EDIT: true, DELETE: false, APPROVE: false, REJECT: false, EXPORT: true, PRINT: true };
      p.reports = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: true, PRINT: true };
      p.members.VIEW = true;
      p.loans.VIEW = true;
      p.savings.VIEW = true;
      return p;
    })(),
  },
  {
    id: 'LOAN_OFFICER',
    nameBn: 'ঋণ ও মাঠ কর্মকর্তা (লোন অফিসার)',
    nameEn: 'Loan & Field Officer',
    descriptionBn: 'মাঠ থেকে কিস্তি সংগ্রহ, নতুন ঋণ আবেদন গ্রহণ ও সঞ্চয় কালেকশন দাখিল।',
    isSystemDefault: true,
    color: 'teal',
    permissions: (() => {
      const p = createPermissionsRecord(false);
      p.dashboard.VIEW = true;
      p.members = { VIEW: true, ADD: true, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      p.loans = { VIEW: true, ADD: true, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      p.savings = { VIEW: true, ADD: true, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      return p;
    })(),
  },
  {
    id: 'PARTNER',
    nameBn: 'অংশীদার / পার্টনার',
    nameEn: 'Investor Partner',
    descriptionBn: 'নিজস্ব মূলধন, মুনাফা বন্টন, ব্যবসার স্টেটমেন্ট ও অংশীদারি চুক্তি দর্শন।',
    isSystemDefault: true,
    color: 'purple',
    permissions: (() => {
      const p = createPermissionsRecord(false);
      p.dashboard.VIEW = true;
      p.partners = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: true, PRINT: true };
      p.business = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      p.notices = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      return p;
    })(),
  },
  {
    id: 'MEMBER',
    nameBn: 'সাধারণ সদস্য (গ্রাহক)',
    nameEn: 'General Member',
    descriptionBn: 'শুধুমাত্র নিজের ব্যক্তিগত সঞ্চয়, লোন কিস্তি ও রসিদ ডাউনলোড করতে পারে।',
    isSystemDefault: true,
    color: 'sky',
    permissions: (() => {
      const p = createPermissionsRecord(false);
      p.dashboard.VIEW = true;
      p.members = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      p.loans = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      p.savings = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      p.notices = { VIEW: true, ADD: false, EDIT: false, DELETE: false, APPROVE: false, REJECT: false, EXPORT: false, PRINT: true };
      return p;
    })(),
  },
];

const DEFAULT_USERS: SystemUser[] = [
  {
    id: 'USR-001',
    username: 'admin',
    fullName: 'সমিতি কর্তৃপক্ষ (মাস্টার কন্ট্রোলার)',
    phone: '01700-000000',
    email: 'admin@bblsomiti.org',
    roleId: 'SUPER_ADMIN',
    status: 'ACTIVE',
    createdDate: '2026-06-01',
    lastLogin: 'এইমাত্র সক্রিয়',
  },
];

const STORAGE_KEY_ROLES = 'bbl_system_roles_v2';
const STORAGE_KEY_USERS = 'bbl_system_users_v2';
const SAMPLE_STAFF_IDS = new Set(['USR-002', 'USR-003', 'USR-004', 'USR-005', 'USR-006']);
const PURGE_SAMPLE_STAFF_FLAG = 'bbl_purge_sample_staff_v1';

class UserService {
  private roles: SystemRoleConfig[] = [];
  private users: SystemUser[] = [];

  constructor() {
    this.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('bbl_cloud_sync_updated', () => {
        this.load();
      });
    }
  }

  private load() {
    try {
      const r = localStorage.getItem(STORAGE_KEY_ROLES);
      this.roles = r ? JSON.parse(r) : DEFAULT_ROLES;
      const u = localStorage.getItem(STORAGE_KEY_USERS);
      this.users = u ? JSON.parse(u) : DEFAULT_USERS;
    } catch {
      this.roles = DEFAULT_ROLES;
      this.users = DEFAULT_USERS;
    }

    if (!this.roles || this.roles.length === 0) {
      this.roles = DEFAULT_ROLES;
      this.saveRoles();
    } else {
      let rolesMutated = false;
      this.roles = this.roles.map((role) => {
        if (role.id === 'SUPER_ADMIN' && /সুপার|super\s*admin|এডমিন|অ্যাডমিন/i.test(role.nameBn || '')) {
          rolesMutated = true;
          return { ...role, nameBn: 'প্রতিষ্ঠাতা ও প্রধান পরিচালক', nameEn: 'Founder & Chief Director' };
        }
        if (role.id === 'ADMIN' && /এডমিন|অ্যাডমিন|admin/i.test(role.nameBn || '')) {
          rolesMutated = true;
          return { ...role, nameBn: 'সাধারণ সম্পাদক / পরিচালনা পর্ষদ', nameEn: 'General Secretary / Managing Board' };
        }
        const cleanedBn = sanitizeAuthorityLabel(role.nameBn, role.nameBn);
        const cleanedEn = sanitizeAuthorityLabel(role.nameEn, role.nameEn);
        if (cleanedBn !== role.nameBn || cleanedEn !== role.nameEn) {
          rolesMutated = true;
          return { ...role, nameBn: cleanedBn, nameEn: cleanedEn };
        }
        return role;
      });
      if (rolesMutated) this.saveRoles();
    }
    if (!this.users || this.users.length === 0) {
      this.users = DEFAULT_USERS;
      this.saveUsers();
    } else {
      let usersMutated = false;
      this.users = this.users.map((user) => {
        const cleanedName = sanitizeAuthorityLabel(user.fullName, 'সমিতি কর্তৃপক্ষ');
        if (cleanedName !== user.fullName) {
          usersMutated = true;
          return { ...user, fullName: cleanedName };
        }
        return user;
      });
      if (usersMutated) this.saveUsers();
    }

    try {
      if (!localStorage.getItem(PURGE_SAMPLE_STAFF_FLAG)) {
        const cleaned = this.users.filter(
          (user) => !(SAMPLE_STAFF_IDS.has(user.id) && !user.passwordHash)
        );
        if (cleaned.length !== this.users.length) {
          this.users = cleaned.length > 0 ? cleaned : DEFAULT_USERS;
          this.saveUsers();
        }
        localStorage.setItem(PURGE_SAMPLE_STAFF_FLAG, 'true');
      }
    } catch {}
  }

  private saveRoles() {
    try {
      localStorage.setItem(STORAGE_KEY_ROLES, JSON.stringify(this.roles));
      emitLocalStorageMutation(STORAGE_KEY_ROLES);
    } catch {}
  }

  private saveUsers() {
    try {
      localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(this.users));
      emitLocalStorageMutation(STORAGE_KEY_USERS);
    } catch {}
  }

  public getModules() {
    return ALL_MODULES;
  }

  public getActions() {
    return ALL_ACTIONS;
  }

  public getAllRoles(): SystemRoleConfig[] {
    return [...this.roles];
  }

  public getRoleById(roleId: string): SystemRoleConfig | undefined {
    return this.roles.find((r) => r.id === roleId);
  }

  public getAllUsers(): SystemUser[] {
    return [...this.users];
  }

  public getUserById(id: string): SystemUser | undefined {
    return this.users.find((u) => u.id === id || u.username === id);
  }

  public saveRole(role: SystemRoleConfig) {
    const idx = this.roles.findIndex((r) => r.id === role.id);
    if (idx >= 0) {
      this.roles[idx] = role;
    } else {
      this.roles.push(role);
    }
    this.saveRoles();
  }

  public deleteRole(roleId: string): { success: boolean; message: string } {
    const r = this.roles.find((item) => item.id === roleId);
    if (!r) return { success: false, message: 'রোল পাওয়া যায়নি' };
    if (r.isSystemDefault) return { success: false, message: 'ডিফল্ট সিস্টেম রোল মুছে ফেলা সম্ভব নয়' };

    const assignedCount = this.users.filter((u) => u.roleId === roleId).length;
    if (assignedCount > 0) {
      return { success: false, message: `এই রোলে বর্তমানে ${assignedCount} জন ব্যবহারকারী নিযুক্ত আছেন। প্রথমে তাদের রোল পরিবর্তন করুন।` };
    }

    this.roles = this.roles.filter((item) => item.id !== roleId);
    this.saveRoles();
    return { success: true, message: 'কাস্টম রোল সফলভাবে মুছে ফেলা হয়েছে' };
  }

  public saveUser(user: SystemUser) {
    const idx = this.users.findIndex((u) => u.id === user.id);
    if (idx >= 0) {
      this.users[idx] = user;
    } else {
      this.users.unshift(user);
    }
    this.saveUsers();
  }

  public deleteUser(userId: string): { success: boolean; message: string } {
    const u = this.users.find((item) => item.id === userId);
    if (!u) return { success: false, message: 'ব্যবহারকারী পাওয়া যায়নি' };
    if (u.roleId === 'SUPER_ADMIN') {
      return { success: false, message: 'মাস্টার কন্ট্রোলার অ্যাকাউন্ট মুছে ফেলা যাবে না' };
    }

    this.users = this.users.filter((item) => item.id !== userId);
    this.saveUsers();
    return { success: true, message: 'ব্যবহারকারী সফলভাবে সরানো হয়েছে' };
  }

  public checkPermission(user: SystemUser, moduleKey: SystemModuleKey, action: PermissionAction): boolean {
    const role = this.getRoleById(user.roleId);
    if (!role) return false;
    if (role.id === 'SUPER_ADMIN') return true;
    return Boolean(role.permissions?.[moduleKey]?.[action]);
  }

  public canAccessSection(user: SystemUser | null, section: SidebarSection): boolean {
    if (!user || user.roleId === 'SUPER_ADMIN') return true;
    const moduleKey = SIDEBAR_MODULE_MAP[section];
    if (!moduleKey) return true;
    return this.checkPermission(user, moduleKey, 'VIEW');
  }

  public async verifyStaffLogin(
    identifier: string,
    password: string
  ): Promise<{ success: boolean; user?: SystemUser; role?: SystemRoleConfig; message: string }> {
    this.load();
    const cleanId = identifier.trim().toLowerCase();
    const cleanPhone = identifier.replace(/[-\s]/g, '');

    const user = this.users.find(
      (u) =>
        u.roleId !== 'SUPER_ADMIN' &&
        u.roleId !== 'MEMBER' &&
        u.roleId !== 'PARTNER' &&
        (u.username.toLowerCase() === cleanId ||
          u.id.toLowerCase() === cleanId ||
          u.phone.replace(/[-\s]/g, '') === cleanPhone)
    );

    if (!user) {
      return { success: false, message: 'স্টাফ বা ম্যানেজার অ্যাকাউন্ট পাওয়া যায়নি।' };
    }

    if (user.status !== 'ACTIVE') {
      return { success: false, message: 'এই অফিস / ম্যানেজার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত বা নিষ্ক্রিয়।' };
    }

    if (user.passwordHash) {
      const hashed = await hashStaffPassword(password);
      if (hashed !== user.passwordHash) {
        return { success: false, message: 'পাসওয়ার্ড সঠিক নয়।' };
      }
    } else if (password !== 'manager123') {
      return { success: false, message: 'পাসওয়ার্ড সঠিক নয়।' };
    }

    user.lastLogin = new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    this.saveUsers();

    const role = this.getRoleById(user.roleId);
    return { success: true, user, role, message: 'সফলভাবে লগইন সম্পন্ন হয়েছে।' };
  }
}

export const userService = new UserService();
