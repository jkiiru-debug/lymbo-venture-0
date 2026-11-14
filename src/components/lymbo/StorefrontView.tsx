import React, { useEffect, useState, useCallback } from 'react';
import {
  ShoppingBag,
  Truck,
  Phone,
  MapPin,
  Clock,
  CheckCircle2,
  Download,
  RefreshCw,
  Search,
  Lock,
  UserPlus,
  MessageSquare,
  ShieldCheck,
  Package,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import lymboLogoUrl from '../../assets/images/lymbo_logo.svg';
import heroEggsImg from '../../assets/images/fresh_egg_trays_mombasa_1792259392211.jpg';
import cratesDispatchImg from '../../assets/images/egg_crates_dispatch_1792259392528.jpg';
import eggInspectionImg from '../../assets/images/egg_quality_inspection_1792259393279.jpg';

interface DeliveryArea {
  area: string;
  fee: number;
  etaHours: string;
}

interface CatalogData {
  pricing: { retail: number; institution: number };
  stockTrays: number;
  deliveryAreas: DeliveryArea[];
  business: {
    name: string;
    city: string;
    whatsappNumber: string;
    whatsappDisplay: string;
    phoneDisplay: string;
    email: string;
    mpesaPaybill: string;
    mpesaAccountName: string;
    hours: string;
  };
}

interface PublicOrderRow {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  customer_name: string;
  customer_phone: string;
  area: string;
  trays: number;
  total: number;
  paid: number;
  balance: number;
  tracking_number?: string;
  shipment_status?: string;
  invoice_number?: string;
}

export interface StorefrontViewProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenPortal: () => void;
  isStaffSignedIn: boolean;
  staffName?: string;
}

const SESSION_ORDERS_KEY = 'lymbo_recent_customer_phones';

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  onOpenAuth,
  onOpenPortal,
  isStaffSignedIn,
  staffName,
}) => {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Order form state
  const [customerType, setCustomerType] = useState<'retail' | 'institution'>('retail');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [area, setArea] = useState('Nyali');
  const [address, setAddress] = useState('');
  const [quantity, setQuantity] = useState(2);
  const [paymentMethod, setPaymentMethod] = useState<'mpesa' | 'cod'>('mpesa');
  const [notes, setNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    order_number: string;
    tracking_number: string;
    invoice_number: string;
    total: number;
    deliveryFeeEstimate: number;
    trays: number;
    area: string;
    customerName: string;
  } | null>(null);

  // Order History & Live Refresh state
  const [lookupQuery, setLookupQuery] = useState('');
  const [historyOrders, setHistoryOrders] = useState<PublicOrderRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [liveRefresh, setLiveRefresh] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  // Quick Support Ticket state
  const [supportName, setSupportName] = useState('');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportSubmitted, setSupportSubmitted] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const data = await apiFetch<CatalogData>('/api/public/catalog');
      setCatalog(data);
    } catch {
      // Keep fallback values cleanly if offline
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const fetchOrderHistory = useCallback(async (queryInput?: string) => {
    const raw = (queryInput ?? lookupQuery).trim();
    if (!raw) return;
    setLoadingHistory(true);
    try {
      const isRef = raw.toUpperCase().startsWith('SO-');
      const url = isRef
        ? `/api/public/orders?ref=${encodeURIComponent(raw)}`
        : `/api/public/orders?phone=${encodeURIComponent(raw)}`;
      const res = await apiFetch<{ orders: PublicOrderRow[] }>(url);
      setHistoryOrders(res.orders || []);
      setLastSynced(new Date());
    } catch {
      setHistoryOrders([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [lookupQuery]);

  // Restore last tracked customer phone/ref in browser session
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_ORDERS_KEY);
      if (saved) {
        setLookupQuery(saved);
        fetchOrderHistory(saved);
      }
    } catch {
      // ignore
    }
  }, [fetchOrderHistory]);

  // Live Refresh polling every 30 seconds when enabled
  useEffect(() => {
    if (!liveRefresh || !lookupQuery.trim()) return;
    const timer = window.setInterval(() => {
      fetchOrderHistory(lookupQuery);
      loadCatalog();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [liveRefresh, lookupQuery, fetchOrderHistory, loadCatalog]);

  const retailPrice = catalog?.pricing.retail ?? 500;
  const instPrice = catalog?.pricing.institution ?? 650;
  const activeUnitPrice = customerType === 'institution' ? instPrice : retailPrice;
  const selectedAreaObj = catalog?.deliveryAreas.find((a) => a.area === area) || {
    area,
    fee: 100,
    etaHours: '2 - 4 hrs',
  };
  const subtotal = quantity * activeUnitPrice;
  const grandTotal = subtotal + selectedAreaObj.fee;
  const whatsappNo = catalog?.business.whatsappNumber || '254727811266';

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingOrder(true);
    setOrderError(null);
    try {
      const res = await apiFetch<any>('/api/public/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          customer_type: customerType,
          area,
          address: address.trim(),
          quantity,
          payment_method: paymentMethod,
          notes: notes.trim(),
        }),
      });

      const orderNo = res.order?.order_number || 'SO-NEW';
      setReceipt({
        order_number: orderNo,
        tracking_number: res.tracking_number,
        invoice_number: res.invoice_number,
        total: res.order?.total ?? subtotal,
        deliveryFeeEstimate: res.deliveryFeeEstimate ?? selectedAreaObj.fee,
        trays: quantity,
        area,
        customerName: customerName.trim(),
      });

      try {
        sessionStorage.setItem(SESSION_ORDERS_KEY, customerPhone.trim());
      } catch {
        // ignore
      }
      setLookupQuery(customerPhone.trim());
      await Promise.all([loadCatalog(), fetchOrderHistory(customerPhone.trim())]);
    } catch (err: any) {
      setOrderError(err?.message || 'Unable to place order');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!historyOrders.length) return;
    const headers = ['Date', 'Order Ref', 'Customer', 'Area', 'Quantity (Trays)', 'Amount (KES)', 'Status'];
    const rows = historyOrders.map((o) => [
      o.order_date,
      o.order_number,
      `"${String(o.customer_name || '').replace(/"/g, '""')}"`,
      `"${String(o.area || '').replace(/"/g, '""')}"`,
      o.trays,
      o.total,
      o.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lymbo-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<{ ticket_number: string }>('/api/public/tickets', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: supportName.trim(),
          subject: supportSubject.trim(),
          priority: 'Medium',
        }),
      });
      setSupportSubmitted(`Ticket ${created.ticket_number} logged. Our Mombasa support desk will reach out shortly.`);
      setSupportName('');
      setSupportSubject('');
    } catch {
      // handled quietly
    }
  };

  const whatsappCheckoutHref = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
    `Hello Lymbo Ventures, I would like to order ${quantity} tray(s) of fresh eggs (${customerType}) for delivery to ${area}${address ? ` (${address})` : ''}. Name: ${customerName || 'Customer'}.`
  )}`;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF6] text-[#171C19]">
      {/* Sticky Navbar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img src={lymboLogoUrl} alt="Lymbo Ventures Logo" className="w-10 h-10 object-contain shrink-0" />
            <div className="leading-tight truncate">
              <span className="font-display font-bold text-base sm:text-lg text-[#145A32] block truncate">
                Lymbo Ventures
              </span>
              <span className="text-[11px] text-stone-500 font-medium hidden sm:block">
                Fresh Eggs &amp; General Supplies · Mombasa
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <a href="#order-now" className="hover:text-[#145A32] transition-colors">
              Order Eggs
            </a>
            <a href="#delivery-zones" className="hover:text-[#145A32] transition-colors">
              Mombasa Zones
            </a>
            <a href="#order-history" className="hover:text-[#145A32] transition-colors">
              Track Orders
            </a>
            <a href="#support-desk" className="hover:text-[#145A32] transition-colors">
              Support
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isStaffSignedIn ? (
              <button
                type="button"
                onClick={onOpenPortal}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4 text-[#F5B700]" />
                <span>{staffName ? `${staffName.split(' ')[0]} · Portal` : 'Open Staff Portal'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-stone-300 hover:border-[#145A32] hover:text-[#145A32] text-stone-700 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Join Staff</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Staff Login</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative bg-[#0E3F23] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5B700]">
              <MapPin className="w-3.5 h-3.5" />
              <span>Mombasa County Direct Farm Supply · Paybill 625625</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.12] tracking-tight">
              Farm-Fresh Egg Trays Delivered Across Mombasa
            </h1>

            <p className="text-emerald-100 text-base sm:text-lg max-w-xl leading-relaxed">
              Grade A 30-egg trays sourced daily for coastal households, boarding schools, hotels, and catering kitchens.
              Signed LPO delivery notes and instant M-Pesa reconciliation.
            </p>

            {/* Live Pricing & Stock Metrics */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4 pt-2 max-w-xl">
              <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
                <div className="text-[11px] text-emerald-200 uppercase tracking-wide">Retail Tray (30s)</div>
                <div className="font-mono text-lg sm:text-xl font-bold text-white mt-0.5 tabular-nums">
                  KES {retailPrice}
                </div>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
                <div className="text-[11px] text-emerald-200 uppercase tracking-wide">Institutional / LPO</div>
                <div className="font-mono text-lg sm:text-xl font-bold text-[#F5B700] mt-0.5 tabular-nums">
                  KES {instPrice}
                </div>
              </div>
              <div className="bg-white/10 border border-white/15 rounded-xl p-3.5">
                <div className="text-[11px] text-emerald-200 uppercase tracking-wide">Cold-Room Stock</div>
                <div className="font-mono text-lg sm:text-xl font-bold text-white mt-0.5 tabular-nums">
                  {loadingCatalog ? '—' : `${catalog?.stockTrays ?? 0} trays`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a
                href="#order-now"
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#F5B700] hover:bg-[#E0A800] text-[#142318] font-bold text-sm rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Order Egg Trays Now</span>
              </a>
              <a
                href={whatsappCheckoutHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 bg-white/10 hover:bg-white/20 border border-white/25 text-white font-semibold text-sm rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Phone className="w-4 h-4 text-[#F5B700]" />
                <span>WhatsApp {catalog?.business.whatsappDisplay || '0727 811 266'}</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative rounded-2xl overflow-hidden border border-white/15 shadow-2xl aspect-[4/3]">
              <img
                src={heroEggsImg}
                alt="Fresh 30-egg trays packed for Mombasa dispatch"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-5">
                <p className="text-xs font-mono text-[#F5B700]">GRADE A COASTAL STANDARD</p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  Daily morning dispatch across Nyali, Bamburi, Island, Tudor &amp; Shimo La Tewa
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content: Order Form + Delivery Zones */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-12 space-y-16">
        <section id="order-now" className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Left: Interactive Egg Order Form */}
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-stone-100 mb-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-stone-900">
                  Place Direct Egg Order
                </h2>
                <p className="text-sm text-stone-500 mt-0.5">
                  Same-day dispatch across Mombasa with tracked delivery note &amp; tax invoice
                </p>
              </div>
              <div className="text-right font-mono">
                <div className="text-xs text-stone-400">UNIT RATE</div>
                <div className="text-lg font-bold text-[#145A32]">KES {activeUnitPrice}/tray</div>
              </div>
            </div>

            {receipt ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#145A32] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-lg font-bold text-emerald-950">
                      Order Confirmed — {receipt.order_number}
                    </h3>
                    <p className="text-sm text-emerald-900 mt-0.5">
                      Thank you, <strong>{receipt.customerName}</strong>. Your dispatch has been queued for{' '}
                      <strong>{receipt.area}</strong>.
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
                    <span className="text-stone-600">{receipt.trays} trays subtotal:</span>
                    <strong className="font-mono">KES {receipt.total.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-600">Delivery zone ({receipt.area}):</span>
                    <strong className="font-mono">KES {receipt.deliveryFeeEstimate.toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-stone-100 text-base font-bold text-[#145A32]">
                    <span>M-Pesa Paybill 625625 (Account: {receipt.order_number}):</span>
                    <span className="font-mono">
                      KES {(receipt.total + receipt.deliveryFeeEstimate).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    className="px-4 py-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg"
                  >
                    Place Another Order
                  </button>
                  <a
                    href={`https://wa.me/${whatsappNo}?text=${encodeURIComponent(
                      `Hello Lymbo Ventures, I just placed order ${receipt.order_number} (${receipt.trays} trays to ${receipt.area}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100"
                  >
                    Send Ref via WhatsApp
                  </a>
                </div>
              </div>
            ) : (
              <form onSubmit={handleOrderSubmit} className="space-y-4">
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
                      {(catalog?.deliveryAreas || [{ area: 'Nyali', fee: 100, etaHours: '1 - 3 hrs' }]).map((z) => (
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
                      <option value="mpesa">M-Pesa Paybill 625625</option>
                      <option value="cod">Cash on Delivery</option>
                    </select>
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
                      <strong className="font-mono text-stone-900">KES {selectedAreaObj.fee.toLocaleString()}</strong>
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

          {/* Right: Mombasa Zones & Quality Cards */}
          <div id="delivery-zones" className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs">
              <div className="flex items-center gap-2.5 mb-4">
                <Truck className="w-5 h-5 text-[#145A32]" />
                <h3 className="font-display text-lg font-bold text-stone-900">
                  Mombasa Dispatch Zones
                </h3>
              </div>
              <div className="divide-y divide-stone-100 text-sm">
                {(catalog?.deliveryAreas || []).map((z) => (
                  <div key={z.area} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-stone-800">{z.area}</span>
                      <span className="text-xs text-stone-400 ml-2">{z.etaHours}</span>
                    </div>
                    <span className="font-mono font-semibold text-[#145A32] tabular-nums">
                      KES {z.fee}
                    </span>
                  </div>
                ))}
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

        {/* Customer Order History & Tracking */}
        <section id="order-history" className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-stone-100">
            <div>
              <h2 className="font-display text-2xl font-bold text-stone-900 flex items-center gap-2.5">
                <Package className="w-6 h-6 text-[#145A32]" />
                <span>Customer Order History &amp; Live Tracking</span>
              </h2>
              <p className="text-sm text-stone-500 mt-0.5">
                Look up orders by phone number or reference (e.g. SO-2026-001) with 30-second live refresh &amp; CSV export
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Live Refresh Toggle */}
              <label className="inline-flex items-center gap-2 px-3 py-2 border border-stone-200 rounded-lg bg-stone-50 cursor-pointer text-xs font-semibold text-stone-700 select-none">
                <input
                  type="checkbox"
                  checked={liveRefresh}
                  onChange={(e) => setLiveRefresh(e.target.checked)}
                  className="accent-[#145A32] w-4 h-4 rounded"
                />
                <span>Live Refresh (30s)</span>
              </label>

              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={!historyOrders.length}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-stone-300 hover:border-[#145A32] disabled:opacity-40 text-stone-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Order History (CSV)</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchOrderHistory();
            }}
            className="mt-5 flex flex-wrap gap-3"
          >
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Enter phone (+2547...) or Order Ref (SO-2026-001)"
                className="w-full pl-10 pr-4 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/20 focus:border-[#145A32]"
              />
            </div>
            <button
              type="submit"
              disabled={loadingHistory || !lookupQuery.trim()}
              className="px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loadingHistory ? 'animate-spin' : ''}`} />
              <span>Look Up Orders</span>
            </button>
          </form>

          {lastSynced && (
            <div className="mt-3 text-xs text-stone-400 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5" />
              <span>
                Last synced: {lastSynced.toLocaleTimeString()}
                {liveRefresh ? ' · Auto-polling active' : ''}
              </span>
            </div>
          )}

          {historyOrders.length > 0 ? (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Order Ref</th>
                    <th className="py-3 px-3">Area</th>
                    <th className="py-3 px-3">Trays</th>
                    <th className="py-3 px-3">Amount (KES)</th>
                    <th className="py-3 px-3">Dispatch</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {historyOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-3 font-mono text-xs text-stone-600">{ord.order_date}</td>
                      <td className="py-3 px-3 font-mono font-bold text-stone-900">{ord.order_number}</td>
                      <td className="py-3 px-3 text-stone-700">{ord.area || 'Mombasa'}</td>
                      <td className="py-3 px-3 font-mono tabular-nums">{ord.trays} trays</td>
                      <td className="py-3 px-3 font-mono font-semibold tabular-nums">
                        {Number(ord.total).toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-xs text-stone-600">
                        {ord.tracking_number ? `${ord.tracking_number} (${ord.shipment_status})` : 'Scheduled'}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                            ord.status === 'delivered'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : ord.status === 'cancelled'
                              ? 'bg-rose-50 text-rose-800 border border-rose-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {ord.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-5 p-6 bg-stone-50 border border-dashed border-stone-200 rounded-xl text-center text-sm text-stone-500">
              Enter your phone number or an Order Reference (for example, <code className="font-mono">SO-2026-001</code>) to inspect order status and export CSV history.
            </div>
          )}
        </section>

        {/* Customer Support Desk */}
        <section id="support-desk" className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs grid md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
              <MessageSquare className="w-4 h-4" />
              <span>Customer Care Desk</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-stone-900">
              Institutional Tenders, LPOs &amp; Support
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              Need custom LPO monthly allocations for your school or hotel, or have a delivery inquiry? Raise a tracked support ticket directly with our Mombasa team.
            </p>
          </div>
          <form onSubmit={handleSupportSubmit} className="md:col-span-7 space-y-3">
            {supportSubmitted && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium rounded-lg">
                {supportSubmitted}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={supportName}
                onChange={(e) => setSupportName(e.target.value)}
                placeholder="Your Name / Organization"
                className="px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
              />
              <input
                type="text"
                required
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                placeholder="How can we help?"
                className="px-3.5 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              Submit Support Ticket
            </button>
          </form>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-stone-950 text-stone-400 border-t border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-semibold text-white">Lymbo Ventures General Supplies</span> · Mombasa, Kenya ·{' '}
            <span>{catalog?.business.hours || 'Mon-Sat: 7:00 AM - 6:30 PM'}</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-stone-300 hover:text-white underline"
            >
              Staff Login
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="text-stone-300 hover:text-white underline"
            >
              Join Staff
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
