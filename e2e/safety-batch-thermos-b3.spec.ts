import { test, expect, type Page } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  rates: "travel-expense:exchange-rates",
  link: "travel-expense:shared-trip-link",
} as const;

const CREATED_KEY = "travel-expense:created-trips";
const TRIP_URL = /\/trips\/[^/]+$/;

async function openSetupForm(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeVisible();
}

async function fillSetupForm(page: Page) {
  await page.getByLabel("Your name").fill("Amira");
  await page.getByLabel("Destination country").selectOption("Japan");
  await page.getByLabel("Start date").fill("2026-03-01");
  await page.getByLabel("End date").fill("2026-03-08");
  await page.getByLabel("Budget (optional)").fill("90000");
}

// The stored strings, so that any rewrite of a value shows.
async function storedText(page: Page): Promise<Record<string, string | null>> {
  return page.evaluate(
    (keys) =>
      Object.fromEntries(keys.map((key) => [key, window.localStorage.getItem(key)])),
    Object.values(KEYS)
  );
}

test("a setup form left open does not replace a trip saved since", async ({ page }) => {
  await openSetupForm(page);
  await fillSetupForm(page);

  // What another tab would have saved while this form was on screen.
  const otherTab: [string, unknown][] = [
    [
      KEYS.trip,
      {
        destinationCountry: "United States",
        currency: "USD",
        startDate: "2026-01-01",
        endDate: "2026-01-10",
        budget: 2000,
      },
    ],
    [KEYS.rates, [{ currency: "JPY", rate: 0.0067 }]],
    [
      KEYS.expenses,
      [
        {
          id: "x-boston",
          amount: 50,
          currency: "USD",
          category: "Food",
          date: "2026-01-02",
          paymentMethod: "Cash",
          location: "Boston",
        },
      ],
    ],
    [KEYS.link, { tripId: "trip-1", shareToken: "share-1", creatorToken: "creator-1" }],
  ];
  await page.evaluate((entries) => {
    for (const [key, value] of entries) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }, otherTab);
  const before = await storedText(page);

  await page.getByRole("button", { name: "Start tracking" }).click();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(page.getByRole("heading", { level: 1, name: "Japan" })).toBeVisible();
  await expect(page.getByText(/already set up/i)).toHaveCount(0);
  expect(await storedText(page)).toEqual(before);
});

test("with no saved trip, the setup form creates one and refuses nothing", async ({ page }) => {
  await openSetupForm(page);
  await fillSetupForm(page);

  await page.getByRole("button", { name: "Start tracking" }).click();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(page.getByRole("heading", { level: 1, name: "Japan" })).toBeVisible();
  await expect(page.getByRole("main").getByText("Budget: JPY 90000")).toBeVisible();
  const created = await page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "[]") as { trip: unknown }[],
    CREATED_KEY
  );
  expect(created).toHaveLength(1);
  expect(created[0].trip).toMatchObject({
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: "2026-03-01",
    endDate: "2026-03-08",
  });
  expect((await storedText(page))[KEYS.trip]).toBeNull();
});
