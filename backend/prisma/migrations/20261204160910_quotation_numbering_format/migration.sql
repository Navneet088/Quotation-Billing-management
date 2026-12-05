-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "quotationNumberFormat" TEXT NOT NULL DEFAULT 'YEAR',
ADD COLUMN     "quotationNumberPadding" INTEGER NOT NULL DEFAULT 4;
