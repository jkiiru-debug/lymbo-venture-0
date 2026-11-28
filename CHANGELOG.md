# Changelog

All notable changes to the Lymbo Ventures platform are documented in this file.

## [1.0.0] - 2026-11-28

### Security & Configuration
- Eliminated all hardcoded admin and staff password literals across SQLite, seed store, and migration scripts.
- Completed `.env.example` with every runtime, SQLite, auth, Daraja, Twilio, and SMTP environment variable.
- Scoped `main.py` CORS headers to `LYMBO_ALLOWED_ORIGIN` instead of wildcard `*`.
- Added Zod request validation schemas and CSV formula-injection sanitization.

### Architecture, Observability & Code Cleanliness
- Added structured JSON logger with automatic secret redaction, request-ID tracing (`X-Request-Id`), and in-memory error tracking.
- Added live health check endpoints (`/healthz`, `/api/health`, `/api/health/ready`) in both `server.ts` and `main.py`.
- Modularized Express route handlers into `src/routes/` (`healthRoutes`, `emailRoutes`, `analyticsAndReportRoutes`, `auditAndBackupRoutes`).
- Decomposed `GovernanceTabPanels.tsx` and `StorefrontView.tsx` into focused domain components.
- Removed duplicate vendored `jsQR.js` copies and duplicate Python copies.

### Testing, CI/CD & Onboarding
- Added runnable Vitest suites (validation, security hygiene, SQLite/PDF reporting, Express HTTP integration) and Python `unittest` suite for `main.py`.
- Replaced unrelated Jekyll workflow with `.github/workflows/ci.yml` running typecheck, ESLint, Vitest, Vite build, and Python tests.
- Added ESLint, Prettier, `package-lock.json`, Dependabot config, `Dockerfile`, `docker-compose.yml`, `.devcontainer/devcontainer.json`, `README.md`, and `CONTRIBUTING.md`.
