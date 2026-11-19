-- Owner account managed from the UI (Settings page).
ALTER TABLE "AppSettings" ADD COLUMN "ownerEmail" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "ownerPasswordHash" TEXT;
