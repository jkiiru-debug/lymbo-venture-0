import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, BellRing, CheckCircle2, History, RefreshCw, Save, Tag } from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';

interface SkuPriceItem {
  skuId: string;
  label: string;
  unitLabel: string;
  priceKes: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

interface PriceHistoryRow {
  id: number;
  product_id: number;
  customer_type: string;
  price: number;
  effective_from: string;
}

interface PriceDropTriggeredItem {
  skuId: string;
  skuName?: string;
  skuLabel?: string;
  previousPriceKes?: number;
  newPriceKes?: number;
  oldPrice?: number;
  newPrice?: number;
  dropKes: number;
  dropPct: number;
  subscriberCount: number;
  sampleWhatsappUrl?: string | null;
  sampleWhatsAppUrls?: Array<{ phone?: string; whatsappUrl?: string }>;
}

interface AdminPricingResponse {
  retailPrice: number;
  institutionPrice: number;
  skuPrices: Record<string, number>;
  skuItems: SkuPriceItem[];
  history: PriceHistoryRow[];
  priceDropSubscribers?: number;
  priceDropAlertsTriggered?: PriceDropTriggeredItem[];
}

export const PricingManagerPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canEdit = hasPermissionString('orders:edit');

  const [retailInput, setRetailInput] = useState<string>('500');
  const [instInput, setInstInput] = useState<string>('650');
  const [skuInputs, setSkuInputs] = useState<Record<string, string>>({});
  const [skuItems, setSkuItems] = useState<SkuPriceItem[]>([]);
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [priceDropSubscribers, setPriceDropSubscribers] = useState<number>(0);
  const [triggeredDrops, setTriggeredDrops] = useState<PriceDropTriggeredItem[]>([]);
  const [autoSyncCrate, setAutoSyncCrate] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const hydrateFromPayload = useCallback((res: AdminPricingResponse) => {
    setRetailInput(String(res.retailPrice));
    setInstInput(String(res.institutionPrice));
    setSkuItems(res.skuItems || []);
    setHistory(res.history || []);
    if (typeof res.priceDropSubscribers === 'number') {
      setPriceDropSubscribers(res.priceDropSubscribers);
    }
    const nextSkuStrings: Record<string, string> = {};
    for (const [k, v] of Object.entries(res.skuPrices || {})) {
      nextSkuStrings[k] = String(v);
    }
    setSkuInputs(nextSkuStrings);
    const crateVal = Number(res.skuPrices?.['bulk-12-tray-crate'] ?? 0);
    setAutoSyncCrate(crateVal === res.retailPrice * 12);
  }, []);

  const loadPricing = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminPricingResponse>('/api/admin/pricing');
      hydrateFromPayload(res);
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to load pricing settings' });
    } finally {
      setLoading(false);
    }
  }, [hydrateFromPayload]);

  useEffect(() => {
    void loadPricing();
  }, [loadPricing]);

  const handleRetailChange = (val: string) => {
    setRetailInput(val);
    const parsed = Number(val);
    setSkuInputs((prev) => {
      const next: Record<string, string> = { ...prev, 'grade-a-retail-tray': val };
      if (autoSyncCrate && Number.isFinite(parsed) && parsed > 0) {
        next['bulk-12-tray-crate'] = String(Math.round(parsed * 12 * 100) / 100);
      }
      return next;
    });
  };

  const handleInstChange = (val: string) => {
    setInstInput(val);
    setSkuInputs((prev) => ({ ...prev, 'jumbo-lpo-tray': val }));
  };

  const handleSkuChange = (skuId: string, val: string) => {
    setSkuInputs((prev) => ({ ...prev, [skuId]: val }));
    if (skuId === 'grade-a-retail-tray') {
      setRetailInput(val);
      const parsed = Number(val);
      if (autoSyncCrate && Number.isFinite(parsed) && parsed > 0) {
        setSkuInputs((prev) => ({
          ...prev,
          [skuId]: val,
          'bulk-12-tray-crate': String(Math.round(parsed * 12 * 100) / 100),
        }));
      }
    } else if (skuId === 'jumbo-lpo-tray') {
      setInstInput(val);
    } else if (skuId === 'bulk-12-tray-crate') {
      const retailNum = Number(retailInput);
      const crateNum = Number(val);
      if (Number.isFinite(retailNum) && Number.isFinite(crateNum)) {
        setAutoSyncCrate(crateNum === retailNum * 12);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setBanner(null);
    setTriggeredDrops([]);

    const parsedRetail = Number(retailInput);
    const parsedInst = Number(instInput);
    if (!Number.isFinite(parsedRetail) || parsedRetail <= 0 || parsedRetail > 500_000) {
      setBanner({ type: 'err', text: 'Retail tray price must be between KES 1 and KES 500,000.' });
      return;
    }
    if (!Number.isFinite(parsedInst) || parsedInst <= 0 || parsedInst > 500_000) {
      setBanner({ type: 'err', text: 'Institutional LPO tray price must be between KES 1 and KES 500,000.' });
      return;
    }

    const numericSkus: Record<string, number> = {};
    for (const [skuId, rawVal] of Object.entries(skuInputs)) {
      const n = Number(rawVal);
      if (!Number.isFinite(n) || n <= 0 || n > 500_000) {
        setBanner({ type: 'err', text: `Price for ${skuId} must be between KES 1 and KES 500,000.` });
        return;
      }
      numericSkus[skuId] = Math.round(n * 100) / 100;
    }
    numericSkus['grade-a-retail-tray'] = Math.round(parsedRetail * 100) / 100;
    numericSkus['jumbo-lpo-tray'] = Math.round(parsedInst * 100) / 100;

    setSaving(true);
    try {
      const updated = await apiFetch<AdminPricingResponse>('/api/admin/pricing', {
        method: 'PUT',
        body: JSON.stringify({
          retailPrice: parsedRetail,
          institutionPrice: parsedInst,
          skuPrices: numericSkus,
        }),
      });
      hydrateFromPayload(updated);
      setTriggeredDrops(updated.priceDropAlertsTriggered || []);
      window.dispatchEvent(new CustomEvent('lymbo:pricing-updated', { detail: updated }));
      setBanner({
        type: 'ok',
        text: `Live pricing published: Retail KES ${updated.retailPrice.toLocaleString()}/tray · Institutional LPO KES ${updated.institutionPrice.toLocaleString()}/tray. Storefront, catalog, carts, and new orders updated everywhere.`,
      });
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Unable to publish updated pricing' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="pricing-manager-panel">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
            <Tag className="w-3.5 h-3.5 shrink-0" />
            <span>Global Price Control</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
            Storefront &amp; Order Pricing Manager
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Updates here take effect immediately across Mombasa storefront hero tiles, product catalog cards, Order Summary carts, FAQs, and server order totals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700">
            <BellRing className="w-3.5 h-3.5 text-[#145A32]" />
            <span className="font-mono tabular-nums">{priceDropSubscribers}</span>
            <span>WhatsApp Price-Drop Subscribers</span>
          </div>
          <button
            type="button"
            onClick={() => void loadPricing()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 border border-slate-300 hover:bg-white rounded-xl text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Rates</span>
          </button>
        </div>
      </div>

      {!canEdit && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-950">
          Your role has read-only access to store pricing. Contact a Manager or Admin to publish price changes.
        </div>
      )}

      {banner && (
        <div
          data-testid="pricing-save-banner"
          className={`p-3.5 rounded-xl text-xs font-medium flex items-start gap-2.5 border ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {banner.type === 'ok' && <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />}
          <span>{banner.text}</span>
        </div>
      )}

      {triggeredDrops.length > 0 && (
        <div
          data-testid="pricing-drop-alerts-triggered"
          className="bg-white border border-emerald-300 rounded-xl p-4 space-y-2.5 text-xs shadow-xs"
        >
          <div className="font-bold text-[#145A32] flex items-center gap-2">
            <BellRing className="w-4 h-4" />
            <span>WhatsApp Price-Drop Alerts Triggered</span>
          </div>
          <div className="space-y-2">
            {triggeredDrops.map((d) => {
              const firstSample = d?.sampleWhatsAppUrls?.[0];
              const sampleUrl = firstSample?.whatsappUrl || d?.sampleWhatsappUrl || null;
              const samplePhoneLabel = firstSample?.phone ? ` (${firstSample.phone})` : '';
              const prevPrice = Number(d?.previousPriceKes ?? d?.oldPrice ?? 0);
              const nextPrice = Number(d?.newPriceKes ?? d?.newPrice ?? 0);
              const skuTitle = d?.skuName || d?.skuLabel || d?.skuId;
              return (
                <div
                  key={d.skuId}
                  className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2"
                >
                  <div className="text-slate-800">
                    <strong>{skuTitle}</strong> dropped{' '}
                    <span className="font-mono font-bold text-[#145A32]">
                      KES {Number(d?.dropKes ?? 0).toLocaleString()} ({Number(d?.dropPct ?? 0)}% OFF)
                    </span>{' '}
                    — from KES {prevPrice.toLocaleString()} to{' '}
                    <strong>KES {nextPrice.toLocaleString()}</strong> ·{' '}
                    <span className="font-mono font-semibold">{Number(d?.subscriberCount ?? 0)}</span> subscriber(s) queued
                  </div>
                  {sampleUrl && (
                    <a
                      href={sampleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 bg-[#145A32] hover:bg-[#0E4424] text-white font-semibold rounded-md whitespace-nowrap"
                    >
                      Open Sample WhatsApp Alert{samplePhoneLabel}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Core Egg Tier Cards */}
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Primary Retail Rate
              </div>
              <Banknote className="w-4 h-4 text-[#145A32]" />
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-slate-900 block">
                Retail 30-Egg Tray Price (KES)
              </span>
              <input
                type="number"
                min={1}
                max={500000}
                step="1"
                required
                disabled={!canEdit || loading}
                data-testid="admin-retail-price-input"
                value={retailInput}
                onChange={(e) => handleRetailChange(e.target.value)}
                className="w-full px-3.5 py-2.5 font-mono text-lg font-bold text-[#145A32] tabular-nums border border-slate-300 rounded-xl focus:outline-none focus:border-[#145A32] disabled:bg-slate-50"
              />
            </label>
            <p className="text-xs text-slate-500">
              Controls Hero Retail tile, Direct Egg Order form (Retail tier), Grade A Retail catalog card, and household order calculations.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Institutional &amp; Wholesale Rate
              </div>
              <Banknote className="w-4 h-4 text-amber-600" />
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-slate-900 block">
                Institutional / School / Hotel LPO Tray Price (KES)
              </span>
              <input
                type="number"
                min={1}
                max={500000}
                step="1"
                required
                disabled={!canEdit || loading}
                data-testid="admin-institution-price-input"
                value={instInput}
                onChange={(e) => handleInstChange(e.target.value)}
                className="w-full px-3.5 py-2.5 font-mono text-lg font-bold text-amber-700 tabular-nums border border-slate-300 rounded-xl focus:outline-none focus:border-[#145A32] disabled:bg-slate-50"
              />
            </label>
            <p className="text-xs text-slate-500">
              Controls Hero LPO tile, Direct Order form (Institution/LPO tier), Extra-Large Hotel &amp; School tray card, and fallback LPO invoicing.
            </p>
          </div>
        </div>

        {/* All Catalog SKU Rates */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                All Catalog &amp; Supply SKU Prices
              </h2>
              <p className="text-xs text-slate-500">
                Edit individual storefront SKU rates including Kienyeji eggs, bulk crates, empty carrier tray bundles, and transit cartons.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSyncCrate}
                disabled={!canEdit}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAutoSyncCrate(checked);
                  if (checked) {
                    const r = Number(retailInput);
                    if (Number.isFinite(r) && r > 0) {
                      setSkuInputs((prev) => ({
                        ...prev,
                        'bulk-12-tray-crate': String(Math.round(r * 12 * 100) / 100),
                      }));
                    }
                  }
                }}
                className="rounded border-slate-300 text-[#145A32] focus:ring-[#145A32]"
              />
              <span>Auto-calculate 12-Tray Crate = 12 × Retail</span>
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50/40">
                  <th className="py-3 px-4">Product SKU</th>
                  <th className="py-3 px-4">Unit</th>
                  <th className="py-3 px-4">Price (KES)</th>
                  <th className="py-3 px-4">Per-Tray Breakdown</th>
                  <th className="py-3 px-4">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {skuItems.map((item) => {
                  const currentVal = skuInputs[item.skuId] ?? String(item.priceKes);
                  const numericVal = Number(currentVal);
                  let breakdown = '—';
                  if (Number.isFinite(numericVal) && numericVal > 0) {
                    if (item.skuId === 'plastic-empty-trays-60' || item.skuId === 'pulp-carrier-trays') {
                      breakdown = `KES ${(numericVal / 60).toFixed(0)}/tray (60 trays)`;
                    } else if (item.skuId === 'bulk-12-tray-crate') {
                      breakdown = `KES ${(numericVal / 12).toFixed(0)}/tray (12 trays)`;
                    } else if (item.skuId === 'corrugated-egg-cartons') {
                      breakdown = `KES ${(numericVal / 10).toFixed(0)}/carton (10 pack)`;
                    }
                  }

                  return (
                    <tr key={item.skuId} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{item.label}</div>
                        <div className="text-[11px] font-mono text-slate-400">{item.skuId}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{item.unitLabel}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={1}
                          max={500000}
                          step="1"
                          required
                          disabled={!canEdit || loading}
                          data-testid={`admin-sku-price-${item.skuId}`}
                          aria-label={`${item.label} price in KES`}
                          value={currentVal}
                          onChange={(e) => handleSkuChange(item.skuId, e.target.value)}
                          className="w-36 px-3 py-1.5 font-mono text-sm font-bold text-slate-900 tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#145A32] disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                        {breakdown}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {item.updatedBy ? `${item.updatedBy} · ${item.updatedAt || ''}` : 'System Default'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600">
                Changes broadcast live to all connected Mombasa storefront visitors via push stream.
              </span>
              <button
                type="submit"
                disabled={saving || loading}
                data-testid="admin-save-pricing-button"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-4 h-4 text-[#F5B700]" />
                <span>{saving ? 'Publishing Prices...' : 'Save & Publish Prices Everywhere'}</span>
              </button>
            </div>
          )}
        </div>
      </form>

      {/* Price Revision Log */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 bg-slate-50/70">
          <History className="w-4 h-4 text-[#145A32]" />
          <span>Core Tray Rate History</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 px-4">Tier</th>
                <th className="py-2.5 px-4">Rate (KES)</th>
                <th className="py-2.5 px-4">Effective From</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 px-4 font-semibold capitalize text-slate-800">
                    {row.customer_type}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-bold text-[#145A32] tabular-nums">
                    KES {Number(row.price).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                    {row.effective_from}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
