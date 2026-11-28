import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  Copy,
  MessageCircle,
  Minus,
  Percent,
  Plus,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import type { DrawerDeliveryArea, OrderSummaryCartItem } from './OrderSummaryDrawer';

export interface WholesaleDiscountSummary {
  tierLabel: string;
  discountPct: number;
  discountKes: number;
  freeDeliveryApplied: boolean;
  equivalentTrays: number;
}

export interface WholesaleCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  retailPrice: number;
  institutionPrice: number;
  skuPrices?: Record<string, number>;
  deliveryAreas: DrawerDeliveryArea[];
  selectedArea: string;
  onSelectArea: (area: string) => void;
  whatsappNumber: string;
  whatsappDisplay: string;
  onAddBulkItemsToSummary: (
    items: OrderSummaryCartItem[],
    discountSummary: WholesaleDiscountSummary
  ) => void;
}

interface WholesaleSkuMeta {
  id: string;
  group: 'eggs' | 'supplies';
  name: string;
  categoryLabel: string;
  unitLabel: string;
  trayEquivalent: number;
  unitPriceKes: number;
  helperNote: string;
}

const DISCOUNT_TIERS = [
  {
    id: 'tier-0',
    label: 'Standard LPO',
    minTrays: 1,
    minSpendKes: 0,
    pct: 0,
    perks: 'Standard tray pricing',
  },
  {
    id: 'tier-1',
    label: 'Bulk Partner (5% OFF)',
    minTrays: 20,
    minSpendKes: 15000,
    pct: 5,
    perks: '20+ egg trays or KES 15,000+ order',
  },
  {
    id: 'tier-2',
    label: 'Hotel & School LPO (8% OFF)',
    minTrays: 50,
    minSpendKes: 35000,
    pct: 8,
    perks: '50+ egg trays or KES 35,000+ order',
  },
  {
    id: 'tier-3',
    label: 'Wholesale Distributor (12% OFF)',
    minTrays: 120,
    minSpendKes: 75000,
    pct: 12,
    perks: '120+ trays or KES 75,000+ · Free Delivery',
  },
] as const;

export const WholesaleCalculatorModal: React.FC<WholesaleCalculatorModalProps> = ({
  isOpen,
  onClose,
  retailPrice,
  institutionPrice,
  skuPrices,
  deliveryAreas,
  selectedArea,
  onSelectArea,
  whatsappNumber,
  whatsappDisplay,
  onAddBulkItemsToSummary,
}) => {
  const [quantities, setQuantities] = useState<Record<string, number>>({
    'grade-a-retail-tray': 0,
    'jumbo-lpo-tray': 25,
    'kienyeji-free-range': 0,
    'bulk-12-tray-crate': 0,
    'plastic-empty-trays-60': 0,
    'pulp-carrier-trays': 1,
    'corrugated-egg-cartons': 0,
  });
  const [organizationName, setOrganizationName] = useState('');
  const [lpoReference, setLpoReference] = useState('');
  const [copiedQuote, setCopiedQuote] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const skuList: WholesaleSkuMeta[] = useMemo(() => {
    const retailRate = skuPrices?.['grade-a-retail-tray'] ?? retailPrice;
    const instRate = skuPrices?.['jumbo-lpo-tray'] ?? institutionPrice;
    const kienyejiRate = skuPrices?.['kienyeji-free-range'] ?? Math.round(retailPrice * 1.4);
    const crateRate = skuPrices?.['bulk-12-tray-crate'] ?? retailPrice * 12;
    const plasticRate = skuPrices?.['plastic-empty-trays-60'] ?? 6000;
    const pulpRate = skuPrices?.['pulp-carrier-trays'] ?? 3000;
    const cartonRate = skuPrices?.['corrugated-egg-cartons'] ?? 1850;

    return [
      {
        id: 'jumbo-lpo-tray',
        group: 'eggs',
        name: 'Extra-Large Hotel & School Tray (30s)',
        categoryLabel: 'LPO · Institutional Grade',
        unitLabel: 'per tray (30 eggs)',
        trayEquivalent: 1,
        unitPriceKes: instRate,
        helperNote: '63g+ coastal hotel, bakery & boarding school eggs',
      },
      {
        id: 'grade-a-retail-tray',
        group: 'eggs',
        name: 'Grade A Farm Egg Tray (30 Eggs)',
        categoryLabel: 'Grade A · Retail Eggs',
        unitLabel: 'per tray (30 eggs)',
        trayEquivalent: 1,
        unitPriceKes: retailRate,
        helperNote: 'Standard 55–62g daily table & retail store trays',
      },
      {
        id: 'kienyeji-free-range',
        group: 'eggs',
        name: 'Kienyeji Free-Range Egg Tray (30s)',
        categoryLabel: 'Free-Range · Indigenous',
        unitLabel: 'per tray (30 eggs)',
        trayEquivalent: 1,
        unitPriceKes: kienyejiRate,
        helperNote: 'Deep golden-yolk indigenous batches',
      },
      {
        id: 'bulk-12-tray-crate',
        group: 'eggs',
        name: '12-Tray Cushioned Fleet Pack (360 Eggs)',
        categoryLabel: 'Wholesale · Bulk Crate',
        unitLabel: 'per 12-tray crate',
        trayEquivalent: 12,
        unitPriceKes: crateRate,
        helperNote: 'Counts as 12 trays toward volume discount tiers',
      },
      {
        id: 'plastic-empty-trays-60',
        group: 'supplies',
        name: 'Plastic Empty 30-Egg Trays (Bundle of 60)',
        categoryLabel: 'Supplies · Reusable Plastic',
        unitLabel: `per 60-tray bundle (KES ${Math.round(plasticRate / 60)}/tray)`,
        trayEquivalent: 0,
        unitPriceKes: plasticRate,
        helperNote: 'Washable reusable carrier trays · 60 trays/bundle',
      },
      {
        id: 'pulp-carrier-trays',
        group: 'supplies',
        name: 'Molded Pulp 30-Egg Carrier Trays (Bundle of 60)',
        categoryLabel: 'Supplies · Molded Pulp',
        unitLabel: `per 60-tray bundle (KES ${Math.round(pulpRate / 60)}/tray)`,
        trayEquivalent: 0,
        unitPriceKes: pulpRate,
        helperNote: 'Molded fiber 30-cell carrier trays · 60 trays/bundle',
      },
      {
        id: 'corrugated-egg-cartons',
        group: 'supplies',
        name: 'Double-Wall Egg Transit Cartons (10s)',
        categoryLabel: 'Supplies · Transit Cartons',
        unitLabel: 'per 10-pack',
        trayEquivalent: 0,
        unitPriceKes: cartonRate,
        helperNote: 'Ventilated outer cartons for long-route van shipping',
      },
    ];
  }, [retailPrice, institutionPrice, skuPrices]);

  const setSkuQty = (id: string, nextVal: number) => {
    const clean = Number.isFinite(nextVal) ? Math.max(0, Math.min(5000, Math.round(nextVal))) : 0;
    setQuantities((prev) => ({ ...prev, [id]: clean }));
  };

  const applyPreset = (preset: 'hotel' | 'school' | 'distributor' | 'clear') => {
    if (preset === 'clear') {
      setQuantities({
        'grade-a-retail-tray': 0,
        'jumbo-lpo-tray': 0,
        'kienyeji-free-range': 0,
        'bulk-12-tray-crate': 0,
        'plastic-empty-trays-60': 0,
        'pulp-carrier-trays': 0,
        'corrugated-egg-cartons': 0,
      });
      return;
    }
    if (preset === 'hotel') {
      setQuantities({
        'grade-a-retail-tray': 0,
        'jumbo-lpo-tray': 30,
        'kienyeji-free-range': 5,
        'bulk-12-tray-crate': 0,
        'plastic-empty-trays-60': 0,
        'pulp-carrier-trays': 1,
        'corrugated-egg-cartons': 0,
      });
      return;
    }
    if (preset === 'school') {
      setQuantities({
        'grade-a-retail-tray': 0,
        'jumbo-lpo-tray': 60,
        'kienyeji-free-range': 0,
        'bulk-12-tray-crate': 2,
        'plastic-empty-trays-60': 1,
        'pulp-carrier-trays': 0,
        'corrugated-egg-cartons': 1,
      });
      return;
    }
    setQuantities({
      'grade-a-retail-tray': 40,
      'jumbo-lpo-tray': 60,
      'kienyeji-free-range': 10,
      'bulk-12-tray-crate': 5,
      'plastic-empty-trays-60': 2,
      'pulp-carrier-trays': 2,
      'corrugated-egg-cartons': 2,
    });
  };

  const calculation = useMemo(() => {
    const selectedLines = skuList
      .map((sku) => {
        const qty = quantities[sku.id] ?? 0;
        return {
          ...sku,
          quantity: qty,
          lineTotalKes: qty * sku.unitPriceKes,
        };
      })
      .filter((line) => line.quantity > 0);

    const grossSubtotal = selectedLines.reduce((sum, l) => sum + l.lineTotalKes, 0);
    const equivalentTrays = selectedLines.reduce((sum, l) => sum + l.quantity * l.trayEquivalent, 0);
    const supplyUnits = selectedLines
      .filter((l) => l.group === 'supplies')
      .reduce((sum, l) => sum + l.quantity, 0);

    let activeTier: (typeof DISCOUNT_TIERS)[number] = DISCOUNT_TIERS[0];
    if (equivalentTrays >= 120 || grossSubtotal >= 75000) {
      activeTier = DISCOUNT_TIERS[3];
    } else if (equivalentTrays >= 50 || grossSubtotal >= 35000) {
      activeTier = DISCOUNT_TIERS[2];
    } else if (equivalentTrays >= 20 || grossSubtotal >= 15000) {
      activeTier = DISCOUNT_TIERS[1];
    }

    const discountKes = Math.round((grossSubtotal * activeTier.pct) / 100);
    const netMerchandiseTotal = Math.max(0, grossSubtotal - discountKes);
    const freeDeliveryApplied = selectedLines.length > 0 && activeTier.id === 'tier-3';

    const areaObj =
      deliveryAreas.find((d) => d.area === selectedArea) || deliveryAreas[0] || {
        area: 'Nyali',
        fee: 100,
        etaHours: '1 - 3 hrs',
      };
    const deliveryFeeKes = selectedLines.length === 0 ? 0 : freeDeliveryApplied ? 0 : areaObj.fee;
    const grandTotalKes = netMerchandiseTotal + deliveryFeeKes;

    const currentIdx = DISCOUNT_TIERS.findIndex((t) => t.id === activeTier.id);
    const nextTier = currentIdx >= 0 && currentIdx < DISCOUNT_TIERS.length - 1 ? DISCOUNT_TIERS[currentIdx + 1] : null;
    const traysToNextTier = nextTier ? Math.max(0, nextTier.minTrays - equivalentTrays) : 0;

    return {
      selectedLines,
      grossSubtotal,
      equivalentTrays,
      supplyUnits,
      activeTier,
      discountKes,
      netMerchandiseTotal,
      freeDeliveryApplied,
      areaObj,
      deliveryFeeKes,
      grandTotalKes,
      nextTier,
      traysToNextTier,
    };
  }, [skuList, quantities, deliveryAreas, selectedArea]);

  const formattedQuoteText = useMemo(() => {
    if (calculation.selectedLines.length === 0) return '';
    const itemRows = calculation.selectedLines.map(
      (line, i) =>
        `${i + 1}. ${line.quantity} × ${line.name} (@ KES ${line.unitPriceKes.toLocaleString()}) = KES ${line.lineTotalKes.toLocaleString()}`
    );
    return [
      'Hello Lymbo Ventures Mombasa, please process this Wholesale Bulk Order Quote:',
      ...(organizationName.trim() ? [`Institution / Buyer: ${organizationName.trim()}`] : []),
      ...(lpoReference.trim() ? [`LPO / Reference: ${lpoReference.trim()}`] : []),
      '',
      ...itemRows,
      '',
      `Total Egg Volume: ${calculation.equivalentTrays} trays (${calculation.equivalentTrays * 30} eggs)`,
      `Gross Merchandise Subtotal: KES ${calculation.grossSubtotal.toLocaleString()}`,
      `Volume Discount (${calculation.activeTier.label}): -KES ${calculation.discountKes.toLocaleString()}`,
      `Net Merchandise Total: KES ${calculation.netMerchandiseTotal.toLocaleString()}`,
      `Mombasa Delivery (${calculation.areaObj.area} · ${calculation.areaObj.etaHours}): ${
        calculation.freeDeliveryApplied
          ? 'FREE (Tier 3 Bulk Waiver)'
          : `KES ${calculation.deliveryFeeKes.toLocaleString()}`
      }`,
      `Final Bulk Order Total: KES ${calculation.grandTotalKes.toLocaleString()}`,
    ].join('\n');
  }, [calculation, organizationName, lpoReference]);

  const whatsappBulkHref = useMemo(() => {
    if (!formattedQuoteText) return '#';
    return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(formattedQuoteText)}`;
  }, [whatsappNumber, formattedQuoteText]);

  const handleCopyQuote = async () => {
    if (!formattedQuoteText) return;
    try {
      await navigator.clipboard.writeText(formattedQuoteText);
      setCopiedQuote(true);
      window.setTimeout(() => setCopiedQuote(false), 2500);
    } catch {
      // Clipboard blocked in some embedded contexts
    }
  };

  const handleApplyToOrderSummary = () => {
    if (calculation.selectedLines.length === 0) return;
    const summaryPayload: OrderSummaryCartItem[] = calculation.selectedLines.map((line) => ({
      id: line.id,
      name: line.name,
      categoryLabel: line.categoryLabel,
      unitLabel: line.unitLabel,
      unitPriceKes: line.unitPriceKes,
      quantity: line.quantity,
    }));
    onAddBulkItemsToSummary(summaryPayload, {
      tierLabel: calculation.activeTier.label,
      discountPct: calculation.activeTier.pct,
      discountKes: calculation.discountKes,
      freeDeliveryApplied: calculation.freeDeliveryApplied,
      equivalentTrays: calculation.equivalentTrays,
    });
    onClose();
  };

  if (!isOpen) return null;

  const eggSkus = skuList.filter((s) => s.group === 'eggs');
  const supplySkus = skuList.filter((s) => s.group === 'supplies');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-[2px] p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wholesale-calculator-title"
      data-testid="wholesale-calculator-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-stone-200 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-stone-200 flex items-start justify-between gap-4 bg-[#FAFAF6] shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
              <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Institutional &amp; Bulk LPO Pricing</span>
            </div>
            <h2
              id="wholesale-calculator-title"
              className="font-display text-xl sm:text-2xl font-bold text-stone-900"
            >
              Wholesale Volume Calculator
            </h2>
            <p className="text-xs text-stone-600">
              Enter egg tray and carrier supply quantities to calculate automatic Mombasa volume discounts up to 12% off plus free fleet delivery.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close Wholesale Calculator"
            data-testid="wholesale-calculator-close"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-stone-300 text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Split: Inputs Left + Live Discounted Summary Right */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Presets + SKU Quantity Inputs */}
          <div className="lg:col-span-7 space-y-5">
            {/* Quick Institutional Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-stone-500 mr-1">Quick Load:</span>
              <button
                type="button"
                data-testid="wholesale-preset-hotel"
                onClick={() => applyPreset('hotel')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:border-[#145A32] bg-white text-stone-800 whitespace-nowrap shrink-0 transition-colors"
              >
                Hotel Weekly (35 Trays + Pulp)
              </button>
              <button
                type="button"
                data-testid="wholesale-preset-school"
                onClick={() => applyPreset('school')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:border-[#145A32] bg-white text-stone-800 whitespace-nowrap shrink-0 transition-colors"
              >
                Boarding School (84 Trays)
              </button>
              <button
                type="button"
                data-testid="wholesale-preset-distributor"
                onClick={() => applyPreset('distributor')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300 hover:border-[#145A32] bg-white text-stone-800 whitespace-nowrap shrink-0 transition-colors"
              >
                Distributor Van (170 Trays)
              </button>
              <button
                type="button"
                onClick={() => applyPreset('clear')}
                className="px-2.5 py-1.5 text-xs font-semibold text-stone-500 hover:text-rose-700 whitespace-nowrap shrink-0 transition-colors"
              >
                Clear
              </button>
            </div>

            {/* Volume Tier Legend */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DISCOUNT_TIERS.map((tier) => {
                const isActiveTier = calculation.activeTier.id === tier.id;
                return (
                  <div
                    key={tier.id}
                    className={`p-2.5 rounded-xl border text-xs transition-colors ${
                      isActiveTier
                        ? 'border-[#145A32] bg-emerald-50/80 text-[#145A32]'
                        : 'border-stone-200 bg-[#FAFAF6] text-stone-600'
                    }`}
                  >
                    <div className="font-mono font-bold tabular-nums">{tier.pct}% OFF</div>
                    <div className="font-semibold text-[11px] truncate mt-0.5">{tier.label.replace(/ \(.*\)/, '')}</div>
                    <div className="text-[10px] opacity-80 mt-0.5 leading-tight">{tier.perks}</div>
                  </div>
                );
              })}
            </div>

            {/* Egg Trays Section */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                1. Egg Grades &amp; Fleet Crates
              </div>
              <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl overflow-hidden bg-white">
                {eggSkus.map((sku) => {
                  const qty = quantities[sku.id] ?? 0;
                  return (
                    <div
                      key={sku.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-stone-900">{sku.name}</div>
                        <div className="text-xs text-stone-500 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-[#145A32] tabular-nums">
                            KES {sku.unitPriceKes.toLocaleString()}
                          </span>
                          <span>{sku.unitLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{sku.helperNote}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-stone-300 rounded-lg bg-[#FAFAF6]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${sku.name}`}
                            onClick={() => setSkuQty(sku.id, qty - 1)}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-200/70 rounded-l-lg"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={5000}
                            aria-label={`Quantity for ${sku.name}`}
                            data-testid={`wholesale-qty-${sku.id}`}
                            value={qty}
                            onChange={(e) => setSkuQty(sku.id, parseInt(e.target.value || '0', 10))}
                            className="w-16 text-center font-mono text-sm font-bold text-stone-900 tabular-nums bg-white py-1.5 border-x border-stone-200 focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${sku.name}`}
                            onClick={() => setSkuQty(sku.id, qty + 1)}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-200/70 rounded-r-lg"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Supplies Section */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                2. Empty Carrier Trays &amp; Packaging Supplies
              </div>
              <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl overflow-hidden bg-white">
                {supplySkus.map((sku) => {
                  const qty = quantities[sku.id] ?? 0;
                  return (
                    <div
                      key={sku.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-semibold text-stone-900">{sku.name}</div>
                        <div className="text-xs text-stone-500 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-[#145A32] tabular-nums">
                            KES {sku.unitPriceKes.toLocaleString()}
                          </span>
                          <span>{sku.unitLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{sku.helperNote}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="inline-flex items-center border border-stone-300 rounded-lg bg-[#FAFAF6]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${sku.name}`}
                            onClick={() => setSkuQty(sku.id, qty - 1)}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-200/70 rounded-l-lg"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={5000}
                            aria-label={`Quantity for ${sku.name}`}
                            data-testid={`wholesale-qty-${sku.id}`}
                            value={qty}
                            onChange={(e) => setSkuQty(sku.id, parseInt(e.target.value || '0', 10))}
                            className="w-16 text-center font-mono text-sm font-bold text-stone-900 tabular-nums bg-white py-1.5 border-x border-stone-200 focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${sku.name}`}
                            onClick={() => setSkuQty(sku.id, qty + 1)}
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-200/70 rounded-r-lg"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Live Bulk Order Summary & Applied Volume Discounts */}
          <div className="lg:col-span-5 bg-[#FAFAF6] border border-stone-200 rounded-2xl p-5 space-y-4 lg:sticky lg:top-0">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-200">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-[#145A32]" aria-hidden="true" />
                <h3 className="font-display text-base font-bold text-stone-900">
                  Bulk Order Summary
                </h3>
              </div>
              <span
                data-testid="wholesale-active-tier-label"
                className="font-mono text-xs font-bold text-[#145A32] tabular-nums"
              >
                {calculation.activeTier.label}
              </span>
            </div>

            {calculation.nextTier && calculation.traysToNextTier > 0 && calculation.selectedLines.length > 0 && (
              <div className="px-3.5 py-2.5 bg-white border border-stone-200 rounded-xl text-xs text-stone-700">
                Add <strong className="font-mono text-[#145A32]">{calculation.traysToNextTier}</strong> more egg trays to unlock{' '}
                <strong>{calculation.nextTier.label}</strong>.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 text-xs">
              <div>
                <label htmlFor="wholesale-org-input" className="block font-semibold text-stone-700 mb-1">
                  School / Hotel / Supermarket (Optional)
                </label>
                <input
                  id="wholesale-org-input"
                  type="text"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="e.g. Coastal Pearl Hotel"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="wholesale-zone-select" className="block font-semibold text-stone-700 mb-1">
                    Mombasa Zone
                  </label>
                  <select
                    id="wholesale-zone-select"
                    value={selectedArea}
                    onChange={(e) => onSelectArea(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                  >
                    {deliveryAreas.map((z) => (
                      <option key={z.area} value={z.area}>
                        {z.area} (KES {z.fee})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="wholesale-lpo-input" className="block font-semibold text-stone-700 mb-1">
                    LPO Ref (Optional)
                  </label>
                  <input
                    id="wholesale-lpo-input"
                    type="text"
                    value={lpoReference}
                    onChange={(e) => setLpoReference(e.target.value)}
                    placeholder="LPO-2026-..."
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                  />
                </div>
              </div>
            </div>

            {calculation.selectedLines.length === 0 ? (
              <div className="p-6 bg-white border border-stone-200 rounded-xl text-center text-xs text-stone-500">
                Adjust egg tray or carrier supply quantities above to generate your bulk order summary with volume discounts.
              </div>
            ) : (
              <>
                <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100 text-xs max-h-48 overflow-y-auto">
                  {calculation.selectedLines.map((line) => (
                    <div
                      key={line.id}
                      data-testid={`wholesale-summary-line-${line.id}`}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-stone-900 truncate">{line.name}</div>
                        <div className="font-mono text-[11px] text-stone-500 tabular-nums">
                          {line.quantity} × KES {line.unitPriceKes.toLocaleString()}
                        </div>
                      </div>
                      <div className="font-mono font-bold text-stone-900 tabular-nums shrink-0">
                        KES {line.lineTotalKes.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Discount & Total Math */}
                <div className="space-y-2 pt-2 border-t border-stone-200 text-xs">
                  <div className="flex items-center justify-between text-stone-600">
                    <span>Volume Scale</span>
                    <span className="font-mono font-semibold text-stone-900 tabular-nums">
                      {calculation.equivalentTrays} trays · {calculation.supplyUnits} supply packs
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-stone-600">
                    <span>Gross Subtotal</span>
                    <span
                      data-testid="wholesale-gross-subtotal"
                      className="font-mono font-semibold text-stone-900 tabular-nums"
                    >
                      KES {calculation.grossSubtotal.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#145A32] font-semibold">
                    <span>Volume Discount ({calculation.activeTier.pct}%)</span>
                    <span
                      data-testid="wholesale-discount-amount"
                      className="font-mono font-bold tabular-nums"
                    >
                      -KES {calculation.discountKes.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-stone-600">
                    <span className="inline-flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5 text-[#145A32]" aria-hidden="true" />
                      <span>Delivery ({calculation.areaObj.area})</span>
                    </span>
                    <span
                      data-testid="wholesale-delivery-fee"
                      className="font-mono font-semibold text-stone-900 tabular-nums"
                    >
                      {calculation.freeDeliveryApplied
                        ? 'FREE (Waived)'
                        : `KES ${calculation.deliveryFeeKes.toLocaleString()}`}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-stone-300 flex items-baseline justify-between">
                    <span className="text-sm font-bold text-stone-900">Net Bulk Total</span>
                    <span
                      data-testid="wholesale-net-total"
                      className="font-mono text-2xl font-bold text-[#145A32] tabular-nums"
                    >
                      KES {calculation.grandTotalKes.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Primary Actions */}
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    data-testid="wholesale-apply-to-summary-button"
                    onClick={handleApplyToOrderSummary}
                    className="w-full min-h-[42px] px-4 py-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <ShoppingBag className="w-4 h-4 text-[#F5B700] shrink-0" aria-hidden="true" />
                    <span>Add Bulk Order to Summary Drawer</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={whatsappBulkHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="wholesale-whatsapp-quote-link"
                      className="min-h-[40px] px-3 py-2 bg-white border border-stone-300 hover:border-[#145A32] text-stone-900 text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#145A32] shrink-0" aria-hidden="true" />
                      <span>WhatsApp LPO</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleCopyQuote()}
                      className="min-h-[40px] px-3 py-2 bg-white border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedQuote ? (
                        <Check className="w-3.5 h-3.5 text-[#145A32] shrink-0" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{copiedQuote ? 'Quote Copied' : 'Copy Quote'}</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-center text-stone-500">
                    Instant Mombasa institutional desk · WhatsApp {whatsappDisplay}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
