import React from 'react';
import { BellRing, CheckCircle2 } from 'lucide-react';
import type { CatalogData, PriceDropSuccessData } from './storefrontTypes';

interface PriceDropAlertSectionProps {
  catalog: CatalogData | null;
  retailPrice: number;
  instPrice: number;
  priceDropPhone: string;
  setPriceDropPhone: React.Dispatch<React.SetStateAction<string>>;
  priceDropSku: string;
  setPriceDropSku: React.Dispatch<React.SetStateAction<string>>;
  priceDropMinDrop: number;
  setPriceDropMinDrop: React.Dispatch<React.SetStateAction<number>>;
  submittingPriceDrop: boolean;
  priceDropError: string | null;
  priceDropSuccess: PriceDropSuccessData | null;
  onSubmit: (e: React.FormEvent) => void;
}

export const PriceDropAlertSection: React.FC<PriceDropAlertSectionProps> = ({
  catalog,
  retailPrice,
  instPrice,
  priceDropPhone,
  setPriceDropPhone,
  priceDropSku,
  setPriceDropSku,
  priceDropMinDrop,
  setPriceDropMinDrop,
  submittingPriceDrop,
  priceDropError,
  priceDropSuccess,
  onSubmit,
}) => (
  <section
    id="price-drop-alerts"
    data-testid="price-drop-alert-section"
    className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-7 shadow-xs grid lg:grid-cols-12 gap-6 items-center"
  >
    <div className="lg:col-span-5 space-y-2">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
        <BellRing className="w-4 h-4 shrink-0" />
        <span>WhatsApp Price-Drop Alerts</span>
      </div>
      <h2 className="font-display text-xl sm:text-2xl font-bold text-stone-900">
        Notify Me of Price Drops
      </h2>
      <p className="text-sm text-stone-600 leading-relaxed">
        Enter your WhatsApp phone number to receive an instant alert whenever farm-gate or wholesale egg tray prices in Mombasa drop significantly.
      </p>
    </div>

    <div className="lg:col-span-7">
      {priceDropError && (
        <div className="mb-3 p-3 bg-rose-50 border border-rose-200 text-rose-900 text-xs rounded-lg">
          {priceDropError}
        </div>
      )}
      {priceDropSuccess && (
        <div
          data-testid="price-drop-alert-success"
          className="mb-3 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs rounded-xl flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold">{priceDropSuccess.message}</div>
            <div className="text-emerald-900 font-mono tabular-nums">
              Target: {priceDropSuccess.skuName} (current KES {priceDropSuccess.baselinePriceKes.toLocaleString()}) · Alert on drops of KES {priceDropSuccess.minDropKes}+ or 5%+
            </div>
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} className="grid sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-5">
          <label
            htmlFor="price-drop-phone-input"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            WhatsApp Phone Number
          </label>
          <input
            id="price-drop-phone-input"
            data-testid="price-drop-phone-input"
            type="tel"
            required
            value={priceDropPhone}
            onChange={(e) => setPriceDropPhone(e.target.value)}
            placeholder="07XXXXXXXX or +2547XXXXXXXX"
            className="w-full min-h-[44px] px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-[#FAFAF6] focus:outline-none focus:bg-white focus:border-[#145A32]"
          />
        </div>
        <div className="sm:col-span-4">
          <label
            htmlFor="price-drop-sku-select"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Egg Tray Grade
          </label>
          <select
            id="price-drop-sku-select"
            data-testid="price-drop-sku-select"
            value={priceDropSku}
            onChange={(e) => setPriceDropSku(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white focus:outline-none focus:border-[#145A32]"
          >
            <option value="all-eggs">All Egg Trays (Retail KES {retailPrice})</option>
            <option value="grade-a-retail-tray">Grade A Retail Tray (KES {retailPrice})</option>
            <option value="jumbo-lpo-tray">Institutional LPO Tray (KES {instPrice})</option>
            <option value="kienyeji-free-range">
              Kienyeji Tray (KES {catalog?.skuPrices?.['kienyeji-free-range'] ?? Math.round(retailPrice * 1.4)})
            </option>
            <option value="bulk-12-tray-crate">
              12-Tray Bulk Crate (KES {catalog?.skuPrices?.['bulk-12-tray-crate'] ?? retailPrice * 12})
            </option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <label
            htmlFor="price-drop-threshold-select"
            className="block text-xs font-semibold text-stone-700 mb-1"
          >
            Min Drop
          </label>
          <select
            id="price-drop-threshold-select"
            value={priceDropMinDrop}
            onChange={(e) => setPriceDropMinDrop(Number(e.target.value))}
            className="w-full min-h-[44px] px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white focus:outline-none focus:border-[#145A32]"
          >
            <option value={20}>KES 20+ drop</option>
            <option value={30}>KES 30+ drop</option>
            <option value={50}>KES 50+ drop</option>
          </select>
        </div>
        <div className="sm:col-span-12 flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-stone-500">
            No spam — alerts are only dispatched when an egg tray SKU drops by at least KES {priceDropMinDrop} or 5%.
          </span>
          <button
            type="submit"
            data-testid="price-drop-submit-button"
            disabled={submittingPriceDrop}
            className="min-h-[44px] px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <BellRing className="w-4 h-4 text-[#F5B700]" />
            <span>{submittingPriceDrop ? 'Saving Alert...' : 'Alert Me on WhatsApp'}</span>
          </button>
        </div>
      </form>
    </div>
  </section>
);
