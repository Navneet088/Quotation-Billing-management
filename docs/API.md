# API Reference — Quotation Maker V1

Base URL: `http://localhost:4000/api` (dev). All routes below are JSON unless noted.

**Auth:** when `AUTH_ENABLED=true`, send `Authorization: Bearer <jwt>`. File/PDF GETs may also use `?token=<jwt>` because browser navigation cannot set headers. When auth is off, the bootstrapped owner/business is used.

**Tenancy:** every query is scoped by the authenticated business. Cross-tenant ids return `404`.

**Errors:** `{ "error": "message", "details"?: {...} }` with the appropriate 4xx/5xx status.

---

## Health & auth

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health` | `{ status, database, storage }` |
| GET | `/auth/status` | `{ authEnabled }` |
| POST | `/auth/register` | Owner registration |
| POST | `/auth/login` | Returns a JWT |
| GET | `/auth/me` | Current user, business and `hasBusinessProfile` |
| POST | `/auth/forgot-password` | Issues a reset token (dev mock provider) |
| POST | `/auth/reset-password` | Consumes the token |
| POST | `/auth/verify-email` / `/auth/verify-mobile` | OTP verification |

---

## Company / business profile

| Method | Path | Notes |
|--------|------|-------|
| GET | `/company` | Full profile + PDF defaults |
| PUT | `/company` | Full profile update (name required) |
| PATCH | `/company/defaults` | Lightweight defaults: `defaultTemplate`, `defaultPdfLanguage`, `defaultTaxMode` |
| POST | `/company/logo` | Multipart `logo` |
| POST | `/company/signature` | Multipart `signature` |
| POST | `/company/stamp` | Multipart `stamp` |

`defaultTemplate` accepts a built-in key (`classic` / `modern` / `minimal`) **or** a saved template id.

---

## Customers & products

| Method | Path | Notes |
|--------|------|-------|
| GET | `/customers?search=&limit=&page=` | Paginated list |
| POST | `/customers` | Create |
| GET | `/customers/:id` | Detail + quotation history |
| PUT | `/customers/:id` | Update |
| DELETE | `/customers/:id` | Safe delete/archive |
| GET | `/products?active=true` | Catalogue |
| POST / PUT / DELETE | `/products` / `/products/:id` | Manage products/services |

---

## Quotations

| Method | Path | Notes |
|--------|------|-------|
| GET | `/quotations?search=&status=&customerId=&dateFrom=&dateTo=&minAmount=&maxAmount=&page=&limit=&sort=&order=` | Paginated list |
| POST | `/quotations` | Create (draft or `status: "SENT"`) |
| GET | `/quotations/:id` | Detail with items, charges, revisions |
| PUT | `/quotations/:id` | Update; issued quotations create a revision |
| PATCH | `/quotations/:id/status` | `DRAFT` / `SENT` / `ACCEPTED` / `REJECTED` / `EXPIRED` |
| GET | `/quotations/:id/revisions` | Revision list |
| POST | `/quotations/:id/revisions/:revisionId/restore` | Restore a snapshot |
| POST | `/quotations/:id/duplicate` | New number, copied content |
| DELETE | `/quotations/:id` | Deletes drafts, archives issued quotations |
| GET | `/quotations/:id/pdf` | `application/pdf` attachment |
| POST | `/quotations/:id/email` | Email the PDF (see below) |
| GET | `/quotations/:id/link` | `{ url, token, number }` public link |

### Create / update payload (important fields)

```json
{
  "customerId": "uuid",
  "date": "2026-12-05",
  "validUntil": "2026-12-20",
  "status": "DRAFT",
  "taxType": "INTRA_STATE",
  "pricesIncludeTax": false,
  "subject": "Annual maintenance proposal",
  "projectName": "HQ rollout",
  "referenceNumber": "PO-7781",
  "overallDiscountType": "PERCENT",
  "overallDiscountValue": 5,
  "roundOff": true,
  "pdfLanguage": "EN",
  "template": "classic",
  "items": [
    {
      "name": "Website Design",
      "description": "Responsive marketing site",
      "hsnSac": "998314",
      "unit": "NOS",
      "quantity": 1,
      "rate": 45000,
      "discountPct": 5,
      "discountAmt": 0,
      "gstRate": 18,
      "isOptional": false,
      "includeInTotal": true
    }
  ],
  "charges": [
    { "name": "Installation", "amount": 1000, "isTaxable": true, "gstRate": 18 }
  ],
  "notes": "Thank you for your business.",
  "terms": "50% advance, balance on delivery.",
  "paymentTerms": "15 days",
  "deliveryTimeline": "2 weeks",
  "warranty": "12 months",
  "additionalInstructions": "Site access 9am–5pm"
}
```

Optional items are excluded from totals unless `includeInTotal` is `true`.

### Email a quotation PDF

```http
POST /api/quotations/:id/email
Content-Type: application/json

{
  "to": "customer@example.com",
  "subject": "Quotation QT-2026-0009",   // optional
  "message": "Please find our proposal." // optional
}
```

**200**

```json
{ "sent": true, "to": "customer@example.com", "subject": "Quotation QT-2026-0009", "messageId": "<...>", "publicUrl": "https://app.example.com/public/quotations/<token>" }
```

**400** when SMTP is not configured:

```json
{ "error": "Email is not configured yet. Add SMTP details in Settings → Email delivery." }
```

The PDF is generated with the quotation's template, watermark and QR settings, then attached as `<number>.pdf`.

---

## PDF templates

| Method | Path | Notes |
|--------|------|-------|
| GET | `/templates` | Active + archived presets, default first |
| POST | `/templates` | Create |
| GET | `/templates/:id` | Detail |
| PUT | `/templates/:id` | Update |
| DELETE | `/templates/:id` | Archive (historical quotations keep rendering) |
| POST | `/templates/:id/default` | Set default and sync `company.defaultTemplate` |

### Template payload

```json
{
  "name": "Premium blue",
  "description": "Enterprise proposals",
  "baseTemplate": "modern",
  "brandColor": "#2163D9",
  "logoPosition": "left",
  "showGst": true,
  "showBank": true,
  "showSignature": true,
  "showStamp": true,
  "showDescriptions": true,
  "showQr": true,
  "showWatermark": true,
  "watermarkText": "DRAFT",
  "footerText": "Thank you for your business",
  "isActive": true
}
```

`baseTemplate`: `classic` | `modern` | `minimal` · `logoPosition`: `left` | `center` | `right` · `brandColor`: `#RRGGBB`.

---

## Reports

| Method | Path | Notes |
|--------|------|-------|
| GET | `/reports/quotations?from=YYYY-MM-DD&to=YYYY-MM-DD` | Quotation sales report |
| GET | `/reports/quotations/gst?from=&to=` | GST summary |
| GET | `/reports/quotations/export?kind=sales\|gst&from=&to=` | UTF-8 CSV download |

Date-only strings are parsed in local time; `to` includes the whole day. Without `from`/`to`, the last 12 months are used.

**Sales response (shape)**

```json
{
  "range": { "from": "...", "to": "..." },
  "kpis": {
    "quotedTotal": 58351, "quotationCount": 1, "averageValue": 58351,
    "wonTotal": 0, "wonCount": 0, "conversionRate": 0, "valueConversionRate": 0,
    "draftCount": 0, "sentCount": 1, "acceptedCount": 0, "convertedCount": 0,
    "rejectedCount": 0, "expiredCount": 0, "totalCount": 1, "taxableTotal": 48450
  },
  "charts": {
    "monthly": [{ "month": "2026-01", "quoted": 0, "won": 0, "count": 0 }],
    "status": [{ "status": "SENT", "count": 1, "total": 58351 }]
  },
  "topCustomers": [],
  "topProducts": [],
  "recentQuotations": []
}
```

**GST response (shape)**

```json
{
  "summary": {
    "quotationCount": 1, "taxable": 48450, "cgst": 0, "sgst": 0, "igst": 8901,
    "totalGst": 8901, "quoted": 58351, "chargesTax": 180
  },
  "byMonth": [],
  "byRate": [{ "gstRate": 18, "taxable": 48450, "cgst": 0, "sgst": 0, "igst": 8721, "lineCount": 2 }],
  "byHsn": []
}
```

Drafts and rejected quotations are excluded from money totals. Accepted + converted count as won.

---

## Settings

| Method | Path | Notes |
|--------|------|-------|
| GET | `/settings` | Prefixes, GST toggle, AI/SMTP flags (`aiKeySet`, `smtpPassSet`) |
| PUT | `/settings` | Update; `aiApiKey: null` / `smtpPass: null` clears a secret |
| POST | `/settings/test-email` | `{ "to": "you@example.com" }` — sends a test through the saved SMTP config |

SMTP fields: `smtpHost`, `smtpPort`, `smtpSecure`, `smtpUser`, `smtpPass`, `smtpFromName`, `smtpFromEmail`. Missing values fall back to `SMTP_*` environment variables.

---

## Public (no auth)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/public/quotations/:token` | Customer-facing quotation view |
| POST | `/public/quotations/:token/respond` | Disabled in V1 (`publicApproval: false`) |

---

## Dashboard, notifications, search

| Method | Path | Notes |
|--------|------|-------|
| GET | `/dashboard?period=today\|week\|month\|year\|custom&from=&to=` | Quotation KPIs, recent list, charts |
| GET | `/notifications` | In-app notifications |
| PATCH | `/notifications/:id/read` | Mark read |
| GET | `/search?q=` | Quotation/client/product search (flag-gated) |
