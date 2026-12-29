import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  asCreator,
  asMember,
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
  shares: Entry[],
  evenSplit?: boolean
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
      evenSplit,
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

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });

const paidGroup = (page: Page) => page.getByRole("group", { name: "Amounts paid", exact: true });

const paidTick = (page: Page, name: string) =>
  paidGroup(page).getByRole("checkbox", { name, exact: true });

const paidBox = (page: Page, name: string) =>
  paidGroup(page).getByRole("textbox", { name: `${name} paid`, exact: true });

/** Ticks a person under "Amounts paid" and types their amount. */
async function pay(page: Page, name: string, amount: string): Promise<void> {
  await paidTick(page, name).check();
  await paidBox(page, name).fill(amount);
}

/** Fills the record screen's mandatory fields; who paid and the split keep their state. */
async function fillRecordForm(page: Page, amount: string): Promise<void> {
  await field(page, "Amount").fill(amount);
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2026-03-01");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Bugis");
}

/** Every expense POST this page sends. */
function countPosts(page: Page): string[] {
  const posts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && new URL(sent.url()).pathname.endsWith("/expenses")) {
      posts.push(sent.url());
    }
  });
  return posts;
}

/** Saves the record screen and returns the new expense's id from the details address. */
async function saveExpense(page: Page): Promise<string> {
  await button(page, "Save expense").click();
  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  return new URL(page.url()).pathname.split("/").pop() ?? "";
}

async function openEditor(page: Page, trip: CreatedSharedTrip, id: string): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/expenses/${id}`);
  await button(page, "Edit expense").click();
  await expect(button(page, "Save changes")).toBeVisible();
}

/** Saves and waits for the editor to close. */
async function saveChanges(page: Page): Promise<void> {
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);
}

/** A trip with Alex, Ben and Cara. */
async function threeMembers(request: APIRequestContext, data: TripData = S) {
  const trip = await createTrip(request, data);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const cara = await join(request, trip, "Cara");
  return { trip, alex, ben, cara };
}

/** The creator's device on the record screen. */
async function openRecordScreen(
  page: Page,
  trip: CreatedSharedTrip,
  data: TripData = S
): Promise<void> {
  await seedDevice(page, { createdTrips: [createdEntry(trip, data)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expect(page.getByRole("heading", { name: "Record an expense" })).toBeVisible();
}

test("E2E-12: two people pay for one bill", async ({ page, request }) => {
  const { trip, alex } = await threeMembers(request);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, alex, "Alex", S)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);

  await fillRecordForm(page, "90");
  // Only the split's boxes are on the form until several people paid.
  await page.getByRole("checkbox", { name: "Trip creator", exact: true }).uncheck();
  await radio(page, "Several people paid").check();
  await pay(page, "Alex", "60");
  await pay(page, "Ben", "30");
  await saveExpense(page);

  await expect(page.getByText("Paid by", { exact: true })).toBeVisible();
  await expect(detailRow(page, "Alex", "SGD 60.00")).toHaveCount(1);
  await expect(detailRow(page, "Ben", "SGD 30.00")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(expenseItems(page)).toHaveCount(1);
  await expect(expenseItems(page)).toContainText("Paid by Alex, Ben");

  await expectBalances(page, trip, ["Cara owes Alex SGD 30.00"]);
});

test("E2E-13: one person paid is the default", async ({ page, request }) => {
  const { trip, ben } = await threeMembers(request);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben", S)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);

  await fillRecordForm(page, "90");
  await expect(radio(page, "One person paid")).toBeChecked();
  await expect(field(page, "Payer").locator("option:checked")).toHaveText("Ben");
  await expect(paidGroup(page)).toHaveCount(0);
  const id = await saveExpense(page);

  await expect(detailRow(page, "Payer", "Ben")).toHaveCount(1);
  await expect(page.getByText("Paid by", { exact: true })).toHaveCount(0);
  expect(paidOf(await readExpense(request, trip, id))).toEqual(entries([[ben, 90]]));
});

test("E2E-14: amounts that do not add up are refused", async ({ page, request }) => {
  const { trip } = await threeMembers(request);
  const posts = countPosts(page);
  await openRecordScreen(page, trip);
  await fillRecordForm(page, "90");
  await radio(page, "Several people paid").check();
  await pay(page, "Alex", "60");
  await paidTick(page, "Ben").check();

  for (const amount of ["20.00", "29.99", "30.01"]) {
    await paidBox(page, "Ben").fill(amount);
    await button(page, "Save expense").click();

    await expect(page.getByText("The amounts paid must add up to SGD 90.00")).toBeVisible();
    await expect(field(page, "Amount")).toHaveValue("90");
    await expect(paidTick(page, "Alex")).toBeChecked();
    await expect(paidTick(page, "Ben")).toBeChecked();
    await expect(paidBox(page, "Alex")).toHaveValue("60");
    await expect(paidBox(page, "Ben")).toHaveValue(amount);
  }
  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses/new`);
  expect(posts).toHaveLength(0);
});

test("E2E-15: unusable amounts paid are refused", async ({ page, request }) => {
  const { trip } = await threeMembers(request);
  const posts = countPosts(page);
  await openRecordScreen(page, trip);
  await fillRecordForm(page, "90");
  await radio(page, "Several people paid").check();
  await paidTick(page, "Alex").check();
  await paidTick(page, "Ben").check();

  const refusedWith = async (message: string) => {
    await button(page, "Save expense").click();
    await expect(page.getByText(message, { exact: true })).toBeVisible();
  };
  const aboveZero = "Enter an amount above zero for each person who paid";

  await paidBox(page, "Alex").fill("90");
  await refusedWith(aboveZero);
  await paidBox(page, "Ben").fill("0.00");
  await refusedWith(aboveZero);
  await paidBox(page, "Alex").fill("100");
  await paidBox(page, "Ben").fill("-10.00");
  await refusedWith(aboveZero);

  await paidTick(page, "Alex").uncheck();
  await paidTick(page, "Ben").uncheck();
  await refusedWith("Choose at least one person who paid");

  await pay(page, "Alex", "60.004");
  await pay(page, "Ben", "29.996");
  await refusedWith("Amounts paid can have at most 2 decimal places.");

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses/new`);
  expect(posts).toHaveLength(0);
});

test("E2E-16: yen amounts paid are whole", async ({ page, request }) => {
  const { trip } = await threeMembers(request, Y);
  const posts = countPosts(page);
  await openRecordScreen(page, trip, Y);
  await fillRecordForm(page, "1000");
  await radio(page, "Several people paid").check();
  await pay(page, "Alex", "500.5");
  await pay(page, "Ben", "499.5");
  await button(page, "Save expense").click();

  await expect(page.getByText("JPY amounts are whole numbers.")).toBeVisible();
  expect(posts).toHaveLength(0);

  await paidBox(page, "Alex").fill("600");
  await paidBox(page, "Ben").fill("400");
  await saveExpense(page);

  await expect(detailRow(page, "Alex", "JPY 600")).toHaveCount(1);
  await expect(detailRow(page, "Ben", "JPY 400")).toHaveCount(1);
});

test("E2E-17: an older yen fraction can be divided between two payers", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, Y);
  await join(request, trip, "Alex");
  const id = await writeOldExpense(trip, "JPY", 1000.5, [[null, "Trip creator", 1000.5]]);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await openEditor(page, trip, id);
  await radio(page, "Several people paid").check();
  await pay(page, "Trip creator", "500.25");
  await pay(page, "Alex", "500.25");
  await button(page, "Save changes").click();
  await expect(page.getByText("JPY amounts are whole numbers.")).toBeVisible();

  await paidBox(page, "Trip creator").fill("500.50");
  await paidBox(page, "Alex").fill("500");
  await saveChanges(page);

  await expect(detailRow(page, "Trip creator", "JPY 500.50")).toHaveCount(1);
  await expect(detailRow(page, "Alex", "JPY 500")).toHaveCount(1);
  expect((await readExpense(request, trip, id)).amount).toBe(1000.5);
});

test("E2E-18: a payer need not share, with an exact split", async ({ page, request }) => {
  const { trip } = await threeMembers(request);
  await openRecordScreen(page, trip);
  await fillRecordForm(page, "90");
  await radio(page, "Exact amount").check();
  // Only the split's boxes are on the form until several people paid.
  for (const name of ["Trip creator", "Alex", "Ben"]) {
    await page.getByRole("checkbox", { name, exact: true }).uncheck();
  }
  await field(page, "Cara share").fill("90");
  await radio(page, "Several people paid").check();
  await pay(page, "Alex", "60");
  await pay(page, "Ben", "30");
  await saveExpense(page);

  await expectBalances(page, trip, ["Cara owes Alex SGD 60.00", "Cara owes Ben SGD 30.00"]);
});

test("E2E-19: a new total must match the amounts paid", async ({ page, request }) => {
  const { trip, alex, ben, cara } = await threeMembers(request);
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 60], [ben, 30]], [[cara, 90]]);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, cara, "Cara", S)] });

  await openEditor(page, trip, id);
  await field(page, "Amount").fill("100");
  await field(page, "Cara share").fill("100");
  await button(page, "Save changes").click();

  await expect(page.getByText("The amounts paid must add up to SGD 100.00")).toBeVisible();
  const stored = await readExpense(request, trip, id);
  expect(stored).toMatchObject({ amount: 90, version: 0 });
  expect(paidOf(stored)).toEqual(entries([[alex, 60], [ben, 30]]));
});

test("E2E-20: a member corrects who paid", async ({ page, request }) => {
  const { trip, alex, cara } = await threeMembers(request);
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 90]], [[cara, 90]]);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, cara, "Cara", S)] });

  await openEditor(page, trip, id);
  await radio(page, "Several people paid").check();
  for (const name of ["Trip creator", "Alex", "Ben", "Cara"]) {
    await expect(paidTick(page, name)).not.toBeChecked();
  }
  await pay(page, "Alex", "50");
  await pay(page, "Ben", "40");
  await saveChanges(page);

  await expect(detailRow(page, "Alex", "SGD 50.00")).toHaveCount(1);
  await expect(detailRow(page, "Ben", "SGD 40.00")).toHaveCount(1);
  await expect(page.getByText("Last edited by Cara.")).toBeVisible();
  await expectBalances(page, trip, ["Cara owes Alex SGD 50.00", "Cara owes Ben SGD 40.00"]);
});

test("E2E-21: several payers can go back to one", async ({ page, request }) => {
  const { trip, alex, ben, cara } = await threeMembers(request);
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 60], [ben, 30]], [[cara, 90]]);
  await seedDevice(page, { createdTrips: [createdEntry(trip, S)] });

  await openEditor(page, trip, id);
  await expect(radio(page, "Several people paid")).toBeChecked();
  await expect(paidBox(page, "Alex")).toHaveValue("60.00");
  await expect(paidBox(page, "Ben")).toHaveValue("30.00");
  await radio(page, "One person paid").check();
  await field(page, "Payer").selectOption({ label: "Ben" });
  await saveChanges(page);

  await expect(detailRow(page, "Payer", "Ben")).toHaveCount(1);
  expect(paidOf(await readExpense(request, trip, id))).toEqual(entries([[ben, 90]]));

  await button(page, "Edit expense").click();
  await radio(page, "Several people paid").check();
  await pay(page, "Cara", "90");
  await saveChanges(page);

  await expect(detailRow(page, "Payer", "Cara")).toHaveCount(1);
  const database = await localDatabase();
  try {
    expect(await database.expensePayer.count({ where: { expenseId: id } })).toBe(0);
  } finally {
    await database.$disconnect();
  }
});

test("E2E-22: changing the currency clears the amounts paid", async ({ page, request }) => {
  const { trip } = await threeMembers(request);
  await setRate(request, trip, "MYR", 0.3);
  const posts = countPosts(page);
  await openRecordScreen(page, trip);
  await fillRecordForm(page, "90");
  await field(page, "Currency").selectOption("MYR");
  await radio(page, "Several people paid").check();
  await pay(page, "Alex", "60");
  await pay(page, "Ben", "30");

  await field(page, "Currency").selectOption("SGD");

  for (const name of ["Alex", "Ben"]) {
    await expect(paidTick(page, name)).toBeChecked();
    await expect(paidBox(page, name)).toHaveValue("");
  }
  await expect(paidGroup(page)).not.toContainText(/60|30/);
  await button(page, "Save expense").click();
  await expect(
    page.getByText("Enter an amount above zero for each person who paid")
  ).toBeVisible();
  expect(posts).toHaveLength(0);

  await radio(page, "One person paid").check();
  await radio(page, "Several people paid").check();
  for (const name of ["Trip creator", "Alex", "Ben", "Cara"]) {
    await expect(paidTick(page, name)).not.toBeChecked();
  }
});

test("E2E-23: a removed member cannot change who paid", async ({ page, request }) => {
  const { trip, alex, ben, cara } = await threeMembers(request);
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 60], [ben, 30]], [[cara, 90]]);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben", S)] });

  await openEditor(page, trip, id);
  await expect(paidBox(page, "Alex")).toBeVisible();
  await removeMember(request, trip, ben);
  await paidBox(page, "Alex").fill("50");
  await paidBox(page, "Ben").fill("40");
  await button(page, "Save changes").click();

  await expect(page.getByText("You have been removed from this trip.")).toBeVisible();
  expect(paidOf(await readExpense(request, trip, id))).toEqual(entries([[alex, 60], [ben, 30]]));
  for (const path of ["expenses", `expenses/${id}`]) {
    const response = await request.get(`/api/trips/${trip.id}/${path}`, {
      headers: asMember(ben),
    });
    expect(response.status()).toBe(403);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.code).toBe("not-a-member");
    expect(JSON.stringify(body)).not.toContain("payers");
  }
});

/** SGD 90 paid by Alex 60 and Ben 30, split evenly by Ben and Cara; Alex removed; Cara's device. */
async function departedPayment(page: Page, request: APIRequestContext) {
  const { trip, alex, ben, cara } = await threeMembers(request);
  await setRate(request, trip, "MYR", 0.3);
  const response = await postExpense(
    request,
    trip,
    90,
    "SGD",
    entries([[alex, 60], [ben, 30]]),
    [[ben, 45], [cara, 45]],
    true
  );
  expect(response.status()).toBe(201);
  const { id } = ((await response.json()) as { expense: { id: string } }).expense;
  await removeMember(request, trip, alex);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, cara, "Cara", S)] });
  return { trip, id, alex, ben };
}

test("E2E-24: a departed payment stays on the form", async ({ page, request }) => {
  const { trip, id, alex, ben } = await departedPayment(page, request);

  await openEditor(page, trip, id);
  await expect(paidGroup(page).getByText("Alex", { exact: true })).toBeVisible();
  await expect(paidGroup(page).getByText("60.00", { exact: true })).toBeVisible();
  await expect(paidTick(page, "Alex")).toHaveCount(0);
  await expect(paidBox(page, "Alex")).toHaveCount(0);
  await expect(radio(page, "One person paid")).toBeDisabled();
  await field(page, "Currency").selectOption("MYR");
  await button(page, "Save changes").click();
  await expect(
    page.getByText("The amount Alex paid stays at SGD 60.00. The currency cannot change.")
  ).toBeVisible();
  await button(page, "Cancel").click();

  await button(page, "Edit expense").click();
  await field(page, "Amount").fill("50");
  await button(page, "Save changes").click();
  await expect(
    page.getByText(
      "The amount Alex paid stays at SGD 60.00. The amount cannot be less than SGD 60.00."
    )
  ).toBeVisible();
  await button(page, "Cancel").click();

  await button(page, "Edit expense").click();
  await page.getByLabel("Category").selectOption("Shopping");
  await saveChanges(page);

  const stored = await readExpense(request, trip, id);
  expect(stored.category).toBe("Shopping");
  expect(paidOf(stored)).toEqual(entries([[alex, 60], [ben, 30]]));
});

test("E2E-25: the total changes beside a departed payment", async ({ page, request }) => {
  const { trip, id, alex } = await departedPayment(page, request);

  await openEditor(page, trip, id);
  await field(page, "Amount").fill("100");
  await paidTick(page, "Ben").uncheck();
  await pay(page, "Cara", "40");
  await saveChanges(page);

  await expect(detailRow(page, "Alex", "SGD 60.00")).toHaveCount(1);
  await expect(detailRow(page, "Cara", "SGD 40.00")).toHaveCount(1);

  await button(page, "Edit expense").click();
  await field(page, "Amount").fill("60");
  await paidTick(page, "Cara").uncheck();
  await saveChanges(page);

  await expect(detailRow(page, "Payer", "Alex")).toHaveCount(1);
  expect(paidOf(await readExpense(request, trip, id))).toEqual(entries([[alex, 60]]));
});

test("E2E-26: an only payer who left can be replaced", async ({ page, request }) => {
  const { trip, alex, cara } = await threeMembers(request);
  const id = await makeExpense(request, trip, 90, "SGD", [[alex, 90]], [[cara, 90]]);
  await removeMember(request, trip, alex);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, cara, "Cara", S)] });

  await openEditor(page, trip, id);
  await radio(page, "Several people paid").check();
  await expect(paidTick(page, "Cara")).toBeVisible();
  await expect(paidGroup(page).getByText("Alex", { exact: true })).toHaveCount(0);
  await pay(page, "Cara", "90");
  await saveChanges(page);

  await expect(detailRow(page, "Payer", "Cara")).toHaveCount(1);
});

test("E2E-27: a save that cannot reach the server keeps the amounts paid", async ({
  page,
  request,
}) => {
  const { trip } = await threeMembers(request);
  await page.route(
    (url) => url.pathname === `/api/trips/${trip.id}/expenses`,
    async (route) => {
      if (route.request().method() === "POST") await route.abort();
      else await route.fallback();
    }
  );
  await openRecordScreen(page, trip);
  await fillRecordForm(page, "90");
  await radio(page, "Several people paid").check();
  await pay(page, "Alex", "60");
  await pay(page, "Ben", "30");
  await button(page, "Save expense").click();

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Could not reach the server. Check your connection and try again." })
  ).toBeVisible();
  await expect(paidBox(page, "Alex")).toHaveValue("60");
  await expect(paidBox(page, "Ben")).toHaveValue("30");

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(page.getByText("No expenses yet.")).toBeVisible();
});

test("E2E-28: a long name fits a phone", async ({ page, request }) => {
  const name = "W".repeat(50);
  const trip = await createTrip(request, S);
  await join(request, trip, name);
  await page.setViewportSize({ width: 360, height: 740 });
  await openRecordScreen(page, trip);

  await radio(page, "Several people paid").check();
  await paidTick(page, name).check();

  await expect(paidBox(page, name)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
