import React, { useEffect, useState, useCallback } from 'react';
import { Banknote, FileSpreadsheet, RefreshCw, TrendingUp, X } from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';
import DailyOrdersLineChart from '../DailyOrdersLineChart';

export const AccountsTabPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canCreate = hasPermissionString('accounts:create');

  const [summary, setSummary] = useState<any>(null);
  const [balances, setBalances] = useState<any[]>([]);
  const [lpoReport, setLpoReport] = useState<any[]>([]);
  const [areaSales, setAreaSales] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payment form
  const [payOrderId, setPayOrderId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('mpesa');
  const [payMpesaCode, setPayMpesaCode] = useState('');

  // Expense form
  const [expCategory, setExpCategory] = useState('Fuel & Fleet');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, bal, lpo, area, inv, pay] = await Promise.all([
        apiFetch('/api/reports/summary'),
        apiFetch('/api/reports/balances'),
        apiFetch('/api/reports/lpo'),
        apiFetch('/api/reports/by-area'),
        apiFetch('/api/invoices'),
        apiFetch('/api/payments'),
      ]);
      setSummary(sum);
      setBalances(bal);
      setLpoReport(lpo);
      setAreaSales(area);
      setInvoices(inv);
      setPayments(pay);
      window.dispatchEvent(new CustomEvent('lymbo:tab-changed', { detail: { tab: 'reports' } }));
      window.dispatchEvent(new CustomEvent('lymbo:reports-rendered'));
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to load accounts data' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          order_id: Number(payOrderId),
          amount: parseFloat(payAmount),
          method: payMethod,
          mpesa_code: payMpesaCode.trim() || null,
        }),
      });
      setNotice({ type: 'ok', text: 'Payment recorded and linked invoices synchronized.' });
      setPayOrderId('');
      setPayAmount('');
      setPayMpesaCode('');
      await loadAccounts();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Payment recording failed' });
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: expCategory,
          amount: parseFloat(expAmount),
          note: expNote.trim() || null,
        }),
      });
      setNotice({ type: 'ok', text: 'Operational expense logged.' });
      setExpAmount('');
      setExpNote('');
      await loadAccounts();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Expense failed' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Accounts, Invoices, M-Pesa &amp; LPO Reconciliation
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time financial position, automatic Paid/Pending/Overdue invoice sync, and monthly institutional LPO progress
          </p>
        </div>
        <button
          type="button"
          onClick={loadAccounts}
          className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Row */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase text-slate-500 font-semibold">Sales Billed</div>
            <div className="font-mono text-lg font-bold text-slate-900 mt-1 tabular-nums">
              KES {Number(summary.sales_billed).toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase text-slate-500 font-semibold">Payments Received</div>
            <div className="font-mono text-lg font-bold text-emerald-700 mt-1 tabular-nums">
              KES {Number(summary.payments_received).toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase text-slate-500 font-semibold">Outstanding AR</div>
            <div className="font-mono text-lg font-bold text-amber-700 mt-1 tabular-nums">
              KES {Number(summary.outstanding).toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase text-slate-500 font-semibold">Expenses + Stock</div>
            <div className="font-mono text-lg font-bold text-slate-800 mt-1 tabular-nums">
              KES {Number(summary.expenses + summary.stock_purchases).toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-[11px] uppercase text-slate-500 font-semibold">Overdue Invoices</div>
            <div className="font-mono text-lg font-bold text-rose-700 mt-1 tabular-nums">
              {summary.invoices_overdue}
            </div>
          </div>
        </div>
      )}

      {/* Demand Chart */}
      <DailyOrdersLineChart />

      {/* Record Payment + Record Expense */}
      {canCreate && (
        <div className="grid lg:grid-cols-2 gap-5">
          <form onSubmit={handleRecordPayment} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <Banknote className="w-4 h-4 text-[#145A32]" />
              <span>Record M-Pesa / Payment (Auto-Syncs Invoices)</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <input
                type="number"
                required
                value={payOrderId}
                onChange={(e) => setPayOrderId(e.target.value)}
                placeholder="Order ID (e.g. 1)"
                className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="number"
                required
                min={1}
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="Amount KES"
                className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="mpesa">M-Pesa</option>
                <option value="bank">Bank EFT</option>
                <option value="cash">Cash</option>
              </select>
              <input
                type="text"
                value={payMpesaCode}
                onChange={(e) => setPayMpesaCode(e.target.value)}
                placeholder="M-Pesa Ref"
                className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg"
            >
              Record Payment
            </button>
          </form>

          <form onSubmit={handleRecordExpense} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#145A32]" />
              <span>Log Operational Expense</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <input
                type="text"
                required
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                placeholder="Category"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
              />
              <input
                type="number"
                required
                min={1}
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="Amount KES"
                className="px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="text"
                value={expNote}
                onChange={(e) => setExpNote(e.target.value)}
                placeholder="Expense details"
                className="px-2.5 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              Save Expense
            </button>
          </form>
        </div>
      )}

      {/* Invoices & LPO Allocation Progress */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-xs uppercase text-slate-600 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#145A32]" />
            <span>Invoices Ledger</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Invoice #</th>
                  <th className="py-2 px-3">Order</th>
                  <th className="py-2 px-3">Total (KES)</th>
                  <th className="py-2 px-3">Due Date</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2 px-3 font-mono font-bold">{inv.invoice_number}</td>
                    <td className="py-2 px-3 font-mono">#{inv.order_id}</td>
                    <td className="py-2 px-3 font-mono">{Number(inv.total).toLocaleString()}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{inv.due_date}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          inv.status === 'Paid'
                            ? 'bg-emerald-50 text-emerald-800'
                            : inv.status === 'Overdue'
                            ? 'bg-rose-50 text-rose-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-xs uppercase text-slate-600">
            Institutional LPO Allocations Progress
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">LPO #</th>
                  <th className="py-2 px-3">Institution</th>
                  <th className="py-2 px-3">Period</th>
                  <th className="py-2 px-3">Alloc / Deliv</th>
                  <th className="py-2 px-3">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lpoReport.map((r, i) => (
                  <tr key={`${r.lpo_number}-${r.period}-${i}`}>
                    <td className="py-2 px-3 font-mono font-bold">{r.lpo_number}</td>
                    <td className="py-2 px-3">{r.customer}</td>
                    <td className="py-2 px-3 font-mono">{r.period}</td>
                    <td className="py-2 px-3 font-mono">
                      {r.allocated} / {r.delivered}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-[#145A32]">{r.remaining} trays</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Customer Balances & Area Sales + Recent Payments */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-xs uppercase text-slate-600">
            Customer Balances (Billed / Paid / Owing)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Customer</th>
                  <th className="py-2 px-3">Billed</th>
                  <th className="py-2 px-3">Paid</th>
                  <th className="py-2 px-3">Owing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {balances.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2 px-3 font-semibold">{b.name}</td>
                    <td className="py-2 px-3 font-mono">{Number(b.billed).toLocaleString()}</td>
                    <td className="py-2 px-3 font-mono text-emerald-700">{Number(b.paid).toLocaleString()}</td>
                    <td className="py-2 px-3 font-mono font-bold text-amber-700">
                      {Number(b.owing).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-xs uppercase text-slate-600">
            Mombasa Area Sales &amp; Recent M-Pesa Receipts
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Area</th>
                  <th className="py-2 px-3">Orders</th>
                  <th className="py-2 px-3">Trays</th>
                  <th className="py-2 px-3">Sales (KES)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {areaSales.map((a) => (
                  <tr key={a.area}>
                    <td className="py-2 px-3 font-semibold">{a.area}</td>
                    <td className="py-2 px-3 font-mono">{a.orders}</td>
                    <td className="py-2 px-3 font-mono">{a.trays}</td>
                    <td className="py-2 px-3 font-mono font-bold">{Number(a.sales).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {payments.length > 0 && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600">
              Latest receipt: <strong>{payments[0].mpesa_code || payments[0].method.toUpperCase()}</strong> — KES{' '}
              {Number(payments[0].amount).toLocaleString()} ({payments[0].customer_name})
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
