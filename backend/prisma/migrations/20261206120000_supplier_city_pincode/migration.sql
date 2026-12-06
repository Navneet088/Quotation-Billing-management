-- Supplier form already collected city and PIN code, but the columns were
-- missing, so Prisma rejected every "Add supplier" request with
-- "Unknown argument `city`". Add them (idempotent for databases that were
-- patched manually before this migration ran).
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "Supplier" ADD COLUMN IF NOT EXISTS "pincode" TEXT;
