"""
QuoteBill - human-like end-to-end test (browser-use + Gemini).

Yeh script ek insaan ki tarah UI par kaam karta hai:
  1. Login
  2. 5 products
  3. 5 customers
  4. 5 suppliers
  5. 3 quotations
  6. 3 invoices
  7. 3 proforma invoices
  8. 3 purchase orders
  9. 3 delivery notes
  10. 3 payment receipts
  11. 3 credit notes
  12. 3 debit notes
  13. 5 expenses
  14. Dashboard / Reports / Notifications + har document list verify

Setup (Windows PowerShell):
  pip install -U browser-use python-dotenv
  browser-use install        # agar Chrome/Edge installed nahi hai

  $env:GOOGLE_API_KEY="your-gemini-api-key"
  $env:APP_EMAIL="owner@yourbusiness.com"
  $env:APP_PASSWORD="your-app-password"
  python scripts/ai-human-test.py

Yeh script browser-use 1.x (latest) aur 0.x dono par chalta hai:
  - 1.x: ChatGoogle + local Chromium
  - 0.x: langchain ChatGoogleGenerativeAI + BrowserConfig
0.x par extra install: pip install langchain-google-genai

Optional env vars:
  APP_URL          (default: https://quotation-management-lovat.vercel.app)
  GEMINI_MODEL     (default: gemini-2.5-flash)
  RUN_HEADLESS=1   (browser window chhupane ke liye)

WARNING:
  - APP_PASSWORD sirf local env se aata hai, script me hard-code mat karein.
  - Yeh script real records create karta hai. Repeat run par same naam ke
    duplicate records ban sakte hain - test ke baad delete kar sakte hain.
"""

import asyncio
import os
import sys
from datetime import datetime
from getpass import getpass
from pathlib import Path

from browser_use import Agent, Browser
from dotenv import load_dotenv

# Windows terminals/redirected logs me emoji ki wajah se crash na ho.
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

# BrowserConfig exists only in 0.x; importing it in 1.x raises ImportError.
try:
    from browser_use import BrowserConfig  # 0.x only
    BROWSER_USE_V1 = False
except ImportError:
    BrowserConfig = None  # type: ignore[assignment]
    BROWSER_USE_V1 = True

# browser-use 1.x ships ChatGoogle; 0.x uses LangChain's Gemini wrapper.
try:
    from browser_use import ChatGoogle  # 1.x
except ImportError:
    ChatGoogle = None  # type: ignore[assignment]

# Project root ka .env load karo (script kisi bhi folder se chale).
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(ENV_FILE if ENV_FILE.exists() else None)

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
APP_URL = os.getenv("APP_URL", "https://quotation-management-lovat.vercel.app").rstrip("/")
MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
RUN_HEADLESS = os.getenv("RUN_HEADLESS", "0").lower() in ("1", "true", "yes")
RUN_ID = datetime.now().strftime("%d%m-%H%M")

EMAIL = (os.getenv("APP_EMAIL") or input("QuoteBill email: ")).strip()
PASSWORD = os.getenv("APP_PASSWORD") or getpass("QuoteBill password (hidden): ")

if not EMAIL or not PASSWORD:
    sys.exit("APP_EMAIL / APP_PASSWORD missing.")

# Gemini SDK accepts GOOGLE_API_KEY; allow GEMINI_API_KEY too.
if not os.getenv("GOOGLE_API_KEY") and os.getenv("GEMINI_API_KEY"):
    os.environ["GOOGLE_API_KEY"] = os.environ["GEMINI_API_KEY"]
if not os.getenv("GOOGLE_API_KEY"):
    sys.exit(
        "GOOGLE_API_KEY missing.\n"
        'PowerShell: $env:GOOGLE_API_KEY="AIza..."'
    )

# ---------------------------------------------------------------------------
# Test data (5 of each)
# ---------------------------------------------------------------------------
PRODUCTS = [
    dict(name="Hex Nut M8", sku="HN-M8", category="Fasteners", unit="NOS", hsn="7318",
         gst="18", purchase="3", selling="5", desc="Zinc-plated hex nut, M8 thread"),
    dict(name="Hex Bolt M10 x 75", sku="HB-M10", category="Fasteners", unit="NOS", hsn="7318",
         gst="18", purchase="8", selling="12", desc="High-tensile hex bolt with nut"),
    dict(name="SS Washer 8mm", sku="SW-8", category="Fasteners", unit="NOS", hsn="7318",
         gst="18", purchase="1", selling="2", desc="Stainless steel plain washer, 8mm"),
    dict(name="GI Pipe 1 inch", sku="GP-1IN", category="Plumbing", unit="MTR", hsn="7306",
         gst="18", purchase="175", selling="210", desc="Galvanised iron pipe, 1 inch"),
    dict(name="Ball Bearing 6204", sku="BB-6204", category="Spares", unit="NOS", hsn="8482",
         gst="18", purchase="62", selling="85", desc="Deep-groove ball bearing 6204"),
]

CUSTOMERS = [
    dict(name="Sharma Hardware Store", contact="Rajesh Sharma", mobile="9820011001",
         email="rajesh@sharmahardware.in", gstin="27AABCS1234D1Z5", state="Maharashtra",
         code="27", city="Pune", pin="411001", address="Shop 14, MG Road, Pune"),
    dict(name="Verma Industrial Supplies", contact="Amit Verma", mobile="9811022002",
         email="amit@vermaindustrial.in", gstin="07AABCV5678E1Z2", state="Delhi",
         code="07", city="New Delhi", pin="110002", address="22, Karol Bagh, New Delhi"),
    dict(name="Patel Engineering Works", contact="Nilesh Patel", mobile="9825033003",
         email="nilesh@pateleng.in", gstin="24AABCP9012F1Z8", state="Gujarat",
         code="24", city="Ahmedabad", pin="380001", address="Plot 8, GIDC Estate, Ahmedabad"),
    dict(name="Rao Traders", contact="Suresh Rao", mobile="9845044004",
         email="suresh@raotraders.in", gstin="29AABCR3456G1Z1", state="Karnataka",
         code="29", city="Bengaluru", pin="560001", address="45, Chickpet, Bengaluru"),
    dict(name="Mehta Fabricators", contact="Kunal Mehta", mobile="9840055005",
         email="kunal@mehtafab.in", gstin="33AABCM7890H1Z6", state="Tamil Nadu",
         code="33", city="Chennai", pin="600001", address="12, Parrys, Chennai"),
]

SUPPLIERS = [
    dict(name="Bharat Fasteners Pvt Ltd", contact="Ramesh Gupta", mobile="9899011122",
         email="sales@bharatfasteners.in", gstin="27AABCB1111C1Z9", state="Maharashtra",
         code="27", city="Mumbai", pin="400002", address="Unit 5, Lohar Chawl, Mumbai"),
    dict(name="Shakti Metals", contact="Suresh Jain", mobile="9822033344",
         email="orders@shaktimetals.in", gstin="24AABCS2222D1Z3", state="Gujarat",
         code="24", city="Rajkot", pin="360001", address="GIDC Phase 2, Rajkot"),
    dict(name="National Bearings Co", contact="Imran Khan", mobile="9844055566",
         email="imran@nationalbearings.in", gstin="29AABCN3333E1Z7", state="Karnataka",
         code="29", city="Bengaluru", pin="560010", address="18, Industrial Area, Bengaluru"),
    dict(name="Pune Pipe Traders", contact="Manoj Deshmukh", mobile="9822077788",
         email="manoj@punepipe.in", gstin="27AABCP4444F1Z1", state="Maharashtra",
         code="27", city="Pune", pin="411002", address="7, Bhawani Peth, Pune"),
    dict(name="Chennai Industrial Mart", contact="Ravi Krishnan", mobile="9840099001",
         email="ravi@chennaimart.in", gstin="33AABCC5555G1Z5", state="Tamil Nadu",
         code="33", city="Chennai", pin="600002", address="90, Broadway, Chennai"),
]

QUOTATIONS = [
    dict(customer="Sharma Hardware Store", subject=f"Fasteners supply quotation {RUN_ID}",
         items=[("Hex Nut M8", 100), ("Hex Bolt M10 x 75", 50)]),
    dict(customer="Verma Industrial Supplies", subject=f"Hardware supply quotation {RUN_ID}",
         items=[("SS Washer 8mm", 200), ("GI Pipe 1 inch", 10)]),
    dict(customer="Patel Engineering Works", subject=f"Bearings and fasteners quotation {RUN_ID}",
         items=[("Ball Bearing 6204", 20), ("Hex Nut M8", 300)]),
]

INVOICES = [
    dict(customer="Sharma Hardware Store",
         items=[("Hex Nut M8", 200), ("Hex Bolt M10 x 75", 100)]),
    dict(customer="Verma Industrial Supplies",
         items=[("SS Washer 8mm", 300), ("GI Pipe 1 inch", 20)]),
    dict(customer="Patel Engineering Works",
         items=[("Ball Bearing 6204", 25), ("Hex Nut M8", 400)]),
]

PROFORMAS = [
    dict(customer="Sharma Hardware Store",
         items=[("Hex Nut M8", 50), ("SS Washer 8mm", 100)]),
    dict(customer="Verma Industrial Supplies",
         items=[("GI Pipe 1 inch", 5)]),
    dict(customer="Patel Engineering Works",
         items=[("Ball Bearing 6204", 10)]),
]

PURCHASE_ORDERS = [
    dict(supplier="Bharat Fasteners Pvt Ltd",
         items=[("Hex Nut M8", 500), ("Hex Bolt M10 x 75", 200)]),
    dict(supplier="Shakti Metals",
         items=[("SS Washer 8mm", 1000)]),
    dict(supplier="National Bearings Co",
         items=[("Ball Bearing 6204", 100)]),
]

DELIVERY_NOTES = [
    dict(customer="Sharma Hardware Store",
         remarks=f"Dispatch against invoice {RUN_ID}",
         items=[("Hex Nut M8", "7318", "NOS", 200), ("SS Washer 8mm", "7318", "NOS", 100)]),
    dict(customer="Verma Industrial Supplies",
         remarks=f"Dispatch against invoice {RUN_ID}",
         items=[("GI Pipe 1 inch", "7306", "MTR", 10)]),
    dict(customer="Patel Engineering Works",
         remarks=f"Dispatch against invoice {RUN_ID}",
         items=[("Ball Bearing 6204", "8482", "NOS", 10)]),
]

RECEIPTS = [
    dict(customer="Sharma Hardware Store", amount="1000", mode="UPI",
         ref=f"UPI-{RUN_ID}", remarks=f"Part payment {RUN_ID}"),
    dict(customer="Verma Industrial Supplies", amount="2000", mode="BANK TRANSFER",
         ref=f"NEFT-{RUN_ID}", remarks=f"Part payment {RUN_ID}"),
    dict(customer="Patel Engineering Works", amount="1500", mode="CASH",
         ref=f"CASH-{RUN_ID}", remarks=f"Part payment {RUN_ID}"),
]

CREDIT_NOTES = [
    dict(customer="Sharma Hardware Store", against_invoice=False,
         reason=f"Rate difference credit {RUN_ID}",
         items=[("Hex Nut M8", "7318", "NOS", 20, "5", "18")]),
    dict(customer="Verma Industrial Supplies", against_invoice=False,
         reason=f"Damaged goods credit {RUN_ID}",
         items=[("SS Washer 8mm", "7318", "NOS", 100, "2", "18")]),
    dict(customer="Patel Engineering Works", against_invoice=True,
         reason=f"Short supply credit {RUN_ID}",
         items=[("Hex Nut M8", "7318", "NOS", 20, "5", "18")]),
]

DEBIT_NOTES = [
    dict(supplier="Bharat Fasteners Pvt Ltd",
         reason=f"Short supply debit {RUN_ID}",
         items=[("Hex Nut M8", "7318", "NOS", 100, "3", "18")]),
    dict(supplier="Shakti Metals",
         reason=f"Quality claim debit {RUN_ID}",
         items=[("SS Washer 8mm", "7318", "NOS", 200, "1", "18")]),
    dict(supplier="National Bearings Co",
         reason=f"Rate difference debit {RUN_ID}",
         items=[("Ball Bearing 6204", "8482", "NOS", 10, "62", "18")]),
]

EXPENSES = [
    dict(category="Office Rent", amount="15000", gst="0", mode="BANK TRANSFER",
         supplier="", ref=f"RENT-{RUN_ID}", desc="Workshop rent for the month"),
    dict(category="Utilities", amount="4200", gst="0", mode="UPI",
         supplier="", ref=f"ELEC-{RUN_ID}", desc="Electricity bill"),
    dict(category="Raw Materials", amount="8500", gst="0", mode="CASH",
         supplier="Shakti Metals", ref=f"RAW-{RUN_ID}", desc="Fasteners and metal stock"),
    dict(category="Freight & Transport", amount="1800", gst="0", mode="CASH",
         supplier="Pune Pipe Traders", ref=f"LR-{RUN_ID}", desc="Local delivery charges"),
    dict(category="Software & Subscriptions", amount="999", gst="0", mode="CARD",
         supplier="", ref=f"SUB-{RUN_ID}", desc="Billing software subscription"),
]

# ---------------------------------------------------------------------------
# Task prompts
# ---------------------------------------------------------------------------
LOGIN_TASK = f"""
Open {APP_URL}/login
This is a quotation and billing app.

1. If a login form is visible, type the email "{EMAIL}" into the Email field
   and the password "{PASSWORD}" into the Password field.
2. Click the button "Sign in securely".
3. Wait for the dashboard to load. Success looks like a sidebar with
   "Dashboard", "Quotations", "Invoices" and a "Payment reminders" panel.
4. If you are already logged in and see the dashboard, that is fine too.

Rules:
- Do NOT create a new account.
- Do NOT change the password.
- Do NOT click "Forgot password".
When the dashboard is visible, finish and say "LOGIN OK".
"""


def products_task() -> str:
    steps = []
    for i, p in enumerate(PRODUCTS, start=1):
        steps.append(
            f"""Product {i}:
   - Click the "Add product" button.
   - Product Name: {p['name']}
   - SKU / Code: {p['sku']}
   - Category: {p['category']}
   - Unit: {p['unit']}
   - HSN / SAC Code: {p['hsn']}
   - GST Rate %: {p['gst']} (choose {p['gst']}% from the dropdown)
   - Purchase Price: {p['purchase']}
   - Selling Price: {p['selling']}
   - Description: {p['desc']}
   - Click the "Add product" submit button at the bottom of the dialog.
   - Wait until the dialog closes and the product appears in the table."""
        )
    return f"""
Open {APP_URL}/products?new=1
The "Add product" dialog should open automatically. If it does not, click "Add product".

Add these 5 products one by one. Use the same dialog each time:
{chr(10).join(steps)}

After all 5 are saved, verify that the table contains all five names:
{", ".join(p["name"] for p in PRODUCTS)}
Finish and say "PRODUCTS OK" only when all 5 are visible.
"""


def customers_task() -> str:
    steps = []
    for i, c in enumerate(CUSTOMERS, start=1):
        steps.append(
            f"""Customer {i}:
   - Click the "Add customer" button.
   - Customer Name: {c['name']}
   - Contact Person: {c['contact']}
   - Customer Type: B2B (registered)
   - Mobile: {c['mobile']}
   - Email: {c['email']}
   - GSTIN: {c['gstin']} (type it in UPPERCASE)
   - GST Status: GST registered (select this AFTER the GSTIN is filled)
   - Country: India
   - State: {c['state']}
   - State Code: {c['code']}
   - City: {c['city']}
   - PIN Code: {c['pin']}
   - Billing Address: {c['address']}
   - Before submitting, confirm the GSTIN field still contains {c['gstin']}.
   - Click the "Add customer" submit button at the bottom of the dialog.
   - Wait until the dialog closes and the customer appears in the table."""
        )
    return f"""
Open {APP_URL}/customers

Add these 5 customers one by one:
{chr(10).join(steps)}

Rules if a red validation message appears:
- "GSTIN is required for a GST-registered customer" means the GSTIN field is
  empty. Fill it again in UPPERCASE, then submit.
- "Invalid GSTIN" means the format is wrong. Clear the field, type it again as
  {CUSTOMERS[0]['gstin']} style (15 characters, letters in UPPERCASE).
- As a last resort only: set GST Status to "Not specified", clear GSTIN, and
  submit. The customer must still be created.
- If a customer was not saved, retry that customer once before moving on.

After all 5 are saved, verify that the table contains all five names:
{", ".join(c["name"] for c in CUSTOMERS)}
Finish and say "CUSTOMERS OK" only when all 5 are visible.
"""


def suppliers_task() -> str:
    steps = []
    for i, s in enumerate(SUPPLIERS, start=1):
        steps.append(
            f"""Supplier {i}:
   - Click the "Add supplier" button.
   - Supplier Name: {s['name']}
   - Contact Person: {s['contact']}
   - Mobile: {s['mobile']}
   - Email: {s['email']}
   - GSTIN: {s['gstin']} (type it in UPPERCASE)
   - State: {s['state']}
   - State Code: {s['code']}
   - City: {s['city']}
   - PIN Code: {s['pin']}
   - Address: {s['address']}
   - Click the "Add supplier" submit button at the bottom of the dialog.
   - Wait until the dialog closes and the supplier appears in the table."""
        )
    return f"""
Open {APP_URL}/suppliers

Add these 5 suppliers one by one:
{chr(10).join(steps)}

Rules if a red validation message appears:
- "Invalid GSTIN" means the format is wrong or it is lowercase. Clear the field
  and type the 15 characters again in UPPERCASE (for example {SUPPLIERS[0]['gstin']}).
- GSTIN is optional for suppliers. If it still fails, clear the GSTIN field
  completely and submit again - the supplier must still be created.
- If a supplier was not saved, retry that supplier once before moving on.

After all 5 are saved, verify that the table contains all five names:
{", ".join(s["name"] for s in SUPPLIERS)}
Finish and say "SUPPLIERS OK" only when all 5 are visible.
"""


def quotation_task(number: int, q: dict) -> str:
    item_steps = []
    for idx, (name, qty) in enumerate(q["items"], start=1):
        item_steps.append(
            f"""   {idx}) In the "Items" panel use the dropdown labelled "Add from catalogue…"
       and choose "{name}". In the new item row set the Quantity to {qty}.
       Leave the Rate as it auto-fills."""
        )
    return f"""
Open {APP_URL}/quotations/new

Create ONE quotation:
1. In the "Customer *" dropdown select "{q['customer']}".
2. In "Subject / Title" type "{q['subject']}".
3. Add the items:
{chr(10).join(item_steps)}
4. Leave dates, taxes and all other fields at their defaults.
5. Click the "Save quotation" button at the top right.
6. Verify it saved: the quotation detail page should open with a number
   containing "QT" and show the customer "{q['customer']}".
7. If a red validation message appears, fix only the mentioned field and save again.

Do not create anything else. Finish and say "QUOTATION {number} OK" when the
detail page shows the saved quotation.
"""


def invoice_task(number: int, inv: dict) -> str:
    item_steps = []
    for idx, (name, qty) in enumerate(inv["items"], start=1):
        item_steps.append(
            f"""   {idx}) In the "Items" panel use the dropdown labelled "Add from catalogue…"
       and choose "{name}". In the new item row set the Quantity to {qty}.
       Leave the Rate as it auto-fills."""
        )
    return f"""
Open {APP_URL}/invoices/new

Create ONE tax invoice:
1. In the "Customer *" dropdown select "{inv['customer']}".
2. Leave the Invoice Date at its default value.
3. Add the items:
{chr(10).join(item_steps)}
4. Optional: set Payment Terms to "Net 15 days".
5. Click the "Save invoice" button at the top right.
6. Verify it saved: the invoice detail page should open with a number
   containing "INV" and show the customer "{inv['customer']}".
7. If a red validation message appears, fix only the mentioned field and save again.

Do not record any payment. Finish and say "INVOICE {number} OK" when the
detail page shows the saved invoice.
"""


def proforma_task(number: int, p: dict) -> str:
    item_steps = []
    for idx, (name, qty) in enumerate(p["items"], start=1):
        item_steps.append(
            f"""   {idx}) In the "Items" panel use the dropdown labelled "Add from catalogue…"
       and choose "{name}". In the new item row set the Quantity to {qty}.
       Leave the Rate as it auto-fills."""
        )
    return f"""
Open {APP_URL}/proforma-invoices/new

Create ONE proforma invoice:
1. In the "Customer *" dropdown select "{p['customer']}".
2. Leave "Proforma Date" at its default value.
3. Add the items:
{chr(10).join(item_steps)}
4. Leave taxes, freight, checkboxes and all other fields at their defaults.
5. Click the "Save proforma" button at the top right.
6. Verify it saved: the proforma detail page should open with a number
   containing "PI" and show the customer "{p['customer']}".
7. If a red validation message appears, fix only the mentioned field and save again.

Do not convert it. Finish and say "PROFORMA {number} OK" when the detail page
shows the saved proforma.
"""


def purchase_order_task(number: int, po: dict) -> str:
    item_steps = []
    for idx, (name, qty) in enumerate(po["items"], start=1):
        item_steps.append(
            f"""   {idx}) In the "Items" panel use the dropdown labelled "Add from catalogue…"
       and choose "{name}". In the new item row set the Quantity to {qty}.
       Leave the Rate as it auto-fills."""
        )
    return f"""
Open {APP_URL}/purchase-orders/new

Create ONE purchase order:
1. In the "Supplier *" dropdown select "{po['supplier']}".
2. Leave "Order Date" at its default value.
3. Add the items:
{chr(10).join(item_steps)}
4. Leave taxes, freight and all other fields at their defaults.
5. Click the "Save order" button at the top right.
6. Verify it saved: the purchase order detail page should open with a number
   containing "PO" and show the supplier "{po['supplier']}".
7. If a red validation message appears, fix only the mentioned field and save again.

Do not receive or close the order. Finish and say "PURCHASE ORDER {number} OK"
when the detail page shows the saved order.
"""


def delivery_note_task(number: int, dn: dict) -> str:
    item_steps = []
    for idx, (name, hsn, unit, qty) in enumerate(dn["items"]):
        where = (
            'In the first row of the "Items" table'
            if idx == 0
            else 'Click the "Add item" button, then in the new row'
        )
        item_steps.append(
            f"""   {idx + 1}) {where}: Item name "{name}", HSN/SAC "{hsn}",
       Unit "{unit}", Quantity {qty}."""
        )
    return f"""
Open {APP_URL}/delivery-notes/new

Create ONE delivery note:
1. In the "Customer *" dropdown select "{dn['customer']}".
2. Leave "Delivery Date" at its default value.
3. Fill the item rows:
{chr(10).join(item_steps)}
4. Optional: set "Received By" to "Storekeeper".
5. In "Remarks (printed on the document)" type "{dn['remarks']}".
6. Leave transport details and vehicle number blank.
7. Click the "Save delivery note" button at the top right.
8. Verify it saved: the delivery note detail page should open with a number
   containing "DN" and show the customer "{dn['customer']}".
9. If a red validation message appears, fix only the mentioned field and save again.

Do not change any other document. Finish and say "DELIVERY NOTE {number} OK"
when the detail page shows the saved delivery note.
"""


def receipt_task(number: int, r: dict) -> str:
    return f"""
Open {APP_URL}/receipts

Record ONE payment receipt:
1. Click the "Record payment" button near the page title (top right).
2. In the "Record payment" dialog select Customer "{r['customer']}".
3. Amount Received (₹): {r['amount']}.
4. Payment Mode: {r['mode']}.
5. Transaction Ref / Cheque No.: {r['ref']}.
6. Wait for the "Allocate against invoices" section to load. Find an open
   invoice row for this customer (its number contains "INV"). Type
   {r['amount']} into the amount box on that row IF the due amount shown is at
   least {r['amount']}; otherwise type the due amount shown - the rest stays on account.
7. Remarks: {r['remarks']}.
8. Click the "Record payment" button at the bottom of the dialog (not the page
   button behind the dialog).
9. Verify the dialog closes and the receipts table shows a row for
   "{r['customer']}" with a number containing "RC" and amount {r['amount']}.
10. If a red message appears, fix only the mentioned field and click Record payment again.

Finish and say "RECEIPT {number} OK" when the receipt row is visible.
"""


def credit_note_task(number: int, cn: dict) -> str:
    item_steps = []
    for idx, (name, hsn, unit, qty, rate, gst) in enumerate(cn["items"]):
        where = (
            'In the first row of the "Items being credited" table'
            if idx == 0
            else 'Click the "Add item" button, then in the new row'
        )
        item_steps.append(
            f"""   {idx + 1}) {where}: Item name "{name}", HSN/SAC "{hsn}",
       Unit "{unit}", Qty {qty}, Rate {rate}, GST % {gst}."""
        )
    if cn["against_invoice"]:
        invoice_step = (
            '3. In "Against invoice" choose the FIRST open invoice listed for this customer\n'
            '   (number contains "INV", balance shown is greater than ₹200).'
        )
    else:
        invoice_step = '3. Leave "Against invoice" as "— Standalone (no invoice) —".'
    return f"""
Open {APP_URL}/credit-notes/new

Create ONE credit note:
1. In the "Customer *" dropdown select "{cn['customer']}".
2. Wait for the form to load.
{invoice_step}
4. Reason: "{cn['reason']}".
5. Fill the item rows:
{chr(10).join(item_steps)}
6. Leave all totals and other fields at their defaults.
7. Click the "Save credit note" button at the top right.
8. Verify it saved: the credit note detail page should open with a number
   containing "CN" and show the customer "{cn['customer']}".
9. If a red validation message appears, fix only the mentioned field and save again.

Do not edit any invoice. Finish and say "CREDIT NOTE {number} OK" when the
detail page shows the saved credit note.
"""


def debit_note_task(number: int, dbn: dict) -> str:
    item_steps = []
    for idx, (name, hsn, unit, qty, rate, gst) in enumerate(dbn["items"]):
        where = (
            'In the first row of the "Items being debited" table'
            if idx == 0
            else 'Click the "Add item" button, then in the new row'
        )
        item_steps.append(
            f"""   {idx + 1}) {where}: Item name "{name}", HSN/SAC "{hsn}",
       Unit "{unit}", Qty {qty}, Rate {rate}, GST % {gst}."""
        )
    return f"""
Open {APP_URL}/debit-notes/new

Create ONE debit note:
1. In the "Supplier *" dropdown select "{dbn['supplier']}".
2. Leave "Debit Note Date" at its default value.
3. Reason: "{dbn['reason']}".
4. Fill the item rows:
{chr(10).join(item_steps)}
5. Leave all totals and other fields at their defaults.
6. Click the "Save debit note" button at the top right.
7. Verify it saved: the debit note detail page should open with a number
   containing "DBN" and show the supplier "{dbn['supplier']}".
8. If a red validation message appears, fix only the mentioned field and save again.

Finish and say "DEBIT NOTE {number} OK" when the detail page shows the saved
debit note.
"""


def expenses_task() -> str:
    steps = []
    for i, e in enumerate(EXPENSES, start=1):
        supplier_line = (
            f"Supplier: {e['supplier']}" if e["supplier"]
            else "Supplier: leave as None"
        )
        steps.append(
            f"""Expense {i}:
   - Click the "Record expense" button.
   - Category: {e['category']}
   - Amount: {e['amount']}
   - GST paid: {e['gst']}
   - Payment mode: {e['mode']}
   - {supplier_line}
   - Reference: {e['ref']}
   - Description: {e['desc']}
   - Leave the Date at its default value and do not attach a file.
   - Click "Save expense" at the bottom of the dialog.
   - Wait until the dialog closes and the row appears in the table."""
        )
    return f"""
Open {APP_URL}/expenses

Record these 5 expenses one by one:
{chr(10).join(steps)}

Finish and say "EXPENSES OK" when all 5 rows are visible in the expenses table.
"""


VERIFY_TASK = f"""
Open {APP_URL}/ and verify the dashboard:
- The sidebar is visible.
- The "Payment reminders" panel is visible.
- Dashboard cards load and there is no "Unexpected Application Error".

Then verify every document list shows the records created in this run:
- {APP_URL}/quotations - at least one row for "Sharma Hardware Store".
- {APP_URL}/invoices - at least one row for "Sharma Hardware Store".
- {APP_URL}/proforma-invoices - at least one row for "Sharma Hardware Store".
- {APP_URL}/purchase-orders - at least one row for "Bharat Fasteners Pvt Ltd".
- {APP_URL}/delivery-notes - at least one row for "Sharma Hardware Store".
- {APP_URL}/receipts - at least one row for "Sharma Hardware Store".
- {APP_URL}/credit-notes - at least one row for "Sharma Hardware Store".
- {APP_URL}/debit-notes - at least one row for "Bharat Fasteners Pvt Ltd".

Then open {APP_URL}/reports and verify:
- The tabs "Quotation sales", "GST summary" and "Expenses" exist.
- The "Your report in plain language" card is visible.

Then open {APP_URL}/products and verify "Hex Nut M8" appears in the table.
Then open {APP_URL}/customers and verify "Sharma Hardware Store" appears.
Then open {APP_URL}/notifications and verify the page loads.

Give a short PASS/FAIL summary for every check above.
Do not change any data.
"""

# ---------------------------------------------------------------------------
# Runner
# ---------------------------------------------------------------------------
def extract_final(result) -> str:
    try:
        final = getattr(result, "final_result", None)
        if callable(final):
            final = final()
        if final:
            return str(final)
    except Exception:
        pass
    try:
        return str(result)
    except Exception:
        return "task finished"


async def run_task(browser: Browser, llm, title: str, task: str) -> bool:
    print(f"\n{'=' * 70}\n▶ {title}\n{'=' * 70}")
    # 1.x signature: Agent(task, llm=..., browser=...) and max_steps goes to run().
    agent = Agent(task.strip(), llm=llm, browser=browser)
    try:
        result = await agent.run(max_steps=150)
        print(f"✅ {title} finished")
        print(extract_final(result)[:1200])
        return True
    except Exception as exc:  # keep going so one failure does not stop the rest
        print(f"❌ {title} failed: {exc}")
        return False


async def shutdown(browser: Browser) -> None:
    for method in ("close", "stop", "kill"):
        fn = getattr(browser, method, None)
        if not callable(fn):
            continue
        try:
            outcome = fn()
            if asyncio.iscoroutine(outcome):
                await outcome
            return
        except Exception:
            continue


async def main() -> None:
    print(f"App: {APP_URL}\nModel: {MODEL}\nRun ID: {RUN_ID}\n")
    print("browser-use:", "1.x" if BROWSER_USE_V1 else "0.x")

    if BROWSER_USE_V1:
        # 1.x: local Chromium, keep it alive between the individual agents.
        llm = ChatGoogle(MODEL)  # type: ignore[misc]
        browser = Browser("chromium", headless=RUN_HEADLESS, keep_alive=True)
    else:
        # 0.x fallback: LangChain Gemini + BrowserConfig.
        from langchain_google_genai import ChatGoogleGenerativeAI

        llm = ChatGoogleGenerativeAI(model=MODEL, temperature=0)
        try:
            # keep_alive exists only in newer 0.x releases.
            config = BrowserConfig(headless=RUN_HEADLESS, keep_alive=True)
        except TypeError:
            config = BrowserConfig(headless=RUN_HEADLESS)
        browser = Browser(config=config)

    tasks: list[tuple[str, str]] = [("Login", LOGIN_TASK)]
    tasks.append(("Add 5 products", products_task()))
    tasks.append(("Add 5 customers", customers_task()))
    tasks.append(("Add 5 suppliers", suppliers_task()))
    for i, q in enumerate(QUOTATIONS, start=1):
        tasks.append((f"Add quotation {i}/{len(QUOTATIONS)}", quotation_task(i, q)))
    for i, inv in enumerate(INVOICES, start=1):
        tasks.append((f"Add invoice {i}/{len(INVOICES)}", invoice_task(i, inv)))
    for i, p in enumerate(PROFORMAS, start=1):
        tasks.append((f"Add proforma invoice {i}/{len(PROFORMAS)}", proforma_task(i, p)))
    for i, po in enumerate(PURCHASE_ORDERS, start=1):
        tasks.append((f"Add purchase order {i}/{len(PURCHASE_ORDERS)}", purchase_order_task(i, po)))
    for i, dn in enumerate(DELIVERY_NOTES, start=1):
        tasks.append((f"Add delivery note {i}/{len(DELIVERY_NOTES)}", delivery_note_task(i, dn)))
    for i, r in enumerate(RECEIPTS, start=1):
        tasks.append((f"Add payment receipt {i}/{len(RECEIPTS)}", receipt_task(i, r)))
    for i, cn in enumerate(CREDIT_NOTES, start=1):
        tasks.append((f"Add credit note {i}/{len(CREDIT_NOTES)}", credit_note_task(i, cn)))
    for i, dbn in enumerate(DEBIT_NOTES, start=1):
        tasks.append((f"Add debit note {i}/{len(DEBIT_NOTES)}", debit_note_task(i, dbn)))
    tasks.append(("Add 5 expenses", expenses_task()))
    tasks.append(("Verify dashboard, lists and reports", VERIFY_TASK))

    passed, failed = 0, 0
    try:
        for title, task in tasks:
            ok = await run_task(browser, llm, title, task)
            if ok:
                passed += 1
            else:
                failed += 1
            await asyncio.sleep(2)  # tiny pause to avoid Gemini rate limits
    finally:
        print("\nClosing browser…")
        await shutdown(browser)

    print(f"\n{'=' * 70}")
    print(f"DONE — passed: {passed}, failed: {failed}, total: {len(tasks)}")
    print("Agar koi task fail hua, screenshot/video browser-use ke output folder me hoga.")
    print(f"{'=' * 70}")


if __name__ == "__main__":
    if sys.platform == "win32":
        try:
            asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
        except Exception:
            pass
    asyncio.run(main())
