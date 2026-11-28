# Security Summary

**Reviewed Files**: 8
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Origin Credential Access | `server.ts` | 161 | CORS headers reflected any caller origin (`req.headers.origin \|\| '*'`) alongside `Access-Control-Allow-Credentials: true`, and cookie-authenticated mutations lacked an origin guard. | High | Fixed | Replaced wildcard/reflected origin with strict allowlist matching the request host, `APP_URL`, and `ALLOWED_ORIGINS`, and added a same-origin / `X-Requested-With` CSRF guard for cookie-authenticated mutations. |
| Browser Token Storage | `src/utils/lymboApi.ts` | 1 | Staff and customer bearer tokens were persisted in `sessionStorage`, making them readable to any script running in the page context. | Medium | Fixed | Moved active session tokens strictly into in-memory JavaScript variables while relying on hardened `HttpOnly` cookies for reload persistence. |
| Public Order Lookup Enumeration | `server.ts` | 953 | `/api/public/orders` allowed short partial phone queries (such as 1 digit) and returned unmasked customer phone numbers without rate limiting. | Medium | Fixed | Enforced a minimum 9-digit phone requirement for phone lookups, masked `customer_phone` in public responses, lowered result caps, and added `authRateLimiter` across public lookup, M-Pesa submission, order placement, and ticket routes. |
| Direct Workspace Path Exposure & Caching | `server.ts` | 156 | Sensitive workspace files, security headers, and `Cache-Control: no-store` directives on authenticated endpoints were missing from the global middleware. | Medium | Fixed | Added early request blocking (`403`) for `.env`, `.git`, `.db`/`.sqlite`, `data/`, `backups/`, `src/db/`, `src/config/`, and `server.ts`, plus Content Security Policy (`frame-ancestors`), `no-store` cache headers on sensitive API routes, and strict `path.resolve` confinement on backup downloads. |
| Production Source Map Exposure | `vite.config.ts` | 23 | Production build configuration did not explicitly disable source maps or strip code comments, making frontend TypeScript source easier to inspect and copy. | Medium | Fixed | Explicitly configured `build.sourcemap: false`, `minify: 'esbuild'`, and `esbuild.legalComments: 'none'`. |
| Hardcoded Super-Admin Override | `src/db/lymboSqlite.ts` | 1341 | `enforceLockedCredentials: true` ignored `process.env.LYMBO_ADMIN_PASSWORD`, preventing environment-based credential rotation without editing source code. | Medium | Needs Follow-Up | Updated `migrateSuperAdmin` so `process.env.LYMBO_ADMIN_PASSWORD` always overrides the fallback default when set; configure `LYMBO_ADMIN_PASSWORD` in environment secrets before production launch. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Database Queries | `src/db/lymboSqlite.ts`, `server.ts` | Uses prepared statements and bound `?` parameters across SQLite queries and triggers. |
| Session Cookies | `server.ts` | Emits `HttpOnly; Secure; SameSite=None; Partitioned` over HTTPS (and `HttpOnly; SameSite=Lax` on local HTTP) with matching cookie-clear attributes. |
| Email & Payment Credentials | `src/db/migrations/002_create_email_settings.ts`, `src/services/emailService.ts` | Stores SMTP secrets in server environment variables and AES-256-GCM encrypted SQLite rows without exposing secrets to the browser. |
| Dispatch Clearance & Super-Admin Lock | `src/config/superAdminInit.ts`, `server.ts` | Enforces M-Pesa transaction verification prior to dispatch release and SQLite triggers locking super-admin permissions and immutable audit logs. |
| Package Dependency Audit | `package.json`, `bun.lock` | Ran `bun audit`: `xlsx@0.18.5` (imported only in unused legacy `src/utils/cdmisParser.ts`) has known advisories with no patched npm release; remove unused CDMIS files or migrate to `exceljs` when convenient. |

## PoC Verification

### 1. Cross-Origin Credentialed API Theft & CSRF Guard
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive CORS Origin Reflection & Missing Mutation CSRF Verification |
| Impact | High |
| Affected File | `server.ts:156` |
| Test Scenario | Simulated cross-origin `POST /api/orders/1/approve` with `Origin: https://evil.example` and a `lymbo_session` cookie (no explicit Bearer header). |

#### How It Was Fixed
Removed wildcard/arbitrary origin reflection (`req.headers.origin || '*'`) and added `isAllowedCorsOrigin` plus a server-side origin and `X-Requested-With` check for cookie-authenticated state-changing `/api/*` requests.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious cross-origin request arrives at global middleware (`server.ts:296`) with `Origin: https://evil.example`. | `isAllowedCorsOrigin` returns `false`, omitting `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials`. |
| 2 | Middleware evaluates cookie-authenticated `POST` guard (`server.ts:316`). | `originAllowed` evaluates to `false` because neither `Origin`, `Referer`, nor custom XHR authorization matches an allowed host. |
| 3 | Guard terminates request before reaching route handler (`server.ts:331`). | **Handled Safely (`403 Forbidden`)** |

#### Conclusion
**Fix Verified** - Untrusted third-party origins cannot receive credentialed CORS responses or trigger cookie-authenticated mutations.

### 2. Public Order Phone Enumeration Prevention
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Partial Phone Enumeration & Unmasked PII |
| Impact | Medium |
| Affected File | `server.ts:1098` |
| Test Scenario | `GET /api/public/orders?phone=7` sent by an unauthenticated client to dump customer records. |

#### How It Was Fixed
Added `authRateLimiter`, enforced a 9-digit minimum on phone lookups, reduced result cap to 20, and masked `customer_phone` in public responses via `maskPublicPhone`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `GET /api/public/orders` via `authRateLimiter` (`server.ts:1098`). | Request is subject to per-IP rate limiting. |
| 2 | `phone` strips non-digits (`"7"`, length 1) and reaches guard (`server.ts:1108`). | Fails `phone.length < 9` check when `ref` is empty. |
| 3 | Response returns `400 Bad Request` before running SQL `LIKE` query. | **Handled Safely (`400 Bad Request`)** |

#### Conclusion
**Fix Verified** - Short partial digit queries can no longer enumerate customer orders or expose raw customer mobile numbers.

### 3. Direct Workspace File & Backup Path Confinement
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Workspace Path Access / Path Boundary Bypass |
| Impact | High |
| Affected File | `server.ts:252`, `server.ts:6560` |
| Test Scenario | Unauthenticated `GET /.env` or `GET /data/lymbo_production.db`, and path-escaped backup filename resolution. |

#### How It Was Fixed
Added an early `SENSITIVE_PATH_RE` middleware blocking `.env`, `.db`, `data/`, `backups/`, `src/db/`, `src/config/`, and `server.ts`, plus strict `path.resolve` + `path.sep` directory confinement in `/api/backups/:id/download`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives for `/.env` or `/data/lymbo_production.db` (`server.ts:252`). | Path is URI-decoded and tested against `SENSITIVE_PATH_RE`. |
| 2 | Regex matches restricted path pattern before static or Vite middleware. | Immediately returns `403 Forbidden`. |
| 3 | Backup download resolves `path.resolve(baseDir, path.basename(...))` (`server.ts:6560`) and verifies `.startsWith(baseDir + path.sep)`. | **Handled Safely (`403` / Confined)** |

#### Conclusion
**Fix Verified** - Configuration files, SQLite databases, and server modules cannot be read over HTTP or escaped via path traversal.
