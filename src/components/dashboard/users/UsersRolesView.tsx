import React, { useState, useEffect } from 'react';
import {
  userService,
  SystemUser,
  SystemRoleConfig,
  SystemModuleKey,
  PermissionAction,
  hashStaffPassword,
} from '../../../services/userService';
import { Language } from '../../../types/dashboard';
import {
  UserCog,
  Shield,
  PlusCircle,
  Search,
  CheckCircle2,
  XCircle,
  Edit,
  Trash2,
  Lock,
  UserCheck,
  Building,
  KeyRound,
  FileCheck2,
} from 'lucide-react';
import { ModalPortal } from '../../common/ModalPortal';

interface UsersRolesViewProps {
  lang: Language;
}

export const UsersRolesView: React.FC<UsersRolesViewProps> = ({ lang }) => {
  const isBn = lang === 'bn';
  const [activeTab, setActiveTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<SystemUser[]>(() => userService.getAllUsers());
  const [roles, setRoles] = useState<SystemRoleConfig[]>(() => userService.getAllRoles());
  const [selectedRole, setSelectedRole] = useState<SystemRoleConfig>(roles[0]);
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showAddRoleModal, setShowAddRoleModal] = useState(false);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);

  // New user form state
  const [userForm, setUserForm] = useState<Partial<SystemUser>>({
    fullName: '',
    username: '',
    phone: '',
    email: '',
    roleId: 'ADMIN',
    status: 'ACTIVE',
    linkedMemberId: '',
    linkedPartnerId: '',
  });
  const [userPassword, setUserPassword] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New role form state
  const [newRoleNameBn, setNewRoleNameBn] = useState('');
  const [newRoleNameEn, setNewRoleNameEn] = useState('');
  const [newRoleDescBn, setNewRoleDescBn] = useState('');

  const refreshData = () => {
    setUsers(userService.getAllUsers());
    const updatedRoles = userService.getAllRoles();
    setRoles(updatedRoles);
    const updatedSelected = updatedRoles.find((r) => r.id === selectedRole.id) || updatedRoles[0];
    setSelectedRole(updatedSelected);
  };

  useEffect(() => {
    const handleSync = () => refreshData();
    window.addEventListener('bbl_cloud_sync_updated', handleSync);
    return () => window.removeEventListener('bbl_cloud_sync_updated', handleSync);
  }, []);

  const handleTogglePermission = (moduleKey: SystemModuleKey, action: PermissionAction) => {
    if (selectedRole.id === 'SUPER_ADMIN') {
      setFeedback({
        type: 'error',
        text: isBn ? 'শীর্ষ নির্বাহী রোলের সমস্ত অনুমতি স্থায়ীভাবে সক্রিয়।' : 'Top executive role has permanent full permissions.',
      });
      return;
    }

    const currentVal = Boolean(selectedRole.permissions?.[moduleKey]?.[action]);
    const updatedRole: SystemRoleConfig = {
      ...selectedRole,
      permissions: {
        ...selectedRole.permissions,
        [moduleKey]: {
          ...selectedRole.permissions[moduleKey],
          [action]: !currentVal,
        },
      },
    };

    userService.saveRole(updatedRole);
    setSelectedRole(updatedRole);
    setRoles(userService.getAllRoles());
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!userForm.fullName || !userForm.username) {
      setFeedback({
        type: 'error',
        text: isBn ? 'নাম এবং ইউজার আইডি (Username) আবশ্যক।' : 'Full Name & Username are required.',
      });
      return;
    }

    if (!editingUser && (!userPassword || userPassword.length < 4)) {
      setFeedback({
        type: 'error',
        text: isBn ? 'নতুন আইডির জন্য কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন।' : 'Password (min 4 chars) is required for new users.',
      });
      return;
    }

    const passwordHash = userPassword.trim()
      ? await hashStaffPassword(userPassword.trim())
      : editingUser?.passwordHash;

    const cleanUsername = userForm.username.toLowerCase().trim();
    const userToSave: SystemUser = {
      id: editingUser ? editingUser.id : `USR-${Date.now().toString().slice(-4)}`,
      fullName: userForm.fullName.trim(),
      username: cleanUsername,
      phone: userForm.phone || '01700-000000',
      email: userForm.email || `${cleanUsername}@bblsomiti.org`,
      roleId: userForm.roleId || 'ADMIN',
      status: (userForm.status as any) || 'ACTIVE',
      passwordHash,
      linkedMemberId: userForm.linkedMemberId || undefined,
      linkedPartnerId: userForm.linkedPartnerId || undefined,
      createdDate: editingUser ? editingUser.createdDate : new Date().toISOString().split('T')[0],
      lastLogin: editingUser?.lastLogin,
    };

    userService.saveUser(userToSave);
    refreshData();
    setShowAddUserModal(false);
    setEditingUser(null);
    setUserPassword('');
    setUserForm({
      fullName: '',
      username: '',
      phone: '',
      email: '',
      roleId: 'ADMIN',
      status: 'ACTIVE',
    });
    setFeedback({
      type: 'success',
      text: isBn
        ? `আইডি "@${userToSave.username}" সফলভাবে সংরক্ষিত হয়েছে! এখন এই আইডি ও পাসওয়ার্ড দিয়ে লগইন করা যাবে।`
        : `User "@${userToSave.username}" saved successfully!`,
    });
  };

  const handleDeleteUser = (userId: string) => {
    const res = userService.deleteUser(userId);
    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
    if (res.success) {
      refreshData();
    }
  };

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleNameBn) {
      setFeedback({ type: 'error', text: isBn ? 'রোলের বাংলা নাম দিন।' : 'Please provide role name.' });
      return;
    }

    const roleId = `ROLE_${Date.now().toString().slice(-4)}`;
    const basePermissions: any = {};
    for (const m of userService.getModules()) {
      basePermissions[m.key] = {
        VIEW: true,
        ADD: false,
        EDIT: false,
        DELETE: false,
        APPROVE: false,
        REJECT: false,
        EXPORT: false,
        PRINT: true,
      };
    }

    const newRole: SystemRoleConfig = {
      id: roleId,
      nameBn: newRoleNameBn,
      nameEn: newRoleNameEn || newRoleNameBn,
      descriptionBn: newRoleDescBn || 'কাস্টম অনুমতি সম্বলিত ভূমিকা',
      isSystemDefault: false,
      color: 'blue',
      permissions: basePermissions,
    };

    userService.saveRole(newRole);
    refreshData();
    setSelectedRole(newRole);
    setShowAddRoleModal(false);
    setNewRoleNameBn('');
    setNewRoleNameEn('');
    setNewRoleDescBn('');
  };

  const filteredUsers = users.filter((u) =>
    u.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.phone.includes(searchTerm)
  );

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header Banner */}
      <div className="p-6 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-emerald-800 font-bold uppercase tracking-widest block">
            BBL SOMITI SECURITY & RBAC ENGINE
          </span>
          <h2 className="text-xl font-extrabold text-slate-900 font-display mt-0.5">
            {isBn ? 'ব্যবহারকারী ও ডায়নামিক রোল ম্যানেজমেন্ট' : 'User & Dynamic Role Management'}
          </h2>
          <p className="text-xs text-slate-500 font-bengali mt-0.5">
            {isBn
              ? 'মাস্টার রিকোয়ারমেন্ট সেকশন ২ ও ৫৪ অনুযায়ী মডিউল-বাই-মডিউল গ্র্যানুলার পারমিশন কন্ট্রোল'
              : 'Granular module-by-module permission matrix with dynamic custom roles'}
          </p>
        </div>

        {/* Tab Toggle */}
        <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
          <button
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCog className="w-4 h-4 text-emerald-700" />
            <span>{isBn ? 'সিস্টেম ব্যবহারকারীগণ' : 'System Users'} ({users.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('roles')}
            className={`px-4 py-2 rounded-xl text-xs font-bold font-bengali transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'roles' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Shield className="w-4 h-4 text-blue-700" />
            <span>{isBn ? 'রোল ও পারমিশন মেট্রিক্স' : 'Role & Permission Matrix'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold font-bengali flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: SYSTEM USERS */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative max-w-sm w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isBn ? 'ব্যবহারকারীর নাম, ইউজারনেম বা মোবাইল নম্বর খুঁজুন...' : 'Search by name, username or phone...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bengali focus:outline-emerald-600 shadow-2xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setEditingUser(null);
                  setUserPassword('');
                  setUserForm({
                    fullName: '',
                    username: '',
                    phone: '',
                    email: '',
                    roleId: 'ADMIN',
                    status: 'ACTIVE',
                  });
                  setShowAddUserModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs flex items-center gap-2 font-bengali transition-colors cursor-pointer shadow-xs shrink-0"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{isBn ? '+ নতুন ম্যানেজার / অফিস কর্মকর্তা তৈরি' : '+ Create Manager / Officer'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse font-bengali">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase font-mono">
                    <th className="py-3.5 px-4">User</th>
                    <th className="py-3.5 px-4">Username & ID</th>
                    <th className="py-3.5 px-4">Assigned Role</th>
                    <th className="py-3.5 px-4">Contact</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Linked Profile</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((user) => {
                    const assignedRole = roles.find((r) => r.id === user.roleId);
                    return (
                      <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 font-extrabold flex items-center justify-center text-xs">
                              {user.fullName.slice(0, 1)}
                            </div>
                            <div>
                              <span className="font-bold text-slate-900 block">{user.fullName}</span>
                              <span className="text-xs text-slate-400 font-mono">Created: {user.createdDate}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-blue-700">
                          <div>@{user.username}</div>
                          <div className="text-xs text-slate-400">{user.id}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2.5 py-1 rounded-full text-xs font-bold font-mono bg-blue-50 text-blue-800 border border-blue-200">
                            {assignedRole?.nameBn || user.roleId}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-700">{user.phone}</div>
                          <div className="text-xs text-slate-400 truncate max-w-[140px]">{user.email}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded text-xs font-bold font-mono ${
                            user.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' :
                            user.status === 'SUSPENDED' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {user.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {user.linkedPartnerId ? (
                            <span className="text-purple-700 font-mono font-bold">Partner: {user.linkedPartnerId}</span>
                          ) : user.linkedMemberId ? (
                            <span className="text-teal-700 font-mono font-bold">Member: {user.linkedMemberId}</span>
                          ) : (
                            <span className="text-slate-400">অফিসিয়াল স্টাফ</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setEditingUser(user);
                                setUserForm({
                                  fullName: user.fullName,
                                  username: user.username,
                                  phone: user.phone,
                                  email: user.email,
                                  roleId: user.roleId,
                                  status: user.status,
                                  linkedMemberId: user.linkedMemberId,
                                  linkedPartnerId: user.linkedPartnerId,
                                });
                                setShowAddUserModal(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                              title="Edit User"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            {user.roleId !== 'SUPER_ADMIN' && (
                              <button
                                onClick={() => handleDeleteUser(user.id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Delete User"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ROLES & PERMISSION MATRIX */}
      {activeTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Column: Roles List */}
          <div className="lg:col-span-1 space-y-3">
            <div className="flex items-center justify-between pb-2">
              <h3 className="text-sm font-bold text-slate-900 font-bengali">
                {isBn ? 'বিদ্যমান রোলসমূহ' : 'System Roles'}
              </h3>
              <button
                onClick={() => setShowAddRoleModal(true)}
                className="text-xs font-bold text-emerald-700 hover:text-emerald-900 font-bengali flex items-center gap-1 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{isBn ? 'নতুন রোল' : 'New Role'}</span>
              </button>
            </div>

            <div className="space-y-1.5 font-bengali">
              {roles.map((role) => {
                const isSelected = selectedRole.id === role.id;
                return (
                  <button
                    key={role.id}
                    onClick={() => setSelectedRole(role)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs">{role.nameBn}</span>
                      {role.isSystemDefault && (
                        <span className={`text-xs px-1.5 py-0.5 rounded font-mono ${
                          isSelected ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-500'
                        }`}>
                          DEFAULT
                        </span>
                      )}
                    </div>
                    <p className={`text-xs mt-1 line-clamp-2 leading-relaxed ${
                      isSelected ? 'text-blue-100' : 'text-slate-500'
                    }`}>
                      {role.descriptionBn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Permission Matrix for Selected Role */}
          <div className="lg:col-span-3 space-y-4">
            <div className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-bold text-xs">
                    {selectedRole.id}
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900 font-display">
                    {selectedRole.nameBn}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 font-bengali mt-0.5">
                  {isBn ? 'নিচের চেকবাক্সগুলো টগল করে তাৎক্ষণিকভাবে পারমিশন সক্রিয় বা নিষ্ক্রিয় করুন' : 'Toggle individual module capabilities'}
                </p>
              </div>

              {selectedRole.id !== 'SUPER_ADMIN' && !selectedRole.isSystemDefault && (
                <button
                  onClick={() => {
                    const res = userService.deleteRole(selectedRole.id);
                    setFeedback({ type: res.success ? 'success' : 'error', text: res.message });
                    if (res.success) refreshData();
                  }}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold font-bengali cursor-pointer self-start sm:self-auto"
                >
                  <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                  {isBn ? 'রোল মুছুন' : 'Delete Role'}
                </button>
              )}
            </div>

            {/* Matrix Table */}
            <div className="rounded-3xl bg-white border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse font-bengali">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase font-mono text-xs">
                      <th className="py-3.5 px-4 min-w-[160px]">Module</th>
                      {userService.getActions().map((action) => (
                        <th key={action} className="py-3.5 px-2 text-center min-w-[65px]">
                          {action}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {userService.getModules().map((mod) => (
                      <tr key={mod.key} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900 block">{mod.nameBn}</span>
                          <span className="text-xs text-slate-400 font-mono">{mod.nameEn}</span>
                        </td>
                        {userService.getActions().map((action) => {
                          const isGranted = Boolean(selectedRole.permissions?.[mod.key]?.[action]);
                          const isSuper = selectedRole.id === 'SUPER_ADMIN';
                          return (
                            <td key={action} className="py-3 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={isGranted}
                                disabled={isSuper}
                                onChange={() => handleTogglePermission(mod.key, action)}
                                className={`w-4 h-4 rounded text-blue-600 focus:ring-blue-500 transition-colors ${
                                  isSuper ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT USER */}
      {showAddUserModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-4 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="w-full max-w-lg bg-white rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50 shrink-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                {editingUser
                  ? (isBn ? 'ব্যবহারকারী তথ্য সম্পাদনা' : 'Edit User')
                  : (isBn ? 'নতুন ব্যবহারকারী তৈরি' : 'Create New User')}
              </h3>
              <button
                onClick={() => setShowAddUserModal(false)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-4 sm:p-6 space-y-4 font-bengali text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">পূর্ণ নাম *</label>
                  <input
                    type="text"
                    required
                    value={userForm.fullName}
                    onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                    placeholder="উদাঃ মোঃ আব্দুল্লাহ"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">ইউজারনেম (User ID) *</label>
                  <input
                    type="text"
                    required
                    value={userForm.username}
                    onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                    placeholder="উদাঃ abdullah_01"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">মোবাইল নম্বর *</label>
                  <input
                    type="text"
                    required
                    value={userForm.phone}
                    onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                    placeholder="01712-000000"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">ইমেইল ঠিকানা</label>
                  <input
                    type="email"
                    value={userForm.email}
                    onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                    placeholder="user@bblsomiti.org"
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">নির্ধারিত ভূমিকা (Role) *</label>
                  <select
                    value={userForm.roleId}
                    onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bengali cursor-pointer"
                  >
                    {roles
                      .filter((r) => r.id !== 'SUPER_ADMIN')
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nameBn}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">স্ট্যাটাস</label>
                  <select
                    value={userForm.status}
                    onChange={(e) => setUserForm({ ...userForm, status: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono cursor-pointer"
                  >
                    <option value="ACTIVE">ACTIVE (সক্রিয়)</option>
                    <option value="SUSPENDED">SUSPENDED (স্থগিত)</option>
                    <option value="INACTIVE">INACTIVE (নিষ্ক্রিয়)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {editingUser ? 'নতুন লগইন পাসওয়ার্ড (পরিবর্তন করতে চাইলে লিখুন)' : 'লগইন পাসওয়ার্ড *'}
                </label>
                <input
                  type="text"
                  required={!editingUser}
                  value={userPassword}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder={editingUser ? 'অপরিবর্তিত রাখতে খালি রাখুন' : 'কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন'}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-emerald-900"
                />
                <span className="text-xs text-slate-500 mt-1 block">
                  * রোল ভিত্তিক পারমিশন পরিবর্তন করতে উপরের “রোল ও পারমিশন মেট্রিক্স” ট্যাব ব্যবহার করুন।
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">সংযুক্ত সদস্য আইডি (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={userForm.linkedMemberId || ''}
                    onChange={(e) => setUserForm({ ...userForm, linkedMemberId: e.target.value })}
                    placeholder="BBL-M-0001"
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">সংযুক্ত পার্টনার আইডি (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    value={userForm.linkedPartnerId || ''}
                    onChange={(e) => setUserForm({ ...userForm, linkedPartnerId: e.target.value })}
                    placeholder="BBL1001"
                    className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddUserModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold cursor-pointer shadow-xs"
                >
                  সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* MODAL: CREATE CUSTOM ROLE */}
      {showAddRoleModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 p-2.5 sm:p-4 backdrop-blur-xs overflow-y-auto animate-fadeIn">
          <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200 max-h-[93dvh] flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50 shrink-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 font-display">
                {isBn ? 'নতুন কাস্টম রোল তৈরি' : 'Create Custom Role'}
              </h3>
              <button
                onClick={() => setShowAddRoleModal(false)}
                className="text-slate-400 hover:text-slate-700 text-lg cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="p-4 sm:p-6 space-y-4 font-bengali text-xs overflow-y-auto">
              <div>
                <label className="font-bold text-slate-700 block mb-1">রোলের বাংলা নাম *</label>
                <input
                  type="text"
                  required
                  value={newRoleNameBn}
                  onChange={(e) => setNewRoleNameBn(e.target.value)}
                  placeholder="উদাঃ নিরীক্ষা কর্মকর্তা (অডিটর)"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">ইংরেজি নাম</label>
                <input
                  type="text"
                  value={newRoleNameEn}
                  onChange={(e) => setNewRoleNameEn(e.target.value)}
                  placeholder="e.g. Internal Auditor"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">রোলের দায়িত্ব ও বিবরণ</label>
                <textarea
                  rows={3}
                  value={newRoleDescBn}
                  onChange={(e) => setNewRoleDescBn(e.target.value)}
                  placeholder="এই রোলের নির্দিষ্ট কাজের পরিধি লিখুন..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddRoleModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer shadow-xs"
                >
                  রোল তৈরি করুন
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
