import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type APIRequestContext } from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { localDatabase } from "./support/database";
import {
  J,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  join,
  removeMember,
  type CreatedSharedTrip,
} from "./support/sharedTrips";

// T is a trip whose creator sent a name; U is J alone, without one.
const T = { ...J, creatorName: "Amira" };
const SPACED = { ...J, creatorName: "  Amira  " };
const LONG = { ...J, creatorName: "a".repeat(60) };
const CREATOR = "__creator__";
const NAME_NEEDED = { error: "Enter your name." };
const NOT_AUTHORIZED = { error: "Not authorized." };
const NOT_A_MEMBER = { error: "Not authorized.", code: "not-a-member" };

interface Members {
  participants: { id: string; name: string }[];
  creatorName: string | null;
}

async function members(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string> = asCreator(trip)
): Promise<Members> {
  const response = await request.get(`/api/trips/${trip.id}/participants`, { headers });
  expect(response.status()).toBe(200);
  return (await response.json()) as Members;
}

function rename(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  participantId: string,
  headers: Record<string, string>,
  data: object | Buffer
) {
  return request.patch(`/api/trips/${trip.id}/participants/${participantId}`, {
    headers: { "content-type": "application/json", ...headers },
    data,
  });
}

async function creatorRecordIds(db: PrismaClient, tripId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Participant" WHERE "tripId" = ${tripId} AND "isCreator"`;
  return rows.map((row) => row.id);
}

function formerMemberRows(db: PrismaClient, participantId: string) {
  return db.$queryRaw<{ participantId: string; tripId: string; name: string }[]>`
    SELECT "participantId", "tripId", "name" FROM "FormerMember"
    WHERE "participantId" = ${participantId}`;
}

test("E2E-01: a new creator is kept by name, trimmed and cut to 50 characters", async ({
  request,
}) => {
  const spaced = await createTrip(request, SPACED);
  const long = await createTrip(request, LONG);
  const unnamed = await createTrip(request);

  expect(await members(request, spaced)).toEqual({ participants: [], creatorName: "Amira" });
  expect((await members(request, long)).creatorName).toBe("a".repeat(50));
  expect((await members(request, unnamed)).creatorName).toBeNull();

  const ben = await join(request, spaced, "Ben");
  expect(await members(request, spaced, asMember(ben))).toEqual({
    participants: [{ id: ben.participantId, name: "Ben" }],
    creatorName: "Amira",
  });
});

test("E2E-02: a trip is not created with a blank creator name", async ({ request }) => {
  // No other test uses this date, so a trip that starts on it was made here.
  const day = "1903-01-01";
  const startDate = new Date(day);
  const db = await localDatabase();
  try {
    // Trips left by an earlier failed run would be counted below.
    await db.trip.deleteMany({ where: { startDate } });

    for (const creatorName of ["", "   ", 7]) {
      const response = await request.post("/api/trips", {
        data: { ...J, startDate: day, endDate: day, creatorName },
      });
      expect(response.status(), JSON.stringify(creatorName)).toBe(400);
      expect(await response.json()).toEqual(NAME_NEEDED);
    }

    expect(await db.trip.count({ where: { startDate } })).toBe(0);
  } finally {
    await db.$disconnect();
  }
});

test("E2E-03: a member and a creator change their own name", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");

  for (let time = 0; time < 2; time += 1) {
    const response = await rename(request, trip, ben.participantId, asMember(ben), {
      name: "  Benji ",
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ name: "Benji" });
  }

  const amy = await rename(request, trip, CREATOR, asCreator(trip), { name: "Amy" });
  expect(amy.status()).toBe(200);
  expect(await amy.json()).toEqual({ name: "Amy" });
  expect(await members(request, trip)).toEqual({
    participants: [{ id: ben.participantId, name: "Benji" }],
    creatorName: "Amy",
  });

  const inTurn = await createTrip(request);
  const atOnce = await createTrip(request);
  const nameCreator = (unnamed: CreatedSharedTrip) =>
    rename(request, unnamed, CREATOR, asCreator(unnamed), { name: "Amira" });

  const replies = [await nameCreator(inTurn), await nameCreator(inTurn)];
  replies.push(...(await Promise.all([nameCreator(atOnce), nameCreator(atOnce)])));
  for (const reply of replies) {
    expect(reply.status()).toBe(200);
    expect(await reply.json()).toEqual({ name: "Amira" });
  }

  const db = await localDatabase();
  try {
    for (const unnamed of [inTurn, atOnce]) {
      expect(await creatorRecordIds(db, unnamed.id)).toHaveLength(1);
      expect(await members(request, unnamed)).toEqual({
        participants: [],
        creatorName: "Amira",
      });
    }
  } finally {
    await db.$disconnect();
  }
});

test("E2E-04: nobody renames another person", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");

  const refused = async (target: string, headers: Record<string, string>) => {
    const response = await rename(request, trip, target, headers, { name: "X" });
    expect(response.status(), target).toBe(403);
    expect(await response.json()).toEqual(NOT_AUTHORIZED);
  };

  await refused(chen.participantId, asMember(ben));
  await refused(CREATOR, asMember(ben));
  await refused(ben.participantId, asCreator(trip));

  const db = await localDatabase();
  try {
    const [creatorRecordId] = await creatorRecordIds(db, trip.id);
    expect(creatorRecordId).toBeDefined();
    await refused(creatorRecordId, asCreator(trip));
  } finally {
    await db.$disconnect();
  }

  expect(await members(request, trip)).toEqual({
    participants: [
      { id: ben.participantId, name: "Ben" },
      { id: chen.participantId, name: "Chen" },
    ],
    creatorName: "Amira",
  });
});

test("E2E-05: a blank or unreadable name cannot be saved", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");

  for (const data of [{ name: "" }, { name: "   " }, {}, Buffer.from("nope")]) {
    const response = await rename(request, trip, ben.participantId, asMember(ben), data);
    expect(response.status(), String(data instanceof Buffer ? data : JSON.stringify(data))).toBe(
      400
    );
    expect(await response.json()).toEqual(NAME_NEEDED);
  }

  expect((await members(request, trip)).participants).toEqual([
    { id: ben.participantId, name: "Ben" },
  ]);
});

test("E2E-06: someone who is not a member can neither read nor change names", async ({
  request,
}) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await removeMember(request, trip, chen);
  const other = await createTrip(request);

  const outsiders: Record<string, string>[] = [{}, asCreator(other), asMember(chen)];
  for (const headers of outsiders) {
    const responses = [await request.get(`/api/trips/${trip.id}/participants`, { headers })];
    for (const target of [chen.participantId, ben.participantId, CREATOR]) {
      responses.push(await rename(request, trip, target, headers, { name: "X" }));
    }
    for (const response of responses) {
      expect(response.status(), response.url()).toBe(403);
      const text = await response.text();
      expect(JSON.parse(text)).toEqual(NOT_A_MEMBER);
      expect(text).not.toContain("Amira");
      expect(text).not.toContain("Ben");
    }
  }

  expect(await members(request, trip)).toEqual({
    participants: [{ id: ben.participantId, name: "Ben" }],
    creatorName: "Amira",
  });
});

test("E2E-07: the creator's record cannot be removed by anyone", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  expect((await members(request, trip)).creatorName).toBe("Amira");

  const db = await localDatabase();
  try {
    const [creatorRecordId] = await creatorRecordIds(db, trip.id);
    expect(creatorRecordId).toBeDefined();

    for (const headers of [asCreator(trip), asMember(ben)]) {
      const response = await request.delete(
        `/api/trips/${trip.id}/participants/${creatorRecordId}`,
        { headers }
      );
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({ error: "Participant not found." });
    }
  } finally {
    await db.$disconnect();
  }

  expect((await members(request, trip)).creatorName).toBe("Amira");
});

test("E2E-08: a member who leaves is remembered by their last name", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  const renamed = await rename(request, trip, ben.participantId, asMember(ben), {
    name: "Benji",
  });
  expect(renamed.status()).toBe(200);

  const left = await request.delete(`/api/trips/${trip.id}/participants/${ben.participantId}`, {
    headers: asMember(ben),
  });
  expect(left.status()).toBe(200);
  expect((await members(request, trip)).participants).toEqual([]);

  const db = await localDatabase();
  try {
    expect(await formerMemberRows(db, ben.participantId)).toEqual([
      { participantId: ben.participantId, tripId: trip.id, name: "Benji" },
    ]);
  } finally {
    await db.$disconnect();
  }
});

test("E2E-09: the migration remembers members who had already left", async ({ request }) => {
  const trip = await createTrip(request);
  const ben = await join(request, trip, "Ben");
  // Ben paid and owes the whole of it.
  const recorded = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 1000,
      currency: "JPY",
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: ben.participantId,
      shares: [{ participantId: ben.participantId, amount: 1000 }],
    },
  });
  expect(recorded.status()).toBe(201);
  // A second expense, the creator's own, which names nobody who left.
  await addExpense(request, trip);
  await removeMember(request, trip, ben);

  const migration = readFileSync(
    path.resolve("prisma/migrations/20261230000000_add_member_names/migration.sql"),
    "utf8"
  );
  const inserts = migration
    .replace(/--.*$|\/\*[\s\S]*?\*\//gm, " ")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => /\bINSERT\s+INTO\s+(?:"public"\.)?"FormerMember"/i.test(statement));
  expect(inserts).toHaveLength(1);

  const db = await localDatabase();
  try {
    // The state before this change: Ben left and nothing remembers him.
    await db.$executeRaw`DELETE FROM "FormerMember" WHERE "participantId" = ${ben.participantId}`;
    const stored = () =>
      db.expense.findMany({
        where: { tripId: trip.id },
        include: { shares: { orderBy: { id: "asc" } } },
        orderBy: { id: "asc" },
      });
    const before = await stored();

    await db.$executeRawUnsafe(inserts[0]);

    expect(await formerMemberRows(db, ben.participantId)).toEqual([
      { participantId: ben.participantId, tripId: trip.id, name: "Ben" },
    ]);
    expect(await stored()).toEqual(before);
  } finally {
    await db.$disconnect();
  }
});
