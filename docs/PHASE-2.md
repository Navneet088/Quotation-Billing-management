# Phase 2 – Dashboard, Company Profile, shared layout (step by step)

Everything below is written but **not yet executed** (package installs were blocked while authoring). Follow the steps in order; each ends with a check.

## Step 0 – Apply and install
```bash
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init     # skip if you already ran it in Phase 1
```

## Step 1 – Secure uploads (`backend/src/middleware/upload.ts`)
- Accepts PNG/JPEG/WebP only, capped by `MAX_UPLOAD_MB`.
- Files are renamed to random hex names; the client's filename is never used.
- After upload, the file's real signature bytes are checked (a renamed `.exe` is rejected and deleted).
- `audit.service.ts` writes the audit trail; failures there never break the operation.

**Check:** `POST /api/company/image/logo` with a `.txt` renamed to `.png` returns 400.

## Step 2 – Company & settings API
- `GET/PUT /api/company` – one profile row; blanks become `null`; GSTIN/PAN/IFSC are upper-cased and format-checked; state code is derived from the GSTIN when left blank.
- `POST/DELETE /api/company/image/logo|signature` – replacing or removing deletes the old file. Returns 409 until the profile has been saved once.
- `GET/PUT /api/settings` – currency, GST on/off, theme, precision, prefixes, financial year, backup preferences.

**Check:**
```bash
curl -X PUT localhost:4000/api/company -H 'Content-Type: application/json' -d '{"name":"Acme","gstin":"10AABCU9603R1ZX"}'
curl localhost:4000/api/company          # stateCode should be "10"
```

## Step 3 – Dashboard API (`GET /api/dashboard`)
Every number comes from a database query: today's quotations/invoices, total sales (non-draft, non-cancelled invoices), total purchases (open/closed POs), pending and overdue balances, customer/supplier counts, 12-month sales/purchases/collections, quotation status counts and conversion rate, last 10 audit entries.

- "Today" uses the server clock, so start Node with `TZ=Asia/Kolkata`.
- On a fresh database everything is 0 / empty — that is correct, not a bug.

**Check:** `npm test --workspace backend` passes (`months.test.ts`, `gst.service.test.ts`).

## Step 4 – Shared components (`frontend/src/components`)
`layout/Sidebar`, `layout/Navbar`, `common/DataTable` (TanStack Table, sortable, optional server paging), `StatusBadge`, `ConfirmationModal`, `SearchBar` (debounced), `FilterDropdown`, `StatCard`, `PageHeader`, `EmptyState`, `Toaster`, `ProtectedImage`, `ImageUploadField`.
The sidebar lists only pages that exist; later phases add entries to `NAV_ITEMS`.

## Step 5 – Company Profile page (`/company`)
React Hook Form + Zod, validated on the client and again on the server. Logo and signature upload once the profile is saved.

**Check:** save a profile, upload a logo, reload — both persist; enter a bad IFSC and see the inline error.

## Step 6 – Dashboard page (`/`)
Stat cards, four Recharts charts, recent-activity table, auto-refresh every 60 s. Quick-action buttons ("New Quotation", etc.) are deliberately not shown yet; they arrive with their modules so no button is dead.

## Phase 2 verification checklist
1. `npm run typecheck --workspace backend` and `--workspace frontend`
2. `npm test --workspace backend`
3. Company profile saves, reloads, and uploads work
4. Dashboard loads with zeros on an empty database; after saving the profile, "Recent activity" shows the save
