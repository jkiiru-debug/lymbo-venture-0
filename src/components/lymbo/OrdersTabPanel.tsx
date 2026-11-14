import React, { useEffect, useState, useCallback } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Check,
  Copy,
  FileText,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';

interface OrderRow {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  source: string;
  customer_id: number;
  customer: string;
  customer_phone: string | null;
  customer_area: string | null;
  customer_address: string | null;
  customer_type: string;
  sales_rep: string | null;
  trays: number;
  total: number;
  paid: number;
  balance: number;
  invoice_number: string | null;
  delivery_note_no: string | null;
}

interface CustomerRow {
  id: number;
  name: string;
  type: string;
  phone: string | null;
  area: string | null;
}

interface LpoRow {
  id: number;
  customer_id: number;
  lpo_number: string;
  agreed_price: number;
}

export const OrdersTabPanel: React.FC<{ onOrdersChanged?: (orders: OrderRow[]) => void }> = ({
  onOrdersChanged,
}) => {
  const { hasPermissionString } = useRoleGuard();
  const canCreate = hasPermissionString('orders:create');
  const canEdit = hasPermissionString('orders:edit');
  const canDelete = hasPermissionString('orders:delete');

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [lpos, setLpos] = useState<LpoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create order modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState<number>(1);
  const [newLpoId, setNewLpoId] = useState<string>('');
  const [newQuantity, setNewQuantity] = useState<number>(10);
  const [newSource, setNewSource] = useState<string>('phone');
  const [newStatus, setNewStatus] = useState<string>('confirmed');
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const [ordList, custList, lpoList] = await Promise.all([
        apiFetch<OrderRow[]>(`/api/orders${q}`),
        apiFetch<CustomerRow[]>('/api/customers'),
        apiFetch<LpoRow[]>('/api/lpos'),
      ]);
      setOrders(ordList);
      setCustomers(custList);
      setLpos(lpoList);
      if (custList.length && !custList.some((c) => c.id === newCustomerId)) {
        setNewCustomerId(custList[0].id);
      }
      onOrdersChanged?.(ordList);
      window.dispatchEvent(
        new CustomEvent('lymbo:orders-updated', {
          detail: {
            orders: ordList.map((o) => ({
              id: o.order_number,
              createdAt: o.order_date,
              trays: o.trays,
              grandTotal: o.total,
              orderStatus: o.status,
              deliveryArea: o.customer_area,
            })),
          },
        })
      );
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to load orders' });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, newCustomerId, onOrdersChanged]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === orders.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(orders.map((o) => o.id));
    }
  };

  const handleBatchStatus = async (nextStatus: string) => {
    if (!selectedIds.length) return;
    try {
      await apiFetch('/api/orders/batch-status', {
        method: 'POST',
        body: JSON.stringify({ orderIds: selectedIds, status: nextStatus }),
      });
      setBanner({ type: 'ok', text: `Updated ${selectedIds.length} order(s) to "${nextStatus}".` });
      setSelectedIds([]);
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Batch update failed' });
    }
  };

  const handleSingleStatus = async (orderId: number, nextStatus: string) => {
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to update status' });
    }
  };

  const handleDeleteOrder = async (orderId: number) => {
    try {
      await apiFetch(`/api/orders/${orderId}`, { method: 'DELETE' });
      setBanner({ type: 'ok', text: 'Draft/pending order deleted.' });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Cannot delete order' });
    }
  };

  const handleCopyOrderData = async (o: OrderRow) => {
    const text = `REF: ${o.order_number} | CUSTOMER: ${o.customer} | PHONE: ${o.customer_phone || 'N/A'} | AREA: ${o.customer_area || 'Mombasa'} | TRAYS: ${o.trays} | TOTAL: KES ${Number(o.total).toLocaleString()} | BAL: KES ${Number(o.balance).toLocaleString()}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(o.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === o.id ? null : curr)), 2000);
    } catch {
      setBanner({ type: 'err', text: 'Clipboard access blocked in browser' });
    }
  };

  const handleBulkPrintInvoices = () => {
    const targetOrders = orders.filter((o) => selectedIds.includes(o.id));
    if (!targetOrders.length) return;

    const doc = new jsPDF();
    targetOrders.forEach((ord, idx) => {
      if (idx > 0) doc.addPage();
      doc.setFillColor(20, 90, 50);
      doc.rect(0, 0, 210, 32, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18);
      doc.text('LYMBO VENTURES GENERAL SUPPLIES', 14, 15);
      doc.setFontSize(10);
      doc.text('Mombasa, Kenya · Fresh Eggs & Institutional Supply · M-Pesa Paybill 625625', 14, 23);

      doc.setTextColor(23, 28, 25);
      doc.setFontSize(14);
      doc.text(`TAX INVOICE / DISPATCH SUMMARY`, 14, 46);
      doc.setFontSize(10);
      doc.text(`Invoice Ref: ${ord.invoice_number || `INV-${ord.order_number}`}`, 14, 54);
      doc.text(`Order Ref: ${ord.order_number}`, 14, 60);
      doc.text(`Date: ${ord.order_date}`, 14, 66);

      doc.text(`Bill To: ${ord.customer}`, 120, 54);
      doc.text(`Phone: ${ord.customer_phone || '—'}`, 120, 60);
      doc.text(`Area: ${ord.customer_area || 'Mombasa'}`, 120, 66);

      const unitPrice = ord.trays > 0 ? Math.round(ord.total / ord.trays) : 500;
      autoTable(doc, {
        startY: 76,
        head: [['Item Description', 'Qty (Trays)', 'Unit Rate (KES)', 'Line Total (KES)']],
        body: [
          [
            'Grade A Fresh Farm Eggs (Tray of 30)',
            String(ord.trays),
            unitPrice.toLocaleString(),
            Number(ord.total).toLocaleString(),
          ],
        ],
        headStyles: { fillColor: [20, 90, 50] },
      });

      const finalY = (doc as any).lastAutoTable?.finalY || 110;
      doc.setFontSize(11);
      doc.text(`Total Billed: KES ${Number(ord.total).toLocaleString()}`, 14, finalY + 14);
      doc.text(`Amount Paid: KES ${Number(ord.paid).toLocaleString()}`, 14, finalY + 21);
      doc.text(`Balance Due: KES ${Number(ord.balance).toLocaleString()}`, 14, finalY + 28);
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text(`Page ${idx + 1} of ${targetOrders.length} · Generated by Lymbo Ventures Operations Portal`, 14, 282);
    });

    doc.save(`lymbo-bulk-invoices-${new Date().toISOString().slice(0, 10)}.pdf`);
    setBanner({ type: 'ok', text: `Generated combined multi-page PDF for ${targetOrders.length} invoice(s).` });
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: newCustomerId,
          lpo_id: newLpoId ? Number(newLpoId) : null,
          source: newSource,
          status: newStatus,
          items: [{ product_id: 1, quantity: newQuantity }],
        }),
      });
      setShowNewModal(false);
      setBanner({ type: 'ok', text: 'New sales order created in SQLite master ledger.' });
      await loadData();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Failed to create order' });
    } finally {
      setCreating(false);
    }
  };

  const buildWhatsAppConfirmUrl = (o: OrderRow) => {
    const cleanDigits = String(o.customer_phone || '254727811266').replace(/[^0-9]/g, '');
    const waPhone = cleanDigits.startsWith('0')
      ? `254${cleanDigits.slice(1)}`
      : cleanDigits.startsWith('254')
      ? cleanDigits
      : `254${cleanDigits}`;
    const msg = `Hello ${o.customer}, your Lymbo Ventures order ${o.order_number} (${o.trays} egg trays, total KES ${Number(o.total).toLocaleString()}) for ${o.customer_area || 'Mombasa'} has been confirmed for dispatch. Queries: 0727 811 266.`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Orders &amp; Dispatch Queue</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Select orders for batch status updates, sequential multi-page tax invoice printing, or driver dispatch copy
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="processing">Processing</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Sales Order</span>
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Batch Toolbar */}
      {selectedIds.length > 0 && (
        <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold">
            {selectedIds.length} order(s) selected
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => handleBatchStatus('confirmed')}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg"
                >
                  Confirm Selected
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchStatus('processing')}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-xs font-semibold rounded-lg"
                >
                  Mark Processing
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchStatus('cancelled')}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-xs font-semibold rounded-lg"
                >
                  Decline / Cancel
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleBulkPrintInvoices}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold rounded-lg"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Bulk Print Tax Invoices (PDF)</span>
            </button>
          </div>
        </div>
      )}

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-3 w-8">
                  <input
                    type="checkbox"
                    checked={orders.length > 0 && selectedIds.length === orders.length}
                    onChange={toggleSelectAll}
                    aria-label="Select all orders"
                    className="accent-[#145A32]"
                  />
                </th>
                <th className="py-3 px-3">Order Ref</th>
                <th className="py-3 px-3">Customer &amp; Area</th>
                <th className="py-3 px-3">Trays</th>
                <th className="py-3 px-3">Total (KES)</th>
                <th className="py-3 px-3">Balance</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Dispatch Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(o.id)}
                      onChange={() => toggleSelect(o.id)}
                      aria-label={`Select order ${o.order_number}`}
                      className="accent-[#145A32]"
                    />
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-mono font-bold text-slate-900">{o.order_number}</div>
                    <div className="text-[11px] text-slate-400">{o.order_date} · {o.source || 'web'}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{o.customer}</div>
                    <div className="text-[11px] text-slate-500">
                      {o.customer_area || 'Mombasa'} {o.customer_phone ? `· ${o.customer_phone}` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold tabular-nums">{o.trays}</td>
                  <td className="py-3 px-3 font-mono font-semibold tabular-nums">
                    {Number(o.total).toLocaleString()}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums">
                    <span className={o.balance > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>
                      {Number(o.balance).toLocaleString()}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {canEdit ? (
                      <select
                        value={o.status}
                        onChange={(e) => handleSingleStatus(o.id, e.target.value)}
                        className="px-2 py-1 border border-slate-300 rounded text-xs bg-white font-medium"
                      >
                        <option value="draft">draft</option>
                        <option value="pending">pending</option>
                        <option value="confirmed">confirmed</option>
                        <option value="processing">processing</option>
                        <option value="delivered">delivered</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                    ) : (
                      <span className="capitalize font-semibold">{o.status}</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyOrderData(o)}
                        title="Copy order summary for driver"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 hover:border-slate-400 rounded-md text-[11px] font-semibold text-slate-700"
                      >
                        {copiedId === o.id ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === o.id ? 'Copied' : 'Copy'}</span>
                      </button>

                      <a
                        href={buildWhatsAppConfirmUrl(o)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Send WhatsApp Delivery Confirmation"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 rounded-md text-[11px] font-semibold"
                      >
                        <Send className="w-3 h-3" />
                        <span>WhatsApp</span>
                      </a>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(o.id)}
                          title="Delete unfulfilled order"
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!orders.length && !loading && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No matching orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Order Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Create Sales Order</h3>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Customer</label>
                <select
                  value={newCustomerId}
                  onChange={(e) => setNewCustomerId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.type}) — {c.area || 'Mombasa'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">LPO Contract (Optional)</label>
                <select
                  value={newLpoId}
                  onChange={(e) => setNewLpoId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Standard Dynamic Rate</option>
                  {lpos
                    .filter((l) => l.customer_id === newCustomerId)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        LPO #{l.lpo_number} (KES {l.agreed_price}/tray)
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity (Trays)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newQuantity}
                    onChange={(e) => setNewQuantity(Math.max(1, parseInt(e.target.value || '1', 10)))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Channel / Source</label>
                  <select
                    value={newSource}
                    onChange={(e) => setNewSource(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="phone">Phone</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="lpo">Institutional LPO</option>
                    <option value="walk_in">Walk-in</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="confirmed">Confirmed</option>
                  <option value="pending">Pending</option>
                  <option value="processing">Processing</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white rounded-lg text-xs font-semibold"
                >
                  {creating ? 'Saving...' : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
