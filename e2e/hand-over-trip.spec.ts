// The owner of a trip: handing it over, and what the former owner keeps.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  CREATOR,
  alertWith,
  reply,
  J,
  STORAGE_KEYS,
  asCreator,
  asMember,
  button,
  createTrip,
  createdEntry,
  handOver,
  join,
  joinedEntry,
  linkOf,
  openEditor,
  removeMember,
  saveChanges,
  seedDevice,
  storedJoined,
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const OWNER_ONLY = { error: "Only the trip owner can do this.", code: "owner-only" };

const NOT_A_MEMBER = { error: "Not authorized.", code: "not-a-member" };

const OWNER_STAYS = {
  error: "The trip owner cannot leave. Make someone else the owner first.",
  code: "owner-stays",
};

const CREATOR_LEFT = { error: "Not authorized.", code: "creator-left" };

const MEMBERS_CHANGED = {
  error: "The people on this trip have changed. Nothing was saved. Check the split and save again.",
  code: "members-changed",
};

const NEW_OWNER_LEFT = {
  error: "The people on this trip have changed. Nothing was saved.",
  code: "new-owner-left",
};

type Headers = Record<string, string>;

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

// F: a trip Ana created, joined by Ben then Chloe.
interface Trip {
  trip: CreatedSharedTrip;
  ben: Participant;
  chloe: Participant;
}

const J_BY_ANA: TripData & { creatorName: string } = { ...J, creatorName: "Ana" };

async function createF(request: APIRequestContext): Promise<Trip> {
  const trip = await createTrip(request, J_BY_ANA);
  const ben = await join(request, trip, "Ben");
  const chloe = await join(request, trip, "Chloe");
  return { trip, ben, chloe };
}

/** One call to the trip: its status and body. */
async function call(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  method: Method,
  path: string,
  headers: Headers,
  data?: unknown
): Promise<{ status: number; body: unknown }> {
  // The dev server closes a connection left idle for 5 seconds. A read that meets the closing
  // socket is sent again; a write never is, and every answer is reported as it came.
  const maxRetries = method === "GET" ? 1 : 0;
  return reply(
    await request.fetch(`/api/trips/${trip.id}${path}`, { method, headers, data, maxRetries })
  );
}

/** The body of a read that must answer 200. */
async function read(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  path: "" | "/participants" | "/balances" | "/expenses" | "/invite",
  headers: Headers = asCreator(trip)
): Promise<Record<string, unknown>> {
  const answer = await call(request, trip, "GET", path, headers);
  expect(answer.status, `GET ${path}`).toBe(200);
  return answer.body as Record<string, unknown>;
}

async function regenerate(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Headers
): Promise<string> {
  const answer = await call(request, trip, "POST", "/regenerate", headers);
  expect(answer.status, "regenerate").toBe(200);
  return (answer.body as { shareToken: string }).shareToken;
}

const changeTo = (endDate: string) => ({
  destinationCountry: J.destinationCountry,
  startDate: J.startDate,
  endDate,
  budget: J.budget,
  fromCurrency: J.currency,
});

/** An expense of 300 JPY that Chloe paid and Dana owes. */
async function chloePaidForDana(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  chloe: Participant,
  dana: Participant
): Promise<void> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 300,
      currency: "JPY",
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: chloe.participantId,
      shares: [{ participantId: dana.participantId, amount: 300 }],
    },
  });
  expect(response.status()).toBe(201);
}

test("every owner power moves to the new owner and leaves the former one", async ({ request }) => {
  const { trip, ben, chloe } = await createF(request);
  const dana = await join(request, trip, "Dana");
  await chloePaidForDana(request, trip, chloe, dana);

  const handed = await call(request, trip, "PUT", "/owner", asCreator(trip), {
    ownerId: ben.participantId,
  });
  expect(handed.status).toBe(200);
  expect(handed.body).toMatchObject({ ownerId: ben.participantId });
  for (const path of ["", "/participants", "/balances"] as const) {
    const body = await read(request, trip, path);
    expect(body.ownerId, `ownerId of GET ${path}`).toBe(ben.participantId);
  }

  const patched = await call(request, trip, "PATCH", "", asMember(ben), changeTo("2026-10-11"));
  expect(patched.status).toBe(200);
  expect(patched.body).toMatchObject({ endDate: "2026-10-11" });
  const shareToken = await regenerate(request, trip, asMember(ben));
  const settled = await call(request, trip, "POST", "/settlements", asMember(ben), {
    fromId: dana.participantId,
    toId: chloe.participantId,
    amount: 300,
  });
  expect(settled.status).toBe(200);
  const chloePath = `/participants/${chloe.participantId}`;
  const removed = await call(request, trip, "DELETE", chloePath, asMember(ben));
  expect(removed.status).toBe(200);

  const state = async () => ({
    trip: await read(request, trip, "", asMember(ben)),
    participants: await read(request, trip, "/participants", asMember(ben)),
    balances: await read(request, trip, "/balances", asMember(ben)),
    expenses: await read(request, trip, "/expenses", asMember(ben)),
    invite: await read(request, trip, "/invite", asMember(ben)),
  });
  const before = await state();
  expect(before.invite).toEqual({ shareToken });

  const ana = asCreator(trip);
  const danaPath = `/participants/${dana.participantId}`;
  const refused = {
    patch: await call(request, trip, "PATCH", "", ana, changeTo("2026-10-12")),
    regenerate: await call(request, trip, "POST", "/regenerate", ana),
    removeDana: await call(request, trip, "DELETE", danaPath, ana),
    deleteTrip: await call(request, trip, "DELETE", "", ana),
    takeBack: await call(request, trip, "PUT", "/owner", ana, { ownerId: CREATOR }),
  };
  const ownerOnly = { status: 403, body: OWNER_ONLY };
  expect(refused).toEqual({
    patch: ownerOnly,
    regenerate: ownerOnly,
    removeDana: ownerOnly,
    deleteTrip: ownerOnly,
    takeBack: ownerOnly,
  });
  expect(await state()).toEqual(before);
});

test("nobody but the owner can hand the trip over", async ({ request }) => {
  const { trip, chloe } = await createF(request);
  const other = await createTrip(request);

  const hand = (headers: Headers) =>
    call(request, trip, "PUT", "/owner", headers, { ownerId: chloe.participantId });

  expect({
    byChloe: await hand(asMember(chloe)),
    byNoToken: await hand({}),
    byOtherCreator: await hand(asCreator(other)),
    inviteByNoToken: await call(request, trip, "GET", "/invite", {}),
  }).toEqual({
    byChloe: { status: 403, body: OWNER_ONLY },
    byNoToken: { status: 403, body: NOT_A_MEMBER },
    byOtherCreator: { status: 403, body: NOT_A_MEMBER },
    inviteByNoToken: { status: 403, body: NOT_A_MEMBER },
  });

  const db = await localDatabase();
  try {
    const row = await db.trip.findUniqueOrThrow({ where: { id: trip.id } });
    expect((row as Record<string, unknown>).ownerId).toBeNull();
  } finally {
    await db.$disconnect();
  }
});

test("handing over changes no money and no history", async ({ request }) => {
  const { trip, ben, chloe } = await createF(request);
  const added = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 900,
      currency: "JPY",
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [null, ben.participantId, chloe.participantId].map((participantId) => ({
        participantId,
        amount: 300,
      })),
    },
  });
  expect(added.status()).toBe(201);
  const pay = async (amount: number) => {
    const reply = await call(request, trip, "POST", "/settlements", asMember(ben), {
      fromId: ben.participantId,
      toId: CREATOR,
      amount,
    });
    expect(reply.status).toBe(200);
    return reply.body as { settlements: { id: string; amount: number }[] };
  };
  await pay(100);
  const second = (await pay(50)).settlements.find((entry) => entry.amount === 50);
  const undoPath = `/settlements/${second?.id}/undo`;
  const undone = await call(request, trip, "POST", undoPath, asMember(ben));
  expect(undone.status).toBe(200);

  const state = async () => ({
    expenses: await read(request, trip, "/expenses"),
    balances: await read(request, trip, "/balances"),
    participants: await read(request, trip, "/participants"),
  });
  const before = await state();
  await handOver(request, trip, ben);
  const after = await state();

  expect(after.expenses).toEqual(before.expenses);
  expect(after.balances.balances).toEqual(before.balances.balances);
  expect(after.balances.settlements).toHaveLength(2);
  expect(after.balances.settlements).toEqual(before.balances.settlements);
  expect(after.balances).toEqual({ ...before.balances, ownerId: ben.participantId });
  expect(await read(request, trip, "")).not.toHaveProperty("editedByName");
});

test("a hand-over sent again succeeds, and a bad one changes nothing", async ({ request }) => {
  const handed = await createF(request);
  const toBen = () =>
    call(request, handed.trip, "PUT", "/owner", asCreator(handed.trip), {
      ownerId: handed.ben.participantId,
    });
  for (const answer of [await toBen(), await toBen()]) {
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ ownerId: handed.ben.participantId });
  }

  const fresh = await createF(request);
  await removeMember(request, fresh.trip, fresh.chloe);
  const byAna = (data: object) =>
    call(request, fresh.trip, "PUT", "/owner", asCreator(fresh.trip), data);
  expect(await byAna({ ownerId: fresh.chloe.participantId })).toEqual({
    status: 409,
    body: NEW_OWNER_LEFT,
  });
  expect(await read(request, fresh.trip, "/participants")).not.toHaveProperty("ownerId");
  expect(await byAna({})).toEqual({ status: 400, body: { error: "Invalid owner." } });

  const back = await call(request, handed.trip, "PUT", "/owner", asMember(handed.ben), {
    ownerId: CREATOR,
  });
  expect(back.status).toBe(200);
  expect(back.body).not.toHaveProperty("ownerId");
  expect(await read(request, handed.trip, "")).not.toHaveProperty("ownerId");
});

test("two hand-overs at once leave one owner, and an outsider never becomes one", async ({
  request,
}) => {
  const { trip, ben, chloe } = await createF(request);
  const eve = await join(request, await createTrip(request), "Eve");
  const handTo = (member: Participant) =>
    call(request, trip, "PUT", "/owner", asCreator(trip), { ownerId: member.participantId });

  expect(await handTo(eve)).toEqual({ status: 409, body: NEW_OWNER_LEFT });
  expect(await read(request, trip, "/participants")).not.toHaveProperty("ownerId");

  const [toBen, toChloe] = await Promise.all([handTo(ben), handTo(chloe)]);

  expect([toBen.status, toChloe.status].sort()).toEqual([200, 403]);
  const winner = toBen.status === 200 ? ben : chloe;
  expect(await read(request, trip, "/participants")).toMatchObject({
    ownerId: winner.participantId,
  });
});

test("the new owner cannot leave, and every member reads the current invite", async ({
  request,
}) => {
  const { trip, ben, chloe } = await createF(request);
  await handOver(request, trip, ben);
  const removeBen = (member: Participant) =>
    call(request, trip, "DELETE", `/participants/${ben.participantId}`, asMember(member));

  expect(await removeBen(ben)).toEqual({ status: 409, body: OWNER_STAYS });
  expect(await removeBen(chloe)).toEqual({ status: 403, body: OWNER_ONLY });

  const shareToken = await regenerate(request, trip, asMember(ben));
  expect(shareToken).not.toBe(trip.shareToken);
  expect(await read(request, trip, "/invite", asMember(ben))).toEqual({ shareToken });
  expect(await read(request, trip, "/invite", asMember(chloe))).toEqual({ shareToken });
});

const balancesHeading = (page: Page) =>
  page.getByRole("heading", { name: "Balances", exact: true });

const balanceRows = (page: Page) => balancesHeading(page).locator("..").getByRole("listitem");

async function openBalances(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balanceRows(page)).toContainText("Dana owes Chloe", { timeout: 30_000 });
}

test("the new owner settles another pair's balance and the former owner cannot", async ({
  page,
  request,
  browser,
}) => {
  const { trip, ben, chloe } = await createF(request);
  const dana = await join(request, trip, "Dana");
  await handOver(request, trip, ben);
  await chloePaidForDana(request, trip, chloe, dana);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });

  await openBalances(page, trip);
  const settle = balanceRows(page).getByRole("button", { name: "Settle", exact: true });
  await expect(settle).toBeVisible();

  const context = await browser.newContext();
  try {
    const anaPage = await context.newPage();
    await seedDevice(anaPage, { createdTrips: [createdEntry(trip)] });
    await openBalances(anaPage, trip);
    await expect(button(anaPage, "Settle")).toHaveCount(0);
  } finally {
    await context.close();
  }

  await settle.click();
  await page.getByRole("dialog").getByRole("button", { name: "Settle", exact: true }).click();
  await expect(page.getByText("Everyone is settled up.")).toBeVisible();
});

test("the former owner saving from an open edit screen is refused", async ({ page, request }) => {
  const { trip, ben } = await createF(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}/edit`);
  const endDate = page.getByLabel("End date");
  await expect(endDate).toHaveValue(J.endDate, { timeout: 30_000 });

  await handOver(request, trip, ben);
  await endDate.fill("2026-10-12");
  await button(page, "Save changes").click();

  await expect(
    page.getByRole("alert").filter({
      hasText: "The trip details could not be saved. Only the trip owner can do this.",
    })
  ).toBeVisible();
  expect(await read(request, trip, "", asMember(ben))).toMatchObject({ endDate: J.endDate });
  const created = await page.evaluate(
    (key) => JSON.parse(window.localStorage.getItem(key) ?? "[]") as { tripId: string }[],
    STORAGE_KEYS.createdTrips
  );
  expect(created.map((entry) => entry.tripId)).toContain(trip.id);
});

/** 900 JPY that Ana paid, owed 300 each by Ana, Ben and Chloe. */
const anaPaid900 = ({ ben, chloe }: Trip) => ({
  amount: 900,
  currency: "JPY",
  category: "Food",
  date: "2026-10-02",
  paymentMethod: "Cash",
  location: "Tokyo",
  payerParticipantId: null,
  shares: [null, ben.participantId, chloe.participantId].map((participantId) => ({
    participantId,
    amount: 300,
  })),
});

/** F, handed to Ben, with Ana's 900 JPY expense on it. */
async function createHandedWithExpense(
  request: APIRequestContext
): Promise<Trip & { expenseId: string }> {
  const f = await createF(request);
  await handOver(request, f.trip, f.ben);
  const added = await call(request, f.trip, "POST", "/expenses", asCreator(f.trip), anaPaid900(f));
  expect(added.status).toBe(201);
  return { ...f, expenseId: (added.body as { expense: { id: string } }).expense.id };
}

test("the server shuts out a former owner who leaves, and their records keep their name", async ({
  request,
}) => {
  const handed = await createHandedWithExpense(request);
  const { trip, ben } = handed;
  const before = await read(request, trip, "/balances", asMember(ben));
  const creatorPath = `/participants/${CREATOR}`;

  const left = await call(request, trip, "DELETE", creatorPath, asCreator(trip));
  expect(left.status).toBe(200);

  const refused = { status: 403, body: CREATOR_LEFT };
  expect(await call(request, trip, "GET", "", asCreator(trip))).toEqual(refused);
  expect(
    await call(request, trip, "POST", "/expenses", asCreator(trip), anaPaid900(handed))
  ).toEqual(refused);

  const participants = await read(request, trip, "/participants", asMember(ben));
  expect(participants.creatorLeft).toBe(true);
  const { expenses } = await read(request, trip, "/expenses", asMember(ben));
  expect(expenses).toHaveLength(1);
  expect(expenses).toMatchObject([{ payerName: "Ana" }]);
  const after = await read(request, trip, "/balances", asMember(ben));
  expect(after.balances).toEqual(before.balances);

  const again = await call(request, trip, "DELETE", creatorPath, asMember(ben));
  // Removing someone already gone succeeds, so a lost reply can be sent again.
  expect(again).toEqual({ status: 200, body: { ok: true } });
});

test("the removed founder's device is told so and forgets only that trip", async ({
  page,
  request,
}) => {
  const { trip, ben } = await createF(request);
  await handOver(request, trip, ben);
  const other = await createTrip(request);
  await seedDevice(page, {
    sharedTripLink: linkOf(trip),
    createdTrips: [createdEntry(trip), createdEntry(other)],
  });

  const removed = await call(request, trip, "DELETE", `/participants/${CREATOR}`, asMember(ben));
  expect(removed.status).toBe(200);
  await page.goto(`/trips/${trip.shareToken}`);

  await expect(
    page.getByRole("alert").filter({ hasText: "You have been removed from this trip." })
  ).toBeVisible({ timeout: 30_000 });
  const stored = () =>
    page.evaluate(
      ([linkKey, createdKey]) => ({
        link: window.localStorage.getItem(linkKey),
        created: (
          JSON.parse(window.localStorage.getItem(createdKey) ?? "[]") as { tripId: string }[]
        ).map((entry) => entry.tripId),
      }),
      [STORAGE_KEYS.sharedTripLink, STORAGE_KEYS.createdTrips] as const
    );
  await expect.poll(stored).toEqual({ link: null, created: [other.id] });
});

test("a founder who left is offered nowhere and keeps their payment and share", async ({
  page,
  request,
}) => {
  const { trip, ben, expenseId } = await createHandedWithExpense(request);
  const left = await call(request, trip, "DELETE", `/participants/${CREATOR}`, asCreator(trip));
  expect(left.status).toBe(200);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  const payer = page.getByLabel("Payer");
  await expect(payer.locator("option")).toHaveText(["Ben", "Chloe"], { timeout: 30_000 });
  await expect(page.getByRole("checkbox", { name: "Chloe", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Ana/ })).toHaveCount(0);

  await openEditor(page, trip, expenseId);
  await expect(page.getByLabel("Payer").locator("option:checked")).toHaveText(
    "Ana (left the trip)"
  );
  await page.getByLabel("Location").fill("Kyoto");
  await saveChanges(page);

  await expect(page.getByRole("listitem").filter({ hasText: /^Ana\s*300$/ })).toHaveCount(1);
  const { expenses } = await read(request, trip, "/expenses", asMember(ben));
  expect(expenses).toMatchObject([{ location: "Kyoto", payerName: "Ana", amount: 900 }]);
  const [saved] = expenses as { shares: unknown[] }[];
  expect(saved.shares).toContainEqual({ participantId: null, name: "Ana", amount: 300 });

  const nullShare = await call(request, trip, "POST", "/expenses", asMember(ben), {
    amount: 300,
    currency: "JPY",
    category: "Food",
    date: "2026-10-02",
    paymentMethod: "Cash",
    location: "Tokyo",
    payerParticipantId: ben.participantId,
    shares: [{ participantId: null, amount: 300 }],
  });
  expect(nullShare).toEqual({ status: 409, body: MEMBERS_CHANGED });
});

test("the founder who still owns the trip cannot leave or be removed", async ({ request }) => {
  const { trip, ben } = await createF(request);
  const creatorPath = `/participants/${CREATOR}`;

  expect({
    byAna: await call(request, trip, "DELETE", creatorPath, asCreator(trip)),
    byBen: await call(request, trip, "DELETE", creatorPath, asMember(ben)),
  }).toEqual({
    byAna: { status: 409, body: OWNER_STAYS },
    byBen: { status: 403, body: OWNER_ONLY },
  });
  await read(request, trip, "");
});

// The participants screen.

const participantsScreen = (page: Page) =>
  page.getByRole("heading", { name: "Participants", exact: true }).locator("..");

const rows = (page: Page) => participantsScreen(page).getByRole("listitem");

const rowOf = (page: Page, name: string) =>
  rows(page).filter({ has: page.getByText(name, { exact: true }) });

const ownerMarks = (scope: ReturnType<typeof rows>) => scope.getByText("Owner", { exact: true });

const rowButton = (page: Page, person: string, name: string) =>
  rowOf(page, person).getByRole("button", { name, exact: true });

const dialogButton = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });

const handOverDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Make Ben the owner?", exact: true });

async function openParticipants(page: Page, trip: CreatedSharedTrip, count: number): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/participants`);
  await expect(rows(page)).toHaveCount(count, { timeout: 30_000 });
}

const storedCreatedIds = (page: Page) =>
  page.evaluate(
    (key) =>
      (JSON.parse(window.localStorage.getItem(key) ?? "[]") as { tripId: string }[]).map(
        (entry) => entry.tripId
      ),
    STORAGE_KEYS.createdTrips
  );

const SOLO_TRIP = {
  destinationCountry: "France",
  currency: "EUR",
  startDate: "2026-05-01",
  endDate: "2026-05-03",
};

test("a trip saved on a phone before this change keeps its owner", async ({ page, request }) => {
  const { trip } = await createF(request);
  await seedDevice(page, { trip: SOLO_TRIP, sharedTripLink: linkOf(trip) });
  await openParticipants(page, trip, 3);

  const ana = rowOf(page, "Ana");
  await expect(ana.getByText("Trip creator", { exact: true })).toBeVisible();
  await expect(ownerMarks(ana)).toBeVisible();
  await expect(ownerMarks(rows(page))).toHaveCount(1);
  await expect(rowButton(page, "Ben", "Make owner")).toBeVisible();
  await expect(rowButton(page, "Chloe", "Make owner")).toBeVisible();
  await expect(rowButton(page, "Ana", "Make owner")).toHaveCount(0);
  await expect(button(page, "Leave")).toHaveCount(0);
});

test("the owner hands the trip to a member", async ({ page, request }) => {
  const { trip } = await createF(request);
  await page.setViewportSize({ width: 375, height: 812 });
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  const puts: string[] = [];
  page.on("request", (sent) => {
    if (sent.method() === "PUT") puts.push(sent.url());
  });
  await openParticipants(page, trip, 3);

  await rowButton(page, "Ben", "Make owner").click();
  const dialog = handOverDialog(page);
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText(
      "This happens at once. Only Ben can hand the trip back to you. If Ben has lost access to this trip on their phone, nobody can manage it.",
      { exact: true }
    )
  ).toBeVisible();
  await expect(dialogButton(page, "Make owner")).toBeVisible();
  await expect(dialogButton(page, "Cancel")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(puts).toEqual([]);
  await expect(ownerMarks(rowOf(page, "Ana"))).toBeVisible();
  expect(await read(request, trip, "")).not.toHaveProperty("ownerId");

  await rowButton(page, "Ben", "Make owner").click();
  await dialogButton(page, "Make owner").click();

  await expect(ownerMarks(rowOf(page, "Ben"))).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(ownerMarks(rows(page))).toHaveCount(1);
  await expect(button(page, "Make owner")).toHaveCount(0);
  await expect(button(page, "Remove")).toHaveCount(0);
  await expect(button(page, "Leave")).toHaveCount(1);
  await expect(rowButton(page, "Ana", "Leave")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("only the owner is offered to hand the trip over", async ({ page, request }) => {
  const { trip, chloe } = await createF(request);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, chloe, "Chloe")] });
  await openParticipants(page, trip, 3);

  await expect(ownerMarks(rowOf(page, "Ana"))).toBeVisible();
  await expect(ownerMarks(rows(page))).toHaveCount(1);
  await expect(button(page, "Make owner")).toHaveCount(0);
});

test("the former owner leaves and their records keep their name", async ({
  page,
  request,
  browser,
}) => {
  // Two devices and three screens.
  test.slow();
  const { trip, ben } = await createHandedWithExpense(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openParticipants(page, trip, 3);

  await rowButton(page, "Ana", "Leave").click();
  await dialogButton(page, "Leave").click();
  await expect(page).toHaveURL("/");
  await expect.poll(() => storedCreatedIds(page)).toEqual([]);

  const context = await browser.newContext();
  try {
    const benPage = await context.newPage();
    await seedDevice(benPage, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });
    await openParticipants(benPage, trip, 2);
    await expect(rowOf(benPage, "Ben")).toBeVisible();
    await expect(rowOf(benPage, "Chloe")).toBeVisible();
    await expect(rowOf(benPage, "Ana")).toHaveCount(0);
    // Ben owns the trip, so he has no "Leave" of his own.
    await expect(button(benPage, "Leave")).toHaveCount(0);
    await benPage.goto(`/trips/${trip.shareToken}/expenses`);
    await expect(benPage.getByText("Paid by Ana", { exact: true })).toBeVisible({
      timeout: 30_000,
    });
  } finally {
    await context.close();
  }
});

test("the chosen member leaves before the owner confirms", async ({ page, request }) => {
  // Two trips.
  test.slow();
  const { trip, ben } = await createF(request);
  const lone = await createTrip(request, J_BY_ANA);
  await seedDevice(page, { createdTrips: [createdEntry(trip), createdEntry(lone)] });
  await openParticipants(page, trip, 3);

  await rowButton(page, "Ben", "Make owner").click();
  await expect(handOverDialog(page)).toBeVisible();
  const benPath = `/participants/${ben.participantId}`;
  const left = await call(request, trip, "DELETE", benPath, asMember(ben));
  expect(left.status).toBe(200);
  await dialogButton(page, "Make owner").click();

  await expect(alertWith(page, NEW_OWNER_LEFT.error)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);
  await expect(rowOf(page, "Ben")).toHaveCount(0);
  await expect(rowButton(page, "Chloe", "Remove")).toBeEnabled();

  await openParticipants(page, lone, 1);
  await expect(
    page.getByText("Someone has to join before you can hand the trip over.", { exact: true })
  ).toBeVisible();
  await expect(button(page, "Make owner")).toHaveCount(0);
});

test("the reply to a hand-over is lost", async ({ page, request }) => {
  const { trip } = await createF(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  let lost = 0;
  await page.route(`**/api/trips/${trip.id}/owner`, async (route) => {
    if (route.request().method() !== "PUT" || lost > 0) return route.continue();
    lost += 1;
    await route.fetch();
    await route.abort();
  });
  await openParticipants(page, trip, 3);

  await rowButton(page, "Ben", "Make owner").click();
  await dialogButton(page, "Make owner").click();
  await expect(
    handOverDialog(page).getByRole("alert").filter({
      hasText: "The hand-over could not be confirmed. Check your connection and try again.",
    })
  ).toBeVisible();
  expect(lost).toBe(1);

  await dialogButton(page, "Make owner").click();
  await expect(ownerMarks(rowOf(page, "Ben"))).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(ownerMarks(rows(page))).toHaveCount(1);
  expect(await storedCreatedIds(page)).toEqual([trip.id]);
});

test("the former owner acts from a screen opened before the hand-over", async ({
  page,
  request,
}) => {
  const { trip, ben } = await createF(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openParticipants(page, trip, 3);

  await handOver(request, trip, ben);
  await rowButton(page, "Chloe", "Remove").click();
  await dialogButton(page, "Remove").click();

  await expect(alertWith(page, OWNER_ONLY.error)).toBeVisible();
  await expect(ownerMarks(rowOf(page, "Ben"))).toBeVisible();
  await expect(button(page, "Remove")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(3);
  await expect(rowOf(page, "Chloe")).toBeVisible();
});

test("the new owner removes the founder", async ({ page, request }) => {
  const { trip, ben } = await createF(request);
  await handOver(request, trip, ben);
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });
  await openParticipants(page, trip, 3);

  await rowButton(page, "Ana", "Remove").click();
  await dialogButton(page, "Remove").click();

  await expect(rows(page)).toHaveCount(2);
  await expect(rowOf(page, "Ana")).toHaveCount(0);
  await expect(rowOf(page, "Chloe")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

// The invite, the trip page, the edit screen and Settings.

const inviteLink = (page: Page) => page.getByText(/\/join\//);

const tripLink = (page: Page, name: string) => page.getByRole("link", { name, exact: true });

const joinPath = (shareToken: string) => new RegExp(`/join/${shareToken}$`);

const storedJoinedTokens = async (page: Page) =>
  (await storedJoined(page)).map((entry) => entry.shareToken);

test("the owner's actions follow the new owner and the former owner keeps only the invite", async ({
  page,
  request,
  browser,
}) => {
  // Two devices and several screens.
  test.slow();
  const { trip, ben } = await createF(request);
  const current = await regenerate(request, trip, asCreator(trip));
  await handOver(request, trip, ben);

  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(inviteLink(page)).toHaveText(joinPath(current), { timeout: 30_000 });

  await button(page, "Generate new link").click();
  await expect(inviteLink(page)).not.toHaveText(joinPath(current));
  await expect(inviteLink(page)).toHaveText(/\/join\/[^/]+$/);
  const next = ((await inviteLink(page).textContent()) ?? "").split("/join/")[1];
  await expect(page).toHaveURL(`/trips/${next}`);
  await expect.poll(() => storedJoinedTokens(page)).toEqual([next]);

  await tripLink(page, "Manage participants").click();
  await expect(rows(page)).toHaveCount(3, { timeout: 30_000 });

  await page.goto(`/trips/${next}`);
  await tripLink(page, "Edit trip details").click();
  const endDate = page.getByLabel("End date");
  await expect(endDate).toHaveValue(J.endDate, { timeout: 30_000 });
  await endDate.fill("2026-10-12");
  await button(page, "Save changes").click();
  await expect(page).toHaveURL(`/trips/${next}`);
  expect(await read(request, trip, "", asMember(ben))).toMatchObject({ endDate: "2026-10-12" });

  const context = await browser.newContext();
  try {
    const anaPage = await context.newPage();
    // The solo trip keeps home on `/`: without one, home forwards to the held trip at once.
    await seedDevice(anaPage, {
      trip: SOLO_TRIP,
      createdTrips: [createdEntry({ ...trip, shareToken: current })],
    });
    await anaPage.goto(`/trips/${current}`);
    await expect(tripLink(anaPage, "View participants")).toBeVisible({ timeout: 30_000 });
    await expect(anaPage.getByRole("heading", { name: "Share link", exact: true })).toBeVisible();
    await expect(inviteLink(anaPage)).toHaveText(joinPath(next));
    await expect(button(anaPage, "Copy link")).toBeVisible();
    await expect(button(anaPage, "Generate new link")).toHaveCount(0);
    await expect(tripLink(anaPage, "Edit trip details")).toHaveCount(0);

    await anaPage.goto(`/trips/${current}/edit`);
    await expect(anaPage).toHaveURL("/", { timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("an invite that cannot be loaded shows no link and can be tried again", async ({
  page,
  request,
}) => {
  const { trip } = await createF(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  let blocked = true;
  await page.route(`**/api/trips/${trip.id}/invite`, (route) =>
    blocked ? route.abort() : route.continue()
  );
  await page.goto(`/trips/${trip.shareToken}`);

  await expect(page.getByText("The invite link could not be loaded.", { exact: true })).toBeVisible(
    { timeout: 30_000 }
  );
  await expect(inviteLink(page)).toHaveCount(0);

  blocked = false;
  await button(page, "Try again").click();
  await expect(inviteLink(page)).toHaveText(joinPath(trip.shareToken));
  await expect(button(page, "Copy link")).toBeVisible();
  await expect(button(page, "Generate new link")).toBeVisible();
});

test("a former owner's open trip page drops the owner controls after a refusal", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, J_BY_ANA);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(button(page, "Generate new link")).toBeVisible({ timeout: 20_000 });
  await expect(button(page, "Delete trip")).toBeVisible();

  await handOver(request, trip, ben);
  await button(page, "Generate new link").click();

  await expect(
    page.getByRole("main").getByRole("alert").filter({ hasText: OWNER_ONLY.error })
  ).toBeVisible();
  await expect(button(page, "Generate new link")).toHaveCount(0);
  await expect(button(page, "Delete trip")).toHaveCount(0);
  await expect(button(page, "Copy link")).toBeVisible();
});

test("a former owner's open page drops the owner controls when they come back to it", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  const comeBack = () =>
    page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const deleteButton = page.getByRole("button", { name: "Delete trip" });
  const newLinkButton = page.getByRole("button", { name: "Generate new link" });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(deleteButton).toBeVisible({ timeout: 30_000 });
  await expect(newLinkButton).toBeVisible();

  // Coming back without a connection leaves the page as it was.
  await page.route("**/api/**", (route) => route.abort());
  const failed = page.waitForEvent("requestfailed");
  await comeBack();
  await failed;
  await page.waitForTimeout(500);
  await expect(deleteButton).toBeVisible();
  await page.unroute("**/api/**");

  await handOver(request, trip, ben);
  await comeBack();

  await expect(deleteButton).toHaveCount(0);
  await expect(newLinkButton).toHaveCount(0);
});

test("a former owner's open participants screen drops its owner actions", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}/participants`);
  const actions = page.getByRole("button", { name: /^(Make owner|Remove)$/ });
  await expect(actions).toHaveCount(2, { timeout: 30_000 });

  await handOver(request, trip, ben);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await expect(actions).toHaveCount(0);
});
