import React, { useEffect, useState, useCallback } from 'react';
import { BellRing, Flame, Lock, PackageCheck, RefreshCw, ShieldCheck, Truck, Boxes, X } from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';

export const DispatchTabPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canCreate = hasPermissionString('dispatch:create');
  const canEdit = hasPermissionString('dispatch:edit');

  const [stock, setStock] = useState<Array<{ product_id: number; name: string; unit: string; in_stock: number }>>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Stock movement form
  const [moveKind, setMoveKind] = useState<'purchase' | 'breakage' | 'adjustment'>('purchase');
  const [moveSkuId, setMoveSkuId] = useState<string>('grade-a-retail-tray');
  const [moveQty, setMoveQty] = useState(50);
  const [moveCost, setMoveCost] = useState(420);
  const [moveNote, setMoveNote] = useState('');

  // Flash Sale & Restock Push Broadcast form
  const [pushType, setPushType] = useState<'flash_sale' | 'restock'>('flash_sale');
  const [pushSkuId, setPushSkuId] = useState<string>('grade-a-retail-tray');
  const [pushTitle, setPushTitle] = useState('Mombasa Morning Flash Sale: Grade A Trays');
  const [pushBody, setPushBody] = useState('KES 30 OFF per tray on same-day orders placed before 2:00 PM.');
  const [pushPromoCode, setPushPromoCode] = useState('FLASH30');
  const [pushSending, setPushSending] = useState(false);

  // Delivery note form
  const [delivOrderId, setDelivOrderId] = useState('');
  const [delivQty, setDelivQty] = useState(10);
  const [delivBroken, setDelivBroken] = useState(0);
  const [delivVehicle, setDelivVehicle] = useState('KTWD 903U');
  const [delivDriver, setDelivDriver] = useState('Hassan Omar');
  const [delivReceivedBy, setDelivReceivedBy] = useState('Store keeper');

  // Inline M-Pesa transaction code verification (for WhatsApp-shared codes)
  const [mpesaDrafts, setMpesaDrafts] = useState<Record<number, string>>({});
  const [verifyingOrderId, setVerifyingOrderId] = useState<number | null>(null);

  const loadDispatch = useCallback(async () => {
    setLoading(true);
    try {
      const [s, m, sh, dl] = await Promise.all([
        apiFetch('/api/stock'),
        apiFetch('/api/stock/movements'),
        apiFetch('/api/shipments'),
        apiFetch('/api/deliveries'),
      ]);
      setStock(s);
      setMovements(m);
      setShipments(sh);
      setDeliveries(dl);
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to load dispatch data' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDispatch();
  }, [loadDispatch]);

  const handleRecordStock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ pushAlert?: { title?: string } | null }>(`/api/stock/${moveKind}`, {
        method: 'POST',
        body: JSON.stringify({
          product_id: 1,
          sku_id: moveSkuId,
          quantity: moveQty,
          unit_cost: moveKind === 'purchase' ? moveCost : null,
          note: moveNote.trim() || `${moveKind} logged via dispatch desk`,
        }),
      });
      setNotice({
        type: 'ok',
        text: res?.pushAlert
          ? `Recorded ${moveKind} (${moveQty} trays) & pushed real-time Restock alert: "${res.pushAlert.title}".`
          : `Recorded ${moveKind} movement (${moveQty} trays).`,
      });
      setMoveNote('');
      await loadDispatch();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to log stock movement' });
    }
  };

  const handleBroadcastPushAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setPushSending(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ notification: { title: string; eventType: string } }>(
        '/api/admin/push-alerts/broadcast',
        {
          method: 'POST',
          body: JSON.stringify({
            eventType: pushType,
            productId: pushSkuId,
            title: pushTitle.trim(),
            body: pushBody.trim(),
            promoCode: pushType === 'flash_sale' ? pushPromoCode.trim().toUpperCase() : null,
          }),
        }
      );
      setNotice({
        type: 'ok',
        text: `Live browser push broadcast sent (${res.notification.eventType}): "${res.notification.title}".`,
      });
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to send live push broadcast' });
    } finally {
      setPushSending(false);
    }
  };

  const handleShipmentStatus = async (shipmentId: number, status: string) => {
    try {
      await apiFetch(`/api/shipments/${shipmentId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      await loadDispatch();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to update shipment' });
    }
  };

  const handleVerifyDispatchMpesa = async (orderId: number) => {
    const cleanCode = (mpesaDrafts[orderId] || '').trim().toUpperCase();
    if (!cleanCode) {
      setNotice({
        type: 'err',
        text: 'Enter the client M-Pesa transaction code (received via portal or WhatsApp) before unlocking dispatch.',
      });
      return;
    }
    setVerifyingOrderId(orderId);
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        mpesa_transaction_code: string;
        dispatch_cleared: boolean;
      }>(`/api/orders/${orderId}/verify-mpesa`, {
        method: 'POST',
        body: JSON.stringify({
          mpesa_code: cleanCode,
          shared_via: 'whatsapp',
          mark_paid: true,
        }),
      });
      setNotice({
        type: 'ok',
        text: `Order #${orderId} M-Pesa code ${res.mpesa_transaction_code} verified. Dispatch & delivery notes are now unlocked!`,
      });
      await loadDispatch();
    } catch (err: any) {
      setNotice({
        type: 'err',
        text: err?.message || 'Unable to verify M-Pesa code for dispatch',
      });
    } finally {
      setVerifyingOrderId(null);
    }
  };

  const handleCreateDeliveryNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<any>('/api/deliveries', {
        method: 'POST',
        body: JSON.stringify({
          order_id: Number(delivOrderId),
          quantity_delivered: delivQty,
          broken_trays: delivBroken,
          vehicle_reg: delivVehicle,
          driver: delivDriver,
          received_by: delivReceivedBy,
        }),
      });
      setNotice({
        type: 'ok',
        text: `Signed Delivery Note #${created.delivery_note_no} recorded and stock adjusted.`,
      });
      setDelivOrderId('');
      await loadDispatch();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to log delivery note' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Dispatch Fleet, Stock Ledger &amp; Delivery Notes
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track shipments (LV-TRK), issue sequential signed delivery notes (079, 080+), and reconcile cold-room stock
          </p>
        </div>
        <button
          type="button"
          onClick={loadDispatch}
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

      {/* Stock Cards & Action Forms */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <Boxes className="w-4 h-4 text-[#145A32]" />
              <span>Cold-Room Stock On Hand</span>
            </h3>
            {stock[0] && (
              <span className="font-mono text-xl font-bold text-[#145A32] tabular-nums">
                {stock[0].in_stock} trays
              </span>
            )}
          </div>

          {canCreate && (
            <form onSubmit={handleRecordStock} className="space-y-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Target Egg Grade (triggers restock alerts on purchase)
                </label>
                <select
                  value={moveSkuId}
                  onChange={(e) => setMoveSkuId(e.target.value)}
                  data-testid="stock-sku-select"
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="grade-a-retail-tray">Grade A Farm Egg Tray (30s)</option>
                  <option value="jumbo-lpo-tray">Extra-Large Hotel &amp; School Tray (30s)</option>
                  <option value="kienyeji-free-range">Kienyeji Free-Range Egg Tray (30s)</option>
                  <option value="bulk-12-tray-crate">12-Tray Cushioned Fleet Pack (360s)</option>
                  <option value="all-eggs">All Egg Grades (Cold-Room Batch)</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={moveKind}
                  onChange={(e) => setMoveKind(e.target.value as any)}
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="purchase">Purchase (+)</option>
                  <option value="breakage">Breakage (-)</option>
                  <option value="adjustment">Adjust (+/-)</option>
                </select>
                <input
                  type="number"
                  required
                  value={moveQty}
                  onChange={(e) => setMoveQty(parseInt(e.target.value || '0', 10))}
                  placeholder="Trays"
                  className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
                {moveKind === 'purchase' && (
                  <input
                    type="number"
                    value={moveCost}
                    onChange={(e) => setMoveCost(parseFloat(e.target.value || '0'))}
                    placeholder="Cost/tray"
                    className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={moveNote}
                  onChange={(e) => setMoveNote(e.target.value)}
                  placeholder="Supplier batch or breakage note"
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  data-testid="stock-log-submit"
                  className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  Log Stock
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#145A32]" />
              <span>Issue Signed Delivery Note</span>
            </h3>
            <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              Requires client M-Pesa code before release
            </span>
          </div>
          {canCreate ? (
            <form onSubmit={handleCreateDeliveryNote} className="grid sm:grid-cols-3 gap-3 text-xs">
              <input
                type="number"
                required
                value={delivOrderId}
                onChange={(e) => setDelivOrderId(e.target.value)}
                placeholder="Order ID (e.g. 2 or 3)"
                className="px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="number"
                min={1}
                required
                value={delivQty}
                onChange={(e) => setDelivQty(Math.max(1, parseInt(e.target.value || '1', 10)))}
                placeholder="Delivered trays"
                className="px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="number"
                min={0}
                value={delivBroken}
                onChange={(e) => setDelivBroken(Math.max(0, parseInt(e.target.value || '0', 10)))}
                placeholder="Broken trays"
                className="px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
              <input
                type="text"
                value={delivVehicle}
                onChange={(e) => setDelivVehicle(e.target.value)}
                placeholder="Vehicle Reg"
                className="px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={delivDriver}
                onChange={(e) => setDelivDriver(e.target.value)}
                placeholder="Driver Name"
                className="px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={delivReceivedBy}
                  onChange={(e) => setDelivReceivedBy(e.target.value)}
                  placeholder="Received by"
                  className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  Save Note
                </button>
              </div>
            </form>
          ) : (
            <p className="text-xs text-slate-500">Read-only dispatch permission.</p>
          )}
        </div>
      </div>

      {/* Live Browser Push Alert Broadcaster (Flash Sales & Manual Restock Alerts) */}
      {canCreate && (
        <div
          data-testid="admin-push-broadcast-card"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#145A32]" />
              <span>Real-Time Flash Sale &amp; Restock Push Broadcaster</span>
            </h3>
            <span className="text-[11px] text-slate-500">
              Instantly pushes live alerts to subscribed Mombasa storefront browsers
            </span>
          </div>

          <form onSubmit={handleBroadcastPushAlert} className="grid sm:grid-cols-12 gap-3 text-xs">
            <select
              value={pushType}
              onChange={(e) => setPushType(e.target.value as 'flash_sale' | 'restock')}
              data-testid="push-broadcast-type"
              className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="flash_sale">Flash Sale</option>
              <option value="restock">Restock Alert</option>
            </select>

            <select
              value={pushSkuId}
              onChange={(e) => setPushSkuId(e.target.value)}
              data-testid="push-broadcast-sku"
              className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="grade-a-retail-tray">Grade A Retail (30s)</option>
              <option value="jumbo-lpo-tray">Extra-Large LPO (30s)</option>
              <option value="kienyeji-free-range">Kienyeji Free-Range (30s)</option>
              <option value="bulk-12-tray-crate">12-Tray Fleet Crate (360s)</option>
              <option value="all-eggs">All Egg Grades</option>
            </select>

            <input
              type="text"
              required
              value={pushTitle}
              onChange={(e) => setPushTitle(e.target.value)}
              placeholder="Push Notification Headline"
              data-testid="push-broadcast-title"
              className="sm:col-span-4 px-3 py-2 border border-slate-300 rounded-lg"
            />

            {pushType === 'flash_sale' ? (
              <input
                type="text"
                value={pushPromoCode}
                onChange={(e) => setPushPromoCode(e.target.value.toUpperCase())}
                placeholder="Promo Code"
                data-testid="push-broadcast-promo"
                className="sm:col-span-3 px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
              />
            ) : (
              <div className="sm:col-span-3 px-3 py-2 border border-slate-200 bg-slate-50 rounded-lg text-slate-500">
                Includes live cold-room stock
              </div>
            )}

            <input
              type="text"
              required
              value={pushBody}
              onChange={(e) => setPushBody(e.target.value)}
              placeholder="Push notification message shown to subscribed Mombasa customers..."
              data-testid="push-broadcast-body"
              className="sm:col-span-9 px-3 py-2 border border-slate-300 rounded-lg"
            />

            <button
              type="submit"
              disabled={pushSending}
              data-testid="push-broadcast-submit"
              className="sm:col-span-3 px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Flame className="w-3.5 h-3.5 text-[#F5B700]" />
              <span>{pushSending ? 'Broadcasting...' : 'Send Live Push Alert'}</span>
            </button>
          </form>
        </div>
      )}

      {/* Shipments Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2 font-semibold text-sm text-slate-900">
          <Truck className="w-4 h-4 text-[#145A32]" />
          <span>Active Fleet Shipments</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2.5 px-3">Tracking #</th>
                <th className="py-2.5 px-3">Order Ref</th>
                <th className="py-2.5 px-3">Destination</th>
                <th className="py-2.5 px-3">Bill (Eggs + Transport) &amp; M-Pesa Clearance</th>
                <th className="py-2.5 px-3">Vehicle / Driver</th>
                <th className="py-2.5 px-3">ETA</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shipments.map((s) => {
                const cleared = Boolean(s.dispatch_cleared);
                const draftVal = mpesaDrafts[s.order_id] ?? s.mpesa_transaction_code ?? '';
                return (
                  <tr key={s.id} className={!cleared ? 'bg-amber-50/30' : ''}>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{s.tracking_number}</td>
                    <td className="py-2.5 px-3 font-mono">
                      <div className="font-semibold text-slate-900">{s.order_number || `#${s.order_id || '—'}`}</div>
                      {s.customer_name && <div className="text-[11px] text-slate-500">{s.customer_name}</div>}
                    </td>
                    <td className="py-2.5 px-3">{s.destination}</td>
                    <td className="py-2.5 px-3 space-y-1.5">
                      <div className="font-mono text-[11px] text-slate-800">
                        Total <strong>KES {Number(s.total_bill || 0).toLocaleString()}</strong>{' '}
                        <span className="text-slate-500">
                          (Eggs {Number(s.eggs_subtotal || 0).toLocaleString()} + Trans{' '}
                          {Number(s.transport_fee || 0).toLocaleString()})
                        </span>
                      </div>
                      {cleared ? (
                        <div
                          data-testid={`dispatch-cleared-${s.order_id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-[#145A32] font-mono text-[11px] font-bold"
                        >
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          <span>
                            Cleared: {s.mpesa_transaction_code || 'Paid'}{' '}
                            {s.mpesa_code_shared_via ? `(${s.mpesa_code_shared_via})` : ''}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div
                            data-testid={`dispatch-locked-${s.order_id}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-semibold"
                          >
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>Locked — Awaiting M-Pesa Code</span>
                          </div>
                          {canEdit && s.order_id && s.order_status !== 'pending' && s.order_status !== 'draft' && (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                data-testid={`dispatch-mpesa-input-${s.order_id}`}
                                value={draftVal}
                                onChange={(e) =>
                                  setMpesaDrafts((prev) => ({
                                    ...prev,
                                    [s.order_id]: e.target.value.toUpperCase(),
                                  }))
                                }
                                placeholder="WhatsApp M-Pesa code"
                                className="w-36 px-2 py-1 border border-slate-300 rounded font-mono text-[11px] uppercase bg-white"
                              />
                              <button
                                type="button"
                                data-testid={`dispatch-mpesa-verify-${s.order_id}`}
                                disabled={verifyingOrderId === s.order_id}
                                onClick={() => void handleVerifyDispatchMpesa(Number(s.order_id))}
                                className="px-2 py-1 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-50 text-white rounded text-[11px] font-semibold whitespace-nowrap"
                              >
                                {verifyingOrderId === s.order_id ? 'Saving...' : 'Verify Code'}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {s.vehicle_reg || 'TBD'} {s.driver ? `· ${s.driver}` : ''}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{s.eta || '—'}</td>
                    <td className="py-2.5 px-3">
                      {canEdit ? (
                        <select
                          value={s.status}
                          aria-label={`Shipment status for ${s.tracking_number}`}
                          title={
                            !cleared
                              ? 'Dispatch blocked until client shares M-Pesa transaction code'
                              : undefined
                          }
                          onChange={(e) => handleShipmentStatus(s.id, e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                        >
                          <option value="Pending Dispatch">Pending Dispatch</option>
                          <option value="In Transit" disabled={!cleared}>
                            In Transit {!cleared ? '(Code Required)' : ''}
                          </option>
                          <option value="Out for Delivery" disabled={!cleared}>
                            Out for Delivery {!cleared ? '(Code Required)' : ''}
                          </option>
                          <option value="Delivered" disabled={!cleared}>
                            Delivered {!cleared ? '(Code Required)' : ''}
                          </option>
                        </select>
                      ) : (
                        <span>{s.status}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signed Delivery Notes + Recent Stock Movements */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-xs uppercase text-slate-600">
            Signed Delivery Notes
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Note #</th>
                  <th className="py-2 px-3">Order</th>
                  <th className="py-2 px-3">Customer</th>
                  <th className="py-2 px-3">Trays</th>
                  <th className="py-2 px-3">Broken</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-3 font-mono font-bold text-slate-900">#{d.delivery_note_no}</td>
                    <td className="py-2 px-3 font-mono">{d.order_number}</td>
                    <td className="py-2 px-3">{d.customer_name}</td>
                    <td className="py-2 px-3 font-mono">{d.quantity_delivered}</td>
                    <td className="py-2 px-3 font-mono text-rose-600">{d.broken_trays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-semibold text-xs uppercase text-slate-600">
            Recent Stock Movements
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Qty</th>
                  <th className="py-2 px-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.slice(0, 10).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-mono text-slate-500">{m.moved_on}</td>
                    <td className="py-2 px-3 capitalize font-medium">{m.movement}</td>
                    <td
                      className={`py-2 px-3 font-mono font-bold ${
                        m.quantity >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </td>
                    <td className="py-2 px-3 text-slate-600 truncate max-w-[180px]">{m.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
