# QA & Acceptance Criteria Mapping — SRD v2 (V1)

**Scope:** Quotation Maker V1 only. Invoices, proforma, purchase orders, delivery notes, receipts, credit/debit notes, suppliers, expenses, client portal and team login are out of scope and hidden behind feature flags.

**How to run the automated suite**

```bash
cd backend
npx tsc --noEmit          # type safety
npm test                  # 40 tests, real PostgreSQL, self-cleaning

cd ../frontend
npm run typecheck
npm run build
```

**Current result:** backend typecheck clean · **40/40 tests passed** · frontend typecheck clean · frontend production build green.

---

## 1. Acceptance criteria (AC-01 … AC-20)

| AC | Requirement | Implementation | Evidence | Status |
|----|-------------|----------------|----------|--------|
| AC-01 | Registration, email/mobile verification, password reset | `auth.routes.ts`, `auth.service.ts`, `RegisterPage`, `LoginPage`, `ForgotPasswordPage`, `ResetPasswordPage`, `VerifyEmailPage`; OTP provider pluggable with dev mock | Manual auth smoke; verification pages load; reset flow writes a token | ✅ |
| AC-02 | Login and unauthorised access blocked | Optional JWT auth, `requireAuth`, 401 handling, `RequireAuth` route guard | Manual: enable `AUTH_ENABLED=true`, login → dashboard; stale token redirects to `/login` | ✅ |
| AC-03 | Business profile setup / onboarding | `CompanyPage` full profile, `?onboarding=1` redirect when `hasBusinessProfile` is false, logo/signature/stamp upload | Browser smoke: profile loads, uploads and save work | ✅ |
| AC-04 | Dashboard accuracy and period filter | `dashboard.service.ts` quotation KPIs; Today/Week/Month/Year/Custom; local-date parsing | Browser smoke: quoted value ₹58,351 matches quotation `QT-2026-0009`; filters return consistent counts | ✅ |
| AC-05 | Add a client | `CustomersPage` drawer + inline "+ New customer" dialog in the quotation editor | Browser smoke: inline create selects the new client immediately | ✅ |
| AC-06 | Add a product/service | `ProductsPage` with HSN/SAC, unit, rate, GST rate, active/inactive | Browser smoke: active products appear in the editor catalogue | ✅ |
| AC-07 | Create a quotation | `QuotationEditorPage` two-pane builder + `quotation.service.ts` create/update | Manual: save draft → reopen → values intact; `money-flow.test.ts` exercises the DB path | ✅ |
| AC-08 | Auto numbering is unique | Transactional `DocumentSequence` upsert, `YEAR` / `FY` / `PLAIN` formats | `money-flow.test.ts` → “hands out distinct sequential numbers under concurrent transactions” | ✅ |
| AC-09 | GST intra-state vs inter-state | `determineTaxType` + `calculateGst`; place of supply from customer state | `gst.service.test.ts` → intra-state CGST/SGST, inter-state IGST, `determineTaxType` | ✅ |
| AC-10 | Percentage and fixed discounts | Line discount (% or amount) + overall discount pro-rata allocation | `gst.service.test.ts` → percentage discount before tax; manual overall discount check | ✅ |
| AC-11 | GST-inclusive pricing | Back-calculation in `calculateGst`; editor toggle `pricesIncludeTax` | `gst.service.test.ts` → “backs tax out of inclusive prices” | ✅ |
| AC-12 | PDF contains correct data | `pdf.service.ts`, `quotation-pdf.service.ts`; templates, subject/project/reference, charges, stamp/signature, QR, Hindi labels | Browser + API smoke: `GET /quotations/:id/pdf` returns `application/pdf` (~32 KB); EN/HI render checked | ✅ |
| AC-13 | Download and print | Detail page PDF download + browser print route | Browser smoke: PDF downloads; print opens the A4 layout | ✅ |
| AC-14 | WhatsApp / email share | Public token link, WhatsApp/Telegram/mailto share, SMTP PDF email | API smoke: share link resolves; `POST /quotations/:id/email` returns the SMTP “not configured” 400 until configured | ✅ |
| AC-15 | Edit creates revision / history | `QuotationRevision` snapshots, `listRevisions`, `restoreRevision`; UI history drawer | Browser smoke: save → revision v2 → restore v1; header refreshes from the saved response | ✅ |
| AC-16 | Duplicate creates a new number | `duplicate()` copies items/charges and allocates a fresh number | Browser/API smoke: duplicate returns a new `QT-…` number and opens the editor | ✅ |
| AC-17 | Hindi interface | EN/HI translation catalogue, header switcher, per-quotation PDF language | Browser smoke: switcher changes nav and labels; Hindi PDF uses embedded Devanagari fonts | ✅ |
| AC-18 | Responsive mobile layout | Collapsible sidebar, mobile drawer, editor Form/Preview tabs | Manual: 390 px viewport — nav drawer, stacked cards, no horizontal scroll | ✅ |
| AC-19 | Data isolation | `AsyncLocalStorage` tenant context, every service query scoped by `businessId`, auth middleware injects it | Cross-tenant tests/guards in services; manual check with two businesses | ✅ |
| AC-20 | Historical snapshots | `customerSnapshot`, `companySnapshot`, per-line snapshots, revision records | `money-flow.test.ts` and manual edit: catalogue/profile edits do not change issued quotations | ✅ |

---

## 2. Extra scenarios verified

| Scenario | Expected | Evidence |
|----------|----------|----------|
| Optional item excluded | Not in subtotal/tax/total | Editor smoke; `includeInTotal` default false |
| Optional item included | Counted in totals and PDF | Editor toggle smoke |
| Overall discount (%) | Allocated pro-rata across taxable lines | Calculation spec example + editor totals |
| Overall discount (amount) | Capped and allocated; totals stay consistent | Editor smoke |
| Multiple charges | Each charge adds to total; taxable charges add GST | Editor smoke (`Installation ₹1,000`) |
| GST-inclusive | Taxable is backed out, grand total unchanged | `gst.service.test.ts` |
| Round-off | Only the final grand total rounds | `gst.service.test.ts` |
| Odd paise | CGST + SGST equals total tax | `gst.service.test.ts` |
| Non-GST mode | Zero tax, totals still correct | `gst.service.test.ts` |
| Discount > line amount | Rejected with a validation error | `gst.service.test.ts` |
| Decimal storage | No float drift in PostgreSQL | `money-flow.test.ts` → “stores decimals exactly” |
| Public link view-only | Customer can view, cannot accept/reject | `publicApproval: false`; public page shows contact-only message |
| PDF QR | UPI QR and public-link QR render when enabled | PDF smoke |
| Watermark | Faint diagonal text on every page | Custom template with `showWatermark` |
| Template CRUD | Create → set default → update → archive | API smoke |
| Report CSV | UTF-8 BOM, correct columns, opens in Excel | `GET /reports/quotations/export` smoke |
| SMTP unconfigured | Clear 400 with a Settings hint | `POST /settings/test-email` smoke |

---

## 3. Manual QA scripts

### 3.1 Quotation happy path
1. Open **Create Quotation**.
2. Pick a client, add two catalogue items and one custom item.
3. Set a 5% overall discount and one taxable charge.
4. Confirm the sticky totals match the preview and amount in words.
5. **Save Draft** → reopen → values persist.
6. **Generate PDF** → verify logo, GST split, totals, QR and footer.
7. **Actions → Copy / share public link** → open the link in a private window (no login).

### 3.2 Revision and restore
1. Open a **Sent** quotation → **Edit** → change an item quantity → save.
2. Open the history drawer → confirm revision v2 exists.
3. Restore revision v1 → confirm the header and PDF revert.

### 3.3 Email delivery
1. Settings → **Email delivery (SMTP)** → enter host/port/user/password/from.
2. Save → **Send test** → confirm the inbox receives the test.
3. Open a quotation → **Actions → Copy / share public link** → enter the customer email → **Send PDF by email**.
4. Confirm the attachment is `QT-….pdf` and the email body contains the public link.

### 3.4 Reports and GST
1. Open **Reports & Analytics**.
2. Switch between **Quotation sales** and **GST summary**.
3. Change the period preset and confirm charts/tables update.
4. Click **Export CSV** on both tabs and open the files in Excel — ₹ values and Indian grouping should display correctly.

### 3.5 Templates
1. Open **PDF Templates**.
2. **New template** → choose Modern, set a brand colour, enable watermark, save.
3. **Set default** → create a new quotation and confirm the template is preselected.
4. Edit the template (disable bank block) → download an existing quotation using it → confirm the block is hidden.
5. Archive the template → confirm it disappears from new-quotation choices but old quotations still render.

### 3.6 Tenant isolation
1. Enable auth and create a second business/user.
2. Log in as user B and request user A's quotation id directly (`/api/quotations/<A-id>`).
3. Expect **404**, not the document.

---

## 4. Known limitations (by design)

- Public links are view-only; online accept/reject is out of scope for V1.
- SMTP delivery requires outbound network access from the API host.
- PDF generation is server-side; a cold server may take ~1 s for the first PDF.
- Reports count sent/accepted/converted/expired quotations; drafts and rejected are excluded from money totals.
- Hidden modules still ship in the bundle as lazy chunks but are unreachable from V1 navigation.

### 4.1 Remaining SRD polish items (not blocking V1)

These were P1/P2 in the original gap analysis and are **not** built yet:

| Item | SRD reference | Current state |
|---|---|---|
| Searchable customer / product pickers | §4.14 UI/UX (P1) | Plain `<Select>` dropdowns in the quotation editor; type-to-search not available |
| Account deletion, data export, retention policy | §4.13 Validation & Security (P2) | Not implemented; nightly database backup exists |
| Timezone display setting | §4.12 timestamps (🟡) | Timestamps render in the browser's local time; no per-business setting |
| Bank/account data masking | §4.12 data protection (🟡) | Bank details print on PDFs by design; no masking option |
| Automated PDF content validation | §4.13 PDF validation (P1) | Verified manually (EN/HI, totals, clipping); no snapshot/text test |
| Mobile PDF preview | §4.14 (P1) | Manually smoke-tested at 390 px; no automated visual test |

Everything else in the SRD V1 scope, plus SMTP email, quotation reports/GST/CSV and custom PDF templates, is implemented and covered by the verification checklist above.
