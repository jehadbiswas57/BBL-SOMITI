import React, { useState, useMemo } from 'react';
import { PartnerRecord } from '../../../../types/partner';
import { Language } from '../../../../types';
import { PartnerFinancialReportsView } from '../PartnerFinancialReportsView';
import { sanitizeAuthorityLabel } from '../../../../utils/authorityLabel';
import {
  History,
  FileSpreadsheet,
  Shield,
  Key,
  Edit,
  Search,
  Filter,
  Calendar,
  Layers,
  ArrowRight,
} from 'lucide-react';

interface PartnerAuditHistoryTabProps {
  lang: Language;
  partners: PartnerRecord[];
}

export const PartnerAuditHistoryTab: React.FC<PartnerAuditHistoryTabProps> = ({
  lang,
  partners,
}) => {
  const isBn = lang === 'bn';
  const [activeSubTab, setActiveSubTab] = useState<'AUDIT_LOG' | 'FINANCIAL_REPORTS'>('AUDIT_LOG');
  const [partnerFilter, setPartnerFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Flatten and unify all audit logs across all partners
  const unifiedLogs = useMemo(() => {
    const logs: {
      id: string;
      timestamp: string;
      partnerId: string;
      partnerName: string;
      category: 'PROFILE' | 'PERMISSION' | 'ID_CHANGE';
      title: string;
      oldValue?: string;
      newValue?: string;
      actor: string;
      reason?: string;
    }[] = [];

    for (const p of partners) {
      // 1. Profile Audit Logs
      if (p.profileAuditLogs) {
        for (const log of p.profileAuditLogs) {
          logs.push({
            id: log.id,
            timestamp: log.timestamp,
            partnerId: p.id,
            partnerName: p.partnerName,
            category: 'PROFILE',
            title: `প্রোফাইল সংশোধন: ${log.field}`,
            oldValue: String(log.oldValue ?? '—'),
            newValue: String(log.newValue ?? '—'),
            actor: log.adminId,
            reason: log.reason,
          });
        }
      }

      // 2. Permission Audit Logs
      if (p.permissionAuditLog) {
        for (const log of p.permissionAuditLog) {
          logs.push({
            id: log.id,
            timestamp: log.timestamp,
            partnerId: p.id,
            partnerName: p.partnerName,
            category: 'PERMISSION',
            title: `পারমিশন পরিবর্তন: ${log.permissionKey}`,
            oldValue: String(log.oldValue),
            newValue: String(log.newValue),
            actor: log.adminId,
            reason: log.note,
          });
        }
      }

      // 3. ID Changes Logs
      if (p.previousIds) {
        for (const log of p.previousIds) {
          logs.push({
            id: `LOG-ID-${log.oldId}-${log.newId}`,
            timestamp: log.changedAt,
            partnerId: p.id,
            partnerName: p.partnerName,
            category: 'ID_CHANGE',
            title: `পার্টনার আইডি পরিবর্তন`,
            oldValue: log.oldId,
            newValue: log.newId,
            actor: log.changedBy,
            reason: log.reason,
          });
        }
      }
    }

    // Sort descending by timestamp
    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [partners]);

  // Filtered Logs
  const filteredLogs = useMemo(() => {
    return unifiedLogs.filter((log) => {
      if (partnerFilter !== 'ALL' && log.partnerId !== partnerFilter) return false;
      if (categoryFilter !== 'ALL' && log.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const match =
          log.partnerId.toLowerCase().includes(q) ||
          log.partnerName.toLowerCase().includes(q) ||
          log.title.toLowerCase().includes(q) ||
          (log.reason && log.reason.toLowerCase().includes(q)) ||
          log.actor.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [unifiedLogs, partnerFilter, categoryFilter, searchQuery]);

  return (
    <div className="space-y-5 font-bengali">
      {/* Top Banner */}
      <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono text-purple-700 font-bold uppercase tracking-wider block">
            CENTRALIZED AUDIT & COMPLIANCE REGISTRY
          </span>
          <h3 className="text-lg font-black text-slate-900 mt-0.5">
            অংশীদার সার্বিক অডিট হিস্টোরি ও আর্থিক প্রতিবেদন
          </h3>
          <p className="text-xs text-slate-500 font-sans mt-0.5">
            প্রোফাইল পরিবর্তন, পারমিশন ট্রেইল, আইডি সমন্বয় ও ৮টি স্বয়ংক্রিয় রিকনসিলিয়েশন রিপোর্ট।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold font-sans">
          <button
            type="button"
            onClick={() => setActiveSubTab('AUDIT_LOG')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
              activeSubTab === 'AUDIT_LOG' ? 'bg-white shadow-xs text-purple-900 font-extrabold' : 'text-slate-600'
            }`}
          >
            অডিট ট্রেইল লগ ({unifiedLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('FINANCIAL_REPORTS')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
              activeSubTab === 'FINANCIAL_REPORTS' ? 'bg-white shadow-xs text-purple-900 font-extrabold' : 'text-slate-600'
            }`}
          >
            ৮টি অডিট রিপোর্ট ও রিকনসিলিয়েশন
          </button>
        </div>
      </div>

      {activeSubTab === 'FINANCIAL_REPORTS' ? (
        <PartnerFinancialReportsView lang={lang} />
      ) : (
        <div className="space-y-4 font-sans">
          {/* Controls Bar */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-1 max-w-md bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="অডিট বিবরণ, পার্টনার বা কারণ খুঁজুন..."
                className="w-full bg-transparent text-xs outline-none font-sans"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 font-bengali">
              <select
                value={partnerFilter}
                onChange={(e) => setPartnerFilter(e.target.value)}
                className="p-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer font-sans"
              >
                <option value="ALL">সকল পার্টনার</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {p.partnerName}
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="p-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                <option value="ALL">সকল অডিট ধরন</option>
                <option value="PROFILE">প্রোফাইল সংশোধন</option>
                <option value="PERMISSION">পারমিশন পরিবর্তন</option>
                <option value="ID_CHANGE">আইডি পরিবর্তন</option>
              </select>
            </div>
          </div>

          {/* Unified Logs Table */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-mono text-xs uppercase">
                  <tr>
                    <th className="p-3">তারিখ ও সময়</th>
                    <th className="p-3 font-bengali">অংশীদার</th>
                    <th className="p-3">ধরন</th>
                    <th className="p-3 font-bengali">অডিট বিবরণ</th>
                    <th className="p-3">পূর্বের মান</th>
                    <th className="p-3">নতুন মান</th>
                    <th className="p-3 font-bengali">কারণ / মন্তব্য</th>
                    <th className="p-3 font-bengali">কর্তৃপক্ষ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400 font-bengali">
                        কোনো অডিট রেকর্ড পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => {
                      const catBadge =
                        log.category === 'PROFILE'
                          ? 'bg-blue-100 text-blue-800'
                          : log.category === 'PERMISSION'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-amber-100 text-amber-800';

                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="p-3 font-mono text-slate-500 text-xs whitespace-nowrap">
                            {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                          </td>
                          <td className="p-3 font-sans">
                            <span className="font-bold text-slate-900 block font-bengali">{log.partnerName}</span>
                            <span className="font-mono text-blue-700 font-bold text-xs">{log.partnerId}</span>
                          </td>
                          <td className="p-3 font-mono">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${catBadge}`}>
                              {log.category}
                            </span>
                          </td>
                          <td className="p-3 font-bold text-slate-800 font-bengali">{log.title}</td>
                          <td className="p-3 font-mono text-slate-500 text-xs">{log.oldValue || '—'}</td>
                          <td className="p-3 font-mono font-bold text-emerald-700 text-xs">
                            {log.newValue || '—'}
                          </td>
                          <td className="p-3 text-slate-700 font-bengali">{sanitizeAuthorityLabel(log.reason, 'অফিস কার্যক্রম')}</td>
                          <td className="p-3 font-mono text-blue-700 font-bold text-xs">{sanitizeAuthorityLabel(log.actor)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
