import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  authLoginSchema,
  dailySummarySettingsSchema,
  publicOrderSchema,
  staffRegisterSchema,
  stockMovementSchema,
  validateBody,
} from '../src/validation/schemas.ts';

describe('Zod validation schemas', () => {
  it('accepts valid login credentials and trims email', () => {
    const res = authLoginSchema.safeParse({
      email: '  jkiiru8251@gmail.com ',
      password: 'StrongPassword#2026',
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.email).toBe('jkiiru8251@gmail.com');
    }
  });

  it('rejects malformed email or empty password on login', () => {
    expect(authLoginSchema.safeParse({ email: 'not-an-email', password: 'abc' }).success).toBe(false);
    expect(authLoginSchema.safeParse({ email: 'staff@lymbo.test', password: '' }).success).toBe(false);
  });

  it('enforces minimum password length on staff registration', () => {
    const shortPw = staffRegisterSchema.safeParse({
      fullName: 'Amina Said',
      email: 'amina@lymbo.test',
      password: '123',
    });
    expect(shortPw.success).toBe(false);

    const valid = staffRegisterSchema.safeParse({
      fullName: 'Amina Said',
      email: 'amina@lymbo.test',
      password: 'StrongPassword#2026',
      requestedPosition: 'sales_officer',
    });
    expect(valid.success).toBe(true);
  });

  it('validates public egg order payloads and rejects negative quantities', () => {
    const invalid = publicOrderSchema.safeParse({
      customerName: 'Tudor Academy',
      customerPhone: '0712345678',
      quantity: -5,
    });
    expect(invalid.success).toBe(false);

    const valid = publicOrderSchema.safeParse({
      customerName: 'Tudor Academy',
      customerPhone: '+254712345678',
      customerType: 'institution',
      deliveryArea: 'Tudor',
      quantity: 25,
    });
    expect(valid.success).toBe(true);
  });

  it('validates stock movement quantities and ISO dates', () => {
    expect(
      stockMovementSchema.safeParse({
        product_id: 1,
        quantity: 0,
        moved_on: '2026-11-28',
      }).success
    ).toBe(false);

    expect(
      stockMovementSchema.safeParse({
        product_id: 1,
        quantity: 120,
        moved_on: '28-11-2026',
      }).success
    ).toBe(false);

    expect(
      stockMovementSchema.safeParse({
        product_id: 1,
        quantity: 120,
        moved_on: '2026-11-28',
        note: 'Morning farm delivery',
      }).success
    ).toBe(true);
  });

  it('validates daily summary schedule bounds', () => {
    expect(
      dailySummarySettingsSchema.safeParse({
        enabled: true,
        sendHourEat: 25,
        sendMinuteEat: 0,
      }).success
    ).toBe(false);

    expect(
      dailySummarySettingsSchema.safeParse({
        enabled: true,
        sendHourEat: 18,
        sendMinuteEat: 30,
        lowStockThreshold: 50,
        recipientEmails: ['ops@lymbo.test'],
        includePdfAttachment: true,
      }).success
    ).toBe(true);
  });
});

describe('validateBody Express middleware', () => {
  it('returns 400 with validationIssues on invalid payload', () => {
    const middleware = validateBody(authLoginSchema);
    const req = { body: { email: 'bad', password: '' } } as Request;
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const res = { status } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.any(String),
        validationIssues: expect.any(Array),
      })
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('sanitizes req.body and calls next() on valid payload', () => {
    const middleware = validateBody(authLoginSchema);
    const req = { body: { email: '  ops@lymbo.test ', password: 'ValidPass#99' } } as Request;
    const res = { status: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;

    middleware(req, res, next);

    expect(req.body.email).toBe('ops@lymbo.test');
    expect(next).toHaveBeenCalledTimes(1);
  });
});
