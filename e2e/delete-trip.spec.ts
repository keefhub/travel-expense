// Deleting a trip: who can, what is asked first, and what every device is told.
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  CREATOR,
  reply,
  J,
  STORAGE_KEYS,
  addExpense,
  asCreator,
  asMember,
  button,
  createTrip,
  createdEntry,
  handOver,
  join,
  joinedEntry,
  linkOf,
  removeMember,
  seedDevice,
  storedJoined,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const SGD_BY_ANA: TripData & { creatorName: string } = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
  creatorName: "Ana",
};

/** A person and an amount; no member means the creator. */
type Entry = [Participant | null, number];

const entries = (list: Entry[]) =>
  list.map(([member, amount]) => ({ participantId: member?.participantId ?? null, amount }));

async function spend(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  amount: number,
  currency: string,
  payers: Entry[],
  shares: Entry[]
): Promise<void> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount,
      currency,
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Bugis",
      payers: entries(payers),
      shares: entries(shares),
    },
  });
  expect(response.status()).toBe(201);
}

async function saveRate(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  currency: string,
  rate: number
): Promise<void> {
  const response = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency, rate },
  });
  expect(response.status()).toBe(200);
}

/** A payment to the creator, recorded by the creator. Returns its id. */
async function pay(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  from: Participant,
  amount: number
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: { fromId: from.participantId, toId: null, amount },
  });
  expect(response.status()).toBe(200);
  const { settlements } = (await response.json()) as {
    settlements: { id: string; amount: number; undoneAt?: string }[];
  };
  const recorded = settlements.find((s) => s.amount === amount && s.undoneAt === undefined);
  expect(recorded, `payment of ${amount}`).toBeDefined();
  return recorded!.id;
}

async function undo(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  settlementId: string
): Promise<void> {
  const response = await request.post(`/api/trips/${trip.id}/settlements/${settlementId}/undo`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
}

const readUnsettled = async (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string> = asCreator(trip)
) => reply(await request.get(`/api/trips/${trip.id}/unsettled`, { headers }));

const deleteTrip = async (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string>
) => reply(await request.delete(`/api/trips/${trip.id}`, { headers }));

/** A line from a member to someone; no member means Ana, the creator. */
const line = (
  from: [Participant | null, string],
  to: [Participant | null, string],
  amount: number
) => ({
  fromId: from[0]?.participantId ?? CREATOR,
  fromName: from[1],
  toId: to[0]?.participantId ?? CREATOR,
  toName: to[1],
  amount,
});

test("deleting a trip leaves no row of it and no other trip changed", async ({ request }) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await spend(
    request,
    trip,
    60,
    "SGD",
    [
      [null, 40],
      [ben, 20],
    ],
    [
      [ben, 30],
      [chen, 30],
    ]
  );
  await spend(request, trip, 1000, "JPY", [[null, 1000]], [[ben, 1000]]);
  await saveRate(request, trip, "JPY", 0.009);
  await pay(request, trip, chen, 5);
  await undo(request, trip, await pay(request, trip, chen, 4));
  await removeMember(request, trip, chen);

  const other = await createTrip(request);
  await addExpense(request, other);

  const database = await localDatabase();
  try {
    const where = { tripId: trip.id };
    const expenseIds = (await database.expense.findMany({ where, select: { id: true } })).map(
      (expense) => expense.id
    );
    const rows = async () => {
      const ofExpenses = { expenseId: { in: expenseIds } };
      return {
        participants: await database.participant.count({ where }),
        formerMembers: await database.formerMember.count({ where }),
        expenses: await database.expense.count({ where }),
        exchangeRates: await database.exchangeRate.count({ where }),
        settlements: await database.settlement.count({ where }),
        shares: await database.expenseShare.count({ where: ofExpenses }),
        payers: await database.expensePayer.count({ where: ofExpenses }),
      };
    };
    const otherExpenses = () =>
      database.expense.findMany({
        where: { tripId: other.id },
        include: { shares: true, payers: true },
      });

    const before = await rows();
    for (const [table, count] of Object.entries(before)) {
      expect(count, `${table} before the delete`).toBeGreaterThan(0);
    }
    const otherBefore = await otherExpenses();
    expect(otherBefore).toHaveLength(1);

    expect((await deleteTrip(request, trip, asCreator(trip))).status).toBe(200);

    expect(await rows()).toEqual({
      participants: 0,
      formerMembers: 0,
      expenses: 0,
      exchangeRates: 0,
      settlements: 0,
      shares: 0,
      payers: 0,
    });
    expect(await reply(await request.get(`/api/join/${trip.shareToken}`))).toMatchObject({
      status: 404,
      body: { code: "link-invalid" },
    });
    expect(await otherExpenses()).toEqual(otherBefore);
  } finally {
    await database.$disconnect();
  }
});

test("the warning groups what is unsettled by trip currency and missing rate", async ({
  request,
}) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await spend(request, trip, 30, "SGD", [[null, 30]], [[ben, 30]]);
  await spend(request, trip, 10, "USD", [[null, 10]], [[chen, 10]]);
  await saveRate(request, trip, "USD", 1.5);
  await pay(request, trip, chen, 2.5);
  await spend(request, trip, 1000, "JPY", [[ben, 1000]], [[null, 1000]]);
  await spend(request, trip, 5000, "KRW", [[chen, 5000]], [[null, 5000]]);

  const ana: [null, string] = [null, "Ana"];
  expect(await readUnsettled(request, trip)).toEqual({
    status: 200,
    body: {
      missingCurrencies: ["JPY", "KRW"],
      totals: [
        {
          currency: "SGD",
          lines: [line([ben, "Ben"], ana, 30), line([chen, "Chen"], ana, 12.5)],
        },
        { currency: "JPY", lines: [line(ana, [ben, "Ben"], 1000)] },
        { currency: "KRW", lines: [line(ana, [chen, "Chen"], 5000)] },
      ],
    },
  });
});

test("the warning names balances after payments, an undo and a removal", async ({ request }) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  await spend(request, trip, 20, "SGD", [[null, 20]], [[ben, 20]]);
  const payment = await pay(request, trip, ben, 20);

  expect(await readUnsettled(request, trip)).toEqual({
    status: 200,
    body: { missingCurrencies: [], totals: [] },
  });

  const owed = {
    status: 200,
    body: {
      missingCurrencies: [],
      totals: [{ currency: "SGD", lines: [line([ben, "Ben"], [null, "Ana"], 20)] }],
    },
  };
  await undo(request, trip, payment);
  expect(await readUnsettled(request, trip), "after the undo").toEqual(owed);
  await removeMember(request, trip, ben);
  expect(await readUnsettled(request, trip), "after the removal").toEqual(owed);
});

test("someone who is not the owner can neither read what is unsettled nor delete", async ({
  request,
}) => {
  const trip = await createTrip(request, J);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  const other = await createTrip(request);

  const both = async (headers: Record<string, string>) => ({
    delete: await deleteTrip(request, trip, headers),
    unsettled: await readUnsettled(request, trip, headers),
  });
  const refused = (code: string, error: string) => {
    const answer = { status: 403, body: { error, code } };
    return { delete: answer, unsettled: answer };
  };
  const notAMember = refused("not-a-member", "Not authorized.");
  const ownerOnly = refused("owner-only", "Only the trip owner can do this.");

  const noToken = await both({});
  const otherCreator = await both(asCreator(other));
  const member = await both(asMember(chen));
  await handOver(request, trip, ben);
  const formerOwner = await both(asCreator(trip));

  const replies = { noToken, otherCreator, member, formerOwner };
  expect(replies).toEqual({
    noToken: notAMember,
    otherCreator: notAMember,
    member: ownerOnly,
    formerOwner: ownerOnly,
  });
  expect(JSON.stringify(replies)).not.toContain("Japan");
  const stays = await request.get(`/api/trips/${trip.id}`, { headers: asMember(ben) });
  expect(stays.status()).toBe(200);

  expect(await deleteTrip(request, trip, asMember(ben))).toEqual({
    status: 200,
    body: { ok: true },
  });
  expect(await readUnsettled(request, trip, asMember(ben))).toEqual({
    status: 404,
    body: { error: "Trip not found.", code: "trip-gone" },
  });
});

// A new browser holding these entries, opened on the trip's page.
async function openDevice(
  browser: Browser,
  trip: CreatedSharedTrip,
  data: Parameters<typeof seedDevice>[1]
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await seedDevice(page, data);
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "This trip is no longer available."
  );
  return page;
}

const storedValue = (page: Page, key: keyof typeof STORAGE_KEYS): Promise<unknown> =>
  page.evaluate(
    (name) => JSON.parse(window.localStorage.getItem(name) ?? "null") as unknown,
    STORAGE_KEYS[key]
  );

test("a device told that the trip is gone forgets every access to it", async ({
  browser,
  request,
}) => {
  const founded: TripData & { creatorName: string } = { ...J, creatorName: "Ben" };
  const trip = await createTrip(request, founded);
  const ana = await join(request, trip, "Ana");
  const chen = await join(request, trip, "Chen");
  await handOver(request, trip, ana);
  const other = await createTrip(request);
  const chenOther = await join(request, other, "Chen");
  expect((await deleteTrip(request, trip, asMember(ana))).status).toBe(200);

  const ben = await openDevice(browser, trip, {
    createdTrips: [createdEntry(trip), createdEntry(other)],
    sharedTripLink: linkOf(trip),
  });
  expect(await storedValue(ben, "createdTrips"), "Ben's created trips").toEqual([
    createdEntry(other),
  ]);
  expect(await storedValue(ben, "sharedTripLink"), "Ben's old link").toBeNull();

  const member = await openDevice(browser, trip, {
    joinedTrips: [joinedEntry(trip, chen, "Chen"), joinedEntry(other, chenOther, "Chen")],
  });
  expect(await storedValue(member, "joinedTrips"), "Chen's joined trips").toEqual([
    joinedEntry(other, chenOther, "Chen"),
  ]);

  const third = await openDevice(browser, trip, {
    createdTrips: [createdEntry(trip)],
    sharedTripLink: linkOf(other),
  });
  expect(await storedValue(third, "sharedTripLink"), "the third device's old link").toEqual(
    linkOf(other)
  );
  expect(await storedValue(third, "createdTrips"), "the third device's created trips").toEqual([]);
});

// The trip's page on the given device, once it has loaded.
async function openTripPage(
  page: Page,
  trip: CreatedSharedTrip,
  data: Parameters<typeof seedDevice>[1]
): Promise<void> {
  await seedDevice(page, data);
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByRole("link", { name: "Add expense" })).toBeVisible({ timeout: 30_000 });
}

const warning = (page: Page) => page.getByRole("dialog", { name: "Delete this trip?" });

const confirmDelete = (page: Page) =>
  warning(page).getByRole("button", { name: "Delete trip", exact: true });

const cancel = (page: Page) => warning(page).getByRole("button", { name: "Cancel", exact: true });

/** Presses the page's "Delete trip" button. */
async function openWarning(page: Page): Promise<void> {
  await button(page, "Delete trip").click();
  await expect(warning(page)).toBeVisible();
}

/** Opens the warning and waits until the balances have been read. */
async function openReadWarning(page: Page): Promise<void> {
  await openWarning(page);
  await expect(confirmDelete(page)).toBeEnabled();
}

const PERMANENT =
  "Deleting is permanent. The trip, its expenses and its balances are removed for everyone, and nobody can get them back.";

const UNREACHABLE = "Could not reach the server. Check your connection and try again.";

const pathOf = (page: Page) => new URL(page.url()).pathname;

// An SGD trip where Ana paid 42.50: Ben owes 30.00 of it and Chen 12.50.
async function unsettledTrip(request: APIRequestContext) {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await spend(
    request,
    trip,
    42.5,
    "SGD",
    [[null, 42.5]],
    [
      [ben, 30],
      [chen, 12.5],
    ]
  );
  return { trip, ben, chen };
}

const UNSETTLED_LINES = ["Ben owes Ana SGD 30.00", "Chen owes Ana SGD 12.50"];

const J_BY_ANA: TripData & { creatorName: string } = { ...J, creatorName: "Ana" };

const J_BY_BEN: TripData & { creatorName: string } = { ...J, creatorName: "Ben" };

test("the owner deletes a trip and lands on the device's other trip", async ({ page, request }) => {
  const trip = await createTrip(request, J_BY_BEN);
  await join(request, trip, "Chen");
  const ana = await join(request, trip, "Ana");
  await addExpense(request, trip);
  await handOver(request, trip, ana);
  const other = await createTrip(request);
  const anaOther = await join(request, other, "Ana");
  await openTripPage(page, trip, {
    joinedTrips: [joinedEntry(trip, ana, "Ana"), joinedEntry(other, anaOther, "Ana")],
  });

  await openReadWarning(page);
  await expect(warning(page)).toContainText(PERMANENT);
  await expect(warning(page)).not.toContainText("Still unsettled:");
  await expect(warning(page)).not.toContainText("Balances are incomplete");
  await confirmDelete(page).click();

  await expect.poll(() => pathOf(page)).toBe(`/trips/${other.shareToken}`);
  expect(await storedJoined(page)).toEqual([joinedEntry(other, anaOther, "Ana")]);
  expect(
    await reply(await request.get(`/api/trips/${trip.id}`, { headers: asMember(ana) }))
  ).toMatchObject({ status: 404, body: { code: "trip-gone" } });
});

test("the warning names the balances still unsettled", async ({ page, request }) => {
  const { trip } = await unsettledTrip(request);
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip, SGD_BY_ANA)] });

  await openReadWarning(page);
  await expect(warning(page)).toContainText("Still unsettled:");
  await expect(warning(page).getByRole("listitem")).toHaveText(UNSETTLED_LINES);
  await expect(confirmDelete(page)).toBeEnabled();
  await expect(cancel(page)).toBeEnabled();
  await expect(cancel(page)).toBeFocused();
});

test("the warning still names what it can when a rate is missing", async ({ page, request }) => {
  const trip = await createTrip(request, SGD_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  await spend(request, trip, 30, "SGD", [[null, 30]], [[ben, 30]]);
  await spend(request, trip, 1500, "JPY", [[null, 1500]], [[chen, 1500]]);
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip, SGD_BY_ANA)] });

  await openReadWarning(page);
  await expect(warning(page)).toContainText("Balances are incomplete. Missing a rate for JPY.");
  await expect(warning(page).getByRole("listitem")).toHaveText([
    "Ben owes Ana SGD 30.00",
    "Chen owes Ana JPY 1500",
  ]);
  await expect(warning(page)).not.toContainText("SGD 1500");
  await expect(confirmDelete(page)).toBeEnabled();
  await expect(cancel(page)).toBeEnabled();
});

test("the owner cancels at the warning and nothing is deleted", async ({ page, request }) => {
  const { trip, ben } = await unsettledTrip(request);
  const created = [createdEntry(trip, SGD_BY_ANA)];
  await openTripPage(page, trip, { createdTrips: created });

  await openReadWarning(page);
  await expect(warning(page).getByRole("listitem")).toHaveText(UNSETTLED_LINES);
  await cancel(page).click();
  await expect(warning(page)).toHaveCount(0);

  await spend(request, trip, 5, "SGD", [[null, 5]], [[ben, 5]]);
  await openReadWarning(page);
  await expect(warning(page).getByRole("listitem")).toHaveText([
    "Ben owes Ana SGD 35.00",
    "Chen owes Ana SGD 12.50",
  ]);
  await page.keyboard.press("Escape");
  await expect(warning(page)).toHaveCount(0);

  expect(await storedValue(page, "createdTrips")).toEqual(created);
  const database = await localDatabase();
  try {
    expect(await database.expense.count({ where: { tripId: trip.id } })).toBe(2);
  } finally {
    await database.$disconnect();
  }
  const membership = await request.get(`/api/join/membership/${trip.id}`, {
    headers: asMember(ben),
  });
  expect(membership.status()).toBe(200);
});

test("someone who is not the owner is not offered to delete the trip", async ({
  browser,
  request,
}) => {
  const trip = await createTrip(request, J_BY_BEN);
  const ana = await join(request, trip, "Ana");
  const chen = await join(request, trip, "Chen");
  await handOver(request, trip, ana);

  const device = async (data: Parameters<typeof seedDevice>[1]) => {
    const page = await (await browser.newContext()).newPage();
    await openTripPage(page, trip, data);
    return page;
  };
  const anaPage = await device({ joinedTrips: [joinedEntry(trip, ana, "Ana")] });
  await expect(button(anaPage, "Delete trip")).toHaveCount(1);
  const chenPage = await device({ joinedTrips: [joinedEntry(trip, chen, "Chen")] });
  await expect(button(chenPage, "Delete trip")).toHaveCount(0);
  const benPage = await device({ createdTrips: [createdEntry(trip)] });
  await expect(button(benPage, "Delete trip")).toHaveCount(0);
});

test("someone who is no longer the owner is refused at the confirmation", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, J_BY_ANA);
  const ben = await join(request, trip, "Ben");
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip)] });
  await openReadWarning(page);

  await handOver(request, trip, ben);
  await confirmDelete(page).click();

  await expect(warning(page)).toContainText("Only the trip owner can do this.");
  expect(await storedValue(page, "createdTrips")).toEqual([createdEntry(trip)]);
  const stays = await request.get(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(stays.status()).toBe(200);

  await cancel(page).click();
  await expect(warning(page)).toHaveCount(0);
  await expect(button(page, "Delete trip")).toHaveCount(0);
});

test("a refused delete is still acted on when the next try gets no reply", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, J_BY_ANA);
  const ben = await join(request, trip, "Ben");
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip)] });
  await openReadWarning(page);
  await handOver(request, trip, ben);
  await confirmDelete(page).click();
  await expect(warning(page)).toContainText("Only the trip owner can do this.");

  await page.route(`**/api/trips/${trip.id}`, (route) =>
    route.request().method() === "DELETE" ? route.abort() : route.fallback()
  );
  await confirmDelete(page).click();
  await expect(warning(page)).toContainText(UNREACHABLE);
  await cancel(page).click();

  await expect(button(page, "Delete trip")).toHaveCount(0);
});

test("the server cannot be reached, and the owner tries again", async ({ page, request }) => {
  const trip = await createTrip(request, J_BY_ANA);
  let mode: "abort" | "error" | "pass" = "abort";
  await page.route(`**/api/trips/${trip.id}`, (route) => {
    if (route.request().method() !== "DELETE" || mode === "pass") return route.fallback();
    if (mode === "abort") return route.abort();
    return route.fulfill({ status: 500, json: { error: "Boom." } });
  });
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip)] });
  await openReadWarning(page);

  const failed = async () => {
    await expect(warning(page)).toContainText(UNREACHABLE);
    await expect(confirmDelete(page)).toBeEnabled();
    expect(await storedValue(page, "createdTrips")).toEqual([createdEntry(trip)]);
  };
  await confirmDelete(page).click();
  await failed();

  mode = "error";
  const serverError = page.waitForResponse(
    (response) => response.request().method() === "DELETE" && response.status() === 500
  );
  await confirmDelete(page).click();
  await serverError;
  await failed();

  mode = "pass";
  await confirmDelete(page).click();
  await expect.poll(() => pathOf(page)).toBe("/");
  expect(await storedValue(page, "createdTrips")).toEqual([]);
});

test("the owner confirms again after the reply to a delete was lost", async ({ page, request }) => {
  const trip = await createTrip(request, J_BY_ANA);
  const other = await createTrip(request);
  const solo = {
    destinationCountry: "France",
    currency: "EUR",
    startDate: "2026-05-01",
    endDate: "2026-05-03",
  };
  let lose = true;
  await page.route(`**/api/trips/${trip.id}`, async (route) => {
    if (route.request().method() !== "DELETE" || !lose) return route.fallback();
    lose = false;
    await route.fetch();
    await route.abort();
  });
  await openTripPage(page, trip, {
    trip: solo,
    createdTrips: [createdEntry(trip), createdEntry(other)],
    sharedTripLink: linkOf(trip),
  });
  await openReadWarning(page);

  await confirmDelete(page).click();
  await expect(warning(page)).toContainText(UNREACHABLE);
  await confirmDelete(page).click();

  const alerts = page.getByRole("main").getByRole("alert");
  await expect(alerts).toContainText("This trip is no longer available.");
  await expect(alerts).toHaveCount(1);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await storedValue(page, "createdTrips")).toEqual([createdEntry(other)]);
  expect(await storedValue(page, "sharedTripLink")).toBeNull();
  expect(await storedValue(page, "trip")).toEqual(solo);
});

test("the warning names the balances only once they have been read", async ({ page, request }) => {
  const { trip } = await unsettledTrip(request);
  let blocked = true;
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/trips/${trip.id}/unsettled`, async (route) => {
    if (!blocked) return route.fallback();
    await released;
    await route.abort();
  });
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip, SGD_BY_ANA)] });

  await openWarning(page);
  await expect(warning(page)).toContainText("Checking the balances...");
  await expect(confirmDelete(page)).toBeDisabled();

  release();
  await expect(warning(page)).toContainText(`The balances could not be loaded. ${UNREACHABLE}`);
  await expect(confirmDelete(page)).toBeDisabled();

  blocked = false;
  await warning(page).getByRole("button", { name: "Try again" }).click();
  await expect(warning(page).getByRole("listitem")).toHaveText(UNSETTLED_LINES);
  await expect(confirmDelete(page)).toBeEnabled();
});

test("a long warning scrolls and keeps both buttons on a phone screen", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const trip = await createTrip(request, SGD_BY_ANA);
  const shares: Entry[] = [];
  for (let index = 1; index <= 20; index += 1) {
    shares.push([await join(request, trip, `Member ${index}`), 1]);
  }
  await spend(request, trip, 20, "SGD", [[null, 20]], shares);
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip, SGD_BY_ANA)] });

  await openReadWarning(page);
  await expect(warning(page).getByRole("listitem")).toHaveCount(20);
  const box = warning(page).getByRole("alert").filter({ hasText: PERMANENT });
  expect(await box.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0);
  await expect(confirmDelete(page)).toBeInViewport({ ratio: 1 });
  await expect(cancel(page)).toBeInViewport({ ratio: 1 });
  const overflow = await warning(page).evaluate((node) =>
    Math.max(
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
      node.scrollWidth - node.clientWidth
    )
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the owner deletes a trip with one request however often it is pressed", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, J_BY_ANA);
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const deletes: string[] = [];
  await page.route(`**/api/trips/${trip.id}`, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    deletes.push(route.request().url());
    await released;
    await route.fallback();
  });
  await openTripPage(page, trip, { createdTrips: [createdEntry(trip)] });
  await openReadWarning(page);

  await confirmDelete(page).dblclick();
  await expect(warning(page).getByRole("button", { name: "Working..." })).toBeDisabled();
  await expect(cancel(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(warning(page)).toBeVisible();
  expect(deletes).toHaveLength(1);

  release();
  await expect.poll(() => pathOf(page)).toBe("/");
  expect(deletes).toHaveLength(1);
});
