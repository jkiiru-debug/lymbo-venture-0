import React, { useEffect, useState, useCallback } from 'react';
import { Download, FileSearch } from 'lucide-react';
import { apiFetch, getStoredToken } from '../../../utils/lymboApi';
import { useRoleGuard } from '../../RoleGuard';

type AuditCategory = 'all' | 'orders' | 'stock' | 'auth' | 'security';

const AUDIT_CATEGORIES: Array<{ id: AuditCategory; label: string }> = [
  { id: 'all', label: 'All Actions' },
  { id: 'orders', label: 'Order Updates' },
  { id: 'stock', label: 'Stock Modifications' },
  { id: 'auth', label: 'Login Attempts' },
  { id: 'security', label: 'Security Alerts' },
];

export const AuditTabPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canExport = hasPermissionString('audit:export');
  const [logs, setLogs] = useState<any[]>([]);
  const [category, setCategory] = useState<AuditCategory>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: '200',
        category,
        sort: sortOrder,
      });
      if (searchTerm.trim()) {
        params.set('search', searchTerm.trim());
      }
      const data = await apiFetch<any[]>(`/api/audit-logs?${params.toString()}`);
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load audit trail records');
    } finally {
      setLoading(false);
    }
  }, [category, sortOrder, searchTerm]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleExportJson = async () => {
    const params = new URLSearchParams({ category, sort: sortOrder });
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    const rows = await apiFetch(`/api/audit-logs/export?${params.toString()}`);
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lymbo-audit-trail-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    const params = new URLSearchParams({ category, sort: sortOrder, format: 'csv' });
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/audit-logs/export?${params.toString()}`, {
      credentials: 'include',
      headers,
    });
    if (!res.ok) return;
    const csvText = await res.text();
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lymbo-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const alertCount = logs.filter(
    (l) => Boolean(l.details?.securityAlert) || String(l.action || '').startsWith('SECURITY_ALERT_')
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileSearch className="w-5 h-5 text-[#145A32]" />
            <span>Audit Trail</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chronological log of order status updates, stock modifications, login attempts, approvals, and security alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
            data-testid="audit-sort-toggle"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
          </button>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          {canExport && (
            <>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                data-testid="audit-export-csv"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportJson()}
                data-testid="audit-export-json"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          role="tablist"
          aria-label="Audit Event Categories"
        >
          {AUDIT_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            const label =
              cat.id === 'security' && alertCount > 0 && category !== 'security'
                ? `${cat.label} (${alertCount})`
                : cat.label;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`audit-cat-${cat.id}`}
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          data-testid="audit-search-input"
          placeholder="Search actor, action, order, or detail..."
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white min-w-[240px]"
        />
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 px-3">Timestamp (UTC)</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Resource / Target</th>
                <th className="py-2.5 px-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Loading audit log entries...
                  </td>
                </tr>
              )}
              {!loading && logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No audit entries match the current filter.
                  </td>
                </tr>
              )}
              {!loading &&
                logs.map((l) => {
                  const isAlert =
                    Boolean(l.details?.securityAlert) || String(l.action || '').startsWith('SECURITY_ALERT_');
                  return (
                    <tr key={l.id} className={isAlert ? 'bg-rose-50/50 hover:bg-rose-50' : 'hover:bg-slate-50/80'}>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {l.logged_at}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-slate-900">{l.actor_name || 'System'}</span>
                        <span className="text-slate-400 mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-600 font-mono text-[11px]">
                          {l.actor_role === 'super_admin' || l.details?.superAdmin
                            ? 'super_admin'
                            : l.actor_role || 'system'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold">
                        <span className={isAlert ? 'text-rose-700' : 'text-[#145A32]'}>{l.action}</span>
                        {isAlert && (
                          <span className="text-rose-700 ml-1.5 text-[11px]">({l.details?.severity || 'ALERT'})</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {l.resource ? <span className="text-slate-400 mr-1">{l.resource}:</span> : null}
                        <span>{l.target_name || l.target_id || '—'}</span>
                      </td>
                      <td
                        className="py-2.5 px-3 font-mono text-[11px] text-slate-500 max-w-sm truncate"
                        title={l.details ? JSON.stringify(l.details) : ''}
                      >
                        {l.details ? JSON.stringify(l.details) : '—'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
