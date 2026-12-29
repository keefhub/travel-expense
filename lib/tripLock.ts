// Server only: one write at a time for a trip.
import type { Prisma, PrismaClient } from "@prisma/client";

const LOCK_TIMEOUT_MS = 10_000;

// Runs `run` in a transaction that holds the trip's row, so what it reads cannot
// change under it before it writes. A missing trip is left for `run` to answer.
export function withTripLock<T>(
  client: PrismaClient,
  tripId: string,
  run: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return client.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Trip" WHERE "id" = ${tripId} FOR UPDATE`;
      return run(tx);
    },
    { maxWait: LOCK_TIMEOUT_MS, timeout: LOCK_TIMEOUT_MS }
  );
}
