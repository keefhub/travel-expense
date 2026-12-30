-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "editedBy" TEXT,
ADD COLUMN     "deletedBy" TEXT,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "wholeUnits" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "evenSplit" BOOLEAN NOT NULL DEFAULT false;
