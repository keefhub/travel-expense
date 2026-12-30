// Acceptance of docs/requirements/retire-solo-intent.md: its §5 and §6 lines, numbered in order.
// The coverage table is in docs/requirements/retire-solo-acceptance.md.
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";
import { encode } from "uqr";
import { writeOldExpense } from "./support/database";
import {
  J,
  STORAGE_KEYS,
  asCreator,
  asMember,
  button,
  createTrip,
  createdEntry,
  handOver,
  join,
  joinedEntry,
  linkOf,
  removeMember,
  seedDevice,
  storedJoined,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const S: TripData & { creatorName: string } = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-03-01",
  endDate: "2026-03-10",
  budget: 1000,
  creatorName: "Ana",
};

const GONE = "This trip is no longer available.";
const REMOVED = "You have been removed from this trip.";
const OWNER_ONLY = "Only the trip owner can do this.";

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
  location?: string;
  description?: string;
  payer?: Participant | null;
  shares?: Share[];
  payers?: Share[];
}

const share = (person: Participant | null, amount: number): Share => ({
  participantId: person?.participantId ?? null,
  amount,
});

/** An expense recorded by the founder: paid by `payer` and, unless split, owed by the payer. */
async function spend(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  {
    amount,
    currency = "SGD",
    category = "Food",
    date = "2026-03-02",
    location = "Bugis",
    description,
    payer = null,
    shares = [share(payer, amount)],
    payers,
  }: NewExpense
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount,
      currency,
      category,
      date,
      paymentMethod: "Cash",
      location,
      ...(description !== undefined && { description }),
      ...(payers ? { payers } : { payerParticipantId: payer?.participantId ?? null }),
      shares,
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** Ana's SGD trip with Ben and Chloe. */
async function group(request: APIRequestContext, data = S) {
  const trip = await createTrip(request, data);
  const ben = await join(request, trip, "Ben");
  const chloe = await join(request, trip, "Chloe");
  return { trip, ben, chloe };
}

async function read(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  suffix: string,
  headers: Record<string, string> = asCreator(trip)
): Promise<Record<string, unknown>> {
  const response = await request.get(`/api/trips/${trip.id}${suffix}`, { headers });
  expect(response.status(), `GET ${suffix}`).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

/** The money and history of a trip, without the owner that a hand-over changes. */
async function money(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string> = asCreator(trip)
) {
  const result: Record<string, unknown> = {};
  for (const suffix of ["/expenses", "/balances", "/exchange-rates"]) {
    const body = await read(request, trip, suffix, headers);
    delete body.ownerId;
    result[suffix] = body;
  }
  return result;
}

// ---- devices ----

const founderDevice = (page: Page, trip: CreatedSharedTrip, data: TripData = S) =>
  seedDevice(page, { createdTrips: [createdEntry(trip, data)] });

const memberDevice = (
  page: Page,
  trip: CreatedSharedTrip,
  member: Participant,
  name: string,
  data: TripData = S
) => seedDevice(page, { joinedTrips: [joinedEntry(trip, member, name, data)] });

/** Another person's device, with its own storage. */
async function newDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

const tripUrl = (trip: CreatedSharedTrip, screen = "") => `/trips/${trip.shareToken}${screen}`;

/** Every app value this device holds. */
const storage = (page: Page) =>
  page.evaluate(
    (keys) => keys.map((key) => window.localStorage.getItem(key)),
    Object.values(STORAGE_KEYS)
  );

// ---- what is on screen ----

const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });
const alert = (page: Page, text: string | RegExp) =>
  page.getByRole("alert").filter({ hasText: text });
const listItem = (page: Page, text: string | RegExp) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: text });
const section = (page: Page, name: string) =>
  page
    .getByRole("main")
    .locator("section")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const categorySelect = (page: Page) => page.getByLabel("Category", { exact: true });

async function download(page: Page, name: string): Promise<{ file: string; text: string }> {
  const pending = page.waitForEvent("download");
  await button(page, name).click();
  const result = await pending;
  return { file: result.suggestedFilename(), text: await readFile(await result.path(), "utf8") };
}

// ---- an old solo trip ----

const OLD = {
  trip: {
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: "2025-03-01",
    endDate: "2025-03-10",
    budget: 100000,
  },
  expenses: [
    {
      id: "e1",
      amount: 1200,
      currency: "JPY",
      category: "Souvenirs",
      date: "2025-03-02",
      paymentMethod: "Cash",
      location: "Tokyo",
    },
    {
      id: "e2",
      amount: 12.5,
      currency: "SGD",
      category: "Food",
      date: "2025-03-03",
      paymentMethod: "Cash",
      location: "Changi",
    },
  ],
  categories: [{ name: "Souvenirs", isDefault: false }],
  exchangeRates: [{ currency: "SGD", rate: 110 }],
};

const OLD_CSV = `\uFEFF${[
  "Date,Category,Currency,Amount,Payment Method,Location,Description",
  "2025-03-02,Souvenirs,JPY,1200,Cash,Tokyo,",
  "2025-03-03,Food,SGD,12.50,Cash,Changi,",
].join("\r\n")}`;

const oldValues = (page: Page) =>
  page.evaluate(
    (keys) => keys.map((key) => window.localStorage.getItem(key)),
    [STORAGE_KEYS.trip, STORAGE_KEYS.expenses, STORAGE_KEYS.categories, STORAGE_KEYS.exchangeRates]
  );

const OLD_STORED = [OLD.trip, OLD.expenses, OLD.categories, OLD.exchangeRates].map((value) =>
  JSON.stringify(value)
);

const oldCard = (page: Page) => heading(page, "Old trip");

// ---- §6 ----

test("E2E-ACC-01: a category a member adds while recording is seen and offered by every member (§6.1)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ben, chloe } = await group(request);
  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip, "/expenses/new"));
  await categorySelect(page).selectOption({ label: "+ Add New" });
  await dialog(page, "Add category").getByLabel("Category name").fill("Ski pass");
  await dialog(page, "Add category").getByRole("button", { name: "Add", exact: true }).click();
  await expect(categorySelect(page)).toHaveValue("Ski pass");
  await page.getByLabel("Amount", { exact: true }).fill("80");
  await page.getByLabel("Date").fill("2026-03-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Niseko");
  await button(page, "Save expense").click();
  await expect(button(page, "Save expense")).toHaveCount(0);

  const owner = await newDevice(browser);
  await founderDevice(owner, trip);
  const other = await newDevice(browser);
  await memberDevice(other, trip, chloe, "Chloe");
  for (const device of [owner, other]) {
    await device.goto(tripUrl(trip, "/expenses"));
    await expect(listItem(device, "Ski pass")).toContainText("Paid by Ben");
    await device.goto(tripUrl(trip, "/categories"));
    await expect(listItem(device, "Ski pass")).toBeVisible();
    await device.goto(tripUrl(trip, "/expenses/new"));
    await expect(categorySelect(device).locator("option", { hasText: "Ski pass" })).toHaveCount(1);
  }
});

test("E2E-ACC-02: a renamed category shows on past expenses, a deleted one stays on them and leaves the choices (§6.2)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ben, chloe } = await group(request);
  await spend(request, trip, { amount: 80, category: "Ski pass" });
  await spend(request, trip, { amount: 30, category: "Boat", date: "2026-03-03" });

  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip, "/categories"));
  await listItem(page, "Ski pass").getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Category name").fill("Lift tickets");
  await button(page, "Save").click();
  await expect(listItem(page, "Lift tickets")).toBeVisible();
  await listItem(page, "Boat").getByRole("button", { name: "Delete" }).click();
  await button(page, "Delete for everyone").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(listItem(page, "Boat")).toHaveCount(0);

  const other = await newDevice(browser);
  await memberDevice(other, trip, chloe, "Chloe");
  await other.goto(tripUrl(trip, "/expenses"));
  await expect(listItem(other, "Lift tickets")).toHaveCount(1);
  await expect(listItem(other, "Boat")).toHaveCount(1);
  await expect(listItem(other, "Ski pass")).toHaveCount(0);

  await other.goto(tripUrl(trip));
  const totals = section(other, "Spending by category").getByRole("listitem");
  await expect(totals.filter({ hasText: "Lift tickets" })).toContainText("SGD 80.00");
  await expect(totals.filter({ hasText: "Boat" })).toContainText("SGD 30.00");
  const csv = await download(other, "Export expenses");
  expect(csv.text).toContain("Lift tickets");
  expect(csv.text).toContain("Boat");
  expect(csv.text).not.toContain("Ski pass");

  await other.goto(tripUrl(trip, "/expenses/new"));
  await expect(categorySelect(other).locator("option", { hasText: "Lift tickets" })).toHaveCount(1);
  await expect(categorySelect(other).locator("option", { hasText: "Boat" })).toHaveCount(0);
  await expect(categorySelect(other).locator("option", { hasText: "Ski pass" })).toHaveCount(0);
});

test("E2E-ACC-03: a member sees the total, the budget left, the totals by category and the recent expenses (§6.3)", async ({
  page,
  request,
}) => {
  const { trip, ben } = await group(request);
  await spend(request, trip, { amount: 60, category: "Food", date: "2026-03-02" });
  await spend(request, trip, { amount: 40, category: "Transport", date: "2026-03-03" });
  await spend(request, trip, {
    amount: 150,
    category: "Accommodation",
    date: "2026-03-04",
    payer: ben,
  });
  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip));

  await expect(section(page, "Total spending")).toContainText("250.00");
  await expect(section(page, "Budget")).toContainText("Remaining: SGD 750.00");
  const totals = section(page, "Spending by category").getByRole("listitem");
  await expect(totals).toHaveCount(3);
  for (const [name, amount] of [
    ["Food", "SGD 60.00"],
    ["Transport", "SGD 40.00"],
    ["Accommodation", "SGD 150.00"],
  ]) {
    await expect(totals.filter({ hasText: name })).toContainText(amount);
  }
  const recent = section(page, "Recent transactions").getByRole("link");
  await expect(recent).toHaveCount(3);
  await expect(recent.nth(0)).toContainText("Accommodation");
  await expect(recent.nth(2)).toContainText("Food");
});

test("E2E-ACC-04: a member downloads every expense with who paid and who shares it (§6.4)", async ({
  page,
  request,
}) => {
  const { trip, ben, chloe } = await group(request);
  await spend(request, trip, {
    amount: 100,
    location: "=HYPERLINK(1)",
    description: "Dinner, with friends",
    payers: [share(null, 60), share(ben, 40)],
    shares: [share(null, 33.33), share(ben, 33.33), share(chloe, 33.34)],
  });
  await spend(request, trip, {
    amount: 1200,
    currency: "JPY",
    category: "Transport",
    date: "2026-03-03",
    payer: chloe,
  });
  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip));

  const csv = await download(page, "Export expenses");
  expect(csv.file).toBe("expenses.csv");
  expect(csv.text).toBe(
    `\uFEFF${[
      "Date,Category,Currency,Amount,Payment Method,Location,Description,Paid by,Split among",
      "2026-03-03,Transport,JPY,1200,Cash,Bugis,,Chloe JPY 1200,Chloe JPY 1200",
      `2026-03-02,Food,SGD,100.00,Cash,'=HYPERLINK(1),"Dinner, with friends",` +
        "Ana SGD 60.00; Ben SGD 40.00,Ana SGD 33.33; Ben SGD 33.33; Chloe SGD 33.34",
    ].join("\r\n")}`
  );
});

test("E2E-ACC-05: after the hand-over the member edits the trip details and the former owner cannot (§6.5)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ben } = await group(request);
  await founderDevice(page, trip);
  await page.goto(tripUrl(trip, "/participants"));
  await listItem(page, "Ben").getByRole("button", { name: "Make owner" }).click();
  await dialog(page, "Make Ben the owner?").getByRole("button", { name: "Make owner" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(listItem(page, "Ben")).toContainText("Owner");

  const bens = await newDevice(browser);
  await memberDevice(bens, trip, ben, "Ben");
  await bens.goto(tripUrl(trip));
  await link(bens, "Edit trip details").click();
  await bens.getByLabel("Budget (optional)").fill("2000");
  await button(bens, "Save changes").click();
  await expect(section(bens, "Budget")).toContainText("Budget: SGD 2000.00");

  await page.goto(tripUrl(trip));
  await expect(section(page, "Budget")).toContainText("Budget: SGD 2000.00");
  await expect(link(page, "Edit trip details")).toHaveCount(0);
  await expect(button(page, "Delete trip")).toHaveCount(0);
  await page.goto(tripUrl(trip, "/edit"));
  await expect(button(page, "Save changes")).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/edit$/);
  const refused = await request.patch(`/api/trips/${trip.id}`, {
    headers: asCreator(trip),
    data: {
      destinationCountry: S.destinationCountry,
      startDate: S.startDate,
      endDate: S.endDate,
      budget: 5,
      fromCurrency: S.currency,
    },
  });
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toMatchObject({ error: OWNER_ONLY });
  expect(await read(request, trip, "")).toMatchObject({ budget: 2000 });
});

test("E2E-ACC-06: the new owner deletes after a warning and every member is told and loses only that trip (§6.6)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ben, chloe } = await group(request);
  const kept = await createTrip(request, J);
  await spend(request, trip, { amount: 30, shares: [share(ben, 30)] });
  await handOver(request, trip, ben);

  const chloes = await newDevice(browser);
  const chloeInKept = await join(request, kept, "Chloe");
  await seedDevice(chloes, {
    joinedTrips: [
      joinedEntry(trip, chloe, "Chloe", S),
      joinedEntry(kept, chloeInKept, "Chloe", J),
    ],
  });
  const anas = await newDevice(browser);
  await founderDevice(anas, trip);

  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip));
  await button(page, "Delete trip").click();
  const warning = dialog(page, "Delete this trip?");
  await expect(warning).toContainText("Deleting is permanent");
  await expect(warning).toContainText("Ben owes Ana SGD 30.00");
  await warning.getByRole("button", { name: "Delete trip" }).click();
  await expect(page).not.toHaveURL(new RegExp(trip.shareToken));
  await expect.poll(() => storedJoined(page)).toEqual([]);

  await chloes.goto(tripUrl(trip));
  await expect(chloes.getByText(GONE)).toBeVisible();
  await expect
    .poll(async () => (await storedJoined(chloes)).map((entry) => entry.tripId))
    .toEqual([kept.id]);
  await anas.goto(tripUrl(trip));
  await expect(anas.getByText(GONE)).toBeVisible();
  await expect
    .poll(() =>
      anas.evaluate(
        (key) => window.localStorage.getItem(key) ?? "[]",
        STORAGE_KEYS.createdTrips
      )
    )
    .toBe("[]");
});

test("E2E-ACC-07: a member shares the invite from the share menu, shows it as a QR code, and a friend joins by it (§6.7)", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const { trip, ben } = await group(request);
  const url = `${new URL(baseURL ?? "").origin}/join/${trip.shareToken}`;
  await page.addInitScript(() => {
    const probe = window as Window & { shared?: unknown[] };
    probe.shared = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: unknown) => {
        probe.shared?.push(data);
        return Promise.resolve();
      },
    });
  });
  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip));

  await button(page, "Share invite").click();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { shared?: unknown[] }).shared))
    .toEqual([{ url }]);

  await button(page, "Show QR code").click();
  const code = page.getByRole("img", { name: "QR code for the invite link" });
  await expect(code).toBeVisible();
  const { data } = encode(url, { ecc: "M", border: 4 });
  const squares = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x},${y}h1v1h-1z` : "")))
    .join("");
  await expect(code.locator("path")).toHaveAttribute("d", squares);

  const friend = await newDevice(browser);
  await friend.goto(url);
  await friend.getByLabel("Your name").fill("Dana");
  await button(friend, "Join").click();
  await expect(friend.getByText("Joined as Dana.")).toBeVisible();
});

test("E2E-ACC-08: neither a new visitor nor a returning one is offered solo mode (§6.8)", async ({
  page,
  request,
  browser,
}) => {
  const soloScreens = ["/expenses/new", "/expenses/e1", "/categories", "/trip/edit"];
  const expectNoSoloChoices = async (device: Page) => {
    // A shared trip's page has its own "Categories" link; the solo one stood in the navigation.
    const navigation = device.getByRole("navigation", { name: "Primary" });
    await expect(navigation.getByRole("link", { name: "Categories" })).toHaveCount(0);
    await expect(device.getByText("Own trip")).toHaveCount(0);
    await expect(device.getByText("Reset app data")).toHaveCount(0);
  };

  // A new visitor: the only setup offered asks for the person's name, for a trip to share.
  await page.goto("/");
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expectNoSoloChoices(page);
  await page.goto("/settings");
  await expect(heading(page, "Settings")).toBeVisible();
  await expect(oldCard(page)).toHaveCount(0);
  await expectNoSoloChoices(page);
  for (const screen of soloScreens) {
    await page.goto(screen);
    await expect(page.getByLabel("Your name"), screen).toBeVisible();
    await expect(button(page, "Save expense")).toHaveCount(0);
  }

  // A returning member lands on their shared trip.
  const { trip, ben } = await group(request);
  const returning = await newDevice(browser);
  await memberDevice(returning, trip, ben, "Ben");
  await returning.goto("/");
  await expect(returning).toHaveURL(new RegExp(`/trips/${trip.shareToken}$`));
  await expect(returning.getByText("Joined as Ben.")).toBeVisible();
  await expectNoSoloChoices(returning);

  // A returning solo traveller can only download or erase what they had.
  const solo = await newDevice(browser);
  await seedDevice(solo, OLD);
  await solo.goto("/");
  await expect(oldCard(solo)).toBeVisible();
  await expectNoSoloChoices(solo);
  await expect(button(solo, "Save expense")).toHaveCount(0);
  await expect(link(solo, "Add expense")).toHaveCount(0);
  for (const screen of soloScreens) {
    await solo.goto(screen);
    await expect(oldCard(solo), screen).toBeVisible();
    await expect(button(solo, "Save expense")).toHaveCount(0);
  }
  await link(solo, "Add Expense").click();
  await expect(oldCard(solo)).toBeVisible();
  await expect(button(solo, "Save expense")).toHaveCount(0);
});

test("E2E-ACC-09: an old solo trip downloads as CSV and is erased only after confirming (§6.9)", async ({
  page,
}) => {
  await seedDevice(page, OLD);
  await page.goto("/");
  expect(await download(page, "Download CSV")).toEqual({ file: "expenses.csv", text: OLD_CSV });
  expect(await oldValues(page)).toEqual(OLD_STORED);

  await button(page, "Erase old trip").click();
  const warning = dialog(page, "Erase old trip?");
  await expect(warning).toContainText("cannot be recovered");
  expect(await oldValues(page)).toEqual(OLD_STORED);
  await warning.getByRole("button", { name: "Erase for good" }).click();
  await expect(oldCard(page)).toHaveCount(0);
  expect(await oldValues(page)).toEqual([null, null, null, null]);
  await page.reload();
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(oldCard(page)).toHaveCount(0);
});

// ---- §5 ----

test("E2E-ACC-10: no access is discarded on a lost connection, a server error or a refusal that confirms nothing (§5.1)", async ({
  page,
  request,
}) => {
  const { trip, ben } = await group(request);
  const other = await createTrip(request, J);
  await seedDevice(page, {
    createdTrips: [createdEntry(other, J)],
    joinedTrips: [joinedEntry(trip, ben, "Ben", S)],
    sharedTripLink: linkOf(other),
  });
  await page.goto(tripUrl(trip));
  await expect(page.getByText("Joined as Ben.")).toBeVisible();
  const held = await storage(page);

  const faults = [
    { name: "no reply", answer: null },
    { name: "server error", answer: { status: 500, json: { error: "x" } } },
    { name: "403 without a code", answer: { status: 403, json: { error: "Not authorized." } } },
    { name: "404 without a code", answer: { status: 404, json: { error: "Trip not found." } } },
  ];
  for (const { name, answer } of faults) {
    await page.route("**/api/trips/**", (route) =>
      answer === null ? route.abort() : route.fulfill(answer)
    );
    for (const url of [
      tripUrl(trip),
      tripUrl(trip, "/categories"),
      tripUrl(trip, "/participants"),
      tripUrl(other),
    ]) {
      await page.goto(url);
      await expect(alert(page, "This trip could not be loaded."), `${name} ${url}`).toBeVisible();
      expect(await storage(page), `${name} ${url}`).toEqual(held);
    }
    await page.unroute("**/api/trips/**");
  }

  // A delete whose reply is lost keeps the owner's access too.
  await page.goto(tripUrl(other));
  await button(page, "Delete trip").click();
  const warning = dialog(page, "Delete this trip?");
  await expect(warning.getByRole("button", { name: "Delete trip" })).toBeEnabled();
  await page.route(`**/api/trips/${other.id}`, (route) => route.abort());
  await warning.getByRole("button", { name: "Delete trip" }).click();
  await expect(warning.getByText("Could not reach the server.")).toBeVisible();
  expect(await storage(page)).toEqual(held);
});

test("E2E-ACC-11: an access saved before this change, a single creator link included, is kept and still manages the trip (§5.2)", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ben } = await group(request);
  // Only the old single link, as an earlier release stored it, beside its solo trip.
  await seedDevice(page, { ...OLD, sharedTripLink: linkOf(trip) });
  await page.goto(tripUrl(trip));
  await expect(link(page, "Edit trip details")).toBeVisible();
  await expect(button(page, "Delete trip")).toBeVisible();

  await page.goto("/settings");
  await button(page, "Erase old trip").click();
  await dialog(page, "Erase old trip?").getByRole("button", { name: "Erase for good" }).click();
  await expect(oldCard(page)).toHaveCount(0);
  expect(
    await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEYS.sharedTripLink)
  ).toBe(JSON.stringify(linkOf(trip)));

  // A created-trip entry saved earlier manages too, while its holder owns the trip.
  const anas = await newDevice(browser);
  await founderDevice(anas, trip);
  await anas.goto(tripUrl(trip));
  await expect(link(anas, "Edit trip details")).toBeVisible();

  await page.goto(tripUrl(trip, "/participants"));
  await listItem(page, "Ben").getByRole("button", { name: "Make owner" }).click();
  await dialog(page, "Make Ben the owner?").getByRole("button", { name: "Make owner" }).click();
  await expect(listItem(page, "Ben")).toContainText("Owner");

  // A list entry and a membership saved earlier open as well.
  const bens = await newDevice(browser);
  await memberDevice(bens, trip, ben, "Ben");
  await bens.goto(tripUrl(trip));
  await expect(link(bens, "Edit trip details")).toBeVisible();
  await anas.reload();
  await expect(link(anas, "View participants")).toBeVisible();
});

test("E2E-ACC-12: handing the trip over changes no payer, share, settlement, balance or history (§5.3)", async ({
  page,
  request,
}) => {
  const { trip, ben, chloe } = await group(request);
  await spend(request, trip, {
    amount: 90,
    shares: [share(null, 30), share(ben, 30), share(chloe, 30)],
  });
  await spend(request, trip, { amount: 40, payer: ben, shares: [share(chloe, 40)] });
  const paid = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    // Chloe owes Ana SGD 60.00 of her 70.00; this pays part of it.
    data: { fromId: chloe.participantId, toId: null, amount: 10 },
  });
  expect(paid.status()).toBe(200);
  const before = await money(request, trip);

  await founderDevice(page, trip);
  const screens = async () => {
    const result: string[] = [];
    for (const screen of ["/expenses", "/balances"]) {
      await page.goto(tripUrl(trip, screen));
      await expect(listItem(page, screen === "/expenses" ? "Paid by" : " owes ").first()).toBeVisible();
      result.push(...(await page.getByRole("main").getByRole("listitem").allInnerTexts()));
    }
    // "Settle" and "Undo" are choices, not figures; keep the words of each row.
    return result.map((row) => row.replace(/\s*(Mark as settled|Settle( up)?|Undo)\s*/g, " ").trim());
  };
  const shownBefore = await screens();

  await handOver(request, trip, chloe);

  expect(await money(request, trip)).toEqual(before);
  expect(await money(request, trip, asMember(chloe))).toEqual(before);
  expect(await screens()).toEqual(shownBefore);
});

test("E2E-ACC-13: a trip keeps exactly one owner against leaving, removal, a second hand-over and two at once (§5.4)", async ({
  page,
  request,
}) => {
  const { trip, ben, chloe } = await group(request);
  const outsider = await join(request, await createTrip(request, J), "Eve");
  const put = (headers: Record<string, string>, ownerId: string) =>
    request.put(`/api/trips/${trip.id}/owner`, { headers, data: { ownerId } });
  const ownerNow = async () => (await read(request, trip, "/participants")).ownerId;

  // The founder owns a new trip, and cannot leave it while they do.
  const left = await request.delete(`/api/trips/${trip.id}/participants/__creator__`, {
    headers: asCreator(trip),
  });
  expect(left.status()).toBe(409);
  expect(await left.json()).toMatchObject({ code: "owner-stays" });
  await read(request, trip, "");

  expect((await put(asCreator(trip), outsider.participantId)).ok()).toBe(false);
  expect(await ownerNow()).toBeUndefined();

  // Two hand-overs at once: one wins, the other is refused.
  const replies = await Promise.all([
    put(asCreator(trip), ben.participantId),
    put(asCreator(trip), chloe.participantId),
  ]);
  expect(replies.map((reply) => reply.status()).sort()).toEqual([200, 403]);
  const winnerIsBen = replies[0].status() === 200;
  const [owner, ownerName, loser] = winnerIsBen
    ? [ben, "Ben", chloe]
    : [chloe, "Chloe", ben];
  expect(await ownerNow()).toBe(owner.participantId);

  // Nobody else can take it, and the owner cannot leave or be removed.
  expect((await put(asMember(loser), loser.participantId)).status()).toBe(403);
  for (const headers of [asMember(owner), asCreator(trip)]) {
    const gone = await request.delete(`/api/trips/${trip.id}/participants/${owner.participantId}`, {
      headers,
    });
    expect(gone.ok()).toBe(false);
  }
  expect(await ownerNow()).toBe(owner.participantId);

  await memberDevice(page, trip, owner, ownerName);
  await page.goto(tripUrl(trip, "/participants"));
  await expect(listItem(page, ownerName)).toContainText("Owner");
  await expect(listItem(page, /Owner/)).toHaveCount(1);
  await expect(button(page, "Leave")).toHaveCount(0);
  await expect(listItem(page, ownerName).getByRole("button", { name: "Remove" })).toHaveCount(0);
});

test("E2E-ACC-14: a person who is not on the trip can neither read nor change anything in it (§5.5)", async ({
  page,
  request,
}) => {
  const { trip, ben, chloe } = await group(request);
  const expenseId = await spend(request, trip, { amount: 50, category: "Ski pass" });
  const elsewhere = await createTrip(request, J);
  const eve = await join(request, elsewhere, "Eve");
  await spend(request, trip, { amount: 30, shares: [share(ben, 30)] });
  // A payment on record, so that there is one a stranger could try to undo.
  const payment = { fromId: ben.participantId, toId: null, amount: 10 };
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: payment,
  });
  expect(settled.status()).toBe(200);
  const [settlement] = ((await settled.json()) as { settlements: { id: string }[] }).settlements;
  const newExpense = {
    amount: 5,
    currency: "SGD",
    category: "Food",
    date: "2026-03-02",
    paymentMethod: "Cash",
    location: "Bugis",
    payerParticipantId: null,
    shares: [share(null, 5)],
  };
  await memberDevice(page, trip, chloe, "Chloe");
  await page.goto(tripUrl(trip, "/categories"));
  await expect(listItem(page, "Ski pass")).toBeVisible();
  await removeMember(request, trip, chloe);

  const state = async () => ({
    trip: await read(request, trip, ""),
    people: await read(request, trip, "/participants"),
    categories: await read(request, trip, "/categories"),
    invite: await read(request, trip, "/invite"),
    money: await money(request, trip),
  });
  const before = await state();

  const calls: [string, string, unknown?][] = [
    ["GET", ""],
    ["PATCH", "", { destinationCountry: "Japan", startDate: S.startDate, endDate: S.endDate }],
    ["DELETE", ""],
    ["GET", "/participants"],
    ["DELETE", `/participants/${ben.participantId}`],
    ["PUT", "/owner", { ownerId: ben.participantId }],
    ["GET", "/invite"],
    ["POST", "/regenerate"],
    ["GET", "/unsettled"],
    ["GET", "/categories"],
    ["POST", "/categories", { name: "Intruder", retryKey: "k1" }],
    ["PATCH", "/categories", { from: "Ski pass", to: "Mine" }],
    ["DELETE", "/categories", { name: "Ski pass" }],
    ["GET", "/expenses"],
    ["POST", "/expenses", newExpense],
    ["GET", `/expenses/${expenseId}`],
    ["PATCH", `/expenses/${expenseId}`, { ...newExpense, version: 0 }],
    ["POST", "/settlements", payment],
    ["POST", `/settlements/${settlement.id}/undo`],
    ["PATCH", `/participants/${ben.participantId}`, { name: "Intruder" }],
    ["DELETE",`/expenses/${expenseId}`, { version: 0 }],
    ["GET", "/balances"],
    ["GET", "/exchange-rates"],
    ["PUT", "/exchange-rates", { currency: "JPY", rate: 9 }],
  ];
  const strangers: Record<string, string>[] = [
    {},
    { "x-participant-token": "forged" },
    { "x-creator-token": "forged" },
    asMember(chloe),
    asMember(eve),
    asCreator(elsewhere),
  ];
  const requests: [string, string, unknown?][] = [
    ...calls.map(([method, suffix, data]): [string, string, unknown?] => [
      method,
      `/api/trips/${trip.id}${suffix}`,
      data,
    ]),
    ["GET", `/api/join/membership/${trip.id}`],
  ];
  for (const headers of strangers) {
    for (const [method, url, data] of requests) {
      const response = await request.fetch(url, { method, headers, data });
      const what = `${method} ${url} ${JSON.stringify(headers)}`;
      // Refused for who is asking, not because the route or the thing is missing.
      expect([401, 403], what).toContain(response.status());
      expect(await response.text(), what).not.toContain("Ski pass");
    }
  }
  expect(await state()).toEqual(before);

  // The removed person's open screen is refused and shows nothing of the trip.
  await listItem(page, "Ski pass").getByRole("button", { name: "Delete" }).click();
  await button(page, "Delete for everyone").click();
  await expect(page.getByText(REMOVED)).toBeVisible();
  await expect(page.getByText("Ski pass")).toHaveCount(0);
  expect(await state()).toEqual(before);
});

test("E2E-ACC-15: expenses, splits, settlements and balances stored before the change read the same (§5.6)", async ({
  page,
  request,
}) => {
  const { trip, ben } = await group(request);
  await writeOldExpense(
    trip,
    "SGD",
    60,
    [
      [null, "Ana", 30],
      [ben, "Ben", 30],
    ],
    { fromId: ben.participantId, amount: 10 }
  );
  // Names a device added before trips had categories of their own.
  await spend(request, trip, { amount: 8, category: "Souvenirs" });
  await spend(request, trip, { amount: 2, category: " souvenirs " });
  const before = await money(request, trip);
  expect(await read(request, trip, "")).not.toHaveProperty("ownerId");

  await founderDevice(page, trip);
  await page.goto(tripUrl(trip, "/categories"));
  await expect(listItem(page, /souvenirs/i)).toHaveCount(1);
  await page.goto(tripUrl(trip, "/balances"));
  await expect(listItem(page, " owes ")).toContainText("Ben owes Ana SGD 20.00");
  await expect(listItem(page, " paid ")).toContainText("SGD 10.00");
  await page.goto(tripUrl(trip));
  await expect(section(page, "Total spending")).toContainText("70.00");

  // A category added afterwards writes no expense.
  const added = await request.post(`/api/trips/${trip.id}/categories`, {
    headers: asCreator(trip),
    data: { name: "Ski pass", retryKey: "k-old" },
  });
  expect(added.status()).toBe(200);
  expect(await money(request, trip)).toEqual(before);
});

test("E2E-ACC-16: old solo data stays through cancelling, leaving, a new trip and damage until confirmed (§5.7)", async ({
  page,
  request,
  browser,
}) => {
  await seedDevice(page, OLD);
  await page.goto("/settings");
  const warning = dialog(page, "Erase old trip?");

  await button(page, "Erase old trip").click();
  await warning.getByRole("button", { name: "Cancel" }).click();
  await expect(warning).toHaveCount(0);
  await button(page, "Erase old trip").click();
  await page.keyboard.press("Escape");
  await expect(warning).toHaveCount(0);
  await button(page, "Erase old trip").click();
  await page.reload();
  await expect(oldCard(page)).toBeVisible();
  expect(await oldValues(page)).toEqual(OLD_STORED);

  await page.goto("/trip/new");
  await page.getByLabel("Your name").fill("Ana");
  await page.getByLabel("Destination country").selectOption("Japan");
  await page.getByLabel("Start date").fill("2026-10-01");
  await page.getByLabel("End date").fill("2026-10-10");
  await page.getByRole("main").locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/trips\//);
  expect(await oldValues(page)).toEqual(OLD_STORED);

  // Data that cannot be read is kept and no erase is offered.
  const damaged = await newDevice(browser);
  await damaged.addInitScript((key) => {
    window.localStorage.setItem(key, "{damaged");
  }, STORAGE_KEYS.expenses);
  await damaged.goto("/settings");
  await expect(damaged.getByText("The old trip on this device cannot be read.")).toBeVisible();
  await expect(button(damaged, "Erase old trip")).toHaveCount(0);
  const trip = await createTrip(request, J);
  await damaged.goto(`/join/${trip.shareToken}`);
  await damaged.getByLabel("Your name").fill("Dana");
  await button(damaged, "Join").click();
  await expect(damaged.getByText("Joined as Dana.")).toBeVisible();
  expect(
    await damaged.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEYS.expenses)
  ).toBe("{damaged");
});

test("E2E-ACC-17: a hand-over, a category change and a delete sent twice are each applied once (§5.8)", async ({
  page,
  request,
}) => {
  const { trip, ben } = await group(request);
  await spend(request, trip, { amount: 10, category: "Boat" });
  const send = async (
    method: string,
    suffix: string,
    headers: Record<string, string>,
    data?: unknown
  ) =>
    (await request.fetch(`/api/trips/${trip.id}${suffix}`, { method, headers, data })).status();
  const names = async () =>
    (await read(request, trip, "/categories", asMember(ben))).categories as string[];
  const count = async (name: string) => (await names()).filter((n) => n === name).length;

  for (let i = 0; i < 2; i++) {
    expect(await send("PUT", "/owner", asCreator(trip), { ownerId: ben.participantId })).toBe(200);
  }
  expect((await read(request, trip, "/participants")).ownerId).toBe(ben.participantId);

  for (let i = 0; i < 2; i++) {
    const add = { name: "Ski pass", retryKey: "same-key" };
    expect(await send("POST", "/categories", asMember(ben), add)).toBe(200);
  }
  expect(await count("Ski pass")).toBe(1);
  for (let i = 0; i < 2; i++) {
    const rename = { from: "Boat", to: "Ferry" };
    expect(await send("PATCH", "/categories", asMember(ben), rename)).toBe(200);
  }
  expect([await count("Boat"), await count("Ferry")]).toEqual([0, 1]);
  for (let i = 0; i < 2; i++) {
    expect(await send("DELETE", "/categories", asMember(ben), { name: "Ski pass" })).toBe(200);
  }
  expect(await count("Ski pass")).toBe(0);

  // Two taps on "Delete trip" send one delete; a repeat finds the trip gone.
  const deletes: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "DELETE") deletes.push(sent.url());
  });
  await memberDevice(page, trip, ben, "Ben");
  await page.goto(tripUrl(trip));
  await button(page, "Delete trip").click();
  const confirm = dialog(page, "Delete this trip?").getByRole("button", { name: "Delete trip" });
  await expect(confirm).toBeEnabled();
  await confirm.dblclick();
  await expect.poll(() => storedJoined(page)).toEqual([]);
  expect(deletes).toHaveLength(1);
  const again = await request.delete(`/api/trips/${trip.id}`, { headers: asMember(ben) });
  expect(again.status()).toBe(404);
  expect(await again.json()).toMatchObject({ code: "trip-gone" });
});

test("E2E-ACC-18: the invite goes to no other company, and the share menu and QR code carry only the join address (§5.9)", async ({
  page,
  request,
  context,
  baseURL,
}) => {
  const { trip, ben } = await group(request);
  const origin = new URL(baseURL ?? "").origin;
  const url = `${origin}/join/${trip.shareToken}`;
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const elsewhere: string[] = [];
  await context.route(
    (target) => target.origin !== origin && target.protocol.startsWith("http"),
    (route) => {
      elsewhere.push(route.request().url());
      return route.abort();
    }
  );
  await page.addInitScript(() => {
    const probe = window as Window & { shared?: unknown[] };
    probe.shared = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: unknown) => {
        probe.shared?.push(data);
        return Promise.resolve();
      },
    });
  });
  await memberDevice(page, trip, ben, "Ben");
  // Also from a page inside the trip: what is shared is never that page's address.
  await page.goto(`${tripUrl(trip)}?from=chat#top`);

  await button(page, "Share invite").click();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { shared?: unknown[] }).shared))
    .toEqual([{ url }]);
  await button(page, "Show QR code").click();
  const code = page.getByRole("img", { name: "QR code for the invite link" });
  const { data } = encode(url, { ecc: "M", border: 4 });
  await expect(code.locator("path")).toHaveAttribute(
    "d",
    data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x},${y}h1v1h-1z` : "")))
      .join("")
  );
  await button(page, "Copy link").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  expect(elsewhere).toEqual([]);
});

test("E2E-ACC-19: yen without a rate is never shown or downloaded as the trip's currency (§5.10)", async ({
  page,
  request,
}) => {
  const { trip, ben, chloe } = await group(request);
  await spend(request, trip, { amount: 30, shares: [share(ben, 30)] });
  await spend(request, trip, {
    amount: 1500,
    currency: "JPY",
    category: "Transport",
    shares: [share(chloe, 1500)],
  });
  await founderDevice(page, trip);
  await page.goto(tripUrl(trip));

  const total = section(page, "Total spending");
  await expect(total).toContainText("SGD 30.00");
  await expect(total).toContainText("JPY 1500");
  await expect(total).toContainText("Missing a rate for JPY");
  await expect(section(page, "Budget")).toContainText("Remaining: SGD 970.00");
  await expect(section(page, "Spending by category")).not.toContainText("1500");
  await expect(page.getByRole("main")).not.toContainText(/SGD 15[03]0/);

  const csv = await download(page, "Export expenses");
  expect(csv.text).toContain(",JPY,1500,");
  expect(csv.text).not.toMatch(/SGD[, ]1500/);

  await button(page, "Delete trip").click();
  const warning = dialog(page, "Delete this trip?");
  await expect(warning).toContainText("Balances are incomplete. Missing a rate for JPY.");
  await expect(warning).toContainText("Ben owes Ana SGD 30.00");
  await expect(warning).toContainText("Chloe owes Ana JPY 1500");
  await expect(warning).not.toContainText("SGD 1500");
});

test("E2E-ACC-20: no test is skipped, narrowed or expected to fail to get the suite through (§5.11)", async () => {
  const specs = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".ts")
  );
  const muted = /\b(test|describe)(\.describe)?\.(skip|only|fixme|fail)\s*\(/;
  for (const file of specs) {
    expect(readFileSync(path.join(__dirname, file), "utf8"), file).not.toMatch(muted);
  }
});
