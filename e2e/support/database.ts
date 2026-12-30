// The local database, for specs that read or write what the API cannot.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "@playwright/test";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";
import type { CreatedSharedTrip, Participant } from "./sharedTrips";

/** A client for DATABASE_URL, which must be a local one. The caller disconnects it. */
export async function localDatabase(): Promise<PrismaClient> {
  const connectionString = process.env.DATABASE_URL ?? "";
  const host = URL.parse(connectionString)?.hostname;
  expect(
    host === "localhost" || host === "127.0.0.1",
    "DATABASE_URL must be on localhost or 127.0.0.1"
  ).toBe(true);
  await import(pathToFileURL(path.resolve(".github/cicd/local-postgres.mjs")).href);
  return new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });
}

/**
 * An expense the creator paid, written to the database without the newer columns or
 * any payer rows. A share is [member, name, amount]; no member means the creator.
 * A settlement is a payment to the creator. Returns the expense's id.
 */
export async function writeOldExpense(
  trip: CreatedSharedTrip,
  currency: string,
  amount: number,
  shares: [Participant | null, string, number][],
  settlement?: { fromId: string; amount: number }
): Promise<string> {
  const database = await localDatabase();
  try {
    const expense = await database.expense.create({
      data: {
        tripId: trip.id,
        amount,
        currency,
        category: "Food",
        date: new Date("2026-03-01"),
        paymentMethod: "Cash",
        location: "Bugis",
        payerName: "Trip creator",
        shares: {
          create: shares.map(([member, name, share]) => ({
            participantId: member?.participantId ?? null,
            participantIdSnapshot: member?.participantId ?? null,
            name,
            amount: share,
          })),
        },
      },
      select: { id: true },
    });
    if (settlement) {
      await database.settlement.create({
        data: { tripId: trip.id, toId: null, ...settlement },
        select: { id: true },
      });
    }
    return expense.id;
  } finally {
    await database.$disconnect();
  }
}
