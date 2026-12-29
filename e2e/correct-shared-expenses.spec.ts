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
