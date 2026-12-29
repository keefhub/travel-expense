import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";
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

/** An expense with its payer and split chosen, made by API; a share with no member is the creator's. */
async function makeSplitExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  data: TripData,
  expense: {
    amount: number;
    payer?: Participant;
    shares: { member?: Participant; amount: number }[];
    category?: string;
    description?: string;
    evenSplit?: boolean;
  }
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: expense.amount,
      currency: data.currency,
      category: expense.category ?? "Food",
      date: "2026-03-01",
      paymentMethod: "Cash",
      location: "Bugis",
      ...(expense.description !== undefined ? { description: expense.description } : {}),
      payerParticipantId: expense.payer?.participantId ?? null,
      shares: expense.shares.map((share) => ({
        participantId: share.member?.participantId ?? null,
        amount: share.amount,
      })),
      ...(expense.evenSplit !== undefined ? { evenSplit: expense.evenSplit } : {}),
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** The trip's one stored row, deleted or not. */
async function storedExpense(trip: CreatedSharedTrip) {
  const database = await localDatabase();
  try {
    return await database.expense.findFirstOrThrow({
      where: { tripId: trip.id },
      include: { shares: { orderBy: { id: "asc" } } },
    });
  } finally {
    await database.$disconnect();
  }
}

/** The stored shares by name, in no particular order. */
const sharesByName = (expense: { shares: { name: string; amount: number }[] }) =>
  Object.fromEntries(expense.shares.map((share) => [share.name, share.amount]));

/** One labelled row of the details screen. */
const fieldRow = (page: Page, label: string, value: string) =>
  page.getByRole("listitem").filter({ hasText: new RegExp(`^${label}\\s*${value}$`) });

const alertWith = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const editorField = (page: Page, label: string) => page.getByLabel(label, { exact: true });

/** Opens an expense's details on this page's device and presses "Edit expense". */
async function openEditor(
  page: Page,
  trip: CreatedSharedTrip,
  expenseId: string
): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await button(page, "Edit expense").click();
  await expect(button(page, "Save changes")).toBeVisible();
}

/** Saves and waits for the editor to close. */
async function saveChanges(page: Page): Promise<void> {
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);
}

/** Another device: a second browser context with its own storage. */
async function otherDevice(
  browser: Browser,
  data: Parameters<typeof seedDevice>[1]
): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await seedDevice(page, data);
  return page;
}

test("E2E-14: a departed share with a fraction stays when the amount changes", async ({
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
  const { id: expenseId } = await storedExpense(trip);
  const database = await localDatabase();
  try {
    await database.expense.update({ where: { id: expenseId }, data: { evenSplit: true } });
  } finally {
    await database.$disconnect();
  }
  await removeMember(request, trip, alex);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await openEditor(page, trip, expenseId);
  await editorField(page, "Amount").fill("1200");
  await saveChanges(page);

  await expect(splitRow(page, "Alex", "333.33")).toHaveCount(1);
  await expect(splitRow(page, "Trip creator", "433")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "433.67")).toHaveCount(1);
});

test("E2E-16: another member corrects the amount, category and date", async ({
  page,
  browser,
  request,
}) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  await seedMember(page, trip, alex, U);

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expect(page.getByRole("checkbox", { name: "Blair", exact: true })).toBeChecked();
  await page.getByRole("checkbox", { name: "Trip creator", exact: true }).uncheck();
  await fillRecordForm(page, "30");
  await button(page, "Save expense").click();
  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  const detailsPath = new URL(page.url()).pathname;

  const blairPage = await otherDevice(browser, {
    joinedTrips: [joinedEntry(trip, blair, "Blair", U)],
  });
  await blairPage.goto(detailsPath);
  await button(blairPage, "Edit expense").click();
  await editorField(blairPage, "Amount").fill("40");
  await editorField(blairPage, "Category").selectOption("Transport");
  await editorField(blairPage, "Date").fill("2026-03-02");
  await saveChanges(blairPage);

  const expectDetails = async () => {
    await expect(blairPage.getByText("USD 40.00")).toBeVisible();
    await expect(fieldRow(blairPage, "Category", "Transport")).toHaveCount(1);
    await expect(fieldRow(blairPage, "Date", "2026-03-02")).toHaveCount(1);
    await expect(blairPage.getByText("Last edited by Blair.")).toBeVisible();
    await expect(splitRow(blairPage, "Alex", "20.00")).toHaveCount(1);
    await expect(splitRow(blairPage, "Blair", "20.00")).toHaveCount(1);
  };
  const expectList = async () => {
    await expect(listItems(blairPage)).toHaveCount(1);
    for (const text of ["USD 40.00", "Transport", "2026-03-02"]) {
      await expect(listItems(blairPage)).toContainText(text);
    }
  };
  const expectBalance = () =>
    expect(balanceLine(blairPage, "Blair owes Alex USD 20.00")).toBeVisible();

  await expectDetails();
  await blairPage.reload();
  await expectDetails();

  await blairPage.goto(`/trips/${trip.shareToken}/expenses`);
  await expectList();
  await blairPage.reload();
  await expectList();

  await blairPage.goto(`/trips/${trip.shareToken}/balances`);
  await expectBalance();
  await blairPage.reload();
  await expectBalance();

  await blairPage.context().close();
});

test("E2E-17: every field can change, and an unknown category stays offered", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, U);
  const expenseId = await makeSplitExpense(request, trip, U, {
    amount: 30,
    category: "Souvenirs",
    description: "Boat",
    shares: [{ amount: 30 }],
  });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });

  await openEditor(page, trip, expenseId);
  await expect(editorField(page, "Category")).toHaveValue("Souvenirs");
  await editorField(page, "Date").fill("2026-04-01");
  await expect(page.getByText("This date is outside your trip dates.")).toBeVisible();
  await editorField(page, "Payment method").selectOption("Debit Card");
  await editorField(page, "Location").fill("Hanoi");
  await editorField(page, "Description (optional)").fill("");
  await editorField(page, "Currency").selectOption("EUR");
  await saveChanges(page);

  await expect(page.getByText("EUR 30.00")).toBeVisible();
  await expect(fieldRow(page, "Category", "Souvenirs")).toHaveCount(1);
  await expect(fieldRow(page, "Payment method", "Debit Card")).toHaveCount(1);
  await expect(fieldRow(page, "Location", "Hanoi")).toHaveCount(1);
  await expect(page.getByText("No description entered.")).toBeVisible();
});

test("E2E-18: shares that no longer add up are refused", async ({ page, request }) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const expenseId = await makeSplitExpense(request, trip, U, {
    amount: 30,
    payer: alex,
    shares: [
      { member: alex, amount: 15 },
      { member: blair, amount: 15 },
    ],
  });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });

  await openEditor(page, trip, expenseId);
  await editorField(page, "Amount").fill("40");
  await button(page, "Save changes").click();

  await expect(page.getByText("The amounts must add up to the total.")).toBeVisible();
  await expect(editorField(page, "Amount")).toHaveValue("40");
  expect((await storedExpense(trip)).amount).toBe(30);
});

test("E2E-19: an edit refuses cents of yen", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const expenseId = await makeExpense(request, trip, Y, { amount: 1000 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await openEditor(page, trip, expenseId);
  await editorField(page, "Amount").fill("1000.50");
  await button(page, "Save changes").click();

  await expect(page.getByText("JPY amounts are whole numbers.")).toBeVisible();
  expect(await storedExpense(trip)).toMatchObject({ amount: 1000, version: 0 });
});

/** USD 30 paid by Alex, split evenly with Blair, then Alex removed; this device is Blair's. */
async function departedPayer(
  page: Page,
  request: APIRequestContext
): Promise<{ trip: CreatedSharedTrip; expenseId: string }> {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const expenseId = await makeSplitExpense(request, trip, U, {
    amount: 30,
    payer: alex,
    shares: [
      { member: alex, amount: 15 },
      { member: blair, amount: 15 },
    ],
    evenSplit: true,
  });
  await removeMember(request, trip, alex);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, blair, "Blair", U)] });
  return { trip, expenseId };
}

test("E2E-20: a payer who has left stays when only the category changes", async ({
  page,
  request,
}) => {
  const { trip, expenseId } = await departedPayer(page, request);

  await openEditor(page, trip, expenseId);
  await expect(editorField(page, "Payer").locator("option:checked")).toHaveText(
    "Alex (left the trip)"
  );
  await editorField(page, "Category").selectOption("Shopping");
  await saveChanges(page);

  await expect(fieldRow(page, "Category", "Shopping")).toHaveCount(1);
  await expect(fieldRow(page, "Payer", "Alex")).toHaveCount(1);
  await expect(splitRow(page, "Alex", "15.00")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "15.00")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Blair owes Alex USD 15.00")).toBeVisible();
});

test("E2E-21: a new amount leaves the departed share and payer alone", async ({
  page,
  request,
}) => {
  const { trip, expenseId } = await departedPayer(page, request);

  await openEditor(page, trip, expenseId);
  await editorField(page, "Amount").fill("40");
  await saveChanges(page);

  await expect(fieldRow(page, "Payer", "Alex")).toHaveCount(1);
  await expect(splitRow(page, "Alex", "15.00")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "25.00")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Blair owes Alex USD 25.00")).toBeVisible();
});

/** USD 30 paid by the creator, shared by Alex and Blair, then Alex removed. */
async function departedSharer(
  request: APIRequestContext
): Promise<{
  trip: CreatedSharedTrip;
  expenseId: string;
  alex: Participant;
  blair: Participant;
}> {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const expenseId = await makeSplitExpense(request, trip, U, {
    amount: 30,
    shares: [
      { member: alex, amount: 15 },
      { member: blair, amount: 15 },
    ],
  });
  await removeMember(request, trip, alex);
  return { trip, expenseId, alex, blair };
}

test("E2E-22: the currency cannot change under a departed share", async ({ page, request }) => {
  const { trip, expenseId } = await departedSharer(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });

  await openEditor(page, trip, expenseId);
  await editorField(page, "Currency").selectOption("EUR");
  await button(page, "Save changes").click();

  await expect(
    page.getByText("The share of Alex stays at USD 15.00. The currency cannot change.")
  ).toBeVisible();

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page)).toContainText("USD 30.00");
  await listItems(page).getByRole("link").click();
  await expect(page.getByText("USD 30.00")).toBeVisible();
  await expect(splitRow(page, "Alex", "15.00")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "15.00")).toHaveCount(1);
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Blair owes Trip creator USD 15.00")).toBeVisible();
});

test("E2E-23: the amount cannot go below the departed share, but can reach it", async ({
  page,
  request,
}) => {
  const { trip, expenseId } = await departedSharer(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });

  await openEditor(page, trip, expenseId);
  await editorField(page, "Amount").fill("10.00");
  await button(page, "Save changes").click();

  await expect(
    page.getByText(
      "The share of Alex stays at USD 15.00. The amount cannot be less than USD 15.00."
    )
  ).toBeVisible();
  expect((await storedExpense(trip)).amount).toBe(30);

  await editorField(page, "Amount").fill("15.00");
  await editorField(page, "Blair share").fill("0");
  await saveChanges(page);

  await expect(splitRow(page, "Alex", "15.00")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "0.00")).toHaveCount(1);
});

test("E2E-24: the server keeps a departed share", async ({ request }) => {
  const { trip, expenseId, alex, blair } = await departedSharer(request);

  const bodies = [
    { currency: "EUR" },
    {
      amount: 10,
      shares: [
        { participantId: alex.participantId, amount: 15 },
        { participantId: blair.participantId, amount: 0 },
      ],
    },
  ];
  for (const data of bodies) {
    const response = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers: asCreator(trip),
      data,
    });
    expect(response.status()).toBe(409);
    expect(((await response.json()) as { code: string }).code).toBe("members-changed");
  }

  const stored = await storedExpense(trip);
  expect(stored).toMatchObject({ amount: 30, currency: "USD" });
  expect(sharesByName(stored)).toEqual({ Alex: 15, Blair: 15 });
});

test("E2E-25: the second of two editors is told the expense changed", async ({
  page,
  browser,
  request,
}) => {
  const trip = await createTrip(request, U);
  const expenseId = await makeExpense(request, trip, U, { amount: 30 });
  const device = { createdTrips: [createdEntry(trip, U)] };
  await seedDevice(page, device);
  const second = await otherDevice(browser, device);
  await openEditor(page, trip, expenseId);
  await openEditor(second, trip, expenseId);

  await editorField(page, "Amount").fill("40");
  await page.getByRole("radio", { name: "Even" }).check();
  await saveChanges(page);

  await editorField(second, "Amount").fill("50");
  await second.getByRole("radio", { name: "Even" }).check();
  await button(second, "Save changes").click();

  await expect(alertWith(second, "This expense has changed. Nothing was saved.")).toBeVisible();
  await expect(button(second, "Save changes")).toHaveCount(0);
  await expect(second.getByText("USD 40.00")).toBeVisible();
  expect((await storedExpense(trip)).amount).toBe(40);

  await second.context().close();
});

test("E2E-26: an edit whose reply was lost can be sent again", async ({ page, request }) => {
  const trip = await createTrip(request, U);
  const expenseId = await makeExpense(request, trip, U, { amount: 30 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });
  let patches = 0;
  await page.route(
    (url) => url.pathname === `/api/trips/${trip.id}/expenses/${expenseId}`,
    async (route) => {
      if (route.request().method() !== "PATCH" || patches++ > 0) {
        await route.fallback();
        return;
      }
      await route.fetch();
      await route.abort();
    }
  );

  await openEditor(page, trip, expenseId);
  await editorField(page, "Location").fill("Orchard");
  await button(page, "Save changes").click();

  await expect(
    alertWith(page, "Your change was not saved. Could not reach the server.")
  ).toBeVisible();

  await saveChanges(page);

  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(fieldRow(page, "Location", "Orchard")).toHaveCount(1);
  expect((await storedExpense(trip)).version).toBe(1);
});

test("E2E-27: an edit that cannot reach the server keeps what was typed", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, U);
  const expenseId = await makeExpense(request, trip, U, { amount: 30 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });
  await page.route(
    (url) => url.pathname === `/api/trips/${trip.id}/expenses/${expenseId}`,
    async (route) => {
      if (route.request().method() === "PATCH") await route.abort();
      else await route.fallback();
    }
  );

  await openEditor(page, trip, expenseId);
  await editorField(page, "Location").fill("Orchard");
  await button(page, "Save changes").click();

  await expect(
    alertWith(page, "Your change was not saved. Could not reach the server.")
  ).toBeVisible();
  await expect(editorField(page, "Location")).toHaveValue("Orchard");
  expect((await storedExpense(trip)).location).toBe("Bugis");
});

test("E2E-28 [guard]: someone who is not a member cannot edit an expense", async ({
  request,
}) => {
  const trip = await createTrip(request, U);
  const blair = await join(request, trip, "Blair");
  const expenseId = await makeExpense(request, trip, U, { amount: 30 });
  await removeMember(request, trip, blair);
  const before = await storedExpense(trip);

  const callers: Record<string, string>[] = [{}, asMember(blair)];
  for (const headers of callers) {
    const response = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers,
      data: { category: "Transport" },
    });
    expect(response.status()).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("not-a-member");
  }

  expect(await storedExpense(trip)).toEqual(before);
});

test("E2E-29: the server applies each rule to a partial edit", async ({ request }) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const expenseId = await makeExpense(request, trip, U, { amount: 30 });
  const patch = (headers: Record<string, string>, data: Record<string, unknown>) =>
    request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, { headers, data });

  const edited = await patch(asMember(alex), { category: "Transport" });
  expect(edited.status()).toBe(200);
  expect(await edited.json()).toMatchObject({
    expense: { category: "Transport", editedByName: "Alex", version: 1 },
  });

  const unbalanced = await patch(asCreator(trip), { amount: 40 });
  expect(unbalanced.status()).toBe(400);
  expect(await unbalanced.json()).toEqual({ error: "Invalid expense data." });

  const tooLarge = await patch(asCreator(trip), { amount: 1000000000 });
  expect(tooLarge.status()).toBe(400);
  expect(((await tooLarge.json()) as { code: string }).code).toBe("expense-amount-too-large");

  expect(await storedExpense(trip)).toMatchObject({ amount: 30, category: "Transport" });
});

test("E2E-30: a category edit leaves a fraction record's money as it was", async ({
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
  const { id: expenseId } = await storedExpense(trip);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  await openEditor(page, trip, expenseId);
  await editorField(page, "Category").selectOption("Shopping");
  await saveChanges(page);

  await expect(fieldRow(page, "Category", "Shopping")).toHaveCount(1);
  await expect(splitRow(page, "Trip creator", "333.33")).toHaveCount(1);
  await expect(splitRow(page, "Alex", "333.33")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "333.34")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Alex owes Trip creator JPY 333.33")).toBeVisible();
  await expect(balanceLine(page, "Blair owes Trip creator JPY 333.34")).toBeVisible();
});

test("E2E-31: an old record moves to whole units only when its money changes", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const rate = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency: "USD", rate: 150 },
  });
  expect(rate.status()).toBe(200);
  await writeOldExpense(trip, { ...Y, currency: "USD" }, 10, [
    { amount: 3.34 },
    { member: { id: alex.participantId, name: "Alex" }, amount: 3.33 },
    { member: { id: blair.participantId, name: "Blair" }, amount: 3.33 },
  ]);
  const { id: expenseId } = await storedExpense(trip);
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });
  const expectLines = async (alexOwes: string, blairOwes: string) => {
    await page.goto(`/trips/${trip.shareToken}/balances`);
    await expect(balanceLine(page, `Alex owes Trip creator JPY ${alexOwes}`)).toBeVisible();
    await expect(balanceLine(page, `Blair owes Trip creator JPY ${blairOwes}`)).toBeVisible();
  };

  await expectLines("499.50", "499.50");

  await openEditor(page, trip, expenseId);
  await editorField(page, "Category").selectOption("Shopping");
  await saveChanges(page);
  await expectLines("499.50", "499.50");

  await openEditor(page, trip, expenseId);
  await editorField(page, "Amount").fill("10");
  await editorField(page, "Currency").selectOption("JPY");
  await page.getByRole("radio", { name: "Even" }).check();
  await saveChanges(page);

  await expect(splitRow(page, "Trip creator", "3")).toHaveCount(1);
  await expect(splitRow(page, "Alex", "3")).toHaveCount(1);
  await expect(splitRow(page, "Blair", "4")).toHaveCount(1);
  await expectLines("3", "4");
});

/** USD 30 paid by the creator and owed by Alex alone; this device is the creator's. */
async function owedByAlex(
  page: Page,
  request: APIRequestContext
): Promise<{ trip: CreatedSharedTrip; expenseId: string }> {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const expenseId = await makeSplitExpense(request, trip, U, {
    amount: 30,
    shares: [{ member: alex, amount: 30 }],
  });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });
  return { trip, expenseId };
}

const deletePanelTitle = (page: Page) =>
  page.getByRole("heading", { name: "Delete this expense?", exact: true });

test("E2E-32: a member deletes an expense and it leaves the list and balances", async ({
  page,
  request,
}) => {
  const { trip, expenseId } = await owedByAlex(page, request);

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await button(page, "Delete expense").click();

  await expect(deletePanelTitle(page)).toBeVisible();
  await expect(
    page.getByText(
      "USD 30.00 for Food on 2026-03-01 will be removed from the list and the balances. It cannot be restored."
    )
  ).toBeVisible();

  await button(page, "Yes, delete").click();

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses`);
  await expect(page.getByText("No expenses yet.")).toBeVisible();

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(page.getByText("Everyone is settled up.")).toBeVisible();
});

test("E2E-33: cancelling a delete keeps the expense", async ({ page, request }) => {
  const { trip, expenseId } = await owedByAlex(page, request);

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await button(page, "Delete expense").click();
  await expect(deletePanelTitle(page)).toBeVisible();
  await button(page, "Cancel").click();

  await expect(deletePanelTitle(page)).toHaveCount(0);
  await expect(button(page, "Delete expense")).toBeVisible();

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(listItems(page)).toHaveCount(1);
  await expect(listItems(page)).toContainText("USD 30.00");

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Alex owes Trip creator USD 30.00")).toBeVisible();
});

test("E2E-34: a delete whose reply was lost can be sent again", async ({ page, request }) => {
  const { trip, expenseId } = await owedByAlex(page, request);
  let deletes = 0;
  await page.route(
    (url) => url.pathname === `/api/trips/${trip.id}/expenses/${expenseId}`,
    async (route) => {
      if (route.request().method() !== "DELETE" || deletes++ > 0) {
        await route.fallback();
        return;
      }
      await route.fetch();
      await route.abort();
    }
  );

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await button(page, "Delete expense").click();
  await button(page, "Yes, delete").click();

  await expect(
    alertWith(page, "The expense was not deleted. Could not reach the server.")
  ).toBeVisible();

  await button(page, "Yes, delete").click();

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses`);
  await expect(page.getByText("No expenses yet.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("E2E-35: an expense deleted by someone else says so and offers no action", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const p = await makeExpense(request, trip, U, { amount: 30 });
  const q = await makeExpense(request, trip, U, { amount: 20 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });
  await openEditor(page, trip, p);
  const second = await page.context().newPage();
  await second.goto(`/trips/${trip.shareToken}/expenses/${q}`);
  await expect(second.getByText("USD 20.00")).toBeVisible();

  for (const id of [p, q]) {
    const response = await request.delete(`/api/trips/${trip.id}/expenses/${id}`, {
      headers: asMember(alex),
    });
    expect(response.status()).toBe(200);
  }

  const expectDeleted = async (screen: Page) => {
    await expect(alertWith(screen, "This expense has been deleted.")).toBeVisible();
    await expect(screen.getByRole("link", { name: "Back to expenses" })).toHaveCount(1);
    for (const name of ["Edit expense", "Delete expense", "Save changes", "Yes, delete"]) {
      await expect(button(screen, name)).toHaveCount(0);
    }
  };

  await editorField(page, "Location").fill("Orchard");
  await button(page, "Save changes").click();
  await expectDeleted(page);

  await button(second, "Delete expense").click();
  await button(second, "Yes, delete").click();
  await expectDeleted(second);

  await page.goto(`/trips/${trip.shareToken}/expenses/${p}`);
  await expect(alertWith(page, "Expense not found.")).toBeVisible();

  const patched = await request.patch(`/api/trips/${trip.id}/expenses/${p}`, {
    headers: asCreator(trip),
    data: { location: "Orchard" },
  });
  expect(patched.status()).toBe(404);
  expect(((await patched.json()) as { code: string }).code).toBe("expense-deleted");

  await page.goto(`/trips/${trip.shareToken}/expenses`);
  await expect(page.getByText("No expenses yet.")).toBeVisible();
});

test("E2E-36: someone who is not a member cannot delete an expense", async ({ request }) => {
  const trip = await createTrip(request, U);
  const other = await createTrip(request, U);
  const blair = await join(request, trip, "Blair");
  const outsider = await join(request, other, "Casey");
  const expenseId = await makeExpense(request, trip, U, { amount: 30 });
  await removeMember(request, trip, blair);

  const callers: Record<string, string>[] = [{}, asMember(blair), asMember(outsider)];
  for (const headers of callers) {
    const response = await request.delete(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers,
    });
    expect(response.status()).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("not-a-member");
  }

  const listed = await request.get(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
  });
  expect(listed.status()).toBe(200);
  expect(((await listed.json()) as { expenses: { id: string }[] }).expenses).toMatchObject([
    { id: expenseId },
  ]);

  const unknown = await request.delete(`/api/trips/${trip.id}/expenses/nope`, {
    headers: asCreator(trip),
  });
  expect(unknown.status()).toBe(404);
  expect(((await unknown.json()) as { code: string }).code).toBe("expense-not-found");
});

test("E2E-37: a deleted expense needs no rate but still fixes the currency", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, Y);
  const expenseId = await makeExpense(request, trip, { ...Y, currency: "USD" }, { amount: 10 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });

  const deleted = await request.delete(`/api/trips/${trip.id}/expenses/${expenseId}`, {
    headers: asCreator(trip),
  });
  expect(deleted.status()).toBe(200);
  expect(await deleted.json()).toEqual({ deleted: true });

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(page.getByText("Everyone is settled up.")).toBeVisible();
  await expect(page.getByText("Missing a rate")).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}/rates`);
  await expect(page.getByText("No other currencies recorded yet.")).toBeVisible();
  await expect(page.getByRole("option", { name: "USD" })).toHaveCount(0);

  const changed = await request.patch(`/api/trips/${trip.id}`, {
    headers: asCreator(trip),
    data: {
      destinationCountry: "Singapore",
      startDate: Y.startDate,
      endDate: Y.endDate,
      fromCurrency: "JPY",
    },
  });
  expect(changed.status()).toBe(409);
  expect(((await changed.json()) as { code: string }).code).toBe("trip-currency-fixed");
});

test("E2E-38: deleting after a settlement shows money owed back", async ({ page, request }) => {
  const trip = await createTrip(request, U);
  const alex = await join(request, trip, "Alex");
  const expenseId = await makeSplitExpense(request, trip, U, {
    amount: 30,
    shares: [{ amount: 15 }, { member: alex, amount: 15 }],
  });
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asMember(alex),
    data: { fromId: alex.participantId, toId: null, amount: 15 },
  });
  expect(settled.status()).toBe(200);
  await seedDevice(page, { createdTrips: [createdEntry(trip, U)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await button(page, "Delete expense").click();
  await button(page, "Yes, delete").click();
  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses`);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Trip creator owes Alex USD 15.00")).toBeVisible();
});

test("ticking a person again previews the split that is saved", async ({ page, request }) => {
  const trip = await createTrip(request, Y);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const expenseId = await makeSplitExpense(request, trip, Y, {
    amount: 1000,
    shares: [{ amount: 333 }, { member: alex, amount: 333 }, { member: blair, amount: 334 }],
    evenSplit: true,
  });
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });
  const expectPreview = async () => {
    for (const [name, amount] of [["Trip creator", "333"], ["Alex", "333"], ["Blair", "334"]]) {
      await expect(splitAmongRow(page, name).getByText(amount, { exact: true })).toBeVisible();
    }
  };
  const retickCreator = async () => {
    const creator = page.getByRole("checkbox", { name: "Trip creator", exact: true });
    await creator.uncheck();
    await creator.check();
  };

  await openEditor(page, trip, expenseId);
  await retickCreator();
  await expectPreview();
  await editorField(page, "Amount").fill("1001");
  await editorField(page, "Amount").fill("1000");
  await expectPreview();
  await saveChanges(page);
  await expect(splitRow(page, "Blair", "334")).toHaveCount(1);

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expect(page.getByRole("checkbox", { name: "Blair", exact: true })).toBeChecked();
  await retickCreator();
  await fillRecordForm(page, "1000");
  await expectPreview();
});

test("a money edit beside a departed share keeps the old netting rule", async ({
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
  const { id: expenseId } = await storedExpense(trip);
  await removeMember(request, trip, alex);

  const response = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
    headers: asCreator(trip),
    data: {
      amount: 1200,
      shares: [
        { participantId: null, amount: 433 },
        { participantId: alex.participantId, amount: 333.33 },
        { participantId: blair.participantId, amount: 433.67 },
      ],
    },
  });

  expect(response.status()).toBe(200);
  expect(await storedExpense(trip)).toMatchObject({ amount: 1200, wholeUnits: false });
  await seedDevice(page, { createdTrips: [createdEntry(trip, Y)] });
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceLine(page, "Alex owes Trip creator JPY 333.33")).toBeVisible();
});
