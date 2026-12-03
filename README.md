# MediSmart

MediSmart is a full-stack pharmacy operations starter for an Indian medical store. It includes a React/TypeScript dashboard and POS, an Express REST API, and a Prisma relational data model. It is designed to run locally without a PostgreSQL server; SQLite is used for the development database. The schema is branch-aware, but a production deployment should use PostgreSQL and a reviewed migration process. Rollup's Node WASM build is used so Vite can run in environments that block native addon binaries.

## Requirements

- Node.js 20+
- npm

## Run locally

1. Copy `.env.example` to `.env`.
2. Set `JWT_SECRET` to a random secret with at least 32 characters and set a non-default `DEMO_ADMIN_PASSWORD`.
3. Install dependencies and initialize the database:

   ```sh
   npm install
   npm run db:push
   npm run db:seed
   ```

4. Start the API and web app:

   ```sh
   npm run dev
   ```

5. Open `http://localhost:5173`. The seeded owner account is `admin@medismart.local`; use the password configured as `DEMO_ADMIN_PASSWORD`.

The API listens on port 4000 by default. Change `WEB_ORIGIN` and `PORT` as needed. Do not use the demo seed credentials in a real deployment.

## What is implemented

- Role-aware login (Owner, Pharmacist, Billing, Inventory), JWT authentication, request rate limiting, Zod request validation, password hashing, security headers, and audit records for key inventory and billing operations.
- Medicine catalogue, suppliers, batch-level inventory receipts, stock adjustments with reasons, branch-scoped batches and stock history.
- Month-level printed expiry handling (a `YYYY-MM` expiry is stored through the end of that month); FEFO sale allocation; exclusion of expired/non-active stock; conditional stock decrements and atomic invoice/stock transactions.
- POS, invoice history, payment method and partial-payment recording, tax-inclusive GST extraction, prescription checks for non-OTC items, sales dashboard, low-stock and near-expiry views, and sales CSV export.
- Seed data is explicitly demo data. The dashboard and business screens read persisted database records.

## API overview

All routes other than health check and login require `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness check |
| POST | `/api/auth/login` | Sign in |
| GET / POST | `/api/medicines` | Search/list and create medicines |
| PATCH | `/api/medicines/:id/archive` | Safely archive a medicine with no remaining stock |
| GET | `/api/batches` | List branch stock batches |
| POST | `/api/stock/receive` | Receive batch stock and optionally record a supplier invoice |
| POST | `/api/stock/adjust` | Audited, reason-required stock adjustment |
| GET / POST | `/api/suppliers` | List and create supplier records |
| GET / POST | `/api/sales` | List invoices and create a sale |
| GET | `/api/dashboard` | Dashboard metrics and alerts |
| GET | `/api/notifications` | List notifications |
| PATCH | `/api/notifications/:id/read` | Mark notification read |

Amounts in API writes are entered in rupees; persisted money is integer paise. Sale creation requires a unique idempotency UUID. GST is extracted from the tax-inclusive batch MRP. Configure and have a qualified professional review tax and invoice rules before using this for statutory invoicing.

## Tests

```sh
npm test
npm run build
```

## Current scope and production gaps

This is a working core, not a claim of automatic legal compliance or a complete production deployment. Customer/supplier returns, full purchase payment and credit workflows, invoice PDF/printing, email alerts, scheduled backups/restoration, configurable alert thresholds, multi-user administration, controlled-drug register exports, and full GST invoice configuration are not implemented. Prescription verification is represented by a POS flag/reference and audit entry; it does not replace pharmacist review or statutory records. Role and branch controls, backup/restore, cookie-based session handling, and operational monitoring should receive deployment-specific review. No medicine or dosage recommendation is provided.
