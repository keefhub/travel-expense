-- AlterTable
ALTER TABLE "Settlement" ADD COLUMN     "recordedBy" TEXT,
ADD COLUMN     "undoneAt" TIMESTAMP(3),
ADD COLUMN     "undoneBy" TEXT;
