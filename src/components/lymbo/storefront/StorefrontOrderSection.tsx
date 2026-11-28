import React from 'react';
import { Calculator, CheckCircle2, Phone, ShoppingBag, Truck } from 'lucide-react';
import cratesDispatchImg from '../../../assets/images/egg_crates_dispatch_1792259392528.jpg';
import eggInspectionImg from '../../../assets/images/egg_quality_inspection_1792259393279.jpg';
import type { CustomerAccount, DeliveryArea, OrderReceiptData } from './storefrontTypes';

interface StorefrontOrderSectionProps {
  customerType: 'retail' | 'institution';
  setCustomerType: React.Dispatch<React.SetStateAction<'retail' | 'institution'>>;
  customerName: string;
  setCustomerName: React.Dispatch<React.SetStateAction<string>>;
  customerPhone: string;
  setCustomerPhone: React.Dispatch<React.SetStateAction<string>>;
  customerEmail: string;
  setCustomerEmail: React.Dispatch<React.SetStateAction<string>>;
  area: string;
  setArea: React.Dispatch<React.SetStateAction<string>>;
  address: string;
  setAddress: React.Dispatch<React.SetStateAction<string>>;
  quantity: number;
  setQuantity: React.Dispatch<React.SetStateAction<number>>;
  paymentMethod: 'mpesa' | 'cod';
  setPaymentMethod: React.Dispatch<React.SetStateAction<'mpesa' | 'cod'>>;
  notes: string;
  setNotes: React.Dispatch<React.SetStateAction<string>>;
  orderReferralCode: string;
  setOrderReferralCode: React.Dispatch<React.SetStateAction<string>>;
  submittingOrder: boolean;
  orderError: string | null;
  receipt: OrderReceiptData | null;
  setReceipt: React.Dispatch<React.SetStateAction<OrderReceiptData | null>>;
  retailPrice: number;
  instPrice: number;
  activeUnitPrice: number;
  deliveryAreas: DeliveryArea[];
  selectedAreaObj: DeliveryArea;
  deliveryFee: number;
  subtotal: number;
  grandTotal: number;
  whatsappNo: string;
  whatsappCheckoutHref: string;
  customerAccount: CustomerAccount | null;
  setHistoryMode: React.Dispatch<React.SetStateAction<'account' | 'tracker'>>;
  setLookupQuery: React.Dispatch<React.SetStateAction<string>>;
  fetchOrderHistory: (queryInput?: string) => Promise<void>;
  onOpenWholesaleModal: () => void;
  onOrderSubmit: (e: React.FormEvent) => void;
}

export const StorefrontOrderSection: React.FC<StorefrontOrderSectionProps> = ({
  customerType,
  setCustomerType,
  customerName,
  setCustomerName,
  customerPhone,
  setCustomerPhone,
  customerEmail,
  setCustomerEmail,
  area,
  setArea,
  address,
  setAddress,
  quantity,
  setQuantity,
  paymentMethod,
  setPaymentMethod,
  notes,
  setNotes,
  orderReferralCode,
  setOrderReferralCode,
  submittingOrder,
  orderError,
  receipt,
  setReceipt,
  retailPrice,
  instPrice,
  activeUnitPrice,
  deliveryAreas,
  selectedAreaObj,
  deliveryFee,
  subtotal,
  grandTotal,
  whatsappNo,
  whatsappCheckoutHref,
  customerAccount,
  setHistoryMode,
  setLookupQuery,
  fetchOrderHistory,
  onOpenWholesaleModal,
  onOrderSubmit,
}) => (
  <section id="order-now" className="grid lg:grid-cols-12 gap-8 items-start">
    {/* Left: Interactive Egg Order Form */}
    <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-stone-100 mb-6">
        <div>
          <h2 className="font-display text-2xl font-bold text-stone-900">
            Place Direct Egg Order
          </h2>
          <p className="text-sm text-stone-500 mt-0.5">
            Same-day dispatch across Mombasa with tracked delivery note &amp; tax invoice
          </p>
        </div>
        <div className="flex items-center gap-4">
          <button
            type="button"
            data-testid="open-wholesale-calculator-order-section"
            onClick={onOpenWholesaleModal}
            className="px-3 py-2 border border-stone-300 hover:border-[#145A32] hover:text-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Calculator className="w-3.5 h-3.5 text-[#145A32]" />
            <span>Wholesale Calculator</span>
          </button>
          <div className="text-right font-mono">
            <div className="text-xs text-stone-400">UNIT RATE</div>
            <div className="text-lg font-bold text-[#145A32]">KES {activeUnitPrice}/tray</div>
          </div>
        </div>
      </div>

      {receipt ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#145A32] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-lg font-bold text-emerald-950">
                Order Submitted (Pending Approval) — {receipt.order_number}
              </h3>
              <p className="text-sm text-emerald-900 mt-0.5">
                Thank you, <strong>{receipt.customerName}</strong>. Your order for{' '}
                <strong>{receipt.area}</strong> is queued. Your M-Pesa Paybill confirmation email is dispatched once our administrator approves the order.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 bg-white border border-emerald-200 rounded-xl p-4 text-xs font-mono">
            <div>
              <span className="text-stone-400 block">ORDER REF</span>
              <strong className="text-stone-900 text-sm">{receipt.order_number}</strong>
            </div>
            <div>
              <span className="text-stone-400 block">TRACKING ID</span>
              <strong className="text-stone-900 text-sm">{receipt.tracking_number}</strong>
            </div>
            <div>
              <span className="text-stone-400 block">INVOICE</span>
              <strong className="text-stone-900 text-sm">{receipt.invoice_number}</strong>
            </div>
          </div>

          <div className="bg-white border border-emerald-200 rounded-xl p-4 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-stone-600">{receipt.trays} trays Cost of Eggs:</span>
              <strong className="font-mono">KES {receipt.eggsSubtotal.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-600">Transport Fee ({receipt.area}):</span>
              <strong className="font-mono">KES {receipt.deliveryFeeEstimate.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between pt-2 border-t border-stone-100 text-base font-bold text-[#145A32]">
              <span>Total Bill (Eggs + Transport):</span>
              <span className="font-mono">
                KES {receipt.total.toLocaleString()}
              </span>
            </div>
            <div className="pt-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Pending Admin Approval: Your M-Pesa Paybill &amp; Account details will be emailed from{' '}
              <span className="font-mono font-semibold">lymboventures0@gmail.com</span> and revealed in your Order Tracker once approved.
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="px-4 py-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              Place Another Order
            </button>
            <a
              href="#order-history"
              onClick={() => {
                if (!customerAccount) {
                  setHistoryMode('tracker');
                } else {
                  setHistoryMode('account');
                }
                setLookupQuery(receipt.order_number);
                void fetchOrderHistory(receipt.order_number);
              }}
              className="px-4 py-2.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              Track {receipt.order_number}
            </a>
            <a
              href={`https://wa.me/${whatsappNo}?text=${encodeURIComponent(
                `Hello Lymbo Ventures, I just placed order ${receipt.order_number} (${receipt.trays} trays to ${receipt.area}).`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              Send Ref via WhatsApp
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={onOrderSubmit} className="space-y-4">
          {orderError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-900 text-sm rounded-lg">
              {orderError}
            </div>
          )}

          {/* Customer Type Switch */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setCustomerType('retail')}
              className={`p-3 rounded-xl border text-left transition-all ${
                customerType === 'retail'
                  ? 'border-[#145A32] bg-emerald-50/70 ring-1 ring-[#145A32]'
                  : 'border-stone-200 hover:border-stone-300'
              }`}
            >
              <div className="text-xs font-semibold text-stone-500">HOUSEHOLD / RETAIL</div>
              <div className="font-mono text-base font-bold text-stone-900 mt-0.5">
                KES {retailPrice} / tray
              </div>
            </button>
            <button
              type="button"
              onClick={() => setCustomerType('institution')}
              className={`p-3 rounded-xl border text-left transition-all ${
                customerType === 'institution'
                  ? 'border-[#145A32] bg-emerald-50/70 ring-1 ring-[#145A32]'
                  : 'border-stone-200 hover:border-stone-300'
              }`}
            >
              <div className="text-xs font-semibold text-stone-500">SCHOOL / HOTEL / LPO</div>
              <div className="font-mono text-base font-bold text-stone-900 mt-0.5">
                KES {instPrice} / tray
              </div>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Full Name / Institution
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Amina Said or Tudor Academy"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                M-Pesa / Contact Phone
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+254 7XX XXX XXX"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Mombasa Delivery Area
              </label>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              >
                {deliveryAreas.map((z) => (
                  <option key={z.area} value={z.area}>
                    {z.area} (KES {z.fee} delivery)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Quantity (Trays of 30 Eggs)
              </label>
              <input
                type="number"
                min={1}
                max={2000}
                required
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Street / Gate / Estate Landmark
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Links Road, near City Mall"
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'mpesa' | 'cod')}
                className="w-full px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              >
                <option value="mpesa">M-Pesa Paybill (Revealed &amp; emailed upon approval)</option>
                <option value="cod">Cash on Delivery</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Confirmation Email (Optional)
              </label>
              <input
                type="email"
                data-testid="order-customer-email-input"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com (receives Paybill email on approval)"
                className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Friend Referral Code (Optional)
              </label>
              <input
                type="text"
                value={orderReferralCode}
                onChange={(e) => setOrderReferralCode(e.target.value.toUpperCase())}
                placeholder="e.g. LYMBO-FATMA7"
                className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Delivery Instructions (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Morning delivery before 10 AM, call guard at gate"
              className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
            />
          </div>

          {/* Price Breakdown Bar */}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-stone-600 space-y-0.5">
              <div>
                Eggs ({quantity} trays × KES {activeUnitPrice}):{' '}
                <strong className="font-mono text-stone-900">KES {subtotal.toLocaleString()}</strong>
              </div>
              <div>
                Dispatch to {area} ({selectedAreaObj.etaHours}):{' '}
                <strong className="font-mono text-stone-900">KES {deliveryFee.toLocaleString()}</strong>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wider text-stone-500 font-semibold">
                Estimated Total
              </div>
              <div className="font-mono text-2xl font-bold text-[#145A32] tabular-nums">
                KES {grandTotal.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="submit"
              disabled={submittingOrder}
              className="flex-1 min-w-[200px] py-3 px-5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{submittingOrder ? 'Creating Order...' : 'Submit Egg Order'}</span>
            </button>
            <a
              href={whatsappCheckoutHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-3 px-4 border border-stone-300 hover:border-[#145A32] text-stone-800 font-semibold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Phone className="w-4 h-4 text-[#145A32]" />
              <span>Quick WhatsApp</span>
            </a>
          </div>
        </form>
      )}
    </div>

    {/* Right: Dynamic Delivery Cost Calculator, Mombasa Zones & Quality Cards */}
    <div id="delivery-zones" className="lg:col-span-5 space-y-6">
      <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-[#145A32] shrink-0" />
            <div>
              <h3 className="font-display text-lg font-bold text-stone-900">
                Delivery Cost Calculator
              </h3>
              <p className="text-xs text-stone-500">
                Select a Mombasa destination to calculate your final delivered price
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="delivery-calculator-zone"
              className="block text-xs font-semibold text-stone-700 mb-1.5"
            >
              Mombasa Destination Zone
            </label>
            <select
              id="delivery-calculator-zone"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm font-medium text-stone-900 border border-stone-300 rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
            >
              {deliveryAreas.map((z) => (
                <option key={z.area} value={z.area}>
                  {z.area} — KES {z.fee.toLocaleString()} ({z.etaHours})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="delivery-calculator-trays"
                className="block text-xs font-semibold text-stone-700 mb-1.5"
              >
                Trays (30 Eggs)
              </label>
              <input
                id="delivery-calculator-trays"
                type="number"
                min={1}
                max={2000}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
            <div>
              <span className="block text-xs font-semibold text-stone-700 mb-1.5">
                Pricing Tier
              </span>
              <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg min-h-[44px]">
                <button
                  type="button"
                  onClick={() => setCustomerType('retail')}
                  className={`flex-1 py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    customerType === 'retail'
                      ? 'bg-white text-[#145A32] shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Retail
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerType('institution')}
                  className={`flex-1 py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    customerType === 'institution'
                      ? 'bg-white text-[#145A32] shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  LPO
                </button>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-stone-100 space-y-2 text-sm">
            <div className="flex items-center justify-between text-stone-600">
              <span>
                Eggs subtotal ({quantity} × KES {activeUnitPrice.toLocaleString()})
              </span>
              <span className="font-mono font-medium text-stone-900 tabular-nums">
                KES {subtotal.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between text-stone-600">
              <span>
                Delivery to {selectedAreaObj.area} · {selectedAreaObj.etaHours}
              </span>
              <span className="font-mono font-medium text-stone-900 tabular-nums">
                KES {deliveryFee.toLocaleString()}
              </span>
            </div>
            <div className="pt-2 border-t border-stone-200 flex items-baseline justify-between">
              <span className="font-semibold text-stone-900">Final Price</span>
              <span
                data-testid="calculator-final-price"
                className="font-mono text-xl font-bold text-[#145A32] tabular-nums"
              >
                KES {grandTotal.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-stone-200">
          <div className="flex items-center gap-2 mb-3">
            <Truck className="w-4 h-4 text-[#145A32]" />
            <h4 className="text-sm font-bold text-stone-900">
              Mombasa Dispatch Zones
            </h4>
          </div>
          <div className="divide-y divide-stone-100 text-sm">
            {deliveryAreas.map((z) => {
              const isSelected = z.area === selectedAreaObj.area;
              return (
                <button
                  key={z.area}
                  type="button"
                  onClick={() => setArea(z.area)}
                  className={`w-full py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/70 text-[#145A32]'
                      : 'hover:bg-stone-50 text-stone-800'
                  }`}
                >
                  <div>
                    <span className="font-semibold">{z.area}</span>
                    <span className="text-xs text-stone-500 ml-2">{z.etaHours}</span>
                  </div>
                  <span className="font-mono font-semibold text-[#145A32] tabular-nums">
                    KES {z.fee.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <img
            src={cratesDispatchImg}
            alt="Lymbo Ventures egg dispatch crates"
            className="w-full h-32 object-cover"
          />
          <div className="p-3.5">
            <div className="text-xs font-bold text-stone-900">Fleet Dispatch</div>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Cushioned vans &amp; signed delivery notes for zero breakage.
            </p>
          </div>
        </div>
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <img
            src={eggInspectionImg}
            alt="Grade A egg candling and inspection"
            className="w-full h-32 object-cover"
          />
          <div className="p-3.5">
            <div className="text-xs font-bold text-stone-900">Candled Daily</div>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Every 30-egg tray graded for shell strength &amp; freshness.
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
);
