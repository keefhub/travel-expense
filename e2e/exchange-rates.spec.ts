// The rates that convert other currencies into the trip currency.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  reply,
  alertWith,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  storedJoined,
  type CreatedSharedTrip,
  type Participant,
} from "./support/sharedTrips";

// Trip T: Japan, JPY, five days, no budget, created by Mei.
const T = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2027-03-01",
  endDate: "2027-03-05",
};

const T_WITH_MEI = { ...T, creatorName: "Mei" };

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

const UNREACHED = "Could not reach the server. Check your connection and try again.";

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

const RATES = "/exchange-rates";

const RATE_NEEDS_CONFIRMATION = {
  status: 409,
  body: {
    error: "A payment has been settled on this trip. Confirm the new rate to save it.",
    code: "rate-needs-confirmation",
  },
};

const putRate = (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string>,
  data: Record<string, unknown>
) => send(request, "PUT", trip, headers, data, RATES);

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

test("a rate change after a settlement needs a confirmation", async ({ request }) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  await addUsdDinner(request, trip, sam);
  expect((await putRate(request, trip, asMember(sam), { currency: "USD", rate: 150 })).status).toBe(
    200
  );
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
  expect(await mei({ currency: "USD", rate: 140, confirmed: true })).toMatchObject(usd(140, "Mei"));

  expect(await mei({ currency: "EUR", rate: 160 })).toStrictEqual(RATE_NEEDS_CONFIRMATION);
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 140 }]);
});

const RATE_NOT_SAVED = `The rate could not be saved. ${UNREACHED}`;

const RATE_SAVED = "Exchange rate saved.";

const NO_OTHER_CURRENCIES = "No other currencies recorded yet.";

const INVALID_RATE = "Enter an exchange rate greater than 0.";

const NOT_PLAIN = "Use only digits and a point. Write the number like 1000 or 1.5.";

const RATE_LIMIT = "Enter an exchange rate of 1,000,000 or less.";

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

test("a member's rate completes the balances", async ({ page, browser, request }) => {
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

test("the rates screen before another currency is used", async ({ page, request }) => {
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

test("an invalid rate is refused on the rates screen", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  const puts = countRatePuts(page);
  await openRates(page, trip, sam);

  for (const [typed, message] of [
    ["0", INVALID_RATE],
    ["abc", INVALID_RATE],
    ["0x10", NOT_PLAIN],
    ["1e3", NOT_PLAIN],
    ["1000000.01", RATE_LIMIT],
    ["9".repeat(400), RATE_LIMIT],
  ]) {
    await rateField(page).fill(typed);
    await saveRateButton(page).click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(rateField(page)).toHaveValue(typed);
  }

  expect(puts).toStrictEqual([]);
  expect(await storedRates(trip)).toStrictEqual([]);
});

test("a rate for a currency no longer used saves nothing", async ({ page, request }) => {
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

test("a new rate after a settlement is confirmed on the screen", async ({ page, request }) => {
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

test("a rate save that fails keeps the typed value", async ({ page, request }) => {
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

test("a rate someone else saved meanwhile is not silently replaced", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  await openRates(page, trip, sam);
  await expect(rateField(page)).toHaveValue("");
  await saveUsdRate(request, trip);

  await rateField(page).fill("140");
  await saveRateButton(page).click();

  await expect(
    alertWith(page, "This rate has changed to 1 USD = 150 JPY. Nothing was saved.")
  ).toBeVisible();
  await expect(rateField(page)).toHaveValue("140");
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 150 }]);

  await saveRateButton(page).click();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 140 }]);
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

test("a member removed while on the rates screen saves nothing", async ({ page, request }) => {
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

test("a member's saved rate is what the API reports and completes the balances", async ({
  request,
}) => {
  const { trip, sam } = await tripWithUsdDinner(request);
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
  expect(await send(request, "GET", trip, asCreator(trip), undefined, RATES)).toStrictEqual({
    status: 200,
    body: { tripCurrency: "JPY", rates },
  });
  expect(
    await send(request, "GET", trip, asCreator(trip), undefined, "/balances")
  ).toMatchObject({
    status: 200,
    body: {
      tripCurrency: "JPY",
      balances: {
        isComplete: true,
        missingCurrencies: [],
        lines: [{ fromName: "Sam", toName: "Mei", amount: 2250 }],
      },
    },
  });
});

test("the server refuses a rate above the limit", async ({ request }) => {
  const { trip } = await tripWithUsdDinner(request);

  for (const rate of [1000001, 1e21, 1e308]) {
    expect(
      await putRate(request, trip, asCreator(trip), { currency: "USD", rate }),
      String(rate)
    ).toStrictEqual({ status: 400, body: { error: "Invalid exchange rate." } });
  }
  expect((await putRate(request, trip, asCreator(trip), { currency: "USD", rate: 1000000 })).status).toBe(200);
});

test("a stored rate above the limit counts as missing until it is replaced", async ({
  page,
  request,
}) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  const database = await localDatabase();
  try {
    await database.exchangeRate.create({ data: { tripId: trip.id, currency: "USD", rate: 1e308 } });
  } finally {
    await database.$disconnect();
  }
  await seedSam(page, trip, sam);

  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByText("Converted total is incomplete. Missing a rate for USD.")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(/Infinity|NaN|e\+/);
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(page.getByText("Balances are incomplete. Missing a rate for USD.")).toBeVisible();

  await page.goto(`/trips/${trip.shareToken}/rates`);
  await expect(rateField(page)).toHaveValue(/^1\d+$/);
  await rateField(page).fill("150");
  await saveRateButton(page).click();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(owes(page)).toContainText("JPY 2250");
});

test("a very small rate is shown as it can be typed, and saves again", async ({ page, request }) => {
  const { trip, sam } = await tripWithUsdDinner(request);
  expect(
    (await putRate(request, trip, asCreator(trip), { currency: "USD", rate: 0.00000025 })).status
  ).toBe(200);
  await openRates(page, trip, sam);

  await expect(rateField(page)).toHaveValue("0.00000025");
  await saveRateButton(page).click();
  await expect(page.getByText(RATE_SAVED)).toBeVisible();
  expect(await storedRates(trip)).toStrictEqual([{ currency: "USD", rate: 0.00000025 }]);
});
