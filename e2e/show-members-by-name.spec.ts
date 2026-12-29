import { readFileSync } from "node:fs";
import path from "node:path";
import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "@playwright/test";
import type { PrismaClient } from "@prisma/client";
import { localDatabase } from "./support/database";
import {
  J,
  STORAGE_KEYS,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  fillTripSetup,
  join,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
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

// The participants screen.

const CHANGE_FAILED =
  "Your name could not be changed. Could not reach the server. Check your connection and try again.";

function summaryOf(trip: CreatedSharedTrip) {
  const { destinationCountry, currency, startDate, endDate } = J;
  return { id: trip.id, destinationCountry, currency, startDate, endDate };
}

function creatorDevice(page: Page, trip: CreatedSharedTrip) {
  const { id: tripId, shareToken, creatorToken } = trip;
  return seedDevice(page, {
    createdTrips: [{ tripId, shareToken, creatorToken, trip: summaryOf(trip) }],
  });
}

function memberDevice(page: Page, trip: CreatedSharedTrip, member: Participant, name: string) {
  return seedDevice(page, {
    joinedTrips: [
      {
        tripId: trip.id,
        shareToken: trip.shareToken,
        ...member,
        participantName: name,
        trip: summaryOf(trip),
      },
    ],
  });
}

function storedJoined(page: Page): Promise<{ participantName: string }[]> {
  return page.evaluate(
    (key) =>
      JSON.parse(window.localStorage.getItem(key) ?? "[]") as { participantName: string }[],
    STORAGE_KEYS.joinedTrips
  );
}

const storedNames = async (page: Page) =>
  (await storedJoined(page)).map((entry) => entry.participantName);

const rows = (page: Page) => page.getByRole("main").getByRole("listitem");
const rowOf = (page: Page, name: string) => rows(page).filter({ hasText: name });
const changeName = (page: Page) => page.getByRole("button", { name: "Change name" });
const nameField = (page: Page) => page.getByLabel("Your name");
const saveName = (page: Page) => page.getByRole("button", { name: "Save name" });

async function openParticipants(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/participants`);
  await expect(page.getByRole("heading", { name: "Participants" })).toBeVisible();
}

/** The payer and, per share of 500, the name shown on the expense page. */
async function expectExpenseNames(
  page: Page,
  trip: CreatedSharedTrip,
  expenseId: string,
  payer: string,
  shareNames: string[]
): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await expect(rows(page).filter({ hasText: /^Payer/ })).toHaveText(`Payer${payer}`);
  for (const name of shareNames) {
    await expect(rows(page).filter({ hasText: new RegExp(`^${name}500\\.00$`) })).toHaveCount(1);
  }
}

async function expectOneBalance(
  page: Page,
  trip: CreatedSharedTrip,
  owes: string,
  amount: string
): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(owes);
  await expect(rows(page)).toContainText(amount);
}

const isPatch = (method: string) => method === "PATCH";

test("E2E-17: a member changes their name and sees it everywhere", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  const { id } = await record(request, trip, 1000, ben.participantId, [
    { participantId: null, amount: 500 },
    { participantId: ben.participantId, amount: 500 },
  ]);
  await memberDevice(page, trip, ben, "Ben");

  await openParticipants(page, trip);
  await expect(changeName(page)).toHaveCount(1);
  await expect(rowOf(page, "Ben").getByRole("button", { name: "Change name" })).toBeVisible();
  await changeName(page).click();
  await expect(nameField(page)).toHaveValue("Ben");
  await expect(nameField(page)).toBeFocused();

  await nameField(page).clear();
  await nameField(page).fill("  Benji  ");
  await saveName(page).click();

  await expect(rowOf(page, "Benji")).toHaveCount(1);
  await expect(nameField(page)).toHaveCount(0);
  await expect(changeName(page)).toBeFocused();

  await expectExpenseNames(page, trip, id, "Benji", ["Amira", "Benji"]);
  await expectOneBalance(page, trip, "Amira owes Benji", "JPY 500.00");
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByText("Joined as Benji.")).toBeVisible();
  expect(await storedNames(page)).toEqual(["Benji"]);

  const creatorContext = await browser.newContext();
  try {
    const creatorPage = await creatorContext.newPage();
    await creatorDevice(creatorPage, trip);
    await openParticipants(creatorPage, trip);
    await expect(rowOf(creatorPage, "Benji")).toHaveCount(1);
  } finally {
    await creatorContext.close();
  }
});

test("E2E-19: a blank name is not sent", async ({ page, request }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  await memberDevice(page, trip, ben, "Ben");
  const patches: string[] = [];
  page.on("request", (sent) => {
    if (isPatch(sent.method())) patches.push(sent.url());
  });

  await openParticipants(page, trip);
  await changeName(page).click();
  for (const blank of ["", "   "]) {
    await nameField(page).fill(blank);
    await saveName(page).click();
    await expect(page.getByText("Enter your name.")).toBeVisible();
    await expect(nameField(page)).toHaveValue(blank);
  }

  await expect(rowOf(page, "Ben").getByText("Ben", { exact: true })).toBeVisible();
  expect((await members(request, trip)).participants).toEqual([
    { id: ben.participantId, name: "Ben" },
  ]);
  expect(patches).toEqual([]);
});

test("E2E-20: a change that does not arrive keeps the form and can be sent again", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  await memberDevice(page, trip, ben, "Ben");
  let blocked = true;
  await page.route(`**/api/trips/${trip.id}/participants/*`, (route) =>
    blocked && isPatch(route.request().method()) ? route.abort() : route.continue()
  );

  await openParticipants(page, trip);
  await changeName(page).click();
  await nameField(page).fill("Benji");
  await saveName(page).click();

  await expect(page.getByRole("alert").filter({ hasText: CHANGE_FAILED })).toBeVisible();
  await expect(nameField(page)).toHaveValue("Benji");
  await expect(rowOf(page, "Ben").getByText("Ben", { exact: true })).toBeVisible();
  expect(await storedNames(page)).toEqual(["Ben"]);
  expect((await members(request, trip)).participants).toEqual([
    { id: ben.participantId, name: "Ben" },
  ]);

  blocked = false;
  await saveName(page).click();
  await expect(nameField(page)).toHaveCount(0);
  await expect(rowOf(page, "Benji").getByText("Benji", { exact: true })).toBeVisible();
});

test("E2E-21: a member removed while changing their name is told so", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  await memberDevice(page, trip, ben, "Ben");

  await openParticipants(page, trip);
  await changeName(page).click();
  await nameField(page).fill("Benji");
  await removeMember(request, trip, ben);

  const db = await localDatabase();
  try {
    const remembered = [{ participantId: ben.participantId, tripId: trip.id, name: "Ben" }];
    expect(await formerMemberRows(db, ben.participantId)).toEqual(remembered);

    await saveName(page).click();

    await expect(page.getByText("You have been removed from this trip.")).toBeVisible();
    await expect(page.getByRole("main").getByText(/\b(Amira|Ben|Benji)\b/)).toHaveCount(0);
    await expect.poll(() => storedJoined(page)).toEqual([]);
    expect(await formerMemberRows(db, ben.participantId)).toEqual(remembered);
  } finally {
    await db.$disconnect();
  }
});

test("E2E-22: only your own row offers a name change", async ({ page, request, browser }) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  await join(request, trip, "Chen");

  await creatorDevice(page, trip);
  await openParticipants(page, trip);
  await expect(rows(page)).toHaveCount(3);
  await expect(rowOf(page, "Amira").getByText("Trip creator", { exact: true })).toBeVisible();
  await expect(page.getByText("Trip creator")).toHaveCount(1);
  await expect(changeName(page)).toHaveCount(1);
  await expect(rowOf(page, "Amira").getByRole("button", { name: "Change name" })).toBeVisible();
  await expect(rowOf(page, "Amira").getByRole("button", { name: "Remove" })).toHaveCount(0);

  const memberContext = await browser.newContext();
  try {
    const memberPage = await memberContext.newPage();
    await memberDevice(memberPage, trip, ben, "Ben");
    await openParticipants(memberPage, trip);
    await expect(rows(memberPage)).toHaveCount(3);
    await expect(
      rowOf(memberPage, "Amira").getByText("Trip creator", { exact: true })
    ).toBeVisible();
    await expect(changeName(memberPage)).toHaveCount(1);
    await expect(
      rowOf(memberPage, "Ben").getByRole("button", { name: "Change name" })
    ).toBeVisible();
    await expect(rowOf(memberPage, "Amira").getByRole("button")).toHaveCount(0);
    await expect(rowOf(memberPage, "Chen").getByRole("button")).toHaveCount(0);
  } finally {
    await memberContext.close();
  }
});

test("E2E-23: the creator of an older trip takes a name", async ({ page, request }) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const { id } = await record(request, trip, 1000, null, [
    { participantId: null, amount: 500 },
    { participantId: alex.participantId, amount: 500 },
  ]);
  await settle(request, trip, alex.participantId, null, 200);
  await creatorDevice(page, trip);

  await openParticipants(page, trip);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByText("Trip creator")).toHaveCount(1);
  await rowOf(page, "Trip creator").getByRole("button", { name: "Change name" }).click();
  await expect(nameField(page)).toHaveValue("");
  await nameField(page).fill("Amira");
  await saveName(page).click();

  await expect(nameField(page)).toHaveCount(0);
  await expect(rowOf(page, "Amira").getByText("Trip creator", { exact: true })).toBeVisible();

  await expectExpenseNames(page, trip, id, "Amira", ["Alex", "Amira"]);
  await expectOneBalance(page, trip, "Alex owes Amira", "JPY 300.00");
  await expect(page.getByText("Trip creator")).toHaveCount(0);
});

test("E2E-24: a new creator is offered by name as payer and in the split", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T);
  await join(request, trip, "Ben");
  const expenseId = await addExpense(request, trip);
  await creatorDevice(page, trip);

  const expectPeople = async () => {
    await expect(page.getByLabel("Payer").getByRole("option")).toHaveText(["Amira", "Ben"]);
    await expect(page.getByRole("checkbox")).toHaveCount(2);
    await expect(page.getByRole("checkbox", { name: "Amira" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Ben" })).toBeVisible();
  };

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expectPeople();

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await page.getByRole("button", { name: "Edit split" }).click();
  await expectPeople();
});

test("E2E-25: a long name is changed by keyboard without the screen widening", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await join(request, trip, "Ben");
  await creatorDevice(page, trip);
  await page.setViewportSize({ width: 375, height: 760 });
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  const long = "W".repeat(50);

  await openParticipants(page, trip);
  await expect(rows(page)).toHaveCount(2);
  await changeName(page).press("Enter");
  await expect(nameField(page)).toBeFocused();
  await page.keyboard.type(long);
  await expect(nameField(page)).toHaveValue(long);
  expect(await width()).toBeLessThanOrEqual(375);
  await page.keyboard.press("Enter");

  await expect(nameField(page)).toHaveCount(0);
  await expect(page.getByRole("main").getByText(long, { exact: true })).toBeVisible();
  expect(await width()).toBeLessThanOrEqual(375);
});

test("E2E-26: the participants screen refreshes a member's saved name", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T);
  const ben = await join(request, trip, "Ben");
  await renameOk(request, trip, ben.participantId, asMember(ben), "Benji");
  await memberDevice(page, trip, ben, "Ben");

  await openParticipants(page, trip);

  await expect(rowOf(page, "Benji")).toHaveCount(1);
  await expect.poll(() => storedNames(page)).toEqual(["Benji"]);
});

test("E2E-27: a removal made while a name is being saved is kept", async ({ page, request }) => {
  const trip = await createTrip(request, T);
  await join(request, trip, "Chen");
  await creatorDevice(page, trip);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/trips/${trip.id}/participants/*`, async (route) => {
    if (isPatch(route.request().method())) await held;
    await route.continue();
  });

  await openParticipants(page, trip);
  await changeName(page).click();
  await nameField(page).fill("Amy");
  await saveName(page).click();
  await expect(saveName(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeDisabled();

  await rowOf(page, "Chen").getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(rowOf(page, "Chen")).toHaveCount(0);
  release();

  await expect(nameField(page)).toHaveCount(0);
  await expect(rowOf(page, "Amy")).toHaveCount(1);
  await expect(rowOf(page, "Chen")).toHaveCount(0);
});

// Trip setup.

const NAME_HINT = "Enter your name.";
const startTracking = (page: Page) => page.getByRole("button", { name: "Start tracking" });

/** Every POST that creates a shared trip, as sent by this page. */
function countCreates(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/trips") {
      sent.push(request.url());
    }
  });
  return sent;
}

async function expectSetupHolds(page: Page, name: string): Promise<void> {
  await expect(nameField(page)).toHaveValue(name);
  await expect(page.getByLabel("Destination country")).toHaveValue(J.destinationCountry);
  await expect(page.getByLabel("Start date")).toHaveValue(J.startDate);
  await expect(page.getByLabel("End date")).toHaveValue(J.endDate);
  await expect(page.getByLabel("Budget (optional)")).toHaveValue(String(J.budget));
}

test("E2E-28: a new creator is listed, pays and is split with by their name", async ({ page }) => {
  await page.goto("/");
  await fillTripSetup(page);
  await nameField(page).fill("Amira");
  await startTracking(page).click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  const tripPath = new URL(page.url()).pathname;

  await page.getByRole("main").getByRole("link", { name: "Manage participants" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).getByText("Amira", { exact: true })).toBeVisible();
  await expect(rows(page).getByText("Trip creator", { exact: true })).toBeVisible();

  await page.goto(`${tripPath}/expenses/new`);
  await expect(page.getByLabel("Payer").getByRole("option")).toHaveText(["Amira"]);
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: "Amira" })).toBeVisible();
});

test("E2E-29: a trip is not set up without a name", async ({ page, browser }) => {
  const attempt = async (device: Page, blank: string) => {
    const creates = countCreates(device);
    await device.goto("/");
    await fillTripSetup(device);
    await nameField(device).fill(blank);
    await startTracking(device).click();

    await expect(device.getByText(NAME_HINT)).toBeVisible();
    // The message belongs to the name field.
    await expect(nameField(device)).toHaveAccessibleDescription(NAME_HINT);
    await expect(startTracking(device)).toBeEnabled();
    expect(creates).toEqual([]);
    expect(
      await device.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEYS.createdTrips)
    ).toBeNull();
    await expect(device).toHaveURL("/");
    await expectSetupHolds(device, blank);
  };

  await attempt(page, "");

  const context = await browser.newContext();
  try {
    await attempt(await context.newPage(), "   ");
  } finally {
    await context.close();
  }
});

test("E2E-30: a second trip's name starts empty, stops at 50 and survives a failure", async ({
  page,
  request,
}) => {
  const first = await createTrip(request, T);
  await creatorDevice(page, first);
  await page.route("**/api/trips", (route) =>
    route.fulfill({ status: 500, json: { error: "x" } })
  );

  await page.goto("/trip/new");
  await expect(nameField(page)).toHaveValue("");
  // Typed, not filled: the field itself has to stop the input.
  await nameField(page).pressSequentially("a".repeat(60));
  await expect(nameField(page)).toHaveValue("a".repeat(50));

  // Not fillTripSetup, which would replace the typed name.
  await page.getByLabel("Destination country").selectOption(J.destinationCountry);
  await page.getByLabel("Start date").fill(J.startDate);
  await page.getByLabel("End date").fill(J.endDate);
  await page.getByLabel("Budget (optional)").fill(String(J.budget));
  const refused = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 500
  );
  await startTracking(page).click();
  await refused;

  // The screen's own alert: Next.js's route announcer has the same role.
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(startTracking(page)).toBeEnabled();
  await expectSetupHolds(page, "a".repeat(50));
});

test("E2E-31: the name is asked for with the trip fields and counts as unsaved input", async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.accept();
  });
  await page.goto("/");

  await startTracking(page).click();
  await expect(page.getByText("Enter a start date.")).toBeVisible();
  await expect(page.getByText(NAME_HINT)).toBeVisible();

  // A reload of the untouched form asks nothing; then only a name is typed.
  await page.reload();
  await expect(nameField(page)).toHaveValue("");
  expect(dialogs).toEqual([]);
  // A click first: the browser only warns on a page the user has touched.
  await nameField(page).click();
  await nameField(page).pressSequentially("Amira");
  await page.reload();

  await expect(nameField(page)).toHaveValue("");
  expect(dialogs).toEqual(["beforeunload"]);
});
