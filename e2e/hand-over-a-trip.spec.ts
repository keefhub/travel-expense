import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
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
  type CreatedSharedTrip,
  type Participant,
  type TripData,
} from "./support/sharedTrips";

const CREATOR = "__creator__";
const OWNER_ONLY = { error: "Only the trip owner can do this.", code: "owner-only" };
const NOT_A_MEMBER = { error: "Not authorized.", code: "not-a-member" };
const OWNER_STAYS = {
  error: "The trip owner cannot leave. Make someone else the owner first.",
  code: "owner-stays",
};
const CREATOR_LEFT = { error: "Not authorized.", code: "creator-left" };
const MEMBERS_CHANGED = {
  error:
    "The people on this trip have changed. Nothing was saved. Check the split and save again.",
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

// The status and body of one call to the trip. A body that is not JSON is kept as
// text, so a missing route shows up in the diff instead of as a parse error.
async function call(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  method: Method,
  path: string,
  headers: Headers,
  data?: unknown
): Promise<{ status: number; body: unknown }> {
  const response = await request.fetch(`/api/trips/${trip.id}${path}`, { method, headers, data });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

/** The body of a read that must answer 200. */
async function read(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  path: "" | "/participants" | "/balances" | "/expenses" | "/invite",
  headers: Headers = asCreator(trip)
): Promise<Record<string, unknown>> {
  const reply = await call(request, trip, "GET", path, headers);
  expect(reply.status, `GET ${path}`).toBe(200);
  return reply.body as Record<string, unknown>;
}

async function regenerate(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Headers
): Promise<string> {
  const reply = await call(request, trip, "POST", "/regenerate", headers);
  expect(reply.status, "regenerate").toBe(200);
  return (reply.body as { shareToken: string }).shareToken;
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

test("E2E-01: every owner power moves to the new owner and leaves the former one", async ({
  request,
}) => {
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

test("E2E-02: nobody but the owner can hand the trip over", async ({ request }) => {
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

test("E2E-03: handing over changes no money and no history", async ({ request }) => {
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

test("E2E-04: a hand-over sent again succeeds, and a bad one changes nothing", async ({
  request,
}) => {
  const handed = await createF(request);
  const toBen = () =>
    call(request, handed.trip, "PUT", "/owner", asCreator(handed.trip), {
      ownerId: handed.ben.participantId,
    });
  for (const reply of [await toBen(), await toBen()]) {
    expect(reply.status).toBe(200);
    expect(reply.body).toMatchObject({ ownerId: handed.ben.participantId });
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

test("E2E-05 [guard]: a trip never handed over replies with no owner and no departed creator", async ({
  request,
}) => {
  const { trip } = await createF(request);

  for (const path of ["", "/participants", "/balances"] as const) {
    const body = await read(request, trip, path);
    expect(body, `GET ${path}`).not.toHaveProperty("ownerId");
    expect(body, `GET ${path}`).not.toHaveProperty("creatorLeft");
  }
});

test("E2E-06: the new owner cannot leave, and every member reads the current invite", async ({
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

test("E2E-07: the new owner settles another pair's balance and the former owner cannot", async ({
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

test("E2E-20: the former owner saving from an open edit screen is refused", async ({
  page,
  request,
}) => {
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

test("E2E-08: the former owner who leaves is shut out and their records keep their name", async ({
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
  expect(again).toEqual({ status: 404, body: { error: "Participant not found." } });
});

test("E2E-09: the removed founder's device is told so and forgets only that trip", async ({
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

test("E2E-10: a founder who left is offered nowhere and keeps their payment and share", async ({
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

test("E2E-11: the founder who still owns the trip cannot leave or be removed", async ({
  request,
}) => {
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
