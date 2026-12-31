// Joining a trip through its link.
import { test, expect, type Page } from "@playwright/test";
import {
  FRANCE,
  J,
  button,
  createTrip,
  deleteTrip,
  join,
  joinedEntry,
  newLink,
  participantNames,
  removeMember,
  seedDevice,
  storedJson,
  type CreatedSharedTrip,
} from "./support/sharedTrips";

const nameField = (page: Page) => page.getByLabel("Your name");
const backHome = (page: Page) => page.getByRole("link", { name: "Back to home" });
// The form's own alert, not Next.js's route announcer.
const formAlert = (page: Page) => page.getByRole("main").getByRole("alert");

async function openForm(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await page.goto(`/join/${trip.shareToken}`);
  await expect(page.getByText(/You are joining a trip to/)).toBeVisible({ timeout: 15_000 });
}

/** Every request to join that this page sends. */
function countJoins(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/join/")) {
      sent.push(request.url());
    }
  });
  return sent;
}

test("a friend joins through the link under a trimmed name, and an old solo trip stays", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await join(request, trip, "Alex");
  await seedDevice(page, { trip: FRANCE });
  await openForm(page, trip);

  await nameField(page).fill("  Sam  ");
  await button(page, "Join").click();

  await expect(backHome(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Japan" })).toBeVisible();
  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  expect(await participantNames(request, trip)).toEqual(["Alex", "Sam"]);
  expect(await storedJson(page, "trip")).toEqual(FRANCE);
});

test("a name someone else has is accepted, also on a trip that has ended", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, {
    ...J,
    startDate: "2020-01-01",
    endDate: "2020-01-10",
  });
  await join(request, trip, "Alex");
  await openForm(page, trip);

  await nameField(page).fill("Alex");
  await button(page, "Join").click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
  expect(await participantNames(request, trip)).toEqual(["Alex", "Alex"]);
});

test("a name stops at 50 characters while typing, and one of 50 joins", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await openForm(page, trip);

  await nameField(page).fill("A".repeat(60));
  const name = "A".repeat(50);
  await expect(nameField(page)).toHaveValue(name);
  await button(page, "Join").click();

  await expect(page.getByText(`Joined as ${name}.`)).toBeVisible();
});

test("a deleted trip's link and a made-up one are not valid", async ({ page, request }) => {
  const trip = await createTrip(request);
  await deleteTrip(request, trip);

  for (const token of [trip.shareToken, "not-a-real-token-xyz"]) {
    await page.goto(`/join/${token}`);
    await expect(page.getByRole("heading", { name: "Join a trip" })).toBeVisible();
    await expect(page.getByText(/isn.t valid/i)).toBeVisible();
    await expect(nameField(page)).toHaveCount(0);
    await expect(backHome(page)).toHaveCount(0);
  }
});

test("a member who opens the link again is not asked for a name", async ({ page, request }) => {
  const trip = await createTrip(request);
  const sam = await join(request, trip, "Sam");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, sam, "Sam")] });

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  await expect(nameField(page)).toHaveCount(0);
});

test("a blank name is refused and nothing is sent", async ({ page, request }) => {
  const trip = await createTrip(request);
  await openForm(page, trip);
  const joins = countJoins(page);

  await button(page, "Join").click();

  await expect(formAlert(page)).toBeVisible();
  await expect(backHome(page)).toHaveCount(0);
  expect(joins).toEqual([]);
});

test("a join that cannot reach the server says so", async ({ page, request }) => {
  const trip = await createTrip(request);
  await openForm(page, trip);
  await page.route("**/api/join/**", (route) => route.abort());

  await nameField(page).fill("Sam");
  await button(page, "Join").click();

  await expect(formAlert(page)).toBeVisible();
  await expect(nameField(page)).toHaveValue("Sam");
  await expect(backHome(page)).toHaveCount(0);
});

test("opening the link offline blames the connection, not the link", async ({ page }) => {
  await page.route("**/api/join/**", (route) => route.abort());

  await page.goto("/join/some-token");

  await expect(page.getByText(/internet connection/i)).toBeVisible();
  await expect(page.getByText(/isn.t valid/i)).toHaveCount(0);
});

test("two taps on Join send one request", async ({ page, request }) => {
  const trip = await createTrip(request);
  await openForm(page, trip);
  const joins = countJoins(page);

  await nameField(page).fill("Sam");
  await button(page, "Join").evaluate((element: HTMLButtonElement) => {
    element.click();
    element.click();
  });

  await expect(backHome(page)).toBeVisible();
  expect(joins).toHaveLength(1);
});

test("two friends who join at the same time are two people", async ({ request }) => {
  const trip = await createTrip(request);

  const [alex, jordan] = await Promise.all([
    join(request, trip, "Alex"),
    join(request, trip, "Jordan"),
  ]);

  expect(alex.participantId).not.toBe(jordan.participantId);
  expect((await participantNames(request, trip)).sort()).toEqual(["Alex", "Jordan"]);
});

test("a removed member invited again gets the name form at the first try", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const sam = await join(request, trip, "Sam");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, sam, "Sam")] });
  await removeMember(request, trip, sam);

  await openForm(page, trip);

  expect(await storedJson(page, "joinedTrips")).toEqual([]);
});

test("a removed member gets the name form from a link made since", async ({ page, request }) => {
  const trip = await createTrip(request);
  const sam = await join(request, trip, "Sam");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, sam, "Sam")] });
  await removeMember(request, trip, sam);
  const shareToken = await newLink(request, trip);

  await openForm(page, { ...trip, shareToken });

  expect(await storedJson(page, "joinedTrips")).toEqual([]);
});

test("a membership that cannot be checked is kept when the link is opened", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const sam = await join(request, trip, "Sam");
  const entry = joinedEntry(trip, sam, "Sam");
  await seedDevice(page, { joinedTrips: [entry] });
  await page.route("**/api/**", (route) => route.abort());

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`, { timeout: 20_000 });
  expect(await storedJson(page, "joinedTrips")).toEqual([entry]);
});

test("a join whose reply was lost makes one person when sent again", async ({ page, request }) => {
  const trip = await createTrip(request);
  await openForm(page, trip);
  let lose = true;
  await page.route("**/api/join/*", async (route) => {
    if (route.request().method() !== "POST" || !lose) return route.continue();
    lose = false;
    await route.fetch();
    await route.abort();
  });
  await nameField(page).fill("Sam");
  await button(page, "Join").click();
  await expect(formAlert(page)).toBeVisible();

  // The name put right before trying again.
  await nameField(page).fill("Samir");
  await button(page, "Join").click();

  await expect(page.getByText("Joined as Samir.")).toBeVisible();
  expect(await participantNames(request, trip)).toEqual(["Samir"]);
});

test("a join that is never answered ends, and can be sent again", async ({ page, request }) => {
  test.setTimeout(60_000);
  const trip = await createTrip(request);
  await openForm(page, trip);
  await page.route("**/api/join/*", () => {});
  await nameField(page).fill("Sam");

  await button(page, "Join").click();

  await expect(formAlert(page)).toBeVisible({ timeout: 20_000 });
  await expect(button(page, "Join")).toBeEnabled();
});

test("a join sent again after a reload makes one person", async ({ page, request }) => {
  const trip = await createTrip(request);
  await openForm(page, trip);
  let lose = true;
  await page.route("**/api/join/*", async (route) => {
    if (route.request().method() !== "POST" || !lose) return route.continue();
    lose = false;
    await route.fetch();
    await route.abort();
  });
  await nameField(page).fill("Sam");
  await button(page, "Join").click();
  await expect(formAlert(page)).toBeVisible();

  await page.reload();
  await nameField(page).fill("Sam");
  await button(page, "Join").click();

  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  expect(await participantNames(request, trip)).toEqual(["Sam"]);
});
