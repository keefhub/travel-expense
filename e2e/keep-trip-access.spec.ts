import {
  test,
  expect,
  type APIRequestContext,
  type Page,
  type Route,
} from "@playwright/test";

// T: the shared trip every row starts from.
const TRIP = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

const TRIP_GONE = { status: 404, body: { error: "Trip not found.", code: "trip-gone" } };
const NOT_A_MEMBER = { status: 403, body: { error: "Not authorized.", code: "not-a-member" } };
const CREATOR_ONLY = { status: 403, body: { error: "Not authorized." } };
const LINK_INVALID = {
  status: 404,
  body: { error: "This link isn't valid.", code: "link-invalid" },
};

interface SharedTrip {
  id: string;
  shareToken: string;
  creatorToken: string;
}

interface Participant {
  participantId: string;
  participantToken: string;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function createTrip(request: APIRequestContext): Promise<SharedTrip> {
  const response = await request.post("/api/trips", { data: TRIP });
  expect(response.status()).toBe(201);
  return (await response.json()) as SharedTrip;
}

async function join(
  request: APIRequestContext,
  trip: SharedTrip,
  name: string
): Promise<Participant> {
  const response = await request.post(`/api/join/${trip.shareToken}`, { data: { name } });
  expect(response.status()).toBe(201);
  return (await response.json()) as Participant;
}

const asCreator = (trip: SharedTrip) => ({ "x-creator-token": trip.creatorToken });
const asParticipant = (participant: Participant) => ({
  "x-participant-token": participant.participantToken,
});

// The status and body of one call. A body that is not JSON is kept as text, so
// a missing route shows up in the diff instead of as a parse error.
async function reply(
  request: APIRequestContext,
  method: Method,
  path: string,
  headers: Record<string, string> = {},
  data?: unknown
): Promise<{ status: number; body: unknown }> {
  const response = await request.fetch(path, { method, headers, data });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

// The nine calls a member of a trip can make. Writes send `{}`.
function memberCalls(tripId: string, expenseId: string, participantId: string) {
  const base = `/api/trips/${tripId}`;
  return [
    { name: "participants GET", method: "GET", path: `${base}/participants` },
    { name: "expenses POST", method: "POST", path: `${base}/expenses` },
    { name: "expense GET", method: "GET", path: `${base}/expenses/${expenseId}` },
    { name: "expense PATCH", method: "PATCH", path: `${base}/expenses/${expenseId}` },
    { name: "balances GET", method: "GET", path: `${base}/balances` },
    { name: "exchange-rates PUT", method: "PUT", path: `${base}/exchange-rates` },
    { name: "settlements POST", method: "POST", path: `${base}/settlements` },
    { name: "participant DELETE", method: "DELETE", path: `${base}/participants/${participantId}` },
    { name: "membership GET", method: "GET", path: `/api/join/membership/${tripId}` },
  ] as const;
}

// Makes each call in turn and returns the replies keyed by the call's name.
async function replies(
  request: APIRequestContext,
  calls: ReadonlyArray<{ name: string; method: Method; path: string }>,
  headers: Record<string, string>
): Promise<Record<string, { status: number; body: unknown }>> {
  const result: Record<string, { status: number; body: unknown }> = {};
  for (const call of calls) {
    const data = call.method === "GET" || call.method === "DELETE" ? undefined : {};
    result[call.name] = await reply(request, call.method, call.path, headers, data);
  }
  return result;
}

const creatorOnlyCalls = (tripId: string) =>
  [
    { name: "regenerate POST", method: "POST", path: `/api/trips/${tripId}/regenerate` },
    { name: "trip DELETE", method: "DELETE", path: `/api/trips/${tripId}` },
  ] as const;

const everyCall = (
  calls: ReadonlyArray<{ name: string }>,
  expected: { status: number; body: unknown }
) => Object.fromEntries(calls.map((call) => [call.name, expected]));

test("E2E-01: every call on a deleted trip answers trip-gone", async ({ request }) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const deleted = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(deleted.status()).toBe(200);

  const members = memberCalls(trip.id, "any-expense", alex.participantId);
  const creators = creatorOnlyCalls(trip.id);

  expect({
    ...(await replies(request, members, asParticipant(alex))),
    ...(await replies(request, creators, asCreator(trip))),
  }).toEqual(everyCall([...members, ...creators], TRIP_GONE));
});

test("E2E-02: every call by a removed participant answers not-a-member", async ({ request }) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");

  const created = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 1000,
      currency: "JPY",
      category: "Food",
      date: "2026-01-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [{ participantId: null, amount: 1000 }],
    },
  });
  expect(created.status()).toBe(201);
  const { expense } = (await created.json()) as { expense: { id: string } };

  const removed = await request.delete(
    `/api/trips/${trip.id}/participants/${alex.participantId}`,
    { headers: asCreator(trip) }
  );
  expect(removed.status()).toBe(200);

  const calls = [
    ...memberCalls(trip.id, expense.id, alex.participantId),
    { name: "unknown expense GET", method: "GET", path: `/api/trips/${trip.id}/expenses/nope` },
    ...creatorOnlyCalls(trip.id),
  ] as const;

  expect(await replies(request, calls, asParticipant(alex))).toEqual(
    everyCall(calls, NOT_A_MEMBER)
  );

  const stillThere = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(stillThere.status()).toBe(200);
});

test("E2E-03 [guard]: a participant cannot delete the trip, replace its link or remove another", async ({
  request,
}) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const blair = await join(request, trip, "Blair");

  const calls = [
    ...creatorOnlyCalls(trip.id),
    {
      name: "other participant DELETE",
      method: "DELETE",
      path: `/api/trips/${trip.id}/participants/${blair.participantId}`,
    },
  ] as const;

  expect(await replies(request, calls, asParticipant(alex))).toEqual(
    everyCall(calls, CREATOR_ONLY)
  );

  const listed = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(listed.status()).toBe(200);
  const body = JSON.stringify(await listed.json());
  expect(body).toContain(alex.participantId);
  expect(body).toContain(blair.participantId);
});

test("E2E-04: the membership route answers a participant after a new link, and nobody else", async ({
  request,
}) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const regenerated = await request.post(`/api/trips/${trip.id}/regenerate`, {
    headers: asCreator(trip),
  });
  expect(regenerated.status()).toBe(200);

  const path = `/api/join/membership/${trip.id}`;

  expect(await reply(request, "GET", path, asParticipant(alex))).toEqual({
    status: 200,
    body: { id: trip.id, ...TRIP },
  });
  expect(await reply(request, "GET", path, asCreator(trip))).toEqual(CREATOR_ONLY);
  expect(await reply(request, "GET", path)).toEqual(NOT_A_MEMBER);
});

test("E2E-05: an unknown link answers link-invalid to a look-up and to a join", async ({
  request,
}) => {
  const path = "/api/join/no-such-token";

  expect({
    get: await reply(request, "GET", path),
    post: await reply(request, "POST", path, {}, { name: "Sam" }),
  }).toEqual({ get: LINK_INVALID, post: LINK_INVALID });
});

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const STORAGE_KEYS = {
  trip: "travel-expense:trip",
  sharedTripLink: "travel-expense:shared-trip-link",
  joinedTrips: "travel-expense:joined-trips",
} as const;

const OWN_TRIP = {
  destinationCountry: "France",
  currency: "EUR",
  startDate: "2026-02-01",
  endDate: "2026-02-10",
};

const LINK_INVALID_TEXT = "This link isn't valid or the trip is no longer available.";
const GONE_TEXT = "This trip is no longer available.";
const REMOVED_TEXT = "You have been removed from this trip.";
const NO_REPLY_TEXT =
  "This trip could not be loaded. Could not reach the server. Check your internet connection and try again.";
const SERVER_TEXT = "This trip could not be loaded. The server had a problem. Try again.";

interface StoredJoinedTrip {
  tripId: string;
  shareToken: string;
  participantId: string;
  participantToken: string;
  participantName: string;
  trip: typeof TRIP;
}

// Written once: a reload or a later navigation keeps what the app has stored.
async function seedOnce(page: Page, entries: Record<string, unknown>) {
  await page.addInitScript((data) => {
    if (window.localStorage.getItem("e2e:seeded") !== null) return;
    window.localStorage.setItem("e2e:seeded", "1");
    for (const [key, value] of Object.entries(data)) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }, entries);
}

// T with Alex joined, and the entry Alex's device holds for it.
async function alexTrip(request: APIRequestContext) {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const entry: StoredJoinedTrip = {
    tripId: trip.id,
    shareToken: trip.shareToken,
    participantId: alex.participantId,
    participantToken: alex.participantToken,
    participantName: "Alex",
    trip: TRIP,
  };
  return { trip, alex, entry };
}

async function storedJoined(page: Page): Promise<StoredJoinedTrip[]> {
  return page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "[]") as StoredJoinedTrip[],
    STORAGE_KEYS.joinedTrips
  );
}

async function newLink(request: APIRequestContext, trip: SharedTrip): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/regenerate`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { shareToken: string }).shareToken;
}

async function participantNames(
  request: APIRequestContext,
  trip: SharedTrip
): Promise<string[]> {
  const response = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { participants: { name: string }[] };
  return body.participants.map((participant) => participant.name);
}

// The screen's own alert: the filter leaves out Next.js's route announcer.
const alertWith = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

const retryButton = (page: Page) => page.getByRole("button", { name: "Retry" });

async function switchTo(page: Page, label: string) {
  await page.getByRole("button", { name: "Switch trip" }).click();
  await page.getByRole("dialog").getByRole("link", { name: label }).click();
}

async function expectListedOnce(page: Page, name: string) {
  await expect(page.getByRole("heading", { name: "Participants" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toHaveCount(1);
}

test("E2E-06: a member keeps the trip and every screen after the creator makes a new link", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedOnce(page, {
    [STORAGE_KEYS.trip]: OWN_TRIP,
    [STORAGE_KEYS.joinedTrips]: [
      { ...entry, trip: { ...TRIP, destinationCountry: "Korea" } },
    ],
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
  await expect(page.getByText("JPY 1200.00")).toBeVisible();

  await switchTo(page, "Japan — Joined");
  await page.getByRole("link", { name: "View balances" }).click();
  await expect(page.getByRole("heading", { name: "Balances" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Alex" })).toHaveCount(1);

  const stored = await storedJoined(page);
  expect(stored.map((joined) => joined.participantId)).toEqual([alex.participantId]);
});

test("E2E-07: a member who opens the new link is not added a second time", async ({
  page,
  request,
}) => {
  const { trip, entry } = await alexTrip(request);
  await seedOnce(page, {
    [STORAGE_KEYS.trip]: OWN_TRIP,
    [STORAGE_KEYS.joinedTrips]: [entry],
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
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Japan — Joined" })
  ).toHaveCount(1);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  expect(await storedJoined(page)).toHaveLength(1);

  await page.getByRole("link", { name: "View participants" }).click();
  await expectListedOnce(page, "Alex");
  expect(joinPosts).toEqual([]);
  expect(await participantNames(request, trip)).toEqual(["Alex"]);
});

test("E2E-08 [guard]: an old link admits nobody new", async ({ page, request }) => {
  const trip = await createTrip(request);
  await newLink(request, trip);

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page.getByText(LINK_INVALID_TEXT)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Join" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to home" })).toHaveCount(0);
  expect(await participantNames(request, trip)).toEqual([]);
});

test("E2E-09: a trip is kept when the server fails, and Retry loads it", async ({
  page,
  request,
}) => {
  const { entry } = await alexTrip(request);
  await seedOnce(page, {
    [STORAGE_KEYS.trip]: OWN_TRIP,
    [STORAGE_KEYS.joinedTrips]: [entry],
  });
  let failing = true;
  await page.route("**/api/join/**", (route) =>
    failing ? route.fulfill({ status: 500, json: { error: "x" } }) : route.continue()
  );

  await page.goto(`/trips/${entry.shareToken}`);

  await expect(page.getByRole("heading", { name: "Trip", exact: true })).toBeVisible();
  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);
  await page.getByRole("button", { name: "Switch trip" }).click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Japan — Joined" })
  ).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  failing = false;
  await retryButton(page).click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
});

test("E2E-10: a trip is kept when the server never answers, and the wait ends", async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const { entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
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

test("E2E-11: a trip is kept when the request fails, and Retry loads it", async ({
  page,
  request,
}) => {
  const { entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  let aborting = true;
  await page.route("**/api/join/**", (route) =>
    aborting ? route.abort() : route.continue()
  );

  await page.goto(`/trips/${entry.shareToken}`);

  await expect(alertWith(page, NO_REPLY_TEXT)).toHaveText(NO_REPLY_TEXT);
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  aborting = false;
  await retryButton(page).click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
});

test("E2E-12: a 404 or 403 without a code does not make the device forget the trip", async ({
  page,
  request,
}) => {
  const { entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  let mode: "html404" | "bare403" | "pass" = "html404";
  let bare403Served = 0;
  await page.route("**/api/join/**", (route) => {
    if (mode === "html404") {
      return route.fulfill({
        status: 404,
        contentType: "text/html",
        body: "<!doctype html><h1>Not found</h1>",
      });
    }
    if (mode === "bare403") {
      bare403Served += 1;
      return route.fulfill({ status: 403, json: { error: "Not authorized." } });
    }
    return route.continue();
  });

  await page.goto(`/trips/${entry.shareToken}`);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  expect(await storedJoined(page)).toHaveLength(1);

  mode = "bare403";
  const answered = page.waitForResponse((response) => response.status() === 403);
  await retryButton(page).click();
  await (await answered).finished();
  expect(bare403Served).toBeGreaterThan(0);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  mode = "pass";
  await retryButton(page).click();

  await expect(page.getByText("Joined as Alex.")).toBeVisible();
});

test("E2E-13: a removed member is told, and the device forgets the trip", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedOnce(page, {
    [STORAGE_KEYS.trip]: OWN_TRIP,
    [STORAGE_KEYS.joinedTrips]: [entry],
  });
  const removed = await request.delete(
    `/api/trips/${trip.id}/participants/${alex.participantId}`,
    { headers: asCreator(trip) }
  );
  expect(removed.status()).toBe(200);

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(alertWith(page, REMOVED_TEXT)).toHaveText(REMOVED_TEXT);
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

test("E2E-14: a member of a deleted trip is told, and the device forgets it", async ({
  page,
  request,
}) => {
  const { trip, entry } = await alexTrip(request);
  await seedOnce(page, {
    [STORAGE_KEYS.trip]: OWN_TRIP,
    [STORAGE_KEYS.joinedTrips]: [entry],
  });
  const deleted = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(deleted.status()).toBe(200);

  await page.goto(`/trips/${trip.shareToken}`);

  await expect(alertWith(page, GONE_TEXT)).toHaveText(GONE_TEXT);
  await expect(page.getByText(/Joined as/)).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);

  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch trip" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch trip" })).toHaveCount(0);
});

test("E2E-15: a slow failed read that a newer one overtook changes nothing", async ({
  page,
  request,
}) => {
  const { entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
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

test("E2E-16: a link that cannot be checked is not called invalid, and Retry resolves it", async ({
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

// The creator's device: an own trip and the shared link it holds for T.
async function seedCreator(page: Page, trip: SharedTrip, shareToken: string) {
  const link = { tripId: trip.id, shareToken, creatorToken: trip.creatorToken };
  await seedOnce(page, {
    [STORAGE_KEYS.trip]: TRIP,
    [STORAGE_KEYS.sharedTripLink]: link,
  });
  return link;
}

test("E2E-17: the creator who opens their own link goes home and joins nothing", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  await seedCreator(page, trip, trip.shareToken);
  const joinRequests: string[] = [];
  page.on("request", (sent) => {
    if (sent.url().includes("/api/join/")) joinRequests.push(sent.url());
  });

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  expect(joinRequests).toEqual([]);
  expect(await participantNames(request, trip)).toEqual([]);
});

test("E2E-18 [guard]: the creator's older link is invalid and adds nobody", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const shareToken = await newLink(request, trip);
  const link = await seedCreator(page, trip, shareToken);

  await page.goto(`/join/${trip.shareToken}`);

  await expect(page.getByText(LINK_INVALID_TEXT)).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  expect(await participantNames(request, trip)).toEqual([]);
  const stored = await page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "null") as unknown,
    STORAGE_KEYS.sharedTripLink
  );
  expect(stored).toEqual(link);
});

async function removeFromTrip(
  request: APIRequestContext,
  trip: SharedTrip,
  participant: Participant
) {
  const response = await request.delete(
    `/api/trips/${trip.id}/participants/${participant.participantId}`,
    { headers: asCreator(trip) }
  );
  expect(response.status()).toBe(200);
}

// An expense recorded by the creator, 1200 unless said otherwise. Returns its id.
async function addExpense(
  request: APIRequestContext,
  trip: SharedTrip,
  shares: { participantId: string | null; amount: number }[] = [
    { participantId: null, amount: 1200 },
  ],
  amount = 1200
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount,
      currency: "JPY",
      category: "Food",
      date: "2026-01-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares,
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

async function storedLink(page: Page): Promise<unknown> {
  return page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "null") as unknown,
    STORAGE_KEYS.sharedTripLink
  );
}

// What a removed member's screen shows in place of the trip.
async function expectRemoved(page: Page, title: string) {
  await expect(alertWith(page, REMOVED_TEXT)).toHaveText(REMOVED_TEXT);
  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
}

test("E2E-19: a member removed while adding an expense is told, and nothing is saved", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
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
  await removeFromTrip(request, trip, alex);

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

test("E2E-20: a removed member opening the participants is told, and the device forgets the trip", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  await removeFromTrip(request, trip, alex);

  await page.goto(`/trips/${trip.shareToken}/participants`);

  await expectRemoved(page, "Participants");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
  await expect(page.getByText("Alex")).toHaveCount(0);
  await expect(page.getByText("Trip creator")).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);

  await page.reload();
  await expect(page).toHaveURL("/");
});

test("E2E-21: a removed member is told on the new-expense and expense screens, one trip at a time", async ({
  page,
  request,
}) => {
  const first = await alexTrip(request);
  const second = await alexTrip(request);
  const expenseId = await addExpense(request, second.trip);
  await removeFromTrip(request, first.trip, first.alex);
  await removeFromTrip(request, second.trip, second.alex);
  await seedOnce(page, {
    [STORAGE_KEYS.joinedTrips]: [first.entry, second.entry],
  });

  await page.goto(`/trips/${first.trip.shareToken}/expenses/new`);

  await expectRemoved(page, "Record an expense");
  await expect(page.getByRole("button", { name: "Save expense" })).toHaveCount(0);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveCount(0);
  expect((await storedJoined(page)).map((joined) => joined.tripId)).toEqual([
    second.trip.id,
  ]);

  await page.goto(`/trips/${second.trip.shareToken}/expenses/${expenseId}`);

  await expectRemoved(page, "Expense details");
  await expect(page.getByRole("button", { name: "Edit split" })).toHaveCount(0);
  await expect(page.getByText(/1200/)).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);
});

test("E2E-22: a member removed while editing a split is told, and the split is unchanged", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  const expenseId = await addExpense(request, trip, [
    { participantId: null, amount: 1000 },
    { participantId: alex.participantId, amount: 200 },
  ]);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  const readShares = async () => {
    const response = await request.get(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers: asCreator(trip),
    });
    expect(response.status()).toBe(200);
    return ((await response.json()) as { expense: { shares: unknown } }).expense.shares;
  };

  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await page.getByRole("button", { name: "Edit split" }).click();
  // A split that would differ from the stored one if it were saved.
  await page.getByRole("radio", { name: "Even" }).check();
  await removeFromTrip(request, trip, alex);
  const before = await readShares();

  await page.getByRole("button", { name: "Save split" }).click();

  await expectRemoved(page, "Expense details");
  await expect(page.getByRole("button", { name: "Save split" })).toHaveCount(0);
  expect(await storedJoined(page)).toHaveLength(0);
  expect(await readShares()).toEqual(before);
});

test("E2E-23: a member already removed who chooses Leave is told they were removed", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });

  await page.goto(`/trips/${trip.shareToken}/participants`);
  await expectListedOnce(page, "Alex");
  await removeFromTrip(request, trip, alex);

  await page.getByRole("button", { name: "Leave" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Leave" }).click();

  await expectRemoved(page, "Participants");
  expect(await storedJoined(page)).toHaveLength(0);
});

test("E2E-24: the participants screen keeps the trip when the request fails, and Retry loads it", async ({
  page,
  request,
}) => {
  const { trip, entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  let aborting = true;
  await page.route("**/api/trips/*/participants", (route) =>
    aborting ? route.abort() : route.continue()
  );

  await page.goto(`/trips/${trip.shareToken}/participants`);

  await expect(alertWith(page, NO_REPLY_TEXT)).toHaveText(NO_REPLY_TEXT);
  await expect(heading(page, "Participants")).toBeVisible();
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  aborting = false;
  await retryButton(page).click();

  await expectListedOnce(page, "Alex");
});

test("E2E-25: the new-expense and expense screens keep the trip when the server fails, and Retry loads them", async ({
  page,
  request,
}) => {
  const { trip, entry } = await alexTrip(request);
  const expenseId = await addExpense(request, trip);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  const failure = { status: 500, json: { error: "x" } };
  let failingParticipants = true;
  let failingExpense = false;
  await page.route("**/api/trips/*/participants", (route) =>
    failingParticipants ? route.fulfill(failure) : route.continue()
  );
  await page.route("**/api/trips/*/expenses/*", (route) =>
    failingExpense ? route.fulfill(failure) : route.continue()
  );

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(heading(page, "Record an expense")).toBeVisible();
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  failingParticipants = false;
  await retryButton(page).click();

  await expect(page.getByLabel("Amount", { exact: true })).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  failingExpense = true;
  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(heading(page, "Expense details")).toBeVisible();
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  failingExpense = false;
  await retryButton(page).click();

  await expect(page.getByText("JPY 1200.00")).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);
});

test("E2E-26: the creator of a deleted trip is told it is gone and keeps the link", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const link = await seedCreator(page, trip, trip.shareToken);
  const deleted = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(deleted.status()).toBe(200);

  await page.goto(`/trips/${trip.shareToken}/participants`);

  await expect(alertWith(page, GONE_TEXT)).toHaveText(GONE_TEXT);
  await expect(heading(page, "Participants")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to home" })).toBeVisible();
  expect(await storedLink(page)).toEqual(link);
});

test("E2E-27: a creator whose token is refused is never told they were removed", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const link = await seedCreator(page, { ...trip, creatorToken: "wrong" }, trip.shareToken);

  await page.goto(`/trips/${trip.shareToken}/participants`);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(retryButton(page)).toBeVisible();
  await expect(page.getByText(/removed/i)).toHaveCount(0);
  expect(await storedLink(page)).toEqual(link);
});

test("E2E-28: a removed member opening the balances is told, and the device forgets the trip", async ({
  page,
  request,
}) => {
  const { trip, alex, entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  await removeFromTrip(request, trip, alex);

  await page.goto(`/trips/${trip.shareToken}/balances`);

  await expectRemoved(page, "Balances");
  expect(await storedJoined(page)).toHaveLength(0);
});

test("E2E-29: the balances screen keeps the trip when the server fails, and Retry loads it", async ({
  page,
  request,
}) => {
  const { trip, entry } = await alexTrip(request);
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });
  let failing = true;
  await page.route("**/api/trips/*/balances", (route) =>
    failing ? route.fulfill({ status: 500, json: { error: "x" } }) : route.continue()
  );

  await page.goto(`/trips/${trip.shareToken}/balances`);

  await expect(alertWith(page, SERVER_TEXT)).toHaveText(SERVER_TEXT);
  await expect(retryButton(page)).toBeVisible();
  expect(await storedJoined(page)).toHaveLength(1);

  failing = false;
  await retryButton(page).click();

  await expect(page.getByText("Everyone is settled up.")).toBeVisible();
});

// T where Alex owes the creator 500, and Alex's device on the balances screen
// with the settle confirmation open.
async function openSettle(page: Page, request: APIRequestContext) {
  const { trip, alex, entry } = await alexTrip(request);
  await addExpense(
    request,
    trip,
    [
      { participantId: null, amount: 500 },
      { participantId: alex.participantId, amount: 500 },
    ],
    1000
  );
  await seedOnce(page, { [STORAGE_KEYS.joinedTrips]: [entry] });

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await page.getByRole("button", { name: "Settle", exact: true }).click();
  await expect(page.getByRole("dialog").getByLabel("Amount to settle")).toHaveValue("500.00");

  return { trip, alex };
}

const confirmSettle = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: "Settle", exact: true }).click();

test("E2E-30: a member removed while settling is told, and nothing is settled", async ({
  page,
  request,
}) => {
  const { trip, alex } = await openSettle(page, request);
  await removeFromTrip(request, trip, alex);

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

test("E2E-31: a member of a trip deleted while settling is told, and the device forgets it", async ({
  page,
  request,
}) => {
  const { trip } = await openSettle(page, request);
  const deleted = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(deleted.status()).toBe(200);

  await confirmSettle(page);

  await expect(alertWith(page, GONE_TEXT)).toHaveText(GONE_TEXT);
  expect(await storedJoined(page)).toHaveLength(0);
});
