import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  asCreator,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

// Trip S: SGD. Trip Y: the same dates in JPY.
const S: TripData = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-03-01",
  endDate: "2026-03-10",
};

const Y: TripData = { ...S, destinationCountry: "Japan", currency: "JPY" };

/** A person and an amount; no member means the creator. */
type Entry = [Participant | null, number];

const entries = (list: Entry[]) =>
  list.map(([member, amount]) => ({
    participantId: member?.participantId ?? null,
    amount,
  }));

/** `Food` on 2026-03-01, sent with the payers and the shares. */
function postExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  amount: number,
  currency: string,
  payers: { participantId: string | null; amount: number }[],
  shares: Entry[]
) {
  return request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount,
      currency,
      category: "Food",
      date: "2026-03-01",
      paymentMethod: "Cash",
      location: "Bugis",
      payers,
      shares: entries(shares),
    },
  });
}

async function makeExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  amount: number,
  currency: string,
  payers: Entry[],
  shares: Entry[]
): Promise<string> {
  const response = await postExpense(request, trip, amount, currency, entries(payers), shares);
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

interface StoredExpense {
  amount: number;
  currency: string;
  category: string;
  version: number;
  payerName: string;
  payers: { participantId: string | null; name: string; amount: number }[];
}

/** The expense as the API reports it. */
async function readExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  id: string
): Promise<StoredExpense> {
  const response = await request.get(`/api/trips/${trip.id}/expenses/${id}`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { expense: StoredExpense }).expense;
}

/** Who paid what, as reported. */
const paidOf = (expense: StoredExpense) =>
  expense.payers.map(({ participantId, amount }) => ({ participantId, amount }));

function patchExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  id: string,
  data: Record<string, unknown>
) {
  return request.patch(`/api/trips/${trip.id}/expenses/${id}`, {
    headers: asCreator(trip),
    data,
  });
}

async function expectRefused(
  response: Awaited<ReturnType<typeof patchExpense>>,
  code: string
): Promise<void> {
  expect(response.status()).toBe(409);
  expect(((await response.json()) as { code: string }).code).toBe(code);
}

async function setRate(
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

/** An expense the creator paid, written to the database with no payer rows. */
async function writeOldExpense(
  trip: CreatedSharedTrip,
  currency: string,
  amount: number,
  shares: [Participant | null, string, number][]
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
    return expense.id;
  } finally {
    await database.$disconnect();
  }
}

/** Trip S with E2E-10's stored expense and payment, and Alex's device. */
async function oldExpense(page: Page, request: APIRequestContext) {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const id = await writeOldExpense(trip, "SGD", 30, [
    [null, "Trip creator", 15],
    [alex, "Alex", 15],
  ]);
  const database = await localDatabase();
  try {
    await database.settlement.create({
      data: { tripId: trip.id, fromId: alex.participantId, toId: null, amount: 5 },
      select: { id: true },
    });
  } finally {
    await database.$disconnect();
  }
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, alex, "Alex", S)] });
  return { trip, id };
}

const balanceLines = (page: Page) => page.getByRole("listitem").filter({ hasText: /\bowes\b/ });

/** Opens the balances and expects exactly these lines, in any order. */
async function expectBalances(
  page: Page,
  trip: CreatedSharedTrip,
  lines: string[]
): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/balances`);
  for (const line of lines) {
    const pattern = new RegExp(`${line.replace(/\./g, "\\.")}(?![\\d.])`);
    await expect(balanceLines(page).filter({ hasText: pattern })).toHaveCount(1);
  }
  await expect(balanceLines(page)).toHaveCount(lines.length);
}

const expenseItems = (page: Page) => page.getByRole("listitem").filter({ hasText: "Paid by" });

/** A row of the details screen: the label or name, then the value. */
const detailRow = (page: Page, label: string, value: string) =>
  page
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${label}\\s*${value.replace(/\./g, "\\.")}$`) });

test("E2E-01: several people pay in another currency", async ({ page, request }) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  await setRate(request, trip, "MYR", 0.3);
  const id = await makeExpense(
    request,
    trip,
    100,
    "MYR",
    [[alex, 60], [ben, 40]],
    [[alex, 50], [ben, 50]]
  );
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, alex, "Alex", S)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/${id}`);
  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  await expect(page.getByText("Paid by", { exact: true })).toBeVisible();
  await expect(detailRow(page, "Alex", "MYR 60.00")).toHaveCount(1);
  await expect(detailRow(page, "Ben", "MYR 40.00")).toHaveCount(1);
  await expect(page.getByRole("listitem").filter({ hasText: /^Payer/ })).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(expenseItems(page)).toHaveCount(1);
  await expect(expenseItems(page)).toContainText("Paid by Alex, Ben");

  await expectBalances(page, trip, ["Ben owes Alex SGD 3.00"]);
});

test("E2E-02: the server refuses payers that do not add up", async ({ request }) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const yen = await createTrip(request, Y);
  const yenAlex = await join(request, yen, "Alex");
  const yenBen = await join(request, yen, "Ben");

  const cases: Record<string, { participantId: string | null; amount: number }[]> = {
    "short of the total": entries([[alex, 60], [ben, 20]]),
    "a zero amount": entries([[alex, 90], [ben, 0]]),
    "a negative amount": entries([[alex, 100], [ben, -10]]),
    "no payers": [],
    "one person twice": entries([[alex, 45], [alex, 45]]),
    "three decimals adding up": entries([[alex, 60.004], [ben, 29.996]]),
    "three decimals": entries([[alex, 60.001], [ben, 30]]),
    "someone not on the trip": [{ participantId: "nobody", amount: 90 }],
  };
  for (const [name, payers] of Object.entries(cases)) {
    const response = await postExpense(request, trip, 90, "SGD", payers, [[null, 90]]);
    expect(response.status(), name).toBe(400);
    expect(await response.json(), name).toEqual({ error: "Invalid expense data." });
  }

  const response = await postExpense(
    request,
    yen,
    1000,
    "JPY",
    entries([[yenAlex, 500.5], [yenBen, 499.5]]),
    [[null, 1000]]
  );
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ error: "JPY amounts are whole numbers." });

  for (const stored of [trip, yen]) {
    const list = await request.get(`/api/trips/${stored.id}/expenses`, {
      headers: asCreator(stored),
    });
    expect(list.status()).toBe(200);
    expect(((await list.json()) as { expenses: unknown[] }).expenses).toEqual([]);
  }
});

test("E2E-03: a change sent twice is saved once and an old page is told", async ({
  request,
}) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const cara = await join(request, trip, "Cara");
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 60], [ben, 30]], [[cara, 90]]);
  const before = await readExpense(request, trip, id);

  await expectRefused(
    await patchExpense(request, trip, id, { category: "Transport" }),
    "expense-changed"
  );
  expect(await readExpense(request, trip, id)).toEqual(before);

  const change = { payers: entries([[alex, 50], [ben, 40]]), version: 0 };
  for (let sent = 0; sent < 2; sent += 1) {
    const response = await patchExpense(request, trip, id, change);
    expect(response.status()).toBe(200);
    expect(((await response.json()) as { expense: StoredExpense }).expense.version).toBe(1);
  }

  await expectRefused(
    await patchExpense(request, trip, id, {
      payers: entries([[alex, 40], [ben, 50]]),
      version: 0,
    }),
    "expense-changed"
  );
  expect(paidOf(await readExpense(request, trip, id))).toEqual(entries([[alex, 50], [ben, 40]]));
});

test("E2E-04: converted credits add up to what the shares owe", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  await setRate(request, trip, "USD", 150);
  await makeExpense(
    request,
    trip,
    10,
    "USD",
    [[alex, 3.33], [blair, 3.33], [null, 3.34]],
    [[null, 10]]
  );
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await expectBalances(page, trip, [
    "Trip creator owes Alex JPY 500",
    "Trip creator owes Blair JPY 500",
  ]);
});

test("E2E-05: a payer who left keeps their converted credit", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  await setRate(request, trip, "USD", 150);
  await makeExpense(
    request,
    trip,
    10,
    "USD",
    [[blair, 3.33], [null, 3.34], [alex, 3.33]],
    [[null, 10]]
  );
  await removeMember(request, trip, alex);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await expectBalances(page, trip, [
    "Trip creator owes Alex JPY 500",
    "Trip creator owes Blair JPY 500",
  ]);
});

test("E2E-06: credits stand when every payer has left", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const cara = await join(request, trip, "Cara");
  await setRate(request, trip, "USD", 150);
  await makeExpense(
    request,
    trip,
    10,
    "USD",
    [[alex, 3.33], [ben, 3.33], [cara, 3.34]],
    [[null, 10]]
  );
  for (const member of [alex, ben, cara]) await removeMember(request, trip, member);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await expectBalances(page, trip, [
    "Trip creator owes Alex JPY 500",
    "Trip creator owes Ben JPY 500",
    "Trip creator owes Cara JPY 500",
  ]);
});

test("E2E-07: the server keeps a departed payment", async ({ request }) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const cara = await join(request, trip, "Cara");
  await setRate(request, trip, "MYR", 0.3);
  const first = await makeExpense(
    request,
    trip,
    90,
    "SGD",
    [[alex, 60], [ben, 30]],
    [[cara, 90]]
  );
  await removeMember(request, trip, alex);
  const second = await makeExpense(request, trip, 20, "SGD", [[null, 20]], [[null, 20]]);
  const firstBefore = await readExpense(request, trip, first);
  const secondBefore = await readExpense(request, trip, second);

  const refused: [string, Record<string, unknown>][] = [
    [first, { payers: entries([[ben, 90]]) }],
    [first, { payers: entries([[alex, 50], [ben, 40]]) }],
    [first, { payers: entries([[alex, 60], [ben, 30]]), currency: "MYR" }],
    [first, { amount: 50, payers: entries([[alex, 50]]), shares: entries([[cara, 50]]) }],
    [second, { payers: entries([[alex, 10], [ben, 10]]) }],
  ];
  for (const [id, data] of refused) {
    await expectRefused(await patchExpense(request, trip, id, data), "members-changed");
  }
  expect(await readExpense(request, trip, first)).toEqual(firstBefore);
  expect(await readExpense(request, trip, second)).toEqual(secondBefore);

  const saved = await patchExpense(request, trip, first, {
    amount: 100,
    payers: entries([[alex, 60], [cara, 40]]),
    shares: entries([[cara, 100]]),
  });
  expect(saved.status()).toBe(200);
  expect(paidOf(await readExpense(request, trip, first))).toEqual(
    entries([[alex, 60], [cara, 40]])
  );
});

test("E2E-08: payers changed after a settlement move the balance", async ({ page, request }) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const cara = await join(request, trip, "Cara");
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 90]], [[cara, 90]]);
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: { fromId: cara.participantId, toId: alex.participantId, amount: 90 },
  });
  expect(settled.status()).toBe(200);

  const changed = await patchExpense(request, trip, id, {
    payers: entries([[alex, 50], [ben, 40]]),
  });
  expect(changed.status()).toBe(200);
  await seedDevice(page, { createdTrips: [createdEntry(trip, S)] });

  await expectBalances(page, trip, ["Alex owes Ben SGD 40.00"]);
});

test("E2E-09: a change of payers alone keeps the calculation rule", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  await setRate(request, trip, "USD", 150);
  const id = await writeOldExpense(trip, "USD", 10, [
    [null, "Trip creator", 3.34],
    [alex, "Alex", 3.33],
    [blair, "Blair", 3.33],
  ]);

  const changed = await patchExpense(request, trip, id, {
    payers: entries([[null, 5], [alex, 5]]),
  });
  expect(changed.status()).toBe(200);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await expectBalances(page, trip, [
    "Blair owes Alex JPY 250.50",
    "Blair owes Trip creator JPY 249",
  ]);

  const database = await localDatabase();
  try {
    const stored = await database.expense.findUniqueOrThrow({ where: { id } });
    expect(stored.wholeUnits).toBe(false);
  } finally {
    await database.$disconnect();
  }
});

test("E2E-10 [guard]: an expense with no payer rows reads the same", async ({
  page,
  request,
}) => {
  const { trip, id } = await oldExpense(page, request);

  await page.goto(`/trips/${trip.shareToken}/expenses/${id}`);
  await expect(detailRow(page, "Payer", "Trip creator")).toHaveCount(1);
  await expect(page.getByText("Paid by", { exact: true })).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(expenseItems(page)).toHaveCount(1);
  await expect(expenseItems(page)).toContainText("Paid by Trip creator");

  await expectBalances(page, trip, ["Alex owes Trip creator SGD 10.00"]);
});

test("E2E-11: an old expense is reported with one payer", async ({ page, request }) => {
  const { trip, id } = await oldExpense(page, request);

  const expense = await readExpense(request, trip, id);

  expect(expense.payers).toEqual([{ participantId: null, name: "Trip creator", amount: 30 }]);
  expect(expense.payerName).toBe("Trip creator");
});
