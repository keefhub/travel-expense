import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
  type Route,
} from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  categories: "travel-expense:categories",
  rates: "travel-expense:exchange-rates",
  link: "travel-expense:shared-trip-link",
  joined: "travel-expense:joined-trips",
  created: "travel-expense:created-trips",
} as const;

// S.
const TRIP = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

// P.
const PRIVATE_DATA = {
  [KEYS.expenses]: [
    {
      id: "p-expense",
      amount: 1200,
      currency: "USD",
      category: "Souvenirs",
      date: "2026-01-02",
      paymentMethod: "Cash",
      location: "Tokyo",
    },
  ],
  [KEYS.rates]: [{ currency: "USD", rate: 150 }],
  [KEYS.categories]: [{ name: "Souvenirs", isDefault: false }],
};

const NOT_CREATED = "The trip could not be created. Try again.";
const NO_REPLY = "Could not reach the server. Check your connection and try again.";
const CANNOT_SAVE =
  "The trip could not be saved on this device. Local storage may be full or unavailable.";

interface SharedTrip {
  id: string;
  shareToken: string;
  creatorToken: string;
}

async function createTrip(request: APIRequestContext): Promise<SharedTrip> {
  const response = await request.post("/api/trips", { data: TRIP });
  expect(response.status()).toBe(201);
  return (await response.json()) as SharedTrip;
}

const linkOf = (trip: SharedTrip) => ({
  tripId: trip.id,
  shareToken: trip.shareToken,
  creatorToken: trip.creatorToken,
});

const asCreator = (trip: SharedTrip) => ({ "x-creator-token": trip.creatorToken });

// Written once: a reload or a later navigation keeps what the app has stored.
async function seedOnce(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((data) => {
    if (window.localStorage.getItem("e2e:seeded") !== null) return;
    window.localStorage.setItem("e2e:seeded", "1");
    for (const [key, value] of Object.entries(data)) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }, entries);
}

// The creator's device for S with P, holding the link.
const creatorEntries = (trip: SharedTrip) => ({
  [KEYS.trip]: TRIP,
  [KEYS.link]: linkOf(trip),
  ...PRIVATE_DATA,
});

// F: Mei, joined in a second browser context, with one shared expense on S.
async function friendMei(browser: Browser, request: APIRequestContext, trip: SharedTrip) {
  const joined = await request.post(`/api/join/${trip.shareToken}`, { data: { name: "Mei" } });
  expect(joined.status()).toBe(201);
  const mei = (await joined.json()) as { participantId: string; participantToken: string };

  const created = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 1000,
      currency: "JPY",
      category: "Food",
      date: "2026-01-02",
      paymentMethod: "Cash",
      location: "Shibuya",
      payerParticipantId: null,
      shares: [{ participantId: null, amount: 1000 }],
    },
  });
  expect(created.status()).toBe(201);
  const { expense } = (await created.json()) as { expense: { id: string } };

  const context = await browser.newContext();
  const page = await context.newPage();
  await seedOnce(page, {
    [KEYS.joined]: [
      {
        tripId: trip.id,
        shareToken: trip.shareToken,
        participantId: mei.participantId,
        participantToken: mei.participantToken,
        participantName: "Mei",
        trip: { id: trip.id, ...TRIP },
      },
    ],
  });
  return { context, page, expenseId: expense.id };
}

async function stored(page: Page, key: string): Promise<unknown> {
  return page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? "null"), key);
}

async function writeStored(page: Page, key: string, value: unknown) {
  await page.evaluate(
    ([k, v]) => window.localStorage.setItem(k as string, JSON.stringify(v)),
    [key, value] as const
  );
}

// The screen's own alert: the filter leaves out Next.js's route announcer.
const alertWith = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

const setupHeading = (page: Page) => page.getByRole("heading", { name: "Set up your trip" });
const submitButton = (page: Page) => page.getByRole("button", { name: "Start tracking" });

// The form shows at once: nothing is deleted, so nothing is asked.
async function openNewTripForm(page: Page) {
  await page.goto("/trip/new");
  await expect(setupHeading(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start a new trip?" })).toHaveCount(0);
}

// N: France, 2026-03-01 to 2026-03-10.
async function fillNewTrip(page: Page) {
  await page.getByLabel("Your name").fill("Amira");
  await page.getByLabel("Destination country").selectOption("France");
  await page.getByLabel("Start date").fill("2026-03-01");
  await page.getByLabel("End date").fill("2026-03-10");
}

async function expectFormHoldsNewTrip(page: Page) {
  await expect(page.getByLabel("Destination country")).toHaveValue("France");
  await expect(page.getByLabel("Start date")).toHaveValue("2026-03-01");
  await expect(page.getByLabel("End date")).toHaveValue("2026-03-10");
}

// The new trip's page, with France remembered as the one created trip.
async function expectCreatedFrance(page: Page) {
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "France" })).toBeVisible();
  expect(await stored(page, KEYS.created)).toMatchObject([
    { trip: { destinationCountry: "France", startDate: "2026-03-01", endDate: "2026-03-10" } },
  ]);
}

async function expectSeededStorage(page: Page, trip: SharedTrip) {
  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);
  expect(await stored(page, KEYS.rates)).toEqual(PRIVATE_DATA[KEYS.rates]);
  expect(await stored(page, KEYS.categories)).toEqual(PRIVATE_DATA[KEYS.categories]);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
}

// "Kept": the device holds what was seeded, also after a reload, and the server still has S.
async function expectKept(page: Page, request: APIRequestContext, trip: SharedTrip) {
  await expectSeededStorage(page, trip);
  await page.reload();
  await expectSeededStorage(page, trip);
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByText(`/join/${trip.shareToken}`)).toBeVisible();
  const listed = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(listed.status()).toBe(200);
}

// Answers every creating POST with `answer`; other requests go through.
async function stubCreate(page: Page, answer: (route: Route) => unknown) {
  await page.route("**/api/trips", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await answer(route);
  });
}

const unstubCreate = (page: Page) => page.unroute("**/api/trips");

function countDeletes(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE") sent.push(request.url());
  });
  return sent;
}

async function submitAndExpectFailure(page: Page, message: string) {
  await submitButton(page).click();
  await expect(alertWith(page, message)).toHaveText(message);
}

// The E2E-01 to E2E-10 titles below name the replaced flow, where a new trip deleted the old one. They are
// locked, so they stay as written; each body asserts that creating deletes nothing, under the same condition.
test("E2E-01: a new trip deletes the shared trip for everyone, after saying so", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request);
  const friend = await friendMei(browser, request, trip);
  await seedOnce(page, creatorEntries(trip));
  const deletes = countDeletes(page);

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitButton(page).click();

  await expectCreatedFrance(page);
  expect(deletes).toEqual([]);
  await expectSeededStorage(page, trip);
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByText(`/join/${trip.shareToken}`)).toBeVisible();

  await friend.page.goto(`/trips/${trip.shareToken}`);
  await expect(friend.page.getByRole("heading", { name: "Japan" })).toBeVisible();
  await friend.context.close();
});

test("E2E-02: a server error on delete changes nothing, and a retry deletes", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  await stubCreate(page, (route) => route.fulfill({ status: 500, json: { error: "x" } }));

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitAndExpectFailure(page, NOT_CREATED);
  await expectFormHoldsNewTrip(page);
  expect(await stored(page, KEYS.created)).toBeNull();
  await expectKept(page, request, trip);

  await unstubCreate(page);
  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitButton(page).click();
  await expectCreatedFrance(page);
});

test("E2E-03: an aborted delete changes nothing, and a retry deletes", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  await stubCreate(page, (route) => route.abort());

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitAndExpectFailure(page, NO_REPLY);
  expect(await stored(page, KEYS.created)).toBeNull();
  await expectKept(page, request, trip);

  await unstubCreate(page);
  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitButton(page).click();
  await expectCreatedFrance(page);
});

test("E2E-04: an unanswered delete is sent once, gives up, and changes nothing", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const held: Route[] = [];
  await stubCreate(page, (route) => {
    held.push(route);
  });

  await openNewTripForm(page);
  await fillNewTrip(page);
  const submit = page.locator('button[type="submit"]');
  await submit.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });

  await expect(submit).toHaveText("Working...");
  await expect(submit).toBeDisabled();
  await expect.poll(() => held.length).toBe(1);
  expect(await stored(page, KEYS.created)).toBeNull();
  await expectSeededStorage(page, trip);

  await held[0].continue();
  await expectCreatedFrance(page);
  expect(held).toHaveLength(1);
  await expectSeededStorage(page, trip);
});

test("E2E-05: a refusal that does not say the trip is gone changes nothing", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const answers = [
    { status: 403, json: { error: "Not authorized.", code: "not-a-member" } },
    { status: 404, json: { error: "Trip not found." } },
  ];
  let served = 0;
  await stubCreate(page, (route) => route.fulfill(answers[served++]));

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitAndExpectFailure(page, NOT_CREATED);
  await expect(submitButton(page)).toBeEnabled();

  const second = page.waitForResponse((response) => response.status() === 404);
  await submitButton(page).click();
  await (await second).finished();
  await expect(alertWith(page, NOT_CREATED)).toHaveText(NOT_CREATED);
  await expect(submitButton(page)).toBeEnabled();
  expect(served).toBe(2);
  expect(await stored(page, KEYS.created)).toBeNull();
  await expectKept(page, request, trip);
});

test("E2E-06: a shared trip that is already gone does not block a new trip", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const deleted = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(deleted.status()).toBe(200);
  await seedOnce(page, creatorEntries(trip));

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitButton(page).click();

  await expectCreatedFrance(page);
  await expectSeededStorage(page, trip);
});

test("E2E-07: a link stored after the solo warning stops the save and shows the shared warning", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });
  const deletes = countDeletes(page);

  await openNewTripForm(page);
  await fillNewTrip(page);
  await writeStored(page, KEYS.link, linkOf(trip));
  await submitButton(page).click();

  await expectCreatedFrance(page);
  expect(deletes).toEqual([]);
  await expectSeededStorage(page, trip);
});

test("E2E-08: another link stored while the delete waits stops the save", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const other = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const held: Route[] = [];
  await stubCreate(page, (route) => {
    held.push(route);
  });

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitButton(page).click();
  await expect.poll(() => held.length).toBe(1);

  await writeStored(page, KEYS.link, linkOf(other));
  await held[0].continue();

  await expectCreatedFrance(page);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(other));
  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);
});

test("E2E-09: without the server no trip is created and the solo data stays", async ({ page }) => {
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });
  await page.route("**/api/**", (route) => route.abort());

  await openNewTripForm(page);
  await fillNewTrip(page);
  await submitAndExpectFailure(page, NO_REPLY);

  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);
  expect(await stored(page, KEYS.rates)).toEqual(PRIVATE_DATA[KEYS.rates]);
  expect(await stored(page, KEYS.categories)).toEqual(PRIVATE_DATA[KEYS.categories]);
  expect(await stored(page, KEYS.created)).toBeNull();
});

test("E2E-10 [guard]: broken storage deletes nothing and says so", async ({ page, request }) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const deletes = countDeletes(page);

  await openNewTripForm(page);
  await fillNewTrip(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("QuotaExceededError");
    };
  });
  await submitButton(page).click();

  await expect(alertWith(page, CANNOT_SAVE)).toHaveText(CANNOT_SAVE);
  await expectFormHoldsNewTrip(page);
  expect(deletes).toEqual([]);
  expect(await stored(page, KEYS.created)).toBeNull();
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);
});

