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
  Calculator,
  RotateCcw,
  LogOut,
  UserCheck,
  AlertCircle,
  XCircle,
  ArrowRight,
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
import cratesDispatchImg from '../../assets/images/egg_crates_dispatch_1792259392528.jpg';
import eggInspectionImg from '../../assets/images/egg_quality_inspection_1792259393279.jpg';

interface DeliveryArea {
  area: string;
  fee: number;
  etaHours: string;
}

interface CatalogData {
  pricing: { retail: number; institution: number };
  skuPrices?: Record<string, number>;
  stockTrays: number;
  skuStock?: Record<string, number>;
  deliveryAreas: DeliveryArea[];
  business: {
    name: string;
    city: string;
    whatsappNumber: string;
    whatsappDisplay: string;
    phoneDisplay: string;
    email: string;
    mpesaPaybill: string | null;
    mpesaAccount?: string | null;
    paybillVisibleOnApproval?: boolean;
    mpesaAccountName: string;
    hours: string;
  };
}

interface OrderItemSummary {
  id: number;
  product_id: number;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface CustomerAccount {
  accountId: number;
  customerId: number;
  name: string;
  email: string;
  phone: string;
  type: 'retail' | 'institution';
  area: string;
  address: string;
  whatsappOptIn?: boolean;
  whatsappStages?: string[];
  referralCode?: string;
  referralBonusPoints?: number;
  referredByCode?: string | null;
}

interface PublicOrderRow {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  customer_name: string;
  customer_phone: string;
  customer_type?: 'retail' | 'institution';
  area: string;
  address?: string;
  trays: number;
  total: number;
  paid: number;
  balance: number;
  payment_method?: string;
  tracking_number?: string;
  shipment_status?: string;
  paybill_number?: string | null;
  account_number?: string | null;
  payment_instructions_unlocked?: boolean;
  shipment_eta?: string;
  delivery_note_no?: string;
  delivery_date?: string;
  delivery_fee?: number | null;
  eggs_subtotal?: number;
  transport_fee?: number;
  mpesa_transaction_code?: string | null;
  mpesa_code_shared_via?: string | null;
  mpesa_code_submitted_at?: string | null;
  payment_verified_at?: string | null;
  payment_verified_by?: string | null;
  dispatch_cleared?: boolean;
  dispatch_block_reason?: string | null;
  invoice_number?: string;
  invoice_status?: string;
  items?: OrderItemSummary[];
}

export interface StorefrontViewProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenPortal: () => void;
  isStaffSignedIn: boolean;
  staffName?: string;
}

const SESSION_ORDERS_KEY = 'lymbo_recent_customer_phones';

export const MOMBASA_DELIVERY_COSTS: Record<string, number> = {
  'Mombasa Island': 150,
  Tudor: 250,
  Nyali: 100,
  Kisauni: 200,
  Bamburi: 250,
  Kiembeni: 350,
  Changamwe: 450,
  Likoni: 450,
  'Shimo La Tewa': 450,
  Mtwapa: 500,
};

export const DEFAULT_MOMBASA_DELIVERY_AREAS: DeliveryArea[] = [
  { area: 'Mombasa Island', fee: MOMBASA_DELIVERY_COSTS['Mombasa Island'], etaHours: '1 - 2 hrs' },
  { area: 'Tudor', fee: MOMBASA_DELIVERY_COSTS.Tudor, etaHours: '1 - 2 hrs' },
  { area: 'Nyali', fee: MOMBASA_DELIVERY_COSTS.Nyali, etaHours: '1 - 3 hrs' },
  { area: 'Kisauni', fee: MOMBASA_DELIVERY_COSTS.Kisauni, etaHours: '2 - 3 hrs' },
  { area: 'Bamburi', fee: MOMBASA_DELIVERY_COSTS.Bamburi, etaHours: '2 - 4 hrs' },
  { area: 'Kiembeni', fee: MOMBASA_DELIVERY_COSTS.Kiembeni, etaHours: '2 - 4 hrs' },
  { area: 'Changamwe', fee: MOMBASA_DELIVERY_COSTS.Changamwe, etaHours: '2 - 4 hrs' },
  { area: 'Likoni', fee: MOMBASA_DELIVERY_COSTS.Likoni, etaHours: '3 - 5 hrs' },
  { area: 'Shimo La Tewa', fee: MOMBASA_DELIVERY_COSTS['Shimo La Tewa'], etaHours: '2 - 4 hrs' },
  { area: 'Mtwapa', fee: MOMBASA_DELIVERY_COSTS.Mtwapa, etaHours: '3 - 5 hrs' },
];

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
  const [receipt, setReceipt] = useState<{
    order_number: string;
    tracking_number: string;
    invoice_number: string;
    eggsSubtotal: number;
    total: number;
    deliveryFeeEstimate: number;
    trays: number;
    area: string;
    customerName: string;
  } | null>(null);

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
  const [priceDropSuccess, setPriceDropSuccess] = useState<{
    message: string;
    phone: string;
    skuName: string;
    baselinePriceKes: number;
    minDropKes: number;
  } | null>(null);

  const [customerOrders, setCustomerOrders] = useState<PublicOrderRow[]>([]);
  const [loadingCustomerOrders, setLoadingCustomerOrders] = useState(false);
  const [customerOrdersError, setCustomerOrdersError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [selectedCustomerOrderId, setSelectedCustomerOrderId] = useState<number | null>(null);
  const [reorderingOrderId, setReorderingOrderId] = useState<number | null>(null);
  const [reorderError, setReorderError] = useState<string | null>(null);
  const [reorderReceipt, setReorderReceipt] = useState<{
    order_number: string;
    tracking_number: string;
    invoice_number: string;
    reordered_from: string;
    eggsSubtotal: number;
    total: number;
    deliveryFeeEstimate: number;
    trays: number;
    area: string;
  } | null>(null);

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

  const handlePriceDropSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setPriceDropError(null);
    setPriceDropSuccess(null);

    const parsedPhone = validatePriceDropPhone(priceDropPhone, customerAccount);
    if (!parsedPhone.valid) {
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

          {/* Notify Me of Price Drops (WhatsApp Alert Subscription) */}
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

              <form onSubmit={handlePriceDropSubscribe} className="grid sm:grid-cols-12 gap-3 items-end">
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
                    <option value="kienyeji-free-range">Kienyeji Tray (KES {catalog?.skuPrices?.['kienyeji-free-range'] ?? Math.round(retailPrice * 1.4)})</option>
                    <option value="bulk-12-tray-crate">12-Tray Bulk Crate (KES {catalog?.skuPrices?.['bulk-12-tray-crate'] ?? retailPrice * 12})</option>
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
        </div>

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
                  onClick={() => setIsWholesaleModalOpen(true)}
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
            setCustLoginPassword('LymboCustomer@2026');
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
              <div className="mt-6 grid lg:grid-cols-12 gap-8 items-start">
                {/* Left Column: Customer Account Benefits */}
                <div className="lg:col-span-5 space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#145A32] uppercase tracking-wider">
                      Customer Portal Access
                    </div>
                    <h3 className="font-display text-xl font-bold text-stone-900">
                      Access Your Past Orders &amp; Instant Reorder
                    </h3>
                    <p className="text-sm text-stone-600 leading-relaxed">
                      Sign in with your customer email to review every egg tray order linked to your Mombasa account, monitor live fleet dispatch stages, and reorder previous quantities in one click.
                    </p>
                  </div>

                  <div className="divide-y divide-stone-100 border-t border-b border-stone-200 text-sm">
                    <div className="py-3 flex items-start gap-3">
                      <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-stone-900">Full Order Archive</span>
                        <span className="text-stone-500 block text-xs mt-0.5">
                          Automatic history for all orders linked to your phone number and account.
                        </span>
                      </div>
                    </div>
                    <div className="py-3 flex items-start gap-3">
                      <Truck className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-stone-900">4-Stage Live Dispatch Status</span>
                        <span className="text-stone-500 block text-xs mt-0.5">
                          See fleet tracking numbers, ETAs, invoice balances, and delivery notes.
                        </span>
                      </div>
                    </div>
                    <div className="py-3 flex items-start gap-3">
                      <RotateCcw className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-stone-900">One-Click Item Reordering</span>
                        <span className="text-stone-500 block text-xs mt-0.5">
                          Repeat any previous tray order immediately or adjust quantities before checkout.
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerAuthTab('login');
                        setCustLoginEmail('fatma@coastal.ke');
                        setCustLoginPassword('LymboCustomer@2026');
                        setCustAuthError(null);
                      }}
                      className="text-xs font-semibold text-[#145A32] hover:underline whitespace-nowrap shrink-0"
                    >
                      Fill Demo Customer (fatma@coastal.ke)
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryMode('tracker')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-stone-900 whitespace-nowrap shrink-0"
                    >
                      <span>Track guest order by Ref</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Right Column: Customer Sign In / Create Account Form */}
                <div className="lg:col-span-7 bg-stone-50/70 rounded-2xl p-6 border border-stone-200">
                  <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg mb-5">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerAuthTab('login');
                        setCustAuthError(null);
                      }}
                      className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        customerAuthTab === 'login'
                          ? 'bg-white text-[#145A32] shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Customer Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerAuthTab('register');
                        setCustAuthError(null);
                      }}
                      className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        customerAuthTab === 'register'
                          ? 'bg-white text-[#145A32] shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Create Customer Account
                    </button>
                  </div>

                  {custAuthError && (
                    <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-900 text-xs rounded-lg flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{custAuthError}</span>
                    </div>
                  )}

                  {customerAuthTab === 'login' ? (
                    <form onSubmit={handleCustomerLogin} className="space-y-4">
                      <div>
                        <label
                          htmlFor="customer-login-email"
                          className="block text-xs font-semibold text-stone-700 mb-1"
                        >
                          Customer Email Address
                        </label>
                        <input
                          id="customer-login-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={custLoginEmail}
                          onChange={(e) => setCustLoginEmail(e.target.value)}
                          placeholder="e.g. fatma@coastal.ke"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="customer-login-password"
                          className="block text-xs font-semibold text-stone-700 mb-1"
                        >
                          Password
                        </label>
                        <input
                          id="customer-login-password"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={custLoginPassword}
                          onChange={(e) => setCustLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={custAuthLoading}
                        className="w-full min-h-[44px] py-2.5 px-5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <UserCheck className="w-4 h-4" />
                        <span>{custAuthLoading ? 'Signing In...' : 'Sign In to View Order History'}</span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleCustomerRegister} className="space-y-3.5">
                      <div className="grid sm:grid-cols-2 gap-3.5">
                        <div>
                          <label
                            htmlFor="customer-reg-name"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Full Name / Institution
                          </label>
                          <input
                            id="customer-reg-name"
                            type="text"
                            required
                            value={custRegName}
                            onChange={(e) => setCustRegName(e.target.value)}
                            placeholder="e.g. Amina Said"
                            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="customer-reg-phone"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Phone Number (links prior orders)
                          </label>
                          <input
                            id="customer-reg-phone"
                            type="tel"
                            required
                            value={custRegPhone}
                            onChange={(e) => setCustRegPhone(e.target.value)}
                            placeholder="+254 7XX XXX XXX"
                            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-3.5">
                        <div>
                          <label
                            htmlFor="customer-reg-email"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Email Address
                          </label>
                          <input
                            id="customer-reg-email"
                            type="email"
                            required
                            value={custRegEmail}
                            onChange={(e) => setCustRegEmail(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="customer-reg-password"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Password (min 6 chars)
                          </label>
                          <input
                            id="customer-reg-password"
                            type="password"
                            required
                            minLength={6}
                            value={custRegPassword}
                            onChange={(e) => setCustRegPassword(e.target.value)}
                            placeholder="Create a password"
                            className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-3 gap-3.5">
                        <div>
                          <label
                            htmlFor="customer-reg-area"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Default Mombasa Zone
                          </label>
                          <select
                            id="customer-reg-area"
                            value={custRegArea}
                            onChange={(e) => setCustRegArea(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          >
                            {deliveryAreas.map((z) => (
                              <option key={z.area} value={z.area}>
                                {z.area}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="customer-reg-type"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Account Type
                          </label>
                          <select
                            id="customer-reg-type"
                            value={custRegType}
                            onChange={(e) =>
                              setCustRegType(e.target.value === 'institution' ? 'institution' : 'retail')
                            }
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          >
                            <option value="retail">Household / Retail</option>
                            <option value="institution">School / Hotel / LPO</option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="customer-reg-address"
                            className="block text-xs font-semibold text-stone-700 mb-1"
                          >
                            Street / Landmark
                          </label>
                          <input
                            id="customer-reg-address"
                            type="text"
                            value={custRegAddress}
                            onChange={(e) => setCustRegAddress(e.target.value)}
                            placeholder="Links Road"
                            className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="customer-reg-referral"
                          className="block text-xs font-semibold text-stone-700 mb-1"
                        >
                          Referral Code from Friend (Optional — +50 Welcome Pts)
                        </label>
                        <input
                          id="customer-reg-referral"
                          type="text"
                          value={custRegReferralCode}
                          onChange={(e) => setCustRegReferralCode(e.target.value.toUpperCase())}
                          placeholder="e.g. LYMBO-FATMA7"
                          className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono uppercase bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={custAuthLoading}
                        className="w-full min-h-[44px] py-2.5 px-5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{custAuthLoading ? 'Creating Account...' : 'Create Account & View Orders'}</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-6">
                {/* Authenticated Customer Identity & Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                    <span className="font-semibold text-stone-900 text-sm">{customerAccount?.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{customerAccount?.email}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{customerAccount?.phone || 'Phone not set'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{customerAccount.area}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{customerAccount.type}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
                      {(
                        [
                          { id: 'all', label: 'All Orders' },
                          { id: 'active', label: 'In Progress' },
                          { id: 'delivered', label: 'Delivered' },
                          { id: 'cancelled', label: 'Cancelled' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setStatusFilter(tab.id);
                            void loadCustomerOrders(tab.id);
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            statusFilter === tab.id
                              ? 'bg-white text-[#145A32] shadow-xs'
                              : 'text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => void loadCustomerOrders()}
                      disabled={loadingCustomerOrders}
                      className="min-h-[36px] px-3 py-1.5 border border-stone-300 hover:border-[#145A32] text-stone-700 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingCustomerOrders ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {customerOrdersError && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 text-sm rounded-lg flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{customerOrdersError}</span>
                  </div>
                )}

                {reorderError && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-900 text-sm rounded-lg flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{reorderError}</span>
                  </div>
                )}

                {reorderReceipt && (
                  <div
                    data-testid="reorder-confirmation"
                    className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-[#145A32] shrink-0 mt-0.5" />
                      <div className="space-y-1 text-sm">
                        <div className="font-bold text-emerald-950">
                          Reorder Placed — {reorderReceipt.order_number} (from {reorderReceipt.reordered_from})
                        </div>
                        <div className="text-xs text-emerald-900 flex flex-wrap items-center gap-2">
                          <span className="font-mono">{reorderReceipt.trays} trays</span>
                          <span aria-hidden="true">·</span>
                          <span>{reorderReceipt.area}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Tracking {reorderReceipt.tracking_number}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Invoice {reorderReceipt.invoice_number}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-xs text-amber-800 font-semibold">Pending Approval · Paybill locked</div>
                      <div className="text-[11px] text-stone-600">
                        Eggs KES {reorderReceipt.eggsSubtotal.toLocaleString()} + Transport KES{' '}
                        {reorderReceipt.deliveryFeeEstimate.toLocaleString()}
                      </div>
                      <div className="text-base font-bold text-[#145A32]">
                        Total KES {reorderReceipt.total.toLocaleString()}
                      </div>
                    </div>
                  </div>
                )}

                {lastSynced && (
                  <div className="text-xs text-stone-500 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      Synced at {lastSynced.toLocaleTimeString()}
                      {liveRefresh ? ' · Auto-polling active' : ''}
                    </span>
                  </div>
                )}

                {/* Quick One-Click Re-Order Common Items */}
                {(() => {
                  const qualifyingOrders = customerOrders.filter(
                    (o) => String(o.status || '').toLowerCase() !== 'cancelled'
                  );
                  if (qualifyingOrders.length === 0) return null;

                  const itemBuckets = new Map<
                    string,
                    {
                      key: string;
                      itemName: string;
                      typicalQty: number;
                      unitPrice: number;
                      orderCount: number;
                      lastDate: string;
                      area: string;
                      sourceOrder: PublicOrderRow;
                    }
                  >();

                  for (const ord of qualifyingOrders) {
                    const ordItems =
                      ord.items && ord.items.length > 0
                        ? ord.items
                        : [
                            {
                              id: ord.id,
                              product_id: 1,
                              product_name: 'Eggs (tray of 30)',
                              unit: 'tray',
                              quantity: Math.max(1, Number(ord.trays || 1)),
                              unit_price:
                                ord.trays > 0 ? Math.round(Number(ord.total || 0) / Number(ord.trays)) : retailPrice,
                              line_total: Number(ord.total || 0),
                            },
                          ];

                    for (const line of ordItems) {
                      const bucketKey = `${line.product_name}::${line.quantity}`;
                      const existing = itemBuckets.get(bucketKey);
                      if (existing) {
                        existing.orderCount += 1;
                      } else {
                        itemBuckets.set(bucketKey, {
                          key: bucketKey,
                          itemName: line.product_name,
                          typicalQty: line.quantity,
                          unitPrice: Number(line.unit_price || retailPrice),
                          orderCount: 1,
                          lastDate: ord.order_date,
                          area: ord.area || customerAccount?.area || 'Mombasa',
                          sourceOrder: ord,
                        });
                      }
                    }
                  }

                  const commonItems = Array.from(itemBuckets.values())
                    .sort((a, b) => b.orderCount - a.orderCount || b.typicalQty - a.typicalQty)
                    .slice(0, 3);

                  if (commonItems.length === 0) return null;

                  return (
                    <div
                      data-testid="common-items-reorder-shelf"
                      className="bg-[#FAFAF6] border border-stone-200 rounded-xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display text-sm font-bold text-stone-900">
                            Frequently Purchased Items · One-Click Re-Order
                          </h3>
                          <p className="text-xs text-stone-500">
                            Repeat your usual Mombasa tray order immediately with saved zone and delivery instructions
                          </p>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[#145A32] tabular-nums">
                          {commonItems.length} saved staple{commonItems.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {commonItems.map((entry, idx) => (
                          <div
                            key={entry.key}
                            data-testid={`common-item-reorder-card-${idx}`}
                            className="bg-white border border-stone-200 rounded-lg p-3.5 flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="font-semibold text-sm text-stone-900">
                                {entry.typicalQty} × {entry.itemName}
                              </div>
                              <div className="text-xs text-stone-500 font-mono tabular-nums">
                                Ordered {entry.orderCount}× · KES {(entry.typicalQty * entry.unitPrice).toLocaleString()} · {entry.area}
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={reorderingOrderId === entry.sourceOrder.id}
                              data-testid={`one-click-reorder-common-${idx}`}
                              onClick={() => void handleReorder(entry.sourceOrder)}
                              className="w-full min-h-[36px] px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <RotateCcw
                                className={`w-3.5 h-3.5 ${reorderingOrderId === entry.sourceOrder.id ? 'animate-spin' : ''}`}
                              />
                              <span>
                                {reorderingOrderId === entry.sourceOrder.id
                                  ? 'Placing Re-Order...'
                                  : `Re-Order ${entry.typicalQty} Trays`}
                              </span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const activeOrder =
                    customerOrders.find((o) => o.id === selectedCustomerOrderId) || customerOrders[0] || null;
                  if (!activeOrder) return null;

                  const isCancelled = activeOrder.status === 'cancelled';
                  const shipStatus = (activeOrder.shipment_status || '').toLowerCase();
                  const ordStatus = (activeOrder.status || '').toLowerCase();
                  const currentStage = isCancelled
                    ? -1
                    : ordStatus === 'delivered' || shipStatus === 'delivered'
                    ? 3
                    : shipStatus === 'in transit' || shipStatus === 'out for delivery'
                    ? 2
                    : ordStatus === 'confirmed' || ordStatus === 'processing' || Boolean(activeOrder.tracking_number)
                    ? 1
                    : 0;
                  const stages = [
                    { label: 'Order Placed', detail: activeOrder.order_date },
                    { label: 'Confirmed & Packed', detail: activeOrder.tracking_number || 'Queued for dispatch' },
                    {
                      label: 'Out for Delivery',
                      detail: activeOrder.shipment_eta || `${activeOrder.area || 'Mombasa'} route`,
                    },
                    {
                      label: 'Delivered',
                      detail:
                        activeOrder.delivery_date ||
                        (activeOrder.delivery_note_no ? `DN ${activeOrder.delivery_note_no}` : 'Pending drop-off'),
                    },
                  ];

                  return (
                    <div className="pb-6 border-b border-stone-200 space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="text-xs font-medium text-stone-500">
                            Selected Order · {activeOrder.order_date} · {activeOrder.area || 'Mombasa'}
                          </div>
                          <h3 className="font-mono text-xl font-bold text-stone-900 tabular-nums">
                            {activeOrder.order_number}
                          </h3>
                          <div className="text-xs text-stone-600 flex flex-wrap items-center gap-2">
                            {activeOrder.items && activeOrder.items.length > 0 ? (
                              activeOrder.items.map((it, idx) => (
                                <React.Fragment key={it.id}>
                                  {idx > 0 && <span aria-hidden="true">·</span>}
                                  <span className="font-mono tabular-nums">
                                    {it.quantity} × {it.product_name} @ KES {it.unit_price.toLocaleString()}
                                  </span>
                                </React.Fragment>
                              ))
                            ) : (
                              <span className="font-mono tabular-nums">{activeOrder.trays} trays</span>
                            )}
                            {activeOrder.invoice_number && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">
                                  Invoice {activeOrder.invoice_number} ({activeOrder.invoice_status || 'Pending'})
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="text-right font-mono tabular-nums mr-2">
                            <div className="text-xs text-stone-500">
                              Billed KES {Number(activeOrder.total).toLocaleString()} · Paid KES{' '}
                              {Number(activeOrder.paid).toLocaleString()}
                            </div>
                            <div
                              className={`text-sm font-bold mt-0.5 ${
                                Number(activeOrder.balance) > 0 ? 'text-amber-700' : 'text-[#145A32]'
                              }`}
                            >
                              {Number(activeOrder.balance) > 0
                                ? `Balance Due: KES ${Number(activeOrder.balance).toLocaleString()}`
                                : 'Settled in Full'}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleReorder(activeOrder)}
                            disabled={reorderingOrderId === activeOrder.id}
                            className="min-h-[40px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <RotateCcw
                              className={`w-3.5 h-3.5 ${reorderingOrderId === activeOrder.id ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {reorderingOrderId === activeOrder.id ? 'Reordering...' : 'Reorder Items'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCustomizeReorder(activeOrder)}
                            className="min-h-[40px] px-3.5 py-2 border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            Edit in Form
                          </button>
                        </div>
                      </div>

                      {isCancelled ? (
                        <div className="py-3 px-4 bg-rose-50 text-rose-900 rounded-lg text-sm font-medium flex items-center gap-2">
                          <XCircle className="w-4 h-4 text-rose-700 shrink-0" />
                          <span>
                            Order {activeOrder.order_number} was cancelled. You can still reorder the same items anytime.
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-1">
                          {stages.map((stage, idx) => {
                            const done = idx <= currentStage;
                            const active = idx === currentStage;
                            return (
                              <div
                                key={stage.label}
                                className={`pt-3 border-t-2 ${
                                  active
                                    ? 'border-[#145A32]'
                                    : done
                                    ? 'border-emerald-400'
                                    : 'border-stone-200'
                                }`}
                              >
                                <div
                                  className={`text-xs font-bold ${
                                    done ? 'text-[#145A32]' : 'text-stone-400'
                                  }`}
                                >
                                  0{idx + 1}. {stage.label}
                                </div>
                                <div className="text-xs text-stone-500 mt-0.5 truncate">{stage.detail}</div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {!isCancelled && (
                        (() => {
                          const approvedForPayment =
                            Boolean(activeOrder.payment_instructions_unlocked) ||
                            ['approved', 'confirmed', 'processing', 'delivered'].includes(ordStatus);
                          if (approvedForPayment) {
                            const transportAmt = Number(activeOrder.transport_fee ?? activeOrder.delivery_fee ?? 0);
                            const eggsAmt = Number(
                              activeOrder.eggs_subtotal ?? Math.max(0, Number(activeOrder.total || 0) - transportAmt)
                            );
                            const totalBillAmt = Number(activeOrder.total ?? eggsAmt + transportAmt);
                            const amountDue = Math.max(0, Number(activeOrder.balance ?? totalBillAmt));
                            const draftCode =
                              mpesaCodeDrafts[activeOrder.order_number] ??
                              activeOrder.mpesa_transaction_code ??
                              '';
                            const feedback = mpesaFeedback[activeOrder.order_number];
                            const waCodePart = draftCode.trim()
                              ? ` My M-Pesa Transaction Code is: ${draftCode.trim().toUpperCase()}.`
                              : ' Here is my M-Pesa Transaction Code: ';
                            const waShareUrl = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
                              `Hello Lymbo Ventures, I have paid KES ${amountDue.toLocaleString()} (Eggs KES ${eggsAmt.toLocaleString()} + Transport KES ${transportAmt.toLocaleString()}) for Order ${activeOrder.order_number} via Paybill ${activeOrder.paybill_number || '625625'} (Account ${activeOrder.account_number || '20159160'}).${waCodePart}`
                            )}`;
                            return (
                              <div
                                data-testid="customer-approved-paybill-card"
                                className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                  <div>
                                    <div className="text-xs font-bold uppercase tracking-wider text-[#145A32]">
                                      Order Approved — M-Pesa Paybill Details
                                    </div>
                                    <div className="text-xs text-emerald-900 mt-1">
                                      Total Bill = Cost of Eggs (KES {eggsAmt.toLocaleString()}) + Transport (KES{' '}
                                      {transportAmt.toLocaleString()}) = KES {totalBillAmt.toLocaleString()}.
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                                    <div>
                                      <span className="text-stone-500 block text-[10px]">PAYBILL NUMBER</span>
                                      <strong className="text-base text-[#145A32]">
                                        {activeOrder.paybill_number || '625625'}
                                      </strong>
                                    </div>
                                    <div>
                                      <span className="text-stone-500 block text-[10px]">ACCOUNT NO</span>
                                      <strong className="text-base text-stone-900">
                                        {activeOrder.account_number || '20159160'}
                                      </strong>
                                    </div>
                                    <div>
                                      <span className="text-stone-500 block text-[10px]">AMOUNT TO PAY</span>
                                      <strong className="text-base text-stone-900">
                                        KES {amountDue.toLocaleString()}
                                      </strong>
                                    </div>
                                  </div>
                                </div>

                                <div
                                  data-testid="customer-mpesa-code-section"
                                  className="pt-3 border-t border-emerald-200/80 space-y-2.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs font-bold text-stone-800">
                                      Share M-Pesa Transaction Code (Required Before Dispatch)
                                    </div>
                                    {activeOrder.mpesa_transaction_code ? (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[#145A32] font-mono text-[11px] font-bold">
                                        Code Shared: {activeOrder.mpesa_transaction_code} (
                                        {activeOrder.mpesa_code_shared_via || 'portal'}) · Dispatch Cleared
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-semibold">
                                        Awaiting M-Pesa Code Before Dispatch
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      data-testid={`customer-mpesa-input-${activeOrder.order_number}`}
                                      value={draftCode}
                                      onChange={(e) =>
                                        setMpesaCodeDrafts((prev) => ({
                                          ...prev,
                                          [activeOrder.order_number]: e.target.value.toUpperCase(),
                                        }))
                                      }
                                      placeholder="Enter M-Pesa Code (e.g. UJK92817XP)"
                                      className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono uppercase bg-white border border-emerald-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
                                    />
                                    <button
                                      type="button"
                                      data-testid={`customer-mpesa-submit-${activeOrder.order_number}`}
                                      disabled={submittingMpesaOrder === activeOrder.order_number}
                                      onClick={() =>
                                        void handleSubmitOrderMpesaCode(activeOrder.order_number, 'portal')
                                      }
                                      className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                                    >
                                      {submittingMpesaOrder === activeOrder.order_number
                                        ? 'Submitting...'
                                        : 'Submit M-Pesa Code'}
                                    </button>
                                    <a
                                      href={waShareUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={() => {
                                        if (draftCode.trim().length >= 8) {
                                          void handleSubmitOrderMpesaCode(activeOrder.order_number, 'whatsapp');
                                        }
                                      }}
                                      data-testid={`customer-mpesa-whatsapp-${activeOrder.order_number}`}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-emerald-100 border border-emerald-300 text-[#145A32] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" />
                                      <span>Share via WhatsApp</span>
                                    </a>
                                  </div>

                                  {feedback && (
                                    <div
                                      className={`text-xs px-3 py-2 rounded-lg border ${
                                        feedback.type === 'ok'
                                          ? 'bg-white border-emerald-300 text-[#145A32]'
                                          : 'bg-rose-50 border-rose-200 text-rose-900'
                                      }`}
                                    >
                                      {feedback.text}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div
                              data-testid="customer-pending-paybill-locked"
                              className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950"
                            >
                              <strong>Pending Admin Approval:</strong> Your Paybill Number and Account Number will unlock here and be emailed from{' '}
                              <span className="font-mono font-semibold">lymboventures0@gmail.com</span> once our administrator approves this order.
                            </div>
                          );
                        })()
                      )}
                    </div>
                  );
                })()}

                {loadingCustomerOrders && customerOrders.length === 0 ? (
                  <div className="py-10 text-center text-sm text-stone-500">
                    Loading your past orders...
                  </div>
                ) : customerOrders.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500">
                          <th className="py-3 px-3">Date</th>
                          <th className="py-3 px-3">Order Ref</th>
                          <th className="py-3 px-3">Items</th>
                          <th className="py-3 px-3">Zone</th>
                          <th className="py-3 px-3">Amount (KES)</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3 text-right">Reorder</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {customerOrders.map((ord) => {
                          const isActiveRow = (selectedCustomerOrderId ?? customerOrders[0]?.id) === ord.id;
                          const itemLabel =
                            ord.items && ord.items.length > 0
                              ? ord.items.map((it) => `${it.quantity} × ${it.product_name}`).join(', ')
                              : `${ord.trays} × Eggs (tray of 30)`;
                          return (
                            <tr
                              key={ord.id}
                              onClick={() => setSelectedCustomerOrderId(ord.id)}
                              className={`cursor-pointer transition-colors ${
                                isActiveRow ? 'bg-emerald-50/50' : 'hover:bg-stone-50/70'
                              }`}
                            >
                              <td className="py-3.5 px-3 font-mono text-xs text-stone-600 tabular-nums whitespace-nowrap">
                                {ord.order_date}
                              </td>
                              <td className="py-3.5 px-3 font-mono font-bold text-[#145A32] tabular-nums whitespace-nowrap">
                                {ord.order_number}
                              </td>
                              <td className="py-3.5 px-3 text-stone-700 max-w-[240px] truncate" title={itemLabel}>
                                {itemLabel}
                              </td>
                              <td className="py-3.5 px-3 text-stone-700 whitespace-nowrap">
                                {ord.area || 'Mombasa'}
                              </td>
                              <td className="py-3.5 px-3 font-mono font-semibold tabular-nums whitespace-nowrap">
                                KES {Number(ord.total).toLocaleString()}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${
                                    ord.status === 'delivered'
                                      ? 'text-emerald-800'
                                      : ord.status === 'cancelled'
                                      ? 'text-rose-700'
                                      : 'text-amber-800'
                                  }`}
                                >
                                  {ord.status === 'delivered' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  ) : ord.status === 'cancelled' ? (
                                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <Truck className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>
                                    {ord.status}
                                    {ord.shipment_status && ord.status !== 'delivered' && ord.status !== 'cancelled'
                                      ? ` · ${ord.shipment_status}`
                                      : ''}
                                  </span>
                                </span>
                              </td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleReorder(ord);
                                    }}
                                    disabled={reorderingOrderId === ord.id}
                                    className="px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                                  >
                                    <RotateCcw
                                      className={`w-3 h-3 ${reorderingOrderId === ord.id ? 'animate-spin' : ''}`}
                                    />
                                    <span>{reorderingOrderId === ord.id ? 'Placing...' : 'Reorder'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCustomizeReorder(ord);
                                    }}
                                    className="px-2.5 py-1.5 border border-stone-300 hover:border-[#145A32] text-stone-700 text-xs font-medium rounded-md transition-colors whitespace-nowrap"
                                  >
                                    Edit
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-8 bg-stone-50 rounded-xl text-center space-y-3">
                    <p className="text-sm text-stone-600">
                      {statusFilter === 'all'
                        ? 'You have not placed any orders on this account yet.'
                        : `No ${statusFilter} orders found in your history.`}
                    </p>
                    <a
                      href="#order-now"
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Place Your First Egg Order</span>
                    </a>
                  </div>
                )}
              </div>
            )
          ) : (
            <>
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
                    aria-label="Order reference number or phone number"
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    placeholder="Enter unique Order Ref (e.g. SO-2026-001), Tracking ID (LV-TRK-0001), or phone (+2547...)"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingHistory || !lookupQuery.trim()}
                  className="min-h-[44px] px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingHistory ? 'animate-spin' : ''}`} />
                  <span>Track Order</span>
                </button>
                {hasSearchedHistory && (
                  <button
                    type="button"
                    onClick={() => {
                      setLookupQuery('');
                      setHistoryOrders([]);
                      setSelectedOrderId(null);
                      setHasSearchedHistory(false);
                      setLastSearchedQuery('');
                      try {
                        sessionStorage.removeItem(SESSION_ORDERS_KEY);
                      } catch {
                        // ignore
                      }
                    }}
                    className="min-h-[44px] px-4 py-2.5 border border-stone-300 hover:bg-stone-50 text-stone-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                )}
              </form>

              {lastSynced && (
                <div className="mt-3 text-xs text-stone-500 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    Last synced: {lastSynced.toLocaleTimeString()}
                    {liveRefresh ? ' · Auto-polling active' : ''}
                  </span>
                </div>
              )}

              {(() => {
                const trackedOrder =
                  historyOrders.find((o) => o.id === selectedOrderId) || historyOrders[0] || null;
                if (!trackedOrder) return null;

                const isCancelled = trackedOrder.status === 'cancelled';
                const shipStatus = (trackedOrder.shipment_status || '').toLowerCase();
                const ordStatus = (trackedOrder.status || '').toLowerCase();
                const currentStage = isCancelled
                  ? -1
                  : ordStatus === 'delivered' || shipStatus === 'delivered'
                  ? 3
                  : shipStatus === 'in transit' || shipStatus === 'out for delivery'
                  ? 2
                  : ordStatus === 'confirmed' || ordStatus === 'processing' || Boolean(trackedOrder.tracking_number)
                  ? 1
                  : 0;
                const stages = [
                  { label: 'Order Placed', detail: trackedOrder.order_date },
                  { label: 'Confirmed & Packed', detail: trackedOrder.tracking_number || 'Queued for dispatch' },
                  {
                    label: 'Out for Delivery',
                    detail: trackedOrder.shipment_eta || `${trackedOrder.area || 'Mombasa'} route`,
                  },
                  {
                    label: 'Delivered',
                    detail:
                      trackedOrder.delivery_date ||
                      (trackedOrder.delivery_note_no ? `DN ${trackedOrder.delivery_note_no}` : 'Pending drop-off'),
                  },
                ];

                return (
                  <div className="mt-6 pt-6 border-t border-stone-200 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="text-xs font-medium text-stone-500">
                          Tracked Order Reference · {trackedOrder.customer_name}
                        </div>
                        <h3 className="font-mono text-xl font-bold text-stone-900 mt-0.5 tabular-nums">
                          {trackedOrder.order_number}
                        </h3>
                        <div className="text-xs text-stone-500 mt-1 flex flex-wrap items-center gap-2">
                          <span>Zone: {trackedOrder.area || 'Mombasa'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{trackedOrder.trays} trays</span>
                          {trackedOrder.invoice_number && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">Invoice {trackedOrder.invoice_number}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs text-stone-500">
                          Billed KES {Number(trackedOrder.total).toLocaleString()} · Paid KES{' '}
                          {Number(trackedOrder.paid).toLocaleString()}
                        </div>
                        <div
                          className={`text-sm font-bold mt-0.5 ${
                            Number(trackedOrder.balance) > 0 ? 'text-amber-700' : 'text-[#145A32]'
                          }`}
                        >
                          {Number(trackedOrder.balance) > 0
                            ? `Balance Due: KES ${Number(trackedOrder.balance).toLocaleString()}`
                            : 'Settled in Full'}
                        </div>
                      </div>
                    </div>

                    {isCancelled ? (
                      <div className="py-3 px-4 bg-rose-50 text-rose-900 rounded-lg text-sm font-medium">
                        Order {trackedOrder.order_number} was cancelled. Contact our Mombasa support desk if you need assistance.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-1">
                        {stages.map((stage, idx) => {
                          const done = idx <= currentStage;
                          const active = idx === currentStage;
                          return (
                            <div
                              key={stage.label}
                              className={`pt-3 border-t-2 ${
                                active
                                  ? 'border-[#145A32]'
                                  : done
                                  ? 'border-emerald-400'
                                  : 'border-stone-200'
                              }`}
                            >
                              <div
                                className={`text-xs font-bold ${
                                  done ? 'text-[#145A32]' : 'text-stone-400'
                                }`}
                              >
                                0{idx + 1}. {stage.label}
                              </div>
                              <div className="text-xs text-stone-500 mt-0.5 truncate">{stage.detail}</div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {!isCancelled && (
                      (() => {
                        const approvedForPayment =
                          Boolean(trackedOrder.payment_instructions_unlocked) ||
                          ['approved', 'confirmed', 'processing', 'delivered'].includes(ordStatus);
                        if (approvedForPayment) {
                          const transportAmt = Number(trackedOrder.transport_fee ?? trackedOrder.delivery_fee ?? 0);
                          const eggsAmt = Number(
                            trackedOrder.eggs_subtotal ?? Math.max(0, Number(trackedOrder.total || 0) - transportAmt)
                          );
                          const totalBillAmt = Number(trackedOrder.total ?? eggsAmt + transportAmt);
                          const amountDue = Math.max(0, Number(trackedOrder.balance ?? totalBillAmt));
                          const draftCode =
                            mpesaCodeDrafts[trackedOrder.order_number] ??
                            trackedOrder.mpesa_transaction_code ??
                            '';
                          const feedback = mpesaFeedback[trackedOrder.order_number];
                          const waCodePart = draftCode.trim()
                            ? ` My M-Pesa Transaction Code is: ${draftCode.trim().toUpperCase()}.`
                            : ' Here is my M-Pesa Transaction Code: ';
                          const waShareUrl = `https://wa.me/${whatsappNo}?text=${encodeURIComponent(
                            `Hello Lymbo Ventures, I have paid KES ${amountDue.toLocaleString()} (Eggs KES ${eggsAmt.toLocaleString()} + Transport KES ${transportAmt.toLocaleString()}) for Order ${trackedOrder.order_number} via Paybill ${trackedOrder.paybill_number || '625625'} (Account ${trackedOrder.account_number || '20159160'}).${waCodePart}`
                          )}`;
                          return (
                            <div
                              data-testid="tracked-approved-paybill-card"
                              className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-4">
                                <div>
                                  <div className="text-xs font-bold uppercase tracking-wider text-[#145A32]">
                                    Order Approved — M-Pesa Paybill Details
                                  </div>
                                  <div className="text-xs text-emerald-900 mt-1">
                                    Order {trackedOrder.order_number}: Eggs (KES {eggsAmt.toLocaleString()}) + Transport (KES{' '}
                                    {transportAmt.toLocaleString()}) = Total KES {totalBillAmt.toLocaleString()}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                                  <div>
                                    <span className="text-stone-500 block text-[10px]">PAYBILL NUMBER</span>
                                    <strong className="text-base text-[#145A32]">
                                      {trackedOrder.paybill_number || '625625'}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500 block text-[10px]">ACCOUNT NO</span>
                                    <strong className="text-base text-stone-900">
                                      {trackedOrder.account_number || '20159160'}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500 block text-[10px]">AMOUNT TO PAY</span>
                                    <strong className="text-base text-stone-900">
                                      KES {amountDue.toLocaleString()}
                                    </strong>
                                  </div>
                                </div>
                              </div>

                              <div
                                data-testid="tracked-mpesa-code-section"
                                className="pt-3 border-t border-emerald-200/80 space-y-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-bold text-stone-800">
                                    Share M-Pesa Transaction Code (Required Before Dispatch)
                                  </div>
                                  {trackedOrder.mpesa_transaction_code ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-[#145A32] font-mono text-[11px] font-bold">
                                      Code Shared: {trackedOrder.mpesa_transaction_code} (
                                      {trackedOrder.mpesa_code_shared_via || 'portal'}) · Dispatch Cleared
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-semibold">
                                      Awaiting M-Pesa Code Before Dispatch
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    data-testid={`tracked-mpesa-input-${trackedOrder.order_number}`}
                                    value={draftCode}
                                    onChange={(e) =>
                                      setMpesaCodeDrafts((prev) => ({
                                        ...prev,
                                        [trackedOrder.order_number]: e.target.value.toUpperCase(),
                                      }))
                                    }
                                    placeholder="Enter M-Pesa Code (e.g. UJK92817XP)"
                                    className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono uppercase bg-white border border-emerald-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
                                  />
                                  <button
                                    type="button"
                                    data-testid={`tracked-mpesa-submit-${trackedOrder.order_number}`}
                                    disabled={submittingMpesaOrder === trackedOrder.order_number}
                                    onClick={() =>
                                      void handleSubmitOrderMpesaCode(trackedOrder.order_number, 'portal')
                                    }
                                    className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                                  >
                                    {submittingMpesaOrder === trackedOrder.order_number
                                      ? 'Submitting...'
                                      : 'Submit M-Pesa Code'}
                                  </button>
                                  <a
                                    href={waShareUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => {
                                      if (draftCode.trim().length >= 8) {
                                        void handleSubmitOrderMpesaCode(trackedOrder.order_number, 'whatsapp');
                                      }
                                    }}
                                    data-testid={`tracked-mpesa-whatsapp-${trackedOrder.order_number}`}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-emerald-100 border border-emerald-300 text-[#145A32] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>Share via WhatsApp</span>
                                  </a>
                                </div>

                                {feedback && (
                                  <div
                                    className={`text-xs px-3 py-2 rounded-lg border ${
                                      feedback.type === 'ok'
                                        ? 'bg-white border-emerald-300 text-[#145A32]'
                                        : 'bg-rose-50 border-rose-200 text-rose-900'
                                    }`}
                                  >
                                    {feedback.text}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div
                            data-testid="tracked-pending-paybill-locked"
                            className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950"
                          >
                            <strong>Awaiting Admin Approval:</strong> M-Pesa Paybill and Account details remain hidden until this order is approved.
                          </div>
                        );
                      })()
                    )}
                  </div>
                );
              })()}

              {historyOrders.length > 0 ? (
                <div className="mt-6 pt-5 border-t border-stone-100 overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 text-xs font-semibold text-stone-500">
                        <th className="py-3 px-3">Date</th>
                        <th className="py-3 px-3">Order Ref</th>
                        <th className="py-3 px-3">Zone</th>
                        <th className="py-3 px-3">Trays</th>
                        <th className="py-3 px-3">Amount (KES)</th>
                        <th className="py-3 px-3">Dispatch</th>
                        <th className="py-3 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {historyOrders.map((ord) => {
                        const isActiveRow = (selectedOrderId ?? historyOrders[0]?.id) === ord.id;
                        return (
                          <tr
                            key={ord.id}
                            onClick={() => setSelectedOrderId(ord.id)}
                            className={`cursor-pointer transition-colors ${
                              isActiveRow ? 'bg-emerald-50/50' : 'hover:bg-stone-50/70'
                            }`}
                          >
                            <td className="py-3 px-3 font-mono text-xs text-stone-600 tabular-nums">
                              {ord.order_date}
                            </td>
                            <td className="py-3 px-3 font-mono font-bold text-[#145A32] tabular-nums">
                              {ord.order_number}
                            </td>
                            <td className="py-3 px-3 text-stone-700">{ord.area || 'Mombasa'}</td>
                            <td className="py-3 px-3 font-mono tabular-nums">{ord.trays} trays</td>
                            <td className="py-3 px-3 font-mono font-semibold tabular-nums">
                              {Number(ord.total).toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-xs text-stone-600">
                              {ord.tracking_number
                                ? `${ord.tracking_number} · ${ord.shipment_status || 'Queued'}`
                                : 'Scheduled'}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`text-xs font-semibold capitalize ${
                                  ord.status === 'delivered'
                                    ? 'text-emerald-700'
                                    : ord.status === 'cancelled'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : hasSearchedHistory ? (
                <div className="mt-5 p-6 bg-stone-50 rounded-xl text-center text-sm text-stone-600">
                  No orders matched <strong className="font-mono text-stone-900">{lastSearchedQuery}</strong>. Double-check
                  your unique Order Reference (for example, <code className="font-mono">SO-2026-001</code>) or contact phone number.
                </div>
              ) : (
                <div className="mt-5 p-6 bg-stone-50 rounded-xl text-center text-sm text-stone-500">
                  Enter your unique Order Reference (for example, <code className="font-mono">SO-2026-001</code>), Tracking
                  ID (<code className="font-mono">LV-TRK-0001</code>), or phone number to view status updates and export CSV history.
                </div>
              )}
            </>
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
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="#faq"
              className="text-stone-300 hover:text-white underline whitespace-nowrap shrink-0"
            >
              FAQs
            </a>
            <a
              href={whatsappSupportFeedbackHref}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="footer-support-feedback-button"
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white border border-emerald-700/70 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#F5B700] shrink-0" aria-hidden="true" />
              <span>Customer Support/Feedback</span>
            </a>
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
