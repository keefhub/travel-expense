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

const SOLO_WARNING =
  "Starting a new trip deletes your current trip, its expenses, and its exchange rates. This cannot be undone.";
const SHARED_WARNING =
  "Starting a new trip deletes your current trip, its expenses, and its exchange rates. Your shared trip and its expenses will be deleted for every friend in it. This cannot be undone.";
const NOT_DELETED =
  "The shared trip could not be deleted, so nothing was changed. Check your connection and try again.";
const STORAGE_ERROR = "Your data could not be saved. Local storage may be full or unavailable.";
const GONE_TEXT = "This trip is no longer available.";
const SOLO_RESET =
  "Resetting deletes your trip, expenses, categories, and exchange rates. This cannot be undone.";
const SHARED_RESET =
  "Resetting deletes the expenses, exchange rates and your own categories on this device. Your shared trip stays, for you and for your friends. This cannot be undone.";
const JOINED_KEPT = "Trips you joined stay on this device.";
const STAYS_PRIVATE =
  "Expenses you have already recorded stay private to you. Friends will not see them.";
const NO_SHARED_IN_DASHBOARD = "Your dashboard will not include shared expenses.";
const UNREACHABLE = "Could not reach the server. Check your connection and try again.";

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

const warningHeading = (page: Page) => page.getByRole("heading", { name: "Start a new trip?" });
const confirmButton = (page: Page) =>
  page.getByRole("button", { name: "Delete and start new trip" });
const submitButton = (page: Page) => page.getByRole("button", { name: "Start tracking" });

async function openWarning(page: Page) {
  await page.goto("/trip/new");
  await expect(warningHeading(page)).toBeVisible();
}

// N: France, 2026-03-01 to 2026-03-10.
async function fillNewTrip(page: Page) {
  await page.getByLabel("Destination country").selectOption("France");
  await page.getByLabel("Start date").fill("2026-03-01");
  await page.getByLabel("End date").fill("2026-03-10");
}

async function expectFormHoldsNewTrip(page: Page) {
  await expect(page.getByLabel("Destination country")).toHaveValue("France");
  await expect(page.getByLabel("Start date")).toHaveValue("2026-03-01");
  await expect(page.getByLabel("End date")).toHaveValue("2026-03-10");
}

async function confirmAndFill(page: Page) {
  await confirmButton(page).click();
  await fillNewTrip(page);
}

async function expectHomeOnFrance(page: Page) {
  await expect(page).toHaveURL("/");
  await expect(page.getByText("Trip to France (2026-03-01 to 2026-03-10")).toBeVisible();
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
  await page.goto("/settings");
  await expect(page.getByText(`/join/${trip.shareToken}`)).toBeVisible();
  const listed = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(listed.status()).toBe(200);
}

// Answers every DELETE of S with `answer`; other requests go through.
async function stubDelete(page: Page, trip: SharedTrip, answer: (route: Route) => unknown) {
  await page.route(`**/api/trips/${trip.id}`, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await answer(route);
  });
}

const unstubDelete = (page: Page, trip: SharedTrip) => page.unroute(`**/api/trips/${trip.id}`);

function countDeletes(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE") sent.push(request.url());
  });
  return sent;
}

async function submitAndExpectFailure(page: Page) {
  await submitButton(page).click();
  await expect(alertWith(page, NOT_DELETED)).toHaveText(NOT_DELETED);
}

test("E2E-01: a new trip deletes the shared trip for everyone, after saying so", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request);
  const friend = await friendMei(browser, request, trip);
  await seedOnce(page, creatorEntries(trip));

  await openWarning(page);
  await expect(alertWith(page, "Starting a new trip")).toHaveText(SHARED_WARNING);

  await friend.page.goto(`/trips/${trip.shareToken}`);
  await expect(friend.page.getByRole("heading", { name: "Japan" })).toBeVisible();

  await confirmButton(page).click();
  await friend.page.reload();
  await expect(friend.page.getByRole("heading", { name: "Japan" })).toBeVisible();

  await fillNewTrip(page);
  await submitButton(page).click();

  await expectHomeOnFrance(page);
  expect(await stored(page, KEYS.link)).toBeNull();
  expect(await stored(page, KEYS.expenses)).toEqual([]);
  expect(await stored(page, KEYS.rates)).toEqual([]);

  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Invite friends" })).toBeVisible();
  await page.goto(`/trips/${trip.shareToken}/participants`);
  await expect(page).toHaveURL("/");

  await friend.page.reload();
  await expect(alertWith(friend.page, GONE_TEXT)).toHaveText(GONE_TEXT);
  await friend.context.close();
});

test("E2E-02: a server error on delete changes nothing, and a retry deletes", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request);
  const friend = await friendMei(browser, request, trip);
  await seedOnce(page, creatorEntries(trip));
  await stubDelete(page, trip, (route) =>
    route.fulfill({ status: 500, json: { error: "x" } })
  );

  await openWarning(page);
  await confirmAndFill(page);
  await submitAndExpectFailure(page);
  await expectFormHoldsNewTrip(page);
  await expectKept(page, request, trip);

  await unstubDelete(page, trip);
  await openWarning(page);
  await confirmAndFill(page);
  await submitButton(page).click();
  await expectHomeOnFrance(page);

  await friend.page.goto(`/trips/${trip.shareToken}`);
  await expect(alertWith(friend.page, GONE_TEXT)).toHaveText(GONE_TEXT);
  await friend.context.close();
});

test("E2E-03: an aborted delete changes nothing, and a retry deletes", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  await stubDelete(page, trip, (route) => route.abort());

  await openWarning(page);
  await confirmAndFill(page);
  await submitAndExpectFailure(page);
  await expectKept(page, request, trip);

  await unstubDelete(page, trip);
  await openWarning(page);
  await confirmAndFill(page);
  await submitButton(page).click();
  await expectHomeOnFrance(page);
});

test("E2E-04: an unanswered delete is sent once, gives up, and changes nothing", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const deletes = countDeletes(page);
  await stubDelete(page, trip, () => {
    // Never answered.
  });

  await openWarning(page);
  await confirmAndFill(page);
  const submit = page.locator('button[type="submit"]');
  await submit.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });

  await expect(submit).toHaveText("Working...");
  await expect(submit).toBeDisabled();
  await expect.poll(() => deletes.length).toBe(1);

  await expect(alertWith(page, NOT_DELETED)).toHaveText(NOT_DELETED, { timeout: 15_000 });
  await expect(submit).toHaveText("Start tracking");
  await expect(submit).toBeEnabled();
  expect(deletes).toHaveLength(1);
  await expectKept(page, request, trip);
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
  await stubDelete(page, trip, (route) => route.fulfill(answers[served++]));

  await openWarning(page);
  await confirmAndFill(page);
  await submitAndExpectFailure(page);
  await expect(submitButton(page)).toBeEnabled();

  const second = page.waitForResponse((response) => response.status() === 404);
  await submitButton(page).click();
  await (await second).finished();
  await expect(alertWith(page, NOT_DELETED)).toHaveText(NOT_DELETED);
  await expect(submitButton(page)).toBeEnabled();
  expect(served).toBe(2);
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

  await openWarning(page);
  await expect(alertWith(page, "Starting a new trip")).toHaveText(SHARED_WARNING);
  await confirmAndFill(page);
  await submitButton(page).click();

  await expectHomeOnFrance(page);
  expect(await stored(page, KEYS.link)).toBeNull();
  expect(await stored(page, KEYS.expenses)).toEqual([]);
});

test("E2E-07: a link stored after the solo warning stops the save and shows the shared warning", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });
  const deletes = countDeletes(page);

  await openWarning(page);
  await expect(alertWith(page, "Starting a new trip")).toHaveText(SOLO_WARNING);
  await confirmAndFill(page);
  await writeStored(page, KEYS.link, linkOf(trip));
  await submitButton(page).click();

  await expect(alertWith(page, "Starting a new trip")).toHaveText(SHARED_WARNING);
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
  await stubDelete(page, trip, (route) => {
    held.push(route);
  });

  await openWarning(page);
  await confirmAndFill(page);
  await submitButton(page).click();
  await expect.poll(() => held.length).toBe(1);

  await writeStored(page, KEYS.link, linkOf(other));
  await held[0].fulfill({ status: 200, json: {} });

  await expect(warningHeading(page)).toBeVisible();
  await expect(alertWith(page, "Starting a new trip")).toHaveText(SHARED_WARNING);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(other));
  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);
});

test("E2E-09 [guard]: a solo new trip works without the server", async ({ page }) => {
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });
  const calls: string[] = [];
  await page.route("**/api/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });

  await openWarning(page);
  await expect(alertWith(page, "Starting a new trip")).toHaveText(SOLO_WARNING);
  await confirmAndFill(page);
  await submitButton(page).click();

  await expectHomeOnFrance(page);
  expect(calls).toEqual([]);
});

test("E2E-10 [guard]: broken storage deletes nothing and says so", async ({ page, request }) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const deletes = countDeletes(page);

  await openWarning(page);
  await confirmAndFill(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("QuotaExceededError");
    };
  });
  await submitButton(page).click();

  await expect(alertWith(page, STORAGE_ERROR)).toHaveText(STORAGE_ERROR);
  await expectFormHoldsNewTrip(page);
  await expect(warningHeading(page)).toHaveCount(0);
  expect(deletes).toEqual([]);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);
});

// B: a second server trip that the creator's device has joined as Ana.
async function joinedAsAna(request: APIRequestContext) {
  const trip = await createTrip(request);
  const joined = await request.post(`/api/join/${trip.shareToken}`, { data: { name: "Ana" } });
  expect(joined.status()).toBe(201);
  const ana = (await joined.json()) as { participantId: string; participantToken: string };
  return {
    tripId: trip.id,
    shareToken: trip.shareToken,
    participantId: ana.participantId,
    participantToken: ana.participantToken,
    participantName: "Ana",
    trip: { id: trip.id, ...TRIP },
  };
}

const resetHeading = (page: Page) => page.getByRole("heading", { name: "Reset app data?" });
const deletePrivateButton = (page: Page) =>
  page.getByRole("button", { name: "Delete private data" });
const deleteAllButton = (page: Page) => page.getByRole("button", { name: "Delete all app data" });
const resetAlert = (page: Page) => alertWith(page, "Resetting deletes");

async function openReset(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Reset app data" }).click();
  await expect(resetHeading(page)).toBeVisible();
}

// Expenses, rates and categories: empty or absent.
async function expectPrivateDataCleared(page: Page) {
  for (const key of [KEYS.expenses, KEYS.rates, KEYS.categories]) {
    expect((await stored(page, key)) ?? [], key).toEqual([]);
  }
}

test("E2E-11: reset on a shared trip clears private data and keeps the shared and joined trips", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request);
  const friend = await friendMei(browser, request, trip);
  const ana = await joinedAsAna(request);
  await seedOnce(page, { ...creatorEntries(trip), [KEYS.joined]: [ana] });

  await openReset(page);
  await expect(resetAlert(page)).toContainText(SHARED_RESET);
  await expect(resetAlert(page)).toContainText(JOINED_KEPT);

  await deletePrivateButton(page).click();
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(page.getByText("Japan").first()).toBeVisible();
  await expectPrivateDataCleared(page);
  expect(await stored(page, KEYS.trip)).toEqual(TRIP);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));

  await page.goto("/settings");
  await expect(page.getByText(`/join/${trip.shareToken}`)).toBeVisible();
  await page.goto(`/trips/${trip.shareToken}/participants`);
  await expect(page.getByRole("listitem").filter({ hasText: "Mei" })).toBeVisible();

  await friend.page.goto(`/trips/${trip.shareToken}`);
  await expect(friend.page.getByRole("heading", { name: "Japan" })).toBeVisible();
  await friend.page.goto(`/trips/${trip.shareToken}/expenses/${friend.expenseId}`);
  await expect(friend.page.getByText("Shibuya")).toBeVisible();

  await page.goto(`/trips/${ana.shareToken}`);
  await expect(page.getByText("Joined as Ana.")).toBeVisible();
  await friend.context.close();
});

test("E2E-12: reset on a shared trip without joined trips needs no server", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));
  const writes: string[] = [];
  await page.route("**/api/**", async (route) => {
    const sent = route.request();
    if (sent.method() !== "GET" && sent.url().includes(`/api/trips/${trip.id}`)) {
      writes.push(`${sent.method()} ${sent.url()}`);
    }
    await route.abort();
  });

  await openReset(page);
  await expect(resetAlert(page)).toHaveText(SHARED_RESET);
  await deletePrivateButton(page).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText("Japan").first()).toBeVisible();
  await expectPrivateDataCleared(page);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
  expect(writes).toEqual([]);
});

test("E2E-13: reset on a solo trip keeps joined trips, says so and lands on the first one", async ({
  page,
  request,
}) => {
  const ana = await joinedAsAna(request);
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA, [KEYS.joined]: [ana] });

  await openReset(page);
  await expect(resetAlert(page)).toContainText(SOLO_RESET);
  await expect(resetAlert(page)).toContainText(JOINED_KEPT);
  await deleteAllButton(page).click();

  await expect(page).toHaveURL(`/trips/${ana.shareToken}`);
  await expect(page.getByText("Joined as Ana.")).toBeVisible();
  expect(await stored(page, KEYS.trip)).toBeNull();
  await expectPrivateDataCleared(page);
  expect(await stored(page, KEYS.joined)).toEqual([ana]);
});

test("E2E-14: a link stored after the solo reset warning shows the shared warning and removes nothing", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });

  await openReset(page);
  await expect(resetAlert(page)).toHaveText(SOLO_RESET);
  await writeStored(page, KEYS.link, linkOf(trip));
  await deleteAllButton(page).click();

  await expect(resetAlert(page)).toHaveText(SHARED_RESET);
  await expect(deletePrivateButton(page)).toBeVisible();
  await expectSeededStorage(page, trip);
});

test("E2E-15 [guard]: reset on a solo trip deletes everything and returns to trip setup", async ({
  page,
}) => {
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });

  await openReset(page);
  await expect(resetAlert(page)).toHaveText(SOLO_RESET);
  await deleteAllButton(page).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeVisible();
  for (const key of Object.values(KEYS)) {
    expect(await stored(page, key), key).toBeNull();
  }
});

test("E2E-21: broken storage on a shared reset removes nothing and says so", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, creatorEntries(trip));

  await openReset(page);
  await expect(resetAlert(page)).toHaveText(SHARED_RESET);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("QuotaExceededError");
    };
  });
  await deletePrivateButton(page).click();

  await expect(alertWith(page, STORAGE_ERROR)).toHaveText(STORAGE_ERROR);
  await expect(resetAlert(page)).toHaveText(SHARED_RESET);
  await expectSeededStorage(page, trip);
});

// ShareTripLink's own section: the h2 is a direct child of it.
const shareSection = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "Invite friends" }).locator("..");
const inviteButton = (page: Page) =>
  shareSection(page).getByRole("button", { name: "Invite friends" });
const shareButton = (page: Page) =>
  shareSection(page).getByRole("button", { name: "Share trip" });
const shareHeading = (page: Page) => page.getByRole("heading", { name: "Share this trip?" });
const joinLink = (page: Page) => shareSection(page).locator("p").filter({ hasText: "/join/" });

async function expectShareNotice(page: Page) {
  await expect(shareHeading(page)).toBeVisible();
  const notice = shareSection(page).getByRole("alert").filter({ hasText: STAYS_PRIVATE });
  await expect(notice).toContainText(STAYS_PRIVATE);
  await expect(notice).toContainText(NO_SHARED_IN_DASHBOARD);
}

// Every POST that creates a shared trip, as sent by this page.
function countCreates(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/trips") {
      sent.push(request.url());
    }
  });
  return sent;
}

test("E2E-16: the first share says what stays private before any request", async ({ page }) => {
  await seedOnce(page, { [KEYS.trip]: TRIP });
  const creates = countCreates(page);

  await page.goto("/settings");
  await inviteButton(page).click();
  await expectShareNotice(page);
  expect(creates).toHaveLength(0);
  expect(await stored(page, KEYS.link)).toBeNull();

  await shareButton(page).click();
  await expect(joinLink(page)).toContainText("/join/");
  expect(creates).toHaveLength(1);
});

test("E2E-17: cancelling the share notice shares nothing, also after a reload", async ({
  page,
}) => {
  await seedOnce(page, { [KEYS.trip]: TRIP, ...PRIVATE_DATA });
  const creates = countCreates(page);

  await page.goto("/settings");
  await inviteButton(page).click();
  await expectShareNotice(page);
  await shareSection(page).getByRole("button", { name: "Cancel" }).click();
  await expect(shareHeading(page)).toHaveCount(0);

  await page.reload();
  await expect(inviteButton(page)).toBeVisible();
  expect(creates).toHaveLength(0);
  expect(await stored(page, KEYS.link)).toBeNull();
  expect(await stored(page, KEYS.expenses)).toEqual(PRIVATE_DATA[KEYS.expenses]);

  await inviteButton(page).click();
  await expectShareNotice(page);
});

test("E2E-18: a failed share says so, and the next tap shows the notice again", async ({
  page,
}) => {
  await seedOnce(page, { [KEYS.trip]: TRIP });
  await page.route("**/api/trips", (route) => route.abort());

  await page.goto("/settings");
  await inviteButton(page).click();
  await shareButton(page).click();

  const alerts = shareSection(page).getByRole("alert");
  await expect(alerts).toHaveText([UNREACHABLE]);
  await expect(shareHeading(page)).toHaveCount(0);
  await expect(joinLink(page)).toHaveCount(0);
  expect(await stored(page, KEYS.link)).toBeNull();

  await inviteButton(page).click();
  await expectShareNotice(page);
  await expect(alerts).toHaveCount(1);
});

test("E2E-19: a link stored while the notice is open is shown, not replaced", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, { [KEYS.trip]: TRIP });
  const creates = countCreates(page);

  await page.goto("/settings");
  await inviteButton(page).click();
  await expectShareNotice(page);
  await writeStored(page, KEYS.link, linkOf(trip));
  await shareButton(page).click();

  await expect(joinLink(page)).toContainText(`/join/${trip.shareToken}`);
  expect(creates).toHaveLength(0);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
});

test("E2E-20: a link stored while the share request waits is kept and shown", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedOnce(page, { [KEYS.trip]: TRIP });
  const held: Route[] = [];
  await page.route("**/api/trips", (route) => {
    held.push(route);
  });

  await page.goto("/settings");
  await inviteButton(page).click();
  await shareButton(page).click();
  await expect.poll(() => held.length).toBe(1);

  await writeStored(page, KEYS.link, linkOf(trip));
  await held[0].continue();

  await expect(joinLink(page)).toContainText(`/join/${trip.shareToken}`);
  expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
});
