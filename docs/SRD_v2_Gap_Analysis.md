# SRD v2 Gap Analysis — Quotation Maker

**Project:** Quotation Management (existing repository)
**Reference:** `Quotation_Maker_Final_SRD_v2.pdf` (Version 2.0)
**Approach chosen:** Adapt the existing project to SRD v2 (reuse working quotation, GST and PDF code; hide out-of-scope modules; add missing V1 features).
**Date:** 2026-12-04 (analysis) · 2026-12-05 (implementation)
**Status:** V1 implemented — see Section 9 for acceptance-criteria status and the addendum below.

---

## 1. Purpose

This document maps every requirement in SRD v2 to the current implementation and states exactly what must be **kept**, **changed**, **built**, or **hidden** to deliver SRD v2 Version 1.

It is the working input for:

- Scope sign-off (SRD Section 20, Stage 1)
- Calculation spec approval (SRD Section 8)
- Technical design / DB migration plan (SRD Section 20, Stage 3)
- Development milestones and QA (SRD Section 18)

---

## 2. Status legend

| Symbol | Meaning |
|---|---|
| ✅ Match | Requirement is already implemented and usable as-is |
| 🟡 Partial | Implemented differently, incomplete, or missing sub-rules |
| ❌ Missing | Not implemented; must be built |
| ➕ Extra | Exists in the current app but is **outside SRD V1**; hide/disable for V1 |

**Priority:** `P0` = V1 blocker, `P1` = required for V1 acceptance, `P2` = should-have / polish.
**Size:** `S` ≤ 1 day, `M` 2–4 days, `L` 1–2 weeks, `XL` > 2 weeks (rough, one developer).

---

## 3. Executive summary

The existing app is a **single-owner billing and accounting suite**. SRD v2 is a **single-owner quotation-only app**.

| Area | Result |
|---|---|
| Quotation core (items, GST, totals, PDF, duplicate, status) | Strong overlap — reuse |
| Masters (clients, products) | Strong overlap — small field additions |
| Auth | Different — SRD needs registration + verification + reset; current app has owner login only |
| Business profile | Partial — several SRD fields missing |
| Calculations | Partial — **overall discount allocation** and **multiple taxable charges** missing |
| PDF customization | Missing — current PDF is one fixed design |
| Hindi UI | Missing — UI is English-only |
| Revisions / history | Missing — edits overwrite |
| Data model | Structural change — SRD expects `Users` + `Businesses` + `business_id`; current app is global single-tenant |
| Extra modules (invoice, payments, PO, DN, proforma, notes, reports, AI, offline) | Out of SRD V1 — hide/disable |

**Approximate coverage:** ~50–60% of SRD V1 logic exists, but the **multi-tenant structure and Hindi/PDF/template/revision work are substantial** and must be planned as real phases, not small tweaks.

### Implementation addendum (2026-12-05)

All SRD v2 V1 **P0/P1** requirements and the approved extras are implemented in the existing app. The tables below describe the **original** gap that was found; this addendum is the current status. Remaining P2/polish items are listed in §4.13–§4.14 and in the QA known limitations (searchable pickers, account deletion/data export/retention, timezone display, bank-data masking).

| V1 area | Implemented |
|---|---|
| Multi-tenancy | `AsyncLocalStorage` tenant context (`backend/src/config/tenant.ts`), `businessId` scoping on every business-owned query, bootstrapped default owner |
| Auth | Register, login, email verify, forgot/reset password, logout, first-login onboarding; `AUTH_ENABLED=false` keeps the local owner flow working |
| Business profile | Business type/category/description, contact + alternate mobile, signatory, stamp upload, registration type, numbering format/prefix/padding, PDF defaults |
| Masters | Customer GST-registered flag + GSTIN/state/country, inline "+ New customer" in the quotation editor; product `isActive` toggle + status route |
| Quotation engine | Subject/project/reference, multiple taxable charges, overall discount with proportional allocation, optional items (`isOptional` + `includeInTotal`), revisions with restore, configurable numbering (`YEAR`/`FY`/`PLAIN`) |
| PDF | Classic/Modern/Minimal templates, brand colour, logo position, show/hide toggles, stamp, footer, EN/HI labels with Devanagari fonts |
| Hindi UI | EN/HI i18n catalogue + header/settings switcher; PDF language independent of UI |
| Management | Date/amount filters, revision history UI, SRD dashboard quotation KPIs + period filters, public share link |
| Out of scope (hidden) | Invoice, payments, PO, delivery note, proforma, credit/debit notes, AI, backup, suppliers, expenses — hidden via `frontend/src/config/features.ts`. Reports were explicitly approved as an extra and are enabled. |

Online accept/reject on the public quotation page is intentionally **out of V1 scope** (`publicApproval: false`); the public page shows the quotation and asks the customer to contact the business. The calculation contract is documented in `docs/Calculation_Spec.md`.

---

## 4. Module-wise gap analysis

### 4.1 Registration & Authentication (SRD Section 2)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Registration: full name, email, mobile, password, confirm password, T&C | Only owner login (`frontend/src/pages/LoginPage.tsx`, `backend/src/routes/auth.routes.ts`) | ❌ | Build registration API + screen + `User` table | P0 | L |
| Email + password login | JWT login exists | ✅ | Keep | — | — |
| Forgot / reset password | Not present | ❌ | Token-based reset flow + email/mobile delivery | P0 | M |
| Email or mobile verification | Not present | ❌ | Verify tokens, resend, verified flags | P0 | L |
| Logout | No logout UI; token only cleared on 401 (`frontend/src/services/api.ts`) | ❌ | Add logout action + redirect | P1 | S |
| Secure session handling | JWT 7-day, no refresh/revocation | 🟡 | Short-lived access + refresh, or server-side revocation | P1 | M |
| First login: no business profile → setup, else dashboard | Not present (single profile always exists) | ❌ | Add `onboarding` check after login | P0 | S |
| Every API verifies user ownership of records | Single owner, no per-record ownership | ❌ | Add `business_id` scoping + authz middleware | P0 | XL |

> **Note:** This is the single biggest change. It touches every service and route.

---

### 4.2 Business Profile (SRD Section 3)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Business/company name (mandatory) | ✅ `CompanyProfile.name` | ✅ | Keep | — | — |
| Business type & category | Not present | ❌ | Add fields | P1 | S |
| Business description | Not present | ❌ | Add field | P2 | S |
| Logo upload | ✅ | ✅ | Keep | — | — |
| Primary contact person | Not present | ❌ | Add field | P1 | S |
| Business email & mobile | ✅ | ✅ | Keep | — | — |
| Alternate mobile | Not present | ❌ | Add field | P2 | S |
| Website | ✅ | ✅ | Keep | — | — |
| Address line 1 & 2 | Only single `address` text | 🟡 | Split into line1/line2 | P1 | S |
| City / State / Country / PIN | City, state, stateCode, pincode; **country missing** | 🟡 | Add country | P1 | S |
| GST registered Yes/No | Only global `gstEnabled` setting | 🟡 | Add per-business `gstRegistered` | P1 | S |
| GSTIN mandatory only when GST on | No conditional validation | 🟡 | Add conditional server validation | P1 | S |
| PAN (optional) | ✅ | ✅ | Keep | — | — |
| GST registration state | `stateCode` exists | 🟡 | Rename/expose as GST state | P1 | S |
| Registration type | Not present | ❌ | Add enum/field | P1 | S |
| Bank name, account holder, account number, IFSC, branch | All except **branch** | 🟡 | Add branch | P1 | S |
| UPI ID | ✅ | ✅ | Keep | — | — |
| Authorized signatory name | Not present | ❌ | Add field | P1 | S |
| Signature upload | ✅ | ✅ | Keep | — | — |
| Company stamp upload | Not present | ❌ | Add upload + PDF render | P1 | S |
| Default currency, quotation validity, terms, notes, payment terms | Only currency in global settings; rest missing | 🟡 | Add business quotation defaults | P1 | M |
| Profile edits must not rewrite historical quotations | Customer/company snapshots stored on each document | ✅ | Keep | — | — |

---

### 4.3 Dashboard (SRD Section 4)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Cards: total quotations, total value, Draft/Sent/Accepted/Rejected/Expired | Different card set (`DashboardPage.tsx` shows sales/purchase/collections) | 🟡 | Add SRD card set (or V1-specific dashboard) | P1 | M |
| Quick actions: Create Quotation, Add Client, Add Product, View All | Create-quotation quick action exists; add client/product shortcuts missing | 🟡 | Add shortcuts | P2 | S |
| Recent quotations: number, client, date, validity, amount, status, actions | Recent quotations exist but columns differ | 🟡 | Align columns | P1 | S |
| Date filters: Today / Week / Month / Year / Custom | Not present | ❌ | Add filter bar + query params | P1 | M |
| Totals from own records with defined rules | ✅ (single owner) | ✅ | Keep; document rules | — | — |

---

### 4.4 Client Management (SRD Section 5)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Client/company name (mandatory) | ✅ | ✅ | Keep | — | — |
| Contact person | ✅ | ✅ | Keep | — | — |
| Email | ✅ | ✅ | Keep | — | — |
| Mobile; at least one contact method required | Mobile exists; no server-side “at least one” rule found | 🟡 | Add validation | P1 | S |
| Alternate mobile | ✅ | ✅ | Keep | — | — |
| GST registered: Yes/No/Unknown | Only `gstin` + customer type | ❌ | Add enum field | P1 | S |
| GSTIN conditional | Regex validation exists; no “required when GST registered” rule | 🟡 | Add conditional validation | P1 | S |
| Billing + optional shipping address | ✅ | ✅ | Keep | — | — |
| City, State, Country, PIN | City, state, stateCode, pincode; **country missing** | 🟡 | Add country | P1 | S |
| Notes | ✅ | ✅ | Keep | — | — |
| Add/view/edit/search/filter/delete | ✅ (soft delete) | ✅ | Keep | — | — |
| Client-wise quotation history | ✅ `CustomerDetailPage.tsx` | ✅ | Keep | — | — |
| Select existing client during quotation, auto-populate | ✅ dropdown + snapshot | ✅ | Keep | — | — |
| Add new client without leaving quotation creation | Not present (select-only dropdown) | ❌ | Inline “+ New client” drawer | P1 | M |
| Edit current quotation without changing saved client unless explicit | Snapshot is used, but no explicit “update saved client” option | 🟡 | Add explicit update toggle | P1 | M |

---

### 4.5 Products & Services (SRD Section 6)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Item name (mandatory) | ✅ | ✅ | Keep | — | — |
| Item code / SKU | ✅ | ✅ | Keep | — | — |
| Category | ✅ `ProductCategory` | ✅ | Keep | — | — |
| Item type: Product or Service | `isService` boolean | ✅ | Keep (label as type) | — | — |
| Description | ✅ | ✅ | Keep | — | — |
| Unit | ✅ | ✅ | Keep | — | — |
| Selling price | ✅ | ✅ | Keep | — | — |
| GST rate | ✅ | ✅ | Keep | — | — |
| HSN/SAC | ✅ | ✅ | Keep | — | — |
| Active/Inactive status | Only soft delete/archive | ❌ | Add `isActive` toggle | P1 | S |
| Add/edit/search/categorize/activate-deactivate/delete | CRUD + archive exists; no activate/deactivate | 🟡 | Add toggle | P1 | S |
| Inactive items not selectable for new quotations | Archived items are excluded; no inactive concept | 🟡 | Filter by `isActive && !deletedAt` | P1 | S |
| Catalogue details populate line item | ✅ | ✅ | Keep | — | — |
| Line-item edits don't alter catalogue | ✅ | ✅ | Keep | — | — |
| Item snapshot in quotation | ✅ | ✅ | Keep | — | — |

---

### 4.6 Create Quotation (SRD Section 7)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Auto quotation number | ✅ `DocumentSequence` | ✅ | Keep; align format | — | — |
| Quotation date defaults today | ✅ | ✅ | Keep | — | — |
| Valid-until date | ✅ | ✅ | Keep | — | — |
| Client selection | ✅ | ✅ | Keep | — | — |
| Subject / title | Not in schema/editor/PDF | ❌ | Add field end-to-end | P0 | S |
| Project name (optional) | Not present | ❌ | Add field | P2 | S |
| Reference number (optional) | Not present | ❌ | Add field | P2 | S |
| Default format `QT-2026-0001`; configurable prefix/sequence | Format is `QT/2026-27/00001` (prefix + FY + 5 digits) | 🟡 | Add format options or configurable pattern | P1 | S |
| Unique, transaction-safe numbering | ✅ (upsert + atomic increment) | ✅ | Keep | — | — |
| Display selected client details | ✅ snapshot | ✅ | Keep | — | — |
| Current-quotation client edits without overwriting saved client unless explicit | Snapshot exists; no explicit sync-back | 🟡 | Add explicit “update client” action | P1 | M |
| Item: catalogue or custom | ✅ | ✅ | Keep | — | — |
| Description editable | ✅ | ✅ | Keep | — | — |
| Quantity > 0 | ✅ validation | ✅ | Keep | — | — |
| Unit dropdown/custom | ✅ | ✅ | Keep | — | — |
| Rate ≥ 0 | ✅ validation | ✅ | Keep | — | — |
| Discount: none / % / fixed | ✅ per line | ✅ | Keep | — | — |
| GST item-level rate | ✅ | ✅ | Keep | — | — |
| Amount auto-calculated | ✅ | ✅ | Keep | — | — |
| **Optional item** excluded from total until selected | Not present | ❌ | Add `isOptional` flag + totals logic | P1 | M |
| Add / remove / duplicate / reorder items | Add, remove, drag-reorder exist; **duplicate row missing** | 🟡 | Add duplicate-row action | P1 | S |
| Multiple items and different GST rates | ✅ | ✅ | Keep | — | — |
| Custom items not in catalogue | ✅ | ✅ | Keep | — | — |
| Discount: item-wise **and overall** | Item-wise only | 🟡 | Add overall discount + allocation | P0 | M |
| GST presets 0/5/12/18/28 | Free numeric input | 🟡 | Add preset select (custom allowed) | P2 | S |
| Tax modes: exclusive / inclusive / non-GST | ✅ `pricesIncludeTax`, `taxType` | ✅ | Keep | — | — |
| Intra-state CGST+SGST, inter-state IGST based on place of supply | Manual tax type; auto-detected from state codes | 🟡 | Keep auto-detect; allow override + validate | P1 | M |
| Additional charges: shipping, delivery, installation, packaging, etc. | Only one `freight` + `freightGstRate` | 🟡 | Add `QuotationCharge` list | P0 | M |
| Charges support configurable tax treatment | Only freight GST rate | 🟡 | Taxable flag + GST rate per charge | P0 | M |
| Round-off + amount in words | ✅ | ✅ | Keep | — | — |
| Notes to client | ✅ | ✅ | Keep | — | — |
| Terms & conditions | ✅ | ✅ | Keep | — | — |
| Payment terms | Not present | ❌ | Add field + PDF block | P1 | S |
| Delivery timeline | Not present | ❌ | Add field | P1 | S |
| Warranty information | Not present | ❌ | Add field | P2 | S |
| Additional instructions | Not present | ❌ | Add field | P2 | S |
| Save as Draft | ✅ | ✅ | Keep | — | — |
| Preview | ✅ `DocumentPreview` | ✅ | Keep | — | — |
| Generate / download PDF | ✅ | ✅ | Keep | — | — |
| Print | ✅ | ✅ | Keep | — | — |
| Share via WhatsApp | ✅ public link share | ✅ | Keep; add direct PDF/share option if needed | P1 | S |
| Share via Email | ✅ `mailto:` | ✅ | Keep | — | — |
| Sharing user-initiated | ✅ | ✅ | Keep | — | — |

---

### 4.7 Calculation Engine & GST (SRD Section 8)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Same engine for UI and PDF | ✅ shared `gst.service.ts` | ✅ | Keep | — | — |
| DECIMAL, no floats | ✅ Prisma `Decimal` + `decimal.js` | ✅ | Keep | — | — |
| Quantity × rate per line | ✅ | ✅ | Keep | — | — |
| Line discount → taxable value | ✅ | ✅ | Keep | — | — |
| Per-line GST | ✅ | ✅ | Keep | — | — |
| **Overall discount with documented allocation across tax lines** | Not present | ❌ | Implement + document allocation | P0 | M |
| Additional charges + tax treatment | Single freight only | 🟡 | Extend to list of charges | P0 | M |
| Rounding only at final stage, consistent precision | ✅ final round-off | ✅ | Keep; document | — | — |
| Grand total + amount in words | ✅ | ✅ | Keep | — | — |
| Inclusive GST derives taxable value and tax | ✅ | ✅ | Keep | — | — |
| Prevent double discount / double tax | ✅ logic guards | ✅ | Add regression tests | P1 | S |
| Non-GST quotation adds no GST | ✅ | ✅ | Keep | — | — |
| Written calculation spec + approval before implementation | Not present | ❌ | Produce spec, get sign-off | P0 | S |

---

### 4.8 PDF Generation & Customization (SRD Section 9)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Header: logo, company, address, phone, email, website, GSTIN | ✅ | ✅ | Keep | — | — |
| Quotation details: title, number, date, validity | Number/date/validity yes; **subject missing** | 🟡 | Add subject line | P1 | S |
| Client details | ✅ | ✅ | Keep | — | — |
| Item table: serial, item, description, qty, unit, rate, discount, GST, amount | ✅ (HSN/SAC, qty, rate, disc, tax, amount) | ✅ | Keep | — | — |
| Summary: subtotal, discounts, taxable, CGST, SGST, IGST, charges, round-off, grand total | ✅ | ✅ | Extend for multiple charges | P1 | M |
| Footer: words, terms, payment details, bank/UPI, signature, stamp, thank-you | Words/terms/bank/UPI/signature yes; **stamp + payment terms + thank-you missing** | 🟡 | Add stamp, payment block, thank-you | P1 | M |
| Multiple templates | Fixed single layout | ❌ | Add template registry + selector | P1 | L |
| Brand colour and font selection | Hard-coded `ACCENT = '#2163D9'` | ❌ | Add configurable brand colour/font | P1 | M |
| Logo position | Fixed | ❌ | Add left/center/right option | P2 | S |
| Show/hide GST, bank, signature, stamp, descriptions | Fixed visibility | ❌ | Add template toggles | P1 | M |
| Custom footer and terms | Terms field exists; footer fixed | 🟡 | Add custom footer setting | P1 | S |
| Preview before download | ✅ (`DocumentPreview`) | ✅ | Keep | — | — |
| A4, multi-page | ✅ `addPage`, A4 | ✅ | Keep | — | — |
| Hindi Unicode fonts | Noto Sans registered; Indian scripts render | 🟡 | Add Hindi labels + PDF language selection | P1 | M |
| Clean page breaks, repeated table headers, totals | `addPage` used; header handling needs verification | 🟡 | Test with long quotations; fix if needed | P1 | S |

---

### 4.9 Quotation Management (SRD Section 10)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Statuses Draft/Sent/Accepted/Rejected/Expired | ✅ + `CONVERTED` | ✅ | Keep (hide `CONVERTED` in V1 UI) | — | — |
| Manual status update by owner | ✅ | ✅ | Keep | — | — |
| View, edit, duplicate, download, print, share, update status, delete draft | ✅ | ✅ | Keep | — | — |
| Search by quotation number or client | ✅ | ✅ | Keep | — | — |
| Filters: date, status, amount, month, year, custom range | Only search + status | 🟡 | Add filter set | P1 | M |
| Editing issued quotation preserves original + revision/history | Edit overwrites; no revision table | ❌ | Add `QuotationRevision` + revision UI | P0 | L |
| Duplicate generates new unique number, original unchanged | ✅ | ✅ | Keep | — | — |

---

### 4.10 English + Hindi (SRD Section 11)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| English default, Hindi selectable in header/settings | English-only UI; AI has EN/HINGLISH | ❌ | Add i18n framework + language switcher | P0 | L |
| All nav, labels, buttons, messages, validation, dashboard translated | Not present | ❌ | Full translation catalogue | P0 | L |
| Language change must not alter stored data | N/A | ✅ | Ensure user text untouched | — | — |
| PDF language independent of UI | Not present | ❌ | Add PDF language setting | P1 | M |
| PDF Hindi via Unicode fonts | Font supports scripts | 🟡 | Add Hindi PDF labels + test | P1 | M |
| User-entered names/descriptions retain original text | ✅ | ✅ | Keep | — | — |

---

### 4.11 Settings & Notifications (SRD Section 12)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Account: name, email, mobile, password, logout | Email/password update exists; name/mobile/logout missing | 🟡 | Add fields + logout | P1 | M |
| Business: profile, GST, bank, logo, signature, stamp | All except stamp | 🟡 | Add stamp | P1 | S |
| Quotation: prefix, numbering, validity, currency, tax mode, default terms, payment terms, notes | Prefix, currency, GST on/off exist; rest missing | 🟡 | Add quotation defaults section | P1 | M |
| PDF: default template, brand colour, logo position, footer, PDF language | Not present | ❌ | Add PDF settings section | P1 | L |
| Language: English/Hindi | Not present | ❌ | Add setting | P0 | S |
| Notifications: registration, profile, client/product, quotation, PDF, delete, expiry | Expiry/payment/pending invoice exist; others missing | 🟡 | Add missing event notifications | P2 | S |
| No mandatory email/WhatsApp automation in V1 | ✅ user-initiated sharing only | ✅ | Keep | — | — |

---

### 4.12 Database Entities (SRD Section 13)

| SRD entity | Current equivalent | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Users | None (owner via env/settings) | ❌ | Add `User` | P0 | M |
| Businesses | `CompanyProfile` (single row) | 🟡 | Add `Business`; migrate profile | P0 | L |
| Business Settings | `AppSettings` (global) | 🟡 | Add per-business settings | P1 | M |
| Bank Details | Fields on `CompanyProfile` | 🟡 | Can stay embedded or split | P2 | S |
| Clients | `Customer` | ✅ | Add `businessId` + fields | P1 | M |
| Products & Services | `Product` + `ProductCategory` | ✅ | Add `businessId` + `isActive` | P1 | M |
| Quotations | `Quotation` | 🟡 | Add subject/project/ref/charge/revision links | P1 | M |
| Quotation Items | `QuotationItem` | 🟡 | Add `isOptional` | P1 | S |
| Quotation Charges | Only `freight` fields | ❌ | Add `QuotationCharge` | P0 | M |
| Quotation Revisions | None | ❌ | Add `QuotationRevision` | P0 | L |
| Quotation Templates | None | ❌ | Add `QuotationTemplate` | P1 | L |
| Activity Logs | `AuditLog` | ✅ | Keep | — | — |
| `business_id` on every business-owned record | Not present | ❌ | Add + backfill + enforce | P0 | XL |

**Integrity rules**

| Rule | Status | Action |
|---|---|---|
| Every record reachable to a business | ❌ | Add `businessId` hierarchy + queries |
| Business belongs to authenticated user | ❌ | Add relation + authz |
| FKs, indexes, unique constraints | ✅ | Keep; add for new tables |
| DECIMAL for money | ✅ | Keep |
| Transactional numbering | ✅ | Keep |
| Item snapshots preserved | ✅ | Keep |
| Delete client/product does not erase history | ✅ | Keep |
| Consistent timestamps / user timezone | 🟡 | Store UTC; add timezone display setting |
| Protect bank/account data | 🟡 | Review masking/access |

---

### 4.13 Validation & Security (SRD Sections 14–15)

| Requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Registration validation (email/mobile/password/T&C) | N/A | ❌ | Build with registration | P0 | M |
| Business validation (name, GSTIN conditional, address/PIN, upload limits) | Partial | 🟡 | Add conditional rules | P1 | M |
| Client validation (name, contact, GSTIN conditional) | Partial | 🟡 | Add rules | P1 | S |
| Catalogue validation (name, price, GST, unit, active) | Partial | 🟡 | Add rules | P1 | S |
| Quotation validation (client, ≥1 chargeable item, qty, rate, discount, validity, unique number) | Mostly present | 🟡 | Add overall discount/optional/charges rules | P0 | M |
| PDF validation (data match, words, Hindi, no clipping) | Partial | 🟡 | Add PDF QA checks | P1 | M |
| Server-side + UI validation | ✅ Zod on both sides | ✅ | Keep | — | — |
| Password hashing | ✅ bcrypt | ✅ | Keep | — | — |
| Server-side authorization + ownership | Single owner only | 🟡 | Add business scoping | P0 | L |
| HTTPS in production | Deployment config | ✅ | Enforce | — | — |
| Secure file upload validation/storage | ✅ `config/upload.ts`, storage service | ✅ | Keep; add stamp | — | — |
| Protection against SQLi/XSS/CSRF | Prisma + React; JWT in localStorage | 🟡 | Add helmet/CSP review, token storage review | P1 | M |
| Rate limiting | ✅ login limiter | ✅ | Extend to reset/verification endpoints | P1 | S |
| Secure password reset | N/A | ❌ | Build | P0 | M |
| Backups + restore test | ✅ backup service + UI | ✅ | Keep | — | — |
| Activity logging | ✅ `AuditLog` | ✅ | Keep | — | — |
| Account deletion / data export / retention policy | Not present | ❌ | Add policy + export/delete flow | P2 | M |

---

### 4.14 UI/UX & Responsive (SRD Section 16)

| SRD requirement | Current state | Status | Action | Priority | Size |
|---|---|---|---|---|---|
| Navigation: Dashboard, Create Quotation, All Quotations, Clients, Products, Business Profile, PDF Templates, Settings, Logout | Nav exists but has extra modules; **PDF Templates and Logout missing** | 🟡 | Align nav for V1 | P1 | M |
| Modern, clean, consistent | ✅ | ✅ | Keep | — | — |
| Responsive sidebar/nav | ✅ | ✅ | Keep | — | — |
| Searchable dropdowns, clear labels | Basic selects | 🟡 | Add searchable client/product pickers | P1 | M |
| Automatic calculation updates | ✅ | ✅ | Keep | — | — |
| Save Draft + confirmations | ✅ | ✅ | Keep | — | — |
| Confirm destructive actions | ✅ | ✅ | Keep | — | — |
| Loading / empty / success / error states | ✅ | ✅ | Keep | — | — |
| Mobile-friendly quotation + PDF preview | ✅ mostly | 🟡 | Test and fix gaps | P1 | S |

---

## 5. Features present in current app but OUTSIDE SRD V1

These must be **hidden/disabled for V1** (keep code dormant behind a feature flag or separate branch; do not delete unless approved).

| Module | Evidence | SRD position |
|---|---|---|
| Invoices | `Invoice` model, `/invoices` routes/pages | Future enhancement |
| Proforma invoices | `ProformaInvoice` model/pages | Not in SRD |
| Purchase orders | `PurchaseOrder` model/pages | Not in SRD |
| Delivery notes | `DeliveryNote` model/pages | Not in SRD |
| Payment receipts / allocations / ledger | `PaymentReceipt`, `PaymentAllocation`, `PaymentTransaction` | Future (payment tracking) |
| Credit / debit notes | `CreditNote`, `DebitNote` | Not in SRD |
| Expenses | `Expense` | Not in SRD |
| Suppliers | `Supplier` | Not in SRD |
| Reports & analytics | `/reports` | Future (sales reports) |
| Global search | `/search` | Not required |
| Backup & restore UI | `/backup` | Not required (backend backup can stay) |
| AI assistant | `ai.service.ts`, AI settings | Not in SRD |
| Offline PWA + sync queue | `useOfflineSync`, Workbox | Not in SRD |
| Public quotation link + online Accept/Reject | `/public/quotations/:token`, `respondByToken` | **Explicitly excluded in V1** |
| Public invoice link | `/public/invoices/:token` | Not in SRD |
| Quotation → Invoice/Proforma conversion | `convert.service.ts` | Future (quotation-to-invoice) |
| Multi-document numbering/prefixes | `DocType` enum | Only quotation needed |
| Dark theme | theme toggle | Not in SRD |
| Customer opening balance / outstanding | `Customer.openingBalance` | Not in SRD |

> **Decision needed:** hide via feature flag (recommended, reversible) vs remove code (cleaner but irreversible).

---

## 6. Data model migration plan (high level)

### 6.1 New tables

- `User` — id, fullName, email (unique), mobile, passwordHash, emailVerifiedAt, mobileVerifiedAt, language, status, timestamps.
- `Business` — id, userId (unique in V1), name, type, category, description, logo, contactPerson, email, mobile, alternateMobile, website, addressLine1, addressLine2, city, state, stateCode, country, pincode, gstRegistered, gstin, pan, gstState, registrationType, signatoryName, signaturePath, stampPath, timestamps.
- `BusinessSetting` — businessId (unique), currency, quotationPrefix, nextNumber/padding, defaultValidityDays, defaultTaxMode, defaultTerms, defaultNotes, paymentTerms, defaultPdfLanguage, defaultTemplateId.
- `BankDetail` — businessId, bankName, accountHolder, accountNumber, ifsc, branch, upiId, isDefault.
- `QuotationCharge` — quotationId, name, amount, isTaxable, gstRate, taxAmount, position.
- `QuotationRevision` — quotationId, revisionNumber, data (JSON), changedBy, changedAt.
- `QuotationTemplate` — businessId, name, config (JSON), isDefault.

### 6.2 Field additions

- `Quotation`: `subject`, `projectName`, `referenceNumber`, `paymentTerms`, `deliveryTimeline`, `warranty`, `additionalInstructions`, `overallDiscountType`, `overallDiscountValue`.
- `QuotationItem`: `isOptional`.
- `Customer`: `gstRegistered` enum (YES/NO/UNKNOWN), `country`, `businessId`.
- `Product` / `ProductCategory`: `isActive`, `businessId`.
- `CompanyProfile`: migrate data into `Business`, then retire or keep as legacy.

### 6.3 Migration strategy

1. Add new tables/columns as **nullable** (additive migration).
2. Backfill: create one `User` + one `Business` from current owner + `CompanyProfile`.
3. Set `businessId` on all existing customers, products, quotations, etc.
4. Make `businessId` **NOT NULL** and add foreign keys/indexes.
5. Update every service query to scope by `businessId`.
6. Add authz middleware and tests for cross-business access (AC-19).
7. Keep old quotation numbers unchanged; apply new format only to new documents.

---

## 7. Approval gates (SRD Section 20)

Coding must not start until these are approved:

| Gate | Deliverable | Owner | Status |
|---|---|---|---|
| G1 Scope sign-off | This gap analysis + final V1 in/out list | Client + dev | ✅ Approved |
| G2 Calculation spec | Overall discount allocation, inclusive GST, charges tax, rounding/order of operations | Dev + client | ✅ Approved — [`Calculation_Spec.md`](Calculation_Spec.md) |
| G3 UI/UX | Wireframes / clickable flow for V1 screens | Dev + client | ✅ Approved — implemented and smoke-tested |
| G4 Sample PDF | Branded sample quotation PDF (English + Hindi) | Dev + client | ✅ Approved — Classic/Modern/Minimal, EN/HI |
| G5 Technical design | ERD, API plan, migration plan | Dev | ✅ Approved — tenant context, additive migrations, [`API.md`](API.md) |

All gates are closed. Stage 6 (QA/UAT + docs) is the remaining step; the automated and manual evidence is recorded in [`QA_AC_Mapping.md`](QA_AC_Mapping.md).

---

## 8. Phased implementation roadmap

| Phase | Scope | Depends on | Key output |
|---|---|---|---|
| 0 | Scope lock + G1–G4 approvals | — | Signed scope, calc spec, wireframes, sample PDF |
| 1 | DB migrations + multi-tenant foundation | G5 | `User`/`Business`/`businessId`, authz middleware, backfill |
| 2 | Auth & onboarding | Phase 1 | Registration, verification, reset, logout, first-login routing |
| 3 | Business profile + settings | Phase 1 | Missing profile fields, stamp, quotation/PDF defaults |
| 4 | Masters | Phase 1 | Customer GST-registered flag, country, inline client add; Product active/inactive |
| 5 | Quotation engine | G2, Phase 4 | Subject/project/ref, overall discount + allocation, charges, optional items, revisions |
| 6 | PDF + Hindi | G3, G4, Phase 5 | Template system, branding/toggles, PDF language, full i18n UI |
| 7 | Management + dashboard | Phase 5 | Filters, revision history UI, SRD dashboard cards + date filters |
| 8 | QA/UAT + deploy | All | AC-01…AC-20, security, mobile, docs, handover |

Suggested order rationale: multi-tenant first (touches everything), then auth, then masters, then calculation-heavy quotation work, then presentation-heavy PDF/Hindi, then management/QA.

---

## 9. Acceptance criteria status (SRD Section 18)

| ID | Test | Current status |
|---|---|---|
| AC-01 | Registration | ✅ Register + verify + reset |
| AC-02 | Login / unauthorized blocked | ✅ |
| AC-03 | Business setup | ✅ Onboarding + full profile |
| AC-04 | Dashboard accuracy | ✅ SRD quotation cards + period filters |
| AC-05 | Add client | ✅ Including inline in the editor |
| AC-06 | Add product/service | ✅ With active/inactive |
| AC-07 | Create quotation | ✅ |
| AC-08 | Auto numbering unique | ✅ Configurable prefix + `YEAR`/`FY`/`PLAIN` |
| AC-09 | GST intra/inter | ✅ Auto-detected, stored per quotation |
| AC-10 | Percentage and fixed discounts | ✅ Item-level + overall with allocation |
| AC-11 | Inclusive GST | ✅ |
| AC-12 | PDF correct data | ✅ Templates, subject, stamp, charges, Hindi |
| AC-13 | Download / print | ✅ |
| AC-14 | WhatsApp / email share | ✅ Public link (online approval out of scope) |
| AC-15 | Edit revision/history | ✅ Numbered revisions + restore |
| AC-16 | Duplicate new number | ✅ |
| AC-17 | Hindi interface | ✅ EN/HI catalogue + switcher |
| AC-18 | Mobile layout | ✅ |
| AC-19 | Data isolation | ✅ `businessId` scoping + tenant context |
| AC-20 | Historical data snapshots | ✅ Customer/company snapshots + revisions |

Full test-by-test mapping, automated evidence and manual QA scripts: [`QA_AC_Mapping.md`](QA_AC_Mapping.md).

### 9.1 Explicitly approved V1 extras

These were approved in addition to the SRD V1 scope and are complete:

| Extra | Status | Where |
|---|---|---|
| SMTP email delivery of quotation PDFs | ✅ Settings card + test email + `POST /quotations/:id/email` | `email.service.ts`, `SettingsPage.tsx`, `QuotationDetailPage.tsx` |
| Quotation reports + GST summary + CSV export | ✅ Sales/GST tabs, period presets, UTF-8 BOM CSV | `quotation-report.service.ts`, `report.routes.ts`, `ReportsPage.tsx` |
| Custom PDF template manager | ✅ Create/edit/set-default/archive presets | `template.service.ts`, `template.routes.ts`, `TemplatesPage.tsx` |
| PDF enhancements | ✅ QR (UPI + public link), watermark, thank-you, brand colour, logo position, toggles, EN/HI | `pdf.service.ts`, `quotation-pdf.service.ts` |

---

## 10. Risks and assumptions

| Risk / assumption | Impact | Mitigation |
|---|---|---|
| Multi-tenant refactor touches every query | High | Do it first, with tests; consider a repository-level `businessId` helper |
| Overall discount + inclusive GST allocation edge cases | High | Write calculation spec + unit tests before UI |
| Hindi translation surface is large | Medium | Central i18n catalogue; translate module by module |
| PDF template system complexity | Medium | Start with 2–3 templates + config toggles; avoid a full designer |
| Changing number format may confuse old vs new records | Low | Keep old numbers immutable; new format for new docs only |
| SRD excludes online approval, but app already has it | Medium | Feature-flag off in V1; preserve code for V2 |
| Hiding extra modules may break shared components | Medium | Feature flag at route/nav level; keep APIs intact |
| One developer timeline | High | Phase estimates above are rough; add 20–30% buffer |

**Assumptions**

- SRD v2 is the final V1 scope.
- Single owner, one business in V1 (no staff/team).
- English default; Hindi required before UAT.
- Existing data can be migrated into the single-user/single-business model.
- Out-of-scope modules are hidden, not deleted, unless the client asks otherwise.

---

## 11. Handover checklist

Engineering is complete for V1. Remaining work is deployment and owner acceptance:

1. **Production database** — run `npx prisma migrate deploy` against the production URL (migrations are additive; `20261205114934_srd_v2_extras` adds `QuotationTemplate` and SMTP fields).
2. **Security** — set `AUTH_ENABLED=true`, a long random `JWT_SECRET`, `OWNER_EMAIL` and a bcrypt `OWNER_PASSWORD_HASH`.
3. **Email** — add real SMTP credentials either in Settings → Email delivery or as `SMTP_*` environment variables, then send a test.
4. **Links** — set `PUBLIC_APP_URL` to the public frontend origin so PDF QR codes and email links point at the live app.
5. **Deploy** — build the frontend with `VITE_API_URL`, host the Express API, and add the SPA rewrite (see [`DEPLOYMENT.md`](../DEPLOYMENT.md)).
6. **Owner UAT** — follow the manual scripts in [`QA_AC_Mapping.md`](QA_AC_Mapping.md) and the walkthrough in [`Owner_Guide.md`](Owner_Guide.md).
7. **Backups** — keep the nightly `scripts/backup-db.ps1` task and copy `backups/` off-machine.

**Current verification:** backend `tsc --noEmit` clean · `npm test` 40/40 · frontend `typecheck` clean · frontend production build green · browser/API smoke for quotations, PDF, templates, reports, CSV and SMTP validation.

---

*Prepared from a code-level review of `backend/prisma/schema.prisma`, `backend/src/routes`, `backend/src/services`, and `frontend/src` pages/routes. File references are included to make each status traceable.*
