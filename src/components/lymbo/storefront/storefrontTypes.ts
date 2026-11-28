export interface DeliveryArea {
  area: string;
  fee: number;
  etaHours: string;
}

export interface CatalogData {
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

export interface OrderItemSummary {
  id: number;
  product_id: number;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface CustomerAccount {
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

export interface PublicOrderRow {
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

export interface OrderReceiptData {
  order_number: string;
  tracking_number: string;
  invoice_number: string;
  eggsSubtotal: number;
  total: number;
  deliveryFeeEstimate: number;
  trays: number;
  area: string;
  customerName: string;
}

export interface ReorderReceiptData {
  order_number: string;
  tracking_number: string;
  invoice_number: string;
  reordered_from: string;
  eggsSubtotal: number;
  total: number;
  deliveryFeeEstimate: number;
  trays: number;
  area: string;
}

export interface PriceDropSuccessData {
  message: string;
  phone: string;
  skuName: string;
  baselinePriceKes: number;
  minDropKes: number;
}

export const SESSION_ORDERS_KEY = 'lymbo_recent_customer_phones';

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
