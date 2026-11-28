import React, { useState, useMemo } from 'react';
import {
  ShoppingBag,
  Package,
  Plus,
  Minus,
  Search,
  Bell,
  BellRing,
  Calculator,
  Check,
  CheckCircle2,
  AlertTriangle,
  Scale,
  XCircle,
} from 'lucide-react';
import retailEggsImg from '../../assets/images/fresh_egg_trays_mombasa_1792259392211.jpg';
import inspectedEggsImg from '../../assets/images/egg_quality_inspection_1792259393279.jpg';
import dispatchCratesImg from '../../assets/images/egg_crates_dispatch_1792259392528.jpg';
import kienyejiEggsImg from '../../assets/images/product_kienyeji_eggs_1795303353281.jpg';
import pulpTraysImg from '../../assets/images/product_pulp_trays_1795303352037.jpg';
import plasticTraysImg from '../../assets/images/product_plastic_trays_1795303953710.jpg';
import eggCartonsImg from '../../assets/images/product_egg_cartons_1795303352689.jpg';
import { apiFetch } from '../../utils/lymboApi';
import type { OrderSummaryCartItem } from './OrderSummaryDrawer';
import { CompareGradesModal, type EggGradeComparisonItem } from './CompareGradesModal';

export type CatalogCategory = 'all' | 'eggs' | 'supplies' | 'wholesale';
export type StockHealthLevel = 'green' | 'orange' | 'red';

export interface CatalogCardItem {
  id: string;
  categories: Exclude<CatalogCategory, 'all'>[];
  categoryLabel: string;
  grade: string;
  name: string;
  unitLabel: string;
  priceKes: number;
  stockCount: number;
  stockCapacity: number;
  lowStockThreshold: number;
  stockUnitWord: string;
  availability: string;
  spec: string;
  imageUrl: string;
  imageAlt: string;
  actionKind: 'order_retail' | 'order_institution' | 'order_crate' | 'supply_inquiry';
  defaultQty: number;
  notePreset?: string;
}

export interface ProductCatalogSectionProps {
  retailPrice: number;
  institutionPrice: number;
  skuPrices?: Record<string, number>;
  stockTrays?: number;
  skuStock?: Record<string, number>;
  defaultAlertContact?: string;
  searchQuery?: string;
  onClearSearch?: () => void;
  summaryItems: OrderSummaryCartItem[];
  onAddSummaryItem: (item: Omit<OrderSummaryCartItem, 'quantity'>) => void;
  onUpdateSummaryQuantity: (id: string, nextQuantity: number) => void;
  onOpenSummaryDrawer: () => void;
  onSelectEggOrder: (params: {
    customerType: 'retail' | 'institution';
    quantity: number;
    note?: string;
  }) => void;
  onInquireSupplyItem: (itemName: string, priceKes: number) => void;
  pushAlertsActive?: boolean;
  pushAlertsCount?: number;
  onOpenPushAlerts?: (preselectGradeId?: string) => void;
  onOpenWholesaleCalculator?: () => void;
}

function resolveStockLevel(count: number, lowThreshold: number): StockHealthLevel {
  if (count <= 0) return 'red';
  if (count <= lowThreshold) return 'orange';
  return 'green';
}

export const ProductCatalogSection: React.FC<ProductCatalogSectionProps> = ({
  retailPrice,
  institutionPrice,
  skuPrices,
  stockTrays = 224,
  skuStock,
  defaultAlertContact = '',
  searchQuery = '',
  onClearSearch,
  summaryItems,
  onAddSummaryItem,
  onUpdateSummaryQuantity,
  onOpenSummaryDrawer,
  onSelectEggOrder,
  onInquireSupplyItem,
  pushAlertsActive = false,
  pushAlertsCount = 0,
  onOpenPushAlerts,
  onOpenWholesaleCalculator,
}) => {
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [openAlertProductId, setOpenAlertProductId] = useState<string | null>(null);
  const [alertContactById, setAlertContactById] = useState<Record<string, string>>({});
  const [submittingAlertId, setSubmittingAlertId] = useState<string | null>(null);
  const [alertErrorById, setAlertErrorById] = useState<Record<string, string>>({});
  const [subscribedAlerts, setSubscribedAlerts] = useState<
    Record<string, { channel: string; contact: string }>
  >({});
  const [compareSelectedIds, setCompareSelectedIds] = useState<string[]>([
    'grade-a-retail-tray',
    'jumbo-lpo-tray',
  ]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [compareLimitNotice, setCompareLimitNotice] = useState<string | null>(null);

  const items: CatalogCardItem[] = useMemo(() => {
    const primaryTrays = Math.max(0, Number(skuStock?.['grade-a-retail-tray'] ?? stockTrays));
    const lpoTrays = Math.max(0, Number(skuStock?.['jumbo-lpo-tray'] ?? Math.max(0, primaryTrays - 40)));
    const kienyejiTrays = Math.max(
      0,
      Number(skuStock?.['kienyeji-free-range'] ?? Math.min(18, Math.floor(primaryTrays / 12)))
    );
    const bulkCrates = Math.max(
      0,
      Number(skuStock?.['bulk-12-tray-crate'] ?? Math.floor(primaryTrays / 12))
    );
    const plasticBundles = Math.max(0, Number(skuStock?.['plastic-empty-trays-60'] ?? 42));
    const pulpBundles = Math.max(0, Number(skuStock?.['pulp-carrier-trays'] ?? 8));
    const cartonPacks = Math.max(0, Number(skuStock?.['corrugated-egg-cartons'] ?? 0));

    const retailSkuPrice = skuPrices?.['grade-a-retail-tray'] ?? retailPrice;
    const institutionSkuPrice = skuPrices?.['jumbo-lpo-tray'] ?? institutionPrice;
    const kienyejiSkuPrice = skuPrices?.['kienyeji-free-range'] ?? Math.round(retailPrice * 1.4);
    const bulkCrateSkuPrice = skuPrices?.['bulk-12-tray-crate'] ?? retailPrice * 12;
    const plasticBundleSkuPrice = skuPrices?.['plastic-empty-trays-60'] ?? 6000;
    const pulpBundleSkuPrice = skuPrices?.['pulp-carrier-trays'] ?? 3000;
    const cartonsSkuPrice = skuPrices?.['corrugated-egg-cartons'] ?? 1850;

    const plasticPerTray = Math.round((plasticBundleSkuPrice / 60) * 100) / 100;
    const pulpPerTray = Math.round((pulpBundleSkuPrice / 60) * 100) / 100;

    return [
      {
        id: 'grade-a-retail-tray',
        categories: ['eggs'],
        categoryLabel: 'Grade A · Retail Eggs',
        grade: 'Grade A Standard 30-Egg Retail',
        name: 'Grade A Farm Egg Tray (30 Eggs)',
        unitLabel: 'per tray',
        priceKes: retailSkuPrice,
        stockCount: primaryTrays,
        stockCapacity: 300,
        lowStockThreshold: 40,
        stockUnitWord: 'trays',
        availability: `${primaryTrays} trays in cold room`,
        spec: 'Standard 55–62g coastal table eggs candled daily for yolk firmness and intact shells.',
        imageUrl: retailEggsImg,
        imageAlt: 'Grade A farm fresh 30-egg tray ready for Mombasa retail delivery',
        actionKind: 'order_retail',
        defaultQty: 2,
      },
      {
        id: 'jumbo-lpo-tray',
        categories: ['eggs', 'wholesale'],
        categoryLabel: 'LPO · Institutional Grade',
        grade: 'Grade A Extra-Large Institutional LPO',
        name: 'Extra-Large Hotel & School Tray (30s)',
        unitLabel: 'per tray',
        priceKes: institutionSkuPrice,
        stockCount: lpoTrays,
        stockCapacity: 250,
        lowStockThreshold: 40,
        stockUnitWord: 'trays',
        availability: 'Signed LPO & Tax Invoice',
        spec: 'Uniform 63g+ extra-large eggs graded for coastal hotels, bakeries, and boarding kitchens.',
        imageUrl: inspectedEggsImg,
        imageAlt: 'Candled extra-large institutional Grade A eggs undergoing quality inspection',
        actionKind: 'order_institution',
        defaultQty: 20,
      },
      {
        id: 'kienyeji-free-range',
        categories: ['eggs'],
        categoryLabel: 'Free-Range · Indigenous',
        grade: 'Kienyeji Grade Free-Range Indigenous',
        name: 'Kienyeji Free-Range Egg Tray (30s)',
        unitLabel: 'per tray',
        priceKes: kienyejiSkuPrice,
        stockCount: kienyejiTrays,
        stockCapacity: 60,
        lowStockThreshold: 20,
        stockUnitWord: 'trays',
        availability: 'Morning Batch',
        spec: 'Deep golden-yolk indigenous kienyeji eggs sourced from smallholders in Kilifi & Kwale.',
        imageUrl: kienyejiEggsImg,
        imageAlt: 'Speckled brown and cream kienyeji free-range eggs in a 30-egg pulp tray',
        actionKind: 'order_retail',
        defaultQty: 2,
        notePreset: 'Request Kienyeji free-range tray batch allocation',
      },
      {
        id: 'bulk-12-tray-crate',
        categories: ['eggs', 'wholesale'],
        categoryLabel: 'Wholesale · Bulk Crate',
        grade: 'Grade A Wholesale 12-Tray Crate',
        name: '12-Tray Cushioned Fleet Pack (360 Eggs)',
        unitLabel: 'per crate pack',
        priceKes: bulkCrateSkuPrice,
        stockCount: bulkCrates,
        stockCapacity: 40,
        lowStockThreshold: 20,
        stockUnitWord: 'crates',
        availability: 'Same-Day Van Dispatch',
        spec: 'Twelve stacked 30-egg trays packed in rigid shock-absorbing fleet crates for supermarkets.',
        imageUrl: dispatchCratesImg,
        imageAlt: 'Twelve-tray commercial egg fleet crate packed for Mombasa county delivery',
        actionKind: 'order_crate',
        defaultQty: 12,
        notePreset: 'Pack as sealed 12-tray cushioned wholesale crate',
      },
      {
        id: 'plastic-empty-trays-60',
        categories: ['supplies', 'wholesale'],
        categoryLabel: 'Supplies · Reusable Plastic',
        grade: `Empty Plastic Carrier Tray Grade · KES ${plasticPerTray}/tray`,
        name: 'Plastic Empty 30-Egg Trays (Bundle of 60)',
        unitLabel: `per 60-tray bundle (KES ${plasticPerTray}/tray)`,
        priceKes: plasticBundleSkuPrice,
        stockCount: plasticBundles,
        stockCapacity: 60,
        lowStockThreshold: 12,
        stockUnitWord: 'bundles',
        availability: 'Bundle of 60 Trays',
        spec: `60 heavy-duty washable plastic 30-egg carrier trays at KES ${plasticPerTray} per tray (KES ${plasticBundleSkuPrice.toLocaleString()} per bundle).`,
        imageUrl: plasticTraysImg,
        imageAlt: 'Strapped bundle of 60 reusable plastic 30-egg empty carrier trays',
        actionKind: 'supply_inquiry',
        defaultQty: 1,
      },
      {
        id: 'pulp-carrier-trays',
        categories: ['supplies', 'wholesale'],
        categoryLabel: 'Supplies · Molded Pulp',
        grade: `Molded Pulp 30-Egg Tray · KES ${pulpPerTray}/tray`,
        name: 'Molded Pulp 30-Egg Carrier Trays (Bundle of 60)',
        unitLabel: `per 60-tray bundle (KES ${pulpPerTray}/tray)`,
        priceKes: pulpBundleSkuPrice,
        stockCount: pulpBundles,
        stockCapacity: 50,
        lowStockThreshold: 12,
        stockUnitWord: 'bundles',
        availability: 'Bundle of 60 Trays',
        spec: `60 molded fiber 30-cell empty carrier trays at KES ${pulpPerTray} shillings each (KES ${pulpBundleSkuPrice.toLocaleString()} per bundle).`,
        imageUrl: pulpTraysImg,
        imageAlt: 'Strapped wholesale bundle of 60 molded pulp 30-egg carrier trays',
        actionKind: 'supply_inquiry',
        defaultQty: 1,
      },
      {
        id: 'corrugated-egg-cartons',
        categories: ['supplies', 'wholesale'],
        categoryLabel: 'Supplies · Transit Cartons',
        grade: 'Wholesale Corrugated Box Supply',
        name: 'Double-Wall Egg Transit Cartons (10s)',
        unitLabel: 'per 10-pack',
        priceKes: cartonsSkuPrice,
        stockCount: cartonPacks,
        stockCapacity: 30,
        lowStockThreshold: 8,
        stockUnitWord: 'packs',
        availability: 'Restocking Batch',
        spec: 'Ventilated corrugated outer transit boxes holding up to 12 stacked trays per carton.',
        imageUrl: eggCartonsImg,
        imageAlt: 'Heavy-duty double-wall corrugated egg transit cartons for distribution',
        actionKind: 'supply_inquiry',
        defaultQty: 1,
      },
    ];
  }, [retailPrice, institutionPrice, skuPrices, stockTrays, skuStock]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const categoryCounts = useMemo(
    () => ({
      all: items.length,
      eggs: items.filter((it) => it.categories.includes('eggs')).length,
      supplies: items.filter((it) => it.categories.includes('supplies')).length,
      wholesale: items.filter((it) => it.categories.includes('wholesale')).length,
    }),
    [items]
  );

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      const matchesCategory = category === 'all' || item.categories.includes(category);
      if (!matchesCategory) return false;
      if (!normalizedQuery) return true;
      const haystack = `${item.name} ${item.grade} ${item.categoryLabel} ${item.spec}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [items, category, normalizedQuery]);

  const summaryQtyById = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of summaryItems) {
      map[row.id] = row.quantity;
    }
    return map;
  }, [summaryItems]);

  const totalSummaryCount = useMemo(
    () => summaryItems.reduce((sum, row) => sum + row.quantity, 0),
    [summaryItems]
  );

  const totalSummarySubtotal = useMemo(
    () => summaryItems.reduce((sum, row) => sum + row.unitPriceKes * row.quantity, 0),
    [summaryItems]
  );

  const eggComparisonGrades: EggGradeComparisonItem[] = useMemo(() => {
    const metaById: Record<
      string,
      Pick<
        EggGradeComparisonItem,
        'shortLabel' | 'yolkColor' | 'yolkSwatchHex' | 'eggSize' | 'shelfLife' | 'shellSpec' | 'bestFor'
      >
    > = {
      'grade-a-retail-tray': {
        shortLabel: 'Grade A Retail (30s)',
        yolkColor: 'Rich Golden Yellow (Roche 9–10)',
        yolkSwatchHex: '#F59E0B',
        eggSize: 'Medium–Large (55–62g / egg)',
        shelfLife: '21 days shaded pantry · 35 days chilled',
        shellSpec: 'Clean candled brown shells, thick firm albumen',
        bestFor: 'Mombasa households, daily breakfast & baking',
      },
      'jumbo-lpo-tray': {
        shortLabel: 'Extra-Large LPO (30s)',
        yolkColor: 'Bright Firm Gold (Roche 10–11)',
        yolkSwatchHex: '#EA8C00',
        eggSize: 'Extra-Large Jumbo (63–72g / egg)',
        shelfLife: '24 days cold-room · 38 days chilled',
        shellSpec: 'Uniform heavy shells sorted for zero breakage',
        bestFor: 'Coastal hotels, pastry kitchens & boarding schools',
      },
      'kienyeji-free-range': {
        shortLabel: 'Kienyeji Free-Range (30s)',
        yolkColor: 'Deep Amber-Orange (Roche 12–13)',
        yolkSwatchHex: '#D97706',
        eggSize: 'Indigenous Natural (48–56g / egg)',
        shelfLife: '28 days natural shell · 40 days chilled',
        shellSpec: 'Dense speckled indigenous shells, rich omega profile',
        bestFor: 'Wellness buyers, traditional dishes & rich pastries',
      },
      'bulk-12-tray-crate': {
        shortLabel: '12-Tray Fleet Crate (360s)',
        yolkColor: 'Consistent Golden (Roche 9–10)',
        yolkSwatchHex: '#F59E0B',
        eggSize: 'Grade A Commercial (55–62g × 360 eggs)',
        shelfLife: '21 days ventilated crate · 35 days chilled',
        shellSpec: 'Packed in rigid shock-absorbing multi-tray fleet crates',
        bestFor: 'Supermarkets, wholesale depots & event caterers',
      },
    };

    return items
      .filter((it) => it.categories.includes('eggs') && metaById[it.id])
      .map((it) => {
        const meta = metaById[it.id];
        return {
          id: it.id,
          name: it.name,
          shortLabel: meta.shortLabel,
          categoryLabel: it.categoryLabel,
          priceKes: it.priceKes,
          unitLabel: it.unitLabel,
          imageUrl: it.imageUrl,
          imageAlt: it.imageAlt,
          yolkColor: meta.yolkColor,
          yolkSwatchHex: meta.yolkSwatchHex,
          eggSize: meta.eggSize,
          shelfLife: meta.shelfLife,
          shellSpec: meta.shellSpec,
          bestFor: meta.bestFor,
          stockCount: it.stockCount,
          lowStockThreshold: it.lowStockThreshold,
          stockUnitWord: it.stockUnitWord,
          actionKind:
            it.actionKind === 'order_institution'
              ? 'order_institution'
              : it.actionKind === 'order_crate'
              ? 'order_crate'
              : 'order_retail',
          defaultQty: it.defaultQty,
          notePreset: it.notePreset,
        };
      });
  }, [items]);

  const handleToggleCompareGrade = (gradeId: string) => {
    setCompareLimitNotice(null);
    setCompareSelectedIds((prev) => {
      if (prev.includes(gradeId)) {
        return prev.filter((id) => id !== gradeId);
      }
      if (prev.length >= 3) {
        setCompareLimitNotice('You can compare up to 3 egg grades at once. Open Compare Grades to swap.');
        return prev;
      }
      return [...prev, gradeId];
    });
  };

  const handleDirectAction = (item: CatalogCardItem) => {
    if (item.actionKind === 'order_institution') {
      onSelectEggOrder({
        customerType: 'institution',
        quantity: item.defaultQty,
        note: item.notePreset,
      });
      return;
    }
    if (item.actionKind === 'order_retail' || item.actionKind === 'order_crate') {
      onSelectEggOrder({
        customerType: 'retail',
        quantity: item.defaultQty,
        note: item.notePreset,
      });
      return;
    }
    onInquireSupplyItem(item.name, item.priceKes);
  };

  const handleOpenAlert = (itemId: string) => {
    setAlertErrorById((prev) => ({ ...prev, [itemId]: '' }));
    setOpenAlertProductId((prev) => (prev === itemId ? null : itemId));
    setAlertContactById((prev) => {
      if (prev[itemId] !== undefined) return prev;
      return { ...prev, [itemId]: defaultAlertContact || '' };
    });
  };

  const handleStockAlertSubmit = async (e: React.FormEvent, item: CatalogCardItem) => {
    e.preventDefault();
    const contactValue = (alertContactById[item.id] ?? defaultAlertContact ?? '').trim();
    if (!contactValue) {
      setAlertErrorById((prev) => ({
        ...prev,
        [item.id]: 'Enter your WhatsApp phone (+254...) or email address.',
      }));
      return;
    }
    setSubmittingAlertId(item.id);
    setAlertErrorById((prev) => ({ ...prev, [item.id]: '' }));
    try {
      const res = await apiFetch<{
        subscribed: boolean;
        channel: string;
        contact: string;
      }>('/api/public/stock-alerts', {
        method: 'POST',
        body: JSON.stringify({
          product_id: item.id,
          product_name: item.name,
          contact: contactValue,
        }),
      });
      setSubscribedAlerts((prev) => ({
        ...prev,
        [item.id]: { channel: res.channel, contact: res.contact },
      }));
      setOpenAlertProductId(null);
    } catch (err: any) {
      setAlertErrorById((prev) => ({
        ...prev,
        [item.id]: err?.message || 'Unable to save stock alert subscription',
      }));
    } finally {
      setSubmittingAlertId(null);
    }
  };

  return (
    <section
      id="product-catalog"
      aria-label="Product Catalog"
      className="space-y-6"
    >
      {/* Section Header, Category Filter & Order Summary Drawer Trigger */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-stone-200 pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>Mombasa Wholesale &amp; Retail Pricelist</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 text-balance">
            Product Catalog &amp; Egg Grades
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Check live cold-room availability on every item, subscribe for instant restock alerts, or add products to your Order Summary.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
          <div
            role="tablist"
            aria-label="Filter product catalog by category"
            data-testid="catalog-category-filter"
            className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg"
          >
            {(
              [
                { id: 'all', label: `All (${categoryCounts.all})` },
                { id: 'eggs', label: `Eggs (${categoryCounts.eggs})` },
                { id: 'supplies', label: `Supplies (${categoryCounts.supplies})` },
                { id: 'wholesale', label: `Wholesale (${categoryCounts.wholesale})` },
              ] as const
            ).map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`category-tab-${tab.id}`}
                  onClick={() => setCategory(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                    active
                      ? 'bg-white text-[#145A32] shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {onOpenPushAlerts && (
            <button
              type="button"
              onClick={() => onOpenPushAlerts()}
              data-testid="catalog-open-push-alerts-button"
              className={`min-h-[42px] px-4 py-2 border text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                pushAlertsActive
                  ? 'bg-emerald-50 border-[#145A32] text-[#145A32]'
                  : 'bg-white hover:bg-stone-50 border-stone-300 hover:border-[#145A32] text-stone-800'
              }`}
            >
              <BellRing className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
              <span>
                {pushAlertsActive
                  ? `Push Alerts Live (${pushAlertsCount})`
                  : 'Browser Push Alerts'}
              </span>
            </button>
          )}

          {onOpenWholesaleCalculator && (
            <button
              type="button"
              onClick={onOpenWholesaleCalculator}
              data-testid="catalog-wholesale-calculator-button"
              className="min-h-[42px] px-4 py-2 bg-white hover:bg-stone-50 border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
            >
              <Calculator className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
              <span>Wholesale Calculator</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCompareLimitNotice(null);
              setIsCompareModalOpen(true);
            }}
            data-testid="catalog-compare-grades-button"
            className="min-h-[42px] px-4 py-2 bg-white hover:bg-stone-50 border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
          >
            <Scale className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
            <span>Compare Grades ({compareSelectedIds.length}/3)</span>
          </button>

          <button
            type="button"
            onClick={onOpenSummaryDrawer}
            data-testid="catalog-open-summary-button"
            className="min-h-[42px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700]"
          >
            <ShoppingBag className="w-4 h-4 text-[#F5B700] shrink-0" aria-hidden="true" />
            <span>
              Order Summary ({totalSummaryCount})
              {totalSummaryCount > 0 ? ` · KES ${totalSummarySubtotal.toLocaleString()}` : ''}
            </span>
          </button>
        </div>
      </div>

      {compareLimitNotice && (
        <div className="px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-medium text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <span>{compareLimitNotice}</span>
          <button
            type="button"
            onClick={() => {
              setCompareLimitNotice(null);
              setIsCompareModalOpen(true);
            }}
            className="font-semibold text-[#145A32] underline whitespace-nowrap"
          >
            Open Compare Grades
          </button>
        </div>
      )}

      {/* Filtered Grid or Empty State */}
      {visibleItems.length === 0 ? (
        <div
          data-testid="catalog-empty-state"
          className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3"
        >
          <Search className="w-7 h-7 text-stone-400 mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-stone-900">
              No catalog products matched
              {searchQuery.trim() ? ` "${searchQuery.trim()}"` : ''}
            </h3>
            <p className="text-xs text-stone-600">
              Try searching for Grade A, Kienyeji, Plastic, Molded Pulp, Cartons, or reset the category filter.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              onClearSearch?.();
            }}
            className="min-h-[40px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Reset Search &amp; Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {visibleItems.map((item) => {
            const isEggOrder = item.actionKind !== 'supply_inquiry';
            const imgFailed = Boolean(failedImages[item.id]);
            const inSummaryQty = summaryQtyById[item.id] ?? 0;

            const stockLevel = resolveStockLevel(item.stockCount, item.lowStockThreshold);
            const stockFillPct =
              item.stockCount <= 0
                ? 100
                : Math.min(100, Math.max(14, Math.round((item.stockCount / item.stockCapacity) * 100)));

            const stockMeta =
              stockLevel === 'red'
                ? {
                    colorName: 'red',
                    textClass: 'text-rose-700',
                    barClass: 'bg-rose-600',
                    label: 'Out of Stock',
                    detail: 'Restocking tomorrow morning',
                    Icon: XCircle,
                  }
                : stockLevel === 'orange'
                ? {
                    colorName: 'orange',
                    textClass: 'text-orange-700',
                    barClass: 'bg-orange-500',
                    label: 'Low Stock',
                    detail: `${item.stockCount} ${item.stockUnitWord} left`,
                    Icon: AlertTriangle,
                  }
                : {
                    colorName: 'green',
                    textClass: 'text-emerald-700',
                    barClass: 'bg-emerald-600',
                    label: 'In Stock',
                    detail: `${item.stockCount} ${item.stockUnitWord} ready`,
                    Icon: CheckCircle2,
                  };

            const StockIcon = stockMeta.Icon;
            const alertOpen = openAlertProductId === item.id;
            const subscribed = subscribedAlerts[item.id];
            const alertError = alertErrorById[item.id];

            return (
              <article
                key={item.id}
                data-testid={`catalog-card-${item.id}`}
                className="group bg-white border border-stone-200 rounded-2xl overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div>
                  {/* Fixed 4:3 Product Media Surface with Zero-Broken-Image Fallback */}
                  <div className="aspect-[4/3] w-full bg-stone-100 overflow-hidden border-b border-stone-100">
                    {imgFailed ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-stone-100 to-stone-200">
                        <Package className="w-8 h-8 text-[#145A32]/70 mb-2" aria-hidden="true" />
                        <span className="text-xs font-semibold text-stone-700">{item.name}</span>
                      </div>
                    ) : (
                      <img
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((prev) => ({ ...prev, [item.id]: true }))}
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    )}
                  </div>

                  {/* Card Copy: Strict Uniform Field Order + Stock Level Indicator */}
                  <div className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="uppercase tracking-wider font-semibold text-stone-500">
                        {item.categoryLabel}
                      </span>
                      <span className="text-stone-500 truncate">{item.availability}</span>
                    </div>

                    <h3 className="font-display text-base font-semibold text-stone-900 leading-snug">
                      {item.name}
                    </h3>

                    <p className="text-xs text-stone-600 leading-relaxed line-clamp-2">
                      {item.spec}
                    </p>

                    {/* Stock Level Indicator (Green / Orange / Red) */}
                    <div
                      data-testid={`stock-level-${item.id}`}
                      data-stock-level={stockMeta.colorName}
                      className="pt-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${stockMeta.textClass}`}>
                          <StockIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Stock Level: {stockMeta.label}</span>
                        </span>
                        <span className="font-mono text-[11px] font-medium text-stone-600 tabular-nums">
                          {stockMeta.detail}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-stone-200 overflow-hidden" aria-hidden="true">
                        <div
                          className={`h-full transition-all duration-300 ${stockMeta.barClass}`}
                          style={{ width: `${stockFillPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Price, Cart Controls & Stock Alert Signup */}
                <div className="px-5 py-4 border-t border-stone-100 space-y-3 bg-[#FAFAF6]/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono tabular-nums">
                      <span className="text-base font-bold text-[#145A32]">
                        KES {item.priceKes.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-stone-500 ml-1">{item.unitLabel}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
                      {item.categories.includes('eggs') && (
                        <button
                          type="button"
                          data-testid={`compare-toggle-${item.id}`}
                          aria-pressed={compareSelectedIds.includes(item.id)}
                          onClick={() => handleToggleCompareGrade(item.id)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                            compareSelectedIds.includes(item.id)
                              ? 'bg-[#145A32] text-white border-[#145A32]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-[#145A32] hover:text-[#145A32]'
                          }`}
                        >
                          {compareSelectedIds.includes(item.id) ? (
                            <Check className="w-3 h-3 text-[#F5B700] shrink-0" aria-hidden="true" />
                          ) : (
                            <Scale className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{compareSelectedIds.includes(item.id) ? 'Compared' : 'Compare'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`stock-alert-toggle-${item.id}`}
                        onClick={() => handleOpenAlert(item.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#145A32] hover:text-[#0E4424] hover:underline whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] rounded"
                      >
                        <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{subscribed ? 'Alert Active' : 'Stock Alert'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDirectAction(item)}
                        className="text-xs font-semibold text-stone-600 hover:text-[#145A32] hover:underline whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] rounded"
                      >
                        {isEggOrder ? 'Single Form' : 'LPO Quote'}
                      </button>
                    </div>
                  </div>

                  {/* Inline Stock Alert Signup Confirmation */}
                  {subscribed && !alertOpen && (
                    <div
                      data-testid={`stock-alert-confirmed-${item.id}`}
                      className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] font-medium text-emerald-950 flex items-center gap-1.5"
                    >
                      <BellRing className="w-3.5 h-3.5 text-[#145A32] shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Alert saved ({subscribed.channel}): {subscribed.contact}
                      </span>
                    </div>
                  )}

                  {/* Inline Stock Alert Form */}
                  {alertOpen && (
                    <form
                      onSubmit={(e) => void handleStockAlertSubmit(e, item)}
                      data-testid={`stock-alert-form-${item.id}`}
                      className="p-3 bg-white border border-stone-200 rounded-xl space-y-2"
                    >
                      <div className="text-[11px] font-semibold text-stone-800">
                        {stockLevel === 'red'
                          ? 'Get notified via WhatsApp or email when restocked:'
                          : 'Subscribe to fresh batch & low-stock alerts:'}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          required
                          aria-label={`Phone or email for ${item.name} stock alert`}
                          data-testid={`stock-alert-input-${item.id}`}
                          value={alertContactById[item.id] ?? defaultAlertContact ?? ''}
                          onChange={(e) =>
                            setAlertContactById((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="+2547... or email"
                          className="flex-1 min-w-0 min-h-[36px] px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                        />
                        <button
                          type="submit"
                          disabled={submittingAlertId === item.id}
                          data-testid={`stock-alert-submit-${item.id}`}
                          className="min-h-[36px] px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          {submittingAlertId === item.id ? 'Saving...' : 'Notify Me'}
                        </button>
                      </div>
                      {alertError && (
                        <div className="text-[11px] font-medium text-rose-700">{alertError}</div>
                      )}
                    </form>
                  )}

                  {stockLevel === 'red' ? (
                    <button
                      type="button"
                      data-testid={`notify-restock-${item.id}`}
                      onClick={() => handleOpenAlert(item.id)}
                      className="w-full min-h-[38px] px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                    >
                      <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{subscribed ? 'Restock Alert Subscribed' : 'Notify Me When Back in Stock'}</span>
                    </button>
                  ) : inSummaryQty > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center border border-stone-300 rounded-lg bg-white">
                        <button
                          type="button"
                          onClick={() => onUpdateSummaryQuantity(item.id, inSummaryQty - 1)}
                          aria-label={`Remove one ${item.name}`}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-100 rounded-l-lg transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-3 text-xs font-mono font-bold text-stone-900 tabular-nums">
                          {inSummaryQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateSummaryQuantity(item.id, inSummaryQty + 1)}
                          aria-label={`Add one more ${item.name}`}
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-100 rounded-r-lg transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={onOpenSummaryDrawer}
                        className="flex-1 min-h-[38px] px-3 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700]"
                      >
                        View Summary
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`add-to-summary-${item.id}`}
                      onClick={() =>
                        onAddSummaryItem({
                          id: item.id,
                          name: item.name,
                          categoryLabel: item.categoryLabel,
                          unitLabel: item.unitLabel,
                          unitPriceKes: item.priceKes,
                        })
                      }
                      className="w-full min-h-[38px] px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700]"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add to Order Summary</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <CompareGradesModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        allEggGrades={eggComparisonGrades}
        selectedIds={compareSelectedIds}
        onToggleGrade={handleToggleCompareGrade}
        onClearSelection={() => {
          setCompareLimitNotice(null);
          setCompareSelectedIds([]);
        }}
        onAddSummaryItem={onAddSummaryItem}
        onOrderDirect={(grade) => {
          onSelectEggOrder({
            customerType: grade.actionKind === 'order_institution' ? 'institution' : 'retail',
            quantity: grade.defaultQty,
            note: grade.notePreset,
          });
        }}
      />
    </section>
  );
};

