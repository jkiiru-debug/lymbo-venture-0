import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Mail,
  RefreshCw,
  Save,
  Send,
  XCircle,
} from 'lucide-react';
import { useRoleGuard } from '../RoleGuard';
import { apiFetch, getStoredToken } from '../../utils/lymboApi';

interface DailySummaryOrderRow {
  id: number;
  orderNumber: string;
  orderDate: string;
  status: string;
  customerName: string;
  customerType: string;
  area: string;
  trays: number;
  eggsSubtotal: number;
  transportFee: number;
  totalBill: number;
  paid: number;
  balance: number;
  mpesaCode: string | null;
  dispatchCleared: boolean;
}

interface DailySummaryStockItem {
  productId: number;
  name: string;
  unit: string;
  inStock: number;
  threshold: number;
  deficit: number;
  severity: 'out' | 'critical' | 'low' | 'ok';
}

interface DailySummarySettingsPublic {
  enabled: boolean;
  sendHourEat: number;
  sendMinuteEat: number;
  recipientEmails: string[];
  lowStockThreshold: number;
  includePdfAttachment: boolean;
  lastSentDate: string | null;
  lastSentAt: string | null;
  lastStatus: 'Success' | 'Failed' | null;
  lastError: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

interface DailySummaryReport {
  reportDate: string;
  generatedAtIso: string;
  generatedAtEatLabel: string;
  lowStockThreshold: number;
  sales: {
    todayOrdersCount: number;
    todayTraysSold: number;
    todayEggsRevenue: number;
    todayTransportRevenue: number;
    todayTotalSales: number;
    todayPaymentsCollected: number;
    mtdOrdersCount: number;
    mtdTraysSold: number;
    mtdTotalSales: number;
    mtdPaymentsCollected: number;
    lifetimeOrdersCount: number;
    lifetimeTotalSales: number;
    outstandingReceivables: number;
    topZones: Array<{
      area: string;
      ordersCount: number;
      traysSold: number;
      totalSales: number;
    }>;
  };
  pendingOrders: {
    count: number;
    totalTrays: number;
    totalValue: number;
    awaitingMpesaCount: number;
    items: DailySummaryOrderRow[];
  };
  inventory: {
    totalTraysOnHand: number;
    alertCount: number;
    criticalCount: number;
    lowStockAlerts: DailySummaryStockItem[];
    allItems: DailySummaryStockItem[];
  };
  settings: DailySummarySettingsPublic;
}

interface RecentDispatchRow {
  id: number;
  recipient_email: string;
  status: string;
  error_message: string | null;
  sent_at: string;
}

interface DailySummaryApiResponse {
  report: DailySummaryReport;
  recentDispatches: RecentDispatchRow[];
  transport?: {
    configured: boolean;
    provider: string;
    senderEmail: string;
    authVerified?: boolean;
  };
}

function formatKes(value: number): string {
  return `KES ${Number(value || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatEatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    return (
      new Intl.DateTimeFormat('en-KE', {
        timeZone: 'Africa/Nairobi',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(parsed) + ' EAT'
    );
  } catch {
    return parsed.toLocaleString();
  }
}

export const DailySummaryReportPanel: React.FC = () => {
  const { user } = useRoleGuard();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);

  const [data, setData] = useState<DailySummaryApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [sendingNow, setSendingNow] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Editable schedule form (Super Admin)
  const [enabled, setEnabled] = useState(true);
  const [sendHourEat, setSendHourEat] = useState(18);
  const [sendMinuteEat, setSendMinuteEat] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(50);
  const [recipientsText, setRecipientsText] = useState('');
  const [includePdfAttachment, setIncludePdfAttachment] = useState(true);

  const syncSettingsToForm = useCallback((settings: DailySummarySettingsPublic) => {
    setEnabled(settings.enabled);
    setSendHourEat(settings.sendHourEat);
    setSendMinuteEat(settings.sendMinuteEat);
    setLowStockThreshold(settings.lowStockThreshold);
    setRecipientsText(settings.recipientEmails.join(', '));
    setIncludePdfAttachment(settings.includePdfAttachment);
  }, []);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DailySummaryApiResponse>('/api/reports/daily-summary');
      setData(res);
      if (res?.report?.settings) {
        syncSettingsToForm(res.report.settings);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load daily executive summary report');
    } finally {
      setLoading(false);
    }
  }, [syncSettingsToForm]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setNotice(null);
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
      const token = getStoredToken();
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/reports/daily-summary.pdf', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `Failed to generate PDF report (HTTP ${res.status})`);
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const filename = `lymbo-daily-summary-${data?.report.reportDate || new Date().toISOString().slice(0, 10)}.pdf`;
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setNotice({ type: 'ok', text: `Downloaded PDF report (${filename}).` });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Could not download daily summary PDF.' });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setNotice(null);
    try {
      const parsedRecipients = recipientsText
        .split(/[\s,;]+/)
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean);

      const res = await apiFetch<{ ok: boolean; settings: DailySummarySettingsPublic }>(
        '/api/reports/daily-summary/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            enabled,
            sendHourEat: Number(sendHourEat),
            sendMinuteEat: Number(sendMinuteEat),
            lowStockThreshold: Number(lowStockThreshold),
            recipientEmails: parsedRecipients,
            includePdfAttachment,
          }),
        }
      );

      if (res?.settings) {
        syncSettingsToForm(res.settings);
      }
      setNotice({
        type: 'ok',
        text: `Automated daily summary schedule saved (${String(sendHourEat).padStart(2, '0')}:${String(
          sendMinuteEat
        ).padStart(2, '0')} EAT · Low-stock threshold ${lowStockThreshold} trays).`,
      });
      await loadSummary();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to save daily summary schedule.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendNow = async () => {
    setSendingNow(true);
    setNotice(null);
    try {
      const parsedRecipients = recipientsText
        .split(/[\s,;]+/)
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean);

      const res = await apiFetch<{
        ok: boolean;
        pdfFilename: string;
        recipientsSucceeded: string[];
        recipientsFailed: Array<{ email: string; error: string }>;
        errorMessage: string | null;
        report: DailySummaryReport;
        recentDispatches: RecentDispatchRow[];
      }>('/api/reports/daily-summary/send', {
        method: 'POST',
        body: JSON.stringify(
          parsedRecipients.length > 0 ? { recipients: parsedRecipients } : {}
        ),
      });

      setData((prev) =>
        prev
          ? {
              ...prev,
              report: res.report,
              recentDispatches: res.recentDispatches || prev.recentDispatches,
            }
          : prev
      );

      if (res.recipientsSucceeded?.length > 0 && (!res.recipientsFailed || res.recipientsFailed.length === 0)) {
        setNotice({
          type: 'ok',
          text: `Sent PDF summary report (${res.pdfFilename}) to ${res.recipientsSucceeded.join(', ')}.`,
        });
      } else if (res.recipientsSucceeded?.length > 0) {
        setNotice({
          type: 'err',
          text: `Sent to ${res.recipientsSucceeded.join(', ')}, but failed for ${res.recipientsFailed
            .map((f) => `${f.email} (${f.error})`)
            .join(', ')}.`,
        });
      } else {
        setNotice({
          type: 'err',
          text: res.errorMessage || 'Daily summary email dispatch failed. Check Gmail SMTP settings.',
        });
      }
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to dispatch daily summary email.' });
    } finally {
      setSendingNow(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-12 bg-slate-200/70 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-slate-200/70 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-slate-200/70 rounded-xl animate-pulse" />
      </div>
    );
  }

  const report = data?.report;
  const recentDispatches = data?.recentDispatches || [];

  return (
    <div className="space-y-6" data-testid="daily-summary-panel">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#145A32]" />
            <span>Daily Executive Summary &amp; PDF Report</span>
          </h2>
          {report && (
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
              <span>Report Date: {report.reportDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{report.generatedAtEatLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                Auto-dispatch:{' '}
                {report.settings.enabled
                  ? `Daily at ${String(report.settings.sendHourEat).padStart(2, '0')}:${String(
                      report.settings.sendMinuteEat
                    ).padStart(2, '0')} EAT`
                  : 'Paused'}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSummary()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={downloadingPdf}
            data-testid="daily-summary-download-pdf"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#145A32]" />
            <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF Report'}</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => void handleSendNow()}
              disabled={sendingNow}
              data-testid="daily-summary-send-now"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#145A32] hover:bg-[#0E4424] text-white whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingNow ? 'Sending Report...' : 'Email PDF Report Now'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
          {error}
        </div>
      )}

      {notice && (
        <div
          data-testid="daily-summary-notice"
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {report && (
        <>
          {/* Executive KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Today&apos;s Total Sales</div>
              <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                {formatKes(report.sales.todayTotalSales)}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {report.sales.todayOrdersCount} orders · {report.sales.todayTraysSold} trays today
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Month-to-Date Sales</div>
              <div className="text-xl font-bold text-[#145A32] font-mono tabular-nums mt-1">
                {formatKes(report.sales.mtdTotalSales)}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {report.sales.mtdOrdersCount} orders · Collected {formatKes(report.sales.mtdPaymentsCollected)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">New Pending Orders</div>
              <div className="text-xl font-bold text-amber-700 font-mono tabular-nums mt-1">
                {report.pendingOrders.count} Orders
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {report.pendingOrders.totalTrays} trays · {formatKes(report.pendingOrders.totalValue)}
              </div>
            </div>

            <div
              className={`border rounded-xl p-4 ${
                report.inventory.alertCount > 0
                  ? 'bg-rose-50/60 border-rose-200'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="text-xs font-medium text-slate-500">Low-Stock Alerts</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  report.inventory.alertCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {report.inventory.alertCount > 0
                  ? `${report.inventory.alertCount} Alert(s)`
                  : 'All Nominal'}
              </div>
              <div className="text-xs text-slate-600 mt-1 tabular-nums">
                {report.inventory.totalTraysOnHand} trays on hand (Min {report.lowStockThreshold})
              </div>
            </div>
          </div>

          {/* Printable PDF-Ready Report Sheet */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-[#145A32] text-white px-5 py-4 border-b-2 border-[#F5B700] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-amber-200">
                  Lymbo Ventures General Supplies · Mombasa Operations
                </div>
                <h3 className="font-display text-base font-bold mt-0.5">
                  Daily Summary Report Preview ({report.reportDate})
                </h3>
              </div>
              <div className="text-xs text-emerald-100 font-mono tabular-nums">
                lymbo-daily-summary-{report.reportDate}.pdf
              </div>
            </div>

            <div className="p-5 space-y-6">
              {/* 1. Sales & Collections Breakdown */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2">
                  1. Total Sales &amp; Collections Summary
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3">Financial Metric</th>
                        <th className="py-2.5 px-3 text-right">Today ({report.reportDate})</th>
                        <th className="py-2.5 px-3 text-right">Month-to-Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2 px-3 text-slate-700">Eggs Subtotal Revenue</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                          {formatKes(report.sales.todayEggsRevenue)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">—</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-slate-700">Zone Transport Revenue</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-medium">
                          {formatKes(report.sales.todayTransportRevenue)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">—</td>
                      </tr>
                      <tr className="bg-slate-50/60 font-semibold">
                        <td className="py-2 px-3 text-slate-900">Total Sales Billed (Eggs + Transport)</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatKes(report.sales.todayTotalSales)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#145A32]">
                          {formatKes(report.sales.mtdTotalSales)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-slate-700">Payments Collected</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatKes(report.sales.todayPaymentsCollected)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatKes(report.sales.mtdPaymentsCollected)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-slate-700">Outstanding Receivables (Active Orders)</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-800 font-semibold">
                          {formatKes(report.sales.outstandingReceivables)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                          {report.sales.lifetimeOrdersCount} total active orders
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2. New Pending Orders */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2">
                  2. New Pending Orders ({report.pendingOrders.count})
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3">Order #</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3">Mombasa Zone</th>
                        <th className="py-2.5 px-3 text-right">Trays</th>
                        <th className="py-2.5 px-3 text-right">Total Bill</th>
                        <th className="py-2.5 px-3">Payment / Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.pendingOrders.items.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono font-bold text-slate-900">{o.orderNumber}</td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500">{o.orderDate}</td>
                          <td className="py-2 px-3 font-medium text-slate-800">{o.customerName}</td>
                          <td className="py-2 px-3 text-slate-600">{o.area}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{o.trays}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatKes(o.totalBill)}
                          </td>
                          <td className="py-2 px-3 text-slate-700">
                            {o.mpesaCode ? `M-Pesa ${o.mpesaCode}` : o.status}
                          </td>
                        </tr>
                      ))}
                      {report.pendingOrders.items.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-500">
                            No new pending orders awaiting review.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3. Low-Stock Alerts & Inventory */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-2">
                  3. Low-Stock Alerts &amp; Cold-Room Stock (Threshold: {report.lowStockThreshold} Trays)
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3 text-right">On Hand</th>
                        <th className="py-2.5 px-3 text-right">Safety Threshold</th>
                        <th className="py-2.5 px-3 text-right">Deficit</th>
                        <th className="py-2.5 px-3">Alert State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.inventory.allItems.map((item) => (
                        <tr key={item.productId} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-medium text-slate-900">{item.name}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                            {item.inStock} {item.unit}s
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {item.threshold} {item.unit}s
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700">
                            {item.deficit > 0 ? `-${item.deficit} ${item.unit}s` : '0'}
                          </td>
                          <td className="py-2 px-3 font-semibold">
                            {item.severity === 'out' && (
                              <span className="text-rose-700">OUT OF STOCK</span>
                            )}
                            {item.severity === 'critical' && (
                              <span className="text-rose-700">CRITICAL LOW STOCK</span>
                            )}
                            {item.severity === 'low' && (
                              <span className="text-amber-700">LOW STOCK ALERT</span>
                            )}
                            {item.severity === 'ok' && (
                              <span className="text-emerald-700">Healthy Stock</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* Automation Schedule & Recent Dispatch History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Schedule & Threshold Form */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 mb-3">
                <CalendarClock className="w-4 h-4 text-[#145A32]" />
                <h3 className="text-sm font-bold text-slate-900">Automated Daily Schedule &amp; Recipients</h3>
              </div>

              <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
                <label className="flex items-center justify-between gap-3 py-1">
                  <span className="font-medium text-slate-700">Enable Automated Daily Email Dispatch</span>
                  <input
                    type="checkbox"
                    checked={enabled}
                    disabled={!isSuperAdmin}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#145A32]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1" htmlFor="daily-send-hour">
                      Daily Send Time (EAT)
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        id="daily-send-hour"
                        disabled={!isSuperAdmin}
                        value={sendHourEat}
                        onChange={(e) => setSendHourEat(Number(e.target.value))}
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                      >
                        {Array.from({ length: 24 }, (_, h) => (
                          <option key={h} value={h}>
                            {String(h).padStart(2, '0')}:00
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Send minute"
                        disabled={!isSuperAdmin}
                        value={sendMinuteEat}
                        onChange={(e) => setSendMinuteEat(Number(e.target.value))}
                        className="w-24 px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                      >
                        {[0, 15, 30, 45].map((m) => (
                          <option key={m} value={m}>
                            :{String(m).padStart(2, '0')}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1" htmlFor="daily-stock-threshold">
                      Low-Stock Safety Threshold (Trays)
                    </label>
                    <input
                      id="daily-stock-threshold"
                      type="number"
                      min={1}
                      max={10000}
                      disabled={!isSuperAdmin}
                      value={lowStockThreshold}
                      onChange={(e) => setLowStockThreshold(Number(e.target.value) || 50)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1" htmlFor="daily-recipients">
                    Admin Recipient Emails (comma-separated)
                  </label>
                  <input
                    id="daily-recipients"
                    type="text"
                    disabled={!isSuperAdmin}
                    value={recipientsText}
                    onChange={(e) => setRecipientsText(e.target.value)}
                    placeholder="jkiiru8251@gmail.com, lymboventures0@gmail.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 py-1">
                  <span className="font-medium text-slate-700">Attach Print-Ready A4 PDF File</span>
                  <input
                    type="checkbox"
                    checked={includePdfAttachment}
                    disabled={!isSuperAdmin}
                    onChange={(e) => setIncludePdfAttachment(e.target.checked)}
                    className="w-4 h-4 accent-[#145A32]"
                  />
                </label>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-[11px] text-slate-500">
                    Last run: {formatEatDateTime(report.settings.lastSentAt)}
                    {report.settings.lastStatus ? ` · ${report.settings.lastStatus}` : ''}
                  </div>
                  {isSuperAdmin && (
                    <button
                      type="submit"
                      disabled={savingSettings}
                      data-testid="daily-summary-save-settings"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingSettings ? 'Saving...' : 'Save Schedule'}</span>
                    </button>
                  )}
                </div>
              </form>
            </div>

            {/* Dispatch History */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#145A32]" />
                  <h3 className="text-sm font-bold text-slate-900">Recent Daily Summary Dispatches</h3>
                </div>
                <span className="text-[11px] text-slate-500">
                  Sender: {data?.transport?.senderEmail || 'lymboventures0@gmail.com'}
                </span>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Recipient</th>
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentDispatches.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2 px-3 font-medium text-slate-800">{d.recipient_email}</td>
                        <td className="py-2 px-3 font-mono text-[11px] tabular-nums text-slate-500">
                          {formatEatDateTime(d.sent_at)}
                        </td>
                        <td className="py-2 px-3">
                          {d.status === 'Success' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Sent
                            </span>
                          ) : (
                            <div className="text-rose-700">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <XCircle className="w-3.5 h-3.5" />
                                Failed
                              </span>
                              {d.error_message && (
                                <div className="text-[11px] text-rose-600 mt-0.5 line-clamp-2">
                                  {d.error_message}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    {recentDispatches.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-500">
                          No daily summary emails dispatched yet. Click &quot;Email PDF Report Now&quot; to test or wait for the scheduled EAT send time.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
