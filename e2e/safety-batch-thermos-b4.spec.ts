import { test, expect, type Page } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  rates: "travel-expense:exchange-rates",
} as const;

const MESSAGE = "A trip was already set up in another tab. Reload the page to see it.";

const OTHER_TRIP = {
  destinationCountry: "United States",
  currency: "USD",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
  budget: 2000,
};

// Opens the form with no trip, fills it, lets "another tab" save a trip, then submits.
async function reachTripExistsMessage(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeVisible();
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

  await page.getByRole("button", { name: "Start tracking" }).click();

  // Next.js's route announcer is a second role="alert", so match on the text.
  await expect(page.getByRole("alert").filter({ hasText: MESSAGE })).toHaveText(MESSAGE);
}

// The stored strings, so that any rewrite of a value shows.
async function storedText(page: Page): Promise<Record<string, string | null>> {
  return page.evaluate(
    (keys) =>
      Object.fromEntries(keys.map((key) => [key, window.localStorage.getItem(key)])),
    Object.values(KEYS)
  );
}

test("Show the trip opens the saved trip's dashboard without a reload and writes nothing", async ({
  page,
}) => {
  await reachTripExistsMessage(page);
  const before = await storedText(page);
  // A reload or a full navigation would drop this.
  await page.evaluate(() => {
    document.documentElement.dataset.sameDocument = "yes";
  });

  await page.getByRole("button", { name: "Show the trip", exact: true }).click();

  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await expect(page.getByText("Trip to United States (2026-01-01 to 2026-01-10")).toBeVisible();
  await expect(page.getByText("Budget: USD 2000.00")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set up your trip" })).toBeHidden();
  await expect(page).toHaveURL("/");
  await expect(page.locator("html")).toHaveAttribute("data-same-document", "yes");
  expect(await storedText(page)).toEqual(before);
});

test("Show the trip with the saved trip gone clears the message and the form can create one", async ({
  page,
}) => {
  await reachTripExistsMessage(page);
  await page.evaluate((key) => window.localStorage.removeItem(key), KEYS.trip);

  const showTrip = page.getByRole("button", { name: "Show the trip", exact: true });
  await showTrip.click();

  await expect(page.getByText(MESSAGE)).toHaveCount(0);
  await expect(showTrip).toHaveCount(0);
  await expect(page.getByLabel("Destination country")).toHaveValue("Japan");
  await expect(page.getByLabel("Start date")).toHaveValue("2026-03-01");
  await expect(page.getByLabel("End date")).toHaveValue("2026-03-08");
  await expect(page.getByLabel("Budget (optional)")).toHaveValue("90000");

  await page.getByRole("button", { name: "Start tracking" }).click();

  await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
  await expect(page.getByText("Trip to Japan (2026-03-01 to 2026-03-08")).toBeVisible();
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
