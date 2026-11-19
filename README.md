# Quotation & Billing Management System

React (Vite) + Express + PostgreSQL (Prisma). Single business-owner app covering quotations, invoices, proforma invoices, purchase orders, delivery notes, payment receipts, credit/debit notes, expenses, reports & analytics, global search, PDF generation, offline-capable PWA, and backup/restore.

## Status

All phases complete: masters (customers, suppliers, products), quotation builder, invoices & payments, PO/PI/DN, credit/debit notes & expenses, reports & global search, settings persistence, backup/restore, PWA shell, and an integration test suite. See `REFERENCE_ANALYSIS.md` for the prior-art review (no code was copied from the reference repositories — one is AGPL, the other unlicensed).

## Requirements

Node 20+, PostgreSQL 14+ (tested on 18).

## Setup

```bash
cp .env.example backend/.env        # edit DATABASE_URL
npm install                         # installs both workspaces
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run dev:backend                 # http://localhost:4000/api/health
npm run dev:frontend                # http://localhost:5173
npm test                            # GST engine + money-flow integration tests
```

## Feature map

| Module | Details |
|---|---|
| Dashboard | Live aggregation only — today's activity, totals, monthly sales/purchases/collections charts, invoice status mix, recent audit trail. |
| Masters | Customers, suppliers, products & services (with categories), company profile with logo/signature upload. Soft-delete when history exists. Uploads go to local disk or a Supabase Storage bucket, chosen by env. |
| Quotations | Builder with product snapshots, GST auto-split (CGST/SGST vs IGST from company vs party state), public share links, duplicate, convert to invoice/proforma. |
| Invoices | Created from quotations/proformas or standalone; `balanceDue` always live-computed from receipts minus non-deleted credit notes. Status flow UNPAID → PARTIALLY_PAID → PAID, CANCELLED. |
| Receipts | Allocates against open invoices (never more than the balance), leftover as unallocated advance; cancellation reverses allocations and recomputes invoices. |
| PO / Proforma / Delivery notes | Full lifecycle with statuses, cloning (delivery note `?fromInvoiceId=`), conversion chains. |
| Credit / debit notes | Linked credit notes validate against the invoice's live balance and reduce it; archiving a linked note writes a compensating ledger entry instead of deleting history. |
| Expenses | Multipart form-data with bill attachments (image/PDF) served back on request. |
| Reports | Sales & collections (KPIs, monthly quoted/invoiced/received, top customers, outstanding list), GST summary by month and by rate, expenses by category/month — all with date-range presets and custom range. |
| AI summaries | A plain-language card above every report explains the numbers (growth vs last month, top customer, overdue money, GST split, top spend category) in **English or Hinglish**, with copy and regenerate actions. |
| Payment reminders | Dashboard → *Needs attention* → **Draft reminders**: polite, editable WhatsApp/SMS drafts for overdue invoices. Per-invoice or all at once, one-click copy/WhatsApp. |
| Global search | `/search?q=` across customers, suppliers, products, quotations, invoices, receipts, proformas, POs; also reachable via **Ctrl+K**. |
| PDF | A4 PDFs for every document: logo, GST breakdown, amount in words, bank/UPI details, signature space, optional hide-pricing mode (quantity-only). |
| Settings | Prefixes per document type, financial-year numbering on/off + FY start month, GST enable, decimals, invoice footer, backup reminders, optional AI key/base URL/model/language — persisted in PostgreSQL. |
| Backup | `GET /api/backup/export` (full JSON snapshot) and `POST /api/backup/restore` (single-transaction replace; audit trail preserved). |
| Reports export | Every report tab downloads as a formatted Excel workbook (`GET /api/reports/{sales,gst,expenses}/export`). |
| Offline | Installable PWA: workbox service worker caches reads (masters + document lists, NetworkFirst), and mutations made offline are stored in an **IndexedDB sync queue** and replayed FIFO on reconnect — server-rejected entries are dropped, network failures keep their place. The sidebar shows the live queued count. |
| Sharing | Quotations and invoices share via WhatsApp / Email / Telegram / copy-link — customers open a public token page (`/public/quotations/:token` can accept/reject; `/public/invoices/:token` is read-only with live payment status). Tokens are minted on first share; no login needed. |
| Auth | Optional single-owner login: `/api/auth/login` issues a JWT verified on every API route (`AUTH_ENABLED=true`); frontend shows a login page, clears stale tokens on 401 and preserves the return path. Rate-limited. Docker compose enables it by default. |

## AI assistant (optional)

Both AI features ship with **deterministic templates**, so they work offline and without any account. Adding a
provider key only makes the wording more tailored:

1. **Settings → AI assistant** → paste an API key, base URL and model, pick the default language, then **Save**.
   The **Quick fill** buttons set base URL + model for OpenAI, Groq or Ollama in one click.
2. **Test connection** verifies the key and shows the model + latency.
3. **Groq** (fast + cheap): base URL `https://api.groq.com/openai/v1` (the `/openai` segment is required),
   model `openai/gpt-oss-120b` or `openai/gpt-oss-20b`, key starts with `gsk_`. Free tier: 30 requests/min,
   1,000 requests/day, 8K tokens/min. The app automatically uses JSON object mode and low reasoning effort
   for Groq GPT-OSS models, so replies stay fast and parse cleanly.
4. Any other OpenAI-compatible API works too: OpenAI (`https://api.openai.com/v1`, `gpt-4o-mini`), OpenRouter,
   Together, or a local Ollama (`http://localhost:11434/v1` with model `llama3.1`).
5. Env alternative (settings saved in the app win): `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`.

Privacy: only invoice numbers, customer names, amounts, due dates and report aggregates are sent — never emails,
addresses or phone numbers. The key is stored in PostgreSQL and never returned by the API (`aiKeySet: true/false` only).

Endpoints: `GET /api/ai/status`, `POST /api/ai/reminders`, `GET /api/ai/report-summary`, `POST /api/ai/test`.

## Deployment & multiple devices

`DEPLOYMENT.md` has the full guide. Two Docker modes share the same code:

- **Local** — `docker compose up -d --build` (bundled PostgreSQL + `uploads` volume).
- **Supabase** — `docker compose -f docker-compose.supabase.yml up -d --build` (Supabase Postgres + Storage bucket).

Supabase mode is what makes a second laptop or phone work: the database and uploaded files (logo, signature, product images, expense bills) live in Supabase, while the app is served from the home PC. Tailscale `serve`/`funnel` gives a stable HTTPS URL without opening router ports. Open that URL from another device, or run the same stack there with the same `.env`.

`GET /api/health` reports the active storage backend (`local-disk` or `supabase:<bucket>`), so you can confirm at a glance that shared uploads are on.

## Verification checklist

1. `npm run typecheck --workspace backend` and `--workspace frontend` both pass.
2. `GET /api/health` returns `{"status":"ok","database":"connected","storage":"local-disk"}` (or `storage":"supabase:uploads"` in Supabase mode).
3. `npm test` passes the GST unit tests and the money-flow integration tests (numbering concurrency, quotation→invoice, partial payments, over-allocation guards) — these run against your real database and clean up after themselves.
4. Dashboard numbers match the reports page KPIs, and each report tab's Export Excel button yields a valid `.xlsx`.
5. To verify the offline queue: stop the backend, save a document (it reports "queued"), restart the backend, and it syncs automatically on the next reconnect/reload.
6. To verify auth: enable it and run through login → dashboard → tampered-token → redirect (compose enables auth by default; see `DEPLOYMENT.md`).

## Design notes

- Money uses `Decimal(14,2)` in PostgreSQL and `decimal.js` in code; no floats.
- The frontend is code-split: a small shell + vendor chunks load first and every page is a lazy route chunk; Recharts (the largest dependency) only loads on the dashboard/reports.
- Every document stores customer/company snapshots and per-line product snapshots, so edits to masters never alter issued documents.
- Document numbers come from `DocumentSequence` via an atomic upsert-increment inside the creating transaction (no duplicates, never reused). Format is `QT-00001`, or `QT/2026-27/00001` when financial-year numbering is on (Settings).
- Reports and dashboard ranges are parsed as **local-time date-only strings**, so "13 Nov" includes the whole IST day rather than stopping at 5:30 AM.
- Auth is optional (`AUTH_ENABLED`); with it off, anyone who can reach the API can read business data, and `/uploads` attachments are served unauthenticated — enable auth for any hosted deployment.
- Uploads are written through `storage.service.ts`: local disk by default, or Supabase Storage when `SUPABASE_URL` + `SUPABASE_SECRET_KEY` (new `sb_secret_...` key) or `SUPABASE_SERVICE_ROLE_KEY` (legacy service_role JWT) are set. `/uploads/:key` proxies either backend behind the same auth, and PDFs read logo/signature bytes through the same service.
- **Deployment:** see `DEPLOYMENT.md` for local Docker, Supabase (database + shared uploads), Tailscale access, nightly backups, and running the stack on a second laptop.
