import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  J,
  STORAGE_KEYS,
  asCreator,
  asMember,
  createTrip,
  fillTripSetup,
  join,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const J_NO_BUDGET = {
  destinationCountry: J.destinationCountry,
  currency: J.currency,
  startDate: J.startDate,
  endDate: J.endDate,
};

const INVALID_TRIP = { status: 400, body: { error: "Invalid trip data." } };

// The status and body of one GET. A body that is not JSON is kept as text, so a
// missing route shows up in the diff instead of as a parse error.
async function read(
  request: APIRequestContext,
  path: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: unknown }> {
  const response = await request.get(path, { headers });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

test("E2E-01: a member of a trip reads it with its budget", async ({ request }) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const plain = await createTrip(request, J_NO_BUDGET);

  expect({
    creator: await read(request, `/api/trips/${trip.id}`, asCreator(trip)),
    member: await read(request, `/api/trips/${trip.id}`, asMember(alex)),
    membership: await read(request, `/api/join/membership/${trip.id}`, asMember(alex)),
    noBudget: await read(request, `/api/trips/${plain.id}`, asCreator(plain)),
  }).toStrictEqual({
    creator: { status: 200, body: { id: trip.id, ...J } },
    member: { status: 200, body: { id: trip.id, ...J } },
    membership: { status: 200, body: { id: trip.id, ...J } },
    noBudget: { status: 200, body: { id: plain.id, ...J_NO_BUDGET } },
  });
});

test("E2E-02: only a member reads a trip, and a deleted trip is gone", async ({ request }) => {
  const tripA = await createTrip(request);
  const tripB = await createTrip(request);
  const path = `/api/trips/${tripA.id}`;
  const notAMember = {
    status: 403,
    body: { error: "Not authorized.", code: "not-a-member" },
  };

  const noToken = await read(request, path);
  const otherCreator = await read(request, path, asCreator(tripB));

  expect({ noToken, otherCreator }).toEqual({
    noToken: notAMember,
    otherCreator: notAMember,
  });
  expect(JSON.stringify([noToken.body, otherCreator.body])).not.toContain(J.destinationCountry);

  const deleted = await request.delete(path, { headers: asCreator(tripA) });
  expect(deleted.status()).toBe(200);

  expect(await read(request, path, asCreator(tripA))).toEqual({
    status: 404,
    body: { error: "Trip not found.", code: "trip-gone" },
  });
});

test("E2E-03: a new trip with an unsupported country, dates or budget is refused", async ({
  request,
}) => {
  const post = async (data: Record<string, unknown>) => {
    const response = await request.post("/api/trips", { data });
    return { status: response.status(), body: (await response.json()) as unknown };
  };

  expect({
    endBeforeStart: await post({ ...J, startDate: "2026-10-01", endDate: "2026-09-30" }),
    budgetZero: await post({ ...J, budget: 0 }),
    budgetNegative: await post({ ...J, budget: -5 }),
    unknownCountry: await post({ ...J, destinationCountry: "Atlantis" }),
  }).toEqual({
    endBeforeStart: INVALID_TRIP,
    budgetZero: INVALID_TRIP,
    budgetNegative: INVALID_TRIP,
    unknownCountry: INVALID_TRIP,
  });

  const oneDay = await post({ ...J_NO_BUDGET, endDate: J_NO_BUDGET.startDate });
  expect(oneDay.status).toBe(201);
});

test("E2E-04: [guard] a link holder who has not joined is not told the budget", async ({
  request,
}) => {
  const trip = await createTrip(request);

  expect(await read(request, `/api/join/${trip.shareToken}`)).toStrictEqual({
    status: 200,
    body: { id: trip.id, ...J_NO_BUDGET },
  });
});

// The trip as this device stores it: the summary fields only, so no budget.
const summaryOf = (trip: CreatedSharedTrip, data: TripData = J) => ({
  id: trip.id,
  destinationCountry: data.destinationCountry,
  currency: data.currency,
  startDate: data.startDate,
  endDate: data.endDate,
});

// The old single creator link.
const linkOf = (trip: CreatedSharedTrip) => ({
  tripId: trip.id,
  shareToken: trip.shareToken,
  creatorToken: trip.creatorToken,
});

const createdEntry = (trip: CreatedSharedTrip, data: TripData = J) => ({
  ...linkOf(trip),
  trip: summaryOf(trip, data),
});

const joinedEntry = (
  trip: CreatedSharedTrip,
  member: Participant,
  name: string,
  data: TripData = J
) => ({
  tripId: trip.id,
  shareToken: trip.shareToken,
  participantId: member.participantId,
  participantToken: member.participantToken,
  participantName: name,
  trip: summaryOf(trip, data),
});

// A solo trip that differs from J, so a page showing it is told apart from the server's.
const SOLO = {
  destinationCountry: "France",
  currency: "EUR",
  startDate: "2026-05-01",
  endDate: "2026-05-03",
};

const stored = (page: Page, key: string) =>
  page.evaluate((name) => window.localStorage.getItem(name), key);

const storedJson = async (page: Page, key: string): Promise<unknown> =>
  JSON.parse((await stored(page, key)) ?? "null") as unknown;

const tripHeading = (page: Page, name = "Japan") =>
  page.getByRole("main").getByRole("heading", { level: 1, name, exact: true });

const mainLink = (page: Page, name: string) =>
  page.getByRole("main").getByRole("link", { name, exact: true });

async function participantNames(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<string[]> {
  const response = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { participants: { name: string }[] };
  return body.participants.map((participant) => participant.name);
}

test("E2E-05: a created trip has a trip page with its details and actions", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}`);

  const main = page.getByRole("main");
  await expect(tripHeading(page)).toBeVisible();
  await expect(main.getByText("2026-10-01 to 2026-10-10")).toBeVisible();
  await expect(main.getByText(/\b10 days\b/)).toBeVisible();
  await expect(main.getByText("Currency: JPY")).toBeVisible();
  await expect(main.getByText("Budget: JPY 200000")).toBeVisible();
  for (const name of ["Add expense", "View balances", "Manage participants", "New trip"]) {
    await expect(mainLink(page, name)).toBeVisible();
  }
});

test("E2E-06: a trip without a budget shows no budget line", async ({ page, request }) => {
  const data = {
    destinationCountry: J.destinationCountry,
    currency: J.currency,
    startDate: J.startDate,
    endDate: J.endDate,
  };
  const trip = await createTrip(request, data);
  await seedDevice(page, { createdTrips: [createdEntry(trip, data)] });

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(tripHeading(page)).toBeVisible();
  await expect(mainLink(page, "Add expense")).toBeVisible();
  await expect(page.getByRole("main").getByText(/budget|remaining/i)).toHaveCount(0);
});

test("E2E-07: a member sees the trip page with the budget, which is not stored", async ({
  page,
  request,
}) => {
  const data = {
    destinationCountry: "Singapore",
    currency: "SGD",
    startDate: "2027-03-01",
    endDate: "2027-03-01",
    budget: 1500,
  };
  const trip = await createTrip(request, data);
  const ana = await join(request, trip, "Ana");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ana, "Ana", data)] });

  await page.goto(`/trips/${trip.shareToken}`);

  const main = page.getByRole("main");
  await expect(tripHeading(page, "Singapore")).toBeVisible();
  await expect(main.getByText("Joined as Ana.")).toBeVisible();
  await expect(main.getByText(/\b1 day\b/)).toBeVisible();
  await expect(main.getByText("Budget: SGD 1500.00")).toBeVisible();
  await expect(mainLink(page, "View participants")).toBeVisible();
  await expect(mainLink(page, "Manage participants")).toHaveCount(0);

  expect(await storedJson(page, STORAGE_KEYS.joinedTrips)).toStrictEqual([
    joinedEntry(trip, ana, "Ana", data),
  ]);
});

test("E2E-08: a server problem keeps the created trip, and Retry loads it", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const entry = createdEntry(trip);
  await seedDevice(page, { createdTrips: [entry] });
  const path = `**/api/trips/${trip.id}`;
  await page.route(path, (route) =>
    route.fulfill({ status: 500, json: { error: "Could not load the trip." } })
  );

  await page.goto(`/trips/${trip.shareToken}`);

  const main = page.getByRole("main");
  await expect(main.getByRole("alert")).toContainText("This trip could not be loaded.");
  const retry = main.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  expect(await storedJson(page, STORAGE_KEYS.createdTrips)).toStrictEqual([entry]);

  await page.unroute(path);
  await retry.click();

  await expect(main.getByText("Budget: JPY 200000")).toBeVisible();
});

test("E2E-09: a deleted trip leaves the created trips, and the old link is kept", async ({
  page,
  request,
}) => {
  const first = await createTrip(request);
  const second = await createTrip(request);
  const third = await createTrip(request);
  await seedDevice(page, {
    trip: SOLO,
    createdTrips: [createdEntry(first), createdEntry(second)],
    sharedTripLink: linkOf(third),
  });
  for (const trip of [first, third]) {
    const deleted = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
    expect(deleted.status()).toBe(200);
  }
  const gone = page.getByRole("main").getByRole("alert");

  await page.goto(`/trips/${first.shareToken}`);

  await expect(gone).toContainText("This trip is no longer available.");
  await expect
    .poll(() => storedJson(page, STORAGE_KEYS.createdTrips))
    .toStrictEqual([createdEntry(second)]);
  expect(await stored(page, STORAGE_KEYS.sharedTripLink)).toBe(JSON.stringify(linkOf(third)));

  await page.goto(`/trips/${third.shareToken}`);

  await expect(gone).toContainText("This trip is no longer available.");
  expect(await storedJson(page, STORAGE_KEYS.createdTrips)).toStrictEqual([createdEntry(second)]);
  expect(await stored(page, STORAGE_KEYS.sharedTripLink)).toBe(JSON.stringify(linkOf(third)));
});

test("E2E-10: the old link opens the server trip and is not moved", async ({ page, request }) => {
  const trip = await createTrip(request);
  await seedDevice(page, { trip: SOLO, sharedTripLink: linkOf(trip) });

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByRole("main").getByText("Budget: JPY 200000")).toBeVisible();
  await expect(mainLink(page, "New trip")).toBeVisible();
  expect(await stored(page, STORAGE_KEYS.sharedTripLink)).toBe(JSON.stringify(linkOf(trip)));
  expect(await stored(page, STORAGE_KEYS.createdTrips)).toBeNull();
});

test("E2E-11: [guard] a device that holds nothing is not shown the trip", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(page).toHaveURL("/");
  await expect(page.getByLabel("Destination country")).toBeVisible();
  await expect(tripHeading(page)).toHaveCount(0);
});

test("E2E-12: the creator of a created trip removes a member", async ({ page, request }) => {
  const trip = await createTrip(request);
  await join(request, trip, "Mei");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}/participants`);

  const rows = page.getByRole("main").getByRole("listitem");
  const mei = rows.filter({ hasText: "Mei" });
  await mei.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();

  await expect(mei).toHaveCount(0);
  await expect(rows.filter({ hasText: "Trip creator" })).toBeVisible();
  expect(await participantNames(request, trip)).toEqual([]);
});

test("E2E-16: an expense is recorded on a created trip with no solo trip", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);

  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("JPY");
  await page.getByLabel("Amount", { exact: true }).fill("900");
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date", { exact: true }).fill("2026-10-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Ueno");
  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page).toHaveURL(new RegExp(`/trips/${trip.shareToken}/expenses/(?!new$)[^/]+$`));
  await expect(page.getByRole("main").getByText("Ueno")).toBeVisible();
});

test("E2E-17: the creator opening their own link is not asked to join", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { trip: SOLO, createdTrips: [createdEntry(trip)] });

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  expect(await participantNames(request, trip)).toEqual([]);
});

test("E2E-19: the old link with no solo trip opens its trip page, not the join form", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { sharedTripLink: linkOf(trip) });

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
});

const shareHeading = (page: Page) =>
  page.getByRole("main").getByRole("heading", { level: 2, name: "Share link", exact: true });

const shareUrl = (page: Page, shareToken: string) =>
  `${new URL(page.url()).origin}/join/${shareToken}`;

const linkText = (page: Page, url: string) =>
  page.getByRole("main").getByText(url, { exact: true });

const copyButton = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Copy link", exact: true });

const newLinkButton = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Generate new link", exact: true });

const clipboardText = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test("E2E-13: the trip page of a new trip shows its share link and copies it", async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}`);
  const url = shareUrl(page, trip.shareToken);

  await expect(shareHeading(page)).toBeVisible();
  await expect(linkText(page, url)).toBeVisible();
  await copyButton(page).click();

  await expect(page.getByRole("main").getByText("Link copied.")).toBeVisible();
  expect(await clipboardText(page)).toBe(url);
});

test("E2E-14: on a narrow phone the share link fits and copies in one tap", async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 375, height: 760 });
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}`);
  const url = shareUrl(page, trip.shareToken);
  const linkBox = linkText(page, url);
  await expect(linkBox).toBeVisible();
  await copyButton(page).click();

  await expect(page.getByRole("main").getByText("Link copied.")).toBeVisible();
  expect(await clipboardText(page)).toBe(url);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await linkBox.scrollIntoViewIfNeeded();
  await expect(linkBox).toBeInViewport({ ratio: 1 });
  const box = (await linkBox.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  for (const button of [copyButton(page), newLinkButton(page)]) {
    const other = (await button.boundingBox())!;
    const overlaps =
      box.x < other.x + other.width &&
      other.x < box.x + box.width &&
      box.y < other.y + other.height &&
      other.y < box.y + box.height;
    expect(overlaps).toBe(false);
  }
});

test("E2E-15: a new link replaces the address and the stored token", async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}`);
  await newLinkButton(page).click();

  await expect(page).not.toHaveURL(`/trips/${trip.shareToken}`);
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  const token = new URL(page.url()).pathname.split("/")[2];
  const linkBox = linkText(page, shareUrl(page, token));
  await expect(linkBox).toBeVisible();
  const renewed = [{ ...createdEntry(trip), shareToken: token }];
  await expect.poll(() => storedJson(page, STORAGE_KEYS.createdTrips)).toStrictEqual(renewed);

  await page.reload();

  await expect(tripHeading(page)).toBeVisible();
  await expect(page).toHaveURL(`/trips/${token}`);
  await expect(linkBox).toBeVisible();
  expect(await storedJson(page, STORAGE_KEYS.createdTrips)).toStrictEqual(renewed);
  expect(await stored(page, STORAGE_KEYS.sharedTripLink)).toBeNull();
});

test("E2E-18: a trip shared before opens its trip page from Settings", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { trip: SOLO, sharedTripLink: linkOf(trip) });

  await page.goto("/settings");

  await expect(mainLink(page, "Manage participants")).toBeVisible();
  await expect(mainLink(page, "View balances")).toBeVisible();
  await mainLink(page, "View shared trip").click();

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(shareHeading(page)).toBeVisible();
});

const TH = {
  destinationCountry: "Thailand",
  currency: "THB",
  startDate: "2026-11-05",
  endDate: "2026-11-08",
};

// A second Japan trip, told apart from J by its dates.
const J_LATER = { ...J_NO_BUDGET, startDate: "2027-04-02", endDate: "2027-04-06" };

const barLink = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name, exact: true });

const categoriesLink = (page: Page) => page.getByRole("link", { name: "Categories", exact: true });

const switchButton = (page: Page) => page.getByRole("button", { name: "Switch trip" });

const resetButton = (page: Page) => page.getByRole("button", { name: "Reset app data" });

const themeControl = (page: Page) => page.getByRole("main").getByLabel("Theme");

async function createJapanAndThailand(request: APIRequestContext) {
  const japan = await createTrip(request);
  const thailand = await createTrip(request, TH);
  return {
    japan,
    thailand,
    createdTrips: [createdEntry(japan), createdEntry(thailand, TH)],
  };
}

test("E2E-20: the app opens on the newest created trip", async ({ page, request }) => {
  const { thailand, createdTrips } = await createJapanAndThailand(request);
  await seedDevice(page, { createdTrips });

  await page.goto("/");

  await expect(page).toHaveURL(`/trips/${thailand.shareToken}`);
  await expect(tripHeading(page, "Thailand")).toBeVisible();
  await expect(page.getByText("Set up your trip")).toHaveCount(0);
});

test("E2E-21: the bottom bar acts on the trip on screen", async ({ page, request }) => {
  const { japan, createdTrips } = await createJapanAndThailand(request);
  await seedDevice(page, { createdTrips });

  await page.goto(`/trips/${japan.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await barLink(page, "Add Expense").click();

  await expect(page).toHaveURL(`/trips/${japan.shareToken}/expenses/new`);
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("JPY");
  await expect(categoriesLink(page)).toHaveCount(0);

  await page.goto(`/trips/${japan.shareToken}/participants`);
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: "Trip creator" })
  ).toBeVisible();
  await barLink(page, "Home").click();

  await expect(page).toHaveURL(`/trips/${japan.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(categoriesLink(page)).toHaveCount(0);
});

test("E2E-22: the new expense address opens the created trip's form", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto("/expenses/new");

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses/new`);
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("JPY");
});

test("E2E-23: Settings with no solo trip offers the theme and reset only", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();

  await barLink(page, "Settings").click();

  await expect(themeControl(page)).toBeVisible();
  await expect(resetButton(page)).toBeVisible();
  await expect(page).toHaveURL("/settings");
  const main = page.getByRole("main");
  for (const text of ["Invite friends", "Export expenses", "Trip currency", "Exchange rate"]) {
    await expect(main.getByText(text)).toHaveCount(0);
  }
  await expect(categoriesLink(page)).toHaveCount(0);
});

test("E2E-24: a reset with no solo trip keeps the created trips", async ({ page, request }) => {
  const { japan, thailand, createdTrips } = await createJapanAndThailand(request);
  await seedDevice(page, { createdTrips });

  await page.goto("/settings");
  await expect(resetButton(page)).toBeVisible();
  await expect(switchButton(page)).toHaveText("Thailand — Created");
  await resetButton(page).click();

  await expect(
    page.getByText(
      "Resetting deletes the expenses, exchange rates and your own categories on this device. This cannot be undone."
    )
  ).toBeVisible();
  await expect(page.getByText("Trips you created stay on this device.")).toBeVisible();
  await page.getByRole("button", { name: "Delete private data" }).click();

  // The reset leaves the confirmation and Settings once it has run.
  await expect(page.getByRole("button", { name: "Delete private data" })).toHaveCount(0);
  await expect(page).not.toHaveURL("/settings");
  expect(await storedJson(page, STORAGE_KEYS.createdTrips)).toStrictEqual(createdTrips);
  for (const [trip, name] of [
    [japan, "Japan"],
    [thailand, "Thailand"],
  ] as const) {
    await page.goto(`/trips/${trip.shareToken}`);
    await expect(tripHeading(page, name)).toBeVisible();
    await expect(shareHeading(page)).toBeVisible();
  }
});

test("E2E-25: trips to the same destination are told apart by their dates", async ({
  page,
  request,
}) => {
  const first = await createTrip(request);
  const second = await createTrip(request, J_LATER);
  await seedDevice(page, {
    trip: { ...SOLO, destinationCountry: "Japan", currency: "JPY" },
    createdTrips: [createdEntry(first), createdEntry(second, J_LATER)],
  });

  await page.goto("/");
  await switchButton(page).click();

  const rows = page.getByRole("dialog").getByRole("listitem");
  await expect(rows).toHaveCount(3);
  const own = rows.filter({ hasText: "Japan — Own trip" });
  await expect(own).toContainText("2026-05-01 to 2026-05-03");
  await expect(rows.filter({ hasText: "Japan — Created" })).toHaveCount(2);
  await expect(rows.filter({ hasText: "2026-10-01 to 2026-10-10" })).toContainText(
    "Japan — Created"
  );
  const later = rows.filter({ hasText: "2027-04-02 to 2027-04-06" });
  await expect(later).toContainText("Japan — Created");
  await later.getByRole("link").click();

  await expect(page).toHaveURL(`/trips/${second.shareToken}`);
  await expect(switchButton(page)).toHaveText("Japan — Created");
});

test("E2E-26: a reset removes the solo trip and keeps the created trip", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, {
    trip: SOLO,
    expenses: [
      {
        id: "solo-1",
        amount: 12,
        currency: "EUR",
        category: "Food",
        date: "2026-05-02",
        paymentMethod: "Cash",
        location: "Lyon",
      },
    ],
    createdTrips: [createdEntry(trip)],
  });

  await page.goto("/settings");
  await resetButton(page).click();

  await expect(
    page.getByText(
      "Resetting deletes your trip, expenses, categories, and exchange rates. This cannot be undone."
    )
  ).toBeVisible();
  await expect(page.getByText("Trips you created stay on this device.")).toBeVisible();
  await page.getByRole("button", { name: "Delete all app data" }).click();

  await expect.poll(() => stored(page, STORAGE_KEYS.trip)).toBeNull();
  expect((await storedJson(page, STORAGE_KEYS.expenses)) ?? []).toEqual([]);
  expect(await storedJson(page, STORAGE_KEYS.createdTrips)).toStrictEqual([createdEntry(trip)]);
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
});

test("E2E-27: [guard] a device with only a solo trip keeps its navigation", async ({ page }) => {
  await seedDevice(page, { trip: SOLO });

  await page.goto("/");
  await barLink(page, "Add Expense").click();

  await expect(page).toHaveURL("/expenses/new");
  await expect(page.getByLabel("Amount", { exact: true })).toBeVisible();
  await expect(barLink(page, "Home")).toHaveAttribute("href", "/");
  await expect(barLink(page, "Categories")).toBeVisible();
  await expect(switchButton(page)).toHaveCount(0);
});

test("E2E-44: [guard] an old link with a solo trip still redirects a new expense", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { trip: SOLO, sharedTripLink: linkOf(trip) });

  await page.goto("/expenses/new");

  await expect(page).toHaveURL(`/trips/${trip.shareToken}/expenses/new`);
});

test("E2E-45: an empty device can open Settings", async ({ page }) => {
  await page.goto("/settings");

  await expect(themeControl(page)).toBeVisible();
  await expect(resetButton(page)).toBeVisible();
  await expect(page).toHaveURL("/settings");
});

const TRIP_URL = /\/trips\/[^/]+$/;
const NOT_CREATED = "The trip could not be created. Try again.";
const NO_REPLY = "Could not reach the server. Check your connection and try again.";
const CANNOT_SAVE =
  "The trip could not be saved on this device. Local storage may be full or unavailable.";

const setupHeading = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "Set up your trip" });
const startButton = (page: Page) => page.getByRole("button", { name: "Start tracking" });
const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });
const tripPath = (page: Page) => new URL(page.url()).pathname;
const tokenOf = (page: Page) => tripPath(page).split("/")[2];

interface StoredCreatedTrip {
  tripId: string;
  shareToken: string;
  creatorToken: string;
  trip: Record<string, unknown>;
}

const createdTripsOf = async (page: Page): Promise<StoredCreatedTrip[]> =>
  ((await storedJson(page, STORAGE_KEYS.createdTrips)) ?? []) as StoredCreatedTrip[];

/** Every POST that creates a shared trip, as sent by this page. */
function countCreates(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/trips") {
      sent.push(request.url());
    }
  });
  return sent;
}

/** Fills the form on screen, submits it and waits for the new trip's page. */
async function submitSetup(page: Page, data: TripData = J): Promise<void> {
  await fillTripSetup(page, data);
  await startButton(page).click();
  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page, data.destinationCountry)).toBeVisible();
}

async function expectFormHolds(page: Page, data: TripData = J): Promise<void> {
  await expect(page.getByLabel("Destination country")).toHaveValue(data.destinationCountry);
  await expect(page.getByLabel("Start date")).toHaveValue(data.startDate);
  await expect(page.getByLabel("End date")).toHaveValue(data.endDate);
  await expect(page.getByLabel("Budget (optional)")).toHaveValue(String(data.budget));
}

test("E2E-28: setup on an empty device lands on a shared trip", async ({ page }) => {
  await page.goto("/");
  await submitSetup(page);

  const main = page.getByRole("main");
  await expect(main.getByText("2026-10-01 to 2026-10-10")).toBeVisible();
  await expect(main.getByText(/\b10 days\b/)).toBeVisible();
  await expect(main.getByText("Currency: JPY")).toBeVisible();
  await expect(main.getByText("Budget: JPY 200000")).toBeVisible();
  for (const name of ["Add expense", "View balances", "Manage participants", "New trip"]) {
    await expect(mainLink(page, name)).toBeVisible();
  }
  await expect(shareHeading(page)).toBeVisible();
  await expect(copyButton(page)).toBeVisible();

  const entries = await createdTripsOf(page);
  expect(entries).toHaveLength(1);
  expect(entries[0].shareToken).toBe(tokenOf(page));
  expect(entries[0].trip).toStrictEqual({
    id: entries[0].tripId,
    destinationCountry: "Japan",
    currency: "JPY",
    startDate: "2026-10-01",
    endDate: "2026-10-10",
  });
  expect(await stored(page, STORAGE_KEYS.trip)).toBeNull();
});

test("E2E-29: a trip set up without a budget has none", async ({ page, request }) => {
  await page.goto("/");
  await submitSetup(page, J_NO_BUDGET);

  await expect(mainLink(page, "Add expense")).toBeVisible();
  await expect(page.getByRole("main").getByText(/budget/i)).toHaveCount(0);
  const [entry] = await createdTripsOf(page);
  const server = await read(request, `/api/trips/${entry.tripId}`, {
    "x-creator-token": entry.creatorToken,
  });
  expect(server).toStrictEqual({ status: 200, body: { id: entry.tripId, ...J_NO_BUDGET } });
});

test("E2E-30: a one-day trip and the largest budget are accepted", async ({ page }) => {
  await page.goto("/");
  await submitSetup(page, { ...J, endDate: "2026-10-01", budget: 500 });

  const main = page.getByRole("main");
  await expect(main.getByText(/\b1 day\b/)).toBeVisible();
  await expect(main.getByText("Budget: JPY 500", { exact: true })).toBeVisible();

  // A second empty device.
  await page.evaluate(() => window.localStorage.clear());
  await page.goto("/");
  await submitSetup(page, { ...J, budget: 99999999 });

  await expect(main.getByText("Budget: JPY 99999999", { exact: true })).toBeVisible();
});

test("E2E-31: [guard] invalid input shows a field message and creates nothing", async ({ page }) => {
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page, { ...J, startDate: "2026-10-10", endDate: "2026-10-01" });
  await startButton(page).click();
  await expect(page.getByText("End date cannot be earlier than the start date.")).toBeVisible();

  await page.getByLabel("End date").fill("2026-10-12");
  for (const budget of ["0", "-5", "abc"]) {
    await page.getByLabel("Budget (optional)").fill(budget);
    await startButton(page).click();
    await expect(page.getByText("Enter a budget greater than 0."), budget).toBeVisible();
  }

  await expect(page).toHaveURL("/");
  expect(creates).toEqual([]);
  expect(await stored(page, STORAGE_KEYS.createdTrips)).toBeNull();
});

test("E2E-32: dates far from today are accepted without a message", async ({ page }) => {
  await page.goto("/");
  await submitSetup(page, { ...J, startDate: "2000-01-01", endDate: "2099-12-31" });

  const main = page.getByRole("main");
  await expect(main.getByText("2000-01-01 to 2099-12-31")).toBeVisible();
  await expect(shareHeading(page)).toBeVisible();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await expect(main.getByRole("status")).toHaveCount(0);
});

test("E2E-33: a second trip with the same destination and dates is its own trip", async ({
  page,
  request,
}) => {
  const first = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(first)] });
  await page.goto(`/trips/${first.shareToken}`);

  await mainLink(page, "New trip").click();
  await expect(setupHeading(page)).toBeVisible();
  await fillTripSetup(page);
  await startButton(page).click();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(page).not.toHaveURL(`/trips/${first.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  expect(await createdTripsOf(page)).toHaveLength(2);

  await switchButton(page).click();
  const rows = page.getByRole("dialog").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Japan — Created" })).toHaveCount(2);
});

test("E2E-34: two taps on Start tracking create one trip", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/trips", async (route) => {
    await held;
    await route.continue();
  });
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page);

  const submit = page.locator('button[type="submit"]');
  await submit.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });

  await expect(submit).toHaveText("Working...");
  await expect(submit).toBeDisabled();
  release();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page)).toBeVisible();
  expect(creates).toHaveLength(1);
  expect(await createdTripsOf(page)).toHaveLength(1);
});

test("E2E-35: creating another trip leaves the first with its own link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await submitSetup(page);
  const japanToken = tokenOf(page);

  await mainLink(page, "New trip").click();
  await expect(setupHeading(page)).toBeVisible();
  await submitSetup(page, TH);
  const thailandToken = tokenOf(page);
  expect(thailandToken).not.toBe(japanToken);
  await expect(linkText(page, shareUrl(page, thailandToken))).toBeVisible();

  await switchButton(page).click();
  await page.getByRole("dialog").getByRole("link", { name: /Japan/ }).click();

  await expect(page).toHaveURL(`/trips/${japanToken}`);
  await expect(tripHeading(page)).toBeVisible();
  const url = shareUrl(page, japanToken);
  await expect(linkText(page, url)).toBeVisible();
  await copyButton(page).click();
  await expect(page.getByRole("main").getByText("Link copied.")).toBeVisible();
  expect(await clipboardText(page)).toBe(url);

  await mainLink(page, "Manage participants").click();
  await expect(page).toHaveURL(`/trips/${japanToken}/participants`);
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: "Trip creator" })
  ).toBeVisible();
});

test("E2E-36: a new trip keeps the solo trip and its expenses", async ({ page }) => {
  const expenses = [
    {
      id: "solo-1",
      amount: 12,
      currency: "EUR",
      category: "Food",
      date: "2026-05-02",
      paymentMethod: "Cash",
      location: "Lyon",
    },
  ];
  await seedDevice(page, { trip: SOLO, expenses });

  await page.goto("/trip/new");

  await expect(setupHeading(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Start a new trip?" })).toHaveCount(0);
  await submitSetup(page);

  await switchButton(page).click();
  await page.getByRole("dialog").getByRole("link", { name: /France/ }).click();

  await expect(page).toHaveURL("/");
  // Home's rows show no location; the expense's own screen does.
  await page.getByRole("main").getByRole("link", { name: /2026-05-02/ }).click();
  await expect(page.getByRole("main").getByText("Lyon")).toBeVisible();
  expect(await stored(page, STORAGE_KEYS.trip)).toBe(JSON.stringify(SOLO));
  expect(await stored(page, STORAGE_KEYS.expenses)).toBe(JSON.stringify(expenses));
});

test("E2E-37: a trip shared before keeps its link, members and balances", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const mei = await join(request, trip, "Mei");
  const paid = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 1000,
      currency: "JPY",
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [
        { participantId: null, amount: 500 },
        { participantId: mei.participantId, amount: 500 },
      ],
    },
  });
  expect(paid.status()).toBe(201);
  await seedDevice(page, { trip: J, sharedTripLink: linkOf(trip) });

  await page.goto("/trip/new");
  await expect(setupHeading(page)).toBeVisible();
  await submitSetup(page, TH);

  await switchButton(page).click();
  await page.getByRole("dialog").getByRole("link", { name: "Japan — Created" }).click();
  await expect(page).toHaveURL("/");
  expect(await stored(page, STORAGE_KEYS.sharedTripLink)).toBe(JSON.stringify(linkOf(trip)));

  await barLink(page, "Settings").click();
  await expect(linkText(page, shareUrl(page, trip.shareToken))).toBeVisible();
  await mainLink(page, "Manage participants").click();
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows.filter({ hasText: "Mei" })).toBeVisible();

  await barLink(page, "Settings").click();
  await mainLink(page, "View balances").click();
  await expect(page).toHaveURL(`/trips/${trip.shareToken}/balances`);
  await expect(rows.filter({ hasText: "Mei owes Trip creator" })).toContainText("JPY 500.00");
});

test("E2E-38: a refused creation says so, keeps the input and can be sent again", async ({
  page,
}) => {
  await page.route("**/api/trips", (route) =>
    route.fulfill({ status: 500, json: { error: "x" } })
  );
  await page.goto("/");
  await fillTripSetup(page);
  await startButton(page).click();

  await expect(alertWith(page, NOT_CREATED)).toHaveText(NOT_CREATED);
  await expectFormHolds(page);
  expect(await stored(page, STORAGE_KEYS.createdTrips)).toBeNull();

  await page.unroute("**/api/trips");
  await startButton(page).click();

  await expect(page).toHaveURL(TRIP_URL);
  await expect(tripHeading(page)).toBeVisible();
});

test("E2E-39: an unreachable server is reported and nothing is stored", async ({ page }) => {
  await page.route("**/api/trips", (route) => route.abort());
  await page.goto("/");
  await fillTripSetup(page);
  await startButton(page).click();

  await expect(alertWith(page, NO_REPLY)).toHaveText(NO_REPLY);
  await expectFormHolds(page);
  await expect(startButton(page)).toBeEnabled();
  expect(await stored(page, STORAGE_KEYS.createdTrips)).toBeNull();
});

test("E2E-40: a device that cannot save sends nothing and says so", async ({ page }) => {
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("QuotaExceededError");
    };
  });
  await startButton(page).click();

  await expect(alertWith(page, CANNOT_SAVE)).toHaveText(CANNOT_SAVE);
  expect(creates).toEqual([]);
  await expect(page).toHaveURL("/");
});

test("E2E-41: a trip that cannot be remembered is reported and the form stays", async ({
  page,
}) => {
  const creates = countCreates(page);
  await page.goto("/");
  await fillTripSetup(page);
  await page.evaluate((createdKey) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (key === createdKey) throw new DOMException("QuotaExceededError");
      write.call(this, key, value);
    };
  }, STORAGE_KEYS.createdTrips);
  await startButton(page).click();

  await expect(alertWith(page, CANNOT_SAVE)).toHaveText(CANNOT_SAVE);
  expect(creates).toHaveLength(1);
  await expect(page).toHaveURL("/");
  await expectFormHolds(page);
});

test("E2E-42: the browser warns before a filled setup form is lost", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.accept();
  });
  const destination = page.getByLabel("Destination country");
  const budget = page.getByLabel("Budget (optional)");
  const fill = async () => {
    await destination.selectOption("Japan");
    // A click first: the browser only warns on a page the user has touched.
    await budget.click();
    await budget.fill("200000");
  };

  await page.goto("/");
  await fill();
  await page.reload();

  await expect(destination).toHaveValue("");
  await expect(budget).toHaveValue("");
  expect(dialogs).toEqual(["beforeunload"]);

  await fill();
  await barLink(page, "Settings").click();
  await expect(page).toHaveURL("/settings");
  await expect(themeControl(page)).toBeVisible();

  await page.goto("/");
  await budget.click();
  await page.reload();
  await expect(destination).toHaveValue("");
  expect(dialogs).toEqual(["beforeunload"]);
});

test("E2E-43: two tabs that set up the same trip each create one", async ({ page, context }) => {
  const second = await context.newPage();
  await page.goto("/");
  await second.goto("/");
  await expect(setupHeading(page)).toBeVisible();
  await expect(setupHeading(second)).toBeVisible();

  await submitSetup(page);
  await submitSetup(second);

  await expect(second.getByText(/already set up/i)).toHaveCount(0);
  expect(await createdTripsOf(second)).toHaveLength(2);
});

test("E2E-46: finishing setup on the opening screen updates the bottom bar at once", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByLabel("Destination country")).toBeVisible();
  await expect(barLink(page, "Home")).toBeVisible();
  await expect(categoriesLink(page)).toHaveCount(0);

  await fillTripSetup(page);
  await startButton(page).click();

  await expect(page).toHaveURL(TRIP_URL);
  const path = tripPath(page);
  await expect(barLink(page, "Home")).toHaveAttribute("href", path);
  await expect(barLink(page, "Add Expense")).toHaveAttribute("href", `${path}/expenses/new`);
  await expect(categoriesLink(page)).toHaveCount(0);
});
