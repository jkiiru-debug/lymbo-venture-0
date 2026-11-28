import React, { useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  Calculator,
  MessageCircle,
  Truck,
} from 'lucide-react';

export interface OrderSummaryCartItem {
  id: string;
  name: string;
  categoryLabel: string;
  unitLabel: string;
  unitPriceKes: number;
  quantity: number;
}

export interface DrawerDeliveryArea {
  area: string;
  fee: number;
  etaHours: string;
}

export interface OrderSummaryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: OrderSummaryCartItem[];
  onUpdateQuantity: (id: string, nextQuantity: number) => void;
  onRemoveItem: (id: string) => void;
  onClearItems: () => void;
  deliveryAreas: DrawerDeliveryArea[];
  selectedArea: string;
  onSelectArea: (area: string) => void;
  deliveryFee: number;
  deliveryEta: string;
  customerName: string;
  onChangeCustomerName: (name: string) => void;
  address: string;
  onChangeAddress: (address: string) => void;
  paymentMethod: 'mpesa' | 'cod';
  onChangePaymentMethod: (method: 'mpesa' | 'cod') => void;
  whatsappNumber: string;
  whatsappDisplay: string;
  onBrowseCatalog: () => void;
}

export const OrderSummaryDrawer: React.FC<OrderSummaryDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onClearItems,
  deliveryAreas,
  selectedArea,
  onSelectArea,
  deliveryFee,
  deliveryEta,
  customerName,
  onChangeCustomerName,
  address,
  onChangeAddress,
  paymentMethod,
  onChangePaymentMethod,
  whatsappNumber,
  whatsappDisplay,
  onBrowseCatalog,
}) => {
  // Close cleanly on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const totalUnits = useMemo(
    () => items.reduce((acc, item) => acc + item.quantity, 0),
    [items]
  );

  const itemsSubtotal = useMemo(
    () => items.reduce((acc, item) => acc + item.unitPriceKes * item.quantity, 0),
    [items]
  );

  const trayEquivalentCount = useMemo(
    () =>
      items.reduce((sum, item) => {
        if (item.id === 'bulk-12-tray-crate') return sum + item.quantity * 12;
        if (
          item.id === 'grade-a-retail-tray' ||
          item.id === 'jumbo-lpo-tray' ||
          item.id === 'kienyeji-free-range'
        ) {
          return sum + item.quantity;
        }
        return sum;
      }, 0),
    [items]
  );

  const volumeDiscount = useMemo(() => {
    if (items.length === 0) {
      return { pct: 0, label: 'Standard', discountKes: 0, freeDelivery: false };
    }
    if (trayEquivalentCount >= 120 || itemsSubtotal >= 75000) {
      return {
        pct: 12,
        label: 'Wholesale Distributor (12% OFF)',
        discountKes: Math.round(itemsSubtotal * 0.12),
        freeDelivery: true,
      };
    }
    if (trayEquivalentCount >= 50 || itemsSubtotal >= 35000) {
      return {
        pct: 8,
        label: 'Hotel & School LPO (8% OFF)',
        discountKes: Math.round(itemsSubtotal * 0.08),
        freeDelivery: false,
      };
    }
    if (trayEquivalentCount >= 20 || itemsSubtotal >= 15000) {
      return {
        pct: 5,
        label: 'Bulk Partner (5% OFF)',
        discountKes: Math.round(itemsSubtotal * 0.05),
        freeDelivery: false,
      };
    }
    return { pct: 0, label: 'Standard', discountKes: 0, freeDelivery: false };
  }, [items.length, trayEquivalentCount, itemsSubtotal]);

  const effectiveDeliveryFee = items.length === 0 ? 0 : volumeDiscount.freeDelivery ? 0 : deliveryFee;
  const grandTotal =
    items.length > 0 ? Math.max(0, itemsSubtotal - volumeDiscount.discountKes) + effectiveDeliveryFee : 0;

  const consolidatedWhatsappHref = useMemo(() => {
    if (items.length === 0) return '#';
    const itemLines = items.map(
      (item, idx) =>
        `${idx + 1}. ${item.quantity} × ${item.name} (@ KES ${item.unitPriceKes.toLocaleString()}) = KES ${(
          item.unitPriceKes * item.quantity
        ).toLocaleString()}`
    );

    const message = [
      'Hello Lymbo Ventures, I would like to place a consolidated order:',
      '',
      ...itemLines,
      '',
      `Items Subtotal: KES ${itemsSubtotal.toLocaleString()}`,
      ...(volumeDiscount.pct > 0
        ? [`Volume Discount (${volumeDiscount.label}): -KES ${volumeDiscount.discountKes.toLocaleString()}`]
        : []),
      `Mombasa Delivery (${selectedArea} · ${deliveryEta}): ${
        volumeDiscount.freeDelivery ? 'FREE (Tier 3 Bulk Waiver)' : `KES ${effectiveDeliveryFee.toLocaleString()}`
      }`,
      `Consolidated Total: KES ${grandTotal.toLocaleString()}`,
      `Payment Method: ${paymentMethod === 'cod' ? 'Cash on Delivery' : 'M-Pesa Paybill (unlocked after approval)'}`,
      `Customer: ${customerName.trim() || 'Mombasa Client'}`,
      ...(address.trim() ? [`Landmark / Address: ${address.trim()}`] : []),
    ].join('\n');

    return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  }, [
    items,
    itemsSubtotal,
    volumeDiscount,
    selectedArea,
    deliveryEta,
    effectiveDeliveryFee,
    grandTotal,
    paymentMethod,
    customerName,
    address,
    whatsappNumber,
  ]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-summary-drawer-title"
      data-testid="order-summary-drawer"
    >
      {/* Backdrop Scrim */}
      <button
        type="button"
        aria-label="Close Order Summary backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-stone-950/50 backdrop-blur-[2px] transition-opacity"
      />

      {/* Slide-Over Panel */}
      <aside className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-stone-200 flex flex-col">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-5 h-5 text-[#145A32] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="order-summary-drawer-title"
                className="font-display text-lg font-bold text-stone-900 truncate"
              >
                Order Summary
              </h2>
              <p className="text-xs text-stone-500 font-mono tabular-nums">
                {items.length} {items.length === 1 ? 'item' : 'items'} · {totalUnits} total units
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearItems}
                className="px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:text-rose-700 transition-colors rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Order Summary drawer"
              data-testid="close-order-summary-drawer"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-stone-200 hover:border-stone-300 text-stone-700 hover:text-stone-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body: Itemized List + Delivery Calculator */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {items.length === 0 ? (
            <div
              data-testid="order-summary-empty"
              className="py-12 px-4 text-center bg-[#FAFAF6] border border-stone-200 rounded-xl space-y-4"
            >
              <ShoppingBag className="w-8 h-8 text-stone-400 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-stone-900">
                  Your Order Summary is Empty
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed max-w-xs mx-auto">
                  Add multiple egg grades or poultry supply items from the Product Catalog to calculate Mombasa delivery and build a consolidated WhatsApp order.
                </p>
              </div>
              <button
                type="button"
                onClick={onBrowseCatalog}
                className="min-h-[40px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors"
              >
                Browse Product Catalog
              </button>
            </div>
          ) : (
            <>
              {/* Itemized Multi-Product List */}
              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Selected Items
                </div>
                <div className="divide-y divide-stone-200 border-t border-b border-stone-200">
                  {items.map((item) => {
                    const lineTotal = item.unitPriceKes * item.quantity;
                    return (
                      <div
                        key={item.id}
                        data-testid={`drawer-item-${item.id}`}
                        className="py-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] uppercase tracking-wide text-stone-500 font-medium">
                              {item.categoryLabel}
                            </div>
                            <h3 className="text-sm font-semibold text-stone-900 leading-snug">
                              {item.name}
                            </h3>
                            <div className="text-xs text-stone-500 font-mono tabular-nums mt-0.5">
                              KES {item.unitPriceKes.toLocaleString()} {item.unitLabel}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="p-1.5 text-stone-400 hover:text-rose-700 transition-colors rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          {/* Quantity Stepper */}
                          <div className="inline-flex items-center border border-stone-300 rounded-lg bg-[#FAFAF6]">
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
                              aria-label={`Decrease quantity for ${item.name}`}
                              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-200/60 rounded-l-lg transition-colors"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span
                              data-testid={`drawer-qty-${item.id}`}
                              className="px-3 text-xs font-mono font-bold text-stone-900 tabular-nums min-w-[36px] text-center"
                            >
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                              aria-label={`Increase quantity for ${item.name}`}
                              className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-stone-700 hover:bg-stone-200/60 rounded-r-lg transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="font-mono text-sm font-bold text-stone-900 tabular-nums">
                            KES {lineTotal.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Integrated Mombasa Delivery Calculator */}
              <div
                data-testid="drawer-delivery-calculator"
                className="bg-[#FAFAF6] border border-stone-200 rounded-xl p-4 space-y-3.5"
              >
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-stone-900">
                    Mombasa Delivery Calculator
                  </h3>
                </div>

                <div>
                  <label
                    htmlFor="drawer-delivery-zone"
                    className="block text-xs font-semibold text-stone-700 mb-1"
                  >
                    Destination Zone
                  </label>
                  <select
                    id="drawer-delivery-zone"
                    data-testid="drawer-delivery-zone-select"
                    value={selectedArea}
                    onChange={(e) => onSelectArea(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-medium text-stone-900 bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                  >
                    {deliveryAreas.map((z) => (
                      <option key={z.area} value={z.area}>
                        {z.area} — KES {z.fee.toLocaleString()} ({z.etaHours})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between text-xs text-stone-600 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-[#145A32]" aria-hidden="true" />
                    <span>ETA: {deliveryEta}</span>
                  </span>
                  <span className="font-mono font-semibold text-stone-900 tabular-nums">
                    Delivery: KES {deliveryFee.toLocaleString()}
                  </span>
                </div>

                {/* Quick Customer Details for Consolidated WhatsApp */}
                <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-stone-200/80">
                  <div>
                    <label
                      htmlFor="drawer-customer-name"
                      className="block text-xs font-semibold text-stone-700 mb-1"
                    >
                      Your Name / Business
                    </label>
                    <input
                      id="drawer-customer-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => onChangeCustomerName(e.target.value)}
                      placeholder="e.g. Amina Said or Tudor Academy"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="drawer-customer-address"
                      className="block text-xs font-semibold text-stone-700 mb-1"
                    >
                      Estate / Landmark (Optional)
                    </label>
                    <input
                      id="drawer-customer-address"
                      type="text"
                      value={address}
                      onChange={(e) => onChangeAddress(e.target.value)}
                      placeholder="e.g. Links Road, near City Mall"
                      className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-semibold text-stone-700 mb-1">
                      Payment Preference
                    </span>
                    <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onChangePaymentMethod('mpesa')}
                        className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          paymentMethod === 'mpesa'
                            ? 'bg-white text-[#145A32] shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        M-Pesa Paybill (On Approval)
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangePaymentMethod('cod')}
                        className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          paymentMethod === 'cod'
                            ? 'bg-white text-[#145A32] shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        Cash on Delivery
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer Totals & Consolidated WhatsApp Action */}
        {items.length > 0 && (
          <div className="px-5 py-4 border-t border-stone-200 bg-white space-y-3 shrink-0">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-stone-600">
                <span>Items Subtotal</span>
                <span
                  data-testid="drawer-subtotal"
                  className="font-mono font-semibold text-stone-900 tabular-nums"
                >
                  KES {itemsSubtotal.toLocaleString()}
                </span>
              </div>
              {volumeDiscount.pct > 0 && (
                <div
                  data-testid="drawer-volume-discount"
                  className="flex items-center justify-between text-[#145A32] font-semibold"
                >
                  <span>Volume Discount ({volumeDiscount.pct}% OFF)</span>
                  <span className="font-mono font-bold tabular-nums">
                    -KES {volumeDiscount.discountKes.toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between text-stone-600">
                <span>Delivery ({selectedArea})</span>
                <span
                  data-testid="drawer-delivery-fee"
                  className="font-mono font-semibold text-stone-900 tabular-nums"
                >
                  {volumeDiscount.freeDelivery ? 'FREE (Tier 3 Waiver)' : `KES ${effectiveDeliveryFee.toLocaleString()}`}
                </span>
              </div>
              <div className="flex items-baseline justify-between pt-2 border-t border-stone-200 text-sm">
                <span className="font-bold text-stone-900">Consolidated Total</span>
                <span
                  data-testid="drawer-grand-total"
                  className="font-mono text-lg font-bold text-[#145A32] tabular-nums"
                >
                  KES {grandTotal.toLocaleString()}
                </span>
              </div>
            </div>

            <a
              href={consolidatedWhatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="drawer-whatsapp-order-link"
              className="w-full min-h-[44px] py-2.5 px-4 bg-[#145A32] hover:bg-[#0E4424] text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700]"
            >
              <MessageCircle className="w-4 h-4 text-[#F5B700] shrink-0" aria-hidden="true" />
              <span>Send Consolidated WhatsApp Order</span>
            </a>
            <div className="text-[11px] text-center text-stone-500">
              Sends directly to Lymbo Ventures ({whatsappDisplay})
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
