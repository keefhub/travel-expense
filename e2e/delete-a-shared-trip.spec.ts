import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  J,
  STORAGE_KEYS,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  handOver,
  join,
  joinedEntry,
  linkOf,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const CREATOR = "__creator__";

const SGD_BY_ANA: TripData & { creatorName: string } = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
  creatorName: "Ana",
};

/** A person and an amount; no member means the creator. */
type Entry = [Participant | null, number];

const entries = (list: Entry[]) =>
  list.map(([member, amount]) => ({ participantId: member?.participantId ?? null, amount }));

async function spend(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  amount: number,
  currency: string,
  payers: Entry[],
  shares: Entry[]
): Promise<void> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount,
      currency,
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Bugis",
      payers: entries(payers),
      shares: entries(shares),
    },
  });
  expect(response.status()).toBe(201);
}

async function saveRate(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  currency: string,
  rate: number
): Promise<void> {
  const response = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency, rate },
  });
  expect(response.status()).toBe(200);
}

/** A payment to the creator, recorded by the creator. Returns its id. */
async function pay(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  from: Participant,
  amount: number
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: { fromId: from.participantId, toId: null, amount },
  });
  expect(response.status()).toBe(200);
  const { settlements } = (await response.json()) as {
    settlements: { id: string; amount: number; undoneAt?: string }[];
  };
  const recorded = settlements.find((s) => s.amount === amount && s.undoneAt === undefined);
  expect(recorded, `payment of ${amount}`).toBeDefined();
  return recorded!.id;
}

async function undo(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  settlementId: string
): Promise<void> {
  const response = await request.post(
    `/api/trips/${trip.id}/settlements/${settlementId}/undo`,
    { headers: asCreator(trip) }
  );
  expect(response.status()).toBe(200);
}

// The status and body of a reply. A body that is not JSON is kept as text, so a
// missing route shows up in the diff instead of as a parse error.
async function reply(response: APIResponse): Promise<{ status: number; body: unknown }> {
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

const readUnsettled = async (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string> = asCreator(trip)
) => reply(await request.get(`/api/trips/${trip.id}/unsettled`, { headers }));

const deleteTrip = async (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string>
) => reply(await request.delete(`/api/trips/${trip.id}`, { headers }));

/** A line from a member to someone; no member means Ana, the creator. */
const line = (
  from: [Participant | null, string],
  to: [Participant | null, string],
  amount: number
) => ({
  fromId: from[0]?.participantId ?? CREATOR,
  fromName: from[1],
  toId: to[0]?.participantId ?? CREATOR,
  toName: to[1],
  amount,
});

test("E2E-03 [guard]: deleting a trip leaves no row of it and no other trip changed", async ({
  request,
}) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await spend(request, trip, 60, "SGD", [[null, 40], [ben, 20]], [[ben, 30], [chen, 30]]);
  await spend(request, trip, 1000, "JPY", [[null, 1000]], [[ben, 1000]]);
  await saveRate(request, trip, "JPY", 0.009);
  await pay(request, trip, chen, 5);
  await undo(request, trip, await pay(request, trip, chen, 4));
  await removeMember(request, trip, chen);

  const other = await createTrip(request);
  await addExpense(request, other);

  const database = await localDatabase();
  try {
    const where = { tripId: trip.id };
    const expenseIds = (await database.expense.findMany({ where, select: { id: true } })).map(
      (expense) => expense.id
    );
    const rows = async () => {
      const ofExpenses = { expenseId: { in: expenseIds } };
      return {
        participants: await database.participant.count({ where }),
        formerMembers: await database.formerMember.count({ where }),
        expenses: await database.expense.count({ where }),
        exchangeRates: await database.exchangeRate.count({ where }),
        settlements: await database.settlement.count({ where }),
        shares: await database.expenseShare.count({ where: ofExpenses }),
        payers: await database.expensePayer.count({ where: ofExpenses }),
      };
    };
    const otherExpenses = () =>
      database.expense.findMany({
        where: { tripId: other.id },
        include: { shares: true, payers: true },
      });

    const before = await rows();
    for (const [table, count] of Object.entries(before)) {
      expect(count, `${table} before the delete`).toBeGreaterThan(0);
    }
    const otherBefore = await otherExpenses();
    expect(otherBefore).toHaveLength(1);

    expect((await deleteTrip(request, trip, asCreator(trip))).status).toBe(200);

    expect(await rows()).toEqual({
      participants: 0,
      formerMembers: 0,
      expenses: 0,
      exchangeRates: 0,
      settlements: 0,
      shares: 0,
      payers: 0,
    });
    expect(await reply(await request.get(`/api/join/${trip.shareToken}`))).toMatchObject({
      status: 404,
      body: { code: "link-invalid" },
    });
    expect(await otherExpenses()).toEqual(otherBefore);
  } finally {
    await database.$disconnect();
  }
});

test("E2E-06: the warning groups what is unsettled by trip currency and missing rate", async ({
  request,
}) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await spend(request, trip, 30, "SGD", [[null, 30]], [[ben, 30]]);
  await spend(request, trip, 10, "USD", [[null, 10]], [[chen, 10]]);
  await saveRate(request, trip, "USD", 1.5);
  await pay(request, trip, chen, 2.5);
  await spend(request, trip, 1000, "JPY", [[ben, 1000]], [[null, 1000]]);
  await spend(request, trip, 5000, "KRW", [[chen, 5000]], [[null, 5000]]);

  const ana: [null, string] = [null, "Ana"];
  expect(await readUnsettled(request, trip)).toEqual({
    status: 200,
    body: {
      missingCurrencies: ["JPY", "KRW"],
      totals: [
        {
          currency: "SGD",
          lines: [line([ben, "Ben"], ana, 30), line([chen, "Chen"], ana, 12.5)],
        },
        { currency: "JPY", lines: [line(ana, [ben, "Ben"], 1000)] },
        { currency: "KRW", lines: [line(ana, [chen, "Chen"], 5000)] },
      ],
    },
  });
});

test("E2E-07: the warning names balances after payments, an undo and a removal", async ({
  request,
}) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  await spend(request, trip, 20, "SGD", [[null, 20]], [[ben, 20]]);
  const payment = await pay(request, trip, ben, 20);

  expect(await readUnsettled(request, trip)).toEqual({
    status: 200,
    body: { missingCurrencies: [], totals: [] },
  });

  const owed = {
    status: 200,
    body: {
      missingCurrencies: [],
      totals: [{ currency: "SGD", lines: [line([ben, "Ben"], [null, "Ana"], 20)] }],
    },
  };
  await undo(request, trip, payment);
  expect(await readUnsettled(request, trip), "after the undo").toEqual(owed);
  await removeMember(request, trip, ben);
  expect(await readUnsettled(request, trip), "after the removal").toEqual(owed);
});

test("E2E-11: someone who is not the owner can neither read what is unsettled nor delete", async ({
  request,
}) => {
  const trip = await createTrip(request, J);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  const other = await createTrip(request);

  const both = async (headers: Record<string, string>) => ({
    delete: await deleteTrip(request, trip, headers),
    unsettled: await readUnsettled(request, trip, headers),
  });
  const refused = (code: string, error: string) => {
    const answer = { status: 403, body: { error, code } };
    return { delete: answer, unsettled: answer };
  };
  const notAMember = refused("not-a-member", "Not authorized.");
  const ownerOnly = refused("owner-only", "Only the trip owner can do this.");

  const noToken = await both({});
  const otherCreator = await both(asCreator(other));
  const member = await both(asMember(chen));
  await handOver(request, trip, ben);
  const formerOwner = await both(asCreator(trip));

  const replies = { noToken, otherCreator, member, formerOwner };
  expect(replies).toEqual({
    noToken: notAMember,
    otherCreator: notAMember,
    member: ownerOnly,
    formerOwner: ownerOnly,
  });
  expect(JSON.stringify(replies)).not.toContain("Japan");
  const stays = await request.get(`/api/trips/${trip.id}`, { headers: asMember(ben) });
  expect(stays.status()).toBe(200);

  expect(await deleteTrip(request, trip, asMember(ben))).toEqual({
    status: 200,
    body: { ok: true },
  });
  expect(await readUnsettled(request, trip, asMember(ben))).toEqual({
    status: 404,
    body: { error: "Trip not found.", code: "trip-gone" },
  });
});

// A new browser holding these entries, opened on the trip's page.
async function openDevice(
  browser: Browser,
  trip: CreatedSharedTrip,
  data: Parameters<typeof seedDevice>[1]
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await seedDevice(page, data);
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "This trip is no longer available."
  );
  return page;
}

const storedValue = (page: Page, key: keyof typeof STORAGE_KEYS): Promise<unknown> =>
  page.evaluate(
    (name) => JSON.parse(window.localStorage.getItem(name) ?? "null") as unknown,
    STORAGE_KEYS[key]
  );

test("E2E-02: a device told that the trip is gone forgets every access to it", async ({
  browser,
  request,
}) => {
  const founded: TripData & { creatorName: string } = { ...J, creatorName: "Ben" };
  const trip = await createTrip(request, founded);
  const ana = await join(request, trip, "Ana");
  const chen = await join(request, trip, "Chen");
  await handOver(request, trip, ana);
  const other = await createTrip(request);
  const chenOther = await join(request, other, "Chen");
  expect((await deleteTrip(request, trip, asMember(ana))).status).toBe(200);

  const ben = await openDevice(browser, trip, {
    createdTrips: [createdEntry(trip), createdEntry(other)],
    sharedTripLink: linkOf(trip),
  });
  expect(await storedValue(ben, "createdTrips"), "Ben's created trips").toEqual([
    createdEntry(other),
  ]);
  expect(await storedValue(ben, "sharedTripLink"), "Ben's old link").toBeNull();

  const member = await openDevice(browser, trip, {
    joinedTrips: [joinedEntry(trip, chen, "Chen"), joinedEntry(other, chenOther, "Chen")],
  });
  expect(await storedValue(member, "joinedTrips"), "Chen's joined trips").toEqual([
    joinedEntry(other, chenOther, "Chen"),
  ]);

  const third = await openDevice(browser, trip, {
    createdTrips: [createdEntry(trip)],
    sharedTripLink: linkOf(other),
  });
  expect(await storedValue(third, "sharedTripLink"), "the third device's old link").toEqual(
    linkOf(other)
  );
  expect(await storedValue(third, "createdTrips"), "the third device's created trips").toEqual([]);
});
