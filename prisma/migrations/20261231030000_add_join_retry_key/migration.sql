-- AlterTable
ALTER TABLE "Participant" ADD COLUMN     "joinKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Participant_tripId_joinKey_key" ON "Participant"("tripId", "joinKey");
