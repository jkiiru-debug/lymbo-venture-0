import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCsvRow, sanitizeCsvCell } from '../src/utils/csv.ts';
import { parseKenyanMobilePhone, extractSafeUserPhone } from '../src/utils/kenyanPhone.ts';
import { sanitizeLogContext } from '../src/utils/logger.ts';

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'data') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|py)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Security Hygiene & Input Sanitization', () => {
  it('contains zero legacy hardcoded admin/staff password literals in source', () => {
    const root = process.cwd();
    const targets = [
      path.join(root, 'server.ts'),
      ...collectSourceFiles(path.join(root, 'src')),
      ...collectSourceFiles(path.join(root, 'scripts')),
    ];

    const forbiddenFragments = [
      ['SUPER_ADMIN_DEFAULT', 'PASSWORD'].join('_'),
      ['20@', 'Kiiru', '00'].join(''),
      ['20lymbo', 'ventures', '@26'].join(''),
      ['LymboStaff', '@2026'].join(''),
      ['LymboApplicant', '@2026'].join(''),
    ];

    for (const filePath of targets) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const token of forbiddenFragments) {
        expect(content.includes(token), `Unexpected forbidden token in ${filePath}`).toBe(false);
      }
    }
  });

  it('neutralizes CSV spreadsheet formula injection payloads', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"');
    expect(sanitizeCsvCell('-1+1')).toBe('"\'-1+1"');
    expect(sanitizeCsvCell('@HYPERLINK("http://evil.test")')).toBe(
      '"\'@HYPERLINK(""http://evil.test"")"'
    );
    expect(buildCsvRow(['SO-2026-001', 'Nyali "Hotel"', 1200])).toBe(
      '"SO-2026-001","Nyali ""Hotel""","1200"'
    );
  });

  it('redacts sensitive secrets from structured log contexts', () => {
    const sanitized = sanitizeLogContext({
      email: 'ops@lymbo.test',
      password: 'plaintext-secret-value',
      smtpPass: 'app-password-secret',
      token: 'bearer-token-secret',
      nested: {
        authorization: 'Bearer xyz',
        safeField: 'Nyali',
      },
    }) as Record<string, any>;

    expect(sanitized.email).toBe('ops@lymbo.test');
    expect(sanitized.password).toBe('[REDACTED]');
    expect(sanitized.smtpPass).toBe('[REDACTED]');
    expect(sanitized.token).toBe('[REDACTED]');
    expect(sanitized.nested.authorization).toBe('[REDACTED]');
    expect(sanitized.nested.safeField).toBe('Nyali');
  });

  it('normalizes local and international Kenyan mobile phone numbers safely', () => {
    const local = parseKenyanMobilePhone('0712 345 678');
    expect(local.valid).toBe(true);
    if (local.valid) {
      expect(local.e164).toBe('+254712345678');
      expect(local.whatsappDigits).toBe('254712345678');
    }

    const intl = parseKenyanMobilePhone('+254112233445');
    expect(intl.valid).toBe(true);
    if (intl.valid) {
      expect(intl.local).toBe('0112233445');
    }

    expect(parseKenyanMobilePhone('not-a-phone').valid).toBe(false);
    expect(extractSafeUserPhone(null)).toBe('');
    expect(extractSafeUserPhone({ customer_phone: ' 0727811266 ' })).toBe('0727811266');
  });
});
