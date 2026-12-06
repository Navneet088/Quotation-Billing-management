-- ---------------------------------------------------------------------------
-- QuoteBill - clean all business data (Supabase / PostgreSQL)
--
-- KYA DELETE HOTA HAI:
--   customers, suppliers, products, categories, quotations, invoices,
--   proforma invoices, purchase orders, delivery notes, receipts, payments,
--   credit/debit notes, expenses, notifications, attachments, audit logs,
--   backup history, document numbering.
--
-- KYA SAFE REHTA HAI:
--   User (login), Business, CompanyProfile, AppSettings, QuotationTemplate.
--   Isliye cleanup ke baad bhi login aur company details kaam karenge.
--
-- CHALANE KE TARIKE:
--   1) Supabase Dashboard -> SQL Editor -> New query -> ye poora file paste
--      karke Run karein.
--   2) Ya repo root se: powershell -ExecutionPolicy Bypass -File scripts\clean-supabase-data.ps1
--
-- WARNING: Yeh permanent hai. Pehle backup lena zaroori hai:
--   powershell -ExecutionPolicy Bypass -File scripts\backup-db.ps1
-- ---------------------------------------------------------------------------

BEGIN;

TRUNCATE TABLE
  -- Documents + line items (children first)
  "DocumentSequence",
  "DocumentAttachment",
  "Notification",
  "Expense",
  "DebitNoteItem",
  "DebitNote",
  "CreditNoteItem",
  "CreditNote",
  "PaymentTransaction",
  "PaymentAllocation",
  "PaymentReceipt",
  "DeliveryNoteItem",
  "DeliveryNote",
  "InvoiceItem",
  "Invoice",
  "PurchaseOrderItem",
  "PurchaseOrder",
  "ProformaInvoiceItem",
  "ProformaInvoice",
  "QuotationCharge",
  "QuotationRevision",
  "QuotationItem",
  "Quotation",
  -- Masters
  "Product",
  "Supplier",
  "Customer",
  "ProductCategory",
  -- History / logs
  "AuditLog",
  "BackupHistory"
RESTART IDENTITY CASCADE;

-- Optional: custom PDF templates bhi delete karne hain to upar wali list me
-- "QuotationTemplate", add kar dein. Default me templates safe rehte hain.

COMMIT;

-- Verification: sab counts 0 aane chahiye.
SELECT
  (SELECT COUNT(*) FROM "Customer")        AS customers,
  (SELECT COUNT(*) FROM "Supplier")        AS suppliers,
  (SELECT COUNT(*) FROM "Product")         AS products,
  (SELECT COUNT(*) FROM "Quotation")       AS quotations,
  (SELECT COUNT(*) FROM "Invoice")         AS invoices,
  (SELECT COUNT(*) FROM "Expense")         AS expenses,
  (SELECT COUNT(*) FROM "PaymentReceipt")  AS receipts;

-- ---------------------------------------------------------------------------
-- OPTIONAL FULL WIPE (login bhi delete karna ho tabhi):
-- Iske baad purana login kaam nahi karega. App par dobara signup karna padega.
--
-- TRUNCATE TABLE "AuthToken", "Business", "User", "CompanyProfile", "AppSettings"
-- RESTART IDENTITY CASCADE;
-- ---------------------------------------------------------------------------
