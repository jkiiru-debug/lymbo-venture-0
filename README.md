# Lymbo Ventures — Egg Distribution & Operations Platform

Production web platform and operations backend for **Lymbo Ventures General Supplies** (Mombasa, Kenya), supporting customer egg tray ordering, Mombasa delivery-zone cost calculation, M-Pesa Daraja payment verification, stock ledger tracking, dispatch routing, immutable audit trails, automated daily PDF summary emails, automated SQLite snapshot backups, and an Admin/Staff governance portal.

## Architecture Overview

```
├── server.ts                         # Thin Express HTTP entrypoint, security headers, Vite dev mount
├── src/
│   ├── App.tsx                       # Root storefront & authenticated portal router
│   ├── config/                       # Super-Admin lock & database initialization
│   ├── routes/                       # Modular Express API routers:
│   │   ├── routeContext.ts           # Auth/RBAC guards, cookie options, SESSION_SECRET, SSE helpers
│   │   ├── healthRoutes.ts           # /healthz, /api/health, /api/health/ready
│   │   ├── publicRoutes.ts           # /api/public/* & /api/customer/* storefront & tracker routes
│   │   ├── authRoutes.ts             # Staff registration, verification, login/logout & /api/admin/config
│   │   ├── staffRoutes.ts            # Staff approvals, RBAC overrides, status & password management
│   │   ├── emailRoutes.ts            # Outbox, daily summary dispatch, SMTP verification & settings
│   │   ├── adminContentRoutes.ts     # Testimonials, seasonal offers, live pricing & push broadcasts
│   │   ├── crudRoutes.ts             # Enriched shipments clearance & generic resource CRUD
│   │   ├── ordersRoutes.ts           # Order lifecycle, Paybill email approval, deliveries & stock
│   │   ├── paymentsRoutes.ts         # Payments ledger & Safaricom Daraja /api/mpesa/callback webhook
│   │   ├── analyticsAndReportRoutes.ts # Analytics, CSV exports & daily summary PDF generator
│   │   └── auditAndBackupRoutes.ts   # Immutable audit logs, manual/scheduled backups & /api/cron/backup
│   ├── services/                     # Daraja M-Pesa, Twilio SMS, SMTP/Resend email, daily PDF report
│   ├── validation/                   # Zod request payload schemas & middleware
│   ├── utils/                        # Structured JSON logger, error tracker, CSV formula-injection guard
│   ├── db/                           # SQLite engine (node:sqlite), migrations
│   └── components/lymbo/             # StorefrontView (+ storefront/*), AdminPortal (+ governance/*)
├── scripts/                          # Super-admin migration & verification scripts
├── tests/                            # Vitest API, DB, launch-readiness & security test suites
├── QA_CHECKLIST.md                   # Pre-launch end-to-end & failure-mode manual QA checklist
└── SECURITY_INCIDENT.md              # Post-audit credential rotation & git history purge runbook
```

## Prerequisites

- **Node.js** `>= 22.0.0` (uses built-in `node:sqlite` and native TypeScript execution)
- **npm** `>= 10.0.0`

## Quick Start (Fresh Clone)

1. **Install dependencies**:
   ```bash
   npm ci
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Set strong values in `.env` for `LYMBO_ADMIN_PASSWORD`, `SESSION_SECRET`, and (for live email/payments) `SMTP_PASS`/`GMAIL_APP_PASSWORD` or `RESEND_API_KEY`, plus Safaricom `DARAJA_*` credentials. Keep `DARAJA_ENVIRONMENT="sandbox"` until staging QA in `QA_CHECKLIST.md` passes.

3. **Initialize or verify the database**:
   ```bash
   npm run init:admin
   ```

4. **Start the development server** (runs Vite + Express API on port `3000`):
   ```bash
   npm run dev
   ```

5. **Verify health endpoints**:
   - `GET http://localhost:3000/healthz`
   - `GET http://localhost:3000/api/health`
   - `GET http://localhost:3000/api/health/ready`

## Available Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Express API + Vite frontend dev server on port 3000 |
| `npm run build` | Build production frontend assets into `dist/` |
| `npm start` | Start production Express server (`node server.ts`) |
| `npm test` | Run all Vitest integration, launch-readiness, security, validation & DB suites |
| `npm run typecheck` | Run TypeScript compiler type checking (`tsc --noEmit`) |
| `npm run lint` | Run `tsc --noEmit` and ESLint across `src/`, `server.ts`, and `tests/` |
| `npm run format:check` | Check code formatting with Prettier |
| `npm run init:admin` | Verify or initialize locked Super-Admin SQLite state |

## Automated Backups & Daily Executive Summary

- **Automated SQLite Snapshots**: On server boot and every hour, `startAutomatedBackupScheduler()` checks the `backups` table and creates a SHA-256 checksummed JSON snapshot under `LYMBO_BACKUP_DIR` (`./data/backups`) whenever no backup exists within the last 24 hours. External schedulers can also call `POST /api/cron/backup` with `Authorization: Bearer <CRON_SECRET>`.
- **Daily Executive Summary PDF**: Dispatched daily via Gmail SMTP/Resend (`startDailySummaryScheduler()`).

## Docker Deployment

```bash
cp .env.example .env
# Edit .env with production credentials
docker compose up --build -d
```

SQLite data (`data/*.db*`) and backups (`data/backups/`) persist across container restarts in the `lymbo_data` named volume and are excluded from version control via `.gitignore`.
