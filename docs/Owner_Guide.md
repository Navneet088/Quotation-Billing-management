# Owner Guide — Quotation Maker

A one-page guide for the business owner. No technical knowledge needed.

---

## 1. First-time setup

1. **Create your account** — register with email/mobile and verify the code (in local/dev mode the code is shown on screen).
2. **Business profile** — the app opens the profile wizard on first login. Fill in:
   - Business name, contact person, mobile, email, website.
   - Address and GST details (GSTIN, PAN, state, registration type).
   - Bank name, account number, IFSC, branch and UPI ID.
   - Upload your **logo**, **signature** and **stamp** (PNG/JPG, up to 5 MB).
   - Quotation defaults: prefix, number format, validity days, default tax mode, notes/terms.
3. **Save profile** — these details print on every quotation.

---

## 2. Add clients and products

- **Clients** → **Add client**. Save name, mobile, email, GSTIN, state and address.
  You can also add a client on the fly while creating a quotation with **+ New customer**.
- **Products & Services** → **Add product**. Save name, HSN/SAC, unit, rate and GST rate.
  Turn a product **Inactive** to hide it from new quotations without deleting history.

---

## 3. Create a quotation

1. Click **Create** → **New quotation**.
2. Choose the client (or add one inline), date and validity.
3. Add items:
   - Pick from your catalogue or type a custom line.
   - Set quantity, unit, rate, discount and GST rate.
   - Use **Duplicate** to copy a line and **Optional** for add-ons the customer can skip.
4. Add an **overall discount** (percentage or amount) if needed.
5. Add **charges** such as shipping, packaging or installation; tick *taxable* when GST applies.
6. Fill subject/project/reference, notes, terms, payment, delivery, warranty and instructions.
7. Watch the **live A4 preview** on the right and the sticky totals card.
8. Choose the PDF language and template.

**Save Draft** keeps it private. **Mark as Sent** makes it shareable.

---

## 4. Share the quotation

Open the quotation → **Actions**:

- **Copy / share public link** — opens a dialog with:
  - a customer-facing link (no login needed, view-only),
  - WhatsApp, Telegram and mailto buttons,
  - **Email the PDF** — enter the customer email, optional subject/message, and send the PDF as an attachment.
- **PDF** — download the A4 PDF.
- **Print** — print or save as PDF from the browser.

---

## 5. Track status and revisions

- Mark a quotation **Sent → Accepted / Rejected / Expired** from the Actions menu.
- Editing a sent quotation creates a **revision**. Open the history panel to see every version and **Restore** an older one.
- **Duplicate** creates a brand-new quotation number — useful for repeat orders.

---

## 6. PDF templates

**PDF Templates** lets you:

- Pick a built-in layout: **Classic**, **Modern** or **Minimal**.
- Create a custom preset: brand colour, logo position, show/hide GSTIN, bank block, signature, stamp, item descriptions, QR codes and watermark.
- Set a preset as the **company default**, or choose a different one per quotation.
- Archive presets you no longer use — old quotations still look the same.

The PDF includes UPI and public-link QR codes when enabled.

---

## 7. Email delivery

1. Go to **Settings → Email delivery (SMTP)**.
2. Enter your provider's host, port, username and app password. For Gmail use an **app password**, port `587` (TLS) or `465` (SSL).
3. Set the **From name** and **From email**.
4. **Save settings** → **Send test** and check the inbox.
5. Now every quotation can be emailed directly from its share dialog.

If your host already provides `SMTP_*` environment variables, you can leave these fields blank.

---

## 8. Reports

**Reports & Analytics** has two tabs:

- **Quotation sales** — quoted value, won value, conversion, average quote, status counts, monthly chart, top customers/items and recent quotations.
- **GST summary** — taxable value, CGST/SGST/IGST, total GST, monthly trend and breakdown by rate and HSN/SAC.

Pick a period (This month, Last 3 months, This FY, Last 12 months, All time, Custom) and click **Export CSV** to open the numbers in Excel.

Drafts and rejected quotations are not counted in money totals.

---

## 9. Backups

- Use **Settings → Backups** to enable a reminder.
- Export a full JSON snapshot from the Backup page (when enabled) or ask your administrator to run the database backup.
- Keep a copy of your logo/signature files too.

---

## 10. Tips

- Use the **language switcher** in the header for English or हिन्दी.
- The app is installable as a PWA; use your browser's *Install app* option on phone or laptop.
- All money is stored with two decimals — no rounding surprises.
- If a quotation looks wrong, check the **place of supply** (intra-state = CGST+SGST, inter-state = IGST).
