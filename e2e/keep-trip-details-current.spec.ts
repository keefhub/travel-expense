import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  STORAGE_KEYS,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  linkOf,
  removeMember,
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

// The status and body of one reply. A body that is not JSON is kept as text, so a
// missing route shows up in the diff instead of as a parse error.
async function send(
  request: APIRequestContext,
  method: "GET" | "PATCH" | "PUT",
  trip: CreatedSharedTrip,
  headers: Record<string, string>,
  data?: Record<string, unknown>,
  path = ""
): Promise<{ status: number; body: unknown }> {
  const response = await request.fetch(`/api/trips/${trip.id}${path}`, { method, headers, data });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

test("E2E-03: a change of details that is invalid or not by the creator is refused", async ({
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const other = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  const kim = await join(request, trip, "Kim");
  await removeMember(request, trip, kim);

  const first = await send(request, "GET", trip, asCreator(trip));
  expect(first.status).toBe(200);

  const patch = (headers: Record<string, string>, data: Record<string, unknown>) =>
    send(request, "PATCH", trip, headers, data);

  const invalid = { status: 400, body: { error: "Invalid trip data." } };
  const notAMember = {
    status: 403,
    body: { error: "Not authorized.", code: "not-a-member" },
  };

  expect({
    endBeforeStart: await patch(asCreator(trip), { ...LONGER, endDate: "2027-02-28" }),
    budgetZero: await patch(asCreator(trip), { ...LONGER, budget: 0 }),
    member: await patch(asMember(sam), LONGER),
    removedMember: await patch(asMember(kim), LONGER),
    otherCreator: await patch(asCreator(other), LONGER),
    noToken: await patch({}, LONGER),
  }).toStrictEqual({
    endBeforeStart: invalid,
    budgetZero: invalid,
    member: {
      status: 403,
      body: { error: "Only the trip owner can do this.", code: "owner-only" },
    },
    removedMember: notAMember,
    otherCreator: notAMember,
    noToken: notAMember,
  });

  const after = await send(request, "GET", trip, asCreator(trip));
  expect(after).toStrictEqual(first);
  expect(after.body).not.toHaveProperty("editedByName");
});

test("E2E-07: a new country with the same currency is saved, another currency is not", async ({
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

test("E2E-08: a change sent again succeeds, and one from the old currency does not", async ({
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

test("E2E-14: a new member sees the creator's change, and the device keeps the summary only", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const changed = await send(request, "PATCH", trip, asCreator(trip), {
    ...LONGER,
    budget: 200000,
  });
  expect(changed.status).toBe(200);

  await page.goto(`/join/${trip.shareToken}`);
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Join" }).click();

  await expect(page.getByText("Joined as Ana.")).toBeVisible();
  await expect(page.getByText("8 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Budget: JPY 200000")).toBeVisible();
  await expect(page.getByText("Details last edited by Mei.")).toBeVisible();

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
const alertWith = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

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
  const reply = await send(request, "GET", trip, asCreator(trip));
  expect(reply.status).toBe(200);
  return reply.body;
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

test("E2E-01: the creator changes the dates and budget, and a member sees it", async ({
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

test("E2E-02: an invalid value is refused on the edit screen", async ({ page, request }) => {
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

test("E2E-04: a member cannot change the trip details", async ({ browser, request }) => {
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

test("E2E-05: the creator changes the currency before any expense", async ({
  page,
  browser,
  request,
}) => {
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

test("E2E-06: the trip currency is fixed once an expense exists", async ({ page, request }) => {
  const trip = await createTrip(request, { ...T_WITH_MEI, budget: 200000 });
  const sam = await join(request, trip, "Sam");
  await saveUsdRate(request, trip);
  await openEdit(page, trip);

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

  await countryField(page).selectOption("Singapore");
  await saveButton(page).click();
  await changeButton(page).click();

  await expect(
    alertWith(page, "The trip currency cannot change once an expense exists.")
  ).toBeVisible();
  await expect(changeButton(page)).toHaveCount(0);
  await expect(countryField(page)).toHaveValue("Singapore");
  expect(await details(request, trip)).toMatchObject({
    destinationCountry: "Japan",
    currency: "JPY",
    budget: 200000,
  });
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);
});

test("E2E-09: a stale edit screen saves nothing and starts again", async ({ page, request }) => {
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

test("E2E-10: a details save that fails keeps the typed values", async ({ page, request }) => {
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

test("E2E-11: an edit screen that cannot load offers Retry", async ({ page, request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  await seedDevice(page, { createdTrips: [createdEntry(trip, T)] });
  const lift = await abortTrip(page, trip, "GET");
  await page.goto(`/trips/${trip.shareToken}/edit`);

  await expect(
    alertWith(page, "This trip could not be loaded. Could not reach the server.")
  ).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.e2eSamePage = "yes";
  });

  await lift();
  await retry.click();
  await expect(endDateField(page)).toHaveValue("2027-03-05");
  await expect(page.locator("html")).toHaveAttribute("data-e2e-same-page", "yes");
});

test("E2E-12: editing through the old creator link leaves the solo trip as it was", async ({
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

const RATES = "/exchange-rates";
const RATE_NEEDS_CONFIRMATION = {
  status: 409,
  body: {
    error: "A payment has been settled on this trip. Confirm the new rate to save it.",
    code: "rate-needs-confirmation",
  },
};

const readRates = (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string>
) => send(request, "GET", trip, headers, undefined, RATES);

const putRate = (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string>,
  data: Record<string, unknown>
) => send(request, "PUT", trip, headers, data, RATES);

/** USD 30 paid by Mei, split USD 15 each between Mei and Sam. */
async function addUsdDinner(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  sam: Participant
) {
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

test("E2E-20: the rates list holds the other currencies of the expenses", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await addUsdDinner(request, trip, sam);
  await addExpense(request, trip, 1000, "JPY");
  const empty = await createTrip(request, T_WITH_MEI);
  const ana = await join(request, empty, "Ana");

  expect(await readRates(request, trip, asMember(sam))).toStrictEqual({
    status: 200,
    body: { tripCurrency: "JPY", rates: [{ currency: "USD", rate: null }] },
  });
  expect(await readRates(request, empty, asMember(ana))).toStrictEqual({
    status: 200,
    body: { tripCurrency: "JPY", rates: [] },
  });
});

test("E2E-21: a member's rate completes the balances", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await addUsdDinner(request, trip, sam);
  const rates = [{ currency: "USD", rate: 150, setByName: "Sam" }];

  expect(
    await putRate(request, trip, asMember(sam), {
      currency: "USD",
      rate: 150,
      tripCurrency: "JPY",
    })
  ).toMatchObject({
    status: 200,
    body: {
      exchangeRate: { tripId: trip.id, currency: "USD", rate: 150 },
      tripCurrency: "JPY",
      rates,
    },
  });
  expect(await readRates(request, trip, asCreator(trip))).toStrictEqual({
    status: 200,
    body: { tripCurrency: "JPY", rates },
  });

  const balances = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(balances.status()).toBe(200);
  expect(await balances.json()).toMatchObject({
    tripCurrency: "JPY",
    balances: {
      isComplete: true,
      missingCurrencies: [],
      lines: [{ fromName: "Sam", toName: "Mei", amount: 2250 }],
    },
  });
});

test("E2E-22: a non-member reads and saves no rate", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  await saveUsdRate(request, trip);
  const kim = await join(request, trip, "Kim");
  await removeMember(request, trip, kim);

  const change = { currency: "USD", rate: 1 };
  const refused = { status: 403, body: { error: "Not authorized.", code: "not-a-member" } };

  expect({
    removedReads: await readRates(request, trip, asMember(kim)),
    removedSaves: await putRate(request, trip, asMember(kim), change),
    noTokenReads: await readRates(request, trip, {}),
    noTokenSaves: await putRate(request, trip, {}, change),
  }).toStrictEqual({
    removedReads: refused,
    removedSaves: refused,
    noTokenReads: refused,
    noTokenSaves: refused,
  });
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);
});

test("E2E-23: a rate for a currency the trip no longer uses is refused", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await saveUsdRate(request, trip);
  const changed = await send(request, "PATCH", trip, asCreator(trip), {
    destinationCountry: "Singapore",
    startDate: T.startDate,
    endDate: T.endDate,
    fromCurrency: "JPY",
  });
  expect(changed.status).toBe(200);

  expect(
    await putRate(request, trip, asMember(sam), {
      currency: "USD",
      rate: 160,
      tripCurrency: "JPY",
    })
  ).toStrictEqual({
    status: 409,
    body: {
      error: "The trip currency has changed. Nothing was saved.",
      code: "trip-currency-changed",
    },
  });
  expect(await readRates(request, trip, asMember(sam))).toStrictEqual({
    status: 200,
    body: { tripCurrency: "SGD", rates: [] },
  });
});

test("E2E-24: a rate change after a settlement needs a confirmation", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await addUsdDinner(request, trip, sam);
  expect(
    (await putRate(request, trip, asMember(sam), { currency: "USD", rate: 150 })).status
  ).toBe(200);
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asMember(sam),
    data: { fromId: sam.participantId, toId: null, amount: 1000 },
  });
  expect(settled.status()).toBe(200);

  const mei = (data: Record<string, unknown>) => putRate(request, trip, asCreator(trip), data);
  const usd = (rate: number, setByName: string) => ({
    status: 200,
    body: { rates: [{ currency: "USD", rate, setByName }] },
  });

  expect(await mei({ currency: "USD", rate: 140 })).toStrictEqual(RATE_NEEDS_CONFIRMATION);
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);

  expect(await mei({ currency: "USD", rate: 150 })).toMatchObject(usd(150, "Sam"));
  expect(await mei({ currency: "USD", rate: 140, confirmed: true })).toMatchObject(
    usd(140, "Mei")
  );

  expect(await mei({ currency: "EUR", rate: 160 })).toStrictEqual(RATE_NEEDS_CONFIRMATION);
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 140 }]);
});

const RATE_NOT_SAVED = `The rate could not be saved. ${UNREACHED}`;
const RATE_SAVED = "Exchange rate saved.";
const NO_OTHER_CURRENCIES = "No other currencies recorded yet.";
const INVALID_RATE = "Enter an exchange rate greater than 0.";

const rateField = (page: Page) => page.getByLabel("Rate (1 USD = ? JPY)");
const saveRateButton = (page: Page) => page.getByRole("button", { name: "Save exchange rate" });
const ratesHeading = (page: Page) => page.getByRole("heading", { name: "Exchange rates" });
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

/** Sam's device, on the rates screen of the trip, with the card loaded. */
async function openRates(page: Page, trip: CreatedSharedTrip, sam: Participant) {
  await seedSam(page, trip, sam);
  await page.goto(`/trips/${trip.shareToken}/rates`);
  await expect(rateField(page)).toBeVisible();
}

/** Every rate PUT sent by this page. */
function countRatePuts(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT") sent.push(request.url());
  });
  return sent;
}

/** Fails every request of one method to the rates route, until the returned call. */
async function abortRates(page: Page, trip: CreatedSharedTrip, method: "GET" | "PUT") {
  const url = `**/api/trips/${trip.id}${RATES}`;
  await page.route(url, (route) =>
    route.request().method() === method ? route.abort() : route.fallback()
  );
  return () => page.unroute(url);
}

test("E2E-30: a member's rate completes the balances", async ({ page, browser, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  const meiContext = await browser.newContext();
  const mei = await meiContext.newPage();
  await seedDevice(mei, { createdTrips: [createdEntry(trip, T)] });
  await seedSam(page, trip, sam);
  const balances = `/trips/${trip.shareToken}/balances`;

  await page.goto(balances);
  await expect(page.getByText("Missing a rate for USD.")).toBeVisible();
  await page.getByRole("link", { name: "Enter exchange rates" }).click();
  await rateField(page).fill("150");
  await saveRateButton(page).click();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  await expect(page.getByText("Set by Sam.")).toBeVisible();

  await page.goto(balances);
  await mei.goto(balances);
  for (const device of [page, mei]) {
    await expect(owes(device)).toContainText(/JPY 2250(?![\d.])/);
  }
  await mei.goto(`/trips/${trip.shareToken}/rates`);
  await expect(rateField(mei)).toHaveValue("150");
  await expect(mei.getByText("Set by Sam.")).toBeVisible();
  await meiContext.close();
});

test("E2E-31: the rates screen before another currency is used", async ({ page, request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await addExpense(request, trip, 1000, "JPY");
  await seedSam(page, trip, sam);

  await page.goto(`/trips/${trip.shareToken}`);
  await page.getByRole("link", { name: "Exchange rates" }).click();

  await expect(ratesHeading(page)).toBeVisible();
  await expect(page.getByText(NO_OTHER_CURRENCIES)).toBeVisible();
  await expect(saveRateButton(page)).toHaveCount(0);
});

test("E2E-32: an invalid rate is refused on the rates screen", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  const puts = countRatePuts(page);
  await openRates(page, trip, sam);

  for (const typed of ["0", "abc"]) {
    await rateField(page).fill(typed);
    await saveRateButton(page).click();
    await expect(page.getByText(INVALID_RATE)).toBeVisible();
    await expect(rateField(page)).toHaveValue(typed);
  }

  expect(puts).toStrictEqual([]);
  expect(await storedRates(trip)).toStrictEqual([]);
});

test("E2E-33: a rate for a currency no longer used saves nothing", async ({ page, request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await saveUsdRate(request, trip);
  await openRates(page, trip, sam);
  await expect(rateField(page)).toHaveValue("150");

  const changed = await send(request, "PATCH", trip, asCreator(trip), {
    destinationCountry: "Singapore",
    startDate: T.startDate,
    endDate: T.endDate,
    fromCurrency: "JPY",
  });
  expect(changed.status).toBe(200);
  await rateField(page).fill("160");
  await saveRateButton(page).click();

  await expect(alertWith(page, "The trip currency has changed. Nothing was saved.")).toBeVisible();
  await expect(page.getByText(NO_OTHER_CURRENCIES)).toBeVisible();
  expect(await storedRates(trip)).toStrictEqual([]);
});

test("E2E-34: a new rate after a settlement is confirmed on the screen", async ({
  page,
  request,
}) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  await saveUsdRate(request, trip);
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asMember(sam),
    data: { fromId: sam.participantId, toId: null, amount: 1000 },
  });
  expect(settled.status()).toBe(200);
  const puts = countRatePuts(page);
  await openRates(page, trip, sam);

  const panel = page.getByRole("heading", { name: "Recalculate balances?" });
  await rateField(page).fill("140.50");
  await saveRateButton(page).click();
  await expect(panel).toBeVisible();
  await expect(
    page.getByText(
      "A payment has already been settled on this trip. Saving 1 USD = 140.50 JPY recalculates the balances."
    )
  ).toBeVisible();
  await expect(rateField(page)).toHaveCount(0);
  await expect(saveRateButton(page)).toHaveCount(0);

  const sentBeforeCancel = puts.length;
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(rateField(page)).toHaveValue("140.50");
  await expect(panel).toHaveCount(0);
  expect(puts.length).toBe(sentBeforeCancel);
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);

  await saveRateButton(page).click();
  await page.getByRole("button", { name: "Save new rate" }).click();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 140.5 }]);
});

test("E2E-35: a rate save that fails keeps the typed value", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  await openRates(page, trip, sam);
  const lift = await abortRates(page, trip, "PUT");

  await rateField(page).fill("150");
  await saveRateButton(page).click();
  await expect(alertWith(page, RATE_NOT_SAVED)).toBeVisible();
  await expect(rateField(page)).toHaveValue("150");

  await lift();
  await saveRateButton(page).click();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);
});

test("a rate save in flight locks the currency and the rate", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  await openRates(page, trip, sam);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/api/trips/${trip.id}${RATES}`, async (route) => {
    if (route.request().method() === "PUT") await held;
    await route.fallback();
  });
  const currencySelect = page.getByLabel("Currency", { exact: true });

  await rateField(page).fill("150");
  await saveRateButton(page).click();
  await expect(currencySelect).toBeDisabled();
  await expect(rateField(page)).toBeDisabled();

  release();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  await expect(currencySelect).toBeEnabled();
  await expect(rateField(page)).toBeEnabled();
});

test("E2E-36: a rates screen that cannot load offers Retry", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  await seedSam(page, trip, sam);
  const lift = await abortRates(page, trip, "GET");
  await page.goto(`/trips/${trip.shareToken}/rates`);

  await expect(
    alertWith(page, "This trip could not be loaded. Could not reach the server.")
  ).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();

  await lift();
  await retry.click();
  await expect(rateField(page)).toBeVisible();
});

test("E2E-37: a member removed while on the rates screen saves nothing", async ({
  page,
  request,
}) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  await openRates(page, trip, sam);
  await removeMember(request, trip, sam);

  await rateField(page).fill("150");
  await saveRateButton(page).click();

  await expect(alertWith(page, "You have been removed from this trip.")).toBeVisible();
  await expect(rateField(page)).toHaveCount(0);
  await expect.poll(() => storedJoined(page)).toStrictEqual([]);
  expect(await storedRates(trip)).toStrictEqual([]);
});

test("E2E-38: records from before the change read the same", async ({ page, request }) => {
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

test("E2E-39: the rates and edit screens work on a phone by keyboard", async ({
  page,
  request,
}) => {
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
