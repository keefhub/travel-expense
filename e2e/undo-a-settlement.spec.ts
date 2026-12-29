import { test, expect, type APIRequestContext } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  asCreator,
  asMember,
  createTrip,
  join,
  removeMember,
  type CreatedSharedTrip,
  type Participant,
} from "./support/sharedTrips";

// S: Singapore, SGD, ten days, unnamed creator.
const S = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
};
const CREATOR = "__creator__";
const NOT_YOURS = {
  error: "Only the two people involved or the trip creator can do this.",
  code: "not-your-settlement",
};
const NOT_FOUND = { error: "Settlement not found." };

type Headers = Record<string, string>;

interface Line {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

// The reply's history entry, as the spec's contract states it. Declared here so the
// specs typecheck before lib/types.ts has it.
interface SharedSettlement {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
  recordedAt: string;
  recordedByName?: string;
  undoneAt?: string;
  undoneByName?: string;
}

interface Balances {
  balances: { lines: Line[]; isComplete: boolean; missingCurrencies: string[] };
  tripCurrency: string;
  settlements: SharedSettlement[];
}

// D: Ana and Ben joined, an expense paid by Ana and owed by Ben.
interface Debt {
  trip: CreatedSharedTrip;
  ana: Participant;
  ben: Participant;
  expenseId: string;
}

function expenseOf(payer: Participant, debtor: Participant, amount: number) {
  return {
    amount,
    currency: S.currency,
    category: "Food",
    date: "2026-10-02",
    paymentMethod: "Cash",
    location: "Singapore",
    payerParticipantId: payer.participantId,
    shares: [{ participantId: debtor.participantId, amount }],
  };
}

async function addDebt(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  payer: Participant,
  debtor: Participant,
  amount: number
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: expenseOf(payer, debtor, amount),
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

async function createDebt(
  request: APIRequestContext,
  amount = 50,
  data: typeof S & { creatorName?: string } = S
): Promise<Debt> {
  const trip = await createTrip(request, data);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const expenseId = await addDebt(request, trip, ana, ben, amount);
  return { trip, ana, ben, expenseId };
}

// The line "Ben owes Ana N", as the balances list it.
const benOwesAna = (debt: Debt, amount: number, benName = "Ben"): Line => ({
  fromId: debt.ben.participantId,
  fromName: benName,
  toId: debt.ana.participantId,
  toName: "Ana",
  amount,
});

function payment(debt: Debt, amount: number, retryKey?: string) {
  return {
    fromId: debt.ben.participantId,
    toId: debt.ana.participantId,
    amount,
    ...(retryKey === undefined ? {} : { retryKey }),
  };
}

function settle(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Headers,
  data: object
) {
  return request.post(`/api/trips/${trip.id}/settlements`, { headers, data });
}

function undo(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  settlementId: string,
  headers: Headers
) {
  return request.post(`/api/trips/${trip.id}/settlements/${settlementId}/undo`, { headers });
}

async function ok(reply: ReturnType<typeof settle>): Promise<Balances> {
  const response = await reply;
  expect(response.status()).toBe(200);
  return (await response.json()) as Balances;
}

function read(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Headers = asCreator(trip)
): Promise<Balances> {
  return ok(request.get(`/api/trips/${trip.id}/balances`, { headers }));
}

/** Ben pays Ana, sent by Ben unless said. */
function pay(
  request: APIRequestContext,
  debt: Debt,
  amount: number,
  headers: Headers = asMember(debt.ben)
): Promise<Balances> {
  return ok(settle(request, debt.trip, headers, payment(debt, amount)));
}

function entry(data: Balances, amount: number): SharedSettlement {
  expect(data.settlements, "the reply lists the settlements").toBeDefined();
  const found = data.settlements.find((s) => s.amount === amount);
  expect(found, `the history entry of amount ${amount}`).toBeDefined();
  return found!;
}

test("E2E-01: one of the two people undoes a payment and the history keeps it", async ({
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  const paid = await pay(request, debt, 5);
  expect(paid.balances.lines).toEqual([benOwesAna(debt, 25)]);

  const undone = await ok(
    undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben))
  );

  expect(undone.balances.lines).toEqual([benOwesAna(debt, 45)]);
  expect(undone.settlements.map((s) => s.amount)).toEqual([5, 20]);
  expect(undone.settlements.map((s) => s.recordedByName)).toEqual(["Ben", "Ben"]);
  expect(entry(undone, 20).undoneByName).toBe("Ben");
  expect(entry(undone, 20).undoneAt).toEqual(expect.any(String));
  expect(entry(undone, 5)).not.toHaveProperty("undoneByName");
  expect(entry(undone, 5)).not.toHaveProperty("undoneAt");
  expect(await read(request, debt.trip, asMember(debt.ana))).toEqual(undone);
});

test("E2E-02: the two people and the trip creator may settle and undo", async ({ request }) => {
  for (const person of ["Ben", "Ana", "Cara"] as const) {
    const debt = await createDebt(request, 30, { ...S, creatorName: "Cara" });
    const headers = {
      Ben: asMember(debt.ben),
      Ana: asMember(debt.ana),
      Cara: asCreator(debt.trip),
    }[person];

    const paid = await pay(request, debt, 30, headers);
    expect(paid.balances.lines, person).toEqual([]);
    expect(entry(paid, 30).recordedByName).toBe(person);

    const undone = await ok(undo(request, debt.trip, entry(paid, 30).id, headers));
    expect(undone.balances.lines, person).toEqual([benOwesAna(debt, 30)]);
    expect(undone.settlements).toHaveLength(1);
    expect(entry(undone, 30).recordedByName).toBe(person);
    expect(entry(undone, 30).undoneByName).toBe(person);
  }
});

test("E2E-03: a third member may read but not settle or undo another pair's payment", async ({
  request,
}) => {
  const debt = await createDebt(request, 30);
  const dev = await join(request, debt.trip, "Dev");
  await pay(request, debt, 10);
  const before = await read(request, debt.trip);

  const seen = await read(request, debt.trip, asMember(dev));
  const ten = entry(seen, 10);

  for (const amount of [5, 500]) {
    const refused = await settle(request, debt.trip, asMember(dev), payment(debt, amount));
    expect(refused.status(), `pays ${amount}`).toBe(403);
    expect(await refused.json()).toEqual(NOT_YOURS);
  }
  const zero = await settle(request, debt.trip, asMember(dev), payment(debt, 0));
  expect(zero.status()).toBe(400);
  expect(await zero.json()).toEqual({ error: "Enter a valid amount greater than zero." });
  const undone = await undo(request, debt.trip, ten.id, asMember(dev));
  expect(undone.status()).toBe(403);
  expect(await undone.json()).toEqual(NOT_YOURS);
  expect(await read(request, debt.trip)).toEqual(before);

  await addDebt(request, debt.trip, debt.ana, dev, 8);
  const own = await ok(
    settle(request, debt.trip, asMember(dev), {
      fromId: dev.participantId,
      toId: debt.ana.participantId,
      amount: 8,
    })
  );
  expect(own.settlements[0].amount).toBe(8);
  expect(own.settlements[0].recordedByName).toBe("Dev");
});

test("E2E-04: a person who is not on the trip, and an unknown settlement, change nothing", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  const dev = await join(request, debt.trip, "Dev");
  await removeMember(request, debt.trip, dev);
  const other = await createDebt(request);
  const otherPaid = await pay(request, other, 20);
  const twenty = entry(paid, 20);
  const otherId = entry(otherPaid, 20).id;
  const before = await read(request, debt.trip);
  const otherBefore = await read(request, other.trip);

  const strangers = [
    await request.get(`/api/trips/${debt.trip.id}/balances`, { headers: asMember(dev) }),
    await undo(request, debt.trip, twenty.id, asMember(dev)),
    await undo(request, debt.trip, twenty.id, {}),
    await undo(request, debt.trip, twenty.id, asCreator(other.trip)),
  ];
  for (const reply of strangers) {
    expect(reply.status()).toBe(403);
    const body = (await reply.json()) as Record<string, unknown>;
    expect(body.code).toBe("not-a-member");
    expect(body).not.toHaveProperty("settlements");
  }

  for (const id of [otherId, "nope"]) {
    const reply = await undo(request, debt.trip, id, asCreator(debt.trip));
    expect(reply.status(), id).toBe(404);
    expect(await reply.json()).toEqual(NOT_FOUND);
  }

  expect(await read(request, debt.trip)).toEqual(before);
  expect(await read(request, other.trip)).toEqual(otherBefore);
});

test("E2E-05: an undo sent twice keeps who undid it first", async ({ request }) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  expect(paid.balances.lines).toEqual([benOwesAna(debt, 30)]);
  const { id } = entry(paid, 20);

  const replies = await Promise.all([
    ok(undo(request, debt.trip, id, asMember(debt.ana))),
    ok(undo(request, debt.trip, id, asMember(debt.ben))),
  ]);
  replies.push(await ok(undo(request, debt.trip, id, asCreator(debt.trip))));

  const first = entry(replies[0], 20);
  expect(["Ana", "Ben"]).toContain(first.undoneByName);
  expect(first.undoneAt).toEqual(expect.any(String));
  for (const reply of replies) {
    expect(reply.settlements).toHaveLength(1);
    expect(reply.settlements[0].undoneByName).toBe(first.undoneByName);
    expect(reply.settlements[0].undoneAt).toBe(first.undoneAt);
    expect(reply.balances.lines).toEqual([benOwesAna(debt, 50)]);
  }
});

test("E2E-06: an undone payment sent again with its retry key records nothing", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const send = (retryKey: string) =>
    ok(settle(request, debt.trip, asMember(debt.ben), payment(debt, 20, retryKey)));
  const paid = await send("k1");
  await ok(undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben)));

  const again = await send("k1");
  expect(again.settlements).toHaveLength(1);
  expect(again.settlements[0].undoneAt).toEqual(expect.any(String));
  expect(again.balances.lines).toEqual([benOwesAna(debt, 50)]);

  const fresh = await send("k2");
  expect(fresh.settlements).toHaveLength(2);
  expect(fresh.settlements[0]).not.toHaveProperty("undoneAt");
  expect(fresh.settlements[1].undoneAt).toEqual(expect.any(String));
  expect(fresh.balances.lines).toEqual([benOwesAna(debt, 30)]);
});

test("E2E-07: a settlement recorded before the history reads and undoes", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const db = await localDatabase();
  try {
    await db.settlement.create({
      data: {
        tripId: debt.trip.id,
        fromId: debt.ben.participantId,
        toId: debt.ana.participantId,
        amount: 20,
        createdAt: new Date("2026-01-05T12:00:00.000Z"),
      },
    });
  } finally {
    await db.$disconnect();
  }

  const before = await read(request, debt.trip);
  expect(before.balances.lines).toEqual([benOwesAna(debt, 30)]);
  const old = entry(before, 20);
  expect(old).toMatchObject({
    fromName: "Ben",
    toName: "Ana",
    recordedAt: "2026-01-05T12:00:00.000Z",
  });
  expect(old).not.toHaveProperty("recordedByName");
  expect(old).not.toHaveProperty("undoneAt");
  expect(old).not.toHaveProperty("undoneByName");

  const undone = await ok(undo(request, debt.trip, old.id, asMember(debt.ana)));
  expect(undone.balances.lines).toEqual([benOwesAna(debt, 50)]);
  expect(entry(undone, 20).undoneByName).toBe("Ana");
  expect(entry(undone, 20)).not.toHaveProperty("recordedByName");
});

test("E2E-08: the history names a renamed and removed person, and the unnamed creator", async ({
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  const renamed = await request.patch(
    `/api/trips/${debt.trip.id}/participants/${debt.ben.participantId}`,
    { headers: asMember(debt.ben), data: { name: "Benji" } }
  );
  expect(renamed.status()).toBe(200);
  await removeMember(request, debt.trip, debt.ben);

  const before = await read(request, debt.trip);
  const names = { fromName: "Benji", recordedByName: "Benji" };
  expect(entry(before, 20)).toMatchObject(names);

  const undone = await ok(
    undo(request, debt.trip, entry(before, 20).id, asCreator(debt.trip))
  );
  expect(entry(undone, 20)).toMatchObject({ ...names, undoneByName: "Trip creator" });
  expect(undone.balances.lines).toEqual([benOwesAna(debt, 50, "Benji")]);
});

test("E2E-09: undoing after the expense was lowered leaves what is now owed", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 50);
  const edited = await request.patch(
    `/api/trips/${debt.trip.id}/expenses/${debt.expenseId}`,
    { headers: asCreator(debt.trip), data: expenseOf(debt.ana, debt.ben, 10) }
  );
  expect(edited.status()).toBe(200);
  expect((await read(request, debt.trip)).balances.lines).toEqual([
    {
      fromId: debt.ana.participantId,
      fromName: "Ana",
      toId: debt.ben.participantId,
      toName: "Ben",
      amount: 40,
    },
  ]);

  const undone = await ok(
    undo(request, debt.trip, entry(paid, 50).id, asMember(debt.ben))
  );
  expect(undone.balances.lines).toEqual([benOwesAna(debt, 10)]);
});

test("E2E-10: an undone settlement still keeps the trip from moving under another currency", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  await ok(undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben)));
  const deleted = await request.delete(
    `/api/trips/${debt.trip.id}/expenses/${debt.expenseId}`,
    { headers: asCreator(debt.trip) }
  );
  expect(deleted.status()).toBe(200);

  const moved = await request.patch(`/api/trips/${debt.trip.id}`, {
    headers: asCreator(debt.trip),
    data: {
      destinationCountry: "Japan",
      startDate: S.startDate,
      endDate: S.endDate,
      fromCurrency: "SGD",
    },
  });
  expect(moved.status()).toBe(409);
  expect(((await moved.json()) as { code: string }).code).toBe("trip-currency-fixed");

  const after = await read(request, debt.trip);
  expect(after.tripCurrency).toBe("SGD");
  expect(after.balances.lines).toEqual([]);
  expect(after.settlements).toHaveLength(1);
  expect(entry(after, 20).undoneAt).toEqual(expect.any(String));
});
