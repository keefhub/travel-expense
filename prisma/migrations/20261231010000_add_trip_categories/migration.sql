-- CreateTable
CREATE TABLE "TripCategory" (
    "id" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "removed" BOOLEAN NOT NULL DEFAULT false,
    "renamedTo" TEXT,
    "addKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TripCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TripCategory_tripId_key_key" ON "TripCategory"("tripId", "key");

-- AddForeignKey
ALTER TABLE "TripCategory" ADD CONSTRAINT "TripCategory_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
