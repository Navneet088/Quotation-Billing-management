-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('B2B', 'B2C', 'EXPORT', 'OTHER');

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "alternateMobile" TEXT,
ADD COLUMN     "contactPerson" TEXT,
ADD COLUMN     "customerType" "CustomerType" NOT NULL DEFAULT 'B2C';
