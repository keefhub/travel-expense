// Setting up a trip: the form, what the server accepts, and what a new trip leaves alone.
import { test, expect, type Page, type Route } from "@playwright/test";
import {
  barLink,
  FRANCE,
  J,
  alertWith,
  countCreates,
  createTrip,
  createdEntry,
  deleteTrip,
  fillTripSetup,
  join,
  joinedEntry,
  linkOf,
  newDevice,
  reply,
  seedDevice,
  storedJson,
  type TripData,
} from "./support/sharedTrips";

const J_NO_BUDGET: TripData = { ...J, budget: undefined };
const TRIP_URL = /\/trips\/[^/]+$/;
const NOT_CREATED = "The trip could not be created. Try again.";
const NO_REPLY = "Could not reach the server. Check your connection and try again.";
const CANNOT_SAVE =
  "The trip could not be saved on this device. Local storage may be full or unavailable.";

const setupHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Set up your trip" });
const startButton = (page: Page) => page.getByRole("button", { name: "Start tracking" });
const tripHeading = (page: Page, name = "Japan") =>
  page.getByRole("main").getByRole("heading", { level: 1, name, exact: true });
const mainLink = (page: Page, name: string) =>
  page.getByRole("main").getByRole("link", { name, exact: true });

interface StoredCreatedTrip {
  tripId: string;
  shareToken: string;
  creatorToken: string;
  trip: Record<string, unknown>;
}

const createdTripsOf = async (page: Page): Promise<StoredCreatedTrip[]> =>
  ((await storedJson(page, "createdTrips")) ?? []) as StoredCreatedTrip[];

/** Fills the form on screen, submits it and waits for the new trip's page. */
async function submitSetup(page: Page, data: TripData = J): Promise<void> {
  await fillTripSetup(page, data);
  await startButton(page).click();
  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page, data.destinationCountry)).toBeVisible();
}

async function expectFormHolds(page: Page, data: TripData = J): Promise<void> {
  await expect(page.getByLabel("Your name")).toHaveValue("Amira");
  await expect(page.getByLabel("Destination country")).toHaveValue(data.destinationCountry);
  await expect(page.getByLabel("Start date")).toHaveValue(data.startDate);
  await expect(page.getByLabel("End date")).toHaveValue(data.endDate);
  await expect(page.getByLabel("Budget (optional)")).toHaveValue(String(data.budget));
}

/** What a device of the earlier app holds besides the shared trips. */
const OLD_DATA = {
  trip: FRANCE,
  expenses: [
    {
      id: "p-expense",
      amount: 1200,
      currency: "USD",
      category: "Souvenirs",
      date: "2026-02-02",
      paymentMethod: "Cash",
      location: "Paris",
    },
  ],
  exchangeRates: [{ currency: "USD", rate: 150 }],
  categories: [{ name: "Souvenirs", isDefault: false }],
};

const OLD_KEYS = ["trip", "expenses", "exchangeRates", "categories", "sharedTripLink"] as const;

const oldValues = async (page: Page) =>
  Object.fromEntries(
    await Promise.all(OLD_KEYS.map(async (key) => [key, await storedJson(page, key)] as const))
  );

test("the server refuses a new trip with an unsupported country, dates or budget", async ({
  request,
}) => {
  const post = async (data: Record<string, unknown>) =>
    reply(await request.post("/api/trips", { data }));

  for (const wrong of [
    { startDate: "2026-10-01", endDate: "2026-09-30" },
    { budget: 0 },
    { budget: -5 },
    { budget: 0.4 },
    { budget: 0.99 },
    { destinationCountry: "Singapore", budget: 0.009 },
    { budget: 1000000000001 },
    { budget: 1e308 },
    { destinationCountry: "Atlantis" },
  ]) {
    expect(await post({ ...J, ...wrong }), JSON.stringify(wrong)).toEqual({
      status: 400,
      body: { error: "Invalid trip data." },
    });
  }

  const oneDay = await post({ ...J_NO_BUDGET, endDate: J.startDate });
  expect(oneDay.status).toBe(201);
});

test("setup on an empty device lands on a shared trip and points the bottom bar at it", async ({
  page,
}) => {
  await page.goto("/");
  await expect(setupHeading(page)).toBeVisible();
  await expect(barLink(page, "Home")).toBeVisible();
  await expect(barLink(page, "Categories")).toHaveCount(0);
  await submitSetup(page);

  const main = page.getByRole("main");
  await expect(main.getByText("2026-10-01 to 2026-10-10")).toBeVisible();
  await expect(main.getByText(/\b10 days\b/)).toBeVisible();
  await expect(main.getByText("Currency: JPY")).toBeVisible();
  await expect(main.getByText("Budget: JPY 200000")).toBeVisible();
  for (const name of ["Add expense", "View balances", "Manage participants", "New trip"]) {
    await expect(mainLink(page, name)).toBeVisible();
  }
  await expect(main.getByRole("heading", { name: "Share link", exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Copy link", exact: true })).toBeVisible();

  const path = new URL(page.url()).pathname;
  await expect(barLink(page, "Home")).toHaveAttribute("href", path);
  await expect(barLink(page, "Add Expense")).toHaveAttribute("href", `${path}/expenses/new`);
  await expect(
    page.getByRole("navigation", { name: "Trip" }).getByRole("link", { name: "Categories" })
  ).toHaveAttribute("href", `${path}/categories`);
  await expect(barLink(page, "Categories")).toHaveCount(0);

  const entries = await createdTripsOf(page);
  expect(entries).toHaveLength(1);
  expect(`/trips/${entries[0].shareToken}`).toBe(path);
  expect(entries[0].trip).toStrictEqual({
    id: entries[0].tripId,
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: "2026-10-01",
    endDate: "2026-10-10",
  });
  expect(await storedJson(page, "trip")).toBeNull();

  // The creator is on the trip by name: listed, and offered as payer and in the split.
  await mainLink(page, "Manage participants").click();
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows).toHaveCount(1);
  await expect(rows.getByText("Amira", { exact: true })).toBeVisible();
  await expect(rows.getByText("Trip creator", { exact: true })).toBeVisible();
  await page.goto(`${path}/expenses/new`);
  await expect(page.getByLabel("Payer").getByRole("option")).toHaveText(["Amira"]);
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: "Amira" })).toBeVisible();
});

test("a trip set up without a budget has none", async ({ page, request }) => {
  await page.goto("/");
  await submitSetup(page, J_NO_BUDGET);

  await expect(mainLink(page, "Add expense")).toBeVisible();
  await expect(page.getByRole("main").getByText(/budget|remaining/i)).toHaveCount(0);
  const [entry] = await createdTripsOf(page);
  const server = await request.get(`/api/trips/${entry.tripId}`, {
    headers: { "x-creator-token": entry.creatorToken },
  });
  expect(server.status()).toBe(200);
  expect(await server.json()).toStrictEqual({
    id: entry.tripId,
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: "2026-10-01",
    endDate: "2026-10-10",
  });
});

test("a one-day trip, the largest budget and dates far from today are accepted", async ({
  page,
}) => {
  await page.goto("/");
  await submitSetup(page, { ...J, endDate: "2026-10-01", budget: 500 });

  const main = page.getByRole("main");
  await expect(main.getByText(/\b1 day\b/)).toBeVisible();
  await expect(main.getByText("Budget: JPY 500", { exact: true })).toBeVisible();

  await page.goto("/trip/new");
  await submitSetup(page, {
    ...J,
    startDate: "2000-01-01",
    endDate: "2099-12-31",
    budget: 99999999,
  });

  await expect(main.getByText("2000-01-01 to 2099-12-31")).toBeVisible();
  await expect(main.getByText("Budget: JPY 99999999", { exact: true })).toBeVisible();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await expect(main.getByRole("status")).toHaveCount(0);
});

test("invalid input shows a field message and creates nothing", async ({ page }) => {
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page, { ...J, startDate: "2026-10-10", endDate: "2026-10-01" });
  await startButton(page).click();
  await expect(page.getByText("End date cannot be earlier than the start date.")).toBeVisible();

  await page.getByLabel("End date").fill("2026-10-12");
  for (const budget of ["0", "-5", "abc"]) {
    await page.getByLabel("Budget (optional)").fill(budget);
    await startButton(page).click();
    await expect(page.getByText("Enter a budget greater than 0."), budget).toBeVisible();
  }
  for (const [budget, message] of [
    ["0x10", "Use only digits and a point. Write the number like 1000 or 1.5."],
    ["1e3", "Use only digits and a point. Write the number like 1000 or 1.5."],
    ["0.4", "Enter a budget of at least 1."],
    ["0.99", "Enter a budget of at least 1."],
    ["1000000000001", "Enter a budget of 1,000,000,000,000 or less."],
    ["9".repeat(400), "Enter a budget of 1,000,000,000,000 or less."],
  ]) {
    await page.getByLabel("Budget (optional)").fill(budget);
    await startButton(page).click();
    await expect(page.getByText(message), budget).toBeVisible();
  }

  await expect(page).toHaveURL("/");
  expect(creates).toEqual([]);
  expect(await storedJson(page, "createdTrips")).toBeNull();
});

test("two taps on Start tracking create one trip", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/trips", async (route) => {
    await held;
    await route.continue();
  });
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page);

  const submit = page.locator('button[type="submit"]');
  await submit.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });

  await expect(submit).toHaveText("Working...");
  await expect(submit).toBeDisabled();
  expect(await storedJson(page, "createdTrips")).toBeNull();
  release();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page)).toBeVisible();
  expect(creates).toHaveLength(1);
  expect(await createdTripsOf(page)).toHaveLength(1);
});

test("a creation that fails says so, keeps the input and everything saved, and can be sent again", async ({
  page,
  request,
}) => {
  const old = await createTrip(request);
  const before = { ...OLD_DATA, sharedTripLink: linkOf(old) };
  await seedDevice(page, before);
  await page.goto("/trip/new");
  await fillTripSetup(page);

  const failures: [string, (route: Route) => Promise<void>][] = [
    [NOT_CREATED, (route) => route.fulfill({ status: 500, json: { error: "x" } })],
    [NOT_CREATED, (route) => route.fulfill({ status: 403, json: { code: "not-a-member" } })],
    [NO_REPLY, (route) => route.abort()],
  ];
  for (const [message, answer] of failures) {
    await page.route("**/api/trips", answer);
    await startButton(page).click();

    await expect(alertWith(page, message)).toHaveText(message);
    await expect(startButton(page)).toBeEnabled();
    await expectFormHolds(page);
    expect(await storedJson(page, "createdTrips")).toBeNull();
    expect(await oldValues(page)).toEqual(before);
    await page.unroute("**/api/trips");
  }

  await startButton(page).click();
  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page)).toBeVisible();
  expect(await createdTripsOf(page)).toHaveLength(1);
  expect(await oldValues(page)).toEqual(before);
});

test("a device that cannot save sends nothing, says so and loses nothing", async ({
  page,
  request,
}) => {
  const before = { ...OLD_DATA, sharedTripLink: linkOf(await createTrip(request)) };
  await seedDevice(page, before);
  const creates = countCreates(page);
  await page.goto("/trip/new");
  await fillTripSetup(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("QuotaExceededError");
    };
  });
  await startButton(page).click();

  await expect(alertWith(page, CANNOT_SAVE)).toHaveText(CANNOT_SAVE);
  await expectFormHolds(page);
  await expect(page).toHaveURL("/trip/new");
  expect(creates).toEqual([]);
  expect(await oldValues(page)).toEqual(before);
});

test("a trip that cannot be remembered is reported and the form stays", async ({ page }) => {
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (key === "travel-expense:created-trips") throw new DOMException("QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await startButton(page).click();

  await expect(alertWith(page, CANNOT_SAVE)).toHaveText(CANNOT_SAVE);
  expect(creates).toHaveLength(1);
  await expect(page).toHaveURL("/");
  await expectFormHolds(page);
});

test("the browser warns before a filled setup form is lost, a name alone included", async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.accept();
  });
  const name = page.getByLabel("Your name");
  const destination = page.getByLabel("Destination country");
  const budget = page.getByLabel("Budget (optional)");

  // The untouched form asks nothing, also once it has shown what is missing.
  await page.goto("/");
  await startButton(page).click();
  await expect(page.getByText("Enter a start date.")).toBeVisible();
  await budget.click();
  await page.reload();
  await expect(destination).toHaveValue("");
  expect(dialogs).toEqual([]);

  // A click first: the browser only warns on a page the user has touched.
  await name.click();
  await name.pressSequentially("Amira");
  await page.reload();
  await expect(name).toHaveValue("");
  expect(dialogs).toEqual(["beforeunload"]);

  await destination.selectOption("Japan");
  await budget.click();
  await budget.fill("200000");
  await page.reload();
  await expect(destination).toHaveValue("");
  await expect(budget).toHaveValue("");
  expect(dialogs).toEqual(["beforeunload", "beforeunload"]);

  // Leaving by the bottom bar is allowed.
  await destination.selectOption("Japan");
  await barLink(page, "Settings").click();
  await expect(page).toHaveURL("/settings");
  await expect(page.getByRole("main").getByLabel("Theme")).toBeVisible();
});

test("two tabs that set up the same trip each create one", async ({ page, context }) => {
  const second = await context.newPage();
  await page.goto("/");
  await second.goto("/");
  await expect(setupHeading(page)).toBeVisible();
  await expect(setupHeading(second)).toBeVisible();

  await submitSetup(page);
  await submitSetup(second);

  expect(await createdTripsOf(second)).toHaveLength(2);
});

test("a new trip deletes nothing: the first one stays open to its friends and its creator", async ({
  page,
  request,
  browser,
}) => {
  const first = await createTrip(request);
  const mei = await join(request, first, "Mei");
  const before = { ...OLD_DATA, sharedTripLink: linkOf(first) };
  await seedDevice(page, before);
  const deletes: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "DELETE") deletes.push(sent.url());
  });

  // The form shows at once: nothing is deleted, so nothing is asked.
  await page.goto("/trip/new");
  await expect(setupHeading(page)).toBeVisible();
  await submitSetup(page, FRANCE);

  expect(deletes).toEqual([]);
  expect(await oldValues(page)).toEqual(before);
  await page.goto(`/trips/${first.shareToken}`);
  await expect(page.getByText(`/join/${first.shareToken}`)).toBeVisible();

  const friend = await newDevice(browser, { joinedTrips: [joinedEntry(first, mei, "Mei")] });
  await friend.goto(`/trips/${first.shareToken}`);
  await expect(tripHeading(friend)).toBeVisible();
  await friend.context().close();
});

test("an old shared trip that is already gone does not block a new one", async ({
  page,
  request,
}) => {
  const old = await createTrip(request);
  await deleteTrip(request, old);
  const before = { ...OLD_DATA, sharedTripLink: linkOf(old) };
  await seedDevice(page, before);

  await page.goto("/trip/new");
  await submitSetup(page);

  expect(await oldValues(page)).toEqual(before);
});

test("what another tab saves while the form is open or being sent is not touched", async ({
  page,
  request,
}) => {
  const other = await createTrip(request);
  const write = (values: Record<string, unknown>) =>
    page.evaluate((entries) => {
      for (const [key, value] of Object.entries(entries)) {
        window.localStorage.setItem(key, JSON.stringify(value));
      }
    }, values);
  let held: Route | undefined;
  await page.route("**/api/trips", (route) => {
    held = route;
  });
  await page.goto("/");
  await fillTripSetup(page);

  await write({
    "travel-expense:trip": OLD_DATA.trip,
    "travel-expense:expenses": OLD_DATA.expenses,
    "travel-expense:exchange-rates": OLD_DATA.exchangeRates,
    "travel-expense:categories": OLD_DATA.categories,
  });
  await startButton(page).click();
  await expect.poll(() => held).toBeDefined();
  await write({ "travel-expense:shared-trip-link": linkOf(other) });
  await held?.continue();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page)).toBeVisible();
  expect(await createdTripsOf(page)).toHaveLength(1);
  expect(await oldValues(page)).toEqual({ ...OLD_DATA, sharedTripLink: linkOf(other) });
});

test("a second trip with the same destination and dates is its own trip", async ({
  page,
  request,
}) => {
  const first = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(first)] });
  await page.goto(`/trips/${first.shareToken}`);

  await mainLink(page, "New trip").click();
  await expect(setupHeading(page)).toBeVisible();
  await fillTripSetup(page);
  await startButton(page).click();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(page).not.toHaveURL(`/trips/${first.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  expect(await createdTripsOf(page)).toHaveLength(2);
  await page.getByRole("button", { name: "Switch trip" }).click();
  const rows = page.getByRole("dialog").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Japan — Created" })).toHaveCount(2);
});
