-- SRD v2 core: users, businesses, tenant scoping, quotation charges/revisions,
-- overall discount, optional items and business profile fields.

-- ── Enums ────────────────────────────────────────────────────────────────
CREATE TYPE "GstRegistrationStatus" AS ENUM ('YES', 'NO', 'UNKNOWN');
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- ── New identity tables ──────────────────────────────────────────────────
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "mobile" TEXT,
    "passwordHash" TEXT NOT NULL,
    "emailVerifiedAt" TIMESTAMP(3),
    "mobileVerifiedAt" TIMESTAMP(3),
    "language" TEXT NOT NULL DEFAULT 'EN',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Business" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessType" TEXT,
    "category" TEXT,
    "description" TEXT,
    "logoPath" TEXT,
    "stampPath" TEXT,
    "signaturePath" TEXT,
    "contactPerson" TEXT,
    "email" TEXT,
    "mobile" TEXT,
    "alternateMobile" TEXT,
    "website" TEXT,
    "addressLine1" TEXT,
    "addressLine2" TEXT,
    "country" TEXT NOT NULL DEFAULT 'India',
    "city" TEXT,
    "state" TEXT,
    "stateCode" VARCHAR(2),
    "pincode" TEXT,
    "gstRegistered" BOOLEAN NOT NULL DEFAULT false,
    "gstin" TEXT,
    "pan" TEXT,
    "gstState" TEXT,
    "registrationType" TEXT,
    "bankName" TEXT,
    "accountHolder" TEXT,
    "accountNumber" TEXT,
    "ifsc" TEXT,
    "bankBranch" TEXT,
    "upiId" TEXT,
    "signatoryName" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "quotationPrefix" TEXT NOT NULL DEFAULT 'QT',
    "defaultValidityDays" INTEGER NOT NULL DEFAULT 15,
    "defaultTaxMode" "TaxType" NOT NULL DEFAULT 'INTRA_STATE',
    "defaultTerms" TEXT,
    "defaultNotes" TEXT,
    "paymentTerms" TEXT,
    "deliveryTimeline" TEXT,
    "warranty" TEXT,
    "thankYouMessage" TEXT,
    "defaultPdfLanguage" TEXT NOT NULL DEFAULT 'EN',
    "defaultTemplate" TEXT NOT NULL DEFAULT 'classic',
    "brandColor" TEXT NOT NULL DEFAULT '#2163D9',
    "logoPosition" TEXT NOT NULL DEFAULT 'left',
    "showGst" BOOLEAN NOT NULL DEFAULT true,
    "showBank" BOOLEAN NOT NULL DEFAULT true,
    "showSignature" BOOLEAN NOT NULL DEFAULT true,
    "showStamp" BOOLEAN NOT NULL DEFAULT true,
    "showDescriptions" BOOLEAN NOT NULL DEFAULT true,
    "pdfFooter" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Business_pkey" PRIMARY KEY ("id")
);

-- ── Bootstrap the existing single owner + company into the new model ─────
INSERT INTO "User" ("id", "fullName", "email", "passwordHash", "emailVerifiedAt", "language", "status", "updatedAt")
SELECT
  '00000000-0000-0000-0000-000000000001',
  COALESCE(NULLIF(cp."name", ''), 'Business Owner'),
  COALESCE(s."ownerEmail", 'owner@example.com'),
  COALESCE(s."ownerPasswordHash", '!'),
  NOW(),
  'EN',
  'ACTIVE',
  NOW()
FROM (SELECT 1) AS seed
LEFT JOIN "AppSettings" s ON true
LEFT JOIN LATERAL (SELECT * FROM "CompanyProfile" ORDER BY "createdAt" ASC LIMIT 1) cp ON true
LIMIT 1;

INSERT INTO "Business" (
  "id", "userId", "name", "logoPath", "signaturePath", "contactPerson", "email", "mobile", "website",
  "addressLine1", "country", "city", "state", "stateCode", "pincode", "gstRegistered", "gstin", "pan",
  "gstState", "registrationType", "bankName", "accountHolder", "accountNumber", "ifsc", "upiId",
  "signatoryName", "currency", "quotationPrefix", "defaultTaxMode", "defaultTerms", "paymentTerms",
  "updatedAt"
)
SELECT
  '00000000-0000-0000-0000-000000000002',
  '00000000-0000-0000-0000-000000000001',
  COALESCE(NULLIF(cp."name", ''), 'My Business'),
  cp."logoPath",
  cp."signaturePath",
  NULL,
  cp."email",
  cp."mobile",
  cp."website",
  cp."address",
  'India',
  cp."city",
  cp."state",
  cp."stateCode",
  cp."pincode",
  (cp."gstin" IS NOT NULL AND cp."gstin" <> ''),
  cp."gstin",
  cp."pan",
  cp."state",
  CASE WHEN cp."gstin" IS NOT NULL AND cp."gstin" <> '' THEN 'REGULAR' ELSE 'UNREGISTERED' END,
  cp."bankName",
  NULL,
  cp."accountNumber",
  cp."ifsc",
  cp."upiId",
  NULL,
  COALESCE(s."currency", 'INR'),
  COALESCE(NULLIF(s."prefixes"->>'QUOTATION', ''), 'QT'),
  'INTRA_STATE',
  cp."termsConditions",
  NULL,
  NOW()
FROM (SELECT 1) AS seed
LEFT JOIN "AppSettings" s ON true
LEFT JOIN LATERAL (SELECT * FROM "CompanyProfile" ORDER BY "createdAt" ASC LIMIT 1) cp ON true
LIMIT 1;

-- ── Convert business-owned tables to tenant-scoped tables ────────────────
ALTER TABLE "Customer"
  ADD COLUMN "businessId" TEXT,
  ADD COLUMN "country" TEXT NOT NULL DEFAULT 'India',
  ADD COLUMN "gstRegistered" "GstRegistrationStatus" NOT NULL DEFAULT 'UNKNOWN';
UPDATE "Customer" SET "businessId" = '00000000-0000-0000-0000-000000000002' WHERE "businessId" IS NULL;
ALTER TABLE "Customer" ALTER COLUMN "businessId" SET NOT NULL;

ALTER TABLE "Product"
  ADD COLUMN "businessId" TEXT,
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
UPDATE "Product" SET "businessId" = '00000000-0000-0000-0000-000000000002' WHERE "businessId" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "businessId" SET NOT NULL;

ALTER TABLE "ProductCategory" ADD COLUMN "businessId" TEXT;
UPDATE "ProductCategory" SET "businessId" = '00000000-0000-0000-0000-000000000002' WHERE "businessId" IS NULL;
ALTER TABLE "ProductCategory" ALTER COLUMN "businessId" SET NOT NULL;

ALTER TABLE "Quotation"
  ADD COLUMN "businessId" TEXT,
  ADD COLUMN "subject" TEXT,
  ADD COLUMN "projectName" TEXT,
  ADD COLUMN "referenceNumber" TEXT,
  ADD COLUMN "overallDiscountType" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN "overallDiscountValue" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "overallDiscountTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "chargesTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "chargesTaxTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "paymentTerms" TEXT,
  ADD COLUMN "deliveryTimeline" TEXT,
  ADD COLUMN "warranty" TEXT,
  ADD COLUMN "additionalInstructions" TEXT,
  ADD COLUMN "pdfLanguage" TEXT NOT NULL DEFAULT 'EN',
  ADD COLUMN "template" TEXT NOT NULL DEFAULT 'classic',
  ADD COLUMN "revisionNumber" INTEGER NOT NULL DEFAULT 0;
UPDATE "Quotation" SET "businessId" = '00000000-0000-0000-0000-000000000002' WHERE "businessId" IS NULL;
ALTER TABLE "Quotation" ALTER COLUMN "businessId" SET NOT NULL;

ALTER TABLE "QuotationItem"
  ADD COLUMN "overallDiscountAmt" DECIMAL(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN "isOptional" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "includeInTotal" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "DocumentSequence" ADD COLUMN "businessId" TEXT;
UPDATE "DocumentSequence" SET "businessId" = '00000000-0000-0000-0000-000000000002' WHERE "businessId" IS NULL;
ALTER TABLE "DocumentSequence" ALTER COLUMN "businessId" SET NOT NULL;

-- ── Charges & revisions ──────────────────────────────────────────────────
CREATE TABLE "QuotationCharge" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "isTaxable" BOOLEAN NOT NULL DEFAULT false,
    "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "cgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "igst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuotationCharge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "QuotationRevision" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "summary" TEXT,
    "changedBy" TEXT,
    "data" JSONB NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuotationRevision_pkey" PRIMARY KEY ("id")
);

-- ── Indexes & constraints ────────────────────────────────────────────────
DROP INDEX IF EXISTS "DocumentSequence_docType_financialYear_key";
DROP INDEX IF EXISTS "Product_sku_key";
DROP INDEX IF EXISTS "ProductCategory_name_key";

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_mobile_idx" ON "User"("mobile");
CREATE INDEX "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");
CREATE INDEX "AuthToken_expiresAt_idx" ON "AuthToken"("expiresAt");
CREATE UNIQUE INDEX "Business_userId_key" ON "Business"("userId");
CREATE INDEX "Business_name_idx" ON "Business"("name");

CREATE INDEX "Customer_businessId_idx" ON "Customer"("businessId");
CREATE INDEX "Product_businessId_idx" ON "Product"("businessId");
CREATE UNIQUE INDEX "Product_businessId_sku_key" ON "Product"("businessId", "sku");
CREATE INDEX "ProductCategory_businessId_idx" ON "ProductCategory"("businessId");
CREATE UNIQUE INDEX "ProductCategory_businessId_name_key" ON "ProductCategory"("businessId", "name");
CREATE INDEX "Quotation_businessId_idx" ON "Quotation"("businessId");
CREATE INDEX "DocumentSequence_businessId_idx" ON "DocumentSequence"("businessId");
CREATE UNIQUE INDEX "DocumentSequence_businessId_docType_financialYear_key" ON "DocumentSequence"("businessId", "docType", "financialYear");
CREATE INDEX "QuotationCharge_quotationId_idx" ON "QuotationCharge"("quotationId");
CREATE INDEX "QuotationRevision_quotationId_idx" ON "QuotationRevision"("quotationId");
CREATE UNIQUE INDEX "QuotationRevision_quotationId_revisionNumber_key" ON "QuotationRevision"("quotationId", "revisionNumber");

-- ── Foreign keys ─────────────────────────────────────────────────────────
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Business" ADD CONSTRAINT "Business_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductCategory" ADD CONSTRAINT "ProductCategory_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuotationCharge" ADD CONSTRAINT "QuotationCharge_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuotationRevision" ADD CONSTRAINT "QuotationRevision_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
