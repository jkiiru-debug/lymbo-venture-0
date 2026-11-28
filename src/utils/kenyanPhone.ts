export interface ParsedKenyanPhone {
  valid: true;
  e164: string;
  whatsappDigits: string;
  local: string;
}

export interface InvalidKenyanPhone {
  valid: false;
  error: string;
}

export type KenyanPhoneParseResult = ParsedKenyanPhone | InvalidKenyanPhone;

export interface PhoneHolderLike {
  phone?: string | null;
  customer_phone?: string | null;
}

/** Local Kenyan mobile format: 10 digits starting with 07 or 01 (excluding invalid 0700000000 style if needed, standard prefixes 07XXXXXXXX / 01XXXXXXXX) */
export const KENYAN_LOCAL_MOBILE_REGEX = /^0([71]\d{8})$/;

/** International Kenyan mobile format: +2547XXXXXXXX / +2541XXXXXXXX (or 2547XXXXXXXX / 2541XXXXXXXX without leading +) */
export const KENYAN_INTL_MOBILE_REGEX = /^(?:\+?254)([71]\d{8})$/;

/**
 * Null-safe helper to extract a phone string from an optional/partial user or customer object
 * without risking `Cannot read properties of undefined (reading 'phone')`.
 */
export function extractSafeUserPhone(user?: PhoneHolderLike | null): string {
  if (!user || typeof user !== 'object') return '';
  const candidate = user?.phone ?? user?.customer_phone ?? '';
  return typeof candidate === 'string' ? candidate.trim() : String(candidate || '').trim();
}

/**
 * Validates and normalizes Kenyan mobile phone numbers in:
 * - Local 10-digit format: 07XXXXXXXX or 01XXXXXXXX
 * - International E.164 format: +2547XXXXXXXX or +2541XXXXXXXX (and 2547XXXXXXXX / 2541XXXXXXXX)
 * Safely handles undefined/null/non-string values without throwing.
 */
export function parseKenyanMobilePhone(raw: unknown): KenyanPhoneParseResult {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return {
      valid: false,
      error: 'Please enter a valid Kenyan mobile number (07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX, or +2541XXXXXXXX).',
    };
  }

  const trimmed = String(raw).trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Please enter a WhatsApp phone number (e.g. 07XXXXXXXX or +2547XXXXXXXX).',
    };
  }

  if (trimmed.includes('@') || /[a-zA-Z]/.test(trimmed)) {
    return {
      valid: false,
      error: 'Enter a numeric Kenyan mobile number (07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX, or +2541XXXXXXXX).',
    };
  }

  const compact = trimmed.replace(/[\s\-().]/g, '');

  const localMatch = KENYAN_LOCAL_MOBILE_REGEX.exec(compact);
  if (localMatch) {
    const suffix = localMatch[1];
    return {
      valid: true,
      e164: `+254${suffix}`,
      whatsappDigits: `254${suffix}`,
      local: `0${suffix}`,
    };
  }

  const intlMatch = KENYAN_INTL_MOBILE_REGEX.exec(compact);
  if (intlMatch) {
    const suffix = intlMatch[1];
    return {
      valid: true,
      e164: `+254${suffix}`,
      whatsappDigits: `254${suffix}`,
      local: `0${suffix}`,
    };
  }

  return {
    valid: false,
    error: 'Invalid Kenyan mobile format. Use 10 digits (07XXXXXXXX / 01XXXXXXXX) or +254 format (+2547XXXXXXXX / +2541XXXXXXXX).',
  };
}
