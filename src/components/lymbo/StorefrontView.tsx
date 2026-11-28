import React, { useEffect, useState, useCallback } from 'react';
import {
  ShoppingBag,
  Phone,
  MapPin,
  Download,
  Search,
  Lock,
  UserPlus,
  ShieldCheck,
  Package,
  LogOut,
  MessageCircle,
  BellRing,
} from 'lucide-react';
import { apiFetch, setStoredCustomerToken } from '../../utils/lymboApi';
import {
  extractSafeUserPhone,
  subscribeToPriceDropAlerts,
  validatePriceDropPhone,
} from '../../services/storefrontService';
import { CustomerTestimonials } from './CustomerTestimonials';
import { OrderTrackingSection } from './OrderTrackingSection';
import { ProductCatalogSection } from './ProductCatalogSection';
import { OrderSummaryDrawer, type OrderSummaryCartItem } from './OrderSummaryDrawer';
import { LoyaltyRewardsSection, type CustomerReferralRow } from './LoyaltyRewardsSection';
import { SeasonalOffersBanner } from './SeasonalOffersBanner';
import { FaqAccordionSection } from './FaqAccordionSection';
import { WholesaleCalculatorModal } from './WholesaleCalculatorModal';
import {
  BrowserPushAlertsModal,
  LivePushAlertToastStack,
  useEggGradePushNotifications,
  type LivePushNotificationItem,
} from './BrowserPushAlertsModal';
import { registerMockOrderTracking } from '../../services/mockOrderTracking';
import lymboLogoUrl from '../../assets/images/lymbo_logo.svg';
import heroEggsImg from '../../assets/images/fresh_egg_trays_mombasa_1792259392211.jpg';
import {
  DEFAULT_MOMBASA_DELIVERY_AREAS,
  MOMBASA_DELIVERY_COSTS,
  SESSION_ORDERS_KEY,
  type CatalogData,
  type CustomerAccount,
  type DeliveryArea,
  type OrderReceiptData,
  type PriceDropSuccessData,
  type PublicOrderRow,
  type ReorderReceiptData,
  type StorefrontViewProps,
} from './storefront/storefrontTypes';
import { PriceDropAlertSection } from './storefront/PriceDropAlertSection';
import { StorefrontOrderSection } from './storefront/StorefrontOrderSection';
import { CustomerAuthGate } from './storefront/CustomerAuthGate';
import { CustomerOrdersDashboard } from './storefront/CustomerOrdersDashboard';
import { GuestOrderTrackerView } from './storefront/GuestOrderTrackerView';
import {
  StorefrontFooter,
  StorefrontSupportDesk,
} from './storefront/StorefrontSupportFooter';

export {
  DEFAULT_MOMBASA_DELIVERY_AREAS,
  MOMBASA_DELIVERY_COSTS,
  type StorefrontViewProps,
};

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
  const [customerEmail, setCustomerEmail] = useState('');
  const [area, setArea] = useState('Nyali');
  const [address, setAddress] = useState('');
  const [quantity, setQuantity] = useState(2);
  const [paymentMethod, setPaymentMethod] = useState<'mpesa' | 'cod'>('mpesa');
  const [notes, setNotes] = useState('');
  const [orderReferralCode, setOrderReferralCode] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<OrderReceiptData | null>(null);

  // Order History & Customer Account state
  const [historyMode, setHistoryMode] = useState<'account' | 'tracker'>('account');
  const [customerAccount, setCustomerAccount] = useState<CustomerAccount | null>(null);
  const [checkingCustomerAuth, setCheckingCustomerAuth] = useState(true);
  const [customerAuthTab, setCustomerAuthTab] = useState<'login' | 'register'>('login');
  const [custLoginEmail, setCustLoginEmail] = useState('');
  const [custLoginPassword, setCustLoginPassword] = useState('');
  const [custRegName, setCustRegName] = useState('');
  const [custRegEmail, setCustRegEmail] = useState('');
  const [custRegPhone, setCustRegPhone] = useState('');
  const [custRegArea, setCustRegArea] = useState('Nyali');
  const [custRegAddress, setCustRegAddress] = useState('');
  const [custRegType, setCustRegType] = useState<'retail' | 'institution'>('retail');
  const [custRegPassword, setCustRegPassword] = useState('');
  const [custRegReferralCode, setCustRegReferralCode] = useState('');
  const [custAuthLoading, setCustAuthLoading] = useState(false);
  const [custAuthError, setCustAuthError] = useState<string | null>(null);

  // Refer-a-Friend state
  const [customerReferrals, setCustomerReferrals] = useState<CustomerReferralRow[]>([]);
  const [referralCodeState, setReferralCodeState] = useState<string>('');
  const [referralBonusPoints, setReferralBonusPoints] = useState<number>(0);

  // Notify Me of Price Drops (WhatsApp) state
  const [priceDropPhone, setPriceDropPhone] = useState('');
  const [priceDropSku, setPriceDropSku] = useState('all-eggs');
  const [priceDropMinDrop, setPriceDropMinDrop] = useState(20);
  const [submittingPriceDrop, setSubmittingPriceDrop] = useState(false);
  const [priceDropError, setPriceDropError] = useState<string | null>(null);
  const [priceDropSuccess, setPriceDropSuccess] = useState<PriceDropSuccessData | null>(null);

  const [customerOrders, setCustomerOrders] = useState<PublicOrderRow[]>([]);
  const [loadingCustomerOrders, setLoadingCustomerOrders] = useState(false);
  const [customerOrdersError, setCustomerOrdersError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [selectedCustomerOrderId, setSelectedCustomerOrderId] = useState<number | null>(null);
  const [reorderingOrderId, setReorderingOrderId] = useState<number | null>(null);
  const [reorderError, setReorderError] = useState<string | null>(null);
  const [reorderReceipt, setReorderReceipt] = useState<ReorderReceiptData | null>(null);

  // Public Order Reference Tracker state
  const [lookupQuery, setLookupQuery] = useState('');
  const [historyOrders, setHistoryOrders] = useState<PublicOrderRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [hasSearchedHistory, setHasSearchedHistory] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [liveRefresh, setLiveRefresh] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  // Client M-Pesa transaction code sharing state (required before dispatch)
  const [mpesaCodeDrafts, setMpesaCodeDrafts] = useState<Record<string, string>>({});
  const [submittingMpesaOrder, setSubmittingMpesaOrder] = useState<string | null>(null);
  const [mpesaFeedback, setMpesaFeedback] = useState<Record<string, { type: 'ok' | 'err'; text: string }>>({});

  // Quick Support Ticket state
  const [supportName, setSupportName] = useState('');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportSubmitted, setSupportSubmitted] = useState<string | null>(null);

  // Order Summary Drawer, Wholesale Calculator Modal & Catalog Search state
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [summaryItems, setSummaryItems] = useState<OrderSummaryCartItem[]>([]);
  const [isSummaryDrawerOpen, setIsSummaryDrawerOpen] = useState(false);
  const [isWholesaleModalOpen, setIsWholesaleModalOpen] = useState(false);

  const handleAddSummaryItem = useCallback((item: Omit<OrderSummaryCartItem, 'quantity'>) => {
    setSummaryItems((prev) => {
      const existing = prev.find((row) => row.id === item.id);
      if (existing) {
        return prev.map((row) =>
          row.id === item.id ? { ...row, quantity: row.quantity + 1 } : row
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  }, []);

  const handleUpdateSummaryQuantity = useCallback((id: string, nextQuantity: number) => {
    setSummaryItems((prev) =>
      nextQuantity <= 0
        ? prev.filter((row) => row.id !== id)
        : prev.map((row) => (row.id === id ? { ...row, quantity: nextQuantity } : row))
    );
  }, []);

  const handleRemoveSummaryItem = useCallback((id: string) => {
    setSummaryItems((prev) => prev.filter((row) => row.id !== id));
  }, []);

  const handleClearSummaryItems = useCallback(() => {
    setSummaryItems([]);
  }, []);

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

  const [isPushModalOpen, setIsPushModalOpen] = useState(false);
  const {
    permissionState: pushPermissionState,
    isActive: pushAlertsActive,
    selectedGrades: pushSelectedGrades,
    setSelectedGrades: setPushSelectedGrades,
    selectedAlertTypes: pushSelectedAlertTypes,
    setSelectedAlertTypes: setPushSelectedAlertTypes,
    recentNotifications: pushRecentNotifications,
    liveToasts: pushLiveToasts,
    dismissToast: dismissPushToast,
    saving: savingPushSub,
    notice: pushNotice,
    setNotice: setPushNotice,
    requestBrowserPermissionAndSave,
    pausePushAlerts,
  } = useEggGradePushNotifications(
    () => {
      void loadCatalog();
    },
    () => {
      void loadCatalog();
    }
  );

  const handlePushNotificationAction = useCallback((notif: LivePushNotificationItem) => {
    setReceipt(null);
    if (notif.productId === 'jumbo-lpo-tray') {
      setCustomerType('institution');
      setQuantity(20);
    } else if (notif.productId === 'bulk-12-tray-crate') {
      setCustomerType('retail');
      setQuantity(12);
    } else {
      setCustomerType('retail');
      setQuantity(2);
    }
    setNotes(
      notif.promoCode
        ? `Apply Flash Sale ${notif.promoCode} — ${notif.productName}`
        : `${notif.title}`
    );
    document.getElementById('order-now')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Immediately reload storefront pricing when admin updates prices in the same window or SSE stream
  useEffect(() => {
    const handlePricingUpdated = () => {
      void loadCatalog();
    };
    window.addEventListener('lymbo:pricing-updated', handlePricingUpdated);
    return () => {
      window.removeEventListener('lymbo:pricing-updated', handlePricingUpdated);
    };
  }, [loadCatalog]);

  // Keep active Order Summary Drawer items synced with live admin-published unit prices
  useEffect(() => {
    if (!catalog) return;
    const retail = catalog.pricing.retail;
    const inst = catalog.pricing.institution;
    const skuMap = catalog.skuPrices || {};
    const resolvedUnitPrices: Record<string, number> = {
      'grade-a-retail-tray': skuMap['grade-a-retail-tray'] ?? retail,
      'jumbo-lpo-tray': skuMap['jumbo-lpo-tray'] ?? inst,
      'kienyeji-free-range': skuMap['kienyeji-free-range'] ?? Math.round(retail * 1.4),
      'bulk-12-tray-crate': skuMap['bulk-12-tray-crate'] ?? retail * 12,
      'plastic-empty-trays-60': skuMap['plastic-empty-trays-60'] ?? 6000,
      'pulp-carrier-trays': skuMap['pulp-carrier-trays'] ?? 3000,
      'corrugated-egg-cartons': skuMap['corrugated-egg-cartons'] ?? 1850,
    };
    setSummaryItems((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((row) => {
        const latestPrice = resolvedUnitPrices[row.id];
        if (latestPrice == null || latestPrice === row.unitPriceKes) return row;
        changed = true;
        let nextUnitLabel = row.unitLabel;
        if (row.id === 'plastic-empty-trays-60' || row.id === 'pulp-carrier-trays') {
          const perTray = Math.round((latestPrice / 60) * 100) / 100;
          nextUnitLabel = `per 60-tray bundle (KES ${perTray}/tray)`;
        }
        return { ...row, unitPriceKes: latestPrice, unitLabel: nextUnitLabel };
      });
      return changed ? next : prev;
    });
  }, [catalog]);

  const applyCustomerPrefill = useCallback((cust: CustomerAccount | null | undefined) => {
    if (!cust) return;
    const safePhone = extractSafeUserPhone(cust);
    setCustomerName((prev) => prev || cust?.name || '');
    setCustomerPhone((prev) => prev || safePhone);
    setCustomerEmail((prev) => prev || cust?.email || '');
    setPriceDropPhone((prev) => prev || safePhone);
    if (cust?.area) setArea(cust.area);
    if (cust?.address) setAddress((prev) => prev || cust.address || '');
    setCustomerType(cust?.type === 'institution' ? 'institution' : 'retail');
    if (cust?.referralCode) setReferralCodeState(cust.referralCode);
    if (typeof cust?.referralBonusPoints === 'number') {
      setReferralBonusPoints(cust.referralBonusPoints);
    }
  }, []);

  const loadCustomerReferrals = useCallback(async () => {
    try {
      const res = await apiFetch<{
        referralCode: string;
        referralBonusPoints: number;
        referrals: CustomerReferralRow[];
      }>('/api/customer/referrals');
      if (res?.referralCode) setReferralCodeState(res.referralCode);
      setReferralBonusPoints(Number(res?.referralBonusPoints || 0));
      setCustomerReferrals(res?.referrals || []);
    } catch {
      // ignore if signed out
    }
  }, []);

  const handleInviteFriend = useCallback(
    async (payload: { friend_name: string; friend_contact: string; friend_area: string }) => {
      const res = await apiFetch<{
        referralCode: string;
        invite: CustomerReferralRow | null;
      }>('/api/customer/referrals/invite', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadCustomerReferrals();
      return res;
    },
    [loadCustomerReferrals]
  );

  const retailPrice = catalog?.pricing.retail ?? 500;
  const instPrice = catalog?.pricing.institution ?? 650;
  const activeUnitPrice = customerType === 'institution' ? instPrice : retailPrice;
  const deliveryAreas: DeliveryArea[] =
    catalog?.deliveryAreas && catalog.deliveryAreas.length > 0
      ? catalog.deliveryAreas.map((zone) => ({
          ...zone,
          fee: MOMBASA_DELIVERY_COSTS[zone.area] ?? zone.fee,
        }))
      : DEFAULT_MOMBASA_DELIVERY_AREAS;
  const selectedAreaObj =
    deliveryAreas.find((a) => a.area === area) ||
    DEFAULT_MOMBASA_DELIVERY_AREAS.find((a) => a.area === area) ||
    DEFAULT_MOMBASA_DELIVERY_AREAS[2];
  const deliveryFee = MOMBASA_DELIVERY_COSTS[selectedAreaObj.area] ?? selectedAreaObj.fee;
  const subtotal = quantity * activeUnitPrice;
  const grandTotal = subtotal + deliveryFee;
  const whatsappNo = catalog?.business.whatsappNumber || '254727811266';

  const handlePriceDropSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setPriceDropError(null);
    setPriceDropSuccess(null);

    const parsedPhone = validatePriceDropPhone(priceDropPhone, customerAccount);
    if ('error' in parsedPhone) {
      setPriceDropError(parsedPhone.error);
      return;
    }

    setSubmittingPriceDrop(true);
    try {
      const subscription = await subscribeToPriceDropAlerts({
        phoneInput: parsedPhone.e164,
        fallbackUser: customerAccount,
        skuId: priceDropSku,
        minDropKes: priceDropMinDrop,
        defaultSkuPrice: retailPrice,
      });

      setPriceDropPhone(subscription.phone);
      setPriceDropSuccess(subscription);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not register price drop alert';
      setPriceDropError(msg || 'Could not register price drop alert');
    } finally {
      setSubmittingPriceDrop(false);
    }
  };

  // Capture ?ref=LYMBO-... referral link parameter on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('ref');
      if (ref && ref.trim()) {
        const cleanRef = ref.trim().toUpperCase();
        setOrderReferralCode(cleanRef);
        setCustRegReferralCode(cleanRef);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadCustomerOrders = useCallback(
    async (filterOverride?: 'all' | 'active' | 'delivered' | 'cancelled') => {
      const activeFilter = filterOverride ?? statusFilter;
      setLoadingCustomerOrders(true);
      setCustomerOrdersError(null);
      try {
        const res = await apiFetch<{ orders: PublicOrderRow[]; customer: CustomerAccount }>(
          `/api/customer/orders?status=${encodeURIComponent(activeFilter)}`
        );
        const rows = res.orders || [];
        setCustomerOrders(rows);
        setSelectedCustomerOrderId((prev) =>
          prev && rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? null
        );
        if (res.customer) {
          setCustomerAccount(res.customer);
          if (res.customer.referralCode) setReferralCodeState(res.customer.referralCode);
          if (typeof res.customer.referralBonusPoints === 'number') {
            setReferralBonusPoints(res.customer.referralBonusPoints);
          }
        }
        setLastSynced(new Date());
      } catch (err: any) {
        if (err?.status === 401) {
          setStoredCustomerToken(null);
          setCustomerAccount(null);
          setCustomerOrders([]);
          setCustomerReferrals([]);
          setReferralCodeState('');
          setReferralBonusPoints(0);
        } else {
          setCustomerOrdersError(err?.message || 'Unable to load your order history');
        }
      } finally {
        setLoadingCustomerOrders(false);
      }
    },
    [statusFilter]
  );

  // Restore authenticated customer session on mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await apiFetch<{ authenticated: boolean; customer: CustomerAccount | null }>(
          '/api/customer/me'
        );
        if (!active) return;
        if (me?.authenticated && me.customer) {
          setCustomerAccount(me.customer);
          applyCustomerPrefill(me.customer);
          await Promise.all([loadCustomerOrders('all'), loadCustomerReferrals()]);
        }
      } catch {
        // Silent fallback to signed-out state
      } finally {
        if (active) setCheckingCustomerAuth(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyCustomerPrefill, loadCustomerOrders, loadCustomerReferrals]);

  const fetchOrderHistory = useCallback(async (queryInput?: string) => {
    const raw = (queryInput ?? lookupQuery).trim();
    if (!raw) return;
    setLoadingHistory(true);
    setHasSearchedHistory(true);
    setLastSearchedQuery(raw);
    try {
      const upper = raw.toUpperCase();
      const isRef =
        upper.startsWith('SO-') ||
        upper.startsWith('LV-') ||
        upper.startsWith('INV-') ||
        /[A-Z]/i.test(raw);
      const url = isRef
        ? `/api/public/orders?ref=${encodeURIComponent(upper)}`
        : `/api/public/orders?phone=${encodeURIComponent(raw)}`;
      const res = await apiFetch<{ orders: PublicOrderRow[] }>(url);
      const rows = res.orders || [];
      setHistoryOrders(rows);
      setSelectedOrderId(rows.length > 0 ? rows[0].id : null);
      setLastSynced(new Date());
      try {
        sessionStorage.setItem(SESSION_ORDERS_KEY, raw);
      } catch {
        // ignore
      }
    } catch {
      setHistoryOrders([]);
      setSelectedOrderId(null);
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
    if (!liveRefresh) return;
    if (historyMode === 'account' && customerAccount) {
      const timer = window.setInterval(() => {
        void loadCustomerOrders();
        void loadCatalog();
      }, 30_000);
      return () => window.clearInterval(timer);
    }
    if (historyMode === 'tracker' && lookupQuery.trim()) {
      const timer = window.setInterval(() => {
        void fetchOrderHistory(lookupQuery);
        void loadCatalog();
      }, 30_000);
      return () => window.clearInterval(timer);
    }
  }, [liveRefresh, historyMode, customerAccount, lookupQuery, loadCustomerOrders, fetchOrderHistory, loadCatalog]);

  const handleCustomerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustAuthLoading(true);
    setCustAuthError(null);
    try {
      const res = await apiFetch<{ token: string; customer: CustomerAccount }>('/api/customer/login', {
        method: 'POST',
        body: JSON.stringify({
          email: custLoginEmail.trim(),
          password: custLoginPassword,
        }),
      });
      if (res.token) setStoredCustomerToken(res.token);
      setCustomerAccount(res.customer);
      applyCustomerPrefill(res.customer);
      setCustLoginPassword('');
      setStatusFilter('all');
      await Promise.all([loadCustomerOrders('all'), loadCustomerReferrals()]);
    } catch (err: any) {
      setCustAuthError(err?.message || 'Sign in failed');
    } finally {
      setCustAuthLoading(false);
    }
  };

  const handleCustomerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustAuthLoading(true);
    setCustAuthError(null);
    try {
      const res = await apiFetch<{ token: string; customer: CustomerAccount }>('/api/customer/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: custRegName.trim(),
          email: custRegEmail.trim(),
          phone: custRegPhone.trim(),
          area: custRegArea,
          address: custRegAddress.trim(),
          customer_type: custRegType,
          password: custRegPassword,
          referral_code: custRegReferralCode.trim().toUpperCase() || undefined,
        }),
      });
      if (res.token) setStoredCustomerToken(res.token);
      setCustomerAccount(res.customer);
      applyCustomerPrefill(res.customer);
      setCustRegPassword('');
      setStatusFilter('all');
      await Promise.all([loadCustomerOrders('all'), loadCustomerReferrals()]);
    } catch (err: any) {
      setCustAuthError(err?.message || 'Unable to create customer account');
    } finally {
      setCustAuthLoading(false);
    }
  };

  const handleCustomerLogout = async () => {
    try {
      await apiFetch('/api/customer/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setStoredCustomerToken(null);
      setCustomerAccount(null);
      setCustomerOrders([]);
      setCustomerReferrals([]);
      setReferralCodeState('');
      setReferralBonusPoints(0);
      setSelectedCustomerOrderId(null);
      setReorderReceipt(null);
      setReorderError(null);
    }
  };

  const handleReorder = async (ord: PublicOrderRow) => {
    setReorderingOrderId(ord.id);
    setReorderError(null);
    setReorderReceipt(null);
    try {
      const res = await apiFetch<{
        order: PublicOrderRow & { trays: number; total: number; customer_area?: string };
        deliveryFeeEstimate: number;
        tracking_number: string;
        invoice_number: string;
        reordered_from: string;
      }>(`/api/customer/orders/${ord.id}/reorder`, {
        method: 'POST',
        body: JSON.stringify({
          area: ord.area || customerAccount?.area || area,
          address: ord.address || customerAccount?.address || '',
          payment_method: ord.payment_method === 'cod' ? 'cod' : 'mpesa',
        }),
      });
      const fee = Number(res.order?.transport_fee ?? res.deliveryFeeEstimate ?? 100);
      const eggsSub = Number(res.order?.eggs_subtotal ?? (Number(res.order?.total ?? ord.total) - fee));
      const fullTotal = Number(res.order?.total ?? eggsSub + fee);
      setReorderReceipt({
        order_number: res.order.order_number,
        tracking_number: res.tracking_number,
        invoice_number: res.invoice_number,
        reordered_from: res.reordered_from || ord.order_number,
        eggsSubtotal: Math.max(0, eggsSub),
        total: fullTotal,
        deliveryFeeEstimate: fee,
        trays: Number(res.order.trays ?? ord.trays),
        area: res.order.customer_area || ord.area || customerAccount?.area || 'Nyali',
      });
      setStatusFilter('all');
      await Promise.all([loadCustomerOrders('all'), loadCatalog()]);
      if (res.order?.id) {
        setSelectedCustomerOrderId(res.order.id);
      }
    } catch (err: any) {
      setReorderError(err?.message || 'Unable to reorder items');
    } finally {
      setReorderingOrderId(null);
    }
  };

  const handleCustomizeReorder = (ord: PublicOrderRow) => {
    setReceipt(null);
    if (customerAccount) {
      setCustomerName(customerAccount?.name || '');
      setCustomerPhone(extractSafeUserPhone(customerAccount));
    } else {
      setCustomerName(ord?.customer_name || '');
      setCustomerPhone(ord?.customer_phone || '');
    }
    if (ord.area) setArea(ord.area);
    if (ord.address) setAddress(ord.address);
    if (ord.customer_type === 'institution' || ord.customer_type === 'retail') {
      setCustomerType(ord.customer_type);
    }
    setQuantity(Math.max(1, Number(ord.trays || 1)));
    setPaymentMethod(ord.payment_method === 'cod' ? 'cod' : 'mpesa');
    setNotes(`Reorder items from ${ord.order_number}`);
    const orderSection = document.getElementById('order-now');
    orderSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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
          customer_email: customerEmail.trim() || undefined,
          customer_type: customerType,
          area,
          address: address.trim(),
          quantity,
          payment_method: paymentMethod,
          notes: notes.trim(),
          referral_code: orderReferralCode.trim().toUpperCase() || undefined,
        }),
      });

      const orderNo = res.order?.order_number || 'SO-NEW';
      registerMockOrderTracking({
        orderNumber: orderNo,
        customerName: customerName.trim(),
        mombasaZone: area,
        trays: quantity,
      });
      const fee = Number(res.order?.transport_fee ?? res.deliveryFeeEstimate ?? deliveryFee);
      const eggsSub = Number(res.order?.eggs_subtotal ?? subtotal);
      const fullTotal = Number(res.order?.total ?? eggsSub + fee);
      setReceipt({
        order_number: orderNo,
        tracking_number: res.tracking_number,
        invoice_number: res.invoice_number,
        eggsSubtotal: eggsSub,
        total: fullTotal,
        deliveryFeeEstimate: fee,
        trays: quantity,
        area,
        customerName: customerName.trim(),
      });

      try {
        sessionStorage.setItem(SESSION_ORDERS_KEY, orderNo);
      } catch {
        // ignore
      }
      setLookupQuery(orderNo);
      await Promise.all([
        loadCatalog(),
        fetchOrderHistory(orderNo),
        customerAccount ? loadCustomerOrders('all') : Promise.resolve(),
        customerAccount ? loadCustomerReferrals() : Promise.resolve(),
      ]);
    } catch (err: any) {
      setOrderError(err?.message || 'Unable to place order');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const activeHistoryList =
    historyMode === 'account' && customerAccount ? customerOrders : historyOrders;

  const handleSubmitOrderMpesaCode = async (
    orderNumber: string,
    sharedVia: 'portal' | 'whatsapp' = 'portal'
  ) => {
    const cleanCode = (mpesaCodeDrafts[orderNumber] || '').trim().toUpperCase();
    if (!cleanCode) {
      setMpesaFeedback((prev) => ({
        ...prev,
        [orderNumber]: {
          type: 'err',
          text: 'Enter your M-Pesa transaction code (e.g. UJK92817XP) before submitting.',
        },
      }));
      return;
    }

    setSubmittingMpesaOrder(orderNumber);
    setMpesaFeedback((prev) => {
      const next = { ...prev };
      delete next[orderNumber];
      return next;
    });
    try {
      const res = await apiFetch<{
        ok: boolean;
        mpesa_transaction_code: string;
        mpesa_code_shared_via: string;
        message?: string;
      }>('/api/public/orders/mpesa-code', {
        method: 'POST',
        body: JSON.stringify({
          order_number: orderNumber,
          mpesa_code: cleanCode,
          shared_via: sharedVia,
        }),
      });
      setMpesaFeedback((prev) => ({
        ...prev,
        [orderNumber]: {
          type: 'ok',
          text:
            res.message ||
            `M-Pesa code ${res.mpesa_transaction_code} shared via ${res.mpesa_code_shared_via}. Dispatch is now unlocked!`,
        },
      }));
      await Promise.all([
        customerAccount ? loadCustomerOrders() : Promise.resolve(),
        lookupQuery.trim() ? fetchOrderHistory(lookupQuery) : fetchOrderHistory(orderNumber),
      ]);
    } catch (err: any) {
      setMpesaFeedback((prev) => ({
        ...prev,
        [orderNumber]: {
          type: 'err',
          text: err?.message || 'Unable to record M-Pesa transaction code.',
        },
      }));
    } finally {
      setSubmittingMpesaOrder(null);
    }
  };

  const handleDownloadCsv = () => {
    if (!activeHistoryList.length) return;
    const headers = ['Date', 'Order Ref', 'Customer', 'Area', 'Quantity (Trays)', 'Amount (KES)', 'Status'];
    const rows = activeHistoryList.map((o) => [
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

  const whatsappRapidOrderHref = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
    [
      'Hello Lymbo Ventures, I would like to place a rapid egg order:',
      `Quantity: ${quantity} tray(s) (30-egg Grade A)`,
      `Tier: ${customerType === 'institution' ? 'Institutional / LPO' : 'Retail'}`,
      `Mombasa Zone: ${area}${address ? ` (${address})` : ''}`,
      `Payment: ${paymentMethod === 'cod' ? 'Cash on Delivery' : 'M-Pesa Paybill (details sent upon approval)'}`,
      `Estimated Total: KES ${grandTotal.toLocaleString()} (incl. KES ${deliveryFee.toLocaleString()} delivery)`,
      `Customer: ${customerName || customerAccount?.name || 'Mombasa Client'}`,
    ].join('\n')
  )}`;

  const whatsappSupportFeedbackHref = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
    [
      'Hello Lymbo Ventures Customer Support,',
      'I would like to ask a question or share feedback / report an issue:',
      `Client: ${customerName || customerAccount?.name || 'Mombasa Client'}`,
      `Mombasa Zone: ${area}`,
      'Details: ',
    ].join('\n')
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
            <a href="#product-catalog" className="hover:text-[#145A32] transition-colors whitespace-nowrap shrink-0">
              Catalog
            </a>
            <a href="#order-now" className="hover:text-[#145A32] transition-colors whitespace-nowrap shrink-0">
              Order Eggs
            </a>
            <a href="#order-tracking" className="hover:text-[#145A32] transition-colors whitespace-nowrap shrink-0">
              Track Order
            </a>
            <a href="#mombasa-testimonials" className="hover:text-[#145A32] transition-colors whitespace-nowrap shrink-0">
              Client Reviews
            </a>
            <a href="#loyalty-rewards" className="hover:text-[#145A32] transition-colors whitespace-nowrap shrink-0">
              Rewards
            </a>
            <a href="#order-history" className="hover:text-[#145A32] transition-colors whitespace-nowrap shrink-0">
              Order History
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

      {/* Top Seasonal Offers Banner */}
      <SeasonalOffersBanner
        onApplyPromo={(promoCode, offerTitle) => {
          setReceipt(null);
          setNotes(`Apply Promo ${promoCode || offerTitle}`);
          document.getElementById('order-now')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />

      {/* Hero Section */}
      <section className="relative bg-[#0E3F23] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F5B700]">
              <MapPin className="w-3.5 h-3.5" />
              <span>Mombasa County Direct Farm Supply · Same-Day Delivery</span>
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

      {/* Main Content: Catalog, Order Form + Delivery Zones */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-12 space-y-16">
        <div className="space-y-5">
          {/* Storefront Product Catalog Search Bar */}
          <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search Product Catalog by product name or egg grade"
                data-testid="catalog-search-input"
                value={catalogSearchQuery}
                onChange={(e) => setCatalogSearchQuery(e.target.value)}
                placeholder="Search products or egg grades (e.g. Grade A, Kienyeji, Plastic Trays, Molded Pulp)..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm bg-[#FAFAF6] border border-stone-300 rounded-lg focus:outline-none focus:bg-white focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
            {catalogSearchQuery.trim() && (
              <button
                type="button"
                onClick={() => setCatalogSearchQuery('')}
                className="min-h-[44px] px-4 py-2 border border-stone-300 hover:border-[#145A32] text-stone-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Clear Search
              </button>
            )}
            <a
              href="#price-drop-alerts"
              className="min-h-[44px] px-4 py-2 border border-stone-300 hover:border-[#145A32] hover:text-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <BellRing className="w-3.5 h-3.5 text-[#145A32]" />
              <span>Notify Me of Price Drops</span>
            </a>
          </div>

          <ProductCatalogSection
            retailPrice={retailPrice}
            institutionPrice={instPrice}
            skuPrices={catalog?.skuPrices}
            stockTrays={catalog?.stockTrays}
            skuStock={catalog?.skuStock}
            defaultAlertContact={customerAccount?.phone || customerAccount?.email || customerPhone || ''}
            searchQuery={catalogSearchQuery}
            onClearSearch={() => setCatalogSearchQuery('')}
            summaryItems={summaryItems}
            onAddSummaryItem={handleAddSummaryItem}
            onUpdateSummaryQuantity={handleUpdateSummaryQuantity}
            onOpenSummaryDrawer={() => setIsSummaryDrawerOpen(true)}
            onOpenWholesaleCalculator={() => setIsWholesaleModalOpen(true)}
            pushAlertsActive={pushAlertsActive}
            pushAlertsCount={pushSelectedGrades.length}
            onOpenPushAlerts={(preselectGradeId) => {
              setPushNotice(null);
              if (preselectGradeId && !pushSelectedGrades.includes(preselectGradeId)) {
                setPushSelectedGrades([...pushSelectedGrades, preselectGradeId]);
              }
              setIsPushModalOpen(true);
            }}
            onSelectEggOrder={({ customerType: nextTier, quantity: nextQty, note }) => {
              setReceipt(null);
              setCustomerType(nextTier);
              setQuantity(nextQty);
              if (note) setNotes(note);
              document.getElementById('order-now')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            onInquireSupplyItem={(itemName, priceKes) => {
              setSupportSubmitted(null);
              setSupportSubject(`Supply order request: ${itemName} (KES ${priceKes.toLocaleString()})`);
              document.getElementById('support-desk')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />

          <PriceDropAlertSection
            catalog={catalog}
            retailPrice={retailPrice}
            instPrice={instPrice}
            priceDropPhone={priceDropPhone}
            setPriceDropPhone={setPriceDropPhone}
            priceDropSku={priceDropSku}
            setPriceDropSku={setPriceDropSku}
            priceDropMinDrop={priceDropMinDrop}
            setPriceDropMinDrop={setPriceDropMinDrop}
            submittingPriceDrop={submittingPriceDrop}
            priceDropError={priceDropError}
            priceDropSuccess={priceDropSuccess}
            onSubmit={handlePriceDropSubscribe}
          />
        </div>

        <StorefrontOrderSection
          customerType={customerType}
          setCustomerType={setCustomerType}
          customerName={customerName}
          setCustomerName={setCustomerName}
          customerPhone={customerPhone}
          setCustomerPhone={setCustomerPhone}
          customerEmail={customerEmail}
          setCustomerEmail={setCustomerEmail}
          area={area}
          setArea={setArea}
          address={address}
          setAddress={setAddress}
          quantity={quantity}
          setQuantity={setQuantity}
          paymentMethod={paymentMethod}
          setPaymentMethod={setPaymentMethod}
          notes={notes}
          setNotes={setNotes}
          orderReferralCode={orderReferralCode}
          setOrderReferralCode={setOrderReferralCode}
          submittingOrder={submittingOrder}
          orderError={orderError}
          receipt={receipt}
          setReceipt={setReceipt}
          retailPrice={retailPrice}
          instPrice={instPrice}
          activeUnitPrice={activeUnitPrice}
          deliveryAreas={deliveryAreas}
          selectedAreaObj={selectedAreaObj}
          deliveryFee={deliveryFee}
          subtotal={subtotal}
          grandTotal={grandTotal}
          whatsappNo={whatsappNo}
          whatsappCheckoutHref={whatsappCheckoutHref}
          customerAccount={customerAccount}
          setHistoryMode={setHistoryMode}
          setLookupQuery={setLookupQuery}
          fetchOrderHistory={fetchOrderHistory}
          onOpenWholesaleModal={() => setIsWholesaleModalOpen(true)}
          onOrderSubmit={handleOrderSubmit}
        />

        {/* Order Tracking Status Display & Smart Order Status Alerts */}
        <OrderTrackingSection
          externalOrderNumber={receipt?.order_number ?? null}
          customerPhone={customerAccount?.phone || customerPhone}
          initialOptIn={customerAccount?.whatsappOptIn}
          initialStages={customerAccount?.whatsappStages}
          isCustomerSignedIn={Boolean(customerAccount)}
          onCustomerNotificationsUpdated={(optIn, stages, nextPhone) => {
            setCustomerAccount((prev) =>
              prev
                ? {
                    ...prev,
                    whatsappOptIn: optIn,
                    whatsappStages: stages,
                    phone: nextPhone || prev.phone,
                  }
                : prev
            );
          }}
        />

        {/* Mombasa Client Testimonials */}
        <CustomerTestimonials
          onSelectZone={(selectedZone) => {
            setArea(selectedZone);
            const orderEl = document.getElementById('order-now');
            orderEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />

        {/* Loyalty Rewards & Refer-a-Friend Program */}
        <LoyaltyRewardsSection
          customerAccount={customerAccount}
          orders={customerOrders}
          guestTrackedOrders={historyOrders}
          referralCode={customerAccount?.referralCode || referralCodeState}
          referralBonusPoints={customerAccount?.referralBonusPoints ?? referralBonusPoints}
          referrals={customerReferrals}
          deliveryAreas={deliveryAreas.map((d) => d.area)}
          whatsappNo={whatsappNo}
          onInviteFriend={handleInviteFriend}
          onOrderMore={() => {
            document.getElementById('order-now')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          onScrollToAccountLogin={() => {
            setHistoryMode('account');
            document.getElementById('order-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          onLoadDemoCustomer={() => {
            setHistoryMode('account');
            setCustomerAuthTab('login');
            setCustLoginEmail('fatma@coastal.ke');
            setCustLoginPassword('');
            setCustAuthError(null);
            document.getElementById('order-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />

        {/* Customer Order History & Reorder Portal */}
        <section id="order-history" className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-stone-200">
            <div>
              <h2 className="font-display text-2xl font-bold text-stone-900 flex items-center gap-2.5">
                <Package className="w-6 h-6 text-[#145A32]" />
                <span>Order History</span>
              </h2>
              <p className="text-sm text-stone-500 mt-0.5">
                {customerAccount
                  ? `Signed in as ${customerAccount.name} · View past orders, live Mombasa dispatch status, and reorder items in one click`
                  : 'Sign in to your customer account to view past orders, track delivery progress, and reorder items'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Mode Switcher */}
              <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg min-h-[40px]">
                <button
                  type="button"
                  onClick={() => setHistoryMode('account')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    historyMode === 'account'
                      ? 'bg-white text-[#145A32] shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  My Order History
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryMode('tracker')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    historyMode === 'tracker'
                      ? 'bg-white text-[#145A32] shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Track by Reference
                </button>
              </div>

              {(customerAccount || historyMode === 'tracker') && (
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-stone-200 rounded-lg bg-stone-50 cursor-pointer text-xs font-semibold text-stone-700 select-none min-h-[40px] whitespace-nowrap shrink-0">
                  <input
                    type="checkbox"
                    checked={liveRefresh}
                    onChange={(e) => setLiveRefresh(e.target.checked)}
                    className="accent-[#145A32] w-4 h-4 rounded"
                  />
                  <span>Live Refresh (30s)</span>
                </label>
              )}

              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={!activeHistoryList.length}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-stone-300 hover:border-[#145A32] disabled:opacity-40 text-stone-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>

              {customerAccount && (
                <button
                  type="button"
                  onClick={handleCustomerLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-stone-300 hover:border-rose-300 hover:text-rose-700 text-stone-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>

          {historyMode === 'account' ? (
            checkingCustomerAuth ? (
              <div className="py-12 text-center text-sm text-stone-500">
                Checking customer session...
              </div>
            ) : !customerAccount ? (
              <CustomerAuthGate
                customerAuthTab={customerAuthTab}
                setCustomerAuthTab={setCustomerAuthTab}
                custAuthError={custAuthError}
                setCustAuthError={setCustAuthError}
                custAuthLoading={custAuthLoading}
                custLoginEmail={custLoginEmail}
                setCustLoginEmail={setCustLoginEmail}
                custLoginPassword={custLoginPassword}
                setCustLoginPassword={setCustLoginPassword}
                custRegName={custRegName}
                setCustRegName={setCustRegName}
                custRegPhone={custRegPhone}
                setCustRegPhone={setCustRegPhone}
                custRegEmail={custRegEmail}
                setCustRegEmail={setCustRegEmail}
                custRegPassword={custRegPassword}
                setCustRegPassword={setCustRegPassword}
                custRegArea={custRegArea}
                setCustRegArea={setCustRegArea}
                custRegType={custRegType}
                setCustRegType={setCustRegType}
                custRegAddress={custRegAddress}
                setCustRegAddress={setCustRegAddress}
                custRegReferralCode={custRegReferralCode}
                setCustRegReferralCode={setCustRegReferralCode}
                deliveryAreas={deliveryAreas}
                onLogin={handleCustomerLogin}
                onRegister={handleCustomerRegister}
                onSwitchToTracker={() => setHistoryMode('tracker')}
              />
            ) : (
              <CustomerOrdersDashboard
                customerAccount={customerAccount}
                customerOrders={customerOrders}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                loadingCustomerOrders={loadingCustomerOrders}
                loadCustomerOrders={loadCustomerOrders}
                customerOrdersError={customerOrdersError}
                reorderError={reorderError}
                reorderReceipt={reorderReceipt}
                lastSynced={lastSynced}
                liveRefresh={liveRefresh}
                retailPrice={retailPrice}
                selectedCustomerOrderId={selectedCustomerOrderId}
                setSelectedCustomerOrderId={setSelectedCustomerOrderId}
                reorderingOrderId={reorderingOrderId}
                handleReorder={handleReorder}
                handleCustomizeReorder={handleCustomizeReorder}
                mpesaCodeDrafts={mpesaCodeDrafts}
                setMpesaCodeDrafts={setMpesaCodeDrafts}
                submittingMpesaOrder={submittingMpesaOrder}
                mpesaFeedback={mpesaFeedback}
                handleSubmitOrderMpesaCode={handleSubmitOrderMpesaCode}
                whatsappNo={whatsappNo}
              />
            )
          ) : (
            <GuestOrderTrackerView
              lookupQuery={lookupQuery}
              setLookupQuery={setLookupQuery}
              historyOrders={historyOrders}
              setHistoryOrders={setHistoryOrders}
              loadingHistory={loadingHistory}
              hasSearchedHistory={hasSearchedHistory}
              setHasSearchedHistory={setHasSearchedHistory}
              lastSearchedQuery={lastSearchedQuery}
              setLastSearchedQuery={setLastSearchedQuery}
              selectedOrderId={selectedOrderId}
              setSelectedOrderId={setSelectedOrderId}
              lastSynced={lastSynced}
              liveRefresh={liveRefresh}
              fetchOrderHistory={fetchOrderHistory}
              mpesaCodeDrafts={mpesaCodeDrafts}
              setMpesaCodeDrafts={setMpesaCodeDrafts}
              submittingMpesaOrder={submittingMpesaOrder}
              mpesaFeedback={mpesaFeedback}
              handleSubmitOrderMpesaCode={handleSubmitOrderMpesaCode}
              whatsappNo={whatsappNo}
            />
          )}
        </section>

        {/* Frequently Asked Questions Accordion */}
        <FaqAccordionSection
          deliveryAreas={deliveryAreas}
          retailPrice={retailPrice}
          institutionPrice={instPrice}
          plasticBundlePrice={catalog?.skuPrices?.['plastic-empty-trays-60']}
          pulpBundlePrice={catalog?.skuPrices?.['pulp-carrier-trays']}
          mpesaPaybill={catalog?.business.mpesaPaybill || ''}
          whatsappNo={whatsappNo}
          whatsappDisplay={catalog?.business.whatsappDisplay || '0727 811 266'}
        />

        <StorefrontSupportDesk
          supportName={supportName}
          setSupportName={setSupportName}
          supportSubject={supportSubject}
          setSupportSubject={setSupportSubject}
          supportSubmitted={supportSubmitted}
          onSubmit={handleSupportSubmit}
        />
      </main>

      <StorefrontFooter
        businessHours={catalog?.business.hours}
        whatsappSupportFeedbackHref={whatsappSupportFeedbackHref}
        onOpenAuth={onOpenAuth}
      />

      {/* Floating Bottom-Right Actions (Order Summary Drawer + WhatsApp Rapid Order) */}
      <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2">
        {summaryItems.length > 0 && (
          <button
            type="button"
            onClick={() => setIsSummaryDrawerOpen(true)}
            data-testid="floating-order-summary-button"
            className="h-12 px-4 inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-lg border border-stone-700 transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4 text-[#F5B700] shrink-0" aria-hidden="true" />
            <span>
              Summary ({summaryItems.reduce((sum, r) => sum + r.quantity, 0)})
            </span>
          </button>
        )}

        <a
          href={whatsappRapidOrderHref}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="whatsapp-rapid-order-fab"
          aria-label={`Order ${quantity} egg trays via WhatsApp (${catalog?.business.whatsappDisplay || '0727 811 266'})`}
          title={`WhatsApp Rapid Order · ${catalog?.business.whatsappDisplay || '0727 811 266'}`}
          className="h-12 px-4 inline-flex items-center gap-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs sm:text-sm font-semibold rounded-xl shadow-lg border border-emerald-700/60 transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-4 h-4 text-[#F5B700] shrink-0" aria-hidden="true" />
          <span className="sm:hidden">WhatsApp</span>
          <span className="hidden sm:inline">WhatsApp Order · {quantity} Trays</span>
        </a>
      </div>

      {/* Multi-Item Order Summary Slide-Over Drawer */}
      <OrderSummaryDrawer
        isOpen={isSummaryDrawerOpen}
        onClose={() => setIsSummaryDrawerOpen(false)}
        items={summaryItems}
        onUpdateQuantity={handleUpdateSummaryQuantity}
        onRemoveItem={handleRemoveSummaryItem}
        onClearItems={handleClearSummaryItems}
        deliveryAreas={deliveryAreas}
        selectedArea={area}
        onSelectArea={setArea}
        deliveryFee={deliveryFee}
        deliveryEta={selectedAreaObj.etaHours}
        customerName={customerName}
        onChangeCustomerName={setCustomerName}
        address={address}
        onChangeAddress={setAddress}
        paymentMethod={paymentMethod}
        onChangePaymentMethod={setPaymentMethod}
        whatsappNumber={whatsappNo}
        whatsappDisplay={catalog?.business.whatsappDisplay || '0727 811 266'}
        onBrowseCatalog={() => {
          setIsSummaryDrawerOpen(false);
          document.getElementById('product-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />

      {/* Browser Push Notification Preferences & Live Alert Feed */}
      <BrowserPushAlertsModal
        isOpen={isPushModalOpen}
        onClose={() => setIsPushModalOpen(false)}
        permissionState={pushPermissionState}
        isActive={pushAlertsActive}
        selectedGrades={pushSelectedGrades}
        onChangeGrades={setPushSelectedGrades}
        selectedAlertTypes={pushSelectedAlertTypes}
        onChangeAlertTypes={setPushSelectedAlertTypes}
        recentNotifications={pushRecentNotifications}
        saving={savingPushSub}
        notice={pushNotice}
        onSaveSubscription={() => requestBrowserPermissionAndSave()}
        onPauseSubscription={pausePushAlerts}
        onActionNotification={handlePushNotificationAction}
      />

      {/* Real-Time Push Notification Toast Stack */}
      <LivePushAlertToastStack
        toasts={pushLiveToasts}
        onDismiss={dismissPushToast}
        onOrderAction={handlePushNotificationAction}
      />

      {/* Wholesale Bulk Order Calculator Modal */}
      <WholesaleCalculatorModal
        isOpen={isWholesaleModalOpen}
        onClose={() => setIsWholesaleModalOpen(false)}
        retailPrice={retailPrice}
        institutionPrice={instPrice}
        skuPrices={catalog?.skuPrices}
        deliveryAreas={deliveryAreas}
        selectedArea={area}
        onSelectArea={setArea}
        whatsappNumber={whatsappNo}
        whatsappDisplay={catalog?.business.whatsappDisplay || '0727 811 266'}
        onAddBulkItemsToSummary={(bulkItems, discountSummary) => {
          setSummaryItems((prev) => {
            const next = [...prev];
            for (const incoming of bulkItems) {
              const existingIdx = next.findIndex((row) => row.id === incoming.id);
              if (existingIdx >= 0) {
                next[existingIdx] = {
                  ...next[existingIdx],
                  quantity: next[existingIdx].quantity + incoming.quantity,
                };
              } else {
                next.push(incoming);
              }
            }
            return next;
          });
          setCustomerType('institution');
          if (discountSummary.discountPct > 0) {
            setNotes(
              `Wholesale Quote (${discountSummary.tierLabel} · ${discountSummary.discountPct}% volume discount)`
            );
          }
          setIsWholesaleModalOpen(false);
          setIsSummaryDrawerOpen(true);
        }}
      />
    </div>
  );
};
