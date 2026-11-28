import { loadDatabase, saveDatabase, addAuditLog, broadcastSyncEvent } from '../db/persistentStore.ts';

export interface DarajaConfig {
  environment: 'sandbox' | 'production';
  consumerKey: string;
  consumerSecret: string;
  passkey: string;
  shortcode: string;
  callbackUrl: string;
}

export function getDarajaConfig(): DarajaConfig {
  const rawEnv = String(process.env.DARAJA_ENVIRONMENT || 'sandbox').trim().toLowerCase();
  const environment: 'sandbox' | 'production' = rawEnv === 'production' ? 'production' : 'sandbox';
  const rawCallback = String(process.env.DARAJA_CALLBACK_URL || '').trim();
  const appUrl = String(process.env.APP_URL || '').trim().replace(/\/$/, '');
  const sandboxFallbackCallback =
    environment === 'sandbox' && appUrl ? `${appUrl}/api/mpesa/callback` : '';

  return {
    environment,
    consumerKey: String(process.env.DARAJA_CONSUMER_KEY || '').trim(),
    consumerSecret: String(process.env.DARAJA_CONSUMER_SECRET || '').trim(),
    passkey: String(process.env.DARAJA_PASSKEY || '').trim(),
    shortcode: String(process.env.DARAJA_SHORTCODE || '625625').trim(),
    callbackUrl: rawCallback && !rawCallback.includes('MY_APP_URL') ? rawCallback : sandboxFallbackCallback,
  };
}

export function formatKenyanPhoneForDaraja(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.startsWith('254')) return digits;
  if (digits.startsWith('0')) return `254${digits.substring(1)}`;
  if (digits.startsWith('7') || digits.startsWith('1')) return `254${digits}`;
  return digits;
}

// Generate Daraja OAuth 2.0 Bearer Token
export async function getDarajaOAuthToken(config: DarajaConfig): Promise<string> {
  const baseUrl = config.environment === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

  const authHeader = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`).toString('base64');

  const res = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: {
      Authorization: `Basic ${authHeader}`
    }
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(`Daraja OAuth authorization failed (${res.status}): ${errorBody}`);
  }

  const data = await res.json();
  return data.access_token;
}

// Format timestamp YYYYMMDDHHmmss for Daraja password
export function getDarajaTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

// Initiate STK Push via Safaricom Daraja API
export async function initiateStkPush(params: {
  orderId: string;
  phone: string;
  amount: number;
  customerName?: string;
  clientIp?: string;
}) {
  const config = getDarajaConfig();
  const formattedPhone = formatKenyanPhoneForDaraja(params.phone);
  const roundedAmount = Math.round(params.amount);

  // If live credentials are fully configured, call Safaricom Daraja API
  if (config.environment === 'production') {
    if (!config.consumerKey || !config.consumerSecret || !config.passkey) {
      throw new Error(
        'DARAJA_ENVIRONMENT is set to production, but DARAJA_CONSUMER_KEY, DARAJA_CONSUMER_SECRET, or DARAJA_PASSKEY is missing.'
      );
    }
    if (!config.callbackUrl || !config.callbackUrl.startsWith('https://')) {
      throw new Error(
        'DARAJA_ENVIRONMENT is set to production, but DARAJA_CALLBACK_URL is missing or not an https:// URL.'
      );
    }
  }

  if (config.consumerKey && config.consumerSecret && config.passkey && config.callbackUrl) {
    try {
      const token = await getDarajaOAuthToken(config);
      const timestamp = getDarajaTimestamp();
      const password = Buffer.from(`${config.shortcode}${config.passkey}${timestamp}`).toString('base64');
      const baseUrl = config.environment === 'production'
        ? 'https://api.safaricom.co.ke'
        : 'https://sandbox.safaricom.co.ke';

      const stkPayload = {
        BusinessShortCode: config.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: roundedAmount,
        PartyA: formattedPhone,
        PartyB: config.shortcode,
        PhoneNumber: formattedPhone,
        CallBackURL: config.callbackUrl,
        AccountReference: '20159160',
        TransactionDesc: `Lymbo Fresh Eggs Order #${params.orderId}`
      };

      const res = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(stkPayload)
      });

      const data = await res.json();

      if (data.ResponseCode === '0') {
        // Update order in persistent store with checkout request ID
        const db = loadDatabase();
        const order = db.orders.find(o => o.id === params.orderId);
        if (order) {
          order.darajaCheckoutRequestId = data.CheckoutRequestID;
          saveDatabase();
        }

        addAuditLog(
          'daraja_gateway',
          'daraja@safaricom.co.ke',
          'system',
          params.clientIp || '127.0.0.1',
          'DARAJA_STK_PUSH_INITIATED',
          `Safaricom Daraja STK Push sent to ${formattedPhone} for KES ${roundedAmount}. CheckoutRequestID: ${data.CheckoutRequestID}`,
          params.orderId
        );

        return {
          success: true,
          mode: config.environment === 'production' ? 'daraja_live' : 'daraja_sandbox',
          MerchantRequestID: data.MerchantRequestID,
          CheckoutRequestID: data.CheckoutRequestID,
          CustomerMessage: data.CustomerMessage || `STK Push prompt sent to ${formattedPhone}. Please enter your M-Pesa PIN on your phone.`,
          paybill: config.shortcode,
          account: '20159160',
          amount: roundedAmount
        };
      } else {
        throw new Error(data.ResponseDescription || 'Daraja STK push rejected by carrier');
      }
    } catch (err: unknown) {
      if (config.environment === 'production') {
        throw err instanceof Error ? err : new Error(String(err));
      }
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('Daraja sandbox STK Push failed, falling back to local sandbox simulator:', msg);
    }
  }

  // Graceful Sandbox / Simulation Mode (Never allowed in Daraja production mode)
  if (config.environment === 'production') {
    throw new Error('Simulation mode is disabled when DARAJA_ENVIRONMENT=production.');
  }
  const checkoutRequestId = `ws_CO_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
  const merchantRequestId = `MR_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;

  // Generate plausible Safaricom M-Pesa transaction code (e.g. SKH892301A)
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let simCode = 'S';
  for (let i = 0; i < 4; i++) simCode += letters[Math.floor(Math.random() * letters.length)];
  for (let i = 0; i < 4; i++) simCode += Math.floor(Math.random() * 10);
  simCode += letters[Math.floor(Math.random() * letters.length)];

  const db = loadDatabase();
  const order = db.orders.find(o => o.id === params.orderId);
  if (order) {
    order.darajaCheckoutRequestId = checkoutRequestId;
    saveDatabase();
  }

  addAuditLog(
    'daraja_gateway_sim',
    'daraja-sandbox@lymboventures.co.ke',
    'system',
    params.clientIp || '127.0.0.1',
    'DARAJA_STK_PUSH_SIMULATED',
    `Simulated Daraja STK Push generated for ${formattedPhone} (KES ${roundedAmount}). CheckoutRequestID: ${checkoutRequestId}. Simulated code: ${simCode}`,
    params.orderId
  );

  return {
    success: true,
    mode: 'simulation',
    MerchantRequestID: merchantRequestId,
    CheckoutRequestID: checkoutRequestId,
    ResponseCode: '0',
    ResponseDescription: 'Success. Request accepted for processing',
    CustomerMessage: `Success. M-Pesa prompt sent to ${formattedPhone}. Please check your phone and enter your PIN.`,
    paybill: '625625',
    account: '20159160',
    simulatedTransactionCode: simCode,
    amount: roundedAmount,
    phone: formattedPhone
  };
}

// Process Daraja Webhook Callback (POST /api/mpesa/callback)
export function processDarajaCallback(body: any, clientIp: string) {
  try {
    const stkCallback = body?.Body?.stkCallback;
    if (!stkCallback) {
      return { success: false, error: 'Malformed Daraja callback payload' };
    }

    const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = stkCallback;

    const db = loadDatabase();
    const order = db.orders.find(o => o.darajaCheckoutRequestId === CheckoutRequestID);

    if (ResultCode === 0) {
      // Payment Successful
      let mpesaReceiptNumber = '';
      let amount = 0;
      let phoneNumber = '';

      if (CallbackMetadata?.Item) {
        for (const item of CallbackMetadata.Item) {
          if (item.Name === 'MpesaReceiptNumber') mpesaReceiptNumber = String(item.Value);
          if (item.Name === 'Amount') amount = Number(item.Value);
          if (item.Name === 'PhoneNumber') phoneNumber = String(item.Value);
        }
      }

      if (order) {
        order.paymentStatus = 'paid';
        order.mpesaTransactionCode = mpesaReceiptNumber || `MPESA-${Date.now().toString().slice(-7)}`;
        order.orderStatus = 'processing';
        order.updatedAt = new Date().toISOString();
        saveDatabase();

        addAuditLog(
          'daraja_callback',
          'daraja-webhook@safaricom.co.ke',
          'system',
          clientIp,
          'DARAJA_CALLBACK_PAID',
          `Order ${order.id} paid via Daraja STK Push. Receipt: ${order.mpesaTransactionCode}, Amount: KES ${amount}, Phone: ${phoneNumber}`,
          order.id
        );

        broadcastSyncEvent('order_updated', order);
      }

      return {
        success: true,
        status: 'PAID',
        receipt: mpesaReceiptNumber,
        orderId: order?.id
      };
    } else {
      // Payment Cancelled or Failed
      if (order) {
        order.paymentStatus = 'unpaid';
        saveDatabase();

        addAuditLog(
          'daraja_callback',
          'daraja-webhook@safaricom.co.ke',
          'system',
          clientIp,
          'DARAJA_CALLBACK_FAILED',
          `Order ${order.id} Daraja payment failed: ${ResultDesc} (Code ${ResultCode})`,
          order.id
        );

        broadcastSyncEvent('order_updated', order);
      }

      return {
        success: false,
        status: 'FAILED',
        error: ResultDesc,
        orderId: order?.id
      };
    }
  } catch (err: any) {
    console.error('Error processing Daraja callback:', err);
    return { success: false, error: err.message };
  }
}
