// Changing a trip's dates, budget, country and currency.
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  reply,
  alertWith,
  STORAGE_KEYS,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  linkOf,
  seedDevice,
  storedJoined,
  summaryOf,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

// Trip T: Japan, JPY, five days, no budget, created by Mei.
const T = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2027-03-01",
  endDate: "2027-03-05",
};

const T_WITH_MEI = { ...T, creatorName: "Mei" };

// A change of T that is valid on its own.
const LONGER = {
  destinationCountry: "Japan",
  startDate: "2027-03-01",
  endDate: "2027-03-08",
  fromCurrency: "JPY",
};

/** One call to the trip: its status and body. */
async function send(
  request: APIRequestContext,
  method: "GET" | "PATCH" | "PUT",
  trip: CreatedSharedTrip,
  headers: Record<string, string>,
  data?: Record<string, unknown>,
  path = ""
): Promise<{ status: number; body: unknown }> {
  return reply(await request.fetch(`/api/trips/${trip.id}${path}`, { method, headers, data }));
}

test("a change of details that is invalid or by a member is refused", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");

  const first = await send(request, "GET", trip, asCreator(trip));
  expect(first.status).toBe(200);

  const patch = (headers: Record<string, string>, data: Record<string, unknown>) =>
    send(request, "PATCH", trip, headers, data);

  const invalid = { status: 400, body: { error: "Invalid trip data." } };

  expect({
    endBeforeStart: await patch(asCreator(trip), { ...LONGER, endDate: "2027-02-28" }),
    budgetZero: await patch(asCreator(trip), { ...LONGER, budget: 0 }),
    member: await patch(asMember(sam), LONGER),
  }).toStrictEqual({
    endBeforeStart: invalid,
    budgetZero: invalid,
    member: {
      status: 403,
      body: { error: "Only the trip owner can do this.", code: "owner-only" },
    },
  });

  const after = await send(request, "GET", trip, asCreator(trip));
  expect(after).toStrictEqual(first);
  expect(after.body).not.toHaveProperty("editedByName");
});

test("a new country with the same currency is saved, another currency is not", async ({
  request,
}) => {
  const france: TripData = {
    destinationCountry: "France",
    currency: "EUR",
    startDate: "2027-03-01",
    endDate: "2027-03-05",
    budget: 500,
  };
  const trip = await createTrip(request, france);
  await addExpense(request, trip, 20, "EUR");

  const body = {
    destinationCountry: "Germany",
    startDate: "2027-03-01",
    endDate: "2027-03-08",
    fromCurrency: "EUR",
  };

  const germany = await send(request, "PATCH", trip, asCreator(trip), body);
  expect(germany).toMatchObject({
    status: 200,
    body: {
      id: trip.id,
      destinationCountry: "Germany",
      currency: "EUR",
      startDate: "2027-03-01",
      endDate: "2027-03-08",
    },
  });
  expect(germany.body).not.toHaveProperty("budget");

  const sentence = "The trip currency cannot change once an expense exists.";
  expect(
    await send(request, "PATCH", trip, asCreator(trip), {
      ...body,
      destinationCountry: "Japan",
    })
  ).toStrictEqual({
    status: 409,
    body: { error: sentence, code: "trip-currency-fixed" },
  });
});

test("a change sent again succeeds, and one from the old currency does not", async ({
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const singapore = {
    destinationCountry: "Singapore",
    startDate: T.startDate,
    endDate: T.endDate,
    fromCurrency: "JPY",
  };

  const first = await send(request, "PATCH", trip, asCreator(trip), singapore);
  expect(first.status).toBe(200);

  const again = await send(request, "PATCH", trip, asCreator(trip), singapore);
  expect(again).toStrictEqual(first);

  const sentence = "The trip currency has changed. Nothing was saved.";
  expect(
    await send(request, "PATCH", trip, asCreator(trip), {
      ...singapore,
      destinationCountry: "France",
    })
  ).toStrictEqual({
    status: 409,
    body: { error: sentence, code: "trip-currency-changed" },
  });

  expect(await send(request, "GET", trip, asCreator(trip))).toMatchObject({
    status: 200,
    body: { destinationCountry: "Singapore", currency: "SGD" },
  });
});

test("a new member sees the changed trip and its spending, and the device keeps the summary only", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const changed = await send(request, "PATCH", trip, asCreator(trip), {
    ...LONGER,
    budget: 200000,
  });
  expect(changed.status).toBe(200);
  await addExpense(request, trip, 1000);

  await page.goto(`/join/${trip.shareToken}`);
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Join" }).click();

  await expect(page.getByText("Joined as Ana.")).toBeVisible();
  await expect(page.getByText("8 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Budget: JPY 200000")).toBeVisible();
  await expect(page.getByText("Details last edited by Mei.")).toBeVisible();
  await expect(page.getByRole("main").getByText("JPY 1000", { exact: true }).first()).toBeVisible();

  await expect.poll(async () => (await storedJoined(page)).length).toBe(1);
  const [entry] = await storedJoined(page);
  expect(entry.trip, STORAGE_KEYS.joinedTrips).toStrictEqual(
    summaryOf(trip, { ...T, endDate: "2027-03-08" })
  );
});

const UNREACHED = "Could not reach the server. Check your connection and try again.";

const NOT_SAVED = `The trip details could not be saved. ${UNREACHED}`;

const CURRENCY_HEADING = "Change the trip currency?";

const endDateField = (page: Page) => page.getByLabel("End date");

const budgetField = (page: Page) => page.getByLabel("Budget (optional)");

const countryField = (page: Page) => page.getByLabel("Destination country");

const settingsHeading = (page: Page) => page.getByRole("heading", { name: "Trip settings" });

const saveButton = (page: Page) => page.getByRole("button", { name: "Save changes" });

const changeButton = (page: Page) => page.getByRole("button", { name: "Change currency" });

/** Mei's device, on the edit screen of the trip, with the form loaded. */
async function openEdit(page: Page, trip: CreatedSharedTrip) {
  await seedDevice(page, { createdTrips: [createdEntry(trip, T)] });
  await page.goto(`/trips/${trip.shareToken}/edit`);
  await expect(settingsHeading(page)).toBeVisible();
  await expect(endDateField(page)).toHaveValue(T.endDate);
}

/** A second device, holding the trip as the member Sam. */
async function samsDevice(browser: Browser, trip: CreatedSharedTrip): Promise<Page> {
  const context = await browser.newContext();
  const sam = await join(context.request, trip, "Sam");
  const page = await context.newPage();
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, sam, "Sam", T)] });
  return page;
}

/** Fails every request of one method to the trip itself, until the returned call. */
async function abortTrip(page: Page, trip: CreatedSharedTrip, method: "GET" | "PATCH") {
  const url = `**/api/trips/${trip.id}`;
  await page.route(url, (route) =>
    route.request().method() === method ? route.abort() : route.fallback()
  );
  return () => page.unroute(url);
}

async function details(request: APIRequestContext, trip: CreatedSharedTrip) {
  const read = await send(request, "GET", trip, asCreator(trip));
  expect(read.status).toBe(200);
  return read.body;
}

async function saveUsdRate(request: APIRequestContext, trip: CreatedSharedTrip) {
  const response = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency: "USD", rate: 150 },
  });
  expect(response.status()).toBe(200);
}

async function storedRates(trip: CreatedSharedTrip) {
  const database = await localDatabase();
  try {
    return await database.exchangeRate.findMany({
      where: { tripId: trip.id },
      select: { currency: true, rate: true },
    });
  } finally {
    await database.$disconnect();
  }
}

test("the creator changes the dates and budget, and a member sees it", async ({
  page,
  browser,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await samsDevice(browser, trip);
  await seedDevice(page, { createdTrips: [createdEntry(trip, T)] });
  await page.goto(`/trips/${trip.shareToken}`);

  await page.getByRole("link", { name: "Edit trip details" }).click();
  await expect(endDateField(page)).toHaveValue(T.endDate);
  await endDateField(page).fill("2027-03-08");
  await budgetField(page).fill("200000");
  await saveButton(page).click();

  const shows = async (device: Page) => {
    await expect(device).toHaveURL(new RegExp(`/trips/${trip.shareToken}$`));
    await expect(device.getByText("2027-03-01 to 2027-03-08")).toBeVisible();
    await expect(device.getByText("8 days", { exact: true })).toBeVisible();
    await expect(device.getByText("Budget: JPY 200000")).toBeVisible();
    await expect(device.getByText("Details last edited by Mei.")).toBeVisible();
  };
  await shows(page);
  await sam.goto(`/trips/${trip.shareToken}`);
  await shows(sam);
  await sam.context().close();
});

test("an invalid value is refused on the edit screen", async ({ page, request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const before = await details(request, trip);
  const patches: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "PATCH") patches.push(sent.url());
  });
  await openEdit(page, trip);

  await endDateField(page).fill("2027-02-28");
  await saveButton(page).click();
  await expect(page.getByText("End date cannot be earlier than the start date.")).toBeVisible();
  await expect(endDateField(page)).toHaveValue("2027-02-28");

  await endDateField(page).fill("2027-03-05");
  await budgetField(page).fill("0");
  await saveButton(page).click();
  await expect(page.getByText("Enter a budget greater than 0.")).toBeVisible();
  await expect(budgetField(page)).toHaveValue("0");

  expect(patches).toStrictEqual([]);
  expect(await details(request, trip)).toStrictEqual(before);
});

test("a member cannot change the trip details", async ({ browser, request }) => {
  const trip = await createTrip(request, { ...T_WITH_MEI, budget: 1000 });
  const sam = await samsDevice(browser, trip);

  await sam.goto(`/trips/${trip.shareToken}`);
  await expect(sam.getByRole("heading", { name: "Japan" })).toBeVisible();
  await expect(sam.getByText("2027-03-01 to 2027-03-05")).toBeVisible();
  await expect(sam.getByText("Budget: JPY 1000")).toBeVisible();
  await expect(sam.getByRole("link", { name: "Edit trip details" })).toHaveCount(0);

  await sam.goto(`/trips/${trip.shareToken}/edit`);
  // A member is sent to "/", which shows their only trip at its own address.
  await expect(sam).toHaveURL(new RegExp(`/trips/${trip.shareToken}$`));
  await expect(sam.getByText("Joined as Sam.")).toBeVisible();
  await expect(settingsHeading(sam)).toHaveCount(0);
  await sam.context().close();
});

test("the creator changes the currency before any expense", async ({ page, browser, request }) => {
  const trip = await createTrip(request, { ...T_WITH_MEI, budget: 200000 });
  const sam = await samsDevice(browser, trip);
  await saveUsdRate(request, trip);
  const before = await details(request, trip);
  await openEdit(page, trip);
  await expect(budgetField(page)).toHaveValue("200000");

  await countryField(page).selectOption("Singapore");
  await expect(budgetField(page)).toHaveValue("");
  await saveButton(page).click();
  await expect(page.getByRole("heading", { name: CURRENCY_HEADING })).toBeVisible();
  await expect(page.getByText("Your trip currency will change from JPY to SGD.")).toBeVisible();
  await expect(
    page.getByText(
      "The trip's saved exchange rates will be cleared for everyone, and the old budget will not carry over."
    )
  ).toBeVisible();
  await expect(
    page.getByText("Expenses you have already recorded keep their own currency.")
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(saveButton(page)).toBeVisible();
  expect(await details(request, trip)).toStrictEqual(before);
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);

  await saveButton(page).click();
  const lift = await abortTrip(page, trip, "PATCH");
  await changeButton(page).click();
  await expect(alertWith(page, NOT_SAVED)).toBeVisible();
  await expect(page.getByRole("heading", { name: CURRENCY_HEADING })).toBeVisible();
  await expect(changeButton(page)).toBeEnabled();

  await lift();
  await changeButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${trip.shareToken}$`));
  await sam.goto(`/trips/${trip.shareToken}`);
  for (const device of [page, sam]) {
    await expect(device.getByRole("heading", { name: "Singapore" })).toBeVisible();
    await expect(device.getByText("Currency: SGD")).toBeVisible();
    await expect(device.getByText("Budget:")).toHaveCount(0);
  }
  expect(await storedRates(trip)).toStrictEqual([]);
  await sam.context().close();
});

test("the trip currency is fixed once an expense exists", async ({ page, request }) => {
  const trip = await createTrip(request, { ...T_WITH_MEI, budget: 200000 });
  const sam = await join(request, trip, "Sam");
  await saveUsdRate(request, trip);
  await openEdit(page, trip);

  await countryField(page).selectOption("Singapore");
  await saveButton(page).click();
  await expect(changeButton(page)).toBeVisible();

  // The expense arrives while the person is being asked.
  const expense = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asMember(sam),
    data: {
      amount: 1000,
      currency: "JPY",
      category: "Food",
      date: "2027-03-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: sam.participantId,
      shares: [{ participantId: sam.participantId, amount: 1000 }],
    },
  });
  expect(expense.status()).toBe(201);

  await changeButton(page).click();

  await expect(
    alertWith(page, "The trip currency cannot change once an expense exists.")
  ).toBeVisible();
  await expect(changeButton(page)).toHaveCount(0);
  await expect(countryField(page)).toHaveValue("Japan");
  await expect(budgetField(page)).toHaveValue("200000");

  // Known to be refused now, so it is not asked about.
  await countryField(page).selectOption("Singapore");
  await saveButton(page).click();
  await expect(
    alertWith(page, "The trip currency cannot change once an expense exists.")
  ).toBeVisible();
  await expect(countryField(page)).toHaveValue("Japan");
  await expect(changeButton(page)).toHaveCount(0);
  expect(await details(request, trip)).toMatchObject({
    destinationCountry: "Japan",
    currency: "JPY",
    budget: 200000,
  });
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);
});

test("a stale edit screen saves nothing and starts again", async ({ page, request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  await openEdit(page, trip);

  const other = await send(request, "PATCH", trip, asCreator(trip), {
    destinationCountry: "Singapore",
    startDate: T.startDate,
    endDate: T.endDate,
    fromCurrency: "JPY",
  });
  expect(other.status).toBe(200);

  await endDateField(page).fill("2027-03-09");
  await saveButton(page).click();

  await expect(alertWith(page, "The trip currency has changed. Nothing was saved.")).toBeVisible();
  await expect(countryField(page)).toHaveValue("Singapore");
  await expect(endDateField(page)).toHaveValue("2027-03-05");
  expect(await details(request, trip)).toMatchObject({
    destinationCountry: "Singapore",
    endDate: "2027-03-05",
  });
});

test("a details save that fails keeps the typed values", async ({ page, request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  await openEdit(page, trip);
  const lift = await abortTrip(page, trip, "PATCH");

  await budgetField(page).fill("5000");
  await saveButton(page).click();
  await expect(alertWith(page, NOT_SAVED)).toBeVisible();
  await expect(budgetField(page)).toHaveValue("5000");

  await lift();
  await saveButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${trip.shareToken}$`));
  await expect(page.getByText("Budget: JPY 5000")).toBeVisible();
});

test("a details save answered while Settings is still loading does not pull the person back", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  let release = (): void => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let settingsAsked = 0;
  await page.route(
    (url) => url.pathname.startsWith("/settings"),
    async (route) => {
      settingsAsked += 1;
      await released;
      await route.continue();
    }
  );
  let answer = (): void => {};
  const mayAnswer = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(`**/api/trips/${trip.id}`, async (route) => {
    if (route.request().method() === "PATCH") await mayAnswer;
    await route.continue();
  });
  await openEdit(page, trip);
  await budgetField(page).fill("5000");
  const sent = page.waitForRequest((outgoing) => outgoing.method() === "PATCH");
  await saveButton(page).click();
  await sent;

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Settings" })
    .click();
  await expect.poll(() => settingsAsked).toBeGreaterThan(0);
  const answered = page.waitForResponse((response) => response.request().method() === "PATCH");
  answer();
  expect((await answered).status()).toBe(200);
  // Long enough for the page to have handled the reply.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(`/trips/${trip.shareToken}/edit`);

  release();
  await expect(page).toHaveURL("/settings");
  await expect(settingsHeading(page)).toHaveCount(0);
});

test("editing through the old creator link leaves the solo trip as it was", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  await seedDevice(page, {
    trip: T,
    expenses: [
      {
        id: "solo-osaka",
        amount: 3000,
        currency: "JPY",
        category: "Food",
        date: "2027-03-02",
        paymentMethod: "Cash",
        location: "Osaka",
      },
    ],
    exchangeRates: [{ currency: "USD", rate: 150 }],
    sharedTripLink: linkOf(trip),
  });
  const soloData = () =>
    page.evaluate(
      (keys) => keys.map((key) => window.localStorage.getItem(key)),
      [STORAGE_KEYS.trip, STORAGE_KEYS.expenses, STORAGE_KEYS.exchangeRates]
    );

  await page.goto(`/trips/${trip.shareToken}`);
  const link = page.getByRole("link", { name: "Edit trip details" });
  await expect(link).toBeVisible();
  const before = await soloData();
  await link.click();

  await expect(endDateField(page)).toHaveValue("2027-03-05");
  await budgetField(page).fill("7000");
  await saveButton(page).click();

  await expect(page).toHaveURL(new RegExp(`/trips/${trip.shareToken}$`));
  await expect(page.getByText("Budget: JPY 7000")).toBeVisible();
  expect(await details(request, trip)).toMatchObject({ budget: 7000 });
  expect(await soloData()).toStrictEqual(before);
});

/** USD 30 paid by Mei, split USD 15 each between Mei and Sam. */
async function addUsdDinner(request: APIRequestContext, trip: CreatedSharedTrip, sam: Participant) {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 30,
      currency: "USD",
      category: "Food",
      date: "2027-03-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [
        { participantId: null, amount: 15 },
        { participantId: sam.participantId, amount: 15 },
      ],
    },
  });
  expect(response.status()).toBe(201);
}

const INVALID_RATE = "Enter an exchange rate greater than 0.";

const rateField = (page: Page) => page.getByLabel("Rate (1 USD = ? JPY)");

const owes = (page: Page) => page.getByRole("listitem").filter({ hasText: "Sam owes Mei" });

/** Puts the trip, as joined by Sam, on this page's device. */
const seedSam = (page: Page, trip: CreatedSharedTrip, sam: Participant) =>
  seedDevice(page, { joinedTrips: [joinedEntry(trip, sam, "Sam", T)] });

/** Trip T with Sam joined and the USD dinner recorded. */
async function tripWithUsdDinner(request: APIRequestContext) {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await addUsdDinner(request, trip, sam);
  return { trip, sam };
}

test("records from before the change read the same", async ({ page, request }) => {
  const trip = await createTrip(request, { ...T_WITH_MEI, budget: 200000 });
  const sam = await join(request, trip, "Sam");
  await addUsdDinner(request, trip, sam);
  const database = await localDatabase();
  try {
    await database.exchangeRate.create({
      data: { tripId: trip.id, currency: "USD", rate: 150 },
    });
  } finally {
    await database.$disconnect();
  }
  await seedSam(page, trip, sam);

  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByText("2027-03-01 to 2027-03-05")).toBeVisible();
  await expect(page.getByText("5 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Budget: JPY 200000")).toBeVisible();
  await expect(page.getByText("Details last edited by")).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}/rates`);
  await expect(rateField(page)).toHaveValue("150");
  await expect(page.getByText("Set by")).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(owes(page)).toContainText(/JPY 2250(?![\d.])/);
});

test("the rates and edit screens work on a phone by keyboard", async ({ page, request }) => {
  const { trip } = await tripWithUsdDinner(request);
  await page.setViewportSize({ width: 360, height: 740 });
  await seedDevice(page, { createdTrips: [createdEntry(trip, T)] });
  const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);

  await page.goto(`/trips/${trip.shareToken}/rates`);
  await rateField(page).fill("0");
  await rateField(page).press("Enter");
  await expect(alertWith(page, INVALID_RATE)).toBeVisible();
  expect(await pageWidth()).toBeLessThanOrEqual(360);

  await page.goto(`/trips/${trip.shareToken}/edit`);
  await expect(endDateField(page)).toHaveValue(T.endDate);
  expect(await pageWidth()).toBeLessThanOrEqual(360);
});

test("a stored budget outside the limits is shown in digits and does not block other changes", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  await addExpense(request, trip);
  const database = await localDatabase();
  const store = (budget: number) =>
    database.trip.update({ where: { id: trip.id }, data: { budget }, select: { id: true } });
  try {
    await store(1e308);
    await seedDevice(page, { createdTrips: [createdEntry(trip, T)] });
    await page.goto(`/trips/${trip.shareToken}`);
    await expect(page.getByText(/^Budget: JPY 1\d{308}$/)).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/Infinity|NaN|e\+/);

    await store(1e21);
    await openEdit(page, trip);
    await expect(budgetField(page)).toHaveValue(`1${"0".repeat(21)}`);
    await endDateField(page).fill("2027-03-08");
    await saveButton(page).click();
    await expect(page.getByText("2027-03-01 to 2027-03-08")).toBeVisible();
    await expect(page.getByText(`Budget: JPY 1${"0".repeat(21)}`, { exact: true })).toBeVisible();
    await expect(page.getByText(/^Remaining: JPY \d+$/)).toBeVisible();

    await store(0.7);
    await page.goto(`/trips/${trip.shareToken}/edit`);
    await expect(budgetField(page)).toHaveValue("0.7");
    await endDateField(page).fill("2027-03-09");
    await saveButton(page).click();
    await expect(page.getByText("2027-03-01 to 2027-03-09")).toBeVisible();
    expect(await details(request, trip)).toMatchObject({ budget: 0.7 });
  } finally {
    await database.$disconnect();
  }
});
