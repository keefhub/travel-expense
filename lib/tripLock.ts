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

// Runs `run` against the database as it stood at its first read, so that several
// reads agree with each other whatever is written meanwhile. It writes nothing.
export function withSnapshot<T>(
  client: PrismaClient,
  run: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return client.$transaction(run, {
    isolationLevel: "RepeatableRead",
    maxWait: LOCK_TIMEOUT_MS,
    timeout: LOCK_TIMEOUT_MS,
  });
}
