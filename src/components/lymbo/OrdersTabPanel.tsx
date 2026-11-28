import React, { useEffect, useState, useCallback } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

interface OrderRow {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  source: string;
  customer_id: number;
  customer: string;
  customer_phone: string | null;
  customer_email?: string | null;
  resolved_customer_email?: string | null;
  customer_area: string | null;
  customer_address: string | null;
  customer_type: string;
  sales_rep: string | null;
  trays: number;
  eggs_subtotal?: number;
  transport_fee?: number;
  total: number;
  paid: number;
  balance: number;
  invoice_number: string | null;
  delivery_note_no: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  approval_email_sent_at?: string | null;
  approval_email_id?: number | null;
  mpesa_transaction_code?: string | null;
  mpesa_code_shared_via?: string | null;
  mpesa_code_submitted_at?: string | null;
  payment_verified_at?: string | null;
  payment_verified_by?: string | null;
  dispatch_cleared?: boolean;
  dispatch_block_reason?: string | null;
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

interface OrderDetailItem {
  id: number;
  product_id: number;
  product: string;
  quantity: number;
  unit_price: number;
}

interface OrderDetailPayload {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  source: string;
  customer: string;
  customer_phone: string | null;
  customer_area: string | null;
  customer_address: string | null;
  customer_type: string;
  resolved_customer_email?: string | null;
  customer_email?: string | null;
  sales_rep?: string | null;
  trays: number;
  eggs_subtotal?: number;
  transport_fee?: number;
  total: number;
  paid: number;
  balance: number;
  approved_at?: string | null;
  approved_by?: string | null;
  approval_email_sent_at?: string | null;
  mpesa_transaction_code?: string | null;
  mpesa_code_shared_via?: string | null;
  mpesa_code_submitted_at?: string | null;
  payment_verified_at?: string | null;
  payment_verified_by?: string | null;
  dispatch_cleared?: boolean;
  dispatch_block_reason?: string | null;
  items: OrderDetailItem[];
}

interface EmailPreviewDetails {
  fromEmail: string;
  toEmail: string;
  subject: string;
  paybillNumber: string;
  accountNumber: string;
  eggsSubtotal?: number;
  transportFee?: number;
  totalBilled: number;
  amountPaid: number;
  amountToPay: number;
  formattedEggsSubtotal?: string;
  formattedTransportFee?: string;
  formattedTotalBilled: string;
  formattedAmountPaid: string;
  formattedAmount: string;
  itemsSummary: string;
  body: string;
  htmlBody?: string;
}

interface EmailPreviewResponse {
  orderId: number;
  orderNumber: string;
  currentStatus: string;
  customerName: string;
  customerPhone: string | null;
  customerArea: string;
  customerAddress: string | null;
  alreadyApproved: boolean;
  alreadyEmailed: boolean;
  hasRealRecipientEmail: boolean;
  approvalEmailSentAt: string | null;
  preview: EmailPreviewDetails;
}

interface ApproveOrderResponse {
  order: OrderDetailPayload | null;
  emailSent: boolean;
  duplicateBlocked: boolean;
  emailError: string | null;
  outboxEmailId: number | null;
  emailPreview: {
    fromEmail: string;
    toEmail: string;
    subject: string;
    paybillNumber: string;
    accountNumber: string;
    amountToPay: number;
    itemsSummary: string;
    body: string;
  } | null;
}

interface SingleOrderUpdateResponse extends Partial<OrderDetailPayload> {
  emailSent?: boolean;
  duplicateBlocked?: boolean;
  emailError?: string | null;
  emailPreview?: ApproveOrderResponse['emailPreview'];
}

interface BatchStatusResponse {
  updatedCount: number;
  status: string;
  emailsSent?: number;
  duplicatesBlocked?: number;
  emailsFailed?: number;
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
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Create order modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState<number>(1);
  const [newLpoId, setNewLpoId] = useState<string>('');
  const [newQuantity, setNewQuantity] = useState<number>(10);
  const [newSource, setNewSource] = useState<string>('phone');
  const [newStatus, setNewStatus] = useState<string>('confirmed');
  const [creating, setCreating] = useState(false);

  // Order Details + Dedicated Email Preview Modal state
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [orderDetailData, setOrderDetailData] = useState<OrderDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [isEmailPreviewModalOpen, setIsEmailPreviewModalOpen] = useState(false);
  const [emailPreviewData, setEmailPreviewData] = useState<EmailPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [verifyMpesaCode, setVerifyMpesaCode] = useState('');
  const [verifyMpesaVia, setVerifyMpesaVia] = useState<'whatsapp' | 'portal' | 'staff'>('whatsapp');
  const [verifyingMpesa, setVerifyingMpesa] = useState(false);
  const [verifyMpesaMsg, setVerifyMpesaMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getErrorMessage(err, 'Failed to load orders') });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, newCustomerId, onOrdersChanged]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isEmailPreviewModalOpen) {
        setIsEmailPreviewModalOpen(false);
      } else if (selectedOrderId !== null) {
        setSelectedOrderId(null);
        setOrderDetailData(null);
        setEmailPreviewData(null);
        setDetailError(null);
        setPreviewError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEmailPreviewModalOpen, selectedOrderId]);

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
      const res = await apiFetch<BatchStatusResponse>('/api/orders/batch-status', {
        method: 'POST',
        body: JSON.stringify({ orderIds: selectedIds, status: nextStatus }),
      });
      if (nextStatus === 'approved') {
        const sentCount = Number(res?.emailsSent || 0);
        const blockedCount = Number(res?.duplicatesBlocked || 0);
        const failedCount = Number(res?.emailsFailed || 0);
        setBanner({
          type: failedCount > 0 ? 'warn' : 'ok',
          text: `Approved ${selectedIds.length} order(s). Paybill confirmation emails sent: ${sentCount}${
            blockedCount > 0 ? ` · Duplicate emails prevented: ${blockedCount}` : ''
          }${failedCount > 0 ? ` · Email delivery failed: ${failedCount} (recorded in Email Audit Log)` : ''}.`,
        });
      } else {
        setBanner({ type: 'ok', text: `Updated ${selectedIds.length} order(s) to "${nextStatus}".` });
      }
      setSelectedIds([]);
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getErrorMessage(err, 'Batch update failed') });
    }
  };

  const openOrderDetails = async (orderId: number) => {
    setSelectedOrderId(orderId);
    setOrderDetailData(null);
    setIsEmailPreviewModalOpen(false);
    setEmailPreviewData(null);
    setPreviewError(null);
    setDetailError(null);
    setVerifyMpesaMsg(null);
    setLoadingDetail(true);
    try {
      const detail = await apiFetch<OrderDetailPayload>(`/api/orders/${orderId}`);
      setOrderDetailData(detail);
      setVerifyMpesaCode(detail?.mpesa_transaction_code || '');
    } catch (err: unknown) {
      setDetailError(getErrorMessage(err, 'Failed to load order details'));
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeOrderDetails = () => {
    setSelectedOrderId(null);
    setOrderDetailData(null);
    setIsEmailPreviewModalOpen(false);
    setEmailPreviewData(null);
    setPreviewError(null);
    setDetailError(null);
    setVerifyMpesaMsg(null);
    setVerifyMpesaCode('');
  };

  const handleVerifyOrderMpesa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderDetailData) return;
    const cleanCode = verifyMpesaCode.trim().toUpperCase();
    if (!cleanCode) {
      setVerifyMpesaMsg({
        type: 'err',
        text: 'Enter the M-Pesa transaction code received via portal or WhatsApp (e.g. UJK92817XP).',
      });
      return;
    }
    setVerifyingMpesa(true);
    setVerifyMpesaMsg(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        order: OrderDetailPayload;
        mpesa_transaction_code: string;
        dispatch_cleared: boolean;
      }>(`/api/orders/${orderDetailData.id}/verify-mpesa`, {
        method: 'POST',
        body: JSON.stringify({
          mpesa_code: cleanCode,
          shared_via: verifyMpesaVia,
          mark_paid: true,
        }),
      });
      setOrderDetailData(res.order);
      setVerifyMpesaCode(res.mpesa_transaction_code);
      setVerifyMpesaMsg({
        type: 'ok',
        text: `M-Pesa code ${res.mpesa_transaction_code} verified (${verifyMpesaVia}). Dispatch clearance is now UNLOCKED.`,
      });
      setBanner({
        type: 'ok',
        text: `Order ${orderDetailData.order_number} M-Pesa code ${res.mpesa_transaction_code} verified — ready for dispatch.`,
      });
      await loadData();
    } catch (err: unknown) {
      setVerifyMpesaMsg({
        type: 'err',
        text: getErrorMessage(err, 'Unable to verify M-Pesa transaction code'),
      });
    } finally {
      setVerifyingMpesa(false);
    }
  };

  const closeEmailPreviewModal = () => {
    setIsEmailPreviewModalOpen(false);
    setPreviewError(null);
  };

  const handleLoadEmailPreview = async (orderId: number) => {
    setIsEmailPreviewModalOpen(true);
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const preview = await apiFetch<EmailPreviewResponse>(`/api/orders/${orderId}/email-preview`);
      setEmailPreviewData(preview);
    } catch (err: unknown) {
      setPreviewError(getErrorMessage(err, 'Failed to generate Paybill confirmation email preview'));
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleApproveOrder = async (o: { id: number; order_number: string; status?: string }) => {
    setApprovingId(o.id);
    try {
      const endpoint =
        o.status && ['approved', 'confirmed', 'processing'].includes(o.status)
          ? `/api/orders/${o.id}/resend-email`
          : `/api/orders/${o.id}/approve`;
      const res = await apiFetch<ApproveOrderResponse>(endpoint, {
        method: 'POST',
      });
      if (res?.emailSent && res?.emailPreview) {
        setBanner({
          type: 'ok',
          text: `Order ${o.order_number} approved. Paybill ${res.emailPreview.paybillNumber} confirmation email sent to ${res.emailPreview.toEmail} (Acct: ${res.emailPreview.accountNumber} · Amount: KES ${Number(
            res.emailPreview.amountToPay || 0
          ).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
        });
      } else if (res?.emailError) {
        setBanner({
          type: 'warn',
          text: `Order ${o.order_number} approved, but confirmation email failed: ${res.emailError}. Outcome recorded in Email Audit Log.`,
        });
      } else if (res?.duplicateBlocked) {
        setBanner({
          type: 'ok',
          text: `Order ${o.order_number} is approved. Duplicate-email guard prevented resending the Paybill confirmation email.`,
        });
      } else {
        setBanner({
          type: 'ok',
          text: `Order ${o.order_number} approved.`,
        });
      }
      await loadData();
      if (selectedOrderId === o.id) {
        const refreshedDetail = await apiFetch<OrderDetailPayload>(`/api/orders/${o.id}`);
        setOrderDetailData(refreshedDetail);
        if (isEmailPreviewModalOpen) {
          const refreshedPreview = await apiFetch<EmailPreviewResponse>(`/api/orders/${o.id}/email-preview`);
          setEmailPreviewData(refreshedPreview);
        }
      }
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getErrorMessage(err, 'Failed to approve order') });
    } finally {
      setApprovingId(null);
    }
  };

  const handleSingleStatus = async (orderId: number, nextStatus: string) => {
    try {
      const res = await apiFetch<SingleOrderUpdateResponse>(`/api/orders/${orderId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (nextStatus === 'approved') {
        if (res?.emailSent && res?.emailPreview) {
          setBanner({
            type: 'ok',
            text: `Order ${res.order_number || orderId} approved. Paybill ${res.emailPreview.paybillNumber} confirmation email sent to ${res.emailPreview.toEmail} (Acct: ${res.emailPreview.accountNumber} · Amount: KES ${Number(
              res.emailPreview.amountToPay || 0
            ).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`,
          });
        } else if (res?.emailError) {
          setBanner({
            type: 'warn',
            text: `Order ${res.order_number || orderId} approved, but confirmation email failed: ${res.emailError}. Outcome recorded in Email Audit Log.`,
          });
        } else if (res?.duplicateBlocked) {
          setBanner({
            type: 'ok',
            text: `Order ${res?.order_number || orderId} already had its Paybill confirmation email sent (duplicate blocked).`,
          });
        }
      }
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getErrorMessage(err, 'Failed to update status') });
    }
  };

  const handleDeleteOrder = async (orderId: number) => {
    try {
      await apiFetch(`/api/orders/${orderId}`, { method: 'DELETE' });
      setBanner({ type: 'ok', text: 'Draft/pending order deleted.' });
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getErrorMessage(err, 'Cannot delete order') });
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

      const docWithAutoTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
      const finalY = docWithAutoTable.lastAutoTable?.finalY || 110;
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
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getErrorMessage(err, 'Failed to create order') });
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
    const msg = `Hello ${o.customer}, your Lymbo Ventures order ${o.order_number} (${o.trays} egg trays, total KES ${Number(o.total).toLocaleString()}) for ${o.customer_area || 'Mombasa'} has been approved for dispatch. Queries: 0727 811 266.`;
    return `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Orders &amp; Dispatch Queue</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Approve pending orders to trigger Paybill confirmation emails (duplicate-guarded), print multi-page invoices, or copy dispatch notes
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
            <option value="approved">Approved</option>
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
          data-testid="orders-action-banner"
          className={`px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between gap-3 border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : banner.type === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'warn' && <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />}
            <span>{banner.text}</span>
          </span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss message">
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
                  data-testid="batch-approve-orders-button"
                  onClick={() => handleBatchStatus('approved')}
                  className="px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] border border-emerald-500 text-xs font-semibold rounded-lg"
                >
                  Approve &amp; Send Paybill Email
                </button>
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
                <th className="py-3 px-3">Status &amp; Paybill Email</th>
                <th className="py-3 px-3 text-right">Approval &amp; Dispatch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => {
                const emailSent = Boolean(o.approval_email_sent_at);
                const canApproveRow =
                  canEdit && (o.status === 'pending' || o.status === 'draft' || !emailSent) && o.status !== 'cancelled' && o.status !== 'delivered';
                return (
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
                      <button
                        type="button"
                        onClick={() => void openOrderDetails(o.id)}
                        className="font-mono font-bold text-[#145A32] hover:underline text-left"
                      >
                        {o.order_number}
                      </button>
                      <div className="text-[11px] text-slate-400">{o.order_date} · {o.source || 'web'}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{o.customer}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.customer_area || 'Mombasa'} {o.customer_phone ? `· ${o.customer_phone}` : ''}
                      </div>
                      {(o.resolved_customer_email || o.customer_email) && (
                        <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {o.resolved_customer_email || o.customer_email}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold tabular-nums">{o.trays}</td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">{Number(o.total).toLocaleString()}</div>
                      {Number(o.transport_fee || 0) > 0 && (
                        <div className="text-[10px] text-slate-500">
                          Eggs {Number(o.eggs_subtotal ?? Math.max(0, o.total - Number(o.transport_fee || 0))).toLocaleString()} + Trans{' '}
                          {Number(o.transport_fee || 0).toLocaleString()}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      <span className={o.balance > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>
                        {Number(o.balance).toLocaleString()}
                      </span>
                      <div className="text-[10px] mt-0.5">
                        {o.dispatch_cleared ? (
                          <span className="text-[#145A32] font-semibold">
                            Cleared{o.mpesa_transaction_code ? ` (${o.mpesa_transaction_code})` : ''}
                          </span>
                        ) : (
                          <span className="text-amber-700">Dispatch Locked</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 space-y-1">
                      {canEdit ? (
                        <select
                          aria-label={`Order status for ${o.order_number}`}
                          value={o.status}
                          onChange={(e) => handleSingleStatus(o.id, e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded text-xs bg-white font-medium"
                        >
                          <option value="draft">draft</option>
                          <option value="pending">pending</option>
                          <option value="approved">approved</option>
                          <option value="confirmed">confirmed</option>
                          <option value="processing">processing</option>
                          <option value="delivered">delivered</option>
                          <option value="cancelled">cancelled</option>
                        </select>
                      ) : (
                        <span className="capitalize font-semibold block">{o.status}</span>
                      )}
                      {emailSent ? (
                        <div
                          data-testid={`order-paybill-email-sent-${o.id}`}
                          className="text-[11px] font-medium text-[#145A32] inline-flex items-center gap-1"
                          title={`Paybill confirmation sent ${o.approval_email_sent_at} (duplicate-guarded)`}
                        >
                          <Mail className="w-3 h-3 shrink-0" />
                          <span>Paybill emailed</span>
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          {o.status === 'pending' || o.status === 'draft'
                            ? 'Awaiting admin approval'
                            : 'No approval email'}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          data-testid={`order-details-button-${o.id}`}
                          onClick={() => void openOrderDetails(o.id)}
                          title="Inspect order details & preview Paybill confirmation email"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-md text-[11px] font-semibold text-slate-800 whitespace-nowrap"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
                        </button>

                        {canApproveRow && (
                          <button
                            type="button"
                            disabled={approvingId === o.id}
                            data-testid={`approve-order-button-${o.id}`}
                            onClick={() => handleApproveOrder(o)}
                            title="Approve order and send Paybill 625625 confirmation email"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-50 text-white rounded-md text-[11px] font-semibold whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3 h-3 text-[#F5B700]" />
                            <span>{approvingId === o.id ? 'Approving...' : 'Approve'}</span>
                          </button>
                        )}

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
                );
              })}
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

      {/* Order Details + Email Preview Modal */}
      {selectedOrderId !== null && (
        <div
          data-testid="order-details-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50 shrink-0">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Order Details {orderDetailData ? `— ${orderDetailData.order_number}` : ''}
                </h3>
                <p className="text-xs text-slate-500">
                  Review customer billing, line items, and preview the Paybill confirmation email before final approval
                </p>
              </div>
              <button
                type="button"
                onClick={closeOrderDetails}
                aria-label="Close order details"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs">
              {loadingDetail && (
                <div className="py-10 text-center text-slate-500">Loading order details...</div>
              )}

              {detailError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900">
                  {detailError}
                </div>
              )}

              {orderDetailData && !loadingDetail && (
                <>
                  {/* Customer & Financials Grid */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Client &amp; Delivery Destination
                      </div>
                      <div className="font-bold text-sm text-slate-900">{orderDetailData.customer}</div>
                      <div className="text-slate-700">
                        Area: {orderDetailData.customer_area || 'Mombasa'}
                        {orderDetailData.customer_address ? ` · ${orderDetailData.customer_address}` : ''}
                      </div>
                      <div className="text-slate-600">
                        Phone: {orderDetailData.customer_phone || 'Not provided'}
                      </div>
                      <div className="text-slate-600 truncate">
                        Email: {orderDetailData.resolved_customer_email || orderDetailData.customer_email || 'Fallback client address'}
                      </div>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Order Summary &amp; Status
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Status:</span>
                        <span className="font-bold uppercase text-slate-900">{orderDetailData.status}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Cost of Eggs:</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          KES{' '}
                          {Number(
                            orderDetailData.eggs_subtotal ??
                              Math.max(0, Number(orderDetailData.total || 0) - Number(orderDetailData.transport_fee || 0))
                          ).toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Transport Fee ({orderDetailData.customer_area || 'Mombasa'}):</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          KES {Number(orderDetailData.transport_fee || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-semibold">Total Bill (Eggs + Transport):</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          KES {Number(orderDetailData.total || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600">Paid to Date:</span>
                        <span className="font-mono text-emerald-700 font-semibold tabular-nums">
                          KES {Number(orderDetailData.paid || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-slate-200 pt-1.5">
                        <span className="font-semibold text-slate-800">Amount Due:</span>
                        <span className="font-mono font-bold text-amber-800 tabular-nums">
                          KES {Number(orderDetailData.balance || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      {orderDetailData.approval_email_sent_at && (
                        <div className="text-[11px] text-[#145A32] font-semibold pt-1 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>Paybill email sent: {orderDetailData.approval_email_sent_at}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Items Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                          <th className="py-2.5 px-3.5">Product</th>
                          <th className="py-2.5 px-3.5 text-right">Qty</th>
                          <th className="py-2.5 px-3.5 text-right">Unit Price (KES)</th>
                          <th className="py-2.5 px-3.5 text-right">Line Total (KES)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(orderDetailData.items || []).map((item) => (
                          <tr key={item.id}>
                            <td className="py-2.5 px-3.5 font-medium text-slate-900">{item.product}</td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">{item.quantity}</td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums">
                              {Number(item.unit_price).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono font-semibold tabular-nums">
                              {(Number(item.quantity) * Number(item.unit_price)).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mandatory M-Pesa Transaction Code & Dispatch Clearance */}
                  <div
                    data-testid="order-dispatch-clearance-card"
                    className={`rounded-xl p-4 border space-y-3 ${
                      orderDetailData.dispatch_cleared
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-amber-50/80 border-amber-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm">
                          Dispatch Clearance — Client M-Pesa Transaction Code
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {orderDetailData.dispatch_cleared
                            ? `Unlocked for dispatch (${orderDetailData.mpesa_transaction_code || 'Payment Verified'}${
                                orderDetailData.mpesa_code_shared_via ? ` via ${orderDetailData.mpesa_code_shared_via}` : ''
                              })`
                            : orderDetailData.dispatch_block_reason ||
                              'Dispatch is strictly blocked until client shares an M-Pesa transaction code in the portal or via WhatsApp.'}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          orderDetailData.dispatch_cleared
                            ? 'bg-[#145A32] text-white'
                            : 'bg-amber-200 text-amber-950'
                        }`}
                      >
                        {orderDetailData.dispatch_cleared ? 'Dispatch Cleared' : 'Dispatch Locked'}
                      </span>
                    </div>

                    {canEdit &&
                      orderDetailData.status !== 'cancelled' &&
                      (Boolean(orderDetailData.approved_at) ||
                        ['approved', 'confirmed', 'processing', 'delivered'].includes(
                          String(orderDetailData.status || '').toLowerCase()
                        )) && (
                        <form onSubmit={handleVerifyOrderMpesa} className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            data-testid="order-details-mpesa-input"
                            value={verifyMpesaCode}
                            onChange={(e) => setVerifyMpesaCode(e.target.value.toUpperCase())}
                            placeholder="M-Pesa Code (e.g. UJK92817XP)"
                            className="flex-1 min-w-[180px] px-3 py-2 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg"
                          />
                          <select
                            value={verifyMpesaVia}
                            onChange={(e) => setVerifyMpesaVia(e.target.value as 'whatsapp' | 'portal' | 'staff')}
                            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="whatsapp">Received via WhatsApp</option>
                            <option value="portal">Submitted via Portal</option>
                            <option value="staff">Verified by Staff</option>
                          </select>
                          <button
                            type="submit"
                            data-testid="order-details-verify-mpesa-button"
                            disabled={verifyingMpesa}
                            className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            {verifyingMpesa ? 'Verifying...' : 'Verify Code & Unlock Dispatch'}
                          </button>
                        </form>
                      )}

                    {verifyMpesaMsg && (
                      <div
                        className={`text-[11px] px-3 py-2 rounded-lg border ${
                          verifyMpesaMsg.type === 'ok'
                            ? 'bg-white border-emerald-300 text-[#145A32]'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                        }`}
                      >
                        {verifyMpesaMsg.text}
                      </div>
                    )}
                  </div>

                  {/* Confirmation Email Preview Trigger */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">Paybill Confirmation Email Preview</div>
                      <div className="text-[11px] text-slate-500">
                        Inspect a formatted mockup of the confirmation email with real Paybill, Account, and Eggs + Transport Amount details before approving.
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="order-email-preview-button"
                      onClick={() => void handleLoadEmailPreview(orderDetailData.id)}
                      disabled={loadingPreview}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#145A32] bg-white text-[#145A32] hover:bg-emerald-50 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{loadingPreview ? 'Opening Preview...' : 'Email Preview'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            {orderDetailData && (
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={closeOrderDetails}
                  className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700"
                >
                  Close
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLoadEmailPreview(orderDetailData.id)}
                    disabled={loadingPreview}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#145A32]" />
                    <span>Email Preview</span>
                  </button>

                  {canEdit &&
                    (orderDetailData.status === 'pending' ||
                      orderDetailData.status === 'draft' ||
                      !orderDetailData.approval_email_sent_at) &&
                    orderDetailData.status !== 'cancelled' &&
                    orderDetailData.status !== 'delivered' && (
                      <button
                        type="button"
                        data-testid="order-details-final-approve-button"
                        disabled={approvingId === orderDetailData.id}
                        onClick={() => void handleApproveOrder(orderDetailData)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F5B700]" />
                        <span>
                          {approvingId === orderDetailData.id
                            ? 'Sending...'
                            : orderDetailData.status === 'approved' && !orderDetailData.approval_email_sent_at
                            ? 'Retry Paybill Email'
                            : 'Approve & Send Paybill Email'}
                        </span>
                      </button>
                    )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dedicated Email Preview Modal */}
      {isEmailPreviewModalOpen && (
        <div
          data-testid="order-email-preview-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Paybill Confirmation Email Preview"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Email Preview Modal Header */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-[#F5B700]" />
                  <h3 className="font-display text-base font-bold">
                    Paybill Confirmation Email Preview
                  </h3>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {emailPreviewData
                    ? `Order ${emailPreviewData.orderNumber} (#${emailPreviewData.orderId}) · Read-only mockup before dispatch`
                    : 'Rendering dynamic Paybill payment instructions mockup'}
                </p>
              </div>
              <button
                type="button"
                data-testid="close-email-preview-x"
                onClick={closeEmailPreviewModal}
                aria-label="Close email preview modal"
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Email Preview Modal Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {loadingPreview && (
                <div className="py-12 text-center text-slate-500">
                  Generating formatted Paybill confirmation email mockup...
                </div>
              )}

              {previewError && !loadingPreview && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-900">
                  {previewError}
                </div>
              )}

              {emailPreviewData && !loadingPreview && (
                <div data-testid="order-email-preview-mockup" className="space-y-4">
                  {/* Delivery Status Callout */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="font-semibold text-slate-800">
                      Order Ref: <span className="font-mono text-[#145A32]">{emailPreviewData.orderNumber}</span>{' '}
                      <span className="text-slate-400">(#{emailPreviewData.orderId})</span>
                    </div>
                    {emailPreviewData.alreadyEmailed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold">
                        Duplicate-Email Guard Active (Sent {emailPreviewData.approvalEmailSentAt})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-semibold">
                        Draft Ready — Sent Only On Approval
                      </span>
                    )}
                  </div>

                  {!emailPreviewData.hasRealRecipientEmail && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">Missing Customer Recipient Email</div>
                        <p className="text-[11px] text-amber-900 mt-0.5">
                          No valid email address is saved on this customer record. Approving the order will succeed, while email dispatch will be logged as <span className="font-semibold">Failed</span> in the Email Audit Log.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Formatted Email Mockup Frame */}
                  <div className="border border-slate-300 rounded-xl overflow-hidden bg-white shadow-sm">
                    {/* Email Envelope Headers */}
                    <div className="p-4 space-y-2 border-b border-slate-200 bg-slate-50">
                      <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 font-semibold">From:</span>{' '}
                          <span className="font-mono text-slate-900">{emailPreviewData.preview.fromEmail}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 font-semibold">To:</span>{' '}
                          <span className="font-mono text-slate-900">
                            {emailPreviewData.preview.toEmail || 'No recipient email configured'}
                          </span>
                        </div>
                      </div>
                      <div className="text-xs">
                        <span className="text-slate-500 font-semibold">Subject:</span>{' '}
                        <span className="font-bold text-slate-900">{emailPreviewData.preview.subject}</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-500">Customer:</span>{' '}
                        {emailPreviewData.customerName}
                        {emailPreviewData.customerPhone ? ` · ${emailPreviewData.customerPhone}` : ''}
                        {emailPreviewData.customerArea ? ` · ${emailPreviewData.customerArea}` : ''}
                      </div>
                    </div>

                    {/* Email Visual Body */}
                    <div className="p-5 space-y-4">
                      <div className="bg-[#145A32] text-white rounded-xl p-4">
                        <div className="text-[10px] uppercase tracking-widest text-[#F5B700] font-bold">
                          Lymbo Ventures General Supplies · Mombasa
                        </div>
                        <div className="font-display text-base font-bold mt-1">
                          Order Approved — M-Pesa Paybill Instructions
                        </div>
                        <div className="text-[11px] text-emerald-100 mt-1">
                          Order {emailPreviewData.orderNumber} · {emailPreviewData.preview.itemsSummary}
                        </div>
                      </div>

                      {/* Highlighted Paybill, Account Ref & Amount Details */}
                      <div className="grid sm:grid-cols-3 gap-3 bg-emerald-50/80 border border-emerald-200 rounded-xl p-4">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            M-Pesa Paybill
                          </div>
                          <div
                            data-testid="preview-paybill-number"
                            className="font-mono text-xl font-bold text-[#145A32] tabular-nums"
                          >
                            {emailPreviewData.preview.paybillNumber}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Account Number
                          </div>
                          <div
                            data-testid="preview-account-number"
                            className="font-mono text-base font-bold text-slate-900"
                          >
                            {emailPreviewData.preview.accountNumber}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            Amount Due / To Pay
                          </div>
                          <div
                            data-testid="preview-amount-due"
                            className="font-mono text-base font-bold text-slate-900 tabular-nums"
                          >
                            {emailPreviewData.preview.formattedAmount}
                          </div>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-semibold">Cost of Eggs:</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {emailPreviewData.preview.formattedEggsSubtotal ||
                              `KES ${Number(emailPreviewData.preview.eggsSubtotal || 0).toLocaleString('en-KE', {
                                minimumFractionDigits: 2,
                              })}`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-semibold">Transport Fee:</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {emailPreviewData.preview.formattedTransportFee ||
                              `KES ${Number(emailPreviewData.preview.transportFee || 0).toLocaleString('en-KE', {
                                minimumFractionDigits: 2,
                              })}`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-semibold">Total Bill:</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {emailPreviewData.preview.formattedTotalBilled}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-semibold">Paid to Date:</span>
                          <span className="font-mono font-bold text-emerald-700 tabular-nums">
                            {emailPreviewData.preview.formattedAmountPaid}
                          </span>
                        </div>
                      </div>

                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 bg-white border border-slate-200 rounded-xl p-4 leading-relaxed">
                        {emailPreviewData.preview.body}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Email Preview Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                data-testid="close-email-preview-button"
                onClick={closeEmailPreviewModal}
                className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700"
              >
                Close Preview
              </button>

              {emailPreviewData &&
                orderDetailData &&
                canEdit &&
                !emailPreviewData.alreadyEmailed &&
                emailPreviewData.currentStatus !== 'cancelled' &&
                emailPreviewData.currentStatus !== 'delivered' && (
                  <button
                    type="button"
                    data-testid="email-preview-approve-button"
                    disabled={approvingId === orderDetailData.id}
                    onClick={() => void handleApproveOrder(orderDetailData)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-50 text-white rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#F5B700]" />
                    <span>
                      {approvingId === orderDetailData.id
                        ? 'Approving & Sending...'
                        : 'Approve Order & Send Email'}
                    </span>
                  </button>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
