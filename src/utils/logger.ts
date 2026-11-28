import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  service: string;
  message: string;
  context?: Record<string, unknown>;
}

export interface TrackedErrorRecord {
  id: string;
  timestamp: string;
  message: string;
  path?: string;
  method?: string;
  statusCode?: number;
}

const SERVICE_NAME = 'lymbo-ventures-api';
const MAX_TRACKED_ERRORS = 100;
const recentErrors: TrackedErrorRecord[] = [];

const SENSITIVE_KEY_RE = /(password|pass|secret|token|authorization|cookie|smtpPass|appPassword|apiKey)/i;

export function sanitizeLogContext(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[Truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > 500 ? `${value.slice(0, 500)}...` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeLogContext(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : sanitizeLogContext(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

function writeLog(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  if (process.env.VITEST === 'true' && level === 'debug') return;
  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    message,
    ...(context ? { context: sanitizeLogContext(context) as Record<string, unknown> } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else if (process.env.VITEST !== 'true') {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => writeLog('debug', message, context),
  info: (message: string, context?: Record<string, unknown>) => writeLog('info', message, context),
  warn: (message: string, context?: Record<string, unknown>) => writeLog('warn', message, context),
  error: (message: string, context?: Record<string, unknown>) => writeLog('error', message, context),
};

export const errorTracker = {
  captureException(err: unknown, meta?: { path?: string; method?: string; statusCode?: number }): TrackedErrorRecord {
    const message =
      err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unexpected server error';
    const record: TrackedErrorRecord = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      message: message.slice(0, 300),
      path: meta?.path,
      method: meta?.method,
      statusCode: meta?.statusCode,
    };
    recentErrors.unshift(record);
    if (recentErrors.length > MAX_TRACKED_ERRORS) {
      recentErrors.length = MAX_TRACKED_ERRORS;
    }
    logger.error('Captured exception', {
      errorId: record.id,
      errorMessage: record.message,
      path: meta?.path,
      method: meta?.method,
      statusCode: meta?.statusCode,
    });
    return record;
  },
  getSummary() {
    return {
      totalCaptured: recentErrors.length,
      latestTimestamp: recentErrors[0]?.timestamp ?? null,
    };
  },
  getRecentErrors(limit = 20): TrackedErrorRecord[] {
    return recentErrors.slice(0, Math.max(1, Math.min(limit, MAX_TRACKED_ERRORS)));
  },
  clearForTest() {
    recentErrors.length = 0;
  },
};

export function requestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId =
    (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id'].trim()) ||
    crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);

  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  const startedAt = performance.now();
  res.on('finish', () => {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const level: LogLevel = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    writeLog(level, 'HTTP API request completed', {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
    });
  });
  next();
}
