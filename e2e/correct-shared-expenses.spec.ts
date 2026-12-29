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

// Trip U: USD. Trip Y: the same dates in JPY.
const U: TripData = {
  destinationCountry: "United States",
  currency: "USD",
  startDate: "2026-03-01",
  endDate: "2026-03-10",
};

const Y: TripData = { ...U, destinationCountry: "Japan", currency: "JPY" };

interface NewExpense {
  amount: number;
  date?: string;
  category?: string;
}

/** An expense one person paid and owes in full, made by API. */
async function makeExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  data: TripData,
  { amount, date = "2026-03-01", category = "Food" }: NewExpense,
  member?: Participant
): Promise<string> {
  const participantId = member?.participantId ?? null;
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: member ? asMember(member) : asCreator(trip),
    data: {
      amount,
      currency: data.currency,
      category,
      date,
      paymentMethod: "Cash",
      location: "Bugis",
      payerParticipantId: participantId,
      shares: [{ participantId, amount }],
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** An expense the creator paid, written to the database without the new columns. */
async function writeOldExpense(
  trip: CreatedSharedTrip,
  data: TripData,
  amount: number,
  shares: { member?: { id: string; name: string }; amount: number }[],
  settlement?: { fromId: string; amount: number }
): Promise<void> {
  const database = await localDatabase();
  try {
    await database.expense.create({
      data: {
        tripId: trip.id,
        amount,
        currency: data.currency,
        category: "Food",
        date: new Date("2026-03-01"),
        paymentMethod: "Cash",
        location: "Bugis",
        payerName: "Trip creator",
        shares: {
          create: shares.map((share) => ({
            participantId: share.member?.id ?? null,
            participantIdSnapshot: share.member?.id ?? null,
            name: share.member?.name ?? "Trip creator",
            amount: share.amount,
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
  } finally {
    await database.$disconnect();
  }
}

const listItems = (page: Page) => page.getByRole("listitem").filter({ hasText: "Paid by" });

/** One row of the split on the details screen: the name, then the amount. */
const splitRow = (page: Page, name: string, amount: string) =>
  page
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${name}\\s*${amount.replace(".", "\\.")}$`) });

const balanceLine = (page: Page, text: string) =>
  page.getByRole("listitem").filter({ hasText: text });

async function seedMember(
  page: Page,
  trip: CreatedSharedTrip,
  member: Participant,
  data: TripData
): Promise<void> {
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, member, "Alex", data)] });
}

test("E2E-01: a member sees every expense, newest date and newest entry first", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  await makeExpense(request, trip, U, { amount: 10, date: "2026-03-02" }, alex);
  await makeExpense(request, trip, U, { amount: 20, category: "Transport" }, alex);
  await makeExpense(
    request,
    trip,
    U,
    { amount: 30, date: "2026-03-02", category: "Shopping" },
    alex
  );
  await seedMember(page, trip, alex, U);

  await page.goto(`/trips/${trip.shareToken}`);
  await page.getByRole("link", { name: "Expenses", exact: true }).click();

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses`);
  await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();
  const items = listItems(page);
  await expect(items).toHaveCount(3);
  await expect(items).toContainText(["Shopping", "Food", "Transport"]);
  for (const text of ["2026-03-02", "Food", "USD 10.00", "Paid by Alex"]) {
    await expect(items.nth(1)).toContainText(text);
  }

  await items.nth(2).getByRole("link").click();

  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  await expect(page.getByText("USD 20.00")).toBeVisible();
  await expect(page.getByText("Transport", { exact: true })).toBeVisible();
});

test("E2E-02: an empty list says so and leads to the record screen", async ({ page, request }) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  await seedMember(page, trip, alex, U);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(page.getByText("No expenses yet.")).toBeVisible();
  await page.getByRole("link", { name: "Record an expense" }).click();

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses/new`);
});

test("E2E-03: a list that cannot load says so and loads on Retry", async ({ page, request }) => {
  const trip = await createTrip(request, U);
  await makeExpense(request, trip, U, { amount: 10 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });
  const isList = (url: URL) => url.pathname === `/api/trips/${trip.id}/expenses`;
  await page.route(isList, (route) => route.abort());

  await page.goto(`/trips/${trip.shareToken}/expenses`);

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "This trip could not be loaded. Could not reach the server." })
  ).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  await expect(page.getByText("No expenses yet.")).toHaveCount(0);

  await page.unroute(isList);
  await retry.click();

  await expect(listItems(page)).toHaveCount(1);
});

test("E2E-04: someone who is not a member cannot list or read expenses", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, U);
  const other = await createTrip(request, U);
  const blair = await join(request, trip, "Blair");
  const outsider = await join(request, other, "Casey");
  const expenseId = await makeExpense(request, trip, U, { amount: 10 });
  await removeMember(request, trip, blair);

  const callers: Record<string, string>[] = [{}, asMember(blair), asMember(outsider)];
  for (const headers of callers) {
    for (const path of ["expenses", `expenses/${expenseId}`]) {
      const response = await request.get(`/api/trips/${trip.id}/${path}`, { headers });
      expect(response.status()).toBe(403);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body.code).toBe("not-a-member");
      expect(body).not.toHaveProperty("expenses");
      expect(body).not.toHaveProperty("expense");
    }
  }

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(page).toHaveURL("/");
});

test("E2E-05: an expense stored before the change reads the same", async ({ page, request }) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  await writeOldExpense(
    trip,
    U,
    30,
    [{ amount: 15 }, { member: { id: alex.participantId, name: "Alex" }, amount: 15 }],
    { fromId: alex.participantId, amount: 5 }
  );
  await seedMember(page, trip, alex, U);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page)).toContainText("USD 30.00");
  await listItems(page).getByRole("link").click();

  await expect(page.getByText("USD 30.00")).toBeVisible();
  await expect(splitRow(page, "Trip creator", "15.00")).toHaveCount(1);
  await expect(splitRow(page, "Alex", "15.00")).toHaveCount(1);
  await expect(page.getByText("Last edited by")).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Alex owes Trip creator USD 10.00")).toBeVisible();
});

test("E2E-06: stored yen fractions read the same", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  await writeOldExpense(trip, Y, 1000, [
    { amount: 333.33 },
    { member: { id: alex.participantId, name: "Alex" }, amount: 333.33 },
    { member: { id: blair.participantId, name: "Blair" }, amount: 333.34 },
  ]);
  await seedMember(page, trip, alex, Y);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page)).toContainText(/JPY 1000(?![\d.])/);
  await expect(listItems(page)).not.toContainText("JPY 1000.00");
  await listItems(page).getByRole("link").click();

  await expect(page.getByText("JPY 1000", { exact: true })).toBeVisible();
  await expect(splitRow(page, "Trip creator", "333.33")).toHaveCount(1);
  await expect(splitRow(page, "Alex", "333.33")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "333.34")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Alex owes Trip creator JPY 333.33")).toBeVisible();
  await expect(balanceLine(page, "Blair owes Trip creator JPY 333.34")).toBeVisible();
});

test("E2E-07: an old whole-yen expense is shown without decimals", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  await writeOldExpense(trip, Y, 1000, [
    { member: { id: alex.participantId, name: "Alex" }, amount: 1000 },
  ]);
  await seedMember(page, trip, alex, Y);

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page)).toContainText(/JPY 1000(?![\d.])/);
  await expect(listItems(page)).not.toContainText("JPY 1000.00");
  await listItems(page).getByRole("link").click();

  await expect(page.getByText("JPY 1000", { exact: true })).toBeVisible();
  await expect(splitRow(page, "Alex", "1000")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  const line = balanceLine(page, "Alex owes Trip creator");
  await expect(line).toContainText(/JPY 1000(?![\d.])/);
  await expect(line).not.toContainText("JPY 1000.00");
  await line.getByRole("button", { name: "Settle" }).click();

  await expect(page.getByRole("dialog").getByLabel("Amount to settle")).toHaveValue("1000");
});

test("E2E-08: an unknown expense address says the expense was not found", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, U);
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/nope`);

  await expect(page.getByRole("alert").filter({ hasText: "Expense not found." })).toBeVisible();
  await expect(page.getByText("could not be loaded")).toHaveCount(0);
});

/** Fills the record screen's mandatory fields; the split keeps its default. */
async function fillRecordForm(page: Page, amount: string): Promise<void> {
  await page.getByLabel("Amount", { exact: true }).fill(amount);
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2026-03-01");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Bugis");
}

/** One person's row of the record screen's split: the checkbox and its amount. */
const splitAmongRow = (page: Page, name: string) =>
  page.getByRole("checkbox", { name, exact: true }).locator("..").locator("..");

test("E2E-09: yen split three ways is recorded in whole yen", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  await join(request, trip, "Alex");
  await join(request, trip, "Blair");
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expect(page.getByRole("checkbox", { name: "Blair", exact: true })).toBeChecked();
  await fillRecordForm(page, "1000");

  const shares = [
    ["Trip creator", "333"],
    ["Alex", "333"],
    ["Blair", "334"],
  ];
  for (const [name, amount] of shares) {
    await expect(splitAmongRow(page, name).getByText(amount, { exact: true })).toBeVisible();
  }

  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  for (const [name, amount] of shares) {
    await expect(splitRow(page, name, amount)).toHaveCount(1);
  }

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Alex owes Trip creator")).toContainText(/JPY 333(?![\d.])/);
  await expect(balanceLine(page, "Blair owes Trip creator")).toContainText(/JPY 334(?![\d.])/);

  // The stored row: a new record is netted in whole units, and its split was even.
  const database = await localDatabase();
  try {
    const stored = await database.expense.findFirstOrThrow({ where: { tripId: trip.id } });
    expect(stored).toMatchObject({ wholeUnits: true, evenSplit: true });
  } finally {
    await database.$disconnect();
  }
});

test("E2E-10: the record screen refuses cents of yen and sends nothing", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, Y);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });
  const posts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && new URL(sent.url()).pathname.endsWith("/expenses")) {
      posts.push(sent.url());
    }
  });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await fillRecordForm(page, "1000.50");
  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page.getByText("JPY amounts are whole numbers.")).toBeVisible();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("1000.50");
  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses/new`);
  expect(posts).toHaveLength(0);
});

test("E2E-11: the server refuses cents of a whole-unit currency", async ({ request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const post = (currency: string, amount: number, shares: number[]) =>
    request.post(`/api/trips/${trip.id}/expenses`, {
      headers: asCreator(trip),
      data: {
        amount,
        currency,
        category: "Food",
        date: "2026-03-01",
        paymentMethod: "Cash",
        location: "Bugis",
        payerParticipantId: null,
        shares: shares.map((share, index) => ({
          participantId: index === 0 ? null : alex.participantId,
          amount: share,
        })),
      },
    });

  const refused = [
    { currency: "JPY", amount: 10.5, shares: [10.5] },
    { currency: "JPY", amount: 1000, shares: [500.5, 499.5] },
    { currency: "KRW", amount: 10.5, shares: [10.5] },
  ];
  for (const { currency, amount, shares } of refused) {
    const response = await post(currency, amount, shares);
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: `${currency} amounts are whole numbers.` });
  }

  expect((await post("USD", 10.5, [10.5])).status()).toBe(201);
});

test("E2E-12: an expense converted into yen is netted in whole yen", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const rate = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency: "USD", rate: 150 },
  });
  expect(rate.status()).toBe(200);
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 10,
      currency: "USD",
      category: "Food",
      date: "2026-03-01",
      paymentMethod: "Cash",
      location: "Bugis",
      payerParticipantId: null,
      shares: [
        { participantId: alex.participantId, amount: 3.33 },
        { participantId: blair.participantId, amount: 3.33 },
        { participantId: null, amount: 3.34 },
      ],
    },
  });
  expect(response.status()).toBe(201);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await page.goto(`/trips/${trip.shareToken}/balances`);

  await expect(balanceLine(page, "Alex owes Trip creator")).toContainText(/JPY 500(?![\d.])/);
  await expect(balanceLine(page, "Blair owes Trip creator")).toContainText(/JPY 500(?![\d.])/);
});

test("E2E-13: a payment on a yen fraction is whole or exactly what is owed", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  await writeOldExpense(trip, Y, 1000, [
    { amount: 333.33 },
    { member: { id: alex.participantId, name: "Alex" }, amount: 333.33 },
    { member: { id: blair.participantId, name: "Blair" }, amount: 333.34 },
  ]);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });
  const posts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && new URL(sent.url()).pathname.endsWith("/settlements")) {
      posts.push(sent.url());
    }
  });

  await page.goto(`/trips/${trip.shareToken}/balances`);
  const line = balanceLine(page, "Alex owes Trip creator JPY 333.33");
  await line.getByRole("button", { name: "Settle" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount to settle").fill("100.5");
  await dialog.getByRole("button", { name: "Settle", exact: true }).click();

  await expect(dialog.getByText("JPY amounts are whole numbers.")).toBeVisible();
  expect(posts).toHaveLength(0);

  const response = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: { fromId: alex.participantId, toId: null, amount: 100.5 },
  });
  expect(response.status()).toBe(409);
  expect(((await response.json()) as { code: string }).code).toBe("balance-changed");

  await dialog.getByLabel("Amount to settle").fill("333.33");
  await dialog.getByRole("button", { name: "Settle", exact: true }).click();

  await expect(balanceLine(page, "Alex owes Trip creator")).toHaveCount(0);
  await expect(balanceLine(page, "Blair owes Trip creator JPY 333.34")).toBeVisible();
  expect(posts).toHaveLength(1);
});
