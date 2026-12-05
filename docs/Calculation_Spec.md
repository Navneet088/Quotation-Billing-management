# Calculation Spec — Quotation Engine (SRD v2, Section 8)

**Status:** Implemented and approved for V1
**Source of truth:** `backend/src/services/gst.service.ts`
**UI mirror:** `frontend/src/lib/gst.ts` (same order of operations; used only for live preview)
**Money type:** `decimal.js` (28-digit precision, half-up rounding), Prisma `Decimal` in the database.

---

## 1. Inputs

Each line item has:

| Field | Meaning |
|---|---|
| `quantity` | Quantity, must be ≥ 0 |
| `rate` | Unit price, must be ≥ 0 |
| `discountPct` | Line discount percentage (0–100) |
| `discountAmt` | Line flat discount, used only when `discountPct` is 0 |
| `gstRate` | GST percentage for the line |
| `isOptional` | Shown on the quotation but excluded unless selected |
| `includeInTotal` | Optional line pulled into the total when the customer selects it |

Quotation-level inputs:

- `taxType`: `INTRA_STATE` (CGST + SGST), `INTER_STATE` (IGST), or `NONE` (non-GST).
- `pricesIncludeTax`: rates already contain GST.
- `overallDiscount`: `NONE`, `PERCENT`, or `AMOUNT`.
- `charges[]`: name, amount, `isTaxable`, `gstRate`.
- `freight` + `freightGstRate`: legacy single charge, folded into `charges` for one code path.
- `roundOff`: round the grand total to the nearest rupee (default on).

---

## 2. Order of operations

The engine always runs in this exact order. No step is applied twice.

### Step 1 — Line gross

```
gross = round2(quantity × rate)
```

### Step 2 — Line discount

```
discount = discountPct > 0
  ? round2(gross × discountPct / 100)
  : round2(discountAmt)

afterDiscount = gross − discount
```

A line discount greater than `gross` is rejected.

### Step 3 — Inclusive GST back-out (only when `pricesIncludeTax`)

```
taxableBefore = round2(afterDiscount × 100 / (100 + gstRate))
```

When prices are exclusive, `taxableBefore = afterDiscount`.

### Step 4 — Overall discount

Overall discount applies **after** line discounts and only to included lines:

```
includedBase = Σ taxableBefore of included lines
overallTotal = PERCENT ? round2(includedBase × value / 100)
             : AMOUNT  ? round2(value)
             : 0

overallTotal = min(overallTotal, includedBase)
```

Allocation is **proportional to each included line's `taxableBefore`**:

```
allocation[i] = round2(overallTotal × taxableBefore[i] / includedBase)
```

The last non-zero line absorbs the rounding remainder, so:

```
Σ allocation[i] = overallTotal   (exact, no lost paisa)
```

Optional lines that are not selected receive `allocation = 0`.

### Step 5 — Per-line taxable value and GST

```
taxable[i] = taxableBefore[i] − allocation[i]
```

GST is split by `taxType`:

```
INTER_STATE: igst = round2(taxable × gstRate / 100), cgst = sgst = 0

INTRA_STATE: totalTax = round2(taxable × gstRate / 100)
             cgst = floor2(totalTax / 2)
             sgst = totalTax − cgst      // remainder goes to SGST

NONE:        no tax
```

This guarantees `cgst + sgst === totalTax` exactly.

### Step 6 — Charges

Freight is inserted as a charge named “Freight” when it is not already present as a named charge.

```
taxableCharge = isTaxable && gstRate > 0
chargeTax     = taxableCharge ? splitTax(amount, gstRate, taxType) : 0
chargeTotal   = amount + chargeTax
```

Charges are **not** reduced by the overall discount and are added after the discounted taxable value.

### Step 7 — Totals

```
subtotal        = Σ gross (included lines)
discountTotal   = Σ line discounts (included lines)
overallDiscount = overallTotal
taxableTotal    = Σ taxable[i]
cgstTotal       = Σ cgst[i] + Σ charge cgst
sgstTotal       = Σ sgst[i] + Σ charge sgst
igstTotal       = Σ igst[i] + Σ charge igst
chargesTotal    = Σ charge amount
chargesTaxTotal = Σ charge tax

preRound = taxableTotal + chargesTotal + cgstTotal + sgstTotal + igstTotal

grandTotal = roundOff ? round0(preRound) : preRound
roundOffAmount = grandTotal − preRound
```

`round0` rounds to 0 decimal places, half-up. Rounding happens **once**, at the very end.

### Step 8 — Amount in words

The grand total is converted to Indian-numbering words (e.g. “Rupees Two Thousand Three Hundred Sixty Only”) by the shared money helper used by the UI and PDF.

---

## 3. Optional items

- Optional lines are printed on the quotation with an “Optional” marker.
- They are excluded from `subtotal`, `taxableTotal`, GST, overall-discount base, and `grandTotal` unless `includeInTotal === true`.
- When included, they participate in the overall-discount allocation like any other line.

---

## 4. Tax type selection

```
both state codes known:
  company.stateCode === party.stateCode ? INTRA_STATE : INTER_STATE

otherwise: INTRA_STATE (safe default; owner can switch to non-GST)
```

The UI shows the detected mode; the backend stores the resolved `taxType` on the quotation so later profile edits never change historical totals.

---

## 5. Worked example

Line 1: 2 × ₹1,000, GST 18%
Line 2 (optional, not selected): 1 × ₹500, GST 18%
Overall discount: 10%
Charge: Installation ₹200 taxable at 18%
Tax type: INTER_STATE

```
Line 1 gross          = 2,000.00
Line 1 taxableBefore  = 2,000.00
Included base         = 2,000.00
Overall discount      = 200.00
Line 1 taxable        = 1,800.00
Line 1 IGST           = 324.00
Charge taxable        = 200.00
Charge IGST           = 36.00
preRound              = 1,800 + 200 + 324 + 36 = 2,360.00
grandTotal            = 2,360.00
```

The optional line (₹500 + ₹90 GST) is displayed but not added.

---

## 6. Guarantees and regression checks

- All money is calculated with `decimal.js`; no JavaScript floating-point arithmetic.
- Rounding occurs only in the documented steps and at the final total.
- `Σ item allocations === overall discount` exactly.
- `cgst + sgst === total GST` for intra-state lines.
- The UI preview and PDF use the same inputs and order of operations, so the printed total always equals the on-screen total.
- Unit tests live in `backend/src/services/gst.service.test.ts`.
