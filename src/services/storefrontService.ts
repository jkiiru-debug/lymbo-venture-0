import { apiFetch } from '../utils/lymboApi';
import {
  extractSafeUserPhone,
  KENYAN_INTL_MOBILE_REGEX,
  KENYAN_LOCAL_MOBILE_REGEX,
  parseKenyanMobilePhone,
  type KenyanPhoneParseResult,
  type PhoneHolderLike,
} from '../utils/kenyanPhone';

export {
  extractSafeUserPhone,
  KENYAN_INTL_MOBILE_REGEX,
  KENYAN_LOCAL_MOBILE_REGEX,
};

export interface PriceDropSubscriptionInput {
  phoneInput?: unknown;
  fallbackUser?: PhoneHolderLike | null;
  skuId: string;
  minDropKes: number;
  defaultSkuPrice?: number;
}

export interface PriceDropSubscriptionResult {
  message: string;
  phone: string;
  skuName: string;
  baselinePriceKes: number;
  minDropKes: number;
}

interface PriceDropApiResponse {
  ok?: boolean;
  message?: string;
  phone?: string;
  skuId?: string;
  skuLabel?: string;
  minDropKes?: number;
  baselinePriceKes?: number;
  subscription?: {
    phone?: string | null;
    skuId?: string;
    skuName?: string;
    minDropKes?: number;
    baselinePriceKes?: number;
  } | null;
}

/**
 * Validates and normalizes the WhatsApp alert phone number for price-drop alerts.
 * Supports both local Kenyan formats (07XXXXXXXX / 01XXXXXXXX) and international (+2547XXXXXXXX / +2541XXXXXXXX),
 * safely falling back to an optional user/customer object when phoneInput is empty.
 */
export function validatePriceDropPhone(
  phoneInput: unknown,
  fallbackUser?: PhoneHolderLike | null
): KenyanPhoneParseResult {
  const direct =
    typeof phoneInput === 'string' || typeof phoneInput === 'number'
      ? String(phoneInput).trim()
      : '';
  const candidate = direct || extractSafeUserPhone(fallbackUser);
  return parseKenyanMobilePhone(candidate);
}

/**
 * Registers a price-drop WhatsApp alert via the storefront API, ensuring null-safe handling
 * of both existing user objects and API response shapes.
 */
export async function subscribeToPriceDropAlerts(
  input: PriceDropSubscriptionInput
): Promise<PriceDropSubscriptionResult> {
  const parsedPhone = validatePriceDropPhone(input.phoneInput, input.fallbackUser);
  if ('error' in parsedPhone) {
    throw new Error(parsedPhone.error);
  }

  const res = await apiFetch<PriceDropApiResponse>('/api/public/price-drop-alerts', {
    method: 'POST',
    body: JSON.stringify({
      phone: parsedPhone.e164,
      skuId: input.skuId,
      minDropKes: input.minDropKes,
    }),
  });

  const safeResponsePhone =
    res?.subscription?.phone ?? res?.phone ?? parsedPhone.e164;
  const resolvedSkuName =
    res?.subscription?.skuName ??
    res?.skuLabel ??
    (input.skuId === 'all-eggs' ? 'All Mombasa Egg Trays' : input.skuId);
  const resolvedBaseline = Number(
    res?.subscription?.baselinePriceKes ?? res?.baselinePriceKes ?? input.defaultSkuPrice ?? 500
  );
  const resolvedMinDrop = Number(
    res?.subscription?.minDropKes ?? res?.minDropKes ?? input.minDropKes
  );

  return {
    message: res?.message || `WhatsApp price-drop alerts enabled for ${safeResponsePhone}.`,
    phone: safeResponsePhone,
    skuName: resolvedSkuName,
    baselinePriceKes: resolvedBaseline,
    minDropKes: resolvedMinDrop,
  };
}
