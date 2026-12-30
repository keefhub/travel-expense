-- AlterTable
ALTER TABLE "Participant" ADD COLUMN     "isCreator" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "FormerMember" (
    "participantId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "FormerMember_pkey" PRIMARY KEY ("participantId")
);

-- CreateIndex
CREATE INDEX "FormerMember_tripId_idx" ON "FormerMember"("tripId");

-- AddForeignKey
ALTER TABLE "FormerMember" ADD CONSTRAINT "FormerMember_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Remember everyone who had already left: a payer or share whose snapshot id is
-- set and whose live id is null. A person with several stored names keeps the
-- one on the newest expense.
INSERT INTO "FormerMember" ("participantId", "tripId", "name")
SELECT DISTINCT ON ("participantId") "participantId", "tripId", "name"
FROM (
    SELECT "payerParticipantIdSnapshot" AS "participantId", "tripId", "payerName" AS "name", "createdAt"
    FROM "Expense"
    WHERE "payerParticipantId" IS NULL AND "payerParticipantIdSnapshot" IS NOT NULL
    UNION ALL
    SELECT s."participantIdSnapshot", e."tripId", s."name", e."createdAt"
    FROM "ExpenseShare" s
    JOIN "Expense" e ON e."id" = s."expenseId"
    WHERE s."participantId" IS NULL AND s."participantIdSnapshot" IS NOT NULL
) AS departed
ORDER BY "participantId", "createdAt" DESC
ON CONFLICT DO NOTHING;
