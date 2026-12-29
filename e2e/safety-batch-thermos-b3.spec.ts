import { test, expect, type Page } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  rates: "travel-expense:exchange-rates",
  link: "travel-expense:shared-trip-link",
} as const;

const MESSAGE = "A trip was already set up in another tab. Reload the page to see it.";

async function openSetupForm(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeVisible();
}

async function fillSetupForm(page: Page) {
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

  // Next.js's route announcer is a second role="alert", so match on the text.
  await expect(page.getByRole("alert").filter({ hasText: MESSAGE })).toHaveText(MESSAGE);
  await expect(page.getByLabel("Destination country")).toHaveValue("Japan");
  await expect(page.getByLabel("Start date")).toHaveValue("2026-03-01");
  await expect(page.getByLabel("End date")).toHaveValue("2026-03-08");
  await expect(page.getByLabel("Budget (optional)")).toHaveValue("90000");
  await expect(page.getByRole("button", { name: "Start tracking" })).toBeEnabled();
  expect(await storedText(page)).toEqual(before);
});

test("[guard] with no saved trip, the setup form creates one and refuses nothing", async ({
  page,
}) => {
  await openSetupForm(page);
  await fillSetupForm(page);

  await page.getByRole("button", { name: "Start tracking" }).click();

  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeHidden();
  await expect(page.getByText(MESSAGE)).toHaveCount(0);
  const trip = await page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "null") as unknown,
    KEYS.trip
  );
  expect(trip).toEqual({
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: "2026-03-01",
    endDate: "2026-03-08",
    budget: 90000,
  });
});
