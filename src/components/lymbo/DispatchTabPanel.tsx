import React, { useEffect, useState, useCallback } from 'react';
import { PackageCheck, RefreshCw, Truck, Boxes, X } from 'lucide-react';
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
  const [moveQty, setMoveQty] = useState(50);
  const [moveCost, setMoveCost] = useState(420);
  const [moveNote, setMoveNote] = useState('');

  // Delivery note form
  const [delivOrderId, setDelivOrderId] = useState('');
  const [delivQty, setDelivQty] = useState(10);
  const [delivBroken, setDelivBroken] = useState(0);
  const [delivVehicle, setDelivVehicle] = useState('KTWD 903U');
  const [delivDriver, setDelivDriver] = useState('Hassan Omar');
  const [delivReceivedBy, setDelivReceivedBy] = useState('Store keeper');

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
      await apiFetch(`/api/stock/${moveKind}`, {
        method: 'POST',
        body: JSON.stringify({
          product_id: 1,
          quantity: moveQty,
          unit_cost: moveKind === 'purchase' ? moveCost : null,
          note: moveNote.trim() || `${moveKind} logged via dispatch desk`,
        }),
      });
      setNotice({ type: 'ok', text: `Recorded ${moveKind} movement (${moveQty} trays).` });
      setMoveNote('');
      await loadDispatch();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to log stock movement' });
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
                  className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  Log Stock
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-[#145A32]" />
            <span>Issue Signed Delivery Note</span>
          </h3>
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
                <th className="py-2.5 px-3">Order ID</th>
                <th className="py-2.5 px-3">Destination</th>
                <th className="py-2.5 px-3">Vehicle / Driver</th>
                <th className="py-2.5 px-3">ETA</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shipments.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{s.tracking_number}</td>
                  <td className="py-2.5 px-3 font-mono">#{s.order_id || '—'}</td>
                  <td className="py-2.5 px-3">{s.destination}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {s.vehicle_reg || 'TBD'} {s.driver ? `· ${s.driver}` : ''}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{s.eta || '—'}</td>
                  <td className="py-2.5 px-3">
                    {canEdit ? (
                      <select
                        value={s.status}
                        onChange={(e) => handleShipmentStatus(s.id, e.target.value)}
                        className="px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                      >
                        <option value="Pending Dispatch">Pending Dispatch</option>
                        <option value="In Transit">In Transit</option>
                        <option value="Out for Delivery">Out for Delivery</option>
                        <option value="Delivered">Delivered</option>
                      </select>
                    ) : (
                      <span>{s.status}</span>
                    )}
                  </td>
                </tr>
              ))}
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
