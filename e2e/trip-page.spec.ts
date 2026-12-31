// The trip page: what it shows, its share link, and moving between trips.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  barLink,
  FRANCE,
  J,
  alertWith,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  deleteTrip,
  fillRecordForm,
  fillTripSetup,
  join,
  joinedEntry,
  linkOf,
  participantNames,
  reply,
  seedDevice,
  stored,
  storedJson,
  type TripData,
} from "./support/sharedTrips";

const J_NO_BUDGET = {
  destinationCountry: J.destinationCountry,
  currency: J.currency,
  startDate: J.startDate,
  endDate: J.endDate,
};

const TH = {
  destinationCountry: "Thailand",
  currency: "THB",
  startDate: "2026-11-05",
  endDate: "2026-11-08",
};

// A second Japan trip, told apart from J by its dates.
const J_LATER = { ...J_NO_BUDGET, startDate: "2027-04-02", endDate: "2027-04-06" };

const tripHeading = (page: Page, name = "Japan") =>
  page.getByRole("main").getByRole("heading", { level: 1, name, exact: true });

const mainLink = (page: Page, name: string) =>
  page.getByRole("main").getByRole("link", { name, exact: true });

const tripCategoriesLink = (page: Page) =>
  page.getByRole("navigation", { name: "Trip" }).getByRole("link", { name: "Categories" });

const switchButton = (page: Page) => page.getByRole("button", { name: "Switch trip" });

const shareUrl = (page: Page, shareToken: string) =>
  `${new URL(page.url()).origin}/join/${shareToken}`;

const linkText = (page: Page, url: string) =>
  page.getByRole("main").getByText(url, { exact: true });

const copyButton = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Copy link", exact: true });

const newLinkButton = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Generate new link", exact: true });

const clipboardText = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

const tokenOf = (page: Page) => new URL(page.url()).pathname.split("/")[2];

async function createJapanAndThailand(request: APIRequestContext) {
  const japan = await createTrip(request);
  const thailand = await createTrip(request, TH);
  return { japan, thailand, createdTrips: [createdEntry(japan), createdEntry(thailand, TH)] };
}

test("a member of a trip reads it with its budget", async ({ request }) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const plain = await createTrip(request, J_NO_BUDGET);

  const get = async (path: string, headers: Record<string, string>) =>
    reply(await request.get(path, { headers }));

  expect({
    creator: await get(`/api/trips/${trip.id}`, asCreator(trip)),
    member: await get(`/api/trips/${trip.id}`, asMember(alex)),
    membership: await get(`/api/join/membership/${trip.id}`, asMember(alex)),
    noBudget: await get(`/api/trips/${plain.id}`, asCreator(plain)),
  }).toStrictEqual({
    creator: { status: 200, body: { id: trip.id, ...J } },
    member: { status: 200, body: { id: trip.id, ...J } },
    membership: { status: 200, body: { id: trip.id, ...J } },
    noBudget: { status: 200, body: { id: plain.id, ...J_NO_BUDGET } },
  });
});

test("a link holder who has not joined is not told the budget", async ({ request }) => {
  const trip = await createTrip(request);

  expect(await reply(await request.get(`/api/join/${trip.shareToken}`))).toStrictEqual({
    status: 200,
    body: { id: trip.id, ...J_NO_BUDGET },
  });
});

test("a member sees the trip page with the budget, which is not stored", async ({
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

  expect(await storedJson(page, "joinedTrips")).toStrictEqual([
    joinedEntry(trip, ana, "Ana", data),
  ]);
});

test("a server problem keeps the created trip, and Retry loads it", async ({ page, request }) => {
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
  expect(await storedJson(page, "createdTrips")).toStrictEqual([entry]);

  await page.unroute(path);
  await retry.click();

  await expect(main.getByText("Budget: JPY 200000")).toBeVisible();
});

test("a deleted trip leaves the created trips, and its own old link goes", async ({
  page,
  request,
}) => {
  const first = await createTrip(request);
  const second = await createTrip(request);
  const third = await createTrip(request);
  await seedDevice(page, {
    trip: FRANCE,
    createdTrips: [createdEntry(first), createdEntry(second)],
    sharedTripLink: linkOf(third),
  });
  for (const trip of [first, third]) {
    await deleteTrip(request, trip);
  }
  const gone = alertWith(page, "This trip is no longer available.");

  await page.goto(`/trips/${first.shareToken}`);

  await expect(gone).toBeVisible();
  await expect.poll(() => storedJson(page, "createdTrips")).toStrictEqual([createdEntry(second)]);
  expect(await stored(page, "sharedTripLink")).toBe(JSON.stringify(linkOf(third)));

  await page.goto(`/trips/${third.shareToken}`);

  await expect(gone).toBeVisible();
  expect(await storedJson(page, "createdTrips")).toStrictEqual([createdEntry(second)]);
  expect(await stored(page, "sharedTripLink")).toBeNull();
});

test("the old link opens the server trip and is not moved", async ({ page, request }) => {
  const trip = await createTrip(request);
  await seedDevice(page, { trip: FRANCE, sharedTripLink: linkOf(trip) });

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByRole("main").getByText("Budget: JPY 200000")).toBeVisible();
  await expect(mainLink(page, "New trip")).toBeVisible();
  expect(await stored(page, "sharedTripLink")).toBe(JSON.stringify(linkOf(trip)));
  expect(await stored(page, "createdTrips")).toBeNull();
});

test("an expense on a trip of one is paid and owed by the creator in full", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);

  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("JPY");
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: "Trip creator" })).toBeChecked();
  await fillRecordForm(page, "900");
  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page).toHaveURL(new RegExp(`/trips/${trip.shareToken}/expenses/(?!new$)[^/]+$`));
  const items = page.getByRole("main").getByRole("listitem");
  await expect(items.filter({ hasText: "Bugis" })).toBeVisible();
  await expect(items.filter({ hasText: /^Trip creator900$/ })).toHaveCount(1);
});

test("the creator opening their own link is not asked to join, also with the old link", async ({
  page,
  request,
}) => {
  const created = await createTrip(request);
  const old = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(created)], sharedTripLink: linkOf(old) });

  for (const trip of [created, old]) {
    await page.goto(`/join/${trip.shareToken}`);

    await expect(page).toHaveURL(`/trips/${trip.shareToken}`);
    await expect(tripHeading(page)).toBeVisible();
    await expect(page.getByLabel("Your name")).toHaveCount(0);
    expect(await participantNames(request, trip)).toEqual([]);
  }
});

test("on a narrow phone the share link fits and copies in one tap", async ({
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

test("a new link replaces the address and the stored token", async ({ page, request }) => {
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
  await expect.poll(() => storedJson(page, "createdTrips")).toStrictEqual(renewed);

  await page.reload();

  await expect(tripHeading(page)).toBeVisible();
  await expect(page).toHaveURL(`/trips/${token}`);
  await expect(linkBox).toBeVisible();
  expect(await storedJson(page, "createdTrips")).toStrictEqual(renewed);
  expect(await stored(page, "sharedTripLink")).toBeNull();
});

test("the app opens on the newest created trip, and the bottom bar acts on the trip on screen, with Categories on the trip page only", async ({
  page,
  request,
}) => {
  const { japan, thailand, createdTrips } = await createJapanAndThailand(request);
  await seedDevice(page, { createdTrips });

  await page.goto("/");
  await expect(page).toHaveURL(`/trips/${thailand.shareToken}`);
  await expect(tripHeading(page, "Thailand")).toBeVisible();
  await expect(page.getByText("Set up your trip")).toHaveCount(0);

  await page.goto(`/trips/${japan.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(tripCategoriesLink(page)).toHaveAttribute(
    "href",
    `/trips/${japan.shareToken}/categories`
  );
  await barLink(page, "Add Expense").click();

  await expect(page).toHaveURL(`/trips/${japan.shareToken}/expenses/new`);
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("JPY");
  await expect(barLink(page, "Categories")).toHaveCount(0);

  await page.goto(`/trips/${japan.shareToken}/participants`);
  await expect(
    page.getByRole("main").getByRole("listitem").filter({ hasText: "Trip creator" })
  ).toBeVisible();
  await barLink(page, "Home").click();

  await expect(page).toHaveURL(`/trips/${japan.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(barLink(page, "Categories")).toHaveCount(0);
});

test("created trips to one destination are told apart by their dates", async ({
  page,
  request,
}) => {
  const first = await createTrip(request);
  const second = await createTrip(request, J_LATER);
  await seedDevice(page, {
    createdTrips: [createdEntry(first), createdEntry(second, J_LATER)],
  });

  await page.goto("/");
  await expect(page).toHaveURL(`/trips/${second.shareToken}`);
  await switchButton(page).click();

  const rows = page.getByRole("dialog").getByRole("listitem");
  await expect(rows).toHaveCount(2);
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

/** Fills the form on screen, submits it and waits for the new trip's page. */
async function submitSetup(page: Page, data: TripData = J): Promise<void> {
  await fillTripSetup(page, data);
  await page.getByRole("button", { name: "Start tracking" }).click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  await expect(tripHeading(page, data.destinationCountry)).toBeVisible();
}

test("creating another trip leaves the first with its own link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await submitSetup(page);
  const japanToken = tokenOf(page);

  await mainLink(page, "New trip").click();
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

const joinedFrom = async (request: APIRequestContext) => {
  const trip = await createTrip(request);
  return { trip, entry: joinedEntry(trip, await join(request, trip, "Sam"), "Sam") };
};

test("a device with no trip or a single one is not offered to switch", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.getByLabel("Destination country")).toBeVisible();
  await expect(switchButton(page)).toHaveCount(0);

  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.evaluate(() => window.sessionStorage.clear());
  await page.goto("/");
  await expect(tripHeading(page)).toBeVisible();
  await expect(switchButton(page)).toHaveCount(0);
});

test("a device with only a joined trip opens it instead of trip setup", async ({
  page,
  request,
}) => {
  const { trip, entry } = await joinedFrom(request);
  await seedDevice(page, { joinedTrips: [entry] });

  await page.goto("/");

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page)).toBeVisible();
  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  await expect(page.getByLabel("Destination country")).toHaveCount(0);
});

test("switching trips from a half-filled expense form asks before it is lost", async ({
  page,
  request,
}) => {
  const own = await createTrip(request, FRANCE);
  const { entry } = await joinedFrom(request);
  await seedDevice(page, { createdTrips: [createdEntry(own, FRANCE)], joinedTrips: [entry] });
  await page.goto(`/trips/${own.shareToken}/expenses/new`);
  await page.getByLabel("Location").fill("Cafe");
  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.dismiss();
  });

  await switchButton(page).click();
  await page.getByRole("dialog").getByRole("link", { name: "Japan — Joined" }).click();

  // Declining leaves the person where they were, with what they typed.
  await expect.poll(() => dialogs).toEqual(["confirm"]);
  await expect(page).toHaveURL(`/trips/${own.shareToken}/expenses/new`);
  await expect(page.getByLabel("Location")).toHaveValue("Cafe");
});
