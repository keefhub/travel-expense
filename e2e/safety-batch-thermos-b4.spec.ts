import { test, expect, type Page } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  rates: "travel-expense:exchange-rates",
} as const;

const CREATED_KEY = "travel-expense:created-trips";

const OTHER_TRIP = {
  destinationCountry: "United States",
  currency: "USD",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
  budget: 2000,
};

// Opens the form with no trip, fills it and lets "another tab" save a trip.
async function fillWhileAnotherTabSaves(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeVisible();
  await page.getByLabel("Your name").fill("Amira");
  await page.getByLabel("Destination country").selectOption("Japan");
  await page.getByLabel("Start date").fill("2026-03-01");
  await page.getByLabel("End date").fill("2026-03-08");
  await page.getByLabel("Budget (optional)").fill("90000");

  await page.evaluate(
    ([keys, trip]) => {
      window.localStorage.setItem(keys.trip, JSON.stringify(trip));
      window.localStorage.setItem(keys.rates, JSON.stringify([{ currency: "JPY", rate: 0.0067 }]));
    },
    [KEYS, OTHER_TRIP] as const
  );
}

// Submits the form and expects the new shared trip's page, with no refusal on the way.
async function createAndExpectTripPage(page: Page) {
  await page.getByRole("button", { name: "Start tracking" }).click();

  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Japan" })).toBeVisible();
  await expect(page.getByText(/already set up/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show the trip", exact: true })).toHaveCount(0);
  const created = await page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown[],
    CREATED_KEY
  );
  expect(created).toHaveLength(1);
}

// The stored strings, so that any rewrite of a value shows.
async function storedText(page: Page): Promise<Record<string, string | null>> {
  return page.evaluate(
    (keys) =>
      Object.fromEntries(keys.map((key) => [key, window.localStorage.getItem(key)])),
    Object.values(KEYS)
  );
}

test("a trip saved in another tab does not stop creating one, and nothing of it is written", async ({
  page,
}) => {
  await fillWhileAnotherTabSaves(page);
  const before = await storedText(page);

  await createAndExpectTripPage(page);

  expect(await storedText(page)).toEqual(before);
});

test("with the trip saved in another tab gone again, the form creates one", async ({ page }) => {
  await fillWhileAnotherTabSaves(page);
  await page.evaluate((key) => window.localStorage.removeItem(key), KEYS.trip);

  await createAndExpectTripPage(page);

  expect((await storedText(page))[KEYS.trip]).toBeNull();
});
