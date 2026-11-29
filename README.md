# Quotation & Billing Management System

React (Vite) + Express + PostgreSQL (Prisma). Single business-owner app covering quotations, invoices, proforma invoices, purchase orders, delivery notes, payment receipts, credit/debit notes, expenses, reports, offline/PWA and backup.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Monorepo, Express, Prisma schema, GST engine, document numbering, Vite shell | **Written, not yet run** |
| 2 | Dashboard (live data), company profile + uploads, shared components, settings API | **Written, not yet run** (see docs/PHASE-2.md) |
| 3–11 | Masters, quotations, invoices, payments, PO/PI/DN, notes, PDF, reports, PWA, security, tests | Pending |

Phase 1 was authored in an environment with no package-install access, so nothing has been installed, compiled, migrated or tested yet. Run the checklist below before moving on.

## Requirements
Node 20+, PostgreSQL 14+.

## Setup
```bash
cp .env.example backend/.env        # edit DATABASE_URL
npm install                         # installs both workspaces
npm run prisma:generate
npm run prisma:migrate -- --name init   # creates the first migration
npm run dev:backend                 # http://localhost:4000/api/health
npm run dev:frontend                # http://localhost:5173
npm test                            # GST engine unit tests
```

## Verification checklist (Phase 1)
1. `npm run typecheck --workspace backend` and `--workspace frontend` pass.
2. `GET /api/health` returns `{"status":"ok","database":"connected"}`.
3. Dashboard page shows API and database connected.
4. `npm test` passes the GST unit tests.

## Design notes
- Money uses `Decimal(14,2)` in PostgreSQL and `decimal.js` in code; no floats.
- Every document stores customer/company snapshots and per-line product snapshots, so edits to masters never alter issued documents.
- Document numbers come from `DocumentSequence` via an atomic upsert-increment inside the creating transaction (no duplicates, never reused). Format is `QT-00001`, or `QT/2026-27/00001` when financial-year numbering is on.
- Auth is optional (`AUTH_ENABLED`); with it off, anyone who can reach the API can read business data, so enable it for any hosted deployment.
