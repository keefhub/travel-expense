import { test, expect, type Page, type Route } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  link: "travel-expense:shared-trip-link",
} as const;

const TRIP = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

const UNREACHABLE = "Could not reach the server. Check your connection and try again.";
const NOT_SAVED = "Your data could not be saved. Local storage may be full or unavailable.";

const OLD_LINK = { tripId: "old-trip", shareToken: "old-share", creatorToken: "old-creator" };
const NEW_LINK = { tripId: "new-trip", shareToken: "new-share", creatorToken: "new-creator" };

// Written once: a later navigation keeps what the app has stored.
async function seedTripOnce(page: Page) {
  await page.addInitScript(
    ([key, value]) => {
      if (window.localStorage.getItem("e2e:seeded") !== null) return;
      window.localStorage.setItem("e2e:seeded", "1");
      window.localStorage.setItem(key, value);
    },
    [KEYS.trip, JSON.stringify(TRIP)] as const
  );
}

async function stored(page: Page, key: string): Promise<unknown> {
  return page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? "null"), key);
}

// ShareTripLink's own section: the h2 is a direct child of it.
const shareSection = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "Invite friends" }).locator("..");
const joinLink = (page: Page) => shareSection(page).locator("p").filter({ hasText: "/join/" });

// Confirms the share, holds the request, runs `change` on storage, then lets the request reach the server.
async function shareWhileStorageChanges(page: Page, change: () => Promise<void>) {
  await seedTripOnce(page);
  const held: Route[] = [];
  await page.route("**/api/trips", (route) => {
    held.push(route);
  });

  await page.goto("/settings");
  await shareSection(page).getByRole("button", { name: "Invite friends" }).click();
  await shareSection(page).getByRole("button", { name: "Share trip" }).click();
  await expect.poll(() => held.length).toBe(1);

  await change();
  await held[0].continue();
}

const replaceTrip = (page: Page, changes: Record<string, unknown>) =>
  page.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    [KEYS.trip, JSON.stringify({ ...TRIP, ...changes })] as const
  );

async function expectNoLinkSaved(page: Page) {
  await expect(shareSection(page).getByRole("alert")).toHaveText([UNREACHABLE]);
  await expect(joinLink(page)).toHaveCount(0);
  expect(await stored(page, KEYS.link)).toBeNull();
}

const REPLACEMENTS = [
  { field: "country", changes: { destinationCountry: "France", currency: "EUR" } },
  { field: "start date", changes: { startDate: "2026-01-03" } },
  { field: "end date", changes: { endDate: "2026-01-12" } },
];

for (const { field, changes } of REPLACEMENTS) {
  test(`a share reply saves no link when the trip's ${field} was replaced`, async ({ page }) => {
    await shareWhileStorageChanges(page, () => replaceTrip(page, changes));

    await expectNoLinkSaved(page);
    expect(await stored(page, KEYS.trip)).toEqual({ ...TRIP, ...changes });
  });
}

test("a share reply saves no link when the trip was removed", async ({ page }) => {
  await shareWhileStorageChanges(page, () =>
    page.evaluate((key) => window.localStorage.removeItem(key), KEYS.trip)
  );

  await expectNoLinkSaved(page);
  expect(await stored(page, KEYS.trip)).toBeNull();
});

test("[guard] a share reply saves the link when only the budget changed", async ({ page }) => {
  await shareWhileStorageChanges(page, () => replaceTrip(page, { budget: 5000 }));

  await expect(joinLink(page)).toContainText("/join/");
  expect(await stored(page, KEYS.link)).toMatchObject({
    tripId: expect.any(String),
    shareToken: expect.any(String),
    creatorToken: expect.any(String),
  });
});

test("a share reply shows the storage sentence when storage broke meanwhile", async ({ page }) => {
  await shareWhileStorageChanges(page, () =>
    page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new Error("QuotaExceededError");
      };
    })
  );

  await expect(shareSection(page).getByRole("alert")).toHaveText([NOT_SAVED]);
  await expect(joinLink(page)).toHaveCount(0);
  expect(await stored(page, KEYS.link)).toBeNull();
});

test("a trip edited while the share notice is open is the one shared", async ({ page }) => {
  await seedTripOnce(page);
  const posted: unknown[] = [];
  await page.route("**/api/trips", (route) => {
    posted.push(route.request().postDataJSON());
    return route.continue();
  });

  await page.goto("/settings");
  await shareSection(page).getByRole("button", { name: "Invite friends" }).click();
  await replaceTrip(page, { endDate: "2026-01-12" });
  await shareSection(page).getByRole("button", { name: "Share trip" }).click();

  await expect(joinLink(page)).toContainText("/join/");
  expect(posted).toEqual([{ ...TRIP, endDate: "2026-01-12" }]);
});

// Starts a regeneration of OLD_LINK, holds it, runs `change` on storage, then replies with a new token.
async function regenerateWhileStorageChanges(page: Page, change: () => Promise<void>) {
  await seedTripOnce(page);
  const held: Route[] = [];
  await page.route("**/api/trips/*/regenerate", (route) => {
    held.push(route);
  });

  await page.goto("/settings");
  await page.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    [KEYS.link, JSON.stringify(OLD_LINK)] as const
  );
  await page.reload();
  await shareSection(page).getByRole("button", { name: "Generate new link" }).click();
  await expect.poll(() => held.length).toBe(1);

  await change();
  await held[0].fulfill({ json: { shareToken: "late-share" } });
}

test("a late regeneration reply leaves another trip's link alone", async ({ page }) => {
  await regenerateWhileStorageChanges(page, () =>
    page.evaluate(
      ([key, value]) => window.localStorage.setItem(key, value),
      [KEYS.link, JSON.stringify(NEW_LINK)] as const
    )
  );

  await expect(joinLink(page)).toContainText("/join/new-share");
  expect(await stored(page, KEYS.link)).toEqual(NEW_LINK);
});

test("a late regeneration reply does not bring back a cleared link", async ({ page }) => {
  await regenerateWhileStorageChanges(page, () =>
    page.evaluate((key) => window.localStorage.removeItem(key), KEYS.link)
  );

  await expect(shareSection(page).getByRole("alert")).toHaveText([UNREACHABLE]);
  expect(await stored(page, KEYS.link)).toBeNull();
});
