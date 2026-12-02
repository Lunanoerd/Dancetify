-- AlterTable
ALTER TABLE "ManualClass" ADD COLUMN "className" TEXT;
ALTER TABLE "ManualClass" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual';
