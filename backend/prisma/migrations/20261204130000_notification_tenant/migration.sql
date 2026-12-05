-- Tenant scoping for in-app notifications (SRD v2).
ALTER TABLE "Notification" ADD COLUMN "businessId" TEXT;
CREATE INDEX "Notification_businessId_idx" ON "Notification"("businessId");
