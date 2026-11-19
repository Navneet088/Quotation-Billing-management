<div align="center">

# 🧾 Quotation & Billing Management System

**A complete quotation, invoicing and accounting app for a single business owner.**
Quotations · Invoices · Proformas · Purchase Orders · Delivery Notes · Receipts · Credit/Debit Notes · Expenses · Reports · PDF · Offline PWA

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://quotation-management-lovat.vercel.app/)

![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-API-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14%2B-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Storage%20%26%20DB-3ECF8E?logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Offline%20Ready-5A0FC8?logo=pwa&logoColor=white)
![Status](https://img.shields.io/badge/Status-All%20phases%20complete-success)

### 🔗 [**Open the live app → quotation-management-lovat.vercel.app**](https://quotation-management-lovat.vercel.app/)

</div>

---

## 📑 Table of Contents

- [Overview](#-overview)
- [Tech Stack](#-tech-stack)
- [Quick Start](#-quick-start)
- [Feature Map](#-feature-map)
- [AI Assistant (optional)](#-ai-assistant-optional)
- [Deployment](#-deployment)
  - [Frontend on Vercel](#-frontend-on-vercel)
  - [Backend + Database](#-backend--database)
  - [Docker](#-docker)
  - [Using multiple devices](#-using-multiple-devices)
- [Environment Variables](#-environment-variables)
- [Verification Checklist](#-verification-checklist)
- [Design Notes](#-design-notes)

---

## ✨ Overview

A single-owner business app that covers the full sales-to-cash cycle: build a quotation, convert it to a proforma or invoice, record payments, issue credit/debit notes, track expenses, and see everything in live reports — with GST-aware calculations, A4 PDFs and an installable offline-capable PWA.

**Status:** ✅ All phases complete — masters (customers, suppliers, products), quotation builder, invoices & payments, PO/PI/DN, credit/debit notes & expenses, reports & global search, settings persistence, backup/restore, PWA shell, and an integration test suite.

---

## 🧰 Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React + Vite, code-split lazy routes, Recharts, Workbox PWA |
| Backend | Node.js 20+, Express, JWT auth (optional) |
| Database | PostgreSQL 14+ (tested on 18) via Prisma |
| Money | `Decimal(14,2)` in PostgreSQL + `decimal.js` — no floats |
| Storage | Local disk or Supabase Storage (chosen by env) |
| Hosting | **Vercel** (frontend) · Docker / any Node host (API) · Supabase (DB + files) |

---

## 🚀 Quick Start

**Requirements:** Node 20+, PostgreSQL 14+

```bash
cp .env.example backend/.env        # edit DATABASE_URL
npm install                         # installs both workspaces
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run dev:backend                 # http://localhost:4000/api/health
npm run dev:frontend                # http://localhost:5173
npm test                            # GST engine + money-flow integration tests
```

---

## 🗺️ Feature Map

| Module | Details |
|--------|---------|
| 📊 **Dashboard** | Live aggregation only — today's activity, totals, monthly sales/purchases/collections charts, invoice status mix, recent audit trail. |
| 🗂️ **Masters** | Customers, suppliers, products & services (with categories), company profile with logo/signature upload. Soft-delete when history exists. |
| 📝 **Quotations** | Builder with product snapshots, GST auto-split (CGST/SGST vs IGST from company vs party state), public share links, duplicate, convert to invoice/proforma. |
| 🧾 **Invoices** | Created from quotations/proformas or standalone; `balanceDue` is always live-computed from receipts minus non-deleted credit notes. Status flow `UNPAID → PARTIALLY_PAID → PAID`, `CANCELLED`. |
| 💰 **Receipts** | Allocates against open invoices (never more than the balance), leftover kept as unallocated advance; cancellation reverses allocations and recomputes invoices. |
| 📦 **PO / Proforma / Delivery Notes** | Full lifecycle with statuses, cloning (`?fromInvoiceId=` for delivery notes), conversion chains. |
| ↩️ **Credit / Debit Notes** | Linked credit notes validate against the invoice's live balance and reduce it; archiving a linked note writes a compensating ledger entry instead of deleting history. |
| 💸 **Expenses** | Multipart form-data with bill attachments (image/PDF) served back on request. |
| 📈 **Reports** | Sales & collections (KPIs, monthly quoted/invoiced/received, top customers, outstanding list), GST summary by month and rate, expenses by category/month — with date presets and custom range. |
| 🤖 **AI Summaries** | Plain-language card above every report (growth vs last month, top customer, overdue money, GST split, top spend category) in English or Hinglish, with copy & regenerate. |
| 🔔 **Payment Reminders** | Dashboard → Needs attention → Draft reminders: polite, editable WhatsApp/SMS drafts for overdue invoices, per-invoice or all at once. |
| 🔍 **Global Search** | `/search?q=` across customers, suppliers, products, quotations, invoices, receipts, proformas, POs — also via **Ctrl + K**. |
| 🖨️ **PDF** | A4 PDFs for every document: logo, GST breakdown, amount in words, bank/UPI details, signature space, optional hide-pricing (quantity-only) mode. |
| ⚙️ **Settings** | Prefixes per document type, financial-year numbering + FY start month, GST toggle, decimals, invoice footer, backup reminders, optional AI config — persisted in PostgreSQL. |
| 💾 **Backup** | `GET /api/backup/export` (full JSON snapshot) and `POST /api/backup/restore` (single-transaction replace; audit trail preserved). |
| 📤 **Reports Export** | Every report tab downloads as a formatted Excel workbook (`GET /api/reports/{sales,gst,expenses}/export`). |
| 📴 **Offline** | Installable PWA: Workbox caches reads (NetworkFirst); offline mutations go to an IndexedDB queue and replay FIFO on reconnect. Server-rejected entries are dropped, network failures keep their place. Sidebar shows the live queued count. |
| 🔗 **Sharing** | Quotations & invoices share via WhatsApp / Email / Telegram / copy-link. Customers open a public token page — `/public/quotations/:token` (accept/reject) and `/public/invoices/:token` (read-only with live payment status). No login needed. |
| 🔐 **Auth** | Optional single-owner login: `/api/auth/login` issues a JWT verified on every API route (`AUTH_ENABLED=true`). Login page, stale-token clearing on 401, return-path preserved. Rate-limited. |

---

## 🤖 AI Assistant (optional)

Both AI features ship with **deterministic templates**, so they work offline and without any account. Adding a provider key only makes the wording more tailored.

**Setup:** Settings → AI assistant → paste an API key, base URL and model, pick the default language, then **Save**. Quick-fill buttons set base URL + model for OpenAI, Groq or Ollama in one click. **Test connection** shows the model and latency.

| Provider | Base URL | Example model |
|----------|----------|---------------|
| **Groq** (fast + cheap) | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b`, `openai/gpt-oss-20b` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Ollama (local) | `http://localhost:11434/v1` | `llama3.1` |
| OpenRouter / Together | any OpenAI-compatible URL | provider's model name |

> **Groq notes:** the `/openai` segment in the URL is required; keys start with `gsk_`. Free tier: 30 req/min, 1,000 req/day, 8K tokens/min. The app automatically uses JSON object mode and low reasoning effort for Groq GPT-OSS models.

**Env alternative** (settings saved in the app win): `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`.

**🔒 Privacy:** only invoice numbers, customer names, amounts, due dates and report aggregates are sent — **never** emails, addresses or phone numbers. The key is stored in PostgreSQL and never returned by the API (`aiKeySet: true/false` only).

**Endpoints:** `GET /api/ai/status` · `POST /api/ai/reminders` · `GET /api/ai/report-summary` · `POST /api/ai/test`

---

## ☁️ Deployment

> 🌐 **Live frontend:** https://quotation-management-lovat.vercel.app/

The recommended production layout:

```
 Browser / PWA ──▶ Vercel (React + Vite frontend)
                        │  HTTPS
                        ▼
                  Express API  (Docker / Render / Railway / VPS)
                        │
                        ▼
        Supabase Postgres  +  Supabase Storage (logo, signature, bills)
```

### ▲ Frontend on Vercel

1. Push the repo to GitHub and **Import Project** in [Vercel](https://vercel.com/new).
2. Configure the project:

   | Setting | Value |
   |---------|-------|
   | Framework Preset | Vite |
   | Root Directory | `frontend` |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |

3. Add the environment variable that points the frontend at your deployed API (use the variable name your frontend reads, e.g.):

   ```env
   VITE_API_URL=https://your-api-host.example.com/api
   ```

4. Add a `frontend/vercel.json` so deep links (e.g. `/invoices/123`, `/public/quotations/:token`) don't 404 on refresh:

   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```

   *(Optional)* To proxy API calls through Vercel instead of using `VITE_API_URL`, add a rewrite above the catch-all:

   ```json
   {
     "rewrites": [
       { "source": "/api/:path*", "destination": "https://your-api-host.example.com/api/:path*" },
       { "source": "/uploads/:path*", "destination": "https://your-api-host.example.com/uploads/:path*" },
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```

5. Click **Deploy**. Every push to `main` redeploys automatically; pull requests get preview URLs.

> **PWA on Vercel:** the service worker and manifest are served from the Vercel domain over HTTPS, so the app is installable out of the box on desktop and mobile.

### 🛠️ Backend + Database

The Express API is a long-running Node server, so host it separately from Vercel (Docker on a VPS, Render, Railway, Fly.io, etc.).

1. Create a Supabase project and copy the Postgres connection string.
2. Create a Storage bucket (e.g. `uploads`).
3. Set the backend env vars (see [Environment Variables](#-environment-variables)) — at minimum `DATABASE_URL`, `JWT_SECRET`, `AUTH_ENABLED=true`, Supabase keys, and your Vercel URL as the allowed CORS origin.
4. Run migrations: `npx prisma migrate deploy`.
5. Confirm `GET /api/health` returns `"database":"connected"` and `"storage":"supabase:<bucket>"`.

### 🐳 Docker

Two modes share the same code:

```bash
# Local — bundled PostgreSQL + uploads volume
docker compose up -d --build

# Supabase — Supabase Postgres + Storage bucket
docker compose -f docker-compose.supabase.yml up -d --build
```

Compose enables auth (`AUTH_ENABLED=true`) by default. See `DEPLOYMENT.md` for nightly backups and the full guide.

### 📱 Using multiple devices

Use **Supabase mode**: the database and all uploaded files (logo, signature, product images, expense bills) live in Supabase, so any device can open the same Vercel URL and see the same data. Install the PWA on your phone or second laptop from the browser's *Install app* option.

---

## 🔧 Environment Variables

| Variable | Where | Purpose |
|----------|-------|---------|
| `DATABASE_URL` | backend | PostgreSQL connection string |
| `AUTH_ENABLED` | backend | `true` to require login on every API route |
| `JWT_SECRET` | backend | Secret used to sign login tokens |
| `CORS_ORIGIN` | backend | Your Vercel URL, e.g. `https://quotation-management-lovat.vercel.app` |
| `SUPABASE_URL` | backend | Enables Supabase Storage |
| `SUPABASE_SECRET_KEY` | backend | New `sb_secret_...` key *(or use `SUPABASE_SERVICE_ROLE_KEY` — legacy JWT)* |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | backend | Optional AI provider (in-app settings win) |
| `VITE_API_URL` | frontend (Vercel) | Base URL of the deployed API |

> Variable names for CORS/JWT may differ slightly in your `.env.example` — treat that file as the source of truth.

---

## ✅ Verification Checklist

- [ ] `npm run typecheck --workspace backend` and `--workspace frontend` both pass.
- [ ] `GET /api/health` returns `{"status":"ok","database":"connected","storage":"local-disk"}` (or `"storage":"supabase:uploads"` in Supabase mode).
- [ ] `npm test` passes the GST unit tests and money-flow integration tests (numbering concurrency, quotation→invoice, partial payments, over-allocation guards). They run against your real database and clean up after themselves.
- [ ] Dashboard numbers match the Reports page KPIs, and each report tab's **Export Excel** button yields a valid `.xlsx`.
- [ ] **Offline queue:** stop the backend, save a document (it reports "queued"), restart the backend — it syncs automatically on the next reconnect/reload.
- [ ] **Auth:** enable it and run login → dashboard → tampered-token → redirect.
- [ ] **Vercel:** refresh on a deep link (e.g. `/invoices`) loads correctly and API calls succeed with no CORS errors.

---

## 🧠 Design Notes

- **Money:** `Decimal(14,2)` in PostgreSQL and `decimal.js` in code — no floats.
- **Code-splitting:** a small shell + vendor chunks load first; every page is a lazy route chunk. Recharts (the largest dependency) only loads on the dashboard/reports.
- **Snapshots:** every document stores customer/company snapshots and per-line product snapshots, so edits to masters never alter issued documents.
- **Numbering:** document numbers come from `DocumentSequence` via an atomic upsert-increment inside the creating transaction — no duplicates, never reused. Format is `QT-00001`, or `QT/2026-27/00001` when financial-year numbering is on.
- **Dates:** report and dashboard ranges are parsed as local-time date-only strings, so "13 Nov" includes the whole IST day rather than stopping at 5:30 AM.
- **Auth:** optional (`AUTH_ENABLED`). With it **off**, anyone who can reach the API can read business data, and `/uploads` attachments are served unauthenticated — **always enable auth for any hosted deployment**, including the Vercel setup.
- **Storage:** uploads go through `storage.service.ts` — local disk by default, or Supabase Storage when `SUPABASE_URL` + `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) are set. `/uploads/:key` proxies either backend behind the same auth, and PDFs read logo/signature bytes through the same service.
- **Deployment:** see `DEPLOYMENT.md` for Docker, Supabase (database + shared uploads), Vercel and nightly backups.

---

<div align="center">

**[🌐 Live App](https://quotation-management-lovat.vercel.app/)** · Built with React, Express, Prisma & PostgreSQL

</div>
