import { test, expect, type Page } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  rates: "travel-expense:exchange-rates",
  link: "travel-expense:shared-trip-link",
} as const;

const DATES = { startDate: "2026-01-01", endDate: "2026-01-10" };

// U, without and with its budget.
const U_NO_BUDGET = { destinationCountry: "United States", currency: "USD", ...DATES };
const U = { ...U_NO_BUDGET, budget: 2000 };
const JAPAN = { destinationCountry: "Japan", currency: "JPY", ...DATES };
const THAILAND = { destinationCountry: "Thailand", currency: "THB", ...DATES };

// X.
const X = [
  {
    id: "x-boston",
    amount: 50,
    currency: "USD",
    category: "Food",
    date: "2026-01-02",
    paymentMethod: "Cash",
    location: "Boston",
  },
  {
    id: "x-osaka",
    amount: 3000,
    currency: "JPY",
    category: "Food",
    date: "2026-01-02",
    paymentMethod: "Cash",
    location: "Osaka",
  },
];

// R.
const R = [{ currency: "JPY", rate: 0.0067 }];

// F.
const F_TRIP = { destinationCountry: "France", currency: "EUR", ...DATES, budget: 1500 };
const F_RATES = [{ currency: "USD", rate: 0.9 }];

const HEADING = "Change the trip currency?";
const changeText = (from: string, to: string) =>
  `Your trip currency will change from ${from} to ${to}.`;
const CLEARED_TEXT =
  "Your saved exchange rates will be cleared, and the old budget will not carry over.";
const KEPT_TEXT = "Expenses you have already recorded keep their own currency.";
const STORAGE_ERROR = "Your data could not be saved. Local storage may be full or unavailable.";

// Written once per context: a reload or a later navigation keeps what the app has stored.
async function seedOnce(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((data) => {
    if (window.localStorage.getItem("e2e:seeded") !== null) return;
    window.localStorage.setItem("e2e:seeded", "1");
    for (const [key, value] of Object.entries(data)) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }, entries);
}

async function openTripSettings(page: Page, entries: Record<string, unknown>) {
  await seedOnce(page, entries);
  await page.goto("/trip/edit");
  await expect(saveButton(page)).toBeVisible();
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

// Makes setItem throw for one key, or for every key when `key` is null.
async function breakWrites(page: Page, key: string | null) {
  await page.evaluate((broken) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (broken === null || k === broken) {
        throw new DOMException("full", "QuotaExceededError");
      }
      original.call(this, k, v);
    };
  }, key);
}

const country = (page: Page) => page.getByLabel("Destination country");
const budget = (page: Page) => page.getByLabel("Budget (optional)");
const saveButton = (page: Page) => page.getByRole("button", { name: "Save changes" });
const confirmButton = (page: Page) => page.getByRole("button", { name: "Change currency" });
const cancelButton = (page: Page) => page.getByRole("button", { name: "Cancel" });
const panelHeading = (page: Page) => page.getByRole("heading", { level: 1, name: HEADING });
const storageError = (page: Page) =>
  page.getByRole("alert").filter({ hasText: STORAGE_ERROR });

async function chooseAndSave(page: Page, name: string) {
  await country(page).selectOption(name);
  await saveButton(page).click();
}

test("E2E-01: confirming a currency change clears rates and budget and keeps expenses", async ({
  page,
}) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.expenses]: X, [KEYS.rates]: R });

  await chooseAndSave(page, "Japan");
  await expect(panelHeading(page)).toBeVisible();
  await expect(page.getByText(changeText("USD", "JPY"))).toBeVisible();
  await expect(page.getByText(CLEARED_TEXT)).toBeVisible();
  await expect(page.getByText(KEPT_TEXT)).toBeVisible();
  await confirmButton(page).click();

  await expect(page).toHaveURL("/");
  const total = page
    .getByRole("heading", { name: "Total spending" })
    .locator("xpath=following-sibling::*[1]");
  await expect(total).toHaveText("JPY 3000.00");
  await expect(
    page.getByText("Converted total is incomplete. Missing a rate for USD.")
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Budget", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /USD 50\.00/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /JPY 3000\.00/ })).toBeVisible();
  expect(await stored(page, KEYS.trip)).toStrictEqual(JAPAN);
  expect(await stored(page, KEYS.rates)).toStrictEqual([]);

  await page.goto("/settings");
  await expect(page.getByLabel("Rate (1 USD = ? JPY)")).toHaveValue("");
});

test("E2E-02: a new currency asks for the budget again", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U });

  await country(page).selectOption("Japan");
  await expect(budget(page)).toHaveValue("");
  await expect(budget(page)).toHaveAccessibleDescription("Enter the budget in JPY.");
  await budget(page).fill("300000");
  await saveButton(page).click();
  await confirmButton(page).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByText("Budget: JPY 300000.00")).toBeVisible();
});

test("E2E-03: the budget field follows the currency of the chosen country", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U });

  await country(page).selectOption("Japan");
  await expect(budget(page)).toHaveValue("");

  await country(page).selectOption("United States");
  await expect(budget(page)).toHaveValue("2000");
  await expect(budget(page)).toHaveAccessibleDescription("");

  await country(page).selectOption("France");
  await budget(page).fill("100");
  await country(page).selectOption("Germany");
  await expect(budget(page)).toHaveValue("100");
  await expect(budget(page)).toHaveAccessibleDescription("Enter the budget in EUR.");

  await country(page).selectOption("Japan");
  await expect(budget(page)).toHaveValue("");
});

test("E2E-04: Cancel saves nothing and keeps what was chosen", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });

  await country(page).selectOption("Japan");
  await budget(page).fill("300000");
  await saveButton(page).click();
  await cancelButton(page).click();

  await expect(country(page)).toHaveValue("Japan");
  await expect(budget(page)).toHaveValue("300000");
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.rates)).toStrictEqual(R);

  await page.reload();
  await expect(country(page)).toHaveValue("United States");
  await expect(budget(page)).toHaveValue("2000");
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.rates)).toStrictEqual(R);
});

test("E2E-05: reloading while the confirmation is up saves nothing", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U_NO_BUDGET });

  await chooseAndSave(page, "Japan");
  await expect(panelHeading(page)).toBeVisible();
  await page.reload();

  await expect(country(page)).toHaveValue("United States");
  expect(await stored(page, KEYS.trip)).toStrictEqual(U_NO_BUDGET);
  expect(await stored(page, KEYS.expenses)).toBeNull();
  expect(await stored(page, KEYS.rates)).toBeNull();
});

test("E2E-06 [guard]: a same-currency country keeps rates and budget without asking", async ({
  page,
}) => {
  await openTripSettings(page, { [KEYS.trip]: F_TRIP, [KEYS.rates]: F_RATES });

  await chooseAndSave(page, "Germany");

  await expect(page).toHaveURL("/");
  expect(await stored(page, KEYS.trip)).toStrictEqual({
    ...F_TRIP,
    destinationCountry: "Germany",
  });
  expect(await stored(page, KEYS.rates)).toStrictEqual(F_RATES);
});

test("E2E-07: an invalid budget is refused before any confirmation", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U });

  await country(page).selectOption("Japan");
  await budget(page).fill("0");
  await saveButton(page).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "Enter a budget greater than 0." })
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: HEADING })).toHaveCount(0);
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);

  await budget(page).fill("");
  await saveButton(page).click();
  await confirmButton(page).click();

  await expect(page).toHaveURL("/");
  expect(await stored(page, KEYS.trip)).toStrictEqual(JAPAN);
});

test("E2E-08: when nothing can be written the panel says so and nothing changes", async ({
  page,
}) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.expenses]: X, [KEYS.rates]: R });
  await breakWrites(page, null);

  await chooseAndSave(page, "Japan");
  await confirmButton(page).click();

  await expect(storageError(page)).toBeVisible();
  await expect(panelHeading(page)).toBeVisible();
  await expect(page).toHaveURL("/trip/edit");
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.expenses)).toStrictEqual(X);
  expect(await stored(page, KEYS.rates)).toStrictEqual(R);

  await page.reload();
  await expect(saveButton(page)).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Budget: USD 2000.00")).toBeVisible();
  await expect(page.getByText("JPY 2000.00")).toHaveCount(0);
  await expect(page.getByText("JPY 50.00")).toHaveCount(0);
});

test("E2E-09: a failed trip write leaves the trip as it was, with rates cleared", async ({
  page,
}) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });
  await breakWrites(page, KEYS.trip);

  await chooseAndSave(page, "Japan");
  await confirmButton(page).click();

  await expect(storageError(page)).toBeVisible();
  await expect(panelHeading(page)).toBeVisible();
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.rates)).toStrictEqual([]);
});

test("E2E-10: a failed rates write changes nothing", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });
  await breakWrites(page, KEYS.rates);

  await chooseAndSave(page, "Japan");
  await confirmButton(page).click();

  await expect(storageError(page)).toBeVisible();
  await expect(panelHeading(page)).toBeVisible();
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.rates)).toStrictEqual(R);
});

test("E2E-11: an untouched form is compared with the trip as saved now", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });
  await writeStored(page, KEYS.trip, JAPAN);

  await saveButton(page).click();
  await expect(page.getByText(changeText("JPY", "USD"))).toBeVisible();
  await confirmButton(page).click();

  await expect(page).toHaveURL("/");
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.rates)).toStrictEqual([]);
});

test("E2E-12: a saved currency that changed meanwhile is asked again", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });

  await chooseAndSave(page, "Japan");
  await expect(panelHeading(page)).toBeVisible();
  await writeStored(page, KEYS.trip, THAILAND);
  await confirmButton(page).click();

  await expect(page.getByText(changeText("THB", "JPY"))).toBeVisible();
  expect(await stored(page, KEYS.trip)).toStrictEqual(THAILAND);
  expect(await stored(page, KEYS.rates)).toStrictEqual(R);

  await confirmButton(page).click();
  await expect(page).toHaveURL("/");
  expect(await stored(page, KEYS.trip)).toStrictEqual(JAPAN);
  expect(await stored(page, KEYS.rates)).toStrictEqual([]);
});

test("E2E-13 [guard]: a currency already saved elsewhere is not asked and keeps rates", async ({
  page,
}) => {
  const rates = [{ currency: "USD", rate: 150 }];
  await openTripSettings(page, { [KEYS.trip]: U });
  await writeStored(page, KEYS.trip, JAPAN);
  await writeStored(page, KEYS.rates, rates);

  await chooseAndSave(page, "Japan");

  await expect(page).toHaveURL("/");
  expect(await stored(page, KEYS.rates)).toStrictEqual(rates);
});

test("E2E-14: tapping confirm twice writes the trip once", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });

  await chooseAndSave(page, "Japan");
  await expect(panelHeading(page)).toBeVisible();
  await page.evaluate((tripKey) => {
    const original = Storage.prototype.setItem;
    document.documentElement.dataset.tripWrites = "0";
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === tripKey) {
        const root = document.documentElement;
        root.dataset.tripWrites = String(Number(root.dataset.tripWrites) + 1);
      }
      original.call(this, k, v);
    };
  }, KEYS.trip);
  await confirmButton(page).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Total spending" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-trip-writes", "1");
  expect(await stored(page, KEYS.trip)).toStrictEqual(JAPAN);
});

test("E2E-15: changing back asks again and brings nothing back", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });

  await chooseAndSave(page, "Japan");
  await confirmButton(page).click();
  await expect(page).toHaveURL("/");

  await page.goto("/trip/edit");
  await country(page).selectOption("United States");
  await expect(budget(page)).toHaveValue("");
  await expect(budget(page)).toHaveAccessibleDescription("Enter the budget in USD.");
  await saveButton(page).click();
  await expect(page.getByText(changeText("JPY", "USD"))).toBeVisible();
  await confirmButton(page).click();

  await expect(page).toHaveURL("/");
  expect(await stored(page, KEYS.trip)).toStrictEqual(U_NO_BUDGET);
  expect(await stored(page, KEYS.rates)).toStrictEqual([]);
});

test("E2E-16: a shared trip creator changes only the local copy", async ({ page }) => {
  const link = { tripId: "t1", shareToken: "s1", creatorToken: "c1" };
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && new URL(request.url()).pathname.startsWith("/api/")) {
      writes.push(`${request.method()} ${request.url()}`);
    }
  });
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.link]: link });

  await chooseAndSave(page, "Japan");
  await confirmButton(page).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Total spending" })).toBeVisible();
  expect(await stored(page, KEYS.trip)).toStrictEqual(JAPAN);
  expect(await stored(page, KEYS.link)).toStrictEqual(link);
  expect(writes).toEqual([]);
});

test("E2E-17: the confirmation fits a phone and works from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openTripSettings(page, { [KEYS.trip]: U });

  await chooseAndSave(page, "Japan");
  const sentences = page
    .getByRole("alert")
    .filter({ hasText: changeText("USD", "JPY") });
  await expect(sentences).toContainText(CLEARED_TEXT);
  await expect(sentences).toContainText(KEPT_TEXT);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await cancelButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(saveButton(page)).toBeVisible();

  await saveButton(page).click();
  await confirmButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/");
});

test("E2E-18: a second choice after Cancel is asked for its own currencies", async ({ page }) => {
  await openTripSettings(page, { [KEYS.trip]: U, [KEYS.rates]: R });

  await chooseAndSave(page, "Japan");
  await cancelButton(page).click();
  await chooseAndSave(page, "France");

  await expect(page.getByText(changeText("USD", "EUR"))).toBeVisible();
  expect(await stored(page, KEYS.trip)).toStrictEqual(U);
  expect(await stored(page, KEYS.rates)).toStrictEqual(R);
});

const REFUSED_RATE =
  "The trip currency has changed, so this rate was not saved. Reload the page to enter a rate for the new currency.";

const expenseIn = (currency: string) => [
  {
    id: "x-other",
    amount: 20,
    currency,
    category: "Food",
    date: "2026-01-02",
    paymentMethod: "Cash",
    location: "Paris",
  },
];

const saveRateButton = (page: Page) =>
  page.getByRole("button", { name: "Save exchange rate" });
const refusedRate = (page: Page) => page.getByRole("alert").filter({ hasText: REFUSED_RATE });
const rateSaved = (page: Page) => page.getByText("Exchange rate saved.");

// Opens /settings with one 20-unit expense and no saved rate; answers the rate field.
async function openRateForm(page: Page, trip: typeof U_NO_BUDGET, expenseCurrency: string) {
  await seedOnce(page, { [KEYS.trip]: trip, [KEYS.expenses]: expenseIn(expenseCurrency) });
  await page.goto("/settings");
  const field = page.getByLabel(`Rate (1 ${expenseCurrency} = ? ${trip.currency})`);
  await expect(field).toBeVisible();
  return field;
}

test("E2E-19: a rate typed before the currency changed elsewhere is refused", async ({
  page,
  context,
}) => {
  const rate = await openRateForm(page, U_NO_BUDGET, "EUR");
  await rate.fill("1.10");

  const other = await context.newPage();
  await other.goto("/trip/edit");
  await expect(country(other)).toHaveValue("United States");
  await chooseAndSave(other, "Japan");
  await confirmButton(other).click();
  await expect(other).toHaveURL("/");

  await saveRateButton(page).click();

  await expect(refusedRate(page)).toBeVisible();
  await expect(rateSaved(page)).toHaveCount(0);
  await expect(rate).toHaveValue("1.10");
  expect(await stored(page, KEYS.rates)).toStrictEqual([]);
});

test("E2E-20 [guard]: a same-currency change elsewhere does not refuse the rate", async ({
  page,
}) => {
  const france = { destinationCountry: "France", currency: "EUR", ...DATES };
  const rate = await openRateForm(page, france, "USD");
  await writeStored(page, KEYS.trip, { ...france, destinationCountry: "Germany" });

  await rate.fill("0.9");
  await saveRateButton(page).click();

  await expect(rateSaved(page)).toBeVisible();
  expect(await stored(page, KEYS.rates)).toStrictEqual([{ currency: "USD", rate: 0.9 }]);
});

test("E2E-21: a rate is refused when the saved trip is gone", async ({ page }) => {
  const rate = await openRateForm(page, U_NO_BUDGET, "EUR");
  await page.evaluate((key) => window.localStorage.removeItem(key), KEYS.trip);

  await rate.fill("1.10");
  await saveRateButton(page).click();

  await expect(refusedRate(page)).toBeVisible();
  await expect(rateSaved(page)).toHaveCount(0);
  expect((await stored(page, KEYS.rates)) ?? []).toStrictEqual([]);
});

test("E2E-22 [guard]: broken storage shows the storage sentence, not the refused rate", async ({
  page,
}) => {
  const rate = await openRateForm(page, U_NO_BUDGET, "EUR");
  await breakWrites(page, null);

  await rate.fill("1.10");
  await saveRateButton(page).click();

  await expect(storageError(page)).toBeVisible();
  await expect(refusedRate(page)).toHaveCount(0);
  await expect(rateSaved(page)).toHaveCount(0);
});
