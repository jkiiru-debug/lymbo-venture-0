import React, { useEffect, useState, useCallback } from 'react';
import { Database, Download, Mail, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../../utils/lymboApi';

export const BackupsTabPanel: React.FC = () => {
  const [backups, setBackups] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);

  const loadBackups = useCallback(async () => {
    const list = await apiFetch('/api/backups');
    setBackups(list);
  }, []);

  useEffect(() => {
    loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      await apiFetch('/api/backups', { method: 'POST' });
      await loadBackups();
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (b: any) => {
    const content = await apiFetch(`/api/backups/${b.id}/download`);
    const blob = new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = b.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-[#145A32]" />
            <span>SHA-256 Verified JSON Database Snapshots</span>
          </h2>
          <p className="text-xs text-slate-500">Full export excluding password hashes, hashed with SHA-256 checksums</p>
        </div>
        <button
          type="button"
          onClick={handleCreateBackup}
          disabled={creating}
          className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{creating ? 'Creating Snapshot...' : 'Create Snapshot'}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <th className="py-2.5 px-3">Filename</th>
              <th className="py-2.5 px-3">Created</th>
              <th className="py-2.5 px-3">Size</th>
              <th className="py-2.5 px-3">SHA-256 Checksum</th>
              <th className="py-2.5 px-3 text-right">Download</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {backups.map((b) => (
              <tr key={b.id}>
                <td className="py-2.5 px-3 font-mono font-bold">{b.filename}</td>
                <td className="py-2.5 px-3 text-slate-600">
                  {b.created_at} · {b.created_by}
                </td>
                <td className="py-2.5 px-3 font-mono">{(b.size_bytes / 1024).toFixed(1)} KB</td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 truncate max-w-[200px]">
                  {b.checksum}
                </td>
                <td className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleDownload(b)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 hover:bg-slate-50 rounded text-xs font-semibold"
                  >
                    <Download className="w-3 h-3" />
                    <span>JSON</span>
                  </button>
                </td>
              </tr>
            ))}
            {!backups.length && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500">
                  No snapshots taken yet. Click Create Snapshot above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const OutboxTabPanel: React.FC = () => {
  const [emails, setEmails] = useState<any[]>([]);

  const loadEmails = useCallback(async () => {
    const list = await apiFetch('/api/email-outbox');
    setEmails(list);
  }, []);

  useEffect(() => {
    loadEmails();
  }, [loadEmails]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-5 h-5 text-[#145A32]" />
            <span>Simulated Email Outbox Log</span>
          </h2>
          <p className="text-xs text-slate-500">
            All verification codes, order approval Paybill confirmations (duplicate-guarded), and admin notices queued by the server
          </p>
        </div>
        <button
          type="button"
          onClick={loadEmails}
          className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
        >
          Refresh
        </button>
      </div>

      <div className="space-y-3">
        {emails.map((em) => {
          const isOrderApproval = em.type === 'order_approval_payment';
          const meta = em.metadata || null;
          return (
            <div
              key={em.id}
              data-testid={`outbox-email-${em.id}`}
              className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{em.subject}</span>
                <span className="font-mono text-slate-400">{em.sent_at}</span>
              </div>
              <div className="text-slate-500">
                To: <strong className="text-slate-700">{em.to_email}</strong> · Type:{' '}
                <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">{em.type}</code>
                {em.order_id ? ` · Order ID #${em.order_id}` : ''}
              </div>

              {isOrderApproval && meta && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Order Reference
                    </div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums">
                      {meta.orderNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      M-Pesa Paybill
                    </div>
                    <div className="font-mono font-bold text-[#145A32] tabular-nums">
                      {meta.paybillNumber || '625625'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Account Number
                    </div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums">
                      {meta.accountNumber || meta.orderNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Amount to Be Paid
                    </div>
                    <div className="font-mono font-bold text-[#145A32] tabular-nums">
                      KES{' '}
                      {Number(meta.amountToPay ?? meta.amountDueKes ?? 0).toLocaleString('en-KE', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                </div>
              )}

              <p className="text-slate-700 pt-1 whitespace-pre-line leading-relaxed">{em.body}</p>
            </div>
          );
        })}
        {!emails.length && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No outbox messages recorded yet.
          </div>
        )}
      </div>
    </div>
  );
};
