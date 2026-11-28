import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  MailCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';

function extractErrMsg(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export interface EmailLogEntry {
  id: number;
  order_id: number | null;
  order_number: string | null;
  recipient_email: string;
  status: 'Success' | 'Failed';
  error_message: string | null;
  sent_at: string;
  email_type: string;
}

interface EmailTransportStatus {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'unconfigured';
  senderEmail: string;
  authVerified?: boolean;
  requiresAppPassword?: boolean;
  lastVerifiedAt?: string | null;
  lastVerifyError?: string | null;
  missingRequirements: string[];
}

interface EmailLogsResponse {
  logs: EmailLogEntry[];
  summary: {
    total: number;
    successCount: number;
    failedCount: number;
  };
  transport?: EmailTransportStatus;
}

interface EmailSettingsVerifyResponse {
  ok: boolean;
  verification?: {
    ok: boolean;
    errorMessage?: string | null;
    requiresAppPassword?: boolean;
  };
  transport?: EmailTransportStatus;
}

function formatSentTimestampEAT(isoOrSqlTimestamp: string): string {
  if (!isoOrSqlTimestamp) return '—';
  const normalized = isoOrSqlTimestamp.includes('T')
    ? isoOrSqlTimestamp
    : `${isoOrSqlTimestamp.replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return isoOrSqlTimestamp;
  }
  try {
    return new Intl.DateTimeFormat('en-KE', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(parsed) + ' EAT';
  } catch {
    return parsed.toLocaleString();
  }
}

export const EmailAuditLogPanel: React.FC = () => {
  const [logs, setLogs] = useState<EmailLogEntry[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    successCount: 0,
    failedCount: 0,
  });
  const [transport, setTransport] = useState<EmailTransportStatus | null>(null);
  const [statusFilter, setStatusFilter] = useState<'' | 'Success' | 'Failed'>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appPasswordInput, setAppPasswordInput] = useState('');
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [smtpFeedback, setSmtpFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadEmailLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (appliedQuery) qs.set('q', appliedQuery);
      qs.set('limit', '200');
      const data = await apiFetch<EmailLogsResponse>(`/api/email-logs?${qs.toString()}`);
      setLogs(Array.isArray(data?.logs) ? data.logs : []);
      if (data?.summary) {
        setSummary(data.summary);
      }
      if (data?.transport) {
        setTransport(data.transport);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load email audit log';
      setError(msg || 'Failed to load email audit log');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, appliedQuery]);

  useEffect(() => {
    void loadEmailLogs();
  }, [loadEmailLogs]);

  const handleSaveAppPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = appPasswordInput.replace(/\s+/g, '').trim();
    if (!cleaned) {
      setSmtpFeedback({ ok: false, text: 'Enter the 16-character Google App Password for lymboventures0@gmail.com.' });
      return;
    }
    setSavingSmtp(true);
    setSmtpFeedback(null);
    try {
      const res = await apiFetch<EmailSettingsVerifyResponse>('/api/email-settings', {
        method: 'POST',
        body: JSON.stringify({ appPassword: cleaned, smtpUser: 'lymboventures0@gmail.com' }),
      });
      if (res?.transport) setTransport(res.transport);
      if (res?.ok) {
        setAppPasswordInput('');
        setSmtpFeedback({
          ok: true,
          text: 'Gmail SMTP authenticated successfully for lymboventures0@gmail.com. Order approval emails are now live.',
        });
      } else {
        setSmtpFeedback({
          ok: false,
          text:
            res?.verification?.errorMessage ||
            'Gmail rejected the credential. Verify 2-Step Verification and paste a 16-character Google App Password.',
        });
      }
    } catch (err: unknown) {
      setSmtpFeedback({ ok: false, text: extractErrMsg(err, 'Failed to save SMTP credentials') });
    } finally {
      setSavingSmtp(false);
    }
  };

  const handleTestSmtp = async () => {
    setTestingSmtp(true);
    setSmtpFeedback(null);
    try {
      const res = await apiFetch<EmailSettingsVerifyResponse>('/api/email-settings/verify', {
        method: 'POST',
      });
      if (res?.transport) setTransport(res.transport);
      if (res?.ok) {
        setSmtpFeedback({
          ok: true,
          text: 'Gmail SMTP connection & login verified for lymboventures0@gmail.com.',
        });
      } else {
        setSmtpFeedback({
          ok: false,
          text: res?.verification?.errorMessage || 'Gmail SMTP verification failed.',
        });
      }
    } catch (err: unknown) {
      setSmtpFeedback({ ok: false, text: extractErrMsg(err, 'Failed to test Gmail SMTP connection') });
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQuery(searchQuery.trim());
  };

  return (
    <div data-testid="email-audit-log-panel" className="space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <MailCheck className="w-5 h-5 text-[#145A32]" />
            <h2 className="font-display text-xl font-bold text-slate-900">Email Audit Log</h2>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Read-only record of Paybill confirmation emails triggered by administrator order approvals, newest first.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadEmailLogs()}
          disabled={loading}
          data-testid="email-audit-refresh-button"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 rounded-lg text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {/* Summary Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">Total Logged</div>
          <div
            data-testid="email-audit-total-count"
            className="font-mono text-2xl font-bold text-slate-900 mt-1 tabular-nums"
          >
            {summary.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">All Paybill confirmation attempts</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">Sent Successfully</div>
          <div
            data-testid="email-audit-sent-count"
            className="font-mono text-2xl font-bold text-[#145A32] mt-1 tabular-nums"
          >
            {summary.successCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Delivered to client inbox / outbox</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">Failed Sends</div>
          <div
            data-testid="email-audit-failed-count"
            className="font-mono text-2xl font-bold text-rose-700 mt-1 tabular-nums"
          >
            {summary.failedCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Requires email retry or address fix</div>
        </div>
      </div>

      {/* Live Sender & Gmail SMTP Status */}
      {transport && (!transport.configured || !transport.authVerified) && (
        <div
          data-testid="email-transport-warning"
          className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-950 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {transport.requiresAppPassword
                  ? `Gmail Requires a 16-Character App Password (${transport.senderEmail})`
                  : !transport.configured
                  ? `Gmail SMTP Credential Needed (${transport.senderEmail})`
                  : `Gmail SMTP Saved — Verification Required (${transport.senderEmail})`}
              </span>
            </div>
            <button
              type="button"
              data-testid="test-smtp-connection-button"
              onClick={() => void handleTestSmtp()}
              disabled={testingSmtp || savingSmtp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-400 hover:bg-amber-100 rounded-lg text-[11px] font-semibold text-amber-950 disabled:opacity-60"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-800" />
              <span>{testingSmtp ? 'Testing Gmail SMTP...' : 'Test Gmail SMTP'}</span>
            </button>
          </div>

          {transport.lastVerifyError && (
            <div className="p-2.5 bg-white/80 border border-amber-200 rounded-lg text-[11px] text-rose-800 font-medium">
              {transport.lastVerifyError}
            </div>
          )}

          <p className="text-amber-900">
            Gmail blocks normal login passwords on <span className="font-mono font-semibold">smtp.gmail.com</span>. In Google Account{' '}
            <span className="font-semibold">Security → 2-Step Verification → App passwords</span> for{' '}
            <span className="font-mono font-semibold">lymboventures0@gmail.com</span>, generate a 16-character App Password and paste it below to enable live delivery:
          </p>

          <form onSubmit={handleSaveAppPassword} className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <KeyRound className="w-3.5 h-3.5 text-amber-700 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={appPasswordInput}
                onChange={(e) => setAppPasswordInput(e.target.value)}
                placeholder="Paste 16-char Google App Password (e.g. abcd efgh ijkl mnop)"
                data-testid="gmail-app-password-input"
                className="w-full pl-8 pr-3 py-1.5 border border-amber-300 bg-white rounded-lg text-xs focus:outline-none focus:border-[#145A32]"
              />
            </div>
            <button
              type="submit"
              disabled={savingSmtp || testingSmtp}
              data-testid="save-gmail-app-password-button"
              className="px-3.5 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {savingSmtp ? 'Verifying...' : 'Save & Verify App Password'}
            </button>
          </form>

          {smtpFeedback && (
            <div
              className={`p-2.5 rounded-lg text-[11px] font-medium ${
                smtpFeedback.ok
                  ? 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                  : 'bg-rose-50 text-rose-900 border border-rose-200'
              }`}
            >
              {smtpFeedback.text}
            </div>
          )}
        </div>
      )}
      {transport && transport.configured && transport.authVerified && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0" />
            <span>
              Live email transport verified via <strong className="uppercase">{transport.provider}</strong> · Sending from{' '}
              <span className="font-mono font-semibold">{transport.senderEmail}</span>
            </span>
          </div>
          <button
            type="button"
            data-testid="test-smtp-connection-button"
            onClick={() => void handleTestSmtp()}
            disabled={testingSmtp}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-md text-[11px] font-semibold text-[#145A32]"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{testingSmtp ? 'Testing...' : 'Re-verify SMTP'}</span>
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { value: '' as const, label: 'All' },
            { value: 'Success' as const, label: 'Success' },
            { value: 'Failed' as const, label: 'Failed' },
          ].map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value || 'all'}
                type="button"
                data-testid={`email-audit-filter-${opt.value || 'all'}`}
                onClick={() => setStatusFilter(opt.value)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) setAppliedQuery('');
              }}
              placeholder="Order ID, email, or error..."
              data-testid="email-audit-search-input"
              className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-[#145A32]"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Search
          </button>
        </form>
      </div>

      {/* Error State */}
      {error && (
        <div
          data-testid="email-audit-error"
          className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadEmailLogs()}
            className="px-3 py-1.5 bg-white border border-rose-300 hover:bg-rose-100 text-rose-900 rounded-lg font-semibold whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Email Audit Log Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Order ID</th>
                <th className="py-3 px-4">Recipient Email</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Sent Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && logs.length === 0 && (
                <>
                  {[1, 2, 3, 4].map((skeletonIdx) => (
                    <tr key={skeletonIdx} data-testid="email-audit-loading-row">
                      <td className="py-3.5 px-4">
                        <div className="h-3.5 w-24 bg-slate-200 rounded animate-pulse" />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="h-3.5 w-44 bg-slate-200 rounded animate-pulse" />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="h-5 w-20 bg-slate-200 rounded animate-pulse" />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="h-3.5 w-36 bg-slate-200 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))}
                </>
              )}

              {!loading &&
                logs.map((entry) => {
                  const isSuccess = entry.status === 'Success';
                  return (
                    <tr
                      key={entry.id}
                      data-testid={`email-audit-row-${entry.id}`}
                      className="hover:bg-slate-50/70 align-middle"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {entry.order_number || (entry.order_id ? `ORD-#${entry.order_id}` : '—')}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 break-all">
                          {entry.recipient_email}
                        </div>
                        {!isSuccess && entry.error_message && (
                          <div
                            data-testid={`email-audit-error-msg-${entry.id}`}
                            className="text-[11px] text-rose-700 mt-0.5"
                          >
                            Error: {entry.error_message}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {isSuccess ? (
                          <span
                            data-testid={`email-audit-status-${entry.id}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#145A32] border border-emerald-200"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Success</span>
                          </span>
                        ) : (
                          <span
                            data-testid={`email-audit-status-${entry.id}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200"
                          >
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Failed</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap tabular-nums">
                        {formatSentTimestampEAT(entry.sent_at)}
                      </td>
                    </tr>
                  );
                })}

              {!loading && logs.length === 0 && !error && (
                <tr>
                  <td colSpan={4} className="py-10 px-4 text-center">
                    <div className="text-slate-700 font-semibold">
                      No confirmation email logs found
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      When an administrator approves an order, each confirmation email delivery outcome appears here.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('');
                        setSearchQuery('');
                        setAppliedQuery('');
                      }}
                      className="mt-3 px-3.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-800"
                    >
                      Reset Filters &amp; Reload
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
