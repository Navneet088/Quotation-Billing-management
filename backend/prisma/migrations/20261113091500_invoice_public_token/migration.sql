-- Public share token for invoices (mirrors Quotation.publicToken)
ALTER TABLE "Invoice" ADD COLUMN "publicToken" TEXT;
CREATE UNIQUE INDEX "Invoice_publicToken_key" ON "Invoice"("publicToken");
