// Who may read and change a trip, and when a device keeps or forgets its place in one.
import { test, expect, type APIRequestContext, type Page, type Route } from "@playwright/test";
import {
  FRANCE,
  GONE,
  J,
  REMOVED,
  STORAGE_KEYS,
  alertWith,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  deleteTrip,
  heading,
  join,
  joinedEntry,
  linkOf,
  newDevice,
  newLink,
  part,
  participantNames,
  removeMember,
  reply,
  seedDevice,
  spend,
  storedJoined,
  storedJson,
  type CreatedSharedTrip,
  countCreates,
  fillTripSetup,
  stored,
} from "./support/sharedTrips";

const TRIP_GONE = { status: 404, body: { error: "Trip not found.", code: "trip-gone" } };
const NOT_A_MEMBER = { status: 403, body: { error: "Not authorized.", code: "not-a-member" } };
const CREATOR_ONLY = { status: 403, body: { error: "Not authorized." } };
const OWNER_ONLY = {
  status: 403,
  body: { error: "Only the trip owner can do this.", code: "owner-only" },
};
const LINK_INVALID = {
  status: 404,
  body: { error: "This link isn't valid.", code: "link-invalid" },
};

type Call = [method: string, path: string, data?: unknown];

/** A trip with a member, a removed member, a category, two expenses and a payment. */
async function fullTrip(request: APIRequestContext) {
  const trip = await createTrip(request);
  const ben = await join(request, trip, "Ben");
  const chloe = await join(request, trip, "Chloe");
  const categories = `/api/trips/${trip.id}/categories`;
  const added = await request.post(categories, {
    headers: asCreator(trip),
    data: { name: "Ski pass", retryKey: "k1" },
  });
  expect(added.ok()).toBe(true);
  const expenseId = await spend(request, trip, "JPY", null, [part(null, 50)]);
  await spend(request, trip, "JPY", null, [part(ben, 30)]);
  const payment = { fromId: ben.participantId, toId: null, amount: 10 };
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: payment,
  });
  expect(settled.status()).toBe(200);
  const [settlement] = ((await settled.json()) as { settlements: { id: string }[] }).settlements;
  await removeMember(request, trip, chloe);

  const newExpense = {
    amount: 5,
    currency: "JPY",
    category: "Food",
    date: "2026-10-02",
    paymentMethod: "Cash",
    location: "Tokyo",
    payerParticipantId: null,
    shares: [part(null, 5)],
  };
  // Every call there is on a trip, each with a body the server would accept from a member.
  const calls = (
    [
      ["GET", ""],
      ["PATCH", "", { ...J, endDate: "2026-10-12", fromCurrency: "JPY" }],
      ["GET", "/participants"],
      ["PATCH", `/participants/${ben.participantId}`, { name: "Intruder" }],
      ["DELETE", `/participants/${ben.participantId}`],
      ["PUT", "/owner", { ownerId: ben.participantId }],
      ["GET", "/invite"],
      ["POST", "/regenerate"],
      ["GET", "/unsettled"],
      ["GET", "/categories"],
      ["POST", "/categories", { name: "Intruder", retryKey: "k2" }],
      ["PATCH", "/categories", { from: "Ski pass", to: "Mine" }],
      ["DELETE", "/categories", { name: "Ski pass" }],
      ["GET", "/expenses"],
      ["POST", "/expenses", newExpense],
      ["GET", `/expenses/${expenseId}`],
      ["GET", "/expenses/nope"],
      ["PATCH", `/expenses/${expenseId}`, { ...newExpense, version: 0 }],
      ["DELETE", `/expenses/${expenseId}`, { version: 0 }],
      ["GET", "/balances"],
      ["POST", "/settlements", payment],
      ["POST", `/settlements/${settlement.id}/undo`],
      ["GET", "/exchange-rates"],
      ["PUT", "/exchange-rates", { currency: "USD", rate: 9 }],
      ["DELETE", ""],
    ] satisfies Call[]
  ).map(([method, path, data]): Call => [method, `/api/trips/${trip.id}${path}`, data]);
  return { trip, ben, chloe, calls };
}

/** Makes each call in turn and returns the replies keyed by the call. */
async function replies(
  request: APIRequestContext,
  calls: Call[],
  headers: Record<string, string>
): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  for (const [method, path, data] of calls) {
    result[`${method} ${path}`] = await reply(await request.fetch(path, { method, headers, data }));
  }
  return result;
}

const everyCall = (calls: Call[], expected: unknown) =>
  Object.fromEntries(calls.map(([method, path]) => [`${method} ${path}`, expected]));

test("nobody who is not on the trip can read or change anything in it", async ({ request }) => {
  const { trip, chloe, calls } = await fullTrip(request);
  const elsewhere = await createTrip(request);
  const eve = await join(request, elsewhere, "Eve");
  const state = async () => {
    const parts = ["", "/participants", "/categories", "/invite", "/expenses", "/balances"];
    const reads = [...parts, "/exchange-rates"].map((path): Call => [
      "GET",
      `/api/trips/${trip.id}${path}`,
    ]);
    return replies(request, reads, asCreator(trip));
  };
  const before = await state();
  expect(JSON.stringify(before)).toContain("Ski pass");
  const membership: Call = ["GET", `/api/join/membership/${trip.id}`];

  const strangers: Record<string, Record<string, string>> = {
    "no token": {},
    "a forged member": { "x-participant-token": "forged" },
    "a forged creator": { "x-creator-token": "forged" },
    "a removed member": asMember(chloe),
    "a member of another trip": asMember(eve),
    "the creator of another trip": asCreator(elsewhere),
  };
  for (const [who, headers] of Object.entries(strangers)) {
    const all = [...calls, membership];
    expect(await replies(request, all, headers), who).toEqual(everyCall(all, NOT_A_MEMBER));
  }
  expect(await state()).toEqual(before);
});

test("every call on a deleted trip answers that the trip is gone", async ({ request }) => {
  const { trip, ben, calls } = await fullTrip(request);
  await deleteTrip(request, trip);

  const membership: Call = ["GET", `/api/join/membership/${trip.id}`];
  expect(await replies(request, [...calls, membership], asMember(ben))).toEqual(
    everyCall([...calls, membership], TRIP_GONE)
  );
  expect(await replies(request, calls, asCreator(trip))).toEqual(everyCall(calls, TRIP_GONE));
});

test("a member cannot delete the trip, replace its link or remove another member", async ({
  request,
}) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");
  const base = `/api/trips/${trip.id}`;
  const calls: Call[] = [
    ["POST", `${base}/regenerate`],
    ["DELETE", `${base}/participants/${blair.participantId}`],
    ["DELETE", base],
  ];

  expect(await replies(request, calls, asMember(alex))).toEqual(everyCall(calls, OWNER_ONLY));
  expect(await participantNames(request, trip)).toEqual(["Alex", "Blair"]);
});

test("the membership route answers a participant after a new link, and nobody else", async ({
  request,
}) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  await newLink(request, trip);

  const path = `/api/join/membership/${trip.id}`;

  expect(await reply(await request.get(path, { headers: asMember(alex) }))).toEqual({
    status: 200,
    body: { id: trip.id, ...J },
  });
  expect(await reply(await request.get(path, { headers: asCreator(trip) }))).toEqual(CREATOR_ONLY);
  expect(await reply(await request.get(path))).toEqual(NOT_A_MEMBER);
});

test("an unknown link answers link-invalid to a look-up and to a join", async ({ request }) => {
  const path = "/api/join/no-such-token";

  expect({
    get: await reply(await request.get(path)),
    post: await reply(await request.post(path, { data: { name: "Sam" } })),
  }).toEqual({ get: LINK_INVALID, post: LINK_INVALID });
});

const LINK_INVALID_TEXT = "This link isn't valid or the trip is no longer available.";

const NO_REPLY_TEXT =
  "This trip could not be loaded. Could not reach the server. Check your internet connection and try again.";

const SERVER_TEXT = "This trip could not be loaded. The server had a problem. Try again.";

// T with Alex joined, and the entry Alex's device holds for it.
async function alexTrip(request: APIRequestContext) {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  return { trip, alex, entry: joinedEntry(trip, alex, "Alex") };
}

// A second trip on this device, one it created itself, which "/" opens.
const franceTrip = async (request: APIRequestContext) =>
  createdEntry(await createTrip(request, FRANCE), FRANCE);

const retryButton = (page: Page) => page.getByRole("button", { name: "Retry" });

async function switchTo(page: Page, label: string) {
  await page.getByRole("button", { name: "Switch trip" }).click();
  await page.getByRole("dialog").getByRole("link", { name: label }).click();
}

async function expectListedOnce(page: Page, name: string) {
  await expect(page.getByRole("heading", { name: "Participants" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toHaveCount(1);
}

// What a removed member's screen shows in place of the trip.
async function expectRemoved(page: Page, title: string) {
  await expect(alertWith(page, REMOVED)).toHaveText(REMOVED);
  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
}

// Each screen of a trip: its path, its heading and the request it loads from.
const SCREENS: [path: (expenseId: string) => string, title: string, loads: string][] = [
  [() => "/expenses", "Expenses", "/expenses"],
  [() => "/expenses/new", "Record an expense", "/participants"],
  [(id) => `/expenses/${id}`, "Expense details", "/expenses/*"],
  [() => "/balances", "Balances", "/balances"],
  [() => "/participants", "Participants", "/participants"],
  [() => "/categories", "Categories", "/categories"],
  [() => "/rates", "Exchange rates", "/exchange-rates"],
];

test("a device that is not on the trip is sent to setup from every screen", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const expenseId = await spend(request, trip, "JPY", null, [part(null, 1200)]);

  for (const path of ["", "/edit", ...SCREENS.map(([screen]) => screen(expenseId))]) {
    await page.goto(`/trips/${trip.shareToken}${path}`);
    await expect(page, path).toHaveURL("/");
    await expect(page.getByLabel("Destination country")).toBeVisible();
    await expect(heading(page, "Japan")).toHaveCount(0);
  }
});

test("a removed member is told on every screen, and only that trip is forgotten", async ({
  page,
  request,
}) => {
  test.slow();
  const { trip, alex, entry } = await alexTrip(request);
  const { entry: other } = await alexTrip(request);
  const expenseId = await spend(request, trip, "JPY", null, [part(null, 1200)]);
  await removeMember(request, trip, alex);
  await page.goto("/settings");

  for (const [screen, title] of SCREENS) {
    await page.evaluate(
      ([key, entries]) => window.localStorage.setItem(key, JSON.stringify(entries)),
      [STORAGE_KEYS.joinedTrips, [entry, other]] as const
    );
    await page.goto(`/trips/${trip.shareToken}${screen(expenseId)}`);

    await expectRemoved(page, title);
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("main").getByText(/1200|Alex|Trip creator/)).toHaveCount(0);
    expect(await storedJson(page, "joinedTrips"), title).toEqual([other]);
  }
});

test("a screen that cannot load keeps the trip, and Retry loads it", async ({ page, request }) => {
  test.slow();
  const { trip, entry } = await alexTrip(request);
  const expenseId = await spend(request, trip, "JPY", null, [part(null, 1200)]);
  await seedDevice(page, { joinedTrips: [entry] });

  // Every other screen gets an error, the rest no answer at all; balances and
  // participants get both.
  const cases = SCREENS.flatMap((screen, index) =>
    ["Balances", "Participants"].includes(screen[1])
      ? [
          [screen, false],
          [screen, true],
        ] as const
      : [[screen, index % 2 === 1] as const]
  );
  for (const [[screen, title, loads], lost] of cases) {
    const url = `**/api/trips/${trip.id}${loads}`;
    await page.route(url, (route) =>
      lost ? route.abort() : route.fulfill({ status: 500, json: { error: "x" } })
    );
    await page.goto(`/trips/${trip.shareToken}${screen(expenseId)}`);

    const text = lost ? NO_REPLY_TEXT : SERVER_TEXT;
    await expect(alertWith(page, text), title).toHaveText(text);
    await expect(heading(page, title)).toBeVisible();
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
    expect(await storedJson(page, "joinedTrips"), title).toEqual([entry]);

    await page.unroute(url);
    await retryButton(page).click();
    await expect(retryButton(page)).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
    await expect(page.getByRole("main").getByText(/./).first()).toBeVisible();
  }
});

test("the trip page is kept when the server fails or cannot be reached, and Retry loads it", async ({
  page,
  request,
}) => {
  const { entry } = await alexTrip(request);
  await seedDevice(page, {
    createdTrips: [await franceTrip(request)],
    joinedTrips: [entry],
  });
  const url = "**/api/join/**";

  for (const text of [SERVER_TEXT, NO_REPLY_TEXT]) {
    await page.route(url, (route) =>
      text === NO_REPLY_TEXT ? route.abort() : route.fulfill({ status: 500, json: { error: "x" } })
    );
    await page.goto(`/trips/${entry.shareToken}`);

    await expect(alertWith(page, text)).toHaveText(text);
    await expect(heading(page, "Trip")).toBeVisible();
    // Nothing remembered about the trip is shown in place of what could not be read.
    await expect(page.getByRole("main").getByText("Japan")).toHaveCount(0);
    expect(await storedJoined(page)).toEqual([entry]);
    await page.getByRole("button", { name: "Switch trip" }).click();
    await expect(
      page.getByRole("dialog").getByRole("link", { name: "Japan — Joined" })
    ).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

    await page.unroute(url);
    await retryButton(page).click();
    await expect(page.getByText("Joined as Alex.")).toBeVisible();
  }
});

test("a creator's access survives an error, a refusal, a lost connection and no answer", async ({
  page,
  request,
}) => {
  test.slow();
  const trip = await createTrip(request);
  await seedDevice(page, { trip: FRANCE, sharedTripLink: linkOf(trip) });
  const url = `**/api/trips/${trip.id}`;
  let answer: "error" | "refused" | "lost" | "silent" = "error";
  await page.route(url, async (route) => {
    if (answer === "error") return route.fulfill({ status: 500, json: { error: "x" } });
    if (answer === "refused") return route.fulfill({ status: 403, json: { error: "x" } });
    if (answer === "lost") return route.abort();
  });

  for (const failure of ["error", "refused", "lost", "silent"] as const) {
    answer = failure;
    await page.goto(`/trips/${trip.shareToken}`);
    await expect(alertWith(page, "This trip could not be loaded."), failure).toBeVisible({
      timeout: 20_000,
    });
    expect(await storedJson(page, "sharedTripLink"), failure).toEqual(linkOf(trip));
    expect(await storedJson(page, "trip"), failure).toEqual(FRANCE);
  }

  // The edit screen, which only the owner has.
  answer = "lost";
  await page.goto(`/trips/${trip.shareToken}/edit`);
  await expect(alertWith(page, NO_REPLY_TEXT)).toHaveText(NO_REPLY_TEXT);
  await page.unroute(url);
  await retryButton(page).click();
  await expect(page.getByLabel("End date")).toHaveValue(J.endDate);
  expect(await storedJson(page, "sharedTripLink")).toEqual(linkOf(trip));
});

test("a member keeps the trip and every screen after the creator makes a new link", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedDevice(page, {
    createdTrips: [await franceTrip(request)],
    joinedTrips: [{ ...entry, trip: { ...entry.trip, destinationCountry: "Korea" } }],
  });
  await newLink(request, trip);

  await page.goto("/");
  await switchTo(page, "Korea — Joined");

  await expect(page.getByRole("heading", { name: "Japan" })).toBeVisible();
  await expect(page.getByText("Joined as Alex.")).toBeVisible();
  await expect
    .poll(async () => (await storedJoined(page))[0]?.trip.destinationCountry)
    .toBe("Japan");

  await page.getByRole("link", { name: "View participants" }).click();
  await expectListedOnce(page, "Alex");

  await page.goBack();
  // Exact: the bottom bar's "Add Expense" link is on screen while the trip loads.
  await page.getByRole("link", { name: "Add expense", exact: true }).click();
  await page.getByLabel("Amount", { exact: true }).fill("1200");
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2026-01-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Tokyo");
  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  await expect(page.getByText("JPY 1200", { exact: true })).toBeVisible();

  await switchTo(page, "Japan — Joined");
  await page.getByRole("link", { name: "View balances" }).click();
  await expect(page.getByRole("heading", { name: "Balances" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Alex" })).toHaveCount(1);

  expect((await storedJoined(page)).map((joined) => joined.participantId)).toEqual([
    alex.participantId,
  ]);
});

test("a member who opens the new link is not added a second time", async ({ page, request }) => {
  const { trip, entry } = await alexTrip(request);
  await seedDevice(page, {
    createdTrips: [await franceTrip(request)],
    joinedTrips: [entry],
  });
  const shareToken = await newLink(request, trip);

  const joinPosts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "POST" && sent.url().includes("/api/join/")) {
      joinPosts.push(sent.url());
    }
  });

  await page.goto(`/join/${shareToken}`);

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`);
  await expect(page.getByText("Joined as Alex.")).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);

  await page.getByRole("button", { name: "Switch trip" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Japan — Joined" })).toHaveCount(
    1
  );
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  expect(await storedJoined(page)).toHaveLength(1);

  await page.getByRole("link", { name: "View participants" }).click();
  await expectListedOnce(page, "Alex");
  expect(joinPosts).toEqual([]);
  expect(await participantNames(request, trip)).toEqual(["Alex"]);
});

test("an old link admits nobody new", async ({ page, request }) => {
  const trip = await createTrip(request);
  await newLink(request, trip);

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page.getByText(LINK_INVALID_TEXT)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Join" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to home" })).toHaveCount(0);
  expect(await participantNames(request, trip)).toEqual([]);
});

test("a trip is kept when the server never answers, and the wait ends", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const { entry } = await alexTrip(request);
  await seedDevice(page, { joinedTrips: [entry] });
  let holding = true;
  let held = 0;
  await page.route("**/api/join/**", async (route) => {
    if (holding) {
      held += 1;
      return;
    }
    await route.continue();
  });

  await page.goto(`/trips/${entry.shareToken}`);
  await expect.poll(() => held).toBeGreaterThan(0);

  // Still waiting after 8 seconds: the limit has not been reached.
  await page.waitForTimeout(8_000);
  await expect(retryButton(page)).toHaveCount(0);

  await expect(alertWith(page, NO_REPLY_TEXT)).toHaveText(NO_REPLY_TEXT, { timeout: 7_000 });
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  holding = false;
  await retryButton(page).click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
});

test("a 404 or 403 without a code does not make the device forget the trip", async ({
  page,
  request,
  browser,
}) => {
  test.slow();
  const { entry } = await alexTrip(request);
  const created = await createTrip(request);
  const linked = await createTrip(request);
  const createdTrips = [createdEntry(created)];
  const sharedTripLink = linkOf(linked);
  await seedDevice(page, { joinedTrips: [entry] });
  const creator = await newDevice(browser, { createdTrips, sharedTripLink });
  let mode: "html404" | "bare403" | "pass" = "html404";
  let served = 0;
  const answer = (route: Route) => {
    if (mode === "pass") return route.continue();
    served += 1;
    return mode === "html404"
      ? route.fulfill({
          status: 404,
          contentType: "text/html",
          body: "<!doctype html><h1>Not found</h1>",
        })
      : route.fulfill({ status: 403, json: { error: "Not authorized." } });
  };
  for (const device of [page, creator]) {
    await device.route(/\/api\/(join|trips)\//, answer);
  }

  for (const reply of ["html404", "bare403"] as const) {
    mode = reply;
    const before = served;
    await page.goto(`/trips/${entry.shareToken}`);
    await expect(alertWith(page, SERVER_TEXT), reply).toHaveText(SERVER_TEXT);
    await expect(retryButton(page)).toBeVisible();
    expect(await storedJson(page, "joinedTrips"), reply).toEqual([entry]);

    for (const trip of [created, linked]) {
      await creator.goto(`/trips/${trip.shareToken}`);
      await expect(alertWith(creator, SERVER_TEXT), reply).toHaveText(SERVER_TEXT);
      expect(await storedJson(creator, "createdTrips"), reply).toEqual(createdTrips);
      expect(await storedJson(creator, "sharedTripLink"), reply).toEqual(sharedTripLink);
    }
    expect(served, reply).toBeGreaterThan(before);
  }

  mode = "pass";
  await retryButton(page).click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
  await creator.context().close();
});

test("a removed member is told, and the device forgets the trip", async ({ page, request }) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedDevice(page, {
    trip: FRANCE,
    joinedTrips: [entry],
  });
  await removeMember(request, trip, alex);

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(alertWith(page, REMOVED)).toHaveText(REMOVED);
  expect(await storedJoined(page)).toHaveLength(0);

  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch trip" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch trip" })).toHaveCount(0);

  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page).toHaveURL("/");
});

test("a member of a deleted trip is told, and the device forgets it", async ({ page, request }) => {
  const { trip, entry } = await alexTrip(request);
  await seedDevice(page, {
    trip: FRANCE,
    joinedTrips: [entry],
  });
  await deleteTrip(request, trip);

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(alertWith(page, GONE)).toHaveText(GONE);
  await expect(page.getByText(/Joined as/)).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);

  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch trip" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch trip" })).toHaveCount(0);
});

test("a slow failed read that a newer one overtook changes nothing", async ({ page, request }) => {
  const { entry } = await alexTrip(request);
  await seedDevice(page, { joinedTrips: [entry] });
  const failure = { status: 500, json: { error: "x" } };
  let mode: "fail" | "hold-next" | "pass" = "fail";
  const held: Route[] = [];
  await page.route("**/api/join/**", async (route) => {
    if (mode === "fail") return route.fulfill(failure);
    if (mode === "hold-next") {
      mode = "pass";
      held.push(route);
      return;
    }
    return route.continue();
  });

  await page.goto(`/trips/${entry.shareToken}`);
  await expect(retryButton(page)).toBeVisible();

  mode = "hold-next";
  await retryButton(page).click();
  await expect.poll(() => held.length).toBe(1);
  await retryButton(page).click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();

  const answered = page.waitForResponse((response) => response.status() === 500);
  await held[0].fulfill(failure);
  await (await answered).finished();
  await page.waitForTimeout(1_000);

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
  await expect(retryButton(page)).toHaveCount(0);
});

test("a link that cannot be checked is not called invalid, and Retry resolves it", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  let failing = true;
  await page.route("**/api/join/**", (route) =>
    failing ? route.fulfill({ status: 500, json: { error: "x" } }) : route.continue()
  );

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page.getByRole("heading", { name: "Join a trip" })).toBeVisible();
  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(retryButton(page)).toBeVisible();
  await expect(page.getByText(LINK_INVALID_TEXT)).toHaveCount(0);

  failing = false;
  await retryButton(page).click();

  await expect(page.getByLabel("Your name")).toBeVisible();
});

// The creator's device: an old trip and the link it holds for T.
async function seedCreator(page: Page, trip: CreatedSharedTrip, shareToken: string) {
  const link = linkOf({ ...trip, shareToken });
  await seedDevice(page, { trip: J, sharedTripLink: link });
  return link;
}

test("the creator's older link is invalid and adds nobody", async ({ page, request }) => {
  const trip = await createTrip(request);
  const shareToken = await newLink(request, trip);
  const link = await seedCreator(page, trip, shareToken);

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page.getByText(LINK_INVALID_TEXT)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  expect(await participantNames(request, trip)).toEqual([]);
  expect(await storedJson(page, "sharedTripLink")).toEqual(link);
});

test("a member removed while adding an expense is told, and nothing is saved", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedDevice(page, { joinedTrips: [entry] });
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.accept();
  });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await page.getByLabel("Amount", { exact: true }).fill("500");
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2026-01-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Tokyo");
  await removeMember(request, trip, alex);

  await page.getByRole("button", { name: "Save expense" }).click();

  await expectRemoved(page, "Record an expense");
  await expect(page.getByRole("button", { name: "Save expense" })).toHaveCount(0);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);

  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByLabel("Destination country")).toBeVisible();
  expect(dialogs).toEqual([]);

  const balances = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(balances.status()).toBe(200);
  expect(await balances.json()).toMatchObject({ balances: { lines: [] } });
});

test("a member removed while editing a split is told, and the split is unchanged", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  const expenseId = await spend(request, trip, "JPY", null, [part(null, 1000), part(alex, 200)]);
  await seedDevice(page, { joinedTrips: [entry] });
  const readShares = async () => {
    const response = await request.get(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers: asCreator(trip),
    });
    expect(response.status()).toBe(200);
    return ((await response.json()) as { expense: { shares: unknown } }).expense.shares;
  };

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await page.getByRole("button", { name: "Edit expense" }).click();
  // A split that would differ from the stored one if it were saved.
  await page.getByRole("radio", { name: "Even" }).check();
  await removeMember(request, trip, alex);
  const before = await readShares();

  await page.getByRole("button", { name: "Save changes" }).click();

  await expectRemoved(page, "Expense details");
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);
  expect(await readShares()).toEqual(before);
});

test("a member already removed who chooses Leave is told they were removed", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedDevice(page, { joinedTrips: [entry] });

  await page.goto(`/trips/${trip.shareToken}/participants`);
  await expectListedOnce(page, "Alex");
  await removeMember(request, trip, alex);

  await page.getByRole("button", { name: "Leave" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave" }).click();

  await expectRemoved(page, "Participants");
  expect(await storedJoined(page)).toHaveLength(0);
});

test("the creator of a deleted trip is told it is gone and the device forgets the link", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedCreator(page, trip, trip.shareToken);
  await deleteTrip(request, trip);

  await page.goto(`/trips/${trip.shareToken}/participants`);

  await expect(alertWith(page, GONE)).toHaveText(GONE);
  await expect(heading(page, "Participants")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
  expect(await storedJson(page, "sharedTripLink")).toBeNull();
});

test("a creator whose token is refused is never told they were removed", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const link = await seedCreator(page, { ...trip, creatorToken: "wrong" }, trip.shareToken);

  await page.goto(`/trips/${trip.shareToken}/participants`);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(retryButton(page)).toBeVisible();
  await expect(page.getByText(/removed/i)).toHaveCount(0);
  expect(await storedJson(page, "sharedTripLink")).toEqual(link);
});

// T where Alex owes the creator 500, and Alex's device on the balances screen
// with the settle confirmation open.
async function openSettle(page: Page, request: APIRequestContext) {
  const { trip, alex, entry } = await alexTrip(request);
  await spend(request, trip, "JPY", null, [part(null, 500), part(alex, 500)]);
  await seedDevice(page, { joinedTrips: [entry] });

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await page.getByRole("button", { name: "Settle", exact: true }).click();
  await expect(page.getByRole("dialog").getByLabel("Amount to settle")).toHaveValue("500");

  return { trip, alex };
}

const confirmSettle = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: "Settle", exact: true }).click();

test("a member removed while settling is told, and nothing is settled", async ({
  page,
  request,
}) => {
  const { trip, alex } = await openSettle(page, request);
  await removeMember(request, trip, alex);

  await confirmSettle(page);

  await expectRemoved(page, "Balances");
  expect(await storedJoined(page)).toHaveLength(0);

  const balances = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(balances.status()).toBe(200);
  expect(await balances.json()).toMatchObject({
    balances: { lines: [{ fromName: "Alex", amount: 500 }] },
  });
});

test("a member of a trip deleted while settling is told, and the device forgets it", async ({
  page,
  request,
}) => {
  const { trip } = await openSettle(page, request);
  await deleteTrip(request, trip);

  await confirmSettle(page);

  await expect(alertWith(page, GONE)).toHaveText(GONE);
  expect(await storedJoined(page)).toHaveLength(0);
});

const DAMAGED_LIST = "The list of trips saved on this device is damaged";

/** The damaged texts kept beside a list that was started afresh. */
const setAside = (page: Page, key: keyof typeof STORAGE_KEYS) =>
  page.evaluate(
    (prefix) =>
      Object.entries({ ...window.localStorage })
        .filter(([name]) => name.startsWith(prefix))
        .map(([, text]) => text as string),
    `${STORAGE_KEYS[key]}:damaged-`
  );

test("damaged lists of trips do not crash the home page, and their text is left alone", async ({
  page,
}) => {
  const creates = countCreates(page);
  const damaged = { createdTrips: '{"not":"a list"', joinedTrips: '{"not":"a list"}' };
  await page.addInitScript((entries) => {
    if (window.sessionStorage.getItem("seeded") !== null) return;
    window.sessionStorage.setItem("seeded", "1");
    for (const [key, value] of entries) window.localStorage.setItem(key, value);
  }, [
    [STORAGE_KEYS.createdTrips, damaged.createdTrips],
    [STORAGE_KEYS.joinedTrips, damaged.joinedTrips],
  ]);

  await page.goto("/");
  await fillTripSetup(page);
  await page.getByRole("button", { name: "Start tracking" }).click();

  // No trip is made that this device could not keep the token of.
  await expect(alertWith(page, DAMAGED_LIST)).toBeVisible();
  expect(creates).toEqual([]);
  expect(await stored(page, "createdTrips")).toBe(damaged.createdTrips);

  // Only when asked is a new list started, and the damaged text is kept beside it.
  await page.getByRole("button", { name: "Start a new list" }).click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/, { timeout: 30_000 });
  expect(creates).toHaveLength(1);
  expect(await storedJson(page, "createdTrips")).toHaveLength(1);
  expect(await setAside(page, "createdTrips")).toEqual([damaged.createdTrips]);
  expect(await stored(page, "joinedTrips")).toBe(damaged.joinedTrips);
});

test("a friend with a damaged list of joined trips is told before joining", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const damaged = '{"not":"a list"}';
  await page.addInitScript(
    ([key, value]) => {
      if (window.sessionStorage.getItem("seeded") !== null) return;
      window.sessionStorage.setItem("seeded", "1");
      window.localStorage.setItem(key, value);
    },
    [STORAGE_KEYS.joinedTrips, damaged]
  );

  await page.goto(`/join/${trip.shareToken}`);
  await page.getByLabel("Your name").fill("Sam");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(alertWith(page, DAMAGED_LIST)).toBeVisible();
  expect(await participantNames(request, trip)).toEqual([]);
  expect(await stored(page, "joinedTrips")).toBe(damaged);

  // Without a name nobody joins, but the list is started afresh all the same.
  await page.getByLabel("Your name").fill("");
  await page.getByRole("button", { name: "Start a new list" }).click();
  await expect(page.getByLabel("Your name")).toHaveAttribute("aria-invalid", "true");
  expect(await setAside(page, "joinedTrips")).toEqual([damaged]);
  await expect(alertWith(page, DAMAGED_LIST)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start a new list" })).toHaveCount(0);

  await page.getByLabel("Your name").fill("Sam");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  expect(await participantNames(request, trip)).toEqual(["Sam"]);
  expect(await storedJoined(page)).toHaveLength(1);
  expect(await setAside(page, "joinedTrips")).toEqual([damaged]);
});

test("a damaged old link does not trap the home page, and its text is left alone", async ({
  page,
}) => {
  await seedDevice(page, { sharedTripLink: {} });

  await page.goto("/");

  await expect(heading(page, "Set up your trip")).toBeVisible();
  await expect(page).toHaveURL("/");
  expect(await storedJson(page, "sharedTripLink")).toEqual({});
});

test("a trip held under its old link opens, though this device replaced that link", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const sam = await join(request, trip, "Sam");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, sam, "Sam")] });
  // What "Generate new link" left here when this device was also the creator's.
  await page.addInitScript(
    ([from, to]) =>
      window.localStorage.setItem("travel-expense:replaced-links", JSON.stringify({ [from]: to })),
    [trip.shareToken, await newLink(request, trip)]
  );

  await page.goto("/");

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`, { timeout: 30_000 });
  await expect(page.getByText("Joined as Sam.")).toBeVisible({ timeout: 30_000 });
});

test("a damaged entry is passed over and kept beside the good ones", async ({ page, request }) => {
  const trip = await createTrip(request);
  const sam = await join(request, trip, "Sam");
  const entry = joinedEntry(trip, sam, "Sam");
  await seedDevice(page, { joinedTrips: [null, { tripId: 1 }, entry], createdTrips: [null] });

  await page.goto("/");

  await expect(page).toHaveURL(`/trips/${trip.shareToken}`, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Japan" })).toBeVisible({ timeout: 30_000 });
  expect(await storedJson(page, "joinedTrips")).toEqual([null, { tripId: 1 }, entry]);
  expect(await storedJson(page, "createdTrips")).toEqual([null]);
});
