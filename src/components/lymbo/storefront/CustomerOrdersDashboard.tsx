import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import type { CustomerAccount, PublicOrderRow, ReorderReceiptData } from './storefrontTypes';

interface CustomerOrdersDashboardProps {
  customerAccount: CustomerAccount;
  customerOrders: PublicOrderRow[];
  statusFilter: 'all' | 'active' | 'delivered' | 'cancelled';
  setStatusFilter: React.Dispatch<React.SetStateAction<'all' | 'active' | 'delivered' | 'cancelled'>>;
  loadingCustomerOrders: boolean;
  loadCustomerOrders: (filterOverride?: 'all' | 'active' | 'delivered' | 'cancelled') => Promise<void>;
  customerOrdersError: string | null;
  reorderError: string | null;
  reorderReceipt: ReorderReceiptData | null;
  lastSynced: Date | null;
  liveRefresh: boolean;
  retailPrice: number;
  selectedCustomerOrderId: number | null;
  setSelectedCustomerOrderId: React.Dispatch<React.SetStateAction<number | null>>;
  reorderingOrderId: number | null;
  handleReorder: (ord: PublicOrderRow) => Promise<void>;
  handleCustomizeReorder: (ord: PublicOrderRow) => void;
  mpesaCodeDrafts: Record<string, string>;
  setMpesaCodeDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  submittingMpesaOrder: string | null;
  mpesaFeedback: Record<string, { type: 'ok' | 'err'; text: string }>;
  handleSubmitOrderMpesaCode: (orderNumber: string, sharedVia?: 'portal' | 'whatsapp') => Promise<void>;
  whatsappNo: string;
}

export const CustomerOrdersDashboard: React.FC<CustomerOrdersDashboardProps> = ({
  customerAccount,
  customerOrders,
  statusFilter,
  setStatusFilter,
  loadingCustomerOrders,
  loadCustomerOrders,
  customerOrdersError,
  reorderError,
  reorderReceipt,
  lastSynced,
  liveRefresh,
  retailPrice,
  selectedCustomerOrderId,
  setSelectedCustomerOrderId,
  reorderingOrderId,
  handleReorder,
  handleCustomizeReorder,
  mpesaCodeDrafts,
  setMpesaCodeDrafts,
  submittingMpesaOrder,
  mpesaFeedback,
  handleSubmitOrderMpesaCode,
  whatsappNo,
}) => (
  <div className="mt-6 space-y-6">
    {/* Authenticated Customer Identity & Filter Bar */}
    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-100">
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
        <span className="font-semibold text-stone-900 text-sm">{customerAccount?.name}</span>
        <span aria-hidden="true">·</span>
        <span>{customerAccount?.email}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">{customerAccount?.phone || 'Phone not set'}</span>
        <span aria-hidden="true">·</span>
        <span>{customerAccount.area}</span>
        <span aria-hidden="true">·</span>
        <span className="capitalize">{customerAccount.type}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
          {(
            [
              { id: 'all', label: 'All Orders' },
              { id: 'active', label: 'In Progress' },
              { id: 'delivered', label: 'Delivered' },
              { id: 'cancelled', label: 'Cancelled' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id);
                void loadCustomerOrders(tab.id);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-white text-[#145A32] shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadCustomerOrders()}
          disabled={loadingCustomerOrders}
          className="min-h-[36px] px-3 py-1.5 border border-stone-300 hover:border-[#145A32] text-stone-700 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingCustomerOrders ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>
    </div>

    {customerOrdersError && (
      <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 text-sm rounded-lg flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
        <span>{customerOrdersError}</span>
      </div>
    )}

    {reorderError && (
      <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 text-sm rounded-lg flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
        <span>{reorderError}</span>
      </div>
    )}

    {reorderReceipt && (
      <div
        data-testid="reorder-confirmation"
        className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#145A32] shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <div className="font-bold text-emerald-950">
              Reorder Placed — {reorderReceipt.order_number} (from {reorderReceipt.reordered_from})
            </div>
            <div className="text-xs text-emerald-900 flex flex-wrap items-center gap-2">
              <span className="font-mono">{reorderReceipt.trays} trays</span>
              <span aria-hidden="true">·</span>
              <span>{reorderReceipt.area}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Tracking {reorderReceipt.tracking_number}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Invoice {reorderReceipt.invoice_number}</span>
            </div>
          </div>
        </div>
        <div className="text-right font-mono tabular-nums">
          <div className="text-xs text-amber-800 font-semibold">Pending Approval · Paybill locked</div>
          <div className="text-[11px] text-stone-600">
            Eggs KES {reorderReceipt.eggsSubtotal.toLocaleString()} + Transport KES{' '}
            {reorderReceipt.deliveryFeeEstimate.toLocaleString()}
          </div>
          <div className="text-base font-bold text-[#145A32]">
            Total KES {reorderReceipt.total.toLocaleString()}
          </div>
        </div>
      </div>
    )}

    {lastSynced && (
      <div className="text-xs text-stone-500 flex items-center gap-2">
        <Clock className="w-3.5 h-3.5" />
        <span>
          Synced at {lastSynced.toLocaleTimeString()}
          {liveRefresh ? ' · Auto-polling active' : ''}
        </span>
      </div>
    )}

    {/* Quick One-Click Re-Order Common Items */}
    {(() => {
      const qualifyingOrders = customerOrders.filter(
        (o) => String(o.status || '').toLowerCase() !== 'cancelled'
      );
      if (qualifyingOrders.length === 0) return null;

      const itemBuckets = new Map<
        string,
        {
          key: string;
          itemName: string;
          typicalQty: number;
          unitPrice: number;
          orderCount: number;
          lastDate: string;
          area: string;
          sourceOrder: PublicOrderRow;
        }
      >();

      for (const ord of qualifyingOrders) {
        const ordItems =
          ord.items && ord.items.length > 0
            ? ord.items
            : [
                {
                  id: ord.id,
                  product_id: 1,
                  product_name: 'Eggs (tray of 30)',
                  unit: 'tray',
                  quantity: Math.max(1, Number(ord.trays || 1)),
                  unit_price:
                    ord.trays > 0 ? Math.round(Number(ord.total || 0) / Number(ord.trays)) : retailPrice,
                  line_total: Number(ord.total || 0),
                },
              ];

        for (const line of ordItems) {
          const bucketKey = `${line.product_name}::${line.quantity}`;
          const existing = itemBuckets.get(bucketKey);
          if (existing) {
            existing.orderCount += 1;
          } else {
            itemBuckets.set(bucketKey, {
              key: bucketKey,
              itemName: line.product_name,
              typicalQty: line.quantity,
              unitPrice: Number(line.unit_price || retailPrice),
              orderCount: 1,
              lastDate: ord.order_date,
              area: ord.area || customerAccount?.area || 'Mombasa',
              sourceOrder: ord,
            });
          }
        }
      }

      const commonItems = Array.from(itemBuckets.values())
        .sort((a, b) => b.orderCount - a.orderCount || b.typicalQty - a.typicalQty)
        .slice(0, 3);

      if (commonItems.length === 0) return null;

      return (
        <div
          data-testid="common-items-reorder-shelf"
          className="bg-[#FAFAF6] border border-stone-200 rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-stone-900">
                Frequently Purchased Items · One-Click Re-Order
              </h3>
              <p className="text-xs text-stone-500">
                Repeat your usual Mombasa tray order immediately with saved zone and delivery instructions
              </p>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#145A32] tabular-nums">
              {commonItems.length} saved staple{commonItems.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {commonItems.map((entry, idx) => (
              <div
                key={entry.key}
                data-testid={`common-item-reorder-card-${idx}`}
                className="bg-white border border-stone-200 rounded-lg p-3.5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="font-semibold text-sm text-stone-900">
                    {entry.typicalQty} × {entry.itemName}
                  </div>
                  <div className="text-xs text-stone-500 font-mono tabular-nums">
                    Ordered {entry.orderCount}× · KES {(entry.typicalQty * entry.unitPrice).toLocaleString()} · {entry.area}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={reorderingOrderId === entry.sourceOrder.id}
                  data-testid={`one-click-reorder-common-${idx}`}
                  onClick={() => void handleReorder(entry.sourceOrder)}
                  className="w-full min-h-[36px] px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw
                    className={`w-3.5 h-3.5 ${reorderingOrderId === entry.sourceOrder.id ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {reorderingOrderId === entry.sourceOrder.id
                      ? 'Placing Re-Order...'
                      : `Re-Order ${entry.typicalQty} Trays`}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    })()}

    {(() => {
      const activeOrder =
        customerOrders.find((o) => o.id === selectedCustomerOrderId) || customerOrders[0] || null;
      if (!activeOrder) return null;

      const isCancelled = activeOrder.status === 'cancelled';
      const shipStatus = (activeOrder.shipment_status || '').toLowerCase();
      const ordStatus = (activeOrder.status || '').toLowerCase();
      const currentStage = isCancelled
        ? -1
        : ordStatus === 'delivered' || shipStatus === 'delivered'
        ? 3
        : shipStatus === 'in transit' || shipStatus === 'out for delivery'
        ? 2
        : ordStatus === 'confirmed' || ordStatus === 'processing' || Boolean(activeOrder.tracking_number)
        ? 1
        : 0;
      const stages = [
        { label: 'Order Placed', detail: activeOrder.order_date },
        { label: 'Confirmed & Packed', detail: activeOrder.tracking_number || 'Queued for dispatch' },
        {
          label: 'Out for Delivery',
          detail: activeOrder.shipment_eta || `${activeOrder.area || 'Mombasa'} route`,
        },
        {
          label: 'Delivered',
          detail:
            activeOrder.delivery_date ||
            (activeOrder.delivery_note_no ? `DN ${activeOrder.delivery_note_no}` : 'Pending drop-off'),
        },
      ];

      return (
        <div className="pb-6 border-b border-stone-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-stone-500">
                Selected Order · {activeOrder.order_date} · {activeOrder.area || 'Mombasa'}
              </div>
              <h3 className="font-mono text-xl font-bold text-stone-900 tabular-nums">
                {activeOrder.order_number}
              </h3>
              <div className="text-xs text-stone-600 flex flex-wrap items-center gap-2">
                {activeOrder.items && activeOrder.items.length > 0 ? (
                  activeOrder.items.map((it, idx) => (
                    <React.Fragment key={it.id}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span className="font-mono tabular-nums">
                        {it.quantity} × {it.product_name} @ KES {it.unit_price.toLocaleString()}
                      </span>
                    </React.Fragment>
                  ))
                ) : (
                  <span className="font-mono tabular-nums">{activeOrder.trays} trays</span>
                )}
                {activeOrder.invoice_number && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      Invoice {activeOrder.invoice_number} ({activeOrder.invoice_status || 'Pending'})
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right font-mono tabular-nums mr-2">
                <div className="text-xs text-stone-500">
                  Billed KES {Number(activeOrder.total).toLocaleString()} · Paid KES{' '}
                  {Number(activeOrder.paid).toLocaleString()}
                </div>
                <div
                  className={`text-sm font-bold mt-0.5 ${
                    Number(activeOrder.balance) > 0 ? 'text-amber-700' : 'text-[#145A32]'
                  }`}
                >
                  {Number(activeOrder.balance) > 0
                    ? `Balance Due: KES ${Number(activeOrder.balance).toLocaleString()}`
                    : 'Settled in Full'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleReorder(activeOrder)}
                disabled={reorderingOrderId === activeOrder.id}
                className="min-h-[40px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw
                  className={`w-3.5 h-3.5 ${reorderingOrderId === activeOrder.id ? 'animate-spin' : ''}`}
                />
                <span>
                  {reorderingOrderId === activeOrder.id ? 'Reordering...' : 'Reorder Items'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleCustomizeReorder(activeOrder)}
                className="min-h-[40px] px-3.5 py-2 border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Edit in Form
              </button>
            </div>
          </div>

          {isCancelled ? (
            <div className="py-3 px-4 bg-rose-50 text-rose-900 rounded-lg text-sm font-medium flex items-center gap-2">
              <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>
                Order {activeOrder.order_number} was cancelled. You can still reorder the same items anytime.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-1">
              {stages.map((stage, idx) => {
                const done = idx <= currentStage;
                const active = idx === currentStage;
                return (
                  <div
                    key={stage.label}
                    className={`pt-3 border-t-2 ${
                      active
                        ? 'border-[#145A32]'
                        : done
                        ? 'border-emerald-400'
                        : 'border-stone-200'
                    }`}
                  >
                    <div
                      className={`text-xs font-bold ${
                        done ? 'text-[#145A32]' : 'text-stone-400'
                      }`}
                    >
                      0{idx + 1}. {stage.label}
                    </div>
                    <div className="text-xs text-stone-500 mt-0.5 truncate">{stage.detail}</div>
                  </div>
                );
              })}
            </div>
          )}
          {!isCancelled && (
            (() => {
              const approvedForPayment =
                Boolean(activeOrder.payment_instructions_unlocked) ||
                ['approved', 'confirmed', 'processing', 'delivered'].includes(ordStatus);
              if (approvedForPayment) {
                const transportAmt = Number(activeOrder.transport_fee ?? activeOrder.delivery_fee ?? 0);
                const eggsAmt = Number(
                  activeOrder.eggs_subtotal ?? Math.max(0, Number(activeOrder.total || 0) - transportAmt)
                );
                const totalBillAmt = Number(activeOrder.total ?? eggsAmt + transportAmt);
                const amountDue = Math.max(0, Number(activeOrder.balance ?? totalBillAmt));
                const draftCode =
                  mpesaCodeDrafts[activeOrder.order_number] ??
                  activeOrder.mpesa_transaction_code ??
                  '';
                const feedback = mpesaFeedback[activeOrder.order_number];
                const waCodePart = draftCode.trim()
                  ? ` My M-Pesa Transaction Code is: ${draftCode.trim().toUpperCase()}.`
                  : ' Here is my M-Pesa Transaction Code: ';
                const waShareUrl = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
                  `Hello Lymbo Ventures, I have paid KES ${amountDue.toLocaleString()} (Eggs KES ${eggsAmt.toLocaleString()} + Transport KES ${transportAmt.toLocaleString()}) for Order ${activeOrder.order_number} via Paybill ${activeOrder.paybill_number || '625625'} (Account ${activeOrder.account_number || '20159160'}).${waCodePart}`
                )}`;
                return (
                  <div
                    data-testid="customer-approved-paybill-card"
                    className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[#145A32]">
                          Order Approved — M-Pesa Paybill Details
                        </div>
                        <div className="text-xs text-emerald-900 mt-1">
                          Total Bill = Cost of Eggs (KES {eggsAmt.toLocaleString()}) + Transport (KES{' '}
                          {transportAmt.toLocaleString()}) = KES {totalBillAmt.toLocaleString()}.
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                        <div>
                          <span className="text-stone-500 block text-[10px]">PAYBILL NUMBER</span>
                          <strong className="text-base text-[#145A32]">
                            {activeOrder.paybill_number || '625625'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-stone-500 block text-[10px]">ACCOUNT NO</span>
                          <strong className="text-base text-stone-900">
                            {activeOrder.account_number || '20159160'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-stone-500 block text-[10px]">AMOUNT TO PAY</span>
                          <strong className="text-base text-stone-900">
                            KES {amountDue.toLocaleString()}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div
                      data-testid="customer-mpesa-code-section"
                      className="pt-3 border-t border-emerald-200/80 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-stone-800">
                          Share M-Pesa Transaction Code (Required Before Dispatch)
                        </div>
                        {activeOrder.mpesa_transaction_code ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[#145A32] font-mono text-[11px] font-bold">
                            Code Shared: {activeOrder.mpesa_transaction_code} (
                            {activeOrder.mpesa_code_shared_via || 'portal'}) · Dispatch Cleared
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-semibold">
                            Awaiting M-Pesa Code Before Dispatch
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          data-testid={`customer-mpesa-input-${activeOrder.order_number}`}
                          value={draftCode}
                          onChange={(e) =>
                            setMpesaCodeDrafts((prev) => ({
                              ...prev,
                              [activeOrder.order_number]: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="Enter M-Pesa Code (e.g. UJK92817XP)"
                          className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono uppercase bg-white border border-emerald-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
                        />
                        <button
                          type="button"
                          data-testid={`customer-mpesa-submit-${activeOrder.order_number}`}
                          disabled={submittingMpesaOrder === activeOrder.order_number}
                          onClick={() =>
                            void handleSubmitOrderMpesaCode(activeOrder.order_number, 'portal')
                          }
                          className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                        >
                          {submittingMpesaOrder === activeOrder.order_number
                            ? 'Submitting...'
                            : 'Submit M-Pesa Code'}
                        </button>
                        <a
                          href={waShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (draftCode.trim().length >= 8) {
                              void handleSubmitOrderMpesaCode(activeOrder.order_number, 'whatsapp');
                            }
                          }}
                          data-testid={`customer-mpesa-whatsapp-${activeOrder.order_number}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-emerald-100 border border-emerald-300 text-[#145A32] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Share via WhatsApp</span>
                        </a>
                      </div>

                      {feedback && (
                        <div
                          className={`text-xs px-3 py-2 rounded-lg border ${
                            feedback.type === 'ok'
                              ? 'bg-white border-emerald-300 text-[#145A32]'
                              : 'bg-rose-50 border-rose-200 text-rose-900'
                          }`}
                        >
                          {feedback.text}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  data-testid="customer-pending-paybill-locked"
                  className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950"
                >
                  <strong>Pending Admin Approval:</strong> Your Paybill Number and Account Number will unlock here and be emailed from{' '}
                  <span className="font-mono font-semibold">lymboventures0@gmail.com</span> once our administrator approves this order.
                </div>
              );
            })()
          )}
        </div>
      );
    })()}

    {loadingCustomerOrders && customerOrders.length === 0 ? (
      <div className="py-10 text-center text-sm text-stone-500">
        Loading your past orders...
      </div>
    ) : customerOrders.length > 0 ? (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500">
              <th className="py-3 px-3">Date</th>
              <th className="py-3 px-3">Order Ref</th>
              <th className="py-3 px-3">Items</th>
              <th className="py-3 px-3">Zone</th>
              <th className="py-3 px-3">Amount (KES)</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3 text-right">Reorder</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {customerOrders.map((ord) => {
              const isActiveRow = (selectedCustomerOrderId ?? customerOrders[0]?.id) === ord.id;
              const itemLabel =
                ord.items && ord.items.length > 0
                  ? ord.items.map((it) => `${it.quantity} × ${it.product_name}`).join(', ')
                  : `${ord.trays} × Eggs (tray of 30)`;
              return (
                <tr
                  key={ord.id}
                  onClick={() => setSelectedCustomerOrderId(ord.id)}
                  className={`cursor-pointer transition-colors ${
                    isActiveRow ? 'bg-emerald-50/50' : 'hover:bg-stone-50/70'
                  }`}
                >
                  <td className="py-3.5 px-3 font-mono text-xs text-stone-600 tabular-nums whitespace-nowrap">
                    {ord.order_date}
                  </td>
                  <td className="py-3.5 px-3 font-mono font-bold text-[#145A32] tabular-nums whitespace-nowrap">
                    {ord.order_number}
                  </td>
                  <td className="py-3.5 px-3 text-stone-700 max-w-[240px] truncate" title={itemLabel}>
                    {itemLabel}
                  </td>
                  <td className="py-3.5 px-3 text-stone-700 whitespace-nowrap">
                    {ord.area || 'Mombasa'}
                  </td>
                  <td className="py-3.5 px-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                    KES {Number(ord.total).toLocaleString()}
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${
                        ord.status === 'delivered'
                          ? 'text-emerald-800'
                          : ord.status === 'cancelled'
                          ? 'text-rose-700'
                          : 'text-amber-800'
                      }`}
                    >
                      {ord.status === 'delivered' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : ord.status === 'cancelled' ? (
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>
                        {ord.status}
                        {ord.shipment_status && ord.status !== 'delivered' && ord.status !== 'cancelled'
                          ? ` · ${ord.shipment_status}`
                          : ''}
                      </span>
                    </span>
                  </td>
                  <td className="py-3.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleReorder(ord);
                        }}
                        disabled={reorderingOrderId === ord.id}
                        className="px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <RotateCcw
                          className={`w-3 h-3 ${reorderingOrderId === ord.id ? 'animate-spin' : ''}`}
                        />
                        <span>{reorderingOrderId === ord.id ? 'Placing...' : 'Reorder'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCustomizeReorder(ord);
                        }}
                        className="px-2.5 py-1.5 border border-stone-300 hover:border-[#145A32] text-stone-700 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    ) : (
      <div className="p-8 bg-stone-50 rounded-xl text-center space-y-3">
        <p className="text-sm text-stone-600">
          {statusFilter === 'all'
            ? 'You have not placed any orders on this account yet.'
            : `No ${statusFilter} orders found in your history.`}
        </p>
        <a
          href="#order-now"
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>Place Your First Egg Order</span>
        </a>
      </div>
    )}
  </div>
);
