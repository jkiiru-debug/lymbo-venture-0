import nodemailer from 'nodemailer';
import {
  getEffectiveSmtpRuntimeConfig,
  recordEmailVerifyStatus,
} from '../db/lymboSqlite.ts';

export const WEBSITE_SENDER_EMAIL = 'lymboventures0@gmail.com';
export const DEFAULT_FROM_HEADER = `Lymbo Ventures <${WEBSITE_SENDER_EMAIL}>`;

export interface OrderConfirmationEmailPayload {
  orderId: number;
  orderNumber: string;
  customerName: string;
  customerArea: string;
  customerAddress: string | null;
  recipientEmail: string;
  fromEmail: string;
  subject: string;
  paybillNumber: string;
  accountNumber: string;
  eggsSubtotal: number;
  transportFee: number;
  totalBilled: number;
  amountPaid: number;
  amountToPay: number;
  formattedEggsSubtotal: string;
  formattedTransportFee: string;
  formattedTotalBilled: string;
  formattedAmountPaid: string;
  formattedAmount: string;
  itemsSummary: string;
  approvedBy: string;
  textBody: string;
  htmlBody: string;
}

export interface EmailSendOutcome {
  ok: boolean;
  provider: 'resend' | 'smtp' | 'local_outbox';
  providerMessageId?: string | null;
  errorMessage?: string | null;
}

export interface EmailTransportStatus {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'unconfigured';
  senderEmail: string;
  authVerified: boolean;
  requiresAppPassword: boolean;
  lastVerifiedAt: string | null;
  lastVerifyError: string | null;
  missingRequirements: string[];
}

export interface SmtpVerificationResult {
  ok: boolean;
  host: string;
  port: number;
  user: string;
  requiresAppPassword: boolean;
  errorMessage: string | null;
}

const BASIC_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isValidDeliveryEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 3 && trimmed.length <= 254 && BASIC_EMAIL_RE.test(trimmed);
}

export function resolveConfiguredFromEmail(): string {
  const configured = process.env.EMAIL_FROM || process.env.SMTP_FROM || '';
  if (configured.trim()) return configured.trim();
  const runtime = getEffectiveSmtpRuntimeConfig();
  if (runtime.senderEmail && isValidDeliveryEmail(runtime.senderEmail)) {
    return `${runtime.senderName || 'Lymbo Ventures'} <${runtime.senderEmail}>`;
  }
  return DEFAULT_FROM_HEADER;
}

export function formatSmtpDiagnosticError(err: unknown, smtpHost: string, smtpUser: string): {
  message: string;
  requiresAppPassword: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown SMTP error');
  const requiresAppPassword =
    raw.includes('534-5.7.9') ||
    raw.includes('Application-specific password required') ||
    raw.includes('InvalidSecondFactor');

  if (requiresAppPassword) {
    return {
      requiresAppPassword: true,
      message:
        `Gmail rejected the standard login password for ${smtpUser} (534-5.7.9 Application-specific password required). Google requires a 16-character Google App Password (Account Security -> 2-Step Verification -> App passwords) to send mail via ${smtpHost}.`,
    };
  }

  if (raw.includes('535-5.7.8') || raw.includes('Username and Password not accepted')) {
    return {
      requiresAppPassword: true,
      message:
        `Gmail rejected the SMTP credentials for ${smtpUser} (535-5.7.8). Ensure 2-Step Verification is enabled and paste a valid 16-character Google App Password.`,
    };
  }

  return {
    requiresAppPassword: false,
    message: `SMTP (${smtpHost}) error: ${raw}`,
  };
}

export function getEmailTransportStatus(): EmailTransportStatus {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const runtime = getEffectiveSmtpRuntimeConfig();

  if (resendKey) {
    return {
      configured: true,
      provider: 'resend',
      senderEmail: resolveConfiguredFromEmail(),
      authVerified: true,
      requiresAppPassword: false,
      lastVerifiedAt: runtime.lastVerifiedAt,
      lastVerifyError: null,
      missingRequirements: [],
    };
  }

  const requiresAppPassword = Boolean(
    runtime.lastVerifyError &&
      (runtime.lastVerifyError.includes('534-5.7.9') ||
        runtime.lastVerifyError.includes('Application-specific password') ||
        runtime.lastVerifyError.includes('535-5.7.8'))
  );

  if (runtime.smtpHost && runtime.smtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      senderEmail: resolveConfiguredFromEmail(),
      authVerified: runtime.authVerified,
      requiresAppPassword,
      lastVerifiedAt: runtime.lastVerifiedAt,
      lastVerifyError: runtime.lastVerifyError,
      missingRequirements: requiresAppPassword
        ? ['16-character Google App Password for lymboventures0@gmail.com']
        : [],
    };
  }

  const missing: string[] = [];
  if (!runtime.smtpHost) missing.push('SMTP_HOST=smtp.gmail.com');
  if (!runtime.smtpUser) missing.push(`SMTP_USER=${WEBSITE_SENDER_EMAIL}`);
  if (!runtime.smtpPass) missing.push('SMTP_PASS (or GMAIL_APP_PASSWORD) — 16-character Google App Password');

  return {
    configured: false,
    provider: 'unconfigured',
    senderEmail: resolveConfiguredFromEmail(),
    authVerified: false,
    requiresAppPassword: false,
    lastVerifiedAt: runtime.lastVerifiedAt,
    lastVerifyError: runtime.lastVerifyError,
    missingRequirements: missing,
  };
}

export async function verifySmtpConnection(): Promise<SmtpVerificationResult> {
  const runtime = getEffectiveSmtpRuntimeConfig();
  if (!runtime.smtpHost || !runtime.smtpPass) {
    const msg = `SMTP password is not configured for ${runtime.smtpUser || WEBSITE_SENDER_EMAIL}.`;
    recordEmailVerifyStatus(false, msg);
    return {
      ok: false,
      host: runtime.smtpHost,
      port: runtime.smtpPort,
      user: runtime.smtpUser,
      requiresAppPassword: true,
      errorMessage: msg,
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: runtime.smtpHost,
      port: runtime.smtpPort,
      secure: runtime.smtpSecure,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      auth: {
        user: runtime.smtpUser,
        pass: runtime.smtpPass,
      },
    });
    await transporter.verify();
    recordEmailVerifyStatus(true, null);
    return {
      ok: true,
      host: runtime.smtpHost,
      port: runtime.smtpPort,
      user: runtime.smtpUser,
      requiresAppPassword: false,
      errorMessage: null,
    };
  } catch (err: unknown) {
    const diag = formatSmtpDiagnosticError(err, runtime.smtpHost, runtime.smtpUser);
    recordEmailVerifyStatus(false, diag.message);
    return {
      ok: false,
      host: runtime.smtpHost,
      port: runtime.smtpPort,
      user: runtime.smtpUser,
      requiresAppPassword: diag.requiresAppPassword,
      errorMessage: diag.message,
    };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPaybillConfirmationHtml(params: {
  orderId: number;
  orderNumber: string;
  customerName: string;
  customerArea: string;
  customerAddress: string | null;
  itemsSummary: string;
  paybillNumber: string;
  accountNumber: string;
  formattedEggsSubtotal: string;
  formattedTransportFee: string;
  formattedTotalBilled: string;
  formattedAmountPaid: string;
  formattedAmount: string;
  approvedBy: string;
}): string {
  const locationLine = params.customerAddress
    ? `${params.customerArea} (${params.customerAddress})`
    : params.customerArea;
  const whatsappText = encodeURIComponent(
    `Hello Lymbo Ventures, I have paid ${params.formattedAmount} for Order ${params.orderNumber} via Paybill ${params.paybillNumber} (Acct ${params.accountNumber}). My M-Pesa Transaction Code is: `
  );
  const whatsappShareUrl = `https://wa.me/254727811266?text=${whatsappText}`;

  return [
    '<!doctype html>',
    '<html><body style="font-family:Plus Jakarta Sans,Arial,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;margin:0;">',
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">',
    '  <div style="background:#145A32;color:#ffffff;padding:20px 24px;">',
    '    <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#fde68a;font-weight:700;">Lymbo Ventures General Supplies · Mombasa</div>',
    `    <h1 style="margin:6px 0 0;font-size:20px;">Order ${escapeHtml(params.orderNumber)} Approved</h1>`,
    '  </div>',
    '  <div style="padding:24px;font-size:14px;line-height:1.6;">',
    `    <p style="margin-top:0;">Hello <strong>${escapeHtml(params.customerName)}</strong>,</p>`,
    `    <p>Your order <strong>${escapeHtml(params.orderNumber)}</strong> (ID #${params.orderId}) has been reviewed and approved by <strong>${escapeHtml(params.approvedBy)}</strong>.</p>`,
    '    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:16px;margin:18px 0;">',
    '      <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#145A32;font-weight:700;margin-bottom:8px;">M-Pesa Paybill Payment Instructions</div>',
    `      <div><strong>Paybill Number:</strong> ${escapeHtml(params.paybillNumber)} (Lymbo Ventures Ltd)</div>`,
    `      <div><strong>Account Number:</strong> ${escapeHtml(params.accountNumber)}</div>`,
    `      <div><strong>Order Reference:</strong> ${escapeHtml(params.orderNumber)}</div>`,
    `      <div style="margin-top:8px;padding-top:8px;border-top:1px solid #bbf7d0;"><strong>Cost of Eggs:</strong> ${escapeHtml(params.formattedEggsSubtotal)}</div>`,
    `      <div><strong>Transport Fee (${escapeHtml(params.customerArea)}):</strong> ${escapeHtml(params.formattedTransportFee)}</div>`,
    `      <div><strong>Total Bill (Eggs + Transport):</strong> ${escapeHtml(params.formattedTotalBilled)}</div>`,
    `      <div><strong>Paid to Date:</strong> ${escapeHtml(params.formattedAmountPaid)}</div>`,
    `      <div style="margin-top:6px;font-size:16px;color:#145A32;"><strong>Amount to Be Paid: ${escapeHtml(params.formattedAmount)}</strong></div>`,
    '    </div>',
    '    <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;margin:16px 0;">',
    '      <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#92400e;font-weight:700;margin-bottom:6px;">Mandatory Before Dispatch</div>',
    '      <p style="margin:0 0 10px;font-size:13px;color:#78350f;">After paying via Lipa na M-Pesa, please <strong>share your M-Pesa Transaction Code</strong> on our website Order Tracker or send it directly via WhatsApp. <strong>Dispatch cannot begin until your transaction code is received and verified.</strong></p>',
    `      <a href="${whatsappShareUrl}" style="display:inline-block;background:#145A32;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:10px 16px;border-radius:8px;">Share M-Pesa Code via WhatsApp (+254 727 811 266)</a>`,
    '    </div>',
    '    <p style="margin-bottom:8px;"><strong>Order Summary:</strong></p>',
    `    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:13px;">`,
    `      <div><strong>Items:</strong> ${escapeHtml(params.itemsSummary)}</div>`,
    `      <div><strong>Delivery Zone:</strong> ${escapeHtml(locationLine)}</div>`,
    '    </div>',
    '    <p style="margin-top:16px;font-size:13px;color:#475569;">Lipa na M-Pesa Steps: M-Pesa → Paybill → Business No. <strong>' +
      escapeHtml(params.paybillNumber) +
      '</strong> → Account No. <strong>' +
      escapeHtml(params.accountNumber) +
      '</strong> → Amount <strong>' +
      escapeHtml(params.formattedAmount) +
      '</strong> → Share M-Pesa code on our Order Tracker or WhatsApp.</p>',
    `    <p style="margin-bottom:0;font-size:13px;color:#475569;">Dispatch &amp; Accounts Desk: +254 727 811 266 · ${WEBSITE_SENDER_EMAIL}</p>`,
    '  </div>',
    '</div>',
    '</body></html>',
  ].join('\n');
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export async function dispatchEmailMessage(params: {
  toEmail: string;
  fromEmail?: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  attachments?: EmailAttachment[];
}): Promise<EmailSendOutcome> {
  if (!isValidDeliveryEmail(params.toEmail)) {
    return {
      ok: false,
      provider: 'local_outbox',
      errorMessage: 'Recipient email address is missing or invalid.',
    };
  }

  const fromEmail = (params.fromEmail && params.fromEmail.trim()) || resolveConfiguredFromEmail();

  // Provider 1: Resend HTTPS API (if RESEND_API_KEY is explicitly configured)
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resendPayload: Record<string, unknown> = {
        from: fromEmail,
        to: [params.toEmail],
        reply_to: WEBSITE_SENDER_EMAIL,
        subject: params.subject,
        text: params.textBody,
        html: params.htmlBody,
      };
      if (params.attachments?.length) {
        resendPayload.attachments = params.attachments.map((att) => ({
          filename: att.filename,
          content: att.content.toString('base64'),
        }));
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(resendPayload),
      });
      const json = (await response.json().catch(() => ({}))) as { id?: string; message?: string; error?: string };
      if (!response.ok) {
        return {
          ok: false,
          provider: 'resend',
          errorMessage: json.message || json.error || `Resend API returned HTTP ${response.status}`,
        };
      }
      return {
        ok: true,
        provider: 'resend',
        providerMessageId: json.id ?? null,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        provider: 'resend',
        errorMessage: err instanceof Error ? err.message : 'Network error calling Resend email API',
      };
    }
  }

  // Provider 2: Gmail / SMTP via Nodemailer (env + SQLite email_settings)
  const runtime = getEffectiveSmtpRuntimeConfig();
  if (runtime.smtpHost && runtime.smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: runtime.smtpHost,
        port: runtime.smtpPort,
        secure: runtime.smtpSecure,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        auth: {
          user: runtime.smtpUser,
          pass: runtime.smtpPass,
        },
      });

      const info = await transporter.sendMail({
        from: fromEmail,
        replyTo: WEBSITE_SENDER_EMAIL,
        to: params.toEmail,
        subject: params.subject,
        text: params.textBody,
        html: params.htmlBody,
        attachments: params.attachments?.map((att) => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType || 'application/pdf',
        })),
      });

      recordEmailVerifyStatus(true, null);
      return {
        ok: true,
        provider: 'smtp',
        providerMessageId: info.messageId || null,
      };
    } catch (err: unknown) {
      const diag = formatSmtpDiagnosticError(err, runtime.smtpHost, runtime.smtpUser);
      recordEmailVerifyStatus(false, diag.message);
      return {
        ok: false,
        provider: 'smtp',
        errorMessage: diag.message,
      };
    }
  }

  // Optional explicit local simulation toggle for offline/CI test runs only (never allowed in production)
  if (process.env.NODE_ENV !== 'production' && process.env.EMAIL_SIMULATE_OUTBOX === 'true') {
    return {
      ok: true,
      provider: 'local_outbox',
      providerMessageId: null,
    };
  }

  // Fail loudly & accurately when no live SMTP/Gmail App Password or Resend key is set
  const errorMessage =
    `Live email sending is not configured for ${WEBSITE_SENDER_EMAIL}. Configure RESEND_API_KEY or SMTP_PASS/GMAIL_APP_PASSWORD.`;
  console.error('[EMAIL_DISPATCH_UNCONFIGURED]', {
    nodeEnv: process.env.NODE_ENV || 'development',
    toEmail: params.toEmail,
    subject: params.subject,
    errorMessage,
  });
  return {
    ok: false,
    provider: 'local_outbox',
    errorMessage,
  };
}
