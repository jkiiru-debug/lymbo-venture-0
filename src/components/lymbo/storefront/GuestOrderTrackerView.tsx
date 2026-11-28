import React from 'react';
import { Clock, MessageCircle, RefreshCw, Search } from 'lucide-react';
import { SESSION_ORDERS_KEY, type PublicOrderRow } from './storefrontTypes';

interface GuestOrderTrackerViewProps {
  lookupQuery: string;
  setLookupQuery: React.Dispatch<React.SetStateAction<string>>;
  historyOrders: PublicOrderRow[];
  setHistoryOrders: React.Dispatch<React.SetStateAction<PublicOrderRow[]>>;
  loadingHistory: boolean;
  hasSearchedHistory: boolean;
  setHasSearchedHistory: React.Dispatch<React.SetStateAction<boolean>>;
  lastSearchedQuery: string;
  setLastSearchedQuery: React.Dispatch<React.SetStateAction<string>>;
  selectedOrderId: number | null;
  setSelectedOrderId: React.Dispatch<React.SetStateAction<number | null>>;
  lastSynced: Date | null;
  liveRefresh: boolean;
  fetchOrderHistory: (queryInput?: string) => Promise<void>;
  mpesaCodeDrafts: Record<string, string>;
  setMpesaCodeDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  submittingMpesaOrder: string | null;
  mpesaFeedback: Record<string, { type: 'ok' | 'err'; text: string }>;
  handleSubmitOrderMpesaCode: (orderNumber: string, sharedVia?: 'portal' | 'whatsapp') => Promise<void>;
  whatsappNo: string;
}

export const GuestOrderTrackerView: React.FC<GuestOrderTrackerViewProps> = ({
  lookupQuery,
  setLookupQuery,
  historyOrders,
  setHistoryOrders,
  loadingHistory,
  hasSearchedHistory,
  setHasSearchedHistory,
  lastSearchedQuery,
  setLastSearchedQuery,
  selectedOrderId,
  setSelectedOrderId,
  lastSynced,
  liveRefresh,
  fetchOrderHistory,
  mpesaCodeDrafts,
  setMpesaCodeDrafts,
  submittingMpesaOrder,
  mpesaFeedback,
  handleSubmitOrderMpesaCode,
  whatsappNo,
}) => (
  <>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void fetchOrderHistory();
      }}
      className="mt-5 flex flex-wrap gap-3"
    >
      <div className="relative flex-1 min-w-[240px]">
        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          aria-label="Order reference number or phone number"
          value={lookupQuery}
          onChange={(e) => setLookupQuery(e.target.value)}
          placeholder="Enter unique Order Ref (e.g. SO-2026-001), Tracking ID (LV-TRK-0001), or phone (+2547...)"
          className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
        />
      </div>
      <button
        type="submit"
        disabled={loadingHistory || !lookupQuery.trim()}
        className="min-h-[44px] px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
      >
        <RefreshCw className={`w-4 h-4 ${loadingHistory ? 'animate-spin' : ''}`} />
        <span>Track Order</span>
      </button>
      {hasSearchedHistory && (
        <button
          type="button"
          onClick={() => {
            setLookupQuery('');
            setHistoryOrders([]);
            setSelectedOrderId(null);
            setHasSearchedHistory(false);
            setLastSearchedQuery('');
            try {
              sessionStorage.removeItem(SESSION_ORDERS_KEY);
            } catch {
              // ignore
            }
          }}
          className="min-h-[44px] px-4 py-2.5 border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Clear
        </button>
      )}
    </form>

    {lastSynced && (
      <div className="mt-3 text-xs text-stone-500 flex items-center gap-2">
        <Clock className="w-3.5 h-3.5" />
        <span>
          Last synced: {lastSynced.toLocaleTimeString()}
          {liveRefresh ? ' · Auto-polling active' : ''}
        </span>
      </div>
    )}

    {(() => {
      const trackedOrder =
        historyOrders.find((o) => o.id === selectedOrderId) || historyOrders[0] || null;
      if (!trackedOrder) return null;

      const isCancelled = trackedOrder.status === 'cancelled';
      const shipStatus = (trackedOrder.shipment_status || '').toLowerCase();
      const ordStatus = (trackedOrder.status || '').toLowerCase();
      const currentStage = isCancelled
        ? -1
        : ordStatus === 'delivered' || shipStatus === 'delivered'
        ? 3
        : shipStatus === 'in transit' || shipStatus === 'out for delivery'
        ? 2
        : ordStatus === 'confirmed' || ordStatus === 'processing' || Boolean(trackedOrder.tracking_number)
        ? 1
        : 0;
      const stages = [
        { label: 'Order Placed', detail: trackedOrder.order_date },
        { label: 'Confirmed & Packed', detail: trackedOrder.tracking_number || 'Queued for dispatch' },
        {
          label: 'Out for Delivery',
          detail: trackedOrder.shipment_eta || `${trackedOrder.area || 'Mombasa'} route`,
        },
        {
          label: 'Delivered',
          detail:
            trackedOrder.delivery_date ||
            (trackedOrder.delivery_note_no ? `DN ${trackedOrder.delivery_note_no}` : 'Pending drop-off'),
        },
      ];

      return (
        <div className="mt-6 pt-6 border-t border-stone-200 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-stone-500">
                Tracked Order Reference · {trackedOrder.customer_name}
              </div>
              <h3 className="font-mono text-xl font-bold text-stone-900 mt-0.5 tabular-nums">
                {trackedOrder.order_number}
              </h3>
              <div className="text-xs text-stone-500 mt-1 flex flex-wrap items-center gap-2">
                <span>Zone: {trackedOrder.area || 'Mombasa'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{trackedOrder.trays} trays</span>
                {trackedOrder.invoice_number && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">Invoice {trackedOrder.invoice_number}</span>
                  </>
                )}
              </div>
            </div>

            <div className="text-right font-mono tabular-nums">
              <div className="text-xs text-stone-500">
                Billed KES {Number(trackedOrder.total).toLocaleString()} · Paid KES{' '}
                {Number(trackedOrder.paid).toLocaleString()}
              </div>
              <div
                className={`text-sm font-bold mt-0.5 ${
                  Number(trackedOrder.balance) > 0 ? 'text-amber-700' : 'text-[#145A32]'
                }`}
              >
                {Number(trackedOrder.balance) > 0
                  ? `Balance Due: KES ${Number(trackedOrder.balance).toLocaleString()}`
                  : 'Settled in Full'}
              </div>
            </div>
          </div>

          {isCancelled ? (
            <div className="py-3 px-4 bg-rose-50 text-rose-900 rounded-lg text-sm font-medium">
              Order {trackedOrder.order_number} was cancelled. Contact our Mombasa support desk if you need assistance.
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
                Boolean(trackedOrder.payment_instructions_unlocked) ||
                ['approved', 'confirmed', 'processing', 'delivered'].includes(ordStatus);
              if (approvedForPayment) {
                const transportAmt = Number(trackedOrder.transport_fee ?? trackedOrder.delivery_fee ?? 0);
                const eggsAmt = Number(
                  trackedOrder.eggs_subtotal ?? Math.max(0, Number(trackedOrder.total || 0) - transportAmt)
                );
                const totalBillAmt = Number(trackedOrder.total ?? eggsAmt + transportAmt);
                const amountDue = Math.max(0, Number(trackedOrder.balance ?? totalBillAmt));
                const draftCode =
                  mpesaCodeDrafts[trackedOrder.order_number] ??
                  trackedOrder.mpesa_transaction_code ??
                  '';
                const feedback = mpesaFeedback[trackedOrder.order_number];
                const waCodePart = draftCode.trim()
                  ? ` My M-Pesa Transaction Code is: ${draftCode.trim().toUpperCase()}.`
                  : ' Here is my M-Pesa Transaction Code: ';
                const waShareUrl = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
                  `Hello Lymbo Ventures, I have paid KES ${amountDue.toLocaleString()} (Eggs KES ${eggsAmt.toLocaleString()} + Transport KES ${transportAmt.toLocaleString()}) for Order ${trackedOrder.order_number} via Paybill ${trackedOrder.paybill_number || '625625'} (Account ${trackedOrder.account_number || '20159160'}).${waCodePart}`
                )}`;
                return (
                  <div
                    data-testid="tracked-approved-paybill-card"
                    className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[#145A32]">
                          Order Approved — M-Pesa Paybill Details
                        </div>
                        <div className="text-xs text-emerald-900 mt-1">
                          Order {trackedOrder.order_number}: Eggs (KES {eggsAmt.toLocaleString()}) + Transport (KES{' '}
                          {transportAmt.toLocaleString()}) = Total KES {totalBillAmt.toLocaleString()}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                        <div>
                          <span className="text-stone-500 block text-[10px]">PAYBILL NUMBER</span>
                          <strong className="text-base text-[#145A32]">
                            {trackedOrder.paybill_number || '625625'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-stone-500 block text-[10px]">ACCOUNT NO</span>
                          <strong className="text-base text-stone-900">
                            {trackedOrder.account_number || '20159160'}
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
                      data-testid="tracked-mpesa-code-section"
                      className="pt-3 border-t border-emerald-200/80 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-stone-800">
                          Share M-Pesa Transaction Code (Required Before Dispatch)
                        </div>
                        {trackedOrder.mpesa_transaction_code ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[#145A32] font-mono text-[11px] font-bold">
                            Code Shared: {trackedOrder.mpesa_transaction_code} (
                            {trackedOrder.mpesa_code_shared_via || 'portal'}) · Dispatch Cleared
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
                          data-testid={`tracked-mpesa-input-${trackedOrder.order_number}`}
                          value={draftCode}
                          onChange={(e) =>
                            setMpesaCodeDrafts((prev) => ({
                              ...prev,
                              [trackedOrder.order_number]: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="Enter M-Pesa Code (e.g. UJK92817XP)"
                          className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono uppercase bg-white border border-emerald-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
                        />
                        <button
                          type="button"
                          data-testid={`tracked-mpesa-submit-${trackedOrder.order_number}`}
                          disabled={submittingMpesaOrder === trackedOrder.order_number}
                          onClick={() =>
                            void handleSubmitOrderMpesaCode(trackedOrder.order_number, 'portal')
                          }
                          className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                        >
                          {submittingMpesaOrder === trackedOrder.order_number
                            ? 'Submitting...'
                            : 'Submit M-Pesa Code'}
                        </button>
                        <a
                          href={waShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (draftCode.trim().length >= 8) {
                              void handleSubmitOrderMpesaCode(trackedOrder.order_number, 'whatsapp');
                            }
                          }}
                          data-testid={`tracked-mpesa-whatsapp-${trackedOrder.order_number}`}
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
                  data-testid="tracked-pending-paybill-locked"
                  className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950"
                >
                  <strong>Awaiting Admin Approval:</strong> M-Pesa Paybill and Account details remain hidden until this order is approved.
                </div>
              );
            })()
          )}
        </div>
      );
    })()}

    {historyOrders.length > 0 ? (
      <div className="mt-6 pt-5 border-t border-stone-100 overflow-x-auto">
        <table className="w-full text-left text-sm border-collapse">
          <thead>
            <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500">
              <th className="py-3 px-3">Date</th>
              <th className="py-3 px-3">Order Ref</th>
              <th className="py-3 px-3">Zone</th>
              <th className="py-3 px-3">Trays</th>
              <th className="py-3 px-3">Amount (KES)</th>
              <th className="py-3 px-3">Dispatch</th>
              <th className="py-3 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {historyOrders.map((ord) => {
              const isActiveRow = (selectedOrderId ?? historyOrders[0]?.id) === ord.id;
              return (
                <tr
                  key={ord.id}
                  onClick={() => setSelectedOrderId(ord.id)}
                  className={`cursor-pointer transition-colors ${
                    isActiveRow ? 'bg-emerald-50/50' : 'hover:bg-stone-50/70'
                  }`}
                >
                  <td className="py-3 px-3 font-mono text-xs text-stone-600 tabular-nums">
                    {ord.order_date}
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-[#145A32] tabular-nums">
                    {ord.order_number}
                  </td>
                  <td className="py-3 px-3 text-stone-700">{ord.area || 'Mombasa'}</td>
                  <td className="py-3 px-3 font-mono tabular-nums">{ord.trays} trays</td>
                  <td className="py-3 px-3 font-mono font-semibold tabular-nums">
                    {Number(ord.total).toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-xs text-stone-600">
                    {ord.tracking_number
                      ? `${ord.tracking_number} · ${ord.shipment_status || 'Queued'}`
                      : 'Scheduled'}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`text-xs font-semibold capitalize ${
                        ord.status === 'delivered'
                          ? 'text-emerald-700'
                          : ord.status === 'cancelled'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {ord.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    ) : hasSearchedHistory ? (
      <div className="mt-5 p-6 bg-stone-50 rounded-xl text-center text-sm text-stone-600">
        No orders matched <strong className="font-mono text-stone-900">{lastSearchedQuery}</strong>. Double-check
        your unique Order Reference (for example, <code className="font-mono">SO-2026-001</code>) or contact phone number.
      </div>
    ) : (
      <div className="mt-5 p-6 bg-stone-50 rounded-xl text-center text-sm text-stone-500">
        Enter your unique Order Reference (for example, <code className="font-mono">SO-2026-001</code>), Tracking
        ID (<code className="font-mono">LV-TRK-0001</code>), or phone number to view status updates and export CSV history.
      </div>
    )}
  </>
);
