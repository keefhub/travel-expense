import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts — not guessed.
const STORAGE_KEYS = {
  trip: "travel-expense:trip",
  sharedTripLink: "travel-expense:shared-trip-link",
} as const;

const TRIP = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

interface SharedTripLinkSeed {
  tripId: string;
  shareToken: string;
  creatorToken: string;
}

// An old trip and, when the scenario starts from it, the old creator link,
// seeded before the page's first render.
async function seed(page: Page, sharedTripLink: SharedTripLinkSeed | null = null) {
  await page.addInitScript(
    ([keys, trip, link]) => {
      window.localStorage.setItem(keys.trip, JSON.stringify(trip));
      if (link) {
        window.localStorage.setItem(keys.sharedTripLink, JSON.stringify(link));
      }
    },
    [STORAGE_KEYS, TRIP, sharedTripLink] as const
  );
}

// A real trip row, made by a direct API call, so the server knows the seeded tokens.
async function createRealTripLink(request: APIRequestContext): Promise<SharedTripLinkSeed> {
  const response = await request.post("/api/trips", { data: TRIP });
  const body = (await response.json()) as {
    id: string;
    shareToken: string;
    creatorToken: string;
  };
  return { tripId: body.id, shareToken: body.shareToken, creatorToken: body.creatorToken };
}

test.describe("feature 016 — generate a shareable trip link", () => {
  test("starting a new trip keeps the old link and gives the new trip a link of its own", async ({
    page,
    request,
  }) => {
    const link = await createRealTripLink(request);
    await seed(page, link);
    const deletes: string[] = [];
    page.on("request", (sent) => {
      if (sent.method() === "DELETE") deletes.push(sent.url());
    });
    await page.goto("/trip/new");

    await page.getByLabel("Your name").fill("Amira");
    await page.getByLabel("Destination country").selectOption("France");
    await page.getByLabel("Start date").fill("2026-03-01");
    await page.getByLabel("End date").fill("2026-03-10");
    await page.getByRole("button", { name: "Start tracking" }).click();

    await expect(page).toHaveURL(/\/trips\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "France" })).toBeVisible();
    const newToken = new URL(page.url()).pathname.split("/")[2];
    expect(newToken).not.toBe(link.shareToken);
    await expect(
      page.getByRole("main").getByText(`${new URL(page.url()).origin}/join/${newToken}`)
    ).toBeVisible();
    const stored = await page.evaluate(
      (keys) => ({
        link: window.localStorage.getItem(keys.sharedTripLink),
        trip: window.localStorage.getItem(keys.trip),
      }),
      STORAGE_KEYS
    );
    expect(stored).toEqual({ link: JSON.stringify(link), trip: JSON.stringify(TRIP) });

    // The server still has the old trip.
    expect(deletes).toEqual([]);
    const old = await request.get(`/api/trips/${link.tripId}`, {
      headers: { "x-creator-token": link.creatorToken },
    });
    expect(old.status()).toBe(200);
  });
});
