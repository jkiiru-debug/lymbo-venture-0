import type { NextFunction, Request, Response } from 'express';
import { z, type ZodSchema } from 'zod';

export const emailStringSchema = z.string().trim().email('Please enter a valid email address');

export const authLoginSchema = z.object({
  email: emailStringSchema,
  password: z.string().min(1, 'Password is required').max(256, 'Password too long'),
});

export const staffRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  email: emailStringSchema,
  password: z.string().min(8, 'Password must be at least 8 characters').max(256),
  requestedPosition: z.string().trim().max(60).optional(),
  requested_position: z.string().trim().max(60).optional(),
});

export const publicOrderSchema = z.object({
  customerName: z.string().trim().min(2, 'Customer name is required').max(160),
  customerPhone: z.string().trim().min(9, 'Phone number is required').max(30),
  customerEmail: z.string().trim().email('Valid email address required').optional().or(z.literal('')),
  customerType: z.enum(['retail', 'institution']).default('retail'),
  deliveryArea: z.string().trim().min(2).max(100).optional(),
  area: z.string().trim().min(2).max(100).optional(),
  quantity: z.coerce.number().int().min(1, 'Order quantity must be at least 1 tray').max(50_000).optional(),
  trays: z.coerce.number().int().min(1, 'Order quantity must be at least 1 tray').max(50_000).optional(),
  paymentTiming: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const stockMovementSchema = z.object({
  product_id: z.coerce.number().int().positive().default(1),
  quantity: z.coerce.number().int().positive('Quantity must be a positive whole number').max(500_000),
  unit_cost: z.coerce.number().min(0).max(1_000_000).optional().nullable(),
  supplier_id: z.coerce.number().int().positive().optional().nullable(),
  moved_on: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format').optional(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const dailySummarySettingsSchema = z.object({
  enabled: z.boolean().optional(),
  sendHourEat: z.coerce.number().int().min(0).max(23).optional(),
  sendMinuteEat: z.coerce.number().int().min(0).max(59).optional(),
  lowStockThreshold: z.coerce.number().int().min(1).max(10_000).optional(),
  recipientEmails: z.union([z.array(emailStringSchema), z.string().trim()]).optional(),
  includePdfAttachment: z.boolean().optional(),
});

export const emailSettingsUpdateSchema = z.object({
  smtpUser: z.string().trim().email().optional(),
  appPassword: z.string().trim().min(4).max(200).optional(),
  smtpPass: z.string().trim().min(4).max(200).optional(),
});

export function validateBody<T extends ZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      res.status(400).json({
        error: firstIssue?.message || 'Invalid request payload',
        validationIssues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}
