<div align="center">

# 🧾 Quotation Maker

**A focused quotation studio for a single business owner — SRD v2 (V1).**
Quotations · GST / Non-GST · Branded A4 PDFs · Public share links · Email delivery · Reports

![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-API-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14%2B-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma&logoColor=white)
![Tests](https://img.shields.io/badge/tests-40%2F40-success)
![Status](https://img.shields.io/badge/status-V1%20complete-success)

</div>

---

## 📑 Contents

- [Overview](#-overview)
- [Tech stack](#-tech-stack)
- [Quick start](#-quick-start)
- [Environment variables](#-environment-variables)
- [Feature map (V1)](#-feature-map-v1)
- [Calculation engine](#-calculation-engine)
- [PDF templates](#-pdf-templates)
- [Email delivery (SMTP)](#-email-delivery-smtp)
- [Reports & GST](#-reports--gst)
- [Scope guardrails](#-scope-guardrails)
- [Verification checklist](#-verification-checklist)
- [Documentation](#-documentation)
- [Deployment](#-deployment)

---

## ✨ Overview

Quotation Maker is the V1 slice of the wider billing suite: **one owner, one business, quotations only**. The owner sets up a business profile, saves clients and products/services, builds GST or Non-GST quotations with discounts, optional items and charges, and shares branded A4 PDFs by public link, WhatsApp, mailto or SMTP email.

Everything else from the old suite (invoices, proforma, purchase orders, delivery notes, receipts, credit/debit notes, suppliers, expenses, client portal, team login, multi-currency) is **hidden behind feature flags** in `frontend/src/config/features.ts` and left in the codebase for later — it is not part of V1.

---

## 🧰 Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18 + Vite, TypeScript, Tailwind CSS, Radix primitives, Recharts, Lucide |
| Backend | Node.js 20+, Express, Zod validation, JWT auth (optional single owner) |
| Database | PostgreSQL 14+ via Prisma (`Decimal(14,2)` money columns) |
| Money | `decimal.js` on the client, Prisma Decimal on the server — no floats |
| PDF | PDFKit server-side, Noto Sans Devanagari embedded for Hindi |
| Email | Nodemailer (settings table, with `SMTP_*` env fallback) |
| Files | Local disk or Supabase Storage (`storage.service.ts`) |
| PWA | Workbox service worker + offline mutation queue |

---

## 🚀 Quick start

**Requirements:** Node 20+, PostgreSQL 14+

```bash
# 1. install both workspaces
npm install

# 2. configure the backend
copy .env.example backend/.env     # Windows (macOS/Linux: cp)
# edit DATABASE_URL and JWT_SECRET

# 3. create the schema
npm run prisma:generate
npm run prisma:migrate

# 4. run
npm run dev:backend                # http://localhost:4000/api/health
npm run dev:frontend               # http://localhost:5173
```

Useful commands:

```bash
npm test                           # backend tests (GST, money-flow, AI, storage, cookies, encryption)
npm run typecheck --workspace backend
npm run typecheck --workspace frontend
npm run build --workspace frontend
npm run prisma:seed --workspace backend   # optional demo workspace (idempotent)
```

With `AUTH_ENABLED=false` (the default) the app runs as the bootstrapped owner/business, which is convenient for local demos. Set `AUTH_ENABLED=true` and `OWNER_EMAIL` / `OWNER_PASSWORD_HASH` before any hosted deployment.

Sessions are stored in an httpOnly cookie (`qb_session`) with a double-submit CSRF cookie (`qb_csrf`); nothing is kept in `localStorage`. Set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` only when the SPA and API are on different sites. Bank account numbers are encrypted at rest with `FIELD_ENCRYPTION_KEY` (falling back to `JWT_SECRET`).

Build the quotation-only SRD v2 surface with `VITE_V1_MODE=true npm run build`. Leave it unset to keep the full billing suite visible.

---

## 🔧 Environment variables

| Variable | Where | Purpose |
|----------|-------|---------|
| `DATABASE_URL` | backend | PostgreSQL connection string (URL-encode special characters) |
| `PORT` | backend | API port, default `4000` |
| `CORS_ORIGIN` | backend | Comma-separated allowed frontend origins |
| `AUTH_ENABLED` | backend | `true` requires a JWT on every API route |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | backend | Login token signing |
| `OWNER_EMAIL` / `OWNER_PASSWORD_HASH` | backend | Owner credentials for login |
| `UPLOAD_DIR` / `MAX_UPLOAD_MB` | backend | Local uploads folder and size cap |
| `SUPABASE_URL` / `SUPABASE_SECRET_KEY` / `SUPABASE_STORAGE_BUCKET` | backend | Optional shared storage |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | backend | SMTP fallback when Settings has no host |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | backend | SMTP credentials and `Name <email>` sender |
| `PUBLIC_APP_URL` | backend | Absolute frontend origin for the PDF "scan to view" QR |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | backend | Optional AI drafts (in-app settings win) |
| `VITE_API_URL` | frontend | API base URL, e.g. `https://api.example.com/api` |

Settings saved in the app (including SMTP host/password) win over environment variables. Passwords and API keys are never returned by the API — only `smtpPassSet` / `aiKeySet` booleans.

---

## 🗺️ Feature map (V1)

| Module | What works |
|--------|-----------|
| 📊 **Dashboard** | Greeting, quotation KPIs (total value, draft/sent/accepted/rejected/expired), period filter, quick actions, recent quotations. |
| 🏢 **Business profile** | Identity, address, GST, bank/UPI, branding uploads (logo, signature, stamp), quotation defaults and PDF defaults. |
| 👥 **Clients** | Search, GST fields, add/edit drawer, client-wise quotation history, safe delete (history stays intact). |
| 📦 **Products & services** | Catalogue with HSN/SAC, unit, rate, GST rate, active/inactive toggle. |
| 📝 **Quotation builder** | Two-pane live A4 preview, catalogue/custom lines, qty/unit/rate, line discount, overall discount, optional items, configurable charges, notes/terms/payment/delivery/warranty, subject/project/reference. |
| 🔢 **Numbering** | Transactional unique numbers; `QT-2026-0001` (default), `QT/2026-27/00001` (FY) or `QT-0001` (plain), configurable prefix/padding. |
| 🧾 **GST / Non-GST** | CGST+SGST vs IGST from place of supply, GST-inclusive back-calculation, per-line and charge tax, round-off at the end only. |
| 🕘 **Revisions** | Editing an issued quotation writes a numbered snapshot; restore any revision. Duplicate creates a new number. |
| 🖨️ **PDF** | Classic / Modern / Minimal layouts, custom template presets, brand colour, logo position, toggles, stamp/signature, UPI QR + public-link QR, optional watermark, EN/HI labels. |
| 🔗 **Sharing** | Public token page (view-only), WhatsApp, Telegram, mailto, copy link. Online accept/reject is out of scope. |
| 📧 **Email delivery** | Send the quotation PDF as an attachment through SMTP, with subject/message and a test-email button in Settings. |
| 📈 **Reports** | Quotation sales KPIs, monthly quoted vs won, status breakdown, top customers/items, recent quotations. GST summary by month, rate and HSN/SAC. CSV export for both. |
| 🌐 **Bilingual UI** | English / हिन्दी switcher, persisted on the device and account. PDF language is independent per quotation. |
| 🌙 **Theme & PWA** | Light/dark mode, installable shell, offline read cache and queued mutations. |
| 🔔 **Notifications & audit** | In-app notifications for auth/profile/master/quotation/PDF/email events, plus an audit trail. |

Out-of-scope modules remain in the codebase but are hidden: invoices, proforma, purchase orders, delivery notes, payment receipts, credit/debit notes, suppliers, expenses, client portal, team login, multi-currency.

---

## 🧮 Calculation engine

The same contract is implemented on both sides (`frontend/src/lib/gst.ts`, `backend/src/services/gst.service.ts`). Full details: [`docs/Calculation_Spec.md`](docs/Calculation_Spec.md).

Order of operations per line:

1. Gross = `quantity × rate`.
2. Line discount = percentage amount or fixed amount (capped at gross).
3. Taxable = gross − line discount − allocated overall discount.
4. Tax = taxable × GST rate, split into CGST+SGST (intra-state) or IGST (inter-state).
5. Overall discount is allocated **pro-rata across taxable lines**.
6. Charges are taxed only when `isTaxable`; tax is split the same way.
7. Round-off is applied only to the final grand total.
8. Amount in words uses the Indian numbering system (lakh/crore).

Canonical example: 2 × ₹10,000, 10% discount, 18% GST → **₹21,240.00**.

Optional items are excluded unless "Include in total" is explicitly turned on.

---

## 🎨 PDF templates

Three built-in layouts plus unlimited saved presets:

- **Classic** — formal ruled letterhead.
- **Modern** — colour band and bold totals card.
- **Minimal** — quiet typography for services.

Custom presets (PDF Templates page) control base layout, brand colour, logo position, show/hide GSTIN, bank block, signature, stamp, item descriptions, QR codes and watermark, plus a footer override. A preset can be made the company default or chosen per quotation.

The PDF also supports:

- Public share-link QR ("scan to view / share").
- UPI payment QR when a UPI ID is configured.
- Optional diagonal watermark (e.g. `DRAFT`, or the quotation status).
- Subject, project, reference, validity date, payment/delivery/warranty/instructions.
- English and Hindi labels with embedded Devanagari fonts.
- "Computer-generated document" style footer and page numbers.

---

## 📧 Email delivery (SMTP)

Two ways to configure it:

1. **In the app:** Settings → Email delivery (SMTP) — host, port, TLS, username, password, from name/email. **Send test** verifies the connection.
2. **Environment fallback:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.

Then open a quotation → **Actions → Copy / share public link** → fill the customer email and optional subject/message → **Send PDF by email**. The PDF is generated server-side and attached; the email also includes the public link when one exists.

Endpoint: `POST /api/quotations/:id/email` (Zod-validated, audited, notification logged).

---

## 📈 Reports & GST

**Quotation sales:** quoted value, won value, conversion rate (count and value), average quote, draft/sent/accepted/converted/rejected/expired counts, monthly quoted-vs-won chart, status breakdown, top customers, top items and recent quotations.

**GST summary:** taxable value, CGST, SGST, IGST, total GST, quoted value, monthly trend, tax by rate and HSN/SAC summary.

Both respect the selected period (This month, Last 3 months, This FY, Last 12 months, All time, Custom) and export as **UTF-8 CSV** with a BOM so Excel opens ₹ correctly:

```
GET /api/reports/quotations?from=YYYY-MM-DD&to=YYYY-MM-DD
GET /api/reports/quotations/gst?from=YYYY-MM-DD&to=YYYY-MM-DD
GET /api/reports/quotations/export?kind=sales|gst&from=...&to=...
```

Drafts and rejected quotations are excluded from money totals. Sent, accepted, converted and expired quotations count as quoted; accepted and converted count as won.

---

## 🚧 Scope guardrails

- No invoices, proforma, purchase orders, delivery notes, receipts, credit/debit notes, suppliers or expenses in V1 navigation.
- No client portal, team/multi-user login or multi-currency.
- Public share links are **view-only**; online accept/reject is disabled (`publicApproval: false`).
- Feature flags live in `frontend/src/config/features.ts`; flipping one restores a module without touching routes.

---

## ✅ Verification checklist

- [x] `npx tsc --noEmit` in `backend/` is clean.
- [x] `npm run typecheck` and `npm run build` in `frontend/` are clean.
- [x] `npm test` — **40/40** backend tests pass.
- [x] Dashboard KPIs, quotation list/detail/editor, revisions, public page and PDF (EN/HI) smoke-tested in the browser.
- [x] Optional items, overall discount, charges, GST-inclusive and round-off verified against the calculation spec.
- [x] Template CRUD, default template, report JSON + CSV export and SMTP "not configured" error verified via API.
- [ ] Run `npm run prisma:migrate deploy` against the production database.
- [ ] Set `AUTH_ENABLED=true`, a strong `JWT_SECRET`, and real SMTP credentials before going live.

---

## 📚 Documentation

- [`docs/Calculation_Spec.md`](docs/Calculation_Spec.md) — calculation contract and worked examples.
- [`docs/QA_AC_Mapping.md`](docs/QA_AC_Mapping.md) — AC-01…AC-20 mapping, automated tests and manual QA scripts.
- [`docs/API.md`](docs/API.md) — quotation, template, email and report endpoints.
- [`docs/Owner_Guide.md`](docs/Owner_Guide.md) — plain-language guide for the business owner.
- [`docs/SRD_v2_Gap_Analysis.md`](docs/SRD_v2_Gap_Analysis.md) — SRD gap analysis and V1 sign-off.
- [`DEPLOYMENT.md`](DEPLOYMENT.md) — Docker, Supabase, Vercel and backups.

---

## ☁️ Deployment

Recommended production layout:

```
Browser / PWA ──▶ Vercel or static host (React + Vite)
                       │ HTTPS
                       ▼
                 Express API (Docker / Render / Railway / VPS)
                       │
                       ▼
          PostgreSQL + local uploads or Supabase Storage
```

1. Host the API separately (it is a long-running Node process).
2. Set `DATABASE_URL`, `CORS_ORIGIN`, `AUTH_ENABLED=true`, `JWT_SECRET`, owner credentials, SMTP and `PUBLIC_APP_URL`.
3. Run `npx prisma migrate deploy`.
4. Build the frontend with `VITE_API_URL` pointing at the API.
5. Add an SPA rewrite to `index.html` for deep links (`/quotations/:id`, `/public/quotations/:token`).

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for Docker Compose, Supabase and backup notes.

---

<div align="center">

Built with React, Express, Prisma & PostgreSQL · SRD v2 V1

</div>
