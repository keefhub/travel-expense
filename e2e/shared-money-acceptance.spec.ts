// Acceptance of docs/requirements/shared-money-intent.md: its §5 and §6 lines, numbered in order.
// The coverage table is in docs/requirements/shared-money-acceptance.md.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  J,
  STORAGE_KEYS,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  fillTripSetup,
  join,
  joinedEntry,
  linkOf,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const S: TripData = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2027-03-01",
  endDate: "2027-03-10",
};

const REMOVED = "You have been removed from this trip.";
const NOT_YOURS = "Only the two people involved or the trip creator can do this.";

// ---- people, expenses and reading the server ----

interface Share {
  participantId: string | null;
  amount: number;
}

interface NewExpense {
  amount: number;
  currency?: string;
  category?: string;
  date?: string;
  payer: string | null;
  shares: Share[];
  payers?: Share[];
}

const share = (person: Participant | null, amount: number): Share => ({
  participantId: person?.participantId ?? null,
  amount,
});

const expenseBody = ({
  amount,
  currency = "SGD",
  category = "Food",
  date = "2027-03-02",
  payer,
  shares,
  payers,
}: NewExpense) => ({
  amount,
  currency,
  category,
  date,
  paymentMethod: "Cash",
  location: "Bugis",
  payerParticipantId: payer,
  shares,
  ...(payers && { payers }),
});

async function addExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  expense: NewExpense
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: expenseBody(expense),
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** Ana and Ben on a SGD trip, one expense of SGD 50 that Ana paid and Ben owes. */
async function createDebt(request: APIRequestContext) {
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const expenseId = await addExpense(request, trip, {
    amount: 50,
    payer: ana.participantId,
    shares: [share(ben, 50)],
  });
  return { trip, ana, ben, expenseId };
}

/** Everything a member can read of a trip, as the server answers its creator. */
async function snapshot(request: APIRequestContext, trip: CreatedSharedTrip) {
  const read = async (suffix: string) => {
    const response = await request.get(`/api/trips/${trip.id}${suffix}`, {
      headers: asCreator(trip),
    });
    expect(response.status(), suffix).toBe(200);
    return (await response.json()) as unknown;
  };
  return {
    trip: await read(""),
    participants: await read("/participants"),
    expenses: await read("/expenses"),
    rates: await read("/exchange-rates"),
    balances: await read("/balances"),
  };
}

interface StoredExpense {
  id: string;
  amount: number;
  shares: { amount: number }[];
  payers: { name: string; amount: number }[];
}

async function expensesOf(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<StoredExpense[]> {
  const response = await request.get(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { expenses: StoredExpense[] }).expenses;
}

const sum = (entries: { amount: number }[]) =>
  Math.round(entries.reduce((total, entry) => total + entry.amount * 100, 0)) / 100;

async function expectSumsAddUp(request: APIRequestContext, trip: CreatedSharedTrip) {
  for (const expense of await expensesOf(request, trip)) {
    expect(sum(expense.shares), "shares").toBe(expense.amount);
    expect(sum(expense.payers), "amounts paid").toBe(expense.amount);
  }
}

// ---- devices ----

const asMemberDevice = (
  page: Page,
  trip: CreatedSharedTrip,
  member: Participant,
  name: string,
  data: TripData = S
) => seedDevice(page, { joinedTrips: [joinedEntry(trip, member, name, data)] });

const asCreatorDevice = (page: Page, trip: CreatedSharedTrip, data: TripData = S) =>
  seedDevice(page, { createdTrips: [createdEntry(trip, data)] });

/** Another person's device, with its own storage. */
async function newDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

const tripUrl = (trip: CreatedSharedTrip, screen = "") =>
  `/trips/${trip.shareToken}${screen}`;

const readStorage = (page: Page, key: string) =>
  page.evaluate((name) => window.localStorage.getItem(name), key);

// ---- what is on screen ----

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const alert = (page: Page, text: string | RegExp) =>
  page.getByRole("alert").filter({ hasText: text });

const listItem = (page: Page, text: string | RegExp) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: text });
const expenseRows = (page: Page) => listItem(page, "Paid by");
const balanceRows = (page: Page) => listItem(page, " owes ");
const historyRows = (page: Page) => listItem(page, " paid ");

/** A row of a list of people on the details screen: the name, then the figure. */
const personRow = (page: Page, name: string, figure: string) =>
  listItem(page, new RegExp(`^${name}\\s*${figure.replace(".", "\\.")}$`));

const amountBox = (page: Page) => page.getByLabel("Amount", { exact: true });
const paidBox = (page: Page, name: string) => page.getByLabel(`${name} paid`, { exact: true });
const tickPaid = (page: Page, name: string) =>
  page.getByRole("group", { name: "Amounts paid" }).getByLabel(name, { exact: true }).check();

async function openBalances(page: Page, trip: CreatedSharedTrip) {
  await page.goto(tripUrl(trip, "/balances"));
  await expect(heading(page, "Balances")).toBeVisible({ timeout: 30_000 });
}

async function fillExpense(page: Page, amount: string) {
  await amountBox(page).fill(amount);
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2027-03-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Bugis");
}

async function settle(page: Page, debtor: string, amount?: string) {
  await balanceRows(page)
    .filter({ hasText: `${debtor} owes` })
    .getByRole("button", { name: "Settle", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  if (amount !== undefined) await dialog.getByLabel("Amount to settle").fill(amount);
  await dialog.getByRole("button", { name: "Settle", exact: true }).click();
}

/** Lets the next request of this method reach the server, and loses its reply. */
async function loseReply(page: Page, pathEnd: string, method: string) {
  let lost = false;
  await page.route(
    (url) => url.pathname.endsWith(pathEnd),
    async (route) => {
      if (lost || route.request().method() !== method) return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort();
    }
  );
}

// ---- definition of done ----

test("E2E-ACC-01: a new user completes trip setup and lands on a shared trip whose link can be copied and used (§6.1)", async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await fillTripSetup(page, J);
  await button(page, "Start tracking").click();

  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  await expect(heading(page, "Japan")).toBeVisible();
  await button(page, "Copy link").click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  const shareLink = await page.evaluate(() => navigator.clipboard.readText());
  await expect(page.getByText(shareLink, { exact: true })).toBeVisible();

  const friend = await newDevice(browser);
  await friend.goto(shareLink);
  await friend.getByLabel("Your name").fill("Ben");
  await button(friend, "Join").click();
  await expect(friend.getByText("Joined as Ben.")).toBeVisible();
  await expect(heading(friend, "Japan")).toBeVisible();
});

test("E2E-ACC-02: a user who has a trip creates another and switches between both (§6.2)", async ({
  page,
}) => {
  await page.goto("/");
  await fillTripSetup(page, J);
  await button(page, "Start tracking").click();
  await expect(heading(page, "Japan")).toBeVisible();
  const first = page.url();

  await link(page, "New trip").click();
  await fillTripSetup(page, { ...S, destinationCountry: "Thailand" });
  await button(page, "Start tracking").click();
  await expect(heading(page, "Thailand")).toBeVisible();
  const second = page.url();
  expect(second).not.toBe(first);

  const switchTo = async (country: string) => {
    await button(page, "Switch trip").click();
    await page.getByRole("dialog").getByRole("link").filter({ hasText: country }).click();
  };
  await switchTo("Japan");
  await expect(page).toHaveURL(first);
  await expect(heading(page, "Japan")).toBeVisible();
  await expect(button(page, "Copy link")).toBeVisible();

  await switchTo("Thailand");
  await expect(page).toHaveURL(second);
  await expect(heading(page, "Thailand")).toBeVisible();
});

test("E2E-ACC-03: a member changes their name and the members list and past expenses show it to everyone (§6.3)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ana, ben, expenseId } = await createDebt(request);
  await asMemberDevice(page, trip, ben, "Ben");

  await page.goto(tripUrl(trip, "/participants"));
  await button(page, "Change name").click();
  await page.getByLabel("Your name").fill("Benji");
  await button(page, "Save name").click();
  await expect(listItem(page, "Benji")).toHaveCount(1);

  const other = await newDevice(browser);
  await asMemberDevice(other, trip, ana, "Ana");
  await other.goto(tripUrl(trip, "/participants"));
  await expect(listItem(other, "Benji")).toHaveCount(1);
  await expect(listItem(other, /^Ben$/)).toHaveCount(0);

  await other.goto(tripUrl(trip, `/expenses/${expenseId}`));
  await expect(personRow(other, "Benji", "50.00")).toHaveCount(1);
  await openBalances(other, trip);
  await expect(balanceRows(other)).toContainText("Benji owes Ana SGD 50.00");
});

test("E2E-ACC-04: the creator changes the dates and budget and a member sees it, and a member cannot change them (§6.4)", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request, J);
  const sam = await join(request, trip, "Sam");
  await asCreatorDevice(page, trip, J);

  await page.goto(tripUrl(trip));
  await link(page, "Edit trip details").click();
  await page.getByLabel("End date").fill("2026-10-15");
  await page.getByLabel("Budget (optional)").fill("350000");
  await button(page, "Save changes").click();
  await expect(page).toHaveURL(tripUrl(trip));
  await expect(page.getByText("15 days")).toBeVisible();

  const member = await newDevice(browser);
  await asMemberDevice(member, trip, sam, "Sam", J);
  const expectNewDetails = async () => {
    await expect(member.getByText("2026-10-01 to 2026-10-15")).toBeVisible();
    await expect(member.getByText("15 days")).toBeVisible();
    await expect(member.getByText("Budget: JPY 350000")).toBeVisible();
  };
  await member.goto(tripUrl(trip));
  await expectNewDetails();
  await expect(link(member, "Edit trip details")).toHaveCount(0);

  await member.goto(tripUrl(trip, "/edit"));
  await expect(member).not.toHaveURL(/\/edit$/);
  await expect(button(member, "Save changes")).toHaveCount(0);

  const refused = await request.patch(`/api/trips/${trip.id}`, {
    headers: asMember(sam),
    data: {
      destinationCountry: "Japan",
      startDate: "2026-10-01",
      endDate: "2026-10-03",
      budget: 1,
      fromCurrency: "JPY",
    },
  });
  expect(refused.status()).toBe(403);
  await member.goto(tripUrl(trip));
  await expectNewDetails();
});

test("E2E-ACC-05: a member enters a rate and the incomplete balances become complete for everyone (§6.5)", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request, J);
  const sam = await join(request, trip, "Sam");
  await addExpense(request, trip, {
    amount: 30,
    currency: "USD",
    payer: null,
    shares: [share(sam, 30)],
  });
  await asMemberDevice(page, trip, sam, "Sam", J);

  await openBalances(page, trip);
  await expect(page.getByText("Balances are incomplete. Missing a rate for USD.")).toBeVisible();
  await link(page, "Enter exchange rates").click();
  await page.getByLabel("Rate (1 USD = ? JPY)").fill("150");
  await button(page, "Save exchange rate").click();
  await expect(page.getByText("Exchange rate saved.")).toBeVisible();

  await openBalances(page, trip);
  await expect(balanceRows(page)).toContainText("Sam owes Trip creator JPY 4500");
  await expect(page.getByText("Balances are incomplete.")).toHaveCount(0);

  const creator = await newDevice(browser);
  await asCreatorDevice(creator, trip, J);
  await openBalances(creator, trip);
  await expect(balanceRows(creator)).toContainText("Sam owes Trip creator JPY 4500");
});

test("E2E-ACC-06: a member opens a list of all the trip's expenses and opens each one (§6.6)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, "Ana");
  const expenses = [
    { amount: 11, category: "Food", date: "2027-03-01" },
    { amount: 22, category: "Transport", date: "2027-03-03" },
    { amount: 33, category: "Shopping", date: "2027-03-02" },
  ];
  for (const expense of expenses) {
    await addExpense(request, trip, {
      ...expense,
      payer: ana.participantId,
      shares: [share(ana, expense.amount)],
    });
  }
  await asMemberDevice(page, trip, ana, "Ana");

  await page.goto(tripUrl(trip));
  await link(page, "Expenses").click();
  await expect(expenseRows(page)).toHaveCount(3);
  await expect(expenseRows(page)).toContainText(["SGD 22.00", "SGD 33.00", "SGD 11.00"]);

  for (const { amount, category } of expenses) {
    await expenseRows(page).filter({ hasText: category }).getByRole("link").click();
    await expect(heading(page, "Expense details")).toBeVisible();
    await expect(page.getByText(`SGD ${amount}.00`)).toBeVisible();
    await expect(page.getByText(category, { exact: true })).toBeVisible();
    await link(page, "Back to expenses").click();
    await expect(expenseRows(page)).toHaveCount(3);
  }
});

test("E2E-ACC-07: an edited amount, category and date show in the list and balances, with who edited (§6.7)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ana, ben, expenseId } = await createDebt(request);
  await asMemberDevice(page, trip, ben, "Ben");

  await page.goto(tripUrl(trip, `/expenses/${expenseId}`));
  await button(page, "Edit expense").click();
  await amountBox(page).fill("80");
  await page.getByLabel("Ben share").fill("80");
  await page.getByLabel("Category").selectOption("Transport");
  await page.getByLabel("Date").fill("2027-03-05");
  await button(page, "Save changes").click();
  await expect(page.getByText("Last edited by Ben.")).toBeVisible();

  const other = await newDevice(browser);
  await asMemberDevice(other, trip, ana, "Ana");
  await other.goto(tripUrl(trip, "/expenses"));
  await expect(expenseRows(other)).toHaveCount(1);
  for (const text of ["SGD 80.00", "Transport", "2027-03-05"]) {
    await expect(expenseRows(other)).toContainText(text);
  }
  await expenseRows(other).getByRole("link").click();
  await expect(other.getByText("Last edited by Ben.")).toBeVisible();
  await openBalances(other, trip);
  await expect(balanceRows(other)).toContainText("Ben owes Ana SGD 80.00");
});

test("E2E-ACC-08: a member deletes an expense after confirming and it leaves the list and the balances (§6.8)", async ({
  page,
  request,
}) => {
  const { trip, ana, ben, expenseId } = await createDebt(request);
  await addExpense(request, trip, {
    amount: 7,
    category: "Transport",
    payer: ana.participantId,
    shares: [share(ben, 7)],
  });
  await asMemberDevice(page, trip, ben, "Ben");

  await page.goto(tripUrl(trip, `/expenses/${expenseId}`));
  await button(page, "Delete expense").click();
  await expect(heading(page, "Delete this expense?")).toBeVisible();
  await button(page, "Cancel").click();
  expect(await expensesOf(request, trip)).toHaveLength(2);

  await button(page, "Delete expense").click();
  await button(page, "Yes, delete").click();
  await expect(page).toHaveURL(tripUrl(trip, "/expenses"));
  await expect(expenseRows(page)).toHaveCount(1);
  await expect(expenseRows(page)).toContainText("SGD 7.00");
  await openBalances(page, trip);
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 7.00");
});

test("E2E-ACC-09: a bill two people paid is recorded and the balances credit each for what they paid (§6.9)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await join(request, trip, "Alex");
  await join(request, trip, "Ben");
  const cara =await join(request, trip, "Cara");
  await asMemberDevice(page, trip, cara, "Cara");

  await page.goto(tripUrl(trip));
  await link(page, "Add expense").click();
  await fillExpense(page, "90");
  await page.getByLabel("Several people paid").check();
  await tickPaid(page, "Alex");
  await paidBox(page, "Alex").fill("60");
  await tickPaid(page, "Ben");
  await paidBox(page, "Ben").fill("30");
  // The creator is left out of the split: three people owe 30 each.
  await page
    .getByRole("group", { name: "Split among" })
    .getByLabel("Trip creator", { exact: true })
    .uncheck();
  await button(page, "Save expense").click();

  await expect(heading(page, "Expense details")).toBeVisible();
  await expect(personRow(page, "Alex", "SGD 60.00")).toHaveCount(1);
  await expect(personRow(page, "Ben", "SGD 30.00")).toHaveCount(1);
  await openBalances(page, trip);
  await expect(balanceRows(page)).toHaveCount(1);
  await expect(balanceRows(page)).toContainText("Cara owes Alex SGD 30.00");});

test("E2E-ACC-10: payer amounts that do not add up to the total are refused with a plain message (§6.10)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  await join(request, trip, "Ben");
  await asMemberDevice(page, trip, alex, "Alex");

  await page.goto(tripUrl(trip, "/expenses/new"));
  await fillExpense(page, "90");
  await page.getByLabel("Several people paid").check();
  await tickPaid(page, "Alex");
  await paidBox(page, "Alex").fill("60");
  await tickPaid(page, "Ben");

  for (const ben of ["29.99", "30.01"]) {
    await paidBox(page, "Ben").fill(ben);
    await button(page, "Save expense").click();
    await expect(alert(page, "The amounts paid must add up to SGD 90.00")).toBeVisible();
    await expect(paidBox(page, "Alex")).toHaveValue("60");
    await expect(paidBox(page, "Ben")).toHaveValue(ben);
    expect(await expensesOf(request, trip)).toEqual([]);
  }

  await paidBox(page, "Ben").fill("30");
  await button(page, "Save expense").click();
  await expect(heading(page, "Expense details")).toBeVisible();
  expect(await expensesOf(request, trip)).toHaveLength(1);
});

test("E2E-ACC-11: one of the two people undoes a settlement, the balance returns and the history shows it as undone (§6.11)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ana, ben } = await createDebt(request);
  await asMemberDevice(page, trip, ben, "Ben");

  await openBalances(page, trip);
  await settle(page, "Ben");
  await expect(balanceRows(page)).toHaveCount(0);

  const other = await newDevice(browser);
  await asMemberDevice(other, trip, ana, "Ana");
  await openBalances(other, trip);
  await button(other, "Undo").click();
  await button(other, "Yes, undo").click();

  await expect(balanceRows(other)).toContainText("Ben owes Ana SGD 50.00");
  await expect(historyRows(other)).toHaveCount(1);
  await expect(historyRows(other)).toContainText("Undone by Ana");

  await page.reload();
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 50.00");
  await expect(historyRows(page)).toContainText("Undone by Ana");
});

test("E2E-ACC-12: a third member cannot settle or undo a settlement between two others (§6.12)", async ({
  page,
  request,
}) => {
  const { trip, ana, ben } = await createDebt(request);
  const dev = await join(request, trip, "Dev");
  const settlements = `/api/trips/${trip.id}/settlements`;
  const payment = { fromId: ben.participantId, toId: ana.participantId, amount: 20 };
  const paid = await request.post(settlements, { headers: asMember(ben), data: payment });
  expect(paid.status()).toBe(200);
  const [entry] = ((await paid.json()) as { settlements: { id: string }[] }).settlements;
  const before = await snapshot(request, trip);

  await asMemberDevice(page, trip, dev, "Dev");
  await openBalances(page, trip);
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 30.00");
  await expect(historyRows(page)).toContainText("Ben paid Ana");
  await expect(button(page, "Settle")).toHaveCount(0);
  await expect(button(page, "Undo")).toHaveCount(0);

  for (const reply of [
    await request.post(settlements, { headers: asMember(dev), data: payment }),
    await request.post(`${settlements}/${entry.id}/undo`, { headers: asMember(dev) }),
  ]) {
    expect(reply.status()).toBe(403);
    expect(((await reply.json()) as { error: string }).error).toBe(NOT_YOURS);
  }
  expect(await snapshot(request, trip)).toEqual(before);
});

test("E2E-ACC-13: a yen expense split three ways shows whole yen that add up to the total (§6.13)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, J);
  const alex = await join(request, trip, "Alex");
  await join(request, trip, "Blair");
  await asMemberDevice(page, trip, alex, "Alex", J);

  await page.goto(tripUrl(trip, "/expenses/new"));
  await fillExpense(page, "1000");
  await button(page, "Save expense").click();
  await expect(heading(page, "Expense details")).toBeVisible();

  await expect(listItem(page, /^(Trip creator|Alex|Blair)\s*333$/)).toHaveCount(2);
  await expect(listItem(page, /^(Trip creator|Alex|Blair)\s*334$/)).toHaveCount(1);

  await openBalances(page, trip);
  await expect(balanceRows(page)).toHaveCount(2);
  for (const row of await balanceRows(page).all()) {
    await expect(row).toContainText(/JPY 33[34](?![.\d])/);
  }
});

// ---- hard constraints ----

test("E2E-ACC-14: a server error, a lost connection or an unconfirmed refusal discards no saved access (§5.1)", async ({
  page,
  request,
}) => {
  const old = await createTrip(request, S);
  const created = await createTrip(request, J);
  const joined = await createTrip(request, { ...S, destinationCountry: "Thailand", currency: "THB" });
  const sam = await join(request, joined, "Sam");
  const entry = joinedEntry(joined, sam, "Sam", {
    ...S,
    destinationCountry: "Thailand",
    currency: "THB",
  });
  await seedDevice(page, {
    sharedTripLink: linkOf(old),
    createdTrips: [createdEntry(created, J)],
    joinedTrips: [entry],
  });
  const tokens = [old.creatorToken, created.creatorToken, sam.participantToken];
  const stored = async () =>
    [
      await readStorage(page, STORAGE_KEYS.sharedTripLink),
      await readStorage(page, STORAGE_KEYS.createdTrips),
      await readStorage(page, STORAGE_KEYS.joinedTrips),
    ].join("\n");

  const isTripApi = (url: URL) =>
    url.pathname.startsWith("/api/trips/") || url.pathname.startsWith("/api/join/");
  const failures = [
    { status: 500, json: { error: "x" } },
    { status: 403, json: { error: "x" } },
    { status: 404, json: { error: "x" } },
    null, // the connection is lost
  ];

  for (const trip of [old, created, joined]) {
    for (const failure of failures) {
      await page.route(isTripApi, (route) =>
        failure === null ? route.abort() : route.fulfill(failure)
      );
      await page.goto(tripUrl(trip));
      await expect(page.getByText("This trip could not be loaded.")).toBeVisible({
        timeout: 30_000,
      });
      for (const token of tokens) expect(await stored()).toContain(token);
      await page.unroute(isTripApi);
      await button(page, "Retry").click();
      await expect(link(page, "Add expense")).toBeVisible();
    }
  }
  for (const token of tokens) expect(await stored()).toContain(token);
});

test("E2E-ACC-15: an access saved before this change survives a new trip and a reset, and still works (§5.2)", async ({
  page,
  request,
}) => {
  // As the earlier app saved it: a solo trip, its private expense and one creator link.
  const old = await createTrip(request, J);
  await join(request, old, "Sam");
  const solo = {
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: J.startDate,
    endDate: J.endDate,
  };
  await seedDevice(page, {
    trip: solo,
    expenses: [
      {
        id: "private-1",
        amount: 1234,
        currency: "JPY",
        category: "Food",
        date: J.startDate,
        paymentMethod: "Cash",
        location: "Ueno",
      },
    ],
    sharedTripLink: linkOf(old),
  });
  const expectStillCreator = async () => {
    await page.goto(tripUrl(old));
    await expect(heading(page, "Japan")).toBeVisible();
    await expect(button(page, "Copy link")).toBeVisible();
    await link(page, "Manage participants").click();
    await expect(listItem(page, "Sam").getByRole("button", { name: "Remove" })).toBeVisible();
  };
  const storedLink = async () =>
    JSON.parse((await readStorage(page, STORAGE_KEYS.sharedTripLink)) ?? "null") as unknown;

  await expectStillCreator();

  await page.goto("/trip/new");
  await fillTripSetup(page, S);
  await button(page, "Start tracking").click();
  await expect(heading(page, "Singapore")).toBeVisible();
  expect(await storedLink()).toEqual(linkOf(old));
  expect(await readStorage(page, STORAGE_KEYS.expenses)).toContain("private-1");
  await expectStillCreator();

  await page.goto("/settings");
  await button(page, "Reset app data").click();
  await page.getByRole("button", { name: /^Delete (private|all app) data$/ }).click();
  await expect(page).not.toHaveURL(/settings/);
  expect(await storedLink()).toEqual(linkOf(old));
  await expectStillCreator();});

test("E2E-ACC-16: rows stored before the migrations read the same, and later changes elsewhere leave them so (§5.3)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, J);
  const alex = await join(request, trip, "Alex");
  const db = await localDatabase();
  let expenseId = "";
  try {
    // Written without any column this goal added.
    const row = await db.expense.create({
      data: {
        tripId: trip.id,
        amount: 1000,
        currency: "JPY",
        category: "Food",
        date: new Date("2026-10-02"),
        paymentMethod: "Cash",
        location: "Ueno",
        payerName: "Trip creator",
        shares: {
          create: [
            { name: "Trip creator", amount: 333.33 },
            {
              participantId: alex.participantId,
              participantIdSnapshot: alex.participantId,
              name: "Alex",
              amount: 666.67,
            },
          ],
        },
      },
      select: { id: true },
    });
    expenseId = row.id;
    await db.settlement.create({
      data: { tripId: trip.id, fromId: alex.participantId, toId: null, amount: 100 },
      select: { id: true },
    });
  } finally {
    await db.$disconnect();
  }
  await asMemberDevice(page, trip, alex, "Alex", J);

  const expectAsStored = async (creator: string) => {
    await page.goto(tripUrl(trip, `/expenses/${expenseId}`));
    await expect(page.getByText("JPY 1000", { exact: true })).toBeVisible();
    await expect(personRow(page, creator, "333.33")).toHaveCount(1);
    await expect(personRow(page, "Alex", "666.67")).toHaveCount(1);
    await openBalances(page, trip);
    await expect(balanceRows(page)).toHaveCount(1);
    await expect(balanceRows(page)).toContainText(`Alex owes ${creator} JPY 566.67`);
    await expect(historyRows(page)).toHaveCount(1);
    await expect(historyRows(page)).toContainText("JPY 100");
  };
  await expectAsStored("Trip creator");

  // Attempt to move them: name the creator, add and delete another expense, edit the category only.
  const named = await request.patch(`/api/trips/${trip.id}/participants/__creator__`, {
    headers: asCreator(trip),
    data: { name: "Amira" },
  });
  expect(named.status()).toBe(200);
  const extra = await addExpense(request, trip, {
    amount: 500,
    currency: "JPY",
    date: "2026-10-03",
    payer: null,
    shares: [share(null, 500)],
  });
  const deleted = await request.delete(`/api/trips/${trip.id}/expenses/${extra}`, {
    headers: asCreator(trip),
  });
  expect(deleted.status()).toBe(200);
  await page.goto(tripUrl(trip, `/expenses/${expenseId}`));
  await button(page, "Edit expense").click();
  await page.getByLabel("Category").selectOption("Transport");
  await button(page, "Save changes").click();
  await expect(page.getByText("Last edited by Alex.")).toBeVisible();

  await expectAsStored("Amira");
});

test("E2E-ACC-17: a person who is not a member can neither read nor change anything in the trip (§5.4)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ana, ben, expenseId } = await createDebt(request);
  const gone = await join(request, trip, "Gone");
  await removeMember(request, trip, gone);
  const other = await createTrip(request, S);
  const outsider = await join(request, other, "Olly");
  const paid = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asMember(ben),
    data: { fromId: ben.participantId, toId: ana.participantId, amount: 5 },
  });
  expect(paid.status()).toBe(200);
  const [entry] = ((await paid.json()) as { settlements: { id: string }[] }).settlements;
  const before = await snapshot(request, trip);

  const change = expenseBody({ amount: 1, payer: ana.participantId, shares: [share(ben, 1)] });
  const attempts: [string, "get" | "post" | "put" | "patch" | "delete", object?][] = [
    ["", "get"],
    [
      "",
      "patch",
      { destinationCountry: "Japan", startDate: S.startDate, endDate: S.endDate, fromCurrency: "SGD" },
    ],
    ["", "delete"],
    ["/participants", "get"],
    [`/participants/${ben.participantId}`, "patch", { name: "Hacked" }],
    [`/participants/${ben.participantId}`, "delete"],
    ["/expenses", "get"],
    ["/expenses", "post", change],
    [`/expenses/${expenseId}`, "get"],
    [`/expenses/${expenseId}`, "patch", change],
    [`/expenses/${expenseId}`, "delete"],
    ["/exchange-rates", "get"],
    ["/exchange-rates", "put", { currency: "USD", rate: 9 }],
    ["/balances", "get"],
    [
      "/settlements",
      "post",
      { fromId: ben.participantId, toId: ana.participantId, amount: 5 },
    ],
    [`/settlements/${entry.id}/undo`, "post"],
    ["/regenerate", "post"],
  ];
  const callers: Record<string, string>[] = [
    {},
    asMember(gone),
    asMember(outsider),
    asCreator(other),
    { "x-creator-token": "forged", "x-participant-token": "forged" },
  ];
  for (const headers of callers) {
    for (const [suffix, method, data] of attempts) {
      const reply = await request[method](`/api/trips/${trip.id}${suffix}`, { headers, data });
      const what = `${method} ${suffix} ${Object.keys(headers).join()}`;
      expect(reply.status(), what).toBe(403);
      expect(Object.keys((await reply.json()) as object).sort(), what).not.toContain("expenses");
    }
    // The read a joined device makes of the trip's details, budget included.
    const membership = await request.get(`/api/join/membership/${trip.id}`, { headers });
    expect(membership.status(), `membership ${Object.keys(headers).join()}`).toBe(403);
    expect(await membership.text()).not.toContain(S.destinationCountry);
  }
  expect(await snapshot(request, trip)).toEqual(before);

  // What the two people see: a stranger is sent away, a removed member is told.
  for (const screen of ["", "/expenses", `/expenses/${expenseId}`, "/balances", "/participants", "/rates"]) {
    await page.goto(tripUrl(trip, screen));
    await expect(page.getByLabel("Destination country"), screen).toBeVisible();
    await expect(page.getByText("Ana", { exact: true }), screen).toHaveCount(0);
    await expect(page.getByText("SGD 50.00"), screen).toHaveCount(0);
  }
  const removed = await newDevice(browser);
  await asMemberDevice(removed, trip, gone, "Gone");
  await removed.goto(tripUrl(trip, "/expenses"));
  await expect(removed.getByText(REMOVED)).toBeVisible();
  await expect(expenseRows(removed)).toHaveCount(0);
});

test("E2E-ACC-18: an edit that leaves the shares or the amounts paid short of the total is refused and nothing changes (§5.5)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  const ben = await join(request, trip, "Ben");
  const paidByTwo: NewExpense = {
    amount: 90,
    payer: alex.participantId,
    payers: [share(alex, 60), share(ben, 30)],
    shares: [share(alex, 45), share(ben, 45)],
  };
  const expenseId = await addExpense(request, trip, paidByTwo);
  const before = await snapshot(request, trip);
  await asMemberDevice(page, trip, alex, "Alex");

  await page.goto(tripUrl(trip, `/expenses/${expenseId}`));
  await button(page, "Edit expense").click();
  await amountBox(page).fill("100");
  await button(page, "Save changes").click();
  await expect(alert(page, "The amounts paid must add up to SGD 100.00")).toBeVisible();
  await expect(alert(page, "The amounts must add up to the total.")).toBeVisible();
  await expect(amountBox(page)).toHaveValue("100");

  const bodies: NewExpense[] = [
    { ...paidByTwo, payers: [share(alex, 60), share(ben, 29.99)] },
    { ...paidByTwo, shares: [share(alex, 45), share(ben, 45.01)] },
    { ...paidByTwo, amount: 100 },
  ];
  for (const body of bodies) {
    for (const reply of [
      await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
        headers: asMember(alex),
        data: expenseBody(body),
      }),
      await request.post(`/api/trips/${trip.id}/expenses`, {
        headers: asMember(alex),
        data: expenseBody(body),
      }),
    ]) {
      expect(reply.status(), JSON.stringify(body)).toBe(400);
    }
  }
  expect(await snapshot(request, trip)).toEqual(before);
  await expectSumsAddUp(request, trip);
});

test("E2E-ACC-19: a payment, an edit and an undo sent again after a lost reply are each applied once (§5.6)", async ({
  page,
  request,
}) => {
  const { trip, ben, expenseId } = await createDebt(request);
  await asMemberDevice(page, trip, ben, "Ben");

  // The payment.
  await openBalances(page, trip);
  await loseReply(page, "/settlements", "POST");
  await settle(page, "Ben", "20");
  await expect(alert(page, "Could not reach the server.")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await settle(page, "Ben", "20");
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 30.00");
  await expect(historyRows(page)).toHaveCount(1);

  // The edit.
  await page.goto(tripUrl(trip, `/expenses/${expenseId}`));
  await button(page, "Edit expense").click();
  await amountBox(page).fill("70");
  await page.getByLabel("Ben share").fill("70");
  await loseReply(page, `/expenses/${expenseId}`, "PATCH");
  await button(page, "Save changes").click();
  await expect(alert(page, "Your change was not saved.")).toBeVisible();
  await button(page, "Save changes").click();
  await expect(button(page, "Edit expense")).toBeVisible();
  await expect(page.getByText("SGD 70.00")).toBeVisible();
  // Taken as the same edit, not refused as one made over a newer version.
  await expect(alert(page, "This expense has changed.")).toHaveCount(0);
  const expenses = await expensesOf(request, trip);
  expect(expenses.map((e) => e.amount)).toEqual([70]);

  // The undo.
  await openBalances(page, trip);
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 50.00");
  await loseReply(page, "/undo", "POST");
  await button(page, "Undo").click();
  await button(page, "Yes, undo").click();
  await expect(alert(page, "The undo could not be confirmed.")).toBeVisible();
  await button(page, "Yes, undo").click();
  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText("Undone by Ben");
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 70.00");
});

test("E2E-ACC-20: an old budget or a rate typed for the old currency never appears under the new one (§5.7)", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request, J);
  const sam = await join(request, trip, "Sam");
  const saved = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asMember(sam),
    data: { currency: "USD", rate: 150 },
  });
  expect(saved.status()).toBe(200);

  const member = await newDevice(browser);
  await asMemberDevice(member, trip, sam, "Sam", J);
  await member.goto(tripUrl(trip, "/rates"));
  await expect(member.getByLabel("Rate (1 USD = ? JPY)")).toHaveValue("150");

  await asCreatorDevice(page, trip, J);
  await page.goto(tripUrl(trip, "/edit"));
  await page.getByLabel("Destination country").selectOption("Singapore");
  await button(page, "Save changes").click();
  await expect(heading(page, "Change the trip currency?")).toBeVisible();
  await button(page, "Change currency").click();
  await expect(page.getByText("Currency: SGD")).toBeVisible();
  await expect(page.getByText(/Budget/)).toHaveCount(0);

  await member.getByLabel("Rate (1 USD = ? JPY)").fill("148");
  await button(member, "Save exchange rate").click();
  await expect(alert(member, "The trip currency has changed. Nothing was saved.")).toBeVisible();
  await expect(member.getByText("No other currencies recorded yet.")).toBeVisible();
  await member.goto(tripUrl(trip));
  await expect(member.getByText("Currency: SGD")).toBeVisible();
  await expect(member.getByText(/Budget|200000/)).toHaveCount(0);
});

test("E2E-ACC-21: a recorded trip cannot move currency, and amounts typed in one currency are not kept under another (§5.7)", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const alex = await join(request, trip, "Alex");
  await join(request, trip, "Ben");
  await asCreatorDevice(page, trip);

  await page.goto(tripUrl(trip, "/expenses/new"));
  await fillExpense(page, "90");
  await page.getByLabel("Currency", { exact: true }).selectOption("MYR");
  await page.getByLabel("Several people paid").check();
  await tickPaid(page, "Alex");
  await paidBox(page, "Alex").fill("60");
  await tickPaid(page, "Ben");
  await paidBox(page, "Ben").fill("30");
  await page.getByLabel("Currency", { exact: true }).selectOption("SGD");
  await expect(paidBox(page, "Alex")).toHaveValue("");
  await expect(paidBox(page, "Ben")).toHaveValue("");

  await addExpense(request, trip, {
    amount: 40,
    payer: alex.participantId,
    shares: [share(alex, 40)],
  });
  const other = await page.context().newPage();
  await other.goto(tripUrl(trip, "/edit"));
  await other.getByLabel("Destination country").selectOption("Japan");
  await button(other, "Save changes").click();
  const confirm = button(other, "Change currency");
  await expect(
    confirm.or(alert(other, "The trip currency cannot change once an expense exists."))
  ).toBeVisible();
  if (await confirm.isVisible()) await confirm.click();
  await expect(
    alert(other, "The trip currency cannot change once an expense exists.")
  ).toBeVisible();
  await other.goto(tripUrl(trip, "/expenses"));
  await expect(expenseRows(other)).toContainText("SGD 40.00");
  await expect(other.getByText(/JPY/)).toHaveCount(0);
});

// How many tests each end-to-end file held when this goal began (merge b74a3c3).
const TESTS_BEFORE: Record<string, number> = {
  "redesign.spec.ts": 6,
  "009-dashboard-show-more.spec.ts": 2,
  "010-categories.spec.ts": 4,
  "016-generate-shareable-trip-link.spec.ts": 11,
  "017-join-a-shared-trip-via-link.spec.ts": 17,
  "018-switch-between-multiple-trips.spec.ts": 14,
  "019-manage-trip-participants.spec.ts": 10,
  "020-attribute-an-expense-to-payer-and-split.spec.ts": 17,
  "021-view-trip-balances.spec.ts": 10,
  "022-settle-up-a-balance.spec.ts": 10,
  "keep-trip-access.spec.ts": 31,
  "patched-framework-fresh-install.spec.ts": 7,
  "record-shared-money-once.spec.ts": 22,
  "reliable-expense-entry.spec.ts": 12,
  "safe-country-change.spec.ts": 22,
  "safety-batch-acceptance.spec.ts": 28,
  "safety-batch-design.spec.ts": 12,
  "safety-batch-thermos-b1.spec.ts": 7,
  "safety-batch-thermos-b2.spec.ts": 2,
  "safety-batch-thermos-b3.spec.ts": 2,
  "safety-batch-thermos-b4.spec.ts": 2,
  "warn-before-affecting-friends.spec.ts": 21,
};

// That they pass is shown by running the whole suite; this refuses dropping or muting one to get there.
test("E2E-ACC-22: no earlier end-to-end test was removed, skipped or expected to fail (§5.8)", async () => {
  for (const [file, count] of Object.entries(TESTS_BEFORE)) {
    const source = readFileSync(path.join(__dirname, file), "utf8");
    expect(source.match(/^\s*test\(/gm)?.length ?? 0, file).toBeGreaterThanOrEqual(count);
  }
  const muted = /\btest(?:\s*\.\s*\w+)*\s*\.\s*(?:skip|fixme|only|fail)\s*\(/;
  const offenders = readdirSync(__dirname)
    .filter((file) => file.endsWith(".spec.ts"))
    .filter((file) => muted.test(readFileSync(path.join(__dirname, file), "utf8")));
  expect(offenders).toEqual([]);
});
