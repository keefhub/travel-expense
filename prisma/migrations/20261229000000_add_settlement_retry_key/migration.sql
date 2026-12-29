-- AlterTable
ALTER TABLE "Settlement" ADD COLUMN "retryKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_tripId_retryKey_key" ON "Settlement"("tripId", "retryKey");
