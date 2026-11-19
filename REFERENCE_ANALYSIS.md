# REFERENCE_ANALYSIS.md

Research of five open-source billing/quotation applications, used to inform — not to copy — the
architecture and feature set of this project. The attached requirement PDF
(`quotation maker_261106_065101.pdf`) is the primary specification.

---

## 1. Application comparison

| Aspect | Invoicerr | QuoteFlow | Invoice Builder | GST-Billing (Free GST) | Indian Invoice Generator |
|---|---|---|---|---|---|
| **Stars / maturity** | ~731★, 3.7k commits, active | 0★, hobby | ~1.5k★, 758 commits, active | fork of 0★ repo (upstream active) | 0★, small |
| **Architecture** | Client–server (NestJS + React + Postgres + Redis), Docker/Helm | 100% client-side (localStorage) | Electron desktop (SQLite) + optional web/Docker (SQLite/Postgres) | React + Express, file-based JSON storage | React + Express + SQLite, LAN server |
| **Stack** | React 19, Vite 7, TanStack Query 5, Tailwind 4, Radix/shadcn-style, Prisma 7, BullMQ, better-auth | React 18, Vite 5, Tailwind 3, jsPDF + autotable | React + Electron + Prisma/SQLite, Playwright e2e | React 19, Vite 7, Express 5, jsPDF + html2canvas, qrcode, DOMPurify | React, Vite, Tailwind, Express, better-sqlite3, SheetJS, Multer |
| **Documents** | Quotes, invoices, credit notes, POs, goods receipts, expenses, received invoices | Quotations only | Invoices + quotes | Tax invoice, proforma, bill of supply, credit note, delivery challan | Invoices + quotations |
| **Persistence** | PostgreSQL (Prisma), legal archive, encrypted backups | Browser localStorage | SQLite file you own / Postgres in Docker | Plain JSON files in `data/` | SQLite file + image folder |
| **Offline story** | PWA + server required | Fully offline by design | Fully offline by design | Offline localhost server, PWA | Offline LAN server |
| **Auth** | Multi-user, OIDC/SSO, API keys, multi-company, roles | None | None | None | None |
| **PDF** | Playwright (headless Chromium) + pdf-lib, PAdES signing | jsPDF client-side | Live HTML preview → PDF export | jsPDF + html2canvas, 3 styles, 30+ field toggles | Browser print / save-as-PDF, 3 templates |
| **Tax** | Country-catalogue VAT/e-invoice (EU focus) | Per-line tax rate | Inclusive/exclusive tax, surcharges, discounts | CGST/SGST/IGST, place-of-supply override, SEZ flag, HSN/SAC per line | CGST/SGST or IGST toggle, per-bill rate |
| **Payments** | Partial payments, deposits, instalments; state computed, never stored | — | Partial payments, document states | Payment receipts + vouchers | Inline payment status, partial payment modal |
| **Numbering** | Per-document-type sequences | Prefix prefs, no atomicity | Prefix + counter | Branded prefix, FY toggle, zero-padded, atomic counter (no duplicates) | Per-firm prefixes and counters, prefix history |
| **Sharing** | Email, client portal | — | — | WhatsApp, email, Web Share API, Google Drive upload | — |
| **Reports** | Aged balance, statements | — | — | P&L, outstanding/aging, GSTR-1/3B data, HSN summary, TDS/TCS | Dashboard filters, Excel export |
| **Backup** | Encrypted scheduled backups to separate bucket | localStorage only | Full DB backup/restore + JSON export + per-doc snapshots | Granular backup/restore checkboxes + Google Drive | `backup.bat` file copy |
| **License** | **AGPL-3.0** | **None stated** | **MIT** | **MIT** | **MIT** |

## 2. Useful features (verified in source/READMEs)

### From Invoicerr
- One document engine: every document type shares a lifecycle, list screen and detail screen — fewer, more reusable components.
- Payment/settlement state **computed from allocation records**, never stored as an editable field on the document.
- Client portal and public token-gated document links (view without exposing the private app).
- Signatures collected via secure links (quote signing).
- PWA install, light/dark themes.

### From QuoteFlow
- Auto-save while editing (interval + Ctrl+S), status auto-expires by validity date.
- Business profile defaults pre-filled on every new quote (logo, GST, bank, default terms).
- Live PDF preview before download.
- Client book auto-fill on new quote.
- Quote-level discount, shipping charge, round-off toggle.
- Collapsible form sections — long forms stay navigable.

### From Invoice Builder
- **Per-document data snapshots** so historical documents never change when masters are edited (we adopted this in the Prisma schema: `customerSnapshot`/`companySnapshot` JSON + per-line product snapshots).
- XLSX import/export for clients and items.
- Full DB backup/restore + JSON export.
- Live PDF preview with A4/Letter, drag-and-drop layout builder.
- Partial payments and document states.

### From GST-Billing (most relevant to Indian GST)
- CGST/SGST for intra-state, IGST for inter-state, with **place-of-supply** deciding the split.
- Inclusive/exclusive tax math and correct round-off handling.
- HSN/SAC per line item; GST 0/5/12/18/28.
- UPI QR code generated on the invoice from the seller's UPI ID.
- Amount in words in Indian format (crore/lakh) and international format.
- Atomic invoice counter to avoid duplicate numbers under concurrent saves.
- Auto-save to local storage; save-before-leave prompt.
- UPI QR + bank details in the PDF footer.
- Granular PDF field visibility toggles and multiple template styles.
- Expense tracker with GST for ITC; recurring invoices.

### From Indian Invoice Generator
- Editable drafts, void/unvoid workflow for bills (never silently rewrite a finalized bill).
- Per-entity (firm) numbering prefixes with **prefix history** — old bills keep their numbers when the prefix changes mid-year.
- Export current filtered view to Excel.
- LAN deployment pattern (business runs it on one PC; staff open it over WiFi).

## 3. UI/UX observations worth adopting

- Sidebar + topbar layout with KPI stat cards (Invoicerr dashboard, QuoteFlow StatCard).
- Status pills with distinct colors per state; filter tabs (All / Draft / Sent / Accepted …).
- Two-pane editor: form on the left, live document preview on the right (QuoteFlow, Invoice Builder).
- Collapsible form sections; keyboard shortcuts (Ctrl+S save, Ctrl+P print).
- Empty states, confirmation dialogs for destructive actions, toast notifications.
- Search + filter above data tables; date-range filters on reports.

## 4. Technical observations

- **Postgres + Prisma** is the right backbone (Invoicerr hardcodes the postgres provider; Invoice Builder uses Postgres in Docker mode).
- Centralized, tested tax calculation service (GST-Billing keeps GST math in `utils.js`; we centralize it in a dedicated Nest-style service with unit tests).
- Decimal-safe money: all five projects ultimately round to 2 decimals; Invoicerr/Invoice Builder use Prisma `Decimal` columns.
- Numbering must be transactional: two projects independently solved duplicate numbers with atomic counters — our `DocumentSequence` upsert-increment inside the creating transaction is the same pattern.
- Client-side PDF (jsPDF) is fine for simple docs; server-side PDFKit gives consistent, multi-page A4 output with headers/footers — we use server-side PDFKit plus a browser-print stylesheet.
- localStorage-only apps (QuoteFlow) lose data on browser reset — offline drafts in this app sync to Postgres as the source of truth.

## 5. License considerations

| Project | License | Implication for us |
|---|---|---|
| Invoicerr | AGPL-3.0 | **No source copying.** Even feature inspiration is limited to public behavior (screens/docs), not code. We must not reuse their branding/assets. We only mirror public behavior concepts (document lifecycle, computed payment state). |
| QuoteFlow | None stated | Treat as all-rights-reserved default. Do not copy code. We only take generic feature ideas already documented publicly in its README. |
| Invoice Builder | MIT | Code reuse permitted with attribution; we still implement independently and only take concepts (snapshots, backup granularity). |
| GST-Billing | MIT | Permitted; we implement our own GST engine and take documented ideas (place-of-supply, UPI QR, inclusive/exclusive math). |
| Indian Invoice Generator | MIT | Permitted; take ideas only (void workflow, prefix history, filtered Excel export). |

Decision: **zero code copied from any project.** The PDF requirement document defines our feature list; reference projects only validate approaches. All branding, text, layout and code are original.

## 6. Features to implement (mapped to sources)

Every feature in the PDF is implemented. References additionally inspire:

- [x] Document snapshots on every issued document (Invoice Builder)
- [x] Computed payment state from allocations (Invoicerr)
- [x] Place-of-supply-driven CGST/SGST vs IGST (GST-Billing)
- [x] Inclusive/exclusive pricing + round-off (GST-Billing, Invoice Builder)
- [x] UPI QR code on invoice PDF (GST-Billing)
- [x] Amount in words — Indian numbering (GST-Billing)
- [x] Transaction-safe numbering + FY-based numbers (GST-Billing, Invoice Generator)
- [x] Auto-save drafts (QuoteFlow)
- [x] Live PDF preview + multiple templates + print stylesheets (QuoteFlow, GST-Billing, Invoice Generator)
- [x] Void/cancel workflow for finalized invoices (Invoice Generator)
- [x] Public customer-facing quotation link with accept/reject (Invoicerr portal concept + PDF §10.22-25)
- [x] Excel import/export for customers/products (Invoice Builder, Invoice Generator)
- [x] Granular backup/restore (GST-Billing, Invoice Builder)
- [x] PWA + service worker + offline draft queue (Invoicerr, GST-Billing)
- [x] Reports: sales/purchase/payment/quotation + Excel/CSV export (all)

## 7. Features deliberately excluded

- GSTR-1/3B/2B JSON filing exports, TDS/TCS, e-way bill JSON — beyond the PDF scope; the app is explicitly **not** an e-filing system (PDF §11 note).
- E-invoice XML (UBL/Factur-X/Peppol), PAdES signing, OCR — EU-centric/infrastructure-heavy, not in the PDF.
- Multi-user auth with roles/OIDC — the PDF mandates a single business owner with optional login (PDF §2, §29).
- Multi-currency — PDF fixes INR (§21 "Currency" setting exists but the default and formatting are Indian).
- Redis/queue workers, Helm/K8s — overkill for a single-owner local-first app; Docker provided for the simple two-service deployment.
- Recurring invoice auto-dispatch via WhatsApp Business API — outside scope; manual sharing only.

## 8. Final architecture

```
┌────────────────────────────────────────────────────────────┐
│ React SPA (Vite + TypeScript)                              │
│  Tailwind + shadcn-style components + Lucide + Recharts    │
│  TanStack Query (server state) · Zustand (UI/drafts)       │
│  React Hook Form + Zod (forms) · TanStack Table (tables)   │
│  PWA layer: service worker + IndexedDB queue (Dexie)       │
└──────────────────────┬─────────────────────────────────────┘
                       │ REST (Axios, /api/*)
┌──────────────────────▼─────────────────────────────────────┐
│ Express (TypeScript) — controllers/services/routes         │
│  Zod validation middleware · centralized errors · audit    │
│  Modules: dashboard, company, customers, suppliers,        │
│  products, quotations, invoices, proforma, PO, DN,         │
│  receipts, credit/debit notes, expenses, reports,          │
│  search, notifications, settings, backup, public links     │
│  GST engine (tested) · numbering service · PDFKit renderer │
│  Multer uploads · ExcelJS export · QR code generator       │
└──────────────────────┬─────────────────────────────────────┘
                       │ Prisma ORM
┌──────────────────────▼─────────────────────────────────────┐
│ PostgreSQL — 30 models, transactions, Decimal money,       │
│ document snapshots, sequences, indexes, migrations         │
└────────────────────────────────────────────────────────────┘
```

Key decisions:
1. **PostgreSQL is the single source of truth.** IndexedDB holds only offline drafts and caches; nothing authoritative lives there.
2. **Money in `Decimal(14,2)`**, quantities `Decimal(14,3)`; decimal.js in code; never floats.
3. **Every issued document stores customer/supplier/company snapshots and per-line product snapshots** so masters can be edited freely without corrupting history.
4. **Numbering** via `DocumentSequence` atomic increment inside the creating transaction, FY-scoped when enabled, configurable prefix/start/padding; finalized numbers never reused.
5. **GST engine** is one pure, unit-tested service used by every document module (CGST/SGST vs IGST via state codes, inclusive/exclusive, item + document discounts, freight, round-off).
6. **PDF engine** renders server-side with PDFKit from a shared document renderer; templates are data-driven (classic/modern/minimal); browser print uses a dedicated print stylesheet on the same markup.
7. **Optional auth** (`AUTH_ENABLED`): single-owner JWT when enabled; localhost/offline mode runs without login as the PDF requires.
8. **Offline layer**: temporary local IDs for offline drafts, sync queue in IndexedDB, conflicts resolved client-side before any server document number is consumed.
