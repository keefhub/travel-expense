import { execFile, execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";

// Intent acceptance for the safety batch: docs/requirements/safety-batch-intent.md, read line by line.
// docs/requirements/safety-batch-acceptance.md maps each §5 and §6 line to the tests here.

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  categories: "travel-expense:categories",
  rates: "travel-expense:exchange-rates",
  link: "travel-expense:shared-trip-link",
  joined: "travel-expense:joined-trips",
} as const;

const TRIP = { destinationCountry: "Singapore", currency: "SGD", startDate: "2027-03-01", endDate: "2027-03-31" };

const LINK_INVALID = "This link isn't valid or the trip is no longer available.";
const REMOVED = "You have been removed from this trip.";
const GONE = "This trip is no longer available.";
const LOAD_FAILED = "This trip could not be loaded.";
const NEW_TRIP_SHARED = "Your shared trip and its expenses will be deleted for every friend in it.";
const RESET_SHARED = "Your shared trip stays, for you and for your friends.";
const STAYS_PRIVATE = "Expenses you have already recorded stay private to you. Friends will not see them.";
const NO_SHARED_IN_DASHBOARD = "Your dashboard will not include shared expenses.";
const BALANCE_CHANGED = "This balance has changed. Nothing was recorded.";
const LIMIT = "Enter an amount of 999,999,999 or less.";
const SETTLED = "Everyone is settled up.";

interface SharedTrip {
  id: string;
  shareToken: string;
  creatorToken: string;
}

interface Member {
  participantId: string;
  participantToken: string;
  name: string;
}

interface Share {
  participantId: string | null;
  amount: number;
}

const asCreator = (trip: SharedTrip) => ({ "x-creator-token": trip.creatorToken });
const asMember = (member: Member) => ({ "x-participant-token": member.participantToken });

async function createTrip(request: APIRequestContext): Promise<SharedTrip> {
  const response = await request.post("/api/trips", { data: TRIP });
  expect(response.status()).toBe(201);
  return (await response.json()) as SharedTrip;
}

async function join(request: APIRequestContext, trip: SharedTrip, name: string): Promise<Member> {
  const response = await request.post(`/api/join/${trip.shareToken}`, { data: { name } });
  expect(response.status()).toBe(201);
  return { ...((await response.json()) as Member), name };
}

const expenseData = (payerParticipantId: string | null, shares: Share[], amount: number) => ({
  amount,
  currency: TRIP.currency,
  category: "Food",
  date: "2027-03-05",
  paymentMethod: "Cash",
  location: "Bugis",
  payerParticipantId,
  shares,
});

async function addExpense(
  request: APIRequestContext,
  trip: SharedTrip,
  payer: string | null,
  shares: Share[],
): Promise<string> {
  const amount = shares.reduce((sum, share) => sum + share.amount, 0);
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: expenseData(payer, shares, amount),
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** Ana paid SGD 20.00, all of it owed by Ben. */
async function createDebt(request: APIRequestContext) {
  const trip = await createTrip(request);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  await addExpense(request, trip, ana.participantId, [{ participantId: ben.participantId, amount: 20 }]);
  return { trip, ana, ben };
}

/** Ana paid SGD 30.00; Ana, Ben and Chen owe 10.00 each. */
async function createThree(request: APIRequestContext) {
  const trip = await createTrip(request);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  const shares = [ana, ben, chen].map((m) => ({ participantId: m.participantId, amount: 10 }));
  const expenseId = await addExpense(request, trip, ana.participantId, shares);
  return { trip, ana, ben, chen, expenseId };
}

async function removeMember(request: APIRequestContext, trip: SharedTrip, member: Member) {
  const response = await request.delete(`/api/trips/${trip.id}/participants/${member.participantId}`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
}

async function balanceLines(request: APIRequestContext, trip: SharedTrip): Promise<unknown[]> {
  const response = await request.get(`/api/trips/${trip.id}/balances`, { headers: asCreator(trip) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { balances: { lines: unknown[] } }).balances.lines;
}

async function storedShares(request: APIRequestContext, trip: SharedTrip, expenseId: string): Promise<Share[]> {
  const response = await request.get(`/api/trips/${trip.id}/expenses/${expenseId}`, { headers: asCreator(trip) });
  expect(response.status()).toBe(200);
  const { expense } = (await response.json()) as { expense: { shares: Share[] } };
  return expense.shares
    .map(({ participantId, amount }) => ({ participantId, amount }))
    .sort((a, b) => String(a.participantId).localeCompare(String(b.participantId)));
}

async function names(request: APIRequestContext, trip: SharedTrip): Promise<string[]> {
  const response = await request.get(`/api/trips/${trip.id}/participants`, { headers: asCreator(trip) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { participants: { name: string }[] }).participants.map((p) => p.name);
}

const joinedEntry = (trip: SharedTrip, member: Member) => ({
  tripId: trip.id,
  shareToken: trip.shareToken,
  participantId: member.participantId,
  participantToken: member.participantToken,
  participantName: member.name,
  trip: { id: trip.id, ...TRIP },
});

const linkOf = (trip: SharedTrip) => ({ tripId: trip.id, shareToken: trip.shareToken, creatorToken: trip.creatorToken });

/** Written once: a reload or a later navigation keeps what the app has stored. */
async function seed(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((data) => {
    if (window.localStorage.getItem("e2e:seeded") !== null) return;
    window.localStorage.setItem("e2e:seeded", "1");
    for (const [key, value] of Object.entries(data)) window.localStorage.setItem(key, JSON.stringify(value));
  }, entries);
}

/** Another person's or device's browser. The caller closes `context`. */
async function device(browser: Browser, entries: Record<string, unknown> = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await seed(page, entries);
  return { context, page };
}

const stored = (page: Page, key: string): Promise<unknown> =>
  page.evaluate((k) => JSON.parse(window.localStorage.getItem(k) ?? "null") as unknown, key);

const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const inDialog = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true });

async function expectSwitcherLists(page: Page, label: string) {
  await button(page, "Switch trip").click();
  await expect(page.getByRole("dialog").getByRole("link", { name: label })).toBeVisible();
  await inDialog(page, "Close").click();
}

async function fillExpense(page: Page, amount: string) {
  await page.getByLabel("Amount", { exact: true }).fill(amount);
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Bugis");
}

/** Fills the setup form on screen, submits it and waits for the new trip's page. */
async function startNewTrip(page: Page) {
  await page.getByLabel("Your name").fill("Amira");
  await page.getByLabel("Destination country").selectOption("Japan");
  await page.getByLabel("Start date").fill("2027-04-01");
  await page.getByLabel("End date").fill("2027-04-05");
  await button(page, "Start tracking").click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  await expect(heading(page, "Japan")).toBeVisible();
}

async function openSettle(page: Page, trip: SharedTrip) {
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(page.getByRole("listitem").filter({ hasText: "Ben owes Ana SGD 20.00" })).toBeVisible();
  await page.getByRole("listitem").getByRole("button", { name: "Settle" }).click();
  await expect(page.getByRole("dialog").getByLabel("Amount to settle")).toHaveValue("20.00");
}

/** Holds the matching requests of every page until `count` of them have been sent, then lets all go. */
async function together(pages: Page[], url: string, method: string, count: number) {
  let arrived = 0;
  let release: () => void = () => {};
  const all = new Promise<void>((resolve) => (release = resolve));
  for (const page of pages) {
    await page.route(url, async (route) => {
      if (route.request().method() !== method) return route.continue();
      arrived += 1;
      if (arrived === count) release();
      await all;
      await route.continue();
    });
  }
}

test.describe("keeping your place in a trip", () => {
  test("E2E-ACC-01: a server error shows Retry, keeps the trip listed, and it opens once the server recovers (§6.1)", async ({
    page,
    request,
  }) => {
    const trip = await createTrip(request);
    const ana = await join(request, trip, "Ana");
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.joined]: [joinedEntry(trip, ana)] });
    let failing = true;
    await page.route("**/api/join/**", (route) =>
      failing ? route.fulfill({ status: 500, json: { error: "x" } }) : route.continue(),
    );

    await page.goto(`/trips/${trip.shareToken}`);
    await expect(alertWith(page, LOAD_FAILED)).toBeVisible();
    await expect(button(page, "Retry")).toBeVisible();
    await expectSwitcherLists(page, "Singapore — Joined");

    failing = false;
    await button(page, "Retry").click();
    await expect(page.getByText("Joined as Ana.")).toBeVisible();
  });

  test("E2E-ACC-02: after the creator makes a new link the member still opens the trip and the old link admits nobody (§6.2)", async ({
    page,
    request,
    browser,
  }) => {
    const trip = await createTrip(request);
    const ana = await join(request, trip, "Ana");
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });
    const member = await device(browser, { [KEYS.joined]: [joinedEntry(trip, ana)] });

    await page.goto("/settings");
    await expect(page.getByText(`/join/${trip.shareToken}`)).toBeVisible();
    await button(page, "Generate new link").click();
    await expect(page.getByText(`/join/${trip.shareToken}`)).toHaveCount(0);

    await member.page.goto(`/trips/${trip.shareToken}`);
    await expect(member.page.getByText("Joined as Ana.")).toBeVisible();

    const stranger = await device(browser);
    await stranger.page.goto(`/join/${trip.shareToken}`);
    await expect(stranger.page.getByText(LINK_INVALID)).toBeVisible();
    await expect(stranger.page.getByLabel("Your name")).toHaveCount(0);
    expect(await names(request, trip)).toEqual(["Ana"]);

    await member.context.close();
    await stranger.context.close();
  });

  test("E2E-ACC-03: a member the creator removes, or whose trip the creator deletes, is told and the trip leaves the list (§6.3)", async ({
    page,
    request,
    browser,
  }) => {
    const trip = await createTrip(request);
    const ana = await join(request, trip, "Ana");
    const ben = await join(request, trip, "Ben");
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });
    const removed = await device(browser, { [KEYS.trip]: TRIP, [KEYS.joined]: [joinedEntry(trip, ana)] });
    const deleted = await device(browser, { [KEYS.trip]: TRIP, [KEYS.joined]: [joinedEntry(trip, ben)] });

    await page.goto(`/trips/${trip.shareToken}/participants`);
    await page.getByRole("listitem").filter({ hasText: "Ana" }).getByRole("button", { name: "Remove" }).click();
    await inDialog(page, "Remove").click();
    await expect(page.getByRole("listitem").filter({ hasText: "Ana" })).toHaveCount(0);

    await removed.page.goto(`/trips/${trip.shareToken}`);
    await expect(alertWith(removed.page, REMOVED)).toBeVisible();

    const gone = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
    expect(gone.status()).toBe(200);

    await deleted.page.goto(`/trips/${trip.shareToken}`);
    await expect(alertWith(deleted.page, GONE)).toBeVisible();

    for (const member of [removed, deleted]) {
      expect(await stored(member.page, KEYS.joined)).toEqual([]);
      await member.page.getByRole("link", { name: "Back to home" }).click();
      await expect(heading(member.page, "Home")).toBeVisible();
      await expect(button(member.page, "Switch trip")).toHaveCount(0);
      await member.context.close();
    }
  });

  test("E2E-ACC-04: a member's and a creator's access survive an error, a refusal, a lost connection, a timeout and a new link (§5.1)", async ({
    page,
    request,
    browser,
  }) => {
    test.setTimeout(150_000);
    const trip = await createTrip(request);
    const ana = await join(request, trip, "Ana");
    const entry = joinedEntry(trip, ana);
    await seed(page, { [KEYS.joined]: [entry] });
    let mode: "error" | "lost" | "silent" | "pass" = "error";
    await page.route("**/api/join/**", async (route) => {
      if (mode === "error") return route.fulfill({ status: 500, json: { error: "x" } });
      if (mode === "lost") return route.abort();
      if (mode === "silent") return;
      return route.continue();
    });

    for (const failure of ["error", "lost", "silent"] as const) {
      mode = failure;
      await page.goto(`/trips/${trip.shareToken}`);
      await expect(alertWith(page, LOAD_FAILED)).toBeVisible({ timeout: 20_000 });
      expect(await stored(page, KEYS.joined), failure).toEqual([entry]);
    }

    // The creator's side: a load that fails must not cost them the trip.
    const creator = await device(browser, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });
    let answer: "error" | "refused" | "lost" | "silent" = "error";
    await creator.page.route(`**/api/trips/${trip.id}`, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      if (answer === "error") return route.fulfill({ status: 500, json: { error: "x" } });
      if (answer === "refused") return route.fulfill({ status: 403, json: { error: "x" } });
      if (answer === "lost") return route.abort();
    });
    for (const failure of ["error", "refused", "lost", "silent"] as const) {
      answer = failure;
      await creator.page.goto(`/trips/${trip.shareToken}`);
      await expect(alertWith(creator.page, LOAD_FAILED), failure).toBeVisible({ timeout: 20_000 });
      expect(await stored(creator.page, KEYS.link), failure).toEqual(linkOf(trip));
      expect(await stored(creator.page, KEYS.trip), failure).toEqual(TRIP);
    }

    await creator.page.goto("/settings");
    await button(creator.page, "Generate new link").click();
    await expect(creator.page.getByText(`/join/${trip.shareToken}`)).toHaveCount(0);
    expect(await stored(creator.page, KEYS.link)).toMatchObject({ tripId: trip.id, creatorToken: trip.creatorToken });
    await creator.context.close();

    mode = "pass";
    await page.goto(`/trips/${trip.shareToken}`);
    await expect(page.getByText("Joined as Ana.")).toBeVisible();
    expect(await stored(page, KEYS.joined)).toMatchObject([{ participantToken: ana.participantToken }]);
  });

  test("E2E-ACC-05: a creator who opens their own share link lands on their trip and is not added (§6.12)", async ({
    page,
    request,
  }) => {
    const trip = await createTrip(request);
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });

    await page.goto(`/join/${trip.shareToken}`);

    await expect(page).toHaveURL("/");
    await expect(page.getByText("Trip to Singapore")).toBeVisible();
    await expect(page.getByLabel("Your name")).toHaveCount(0);
    expect(await names(request, trip)).toEqual([]);
    expect(await stored(page, KEYS.joined)).toBeNull();
  });
});

test.describe("saying what happens to friends", () => {
  test("E2E-ACC-06: New trip and Reset tell the creator of a shared trip what happens to it before they confirm (§6.10)", async ({
    page,
    request,
  }) => {
    const trip = await createTrip(request);
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });

    await page.goto("/trip/new");
    await expect(heading(page, "Set up your trip")).toBeVisible();
    await expect(alertWith(page, NEW_TRIP_SHARED)).toHaveCount(0);
    await expect(button(page, "Delete and start new trip")).toHaveCount(0);

    await page.goto("/settings");
    await button(page, "Reset app data").click();
    await expect(alertWith(page, RESET_SHARED)).toBeVisible();
    await expect(button(page, "Delete private data")).toBeVisible();
  });

  test("E2E-ACC-07: a shared trip is not deleted by looking, cancelling or resetting, and a friend still has it (§5.6)", async ({
    page,
    request,
    browser,
  }) => {
    const trip = await createTrip(request);
    const ana = await join(request, trip, "Ana");
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });
    const deletes: string[] = [];
    page.on("request", (sent) => {
      if (sent.method() === "DELETE") deletes.push(sent.url());
    });

    await page.goto("/trip/new");
    await expect(heading(page, "Set up your trip")).toBeVisible();
    await expect(alertWith(page, NEW_TRIP_SHARED)).toHaveCount(0);
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL("/settings");
    await button(page, "Reset app data").click();
    await expect(alertWith(page, RESET_SHARED)).toBeVisible();
    await button(page, "Delete private data").click();
    await expect(page).toHaveURL("/");

    expect(deletes).toEqual([]);
    expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
    const friend = await device(browser, { [KEYS.joined]: [joinedEntry(trip, ana)] });
    await friend.page.goto(`/trips/${trip.shareToken}`);
    await expect(friend.page.getByText("Joined as Ana.")).toBeVisible();
    await friend.context.close();
  });

  test("E2E-ACC-28: a trip shared in another tab after the form opened is not deleted by creating a new one (§5.6)", async ({
    page,
    context,
    request,
  }) => {
    await seed(page, { [KEYS.trip]: TRIP });
    const deletes: string[] = [];
    context.on("request", (sent) => {
      if (sent.method() === "DELETE") deletes.push(sent.url());
    });
    await page.goto("/trip/new");
    await expect(heading(page, "Set up your trip")).toBeVisible();

    const other = await context.newPage();
    await other.goto("/settings");
    await button(other, "Invite friends").click();
    await button(other, "Share trip").click();
    await expect(button(other, "Generate new link")).toBeVisible();
    const link = (await stored(other, KEYS.link)) as { tripId: string; creatorToken: string };

    await startNewTrip(page);

    expect(deletes).toEqual([]);
    expect(await stored(page, KEYS.link)).toEqual(link);
    expect(await stored(page, KEYS.trip)).toEqual(TRIP);
    const old = await request.get(`/api/trips/${link.tripId}`, {
      headers: { "x-creator-token": link.creatorToken },
    });
    expect(old.status()).toBe(200);
  });

  test("E2E-ACC-08: creating a new trip sends no delete, even one that would fail, and the creator keeps access (§6.11)", async ({
    page,
    request,
  }) => {
    const trip = await createTrip(request);
    await join(request, trip, "Ana");
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.link]: linkOf(trip) });
    let deletes = 0;
    await page.route(`**/api/trips/${trip.id}`, (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      deletes += 1;
      return route.abort();
    });

    await page.goto("/trip/new");
    await startNewTrip(page);

    expect(deletes).toBe(0);
    expect(await stored(page, KEYS.link)).toEqual(linkOf(trip));
    expect(await stored(page, KEYS.trip)).toEqual(TRIP);
    await page.goto(`/trips/${trip.shareToken}/participants`);
    await expect(page.getByRole("listitem").filter({ hasText: "Ana" })).toBeVisible();
  });

  test("E2E-ACC-09: before the first share the creator reads what stays private, and can cancel (§6.16)", async ({
    page,
  }) => {
    await seed(page, { [KEYS.trip]: TRIP });
    const creates: string[] = [];
    page.on("request", (sent) => {
      if (sent.method() === "POST" && new URL(sent.url()).pathname === "/api/trips") creates.push(sent.url());
    });

    await page.goto("/settings");
    await button(page, "Invite friends").click();
    await expect(alertWith(page, STAYS_PRIVATE)).toContainText(NO_SHARED_IN_DASHBOARD);
    await button(page, "Cancel").click();

    await expect(button(page, "Invite friends")).toBeVisible();
    expect(creates).toEqual([]);
    expect(await stored(page, KEYS.link)).toBeNull();
  });
});

test.describe("recording once, with complete splits", () => {
  test("E2E-ACC-10: two devices settling the same balance at the same moment leave one payment and zero (§6.6)", async ({
    request,
    browser,
  }) => {
    const { trip, ana, ben } = await createDebt(request);
    const first = await device(browser, { [KEYS.joined]: [joinedEntry(trip, ana)] });
    const second = await device(browser, { [KEYS.joined]: [joinedEntry(trip, ben)] });
    const pages = [first.page, second.page];
    await together(pages, "**/api/trips/*/settlements", "POST", 2);
    for (const page of pages) await openSettle(page, trip);

    await Promise.all(pages.map((page) => inDialog(page, "Settle").click()));

    for (const page of pages) {
      await expect(page.getByText(SETTLED)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/owes/)).toHaveCount(0);
    }
    // Two people's payments, not one sent twice: exactly one of them is told it was not recorded.
    const refusals = await Promise.all(pages.map((page) => alertWith(page, BALANCE_CHANGED).count()));
    expect(refusals.sort()).toEqual([0, 1]);
    expect(await balanceLines(request, trip)).toEqual([]);
    await first.context.close();
    await second.context.close();
  });

  test("E2E-ACC-11: a payment sent again after its reply was lost is recorded once (§6.7)", async ({
    page,
    request,
  }) => {
    const { trip, ben } = await createDebt(request);
    await seed(page, { [KEYS.joined]: [joinedEntry(trip, ben)] });
    let sent = 0;
    await page.route("**/api/trips/*/settlements", async (route) => {
      sent += 1;
      if (sent > 1) return route.continue();
      expect((await route.fetch()).status()).toBe(200);
      await route.abort();
    });
    const payFive = async () => {
      await page.getByRole("listitem").getByRole("button", { name: "Settle" }).click();
      await page.getByRole("dialog").getByLabel("Amount to settle").fill("5");
      await inDialog(page, "Settle").click();
      await expect(page.getByRole("dialog")).toBeHidden();
    };

    await page.goto(`/trips/${trip.shareToken}/balances`);
    await payFive();
    await expect(alertWith(page, "Could not reach the server")).toBeVisible();
    await payFive();

    await expect.poll(() => sent).toBe(2);
    await page.reload();
    await expect(page.getByRole("listitem").filter({ hasText: "Ben owes Ana SGD 15.00" })).toBeVisible();
  });

  test("E2E-ACC-12: the same payment sent again, together or later, never pays more than is owed (§5.3)", async ({
    request,
  }) => {
    const { trip, ana, ben } = await createDebt(request);
    const pay = async (retryKey?: string) =>
      (
        await request.post(`/api/trips/${trip.id}/settlements`, {
          headers: asMember(ben),
          data: { fromId: ben.participantId, toId: ana.participantId, amount: 20, ...(retryKey ? { retryKey } : {}) },
        })
      ).status();

    // Without a retry key too, as a page opened before the release sends it.
    const atOnce = await Promise.all([pay(), pay(), pay("again"), pay("again")]);

    expect(atOnce.filter((status) => status === 200).length).toBeGreaterThanOrEqual(1);
    expect(atOnce.every((status) => status === 200 || status === 409)).toBe(true);
    const later = await request.post(`/api/trips/${trip.id}/settlements`, {
      headers: asMember(ben),
      data: { fromId: ben.participantId, toId: ana.participantId, amount: 20 },
    });
    expect(later.status()).toBe(409);
    expect(await later.json()).toMatchObject({ error: BALANCE_CHANGED });
    // A second recorded payment would turn the debt round, with Ana owing Ben.
    expect(await balanceLines(request, trip)).toEqual([]);
  });

  test("E2E-ACC-13: two split changes saved at the same moment leave one complete split (§6.8)", async ({
    request,
    browser,
  }) => {
    const { trip, ana, ben, chen, expenseId } = await createThree(request);
    const first = await device(browser, { [KEYS.joined]: [joinedEntry(trip, ana)] });
    const second = await device(browser, { [KEYS.joined]: [joinedEntry(trip, ben)] });
    const pages = [first.page, second.page];
    await together(pages, "**/api/trips/*/expenses/*", "PATCH", 2);
    const splits = [
      { Ana: "20.00", Ben: "5.00", Chen: "5.00" },
      { Ana: "2.00", Ben: "3.00", Chen: "25.00" },
    ];
    for (const [index, page] of pages.entries()) {
      await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
      await button(page, "Edit expense").click();
      for (const [name, amount] of Object.entries(splits[index])) await page.getByLabel(`${name} share`).fill(amount);
    }

    await Promise.all(pages.map((page) => button(page, "Save changes").click()));
    for (const page of pages) await expect(button(page, "Edit expense")).toBeVisible({ timeout: 30_000 });
    // One save wins; the other screen is told its copy was out of date.
    const changed = "This expense has changed. Nothing was saved.";
    await expect
      .poll(async () => (await alertWith(first.page, changed).count()) + (await alertWith(second.page, changed).count()))
      .toBe(1);

    const whole = splits.map((split) =>
      [ana, ben, chen]
        .map((m) => ({ participantId: m.participantId, amount: Number(split[m.name as keyof typeof split]) }))
        .sort((a, b) => a.participantId.localeCompare(b.participantId)),
    );
    // The stored split is the winner's: the one on the screen that was not told.
    const winner = (await alertWith(first.page, changed).count()) === 0 ? 0 : 1;
    expect(await storedShares(request, trip, expenseId)).toEqual(whole[winner]);
    await first.context.close();
    await second.context.close();
  });

  test("E2E-ACC-14: a split that does not add up to the expense is refused and the old split stays (§5.4)", async ({
    page,
    request,
  }) => {
    const { trip, ana, ben, chen, expenseId } = await createThree(request);
    const before = await storedShares(request, trip, expenseId);
    await seed(page, { [KEYS.joined]: [joinedEntry(trip, ana)] });

    await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
    await button(page, "Edit expense").click();
    await page.getByLabel("Ana share").fill("1.00");
    await button(page, "Save changes").click();
    await expect(alertWith(page, "The amounts must add up to the total.")).toBeVisible();

    const direct = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers: asMember(ana),
      data: {
        payerParticipantId: ana.participantId,
        shares: [ana, ben, chen].map((m) => ({ participantId: m.participantId, amount: 9 })),
      },
    });
    expect(direct.status()).toBe(400);
    expect(await storedShares(request, trip, expenseId)).toEqual(before);
  });

  test("E2E-ACC-15: editing a split keeps the share of a person who has left, and what they owe (§6.9)", async ({
    page,
    request,
  }) => {
    const { trip, ana, chen, expenseId } = await createThree(request);
    await removeMember(request, trip, chen);
    await seed(page, { [KEYS.joined]: [joinedEntry(trip, ana)] });

    await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
    await button(page, "Edit expense").click();
    await page.getByLabel("Ana share").fill("4.00");
    await page.getByLabel("Ben share").fill("16.00");
    await button(page, "Save changes").click();
    await expect(button(page, "Edit expense")).toBeVisible();

    await page.goto(`/trips/${trip.shareToken}/balances`);
    await expect(page.getByRole("listitem").filter({ hasText: "Ben owes Ana SGD 16.00" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Chen owes Ana SGD 10.00" })).toBeVisible();
  });

  test("E2E-ACC-16: a request that drops or changes a departed person's share is refused (§5.5)", async ({
    request,
  }) => {
    const { trip, ana, ben, chen, expenseId } = await createThree(request);
    await removeMember(request, trip, chen);
    const before = await storedShares(request, trip, expenseId);
    const share = (m: Member, amount: number) => ({ participantId: m.participantId, amount });

    for (const shares of [
      [share(ana, 15), share(ben, 15)],
      [share(ana, 10), share(ben, 19), share(chen, 1)],
    ]) {
      const response = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
        headers: asCreator(trip),
        data: { payerParticipantId: ana.participantId, shares },
      });
      expect(response.status()).toBe(409);
      expect(await response.json()).toMatchObject({ code: "members-changed" });
    }
    expect(await storedShares(request, trip, expenseId)).toEqual(before);
  });

  test("E2E-ACC-17: a stranger, a removed person and another trip's member can neither read nor change the trip (§5.7)", async ({
    page,
    request,
  }) => {
    const { trip, ana, ben, chen, expenseId } = await createThree(request);
    await removeMember(request, trip, chen);
    const outsider = await join(request, await createTrip(request), "Zed");
    const before = await storedShares(request, trip, expenseId);
    const base = `/api/trips/${trip.id}`;
    const calls = [
      ["GET", `${base}/participants`],
      ["GET", `${base}/expenses/${expenseId}`],
      ["GET", `${base}/balances`],
      ["GET", `/api/join/membership/${trip.id}`],
      ["POST", `${base}/expenses`],
      ["PATCH", `${base}/expenses/${expenseId}`],
      ["PUT", `${base}/exchange-rates`],
      ["POST", `${base}/settlements`],
      ["POST", `${base}/regenerate`],
      ["DELETE", `${base}/participants/${ben.participantId}`],
      ["DELETE", base],
    ] as const;
    const intruders: Record<string, Record<string, string>> = {
      nobody: {},
      removed: asMember(chen),
      outsider: asMember(outsider),
      forged: { "x-creator-token": "forged" },
    };

    for (const [who, headers] of Object.entries(intruders)) {
      for (const [method, url] of calls) {
        const response = await request.fetch(url, {
          method,
          headers,
          data: method === "GET" || method === "DELETE" ? undefined : expenseData(null, before, 30),
        });
        expect(response.status(), `${who} ${method} ${url}`).toBe(403);
        expect(await response.text(), `${who} ${method} ${url}`).not.toContain("Bugis");
      }
    }
    expect(await names(request, trip)).toEqual([ana.name, ben.name]);
    expect(await storedShares(request, trip, expenseId)).toEqual(before);

    await page.goto(`/trips/${trip.shareToken}/balances`);
    await expect(page).toHaveURL("/");
    await expect(page.getByText(/owes/)).toHaveCount(0);
  });
});

const DOLLAR_TRIP = {
  destinationCountry: "United States",
  currency: "USD",
  startDate: "2027-03-01",
  endDate: "2027-03-31",
  budget: 2000,
};

const solo = (id: string, amount: number, currency: string) => ({
  id,
  amount,
  currency,
  category: "Food",
  date: "2027-03-02",
  paymentMethod: "Cash",
  location: "Boston",
});

const DOLLAR_DATA = {
  [KEYS.trip]: DOLLAR_TRIP,
  [KEYS.expenses]: [solo("usd", 50, "USD"), solo("jpy", 3000, "JPY")],
  [KEYS.rates]: [{ currency: "JPY", rate: 0.0067 }],
};

test.describe("a new currency", () => {
  test("E2E-ACC-18: changing to another currency asks first, then old rates and budget are gone and old expenses need a rate (§6.4)", async ({
    page,
  }) => {
    await seed(page, DOLLAR_DATA);
    await page.goto("/trip/edit");
    await page.getByLabel("Destination country").selectOption("Japan");
    await button(page, "Save changes").click();
    await expect(heading(page, "Change the trip currency?")).toBeVisible();
    await button(page, "Change currency").click();

    await expect(page).toHaveURL("/");
    await expect(page.getByText("Converted total is incomplete. Missing a rate for USD.")).toBeVisible();
    await expect(heading(page, "Budget")).toHaveCount(0);
    expect(await stored(page, KEYS.rates)).toEqual([]);
    await page.goto("/settings");
    await expect(page.getByLabel("Rate (1 USD = ? JPY)")).toHaveValue("");
  });

  test("E2E-ACC-19: cancelling the currency confirmation changes nothing (§6.5)", async ({ page }) => {
    await seed(page, DOLLAR_DATA);
    await page.goto("/trip/edit");
    await page.getByLabel("Destination country").selectOption("Japan");
    await button(page, "Save changes").click();
    await button(page, "Cancel").click();
    await page.reload();

    await expect(page.getByLabel("Destination country")).toHaveValue("United States");
    await expect(page.getByLabel("Budget (optional)")).toHaveValue("2000");
    for (const [key, value] of Object.entries(DOLLAR_DATA)) expect(await stored(page, key), key).toEqual(value);
  });

  test("E2E-ACC-20: the old budget and a rate typed for the old currency never appear under the new one (§5.2)", async ({
    page,
    context,
  }) => {
    await seed(page, { [KEYS.trip]: DOLLAR_TRIP, [KEYS.expenses]: [solo("eur", 20, "EUR")] });
    await page.goto("/settings");
    await page.getByLabel("Rate (1 EUR = ? USD)").fill("1.10");

    const other = await context.newPage();
    await other.goto("/trip/edit");
    await other.getByLabel("Destination country").selectOption("Japan");
    await button(other, "Save changes").click();
    await button(other, "Change currency").click();
    await expect(other).toHaveURL("/");
    await expect(other.getByText("JPY 2000.00")).toHaveCount(0);

    await button(page, "Save exchange rate").click();

    await expect(alertWith(page, "so this rate was not saved")).toBeVisible();
    expect(await stored(page, KEYS.rates)).toEqual([]);
    await page.goto("/");
    await expect(page.getByText("Converted total is incomplete. Missing a rate for EUR.")).toBeVisible();
    await expect(page.getByText(/JPY (2000|22)\.00/)).toHaveCount(0);
  });
});

test.describe("expense entry", () => {
  test.describe("in Singapore", () => {
    test.use({ timezoneId: "Asia/Singapore" });

    test("E2E-ACC-21: at 07:00 a new expense, solo or shared, starts with that day's date (§6.13)", async ({
      page,
      request,
    }) => {
      await page.clock.setFixedTime(new Date("2027-03-15T07:00:00+08:00"));
      const trip = await createTrip(request);
      const ana = await join(request, trip, "Ana");
      await seed(page, { [KEYS.trip]: TRIP, [KEYS.joined]: [joinedEntry(trip, ana)] });

      for (const url of ["/expenses/new", `/trips/${trip.shareToken}/expenses/new`]) {
        await page.goto(url);
        await expect(page.getByLabel("Date"), url).toHaveValue("2027-03-15");
      }
    });
  });

  test("E2E-ACC-22: an amount above the limit is refused with a plain message by both forms and by the server (§6.14)", async ({
    page,
    request,
  }) => {
    const trip = await createTrip(request);
    const ana = await join(request, trip, "Ana");
    await seed(page, { [KEYS.trip]: TRIP, [KEYS.joined]: [joinedEntry(trip, ana)] });

    for (const url of ["/expenses/new", `/trips/${trip.shareToken}/expenses/new`]) {
      await page.goto(url);
      await fillExpense(page, "1000000000");
      await button(page, "Save expense").click();
      await expect(alertWith(page, LIMIT), url).toBeVisible();
      await expect(page).toHaveURL(url);
    }

    const response = await request.post(`/api/trips/${trip.id}/expenses`, {
      headers: asMember(ana),
      data: expenseData(ana.participantId, [{ participantId: ana.participantId, amount: 1e9 }], 1e9),
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ error: LIMIT });
    expect((await stored(page, KEYS.expenses)) ?? []).toEqual([]);
    expect(await balanceLines(request, trip)).toEqual([]);
  });

  test("E2E-ACC-23: tapping Save twice quickly on the solo form records one expense (§6.15)", async ({ page }) => {
    await seed(page, { [KEYS.trip]: TRIP });
    await page.goto("/expenses/new");
    await fillExpense(page, "30");
    await button(page, "Save expense").evaluate((save: HTMLElement) => {
      save.click();
      save.click();
    });

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("link").filter({ hasText: "SGD 30.00" })).toHaveCount(1);
    expect(await stored(page, KEYS.expenses)).toHaveLength(1);
  });
});

test.describe("what was there before", () => {
  test("E2E-ACC-24: a trip, expenses, a shared link and a membership saved by the earlier app still load (§5.8)", async ({
    page,
    request,
  }) => {
    const own = await createTrip(request);
    const other = await createTrip(request);
    const sam = await join(request, other, "Sam");
    const saved = {
      [KEYS.trip]: { ...TRIP, budget: 500 },
      [KEYS.expenses]: [solo("old", 12, "SGD"), solo("abroad", 10, "USD")],
      [KEYS.categories]: [{ name: "Souvenirs", isDefault: false }],
      [KEYS.rates]: [{ currency: "USD", rate: 1.35 }],
      [KEYS.link]: linkOf(own),
      [KEYS.joined]: [joinedEntry(other, sam)],
    };
    await seed(page, saved);

    await page.goto("/");
    await expect(page.getByText("Budget: SGD 500.00")).toBeVisible();
    await expect(page.getByRole("link", { name: /SGD 12\.00/ })).toBeVisible();
    await page.goto("/settings");
    await expect(page.getByText(`/join/${own.shareToken}`)).toBeVisible();
    await expect(page.getByLabel("Rate (1 USD = ? SGD)")).toHaveValue("1.35");
    await page.goto("/categories");
    await expect(page.getByText("Souvenirs", { exact: true })).toBeVisible();
    await page.goto(`/trips/${other.shareToken}`);
    await expect(page.getByText("Joined as Sam.")).toBeVisible();
    for (const [key, value] of Object.entries(saved)) expect(await stored(page, key), key).toEqual(value);
  });

  // The test count of each spec at a2d130a, the last commit before this goal.
  const TESTS_BEFORE: Record<string, number> = {
    "009-dashboard-show-more.spec.ts": 2,
    "010-categories.spec.ts": 4,
    "016-generate-shareable-trip-link.spec.ts": 11,
    "017-join-a-shared-trip-via-link.spec.ts": 17,
    "018-switch-between-multiple-trips.spec.ts": 14,
    "019-manage-trip-participants.spec.ts": 10,
    "020-attribute-an-expense-to-payer-and-split.spec.ts": 17,
    "021-view-trip-balances.spec.ts": 10,
    "022-settle-up-a-balance.spec.ts": 10,
  };

  // That they pass is shown by running the whole suite; this refuses dropping or muting one to get there.
  test("E2E-ACC-25: no earlier end-to-end test was removed, skipped or expected to fail (§5.9)", async () => {
    for (const [file, count] of Object.entries(TESTS_BEFORE)) {
      const source = readFileSync(path.join(__dirname, file), "utf8");
      expect(source.match(/^\s*test\(/gm)?.length ?? 0, file).toBeGreaterThanOrEqual(count);
    }
    const muted = /\btest(?:\s*\.\s*\w+)*\s*\.\s*(?:skip|fixme|only|fail)\s*\(/;
    const offenders = readdirSync(__dirname)
      .filter((file) => file.endsWith(".spec.ts"))
      .filter((file) => muted.test(readFileSync(path.join(__dirname, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});

test.describe("the patched release on a fresh copy", () => {
  const ROOT = path.resolve(__dirname, "..");
  const MINUTES = 60_000;
  test.describe.configure({ mode: "serial", timeout: 10 * MINUTES });

  let copy = "";

  test.afterAll(() => {
    if (copy) rmSync(copy, { recursive: true, force: true });
  });

  // No database address, and nothing pointing back at this checkout.
  function cleanEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of Object.keys(env)) {
      if (/^(npm_package_|npm_lifecycle_|npm_config_local_prefix$|INIT_CWD$|DATABASE_URL$)/.test(key)) delete env[key];
    }
    env.PATH = (env.PATH ?? "")
      .split(path.delimiter)
      .filter((entry) => !entry.startsWith(ROOT))
      .join(path.delimiter);
    return env;
  }

  const npm = (args: string[]) =>
    new Promise<{ code: number; output: string }>((resolve) => {
      execFile(
        "npm",
        args,
        { cwd: copy, env: cleanEnv(), maxBuffer: 20 * 1024 * 1024, timeout: 5 * MINUTES },
        (error, stdout, stderr) => resolve({ code: error ? 1 : 0, output: `${stdout}${stderr}` }),
      );
    });

  test("E2E-ACC-26: a fresh copy installs with no database address set (§6.18)", async () => {
    copy = mkdtempSync(path.join(tmpdir(), "acceptance-copy-"));
    const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\0")
      .filter((file) => file && existsSync(path.join(ROOT, file)));
    for (const file of files) {
      mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
      copyFileSync(path.join(ROOT, file), path.join(copy, file));
    }
    expect(existsSync(path.join(copy, ".env.local"))).toBe(false);

    const install = await npm(["ci"]);

    expect(install.code, install.output).toBe(0);
  });

  test("E2E-ACC-27: the app builds, and the running build reports Next.js 16.5.3 (§6.17)", async ({ page }) => {
    const build = await npm(["run", "build"]);
    expect(build.code, build.output).toBe(0);

    const port = await new Promise<number>((resolve) => {
      const probe = createServer();
      probe.listen(0, () => {
        const address = probe.address();
        probe.close(() => resolve(address && typeof address === "object" ? address.port : 0));
      });
    });
    const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
      cwd: copy,
      env: cleanEnv(),
      detached: true,
      stdio: "ignore",
    });
    try {
      const url = `http://localhost:${port}`;
      await expect(async () => expect((await fetch(url)).status).toBe(200)).toPass({ timeout: MINUTES });
      await seed(page, { [KEYS.trip]: TRIP });
      await page.goto(url);
      await expect(page.getByText("Trip to Singapore")).toBeVisible();
      expect(await page.evaluate(() => (window as Window & { next?: { version?: string } }).next?.version)).toBe(
        "16.5.3",
      );
    } finally {
      if (server.pid !== undefined && server.exitCode === null) process.kill(-server.pid, "SIGKILL");
    }
  });
});
