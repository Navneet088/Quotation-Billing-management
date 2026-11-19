-- Optional AI assistant. The API key stays server-side only; the settings API
-- masks it and exposes a boolean instead.
ALTER TABLE "AppSettings" ADD COLUMN "aiApiKey" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "aiBaseUrl" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "aiModel" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN "aiLanguage" TEXT NOT NULL DEFAULT 'EN';
