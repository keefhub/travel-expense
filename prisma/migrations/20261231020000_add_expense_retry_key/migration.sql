-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "retryKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Expense_tripId_retryKey_key" ON "Expense"("tripId", "retryKey");
