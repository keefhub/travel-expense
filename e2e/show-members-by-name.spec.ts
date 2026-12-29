import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect, type APIRequestContext, type APIResponse } from "@playwright/test";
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

const JSON_HEADERS = { "content-type": "application/json" };

interface Share {
  participantId: string | null;
  amount: number;
}

interface ExpenseReply {
  id: string;
  payerName: string;
  shares: { participantId: string | null; name: string; amount: number }[];
}

function newExpense(amount: number, payerParticipantId: string | null, shares: Share[]) {
  return {
    amount,
    currency: "JPY",
    category: "Food",
    date: "2026-10-02",
    paymentMethod: "Cash",
    location: "Tokyo",
    payerParticipantId,
    shares,
  };
}

function postExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  data: ReturnType<typeof newExpense>
) {
  return request.post(`/api/trips/${trip.id}/expenses`, {
    headers: { ...JSON_HEADERS, ...asCreator(trip) },
    data,
  });
}

async function expenseOf(response: APIResponse, status: number): Promise<ExpenseReply> {
  expect(response.status()).toBe(status);
  return ((await response.json()) as { expense: ExpenseReply }).expense;
}

async function record(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  amount: number,
  payer: string | null,
  shares: Share[]
): Promise<ExpenseReply> {
  return expenseOf(await postExpense(request, trip, newExpense(amount, payer, shares)), 201);
}

async function readExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  expenseId: string
): Promise<ExpenseReply> {
  const response = await request.get(`/api/trips/${trip.id}/expenses/${expenseId}`, {
    headers: asCreator(trip),
  });
  return expenseOf(response, 200);
}

function changeSplit(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  expenseId: string,
  payerParticipantId: string | null,
  shares: Share[]
) {
  return request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
    headers: { ...JSON_HEADERS, ...asCreator(trip) },
    data: { payerParticipantId, shares },
  });
}

async function balanceLines(request: APIRequestContext, trip: CreatedSharedTrip) {
  const response = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as {
    balances: { lines: { fromName: string; toName: string; amount: number }[] };
  };
  return body.balances.lines.map(({ fromName, toName, amount }) => ({ fromName, toName, amount }));
}

async function settle(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  fromId: string | null,
  toId: string | null,
  amount: number
): Promise<void> {
  const response = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: { ...JSON_HEADERS, ...asCreator(trip) },
    data: { fromId, toId, amount },
  });
  expect(response.status()).toBe(200);
}

async function renameOk(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  participantId: string,
  headers: Record<string, string>,
  name: string
): Promise<void> {
  const response = await rename(request, trip, participantId, headers, { name });
  expect(response.status()).toBe(200);
}

/** The payer name and, per share, the name and amount, in name order. */
function namesOn(expense: ExpenseReply) {
  return {
    payerName: expense.payerName,
    shares: expense.shares
      .map(({ name, amount }) => ({ name, amount }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

test("E2E-10: a renamed member shows by the new name on an expense and in balances", async ({
  request,
}) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  const split = [
    { participantId: null, amount: 500 },
    { participantId: ben.participantId, amount: 500 },
  ];
  const { id } = await record(request, trip, 1000, ben.participantId, split);
  await renameOk(request, trip, ben.participantId, asMember(ben), "Benji");

  const named = {
    payerName: "Benji",
    shares: [
      { name: "Amira", amount: 500 },
      { name: "Benji", amount: 500 },
    ],
  };
  const lines = [{ fromName: "Amira", toName: "Benji", amount: 500 }];

  expect(namesOn(await readExpense(request, trip, id))).toEqual(named);
  expect(await balanceLines(request, trip)).toEqual(lines);

  const saved = await changeSplit(request, trip, id, ben.participantId, split);
  expect(namesOn(await expenseOf(saved, 200))).toEqual(named);
  expect(namesOn(await readExpense(request, trip, id))).toEqual(named);
  expect(await balanceLines(request, trip)).toEqual(lines);
});

test("E2E-11: an older trip's creator takes a name everywhere and can be settled with", async ({
  request,
}) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const { id } = await record(request, trip, 1000, null, [
    { participantId: null, amount: 500 },
    { participantId: alex.participantId, amount: 500 },
  ]);
  await settle(request, trip, alex.participantId, null, 200);
  expect(await balanceLines(request, trip)).toEqual([
    { fromName: "Alex", toName: "Trip creator", amount: 300 },
  ]);

  await renameOk(request, trip, CREATOR, asCreator(trip), "Amira");

  expect(namesOn(await readExpense(request, trip, id))).toEqual({
    payerName: "Amira",
    shares: [
      { name: "Alex", amount: 500 },
      { name: "Amira", amount: 500 },
    ],
  });
  expect(await balanceLines(request, trip)).toEqual([
    { fromName: "Alex", toName: "Amira", amount: 300 },
  ]);

  await settle(request, trip, alex.participantId, null, 300);
  expect(await balanceLines(request, trip)).toEqual([]);
});

test("E2E-12: a new expense stores the creator's name, or Trip creator when unnamed", async ({
  request,
}) => {
  const named = await createTrip(request, T);
  await join(request, named, "Ben");
  const unnamed = await createTrip(request);

  const db = await localDatabase();
  try {
    for (const [trip, name] of [
      [named, "Amira"],
      [unnamed, "Trip creator"],
    ] as const) {
      const reply = await record(request, trip, 1000, null, [
        { participantId: null, amount: 1000 },
      ]);
      expect(namesOn(reply)).toEqual({ payerName: name, shares: [{ name, amount: 1000 }] });

      const stored = await db.expense.findUniqueOrThrow({
        where: { id: reply.id },
        include: { shares: true },
      });
      expect(stored.payerName).toBe(name);
      expect(stored.shares.map((share) => share.name)).toEqual([name]);
    }
  } finally {
    await db.$disconnect();
  }
});

test("E2E-13: a member who left shows by their last name", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  const { id } = await record(request, trip, 1000, ben.participantId, [
    { participantId: null, amount: 500 },
    { participantId: ben.participantId, amount: 500 },
  ]);
  await renameOk(request, trip, ben.participantId, asMember(ben), "Benji");
  await removeMember(request, trip, ben);

  expect(namesOn(await readExpense(request, trip, id))).toEqual({
    payerName: "Benji",
    shares: [
      { name: "Amira", amount: 500 },
      { name: "Benji", amount: 500 },
    ],
  });
  expect(await balanceLines(request, trip)).toEqual([
    { fromName: "Amira", toName: "Benji", amount: 500 },
  ]);
});

test("E2E-14: a rename does not change who owes whom", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ann = await join(request, trip, "Ann");
  const bob = await join(request, trip, "Bob");
  const cat = await join(request, trip, "Cat");
  const dan = await join(request, trip, "Dan");
  await record(request, trip, 100, ann.participantId, [
    { participantId: cat.participantId, amount: 100 },
  ]);
  await record(request, trip, 100, bob.participantId, [
    { participantId: dan.participantId, amount: 100 },
  ]);

  await renameOk(request, trip, ann.participantId, asMember(ann), "Zed");

  expect(await balanceLines(request, trip)).toEqual([
    { fromName: "Cat", toName: "Zed", amount: 100 },
    { fromName: "Dan", toName: "Bob", amount: 100 },
  ]);
});

test("E2E-15: someone only on a settlement is still named in balances", async ({ request }) => {
  const trip = await createTrip(request, T);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const { id } = await record(request, trip, 1000, ana.participantId, [
    { participantId: ben.participantId, amount: 1000 },
  ]);
  await settle(request, trip, ben.participantId, ana.participantId, 1000);
  const changed = await changeSplit(request, trip, id, ana.participantId, [
    { participantId: ana.participantId, amount: 1000 },
  ]);
  expect(changed.status()).toBe(200);

  expect(await balanceLines(request, trip)).toEqual([
    { fromName: "Ana", toName: "Ben", amount: 1000 },
  ]);
});

test("E2E-16: the creator's record cannot be a payer or a share", async ({ request }) => {
  const trip = await createTrip(request, T);
  const db = await localDatabase();
  try {
    const [recordId] = await creatorRecordIds(db, trip.id);
    expect(recordId).toBeDefined();

    const refused = [
      newExpense(1000, recordId, [{ participantId: null, amount: 1000 }]),
      newExpense(1000, null, [{ participantId: recordId, amount: 1000 }]),
      newExpense(1000, CREATOR, [{ participantId: null, amount: 1000 }]),
    ];
    for (const data of refused) {
      const response = await postExpense(request, trip, data);
      expect(response.status(), JSON.stringify(data)).toBe(400);
      expect(await response.json()).toEqual({ error: "Invalid expense data." });
    }
    expect(await db.expense.count({ where: { tripId: trip.id } })).toBe(0);

    const { id } = await record(request, trip, 1000, null, [
      { participantId: null, amount: 1000 },
    ]);
    const stored = () =>
      db.expense.findUniqueOrThrow({
        where: { id },
        include: { shares: { orderBy: { id: "asc" } } },
      });
    const before = await stored();

    const changes: [string | null, Share[]][] = [
      [recordId, [{ participantId: null, amount: 1000 }]],
      [null, [{ participantId: recordId, amount: 1000 }]],
    ];
    for (const [payer, shares] of changes) {
      const response = await changeSplit(request, trip, id, payer, shares);
      expect(response.status(), JSON.stringify({ payer, shares })).toBe(409);
      expect(((await response.json()) as { code: string }).code).toBe("members-changed");
      expect(await stored()).toEqual(before);
    }
  } finally {
    await db.$disconnect();
  }
});
