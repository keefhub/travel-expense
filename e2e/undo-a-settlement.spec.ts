import {
  test,
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  J,
  asCreator,
  asMember,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
} from "./support/sharedTrips";

// S: Singapore, SGD, ten days, unnamed creator.
const S = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
};
const CREATOR = "__creator__";
const NOT_YOURS = {
  error: "Only the two people involved or the trip creator can do this.",
  code: "not-your-settlement",
};
const NOT_FOUND = { error: "Settlement not found." };

type Headers = Record<string, string>;

interface Line {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

// The reply's history entry, as the spec's contract states it. Declared here so the
// specs typecheck before lib/types.ts has it.
interface SharedSettlement {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
  recordedAt: string;
  recordedByName?: string;
  undoneAt?: string;
  undoneByName?: string;
}

interface Balances {
  balances: { lines: Line[]; isComplete: boolean; missingCurrencies: string[] };
  tripCurrency: string;
  settlements: SharedSettlement[];
}

// D: Ana and Ben joined, an expense paid by Ana and owed by Ben.
interface Debt {
  trip: CreatedSharedTrip;
  ana: Participant;
  ben: Participant;
  expenseId: string;
}

function expenseOf(payer: Participant, debtor: Participant, amount: number) {
  return {
    amount,
    currency: S.currency,
    category: "Food",
    date: "2026-10-02",
    paymentMethod: "Cash",
    location: "Singapore",
    payerParticipantId: payer.participantId,
    shares: [{ participantId: debtor.participantId, amount }],
  };
}

async function addDebt(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  payer: Participant,
  debtor: Participant,
  amount: number
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: expenseOf(payer, debtor, amount),
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

async function createDebt(
  request: APIRequestContext,
  amount = 50,
  data: typeof S & { creatorName?: string } = S
): Promise<Debt> {
  const trip = await createTrip(request, data);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const expenseId = await addDebt(request, trip, ana, ben, amount);
  return { trip, ana, ben, expenseId };
}

// The line "Ben owes Ana N", as the balances list it.
const benOwesAna = (debt: Debt, amount: number, benName = "Ben"): Line => ({
  fromId: debt.ben.participantId,
  fromName: benName,
  toId: debt.ana.participantId,
  toName: "Ana",
  amount,
});

function payment(debt: Debt, amount: number, retryKey?: string) {
  return {
    fromId: debt.ben.participantId,
    toId: debt.ana.participantId,
    amount,
    ...(retryKey === undefined ? {} : { retryKey }),
  };
}

function settle(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Headers,
  data: object
) {
  return request.post(`/api/trips/${trip.id}/settlements`, { headers, data });
}

function undo(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  settlementId: string,
  headers: Headers
) {
  return request.post(`/api/trips/${trip.id}/settlements/${settlementId}/undo`, { headers });
}

async function ok(reply: ReturnType<typeof settle>): Promise<Balances> {
  const response = await reply;
  expect(response.status()).toBe(200);
  return (await response.json()) as Balances;
}

function read(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Headers = asCreator(trip)
): Promise<Balances> {
  return ok(request.get(`/api/trips/${trip.id}/balances`, { headers }));
}

/** Ben pays Ana, sent by Ben unless said. */
function pay(
  request: APIRequestContext,
  debt: Debt,
  amount: number,
  headers: Headers = asMember(debt.ben)
): Promise<Balances> {
  return ok(settle(request, debt.trip, headers, payment(debt, amount)));
}

function entry(data: Balances, amount: number): SharedSettlement {
  expect(data.settlements, "the reply lists the settlements").toBeDefined();
  const found = data.settlements.find((s) => s.amount === amount);
  expect(found, `the history entry of amount ${amount}`).toBeDefined();
  return found!;
}

test("E2E-01: one of the two people undoes a payment and the history keeps it", async ({
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  const paid = await pay(request, debt, 5);
  expect(paid.balances.lines).toEqual([benOwesAna(debt, 25)]);

  const undone = await ok(
    undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben))
  );

  expect(undone.balances.lines).toEqual([benOwesAna(debt, 45)]);
  expect(undone.settlements.map((s) => s.amount)).toEqual([5, 20]);
  expect(undone.settlements.map((s) => s.recordedByName)).toEqual(["Ben", "Ben"]);
  expect(entry(undone, 20).undoneByName).toBe("Ben");
  expect(entry(undone, 20).undoneAt).toEqual(expect.any(String));
  expect(entry(undone, 5)).not.toHaveProperty("undoneByName");
  expect(entry(undone, 5)).not.toHaveProperty("undoneAt");
  expect(await read(request, debt.trip, asMember(debt.ana))).toEqual(undone);
});

test("E2E-02: the two people and the trip creator may settle and undo", async ({ request }) => {
  for (const person of ["Ben", "Ana", "Cara"] as const) {
    const debt = await createDebt(request, 30, { ...S, creatorName: "Cara" });
    const headers = {
      Ben: asMember(debt.ben),
      Ana: asMember(debt.ana),
      Cara: asCreator(debt.trip),
    }[person];

    const paid = await pay(request, debt, 30, headers);
    expect(paid.balances.lines, person).toEqual([]);
    expect(entry(paid, 30).recordedByName).toBe(person);

    const undone = await ok(undo(request, debt.trip, entry(paid, 30).id, headers));
    expect(undone.balances.lines, person).toEqual([benOwesAna(debt, 30)]);
    expect(undone.settlements).toHaveLength(1);
    expect(entry(undone, 30).recordedByName).toBe(person);
    expect(entry(undone, 30).undoneByName).toBe(person);
  }
});

test("E2E-03: a third member may read but not settle or undo another pair's payment", async ({
  request,
}) => {
  const debt = await createDebt(request, 30);
  const dev = await join(request, debt.trip, "Dev");
  await pay(request, debt, 10);
  const before = await read(request, debt.trip);

  const seen = await read(request, debt.trip, asMember(dev));
  const ten = entry(seen, 10);

  for (const amount of [5, 500]) {
    const refused = await settle(request, debt.trip, asMember(dev), payment(debt, amount));
    expect(refused.status(), `pays ${amount}`).toBe(403);
    expect(await refused.json()).toEqual(NOT_YOURS);
  }
  const zero = await settle(request, debt.trip, asMember(dev), payment(debt, 0));
  expect(zero.status()).toBe(400);
  expect(await zero.json()).toEqual({ error: "Enter a valid amount greater than zero." });
  const undone = await undo(request, debt.trip, ten.id, asMember(dev));
  expect(undone.status()).toBe(403);
  expect(await undone.json()).toEqual(NOT_YOURS);
  expect(await read(request, debt.trip)).toEqual(before);

  await addDebt(request, debt.trip, debt.ana, dev, 8);
  const own = await ok(
    settle(request, debt.trip, asMember(dev), {
      fromId: dev.participantId,
      toId: debt.ana.participantId,
      amount: 8,
    })
  );
  expect(own.settlements[0].amount).toBe(8);
  expect(own.settlements[0].recordedByName).toBe("Dev");
});

test("E2E-04: a person who is not on the trip, and an unknown settlement, change nothing", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  const dev = await join(request, debt.trip, "Dev");
  await removeMember(request, debt.trip, dev);
  const other = await createDebt(request);
  const otherPaid = await pay(request, other, 20);
  const twenty = entry(paid, 20);
  const otherId = entry(otherPaid, 20).id;
  const before = await read(request, debt.trip);
  const otherBefore = await read(request, other.trip);

  const strangers = [
    await request.get(`/api/trips/${debt.trip.id}/balances`, { headers: asMember(dev) }),
    await undo(request, debt.trip, twenty.id, asMember(dev)),
    await undo(request, debt.trip, twenty.id, {}),
    await undo(request, debt.trip, twenty.id, asCreator(other.trip)),
  ];
  for (const reply of strangers) {
    expect(reply.status()).toBe(403);
    const body = (await reply.json()) as Record<string, unknown>;
    expect(body.code).toBe("not-a-member");
    expect(body).not.toHaveProperty("settlements");
  }

  for (const id of [otherId, "nope"]) {
    const reply = await undo(request, debt.trip, id, asCreator(debt.trip));
    expect(reply.status(), id).toBe(404);
    expect(await reply.json()).toEqual(NOT_FOUND);
  }

  expect(await read(request, debt.trip)).toEqual(before);
  expect(await read(request, other.trip)).toEqual(otherBefore);
});

test("E2E-05: an undo sent twice keeps who undid it first", async ({ request }) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  expect(paid.balances.lines).toEqual([benOwesAna(debt, 30)]);
  const { id } = entry(paid, 20);

  const replies = await Promise.all([
    ok(undo(request, debt.trip, id, asMember(debt.ana))),
    ok(undo(request, debt.trip, id, asMember(debt.ben))),
  ]);
  replies.push(await ok(undo(request, debt.trip, id, asCreator(debt.trip))));

  const first = entry(replies[0], 20);
  expect(["Ana", "Ben"]).toContain(first.undoneByName);
  expect(first.undoneAt).toEqual(expect.any(String));
  for (const reply of replies) {
    expect(reply.settlements).toHaveLength(1);
    expect(reply.settlements[0].undoneByName).toBe(first.undoneByName);
    expect(reply.settlements[0].undoneAt).toBe(first.undoneAt);
    expect(reply.balances.lines).toEqual([benOwesAna(debt, 50)]);
  }
});

test("E2E-06: an undone payment sent again with its retry key records nothing", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const send = (retryKey: string) =>
    ok(settle(request, debt.trip, asMember(debt.ben), payment(debt, 20, retryKey)));
  const paid = await send("k1");
  await ok(undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben)));

  const again = await send("k1");
  expect(again.settlements).toHaveLength(1);
  expect(again.settlements[0].undoneAt).toEqual(expect.any(String));
  expect(again.balances.lines).toEqual([benOwesAna(debt, 50)]);

  const fresh = await send("k2");
  expect(fresh.settlements).toHaveLength(2);
  expect(fresh.settlements[0]).not.toHaveProperty("undoneAt");
  expect(fresh.settlements[1].undoneAt).toEqual(expect.any(String));
  expect(fresh.balances.lines).toEqual([benOwesAna(debt, 30)]);
});

test("E2E-07: a settlement recorded before the history reads and undoes", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const db = await localDatabase();
  try {
    await db.settlement.create({
      data: {
        tripId: debt.trip.id,
        fromId: debt.ben.participantId,
        toId: debt.ana.participantId,
        amount: 20,
        createdAt: new Date("2026-01-05T12:00:00.000Z"),
      },
    });
  } finally {
    await db.$disconnect();
  }

  const before = await read(request, debt.trip);
  expect(before.balances.lines).toEqual([benOwesAna(debt, 30)]);
  const old = entry(before, 20);
  expect(old).toMatchObject({
    fromName: "Ben",
    toName: "Ana",
    recordedAt: "2026-01-05T12:00:00.000Z",
  });
  expect(old).not.toHaveProperty("recordedByName");
  expect(old).not.toHaveProperty("undoneAt");
  expect(old).not.toHaveProperty("undoneByName");

  const undone = await ok(undo(request, debt.trip, old.id, asMember(debt.ana)));
  expect(undone.balances.lines).toEqual([benOwesAna(debt, 50)]);
  expect(entry(undone, 20).undoneByName).toBe("Ana");
  expect(entry(undone, 20)).not.toHaveProperty("recordedByName");
});

test("E2E-08: the history names a renamed and removed person, and the unnamed creator", async ({
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  const renamed = await request.patch(
    `/api/trips/${debt.trip.id}/participants/${debt.ben.participantId}`,
    { headers: asMember(debt.ben), data: { name: "Benji" } }
  );
  expect(renamed.status()).toBe(200);
  await removeMember(request, debt.trip, debt.ben);

  const before = await read(request, debt.trip);
  const names = { fromName: "Benji", recordedByName: "Benji" };
  expect(entry(before, 20)).toMatchObject(names);

  const undone = await ok(
    undo(request, debt.trip, entry(before, 20).id, asCreator(debt.trip))
  );
  expect(entry(undone, 20)).toMatchObject({ ...names, undoneByName: "Trip creator" });
  expect(undone.balances.lines).toEqual([benOwesAna(debt, 50, "Benji")]);
});

test("E2E-09: undoing after the expense was lowered leaves what is now owed", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 50);
  const edited = await request.patch(
    `/api/trips/${debt.trip.id}/expenses/${debt.expenseId}`,
    { headers: asCreator(debt.trip), data: expenseOf(debt.ana, debt.ben, 10) }
  );
  expect(edited.status()).toBe(200);
  expect((await read(request, debt.trip)).balances.lines).toEqual([
    {
      fromId: debt.ana.participantId,
      fromName: "Ana",
      toId: debt.ben.participantId,
      toName: "Ben",
      amount: 40,
    },
  ]);

  const undone = await ok(
    undo(request, debt.trip, entry(paid, 50).id, asMember(debt.ben))
  );
  expect(undone.balances.lines).toEqual([benOwesAna(debt, 10)]);
});

test("E2E-10: an undone settlement still keeps the trip from moving under another currency", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  await ok(undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben)));
  const deleted = await request.delete(
    `/api/trips/${debt.trip.id}/expenses/${debt.expenseId}`,
    { headers: asCreator(debt.trip) }
  );
  expect(deleted.status()).toBe(200);

  const moved = await request.patch(`/api/trips/${debt.trip.id}`, {
    headers: asCreator(debt.trip),
    data: {
      destinationCountry: "Japan",
      startDate: S.startDate,
      endDate: S.endDate,
      fromCurrency: "SGD",
    },
  });
  expect(moved.status()).toBe(409);
  expect(((await moved.json()) as { code: string }).code).toBe("trip-currency-fixed");

  const after = await read(request, debt.trip);
  expect(after.tripCurrency).toBe("SGD");
  expect(after.balances.lines).toEqual([]);
  expect(after.settlements).toHaveLength(1);
  expect(entry(after, 20).undoneAt).toEqual(expect.any(String));
});

// The Balances screen.

const HISTORY = "Settlement history";
const REMOVED = "You have been removed from this trip.";
const BALANCE_CHANGED = "This balance has changed. Nothing was recorded.";
const UNCONFIRMED = "The undo could not be confirmed. Check your connection and try again.";

function memberDevice(
  page: Page,
  trip: CreatedSharedTrip,
  member: Participant,
  name: string,
  data: typeof S = S
): Promise<void> {
  return seedDevice(page, { joinedTrips: [joinedEntry(trip, member, name, data)] });
}

function creatorDevice(page: Page, trip: CreatedSharedTrip): Promise<void> {
  return seedDevice(page, { createdTrips: [createdEntry(trip, S)] });
}

/** Another device: its own storage, closed after the actions. */
async function onDevice(
  browser: Browser,
  actions: (page: Page) => Promise<void>,
  options?: BrowserContextOptions
): Promise<void> {
  const context = await browser.newContext(options);
  try {
    await actions(await context.newPage());
  } finally {
    await context.close();
  }
}

const balancesHeading = (page: Page) =>
  page.getByRole("heading", { name: "Balances", exact: true });
/** The element that directly holds the "Balances" heading: the history is not in it. */
const balanceRows = (page: Page) => balancesHeading(page).locator("..").getByRole("listitem");
const rowOwing = (page: Page, debtor: string) =>
  balanceRows(page).filter({ hasText: `${debtor} owes` });
/** History entries say "paid"; balance lines say "owes". */
const historyRows = (page: Page) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: " paid " });
const historyRow = (page: Page, amount: string) => historyRows(page).filter({ hasText: amount });
const historyHeading = (page: Page) =>
  page.getByRole("heading", { level: 2, name: HISTORY, exact: true });
const undoButtons = (scope: Page | Locator) =>
  scope.getByRole("button", { name: "Undo", exact: true });
const settleButtons = (scope: Page | Locator) =>
  scope.getByRole("button", { name: "Settle", exact: true });
const confirmHeading = (page: Page) =>
  page.getByRole("heading", { level: 3, name: "Undo this settlement?" });
const yesUndo = (page: Page) => page.getByRole("button", { name: "Yes, undo" });

async function openBalances(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expect(balancesHeading(page)).toBeVisible({ timeout: 30_000 });
}

/** Each undo request this page sends. */
function undoRequests(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/undo")) sent.push(request.url());
  });
  return sent;
}

async function storeSettlement(
  tripId: string,
  row: { fromId: string | null; toId: string | null; amount: number; createdAt?: Date }
): Promise<void> {
  const db = await localDatabase();
  try {
    await db.settlement.create({ data: { tripId, ...row } });
  } finally {
    await db.$disconnect();
  }
}

test("E2E-11: one of the two people undoes a payment on screen and both see it", async ({
  page,
  request,
  browser,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  await pay(request, debt, 5);
  await memberDevice(page, debt.trip, debt.ben, "Ben");
  const sent = undoRequests(page);

  // Newest first: the payment of 5, then the payment of 20.
  const expectEntries = async (device: Page) => {
    await expect(historyRows(device)).toHaveCount(2);
    for (const [index, amount] of ["SGD 5.00", "SGD 20.00"].entries()) {
      const row = historyRows(device).nth(index);
      await expect(row).toContainText(amount);
      await expect(row).toContainText("Ben paid Ana");
      await expect(row).toContainText("Recorded by Ben");
    }
  };
  const expectUndone = async (device: Page) => {
    await expect(balanceRows(device)).toContainText("Ben owes Ana SGD 45.00");
    await expectEntries(device);
    const five = historyRows(device).nth(0);
    const twenty = historyRows(device).nth(1);
    await expect(twenty).toContainText(/Undone by Ben on \d{4}-\d{2}-\d{2}/);
    await expect(undoButtons(twenty)).toHaveCount(0);
    await expect(five).not.toContainText("Undone");
    await expect(undoButtons(five)).toBeVisible();
  };
  const askToUndo = async () => {
    await undoButtons(historyRow(page, "SGD 20.00")).click();
    await expect(confirmHeading(page)).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: /Ben paid Ana SGD 20\.00 on \d{4}-\d{2}-\d{2}/ })
    ).toBeVisible();
  };

  await openBalances(page, debt.trip);
  await expect(historyHeading(page)).toBeVisible();
  await expectEntries(page);

  await askToUndo();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(confirmHeading(page)).toHaveCount(0);
  await expect(historyRows(page)).toHaveCount(2);
  expect(sent).toEqual([]);

  await askToUndo();
  await yesUndo(page).click();
  await expect(confirmHeading(page)).toHaveCount(0);
  await expectUndone(page);

  await onDevice(browser, async (anaPage) => {
    await memberDevice(anaPage, debt.trip, debt.ana, "Ana");
    await openBalances(anaPage, debt.trip);
    await expectUndone(anaPage);
  });
});

test("E2E-12: the two people and the trip creator settle and undo on screen", async ({
  request,
  browser,
}) => {
  test.slow();
  for (const person of ["Ben", "Ana", "Cara"] as const) {
    const debt = await createDebt(request, 30, { ...S, creatorName: "Cara" });

    await onDevice(browser, async (page) => {
      if (person === "Cara") await creatorDevice(page, debt.trip);
      else await memberDevice(page, debt.trip, person === "Ben" ? debt.ben : debt.ana, person);

      await openBalances(page, debt.trip);
      await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 30.00");
      await settleButtons(balanceRows(page)).click();
      await settleButtons(page.getByRole("dialog")).click();
      await expect(historyRows(page), person).toHaveCount(1);
      await expect(balanceRows(page)).toHaveCount(0);

      await undoButtons(page).click();
      await yesUndo(page).click();

      await expect(balanceRows(page), person).toContainText("Ben owes Ana SGD 30.00");
      await expect(historyRows(page)).toContainText(`Recorded by ${person}`);
      await expect(historyRows(page)).toContainText(`Undone by ${person}`);
    });
  }
});

test("E2E-13: a third member is offered neither Settle nor Undo for another pair", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request, 40);
  const dev = await join(request, debt.trip, "Dev");
  await addDebt(request, debt.trip, debt.ana, dev, 10);
  await pay(request, debt, 10);
  await memberDevice(page, debt.trip, dev, "Dev");

  await openBalances(page, debt.trip);

  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText("Ben paid Ana");
  await expect(historyRows(page)).toContainText("SGD 10.00");
  await expect(balanceRows(page)).toHaveCount(2);
  await expect(rowOwing(page, "Ben")).toContainText("Ben owes Ana SGD 30.00");
  await expect(rowOwing(page, "Dev")).toContainText("Dev owes Ana SGD 10.00");
  await expect(settleButtons(rowOwing(page, "Ben"))).toHaveCount(0);
  await expect(settleButtons(rowOwing(page, "Dev"))).toHaveCount(1);
  await expect(undoButtons(page)).toHaveCount(0);
});

test("E2E-14: a removed member sees no history and cannot undo", async ({
  page,
  request,
  browser,
}) => {
  const debt = await createDebt(request);
  const dev = await join(request, debt.trip, "Dev");
  await pay(request, debt, 20);

  const expectPutOut = async (device: Page) => {
    await expect(device.getByText(REMOVED)).toBeVisible();
    await expect(device.getByText(HISTORY)).toHaveCount(0);
    await expect(device.getByText("Ben paid Ana")).toHaveCount(0);
  };

  await memberDevice(page, debt.trip, dev, "Dev");
  await openBalances(page, debt.trip);
  await expect(historyRows(page)).toContainText("Ben paid Ana");
  await removeMember(request, debt.trip, dev);
  await page.reload();
  await expectPutOut(page);

  await onDevice(browser, async (anaPage) => {
    await memberDevice(anaPage, debt.trip, debt.ana, "Ana");
    await openBalances(anaPage, debt.trip);
    await expect(historyRows(anaPage)).toContainText("Ben paid Ana");
    await removeMember(request, debt.trip, debt.ana);

    await undoButtons(anaPage).click();
    await yesUndo(anaPage).click();

    await expectPutOut(anaPage);
  });

  const after = await read(request, debt.trip);
  expect(entry(after, 20)).not.toHaveProperty("undoneAt");
});

test("E2E-15: an undo already made by the other person closes the confirmation", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  const paid = await pay(request, debt, 20);
  await memberDevice(page, debt.trip, debt.ana, "Ana");
  await openBalances(page, debt.trip);
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 30.00");
  await expect(historyRows(page)).toHaveCount(1);

  await ok(undo(request, debt.trip, entry(paid, 20).id, asMember(debt.ben)));
  await undoButtons(page).click();
  await yesUndo(page).click();

  await expect(confirmHeading(page)).toHaveCount(0);
  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText(/Undone by Ben on \d{4}-\d{2}-\d{2}/);
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 50.00");
});

test("E2E-16: an undo that is not confirmed keeps the confirmation to send again", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  await memberDevice(page, debt.trip, debt.ben, "Ben");

  let answered = 0;
  let sent = 0;
  await page.route(`**/api/trips/${debt.trip.id}/settlements/*/undo`, async (route) => {
    sent += 1;
    if (sent === 1) {
      await route.abort();
    } else if (sent === 2) {
      await route.fetch();
      await route.abort();
    } else if (sent === 3) {
      await route.fulfill({ status: 500, json: { error: "Could not undo the settlement." } });
    } else {
      await route.continue();
    }
    answered += 1;
  });

  await openBalances(page, debt.trip);
  await undoButtons(page).click();

  for (const attempt of [1, 2, 3]) {
    await yesUndo(page).click();
    await expect.poll(() => answered).toBe(attempt);
    // While sending, the button reads "Working...".
    await expect(yesUndo(page)).toBeEnabled();
    await expect(page.getByRole("alert").filter({ hasText: UNCONFIRMED })).toBeVisible();
    await expect(confirmHeading(page)).toBeVisible();

    if (attempt === 1) {
      const db = await localDatabase();
      try {
        const rows = await db.settlement.findMany({ where: { tripId: debt.trip.id } });
        expect(rows.map((row) => row.undoneAt)).toEqual([null]);
      } finally {
        await db.$disconnect();
      }
    }
  }

  await yesUndo(page).click();

  await expect(confirmHeading(page)).toHaveCount(0);
  await expect(page.getByText(UNCONFIRMED)).toHaveCount(0);
  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText("Undone by Ben");
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 50.00");
});

test("E2E-17: Undo waits with Settle while a stale screen reloads", async ({ page, request }) => {
  const debt = await createDebt(request);
  await pay(request, debt, 5);
  await memberDevice(page, debt.trip, debt.ben, "Ben");
  await openBalances(page, debt.trip);
  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 45.00");
  await expect(undoButtons(page)).toBeEnabled();
  await settleButtons(balanceRows(page)).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await pay(request, debt, 30, asMember(debt.ana));
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = 0;
  await page.route("**/api/trips/*/balances", async (route) => {
    held += 1;
    await released;
    await route.continue();
  });
  await settleButtons(page.getByRole("dialog")).click();

  await expect(page.getByRole("alert").filter({ hasText: BALANCE_CHANGED })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(settleButtons(page)).toBeDisabled();
  await expect(undoButtons(page)).toBeDisabled();

  release();

  await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 15.00");
  await expect(historyRows(page)).toHaveCount(2);
  await expect(settleButtons(page)).toBeEnabled();
  await expect(undoButtons(page)).toHaveCount(2);
  for (const button of await undoButtons(page).all()) await expect(button).toBeEnabled();
});

test("E2E-18: the history shows after a retry and while balances are incomplete", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, "Ana");
  await creatorDevice(page, trip);
  let failing = true;
  await page.route(`**/api/trips/${trip.id}/balances`, (route) =>
    failing ? route.fulfill({ status: 500, json: { error: "x" } }) : route.continue()
  );

  await page.goto(`/trips/${trip.shareToken}/balances`);
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible({ timeout: 30_000 });
  failing = false;
  await retry.click();

  await expect(historyHeading(page)).toBeVisible();
  await expect(page.getByText("No settlements yet.")).toBeVisible();

  const added = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      ...expenseOf(ana, ana, 10),
      currency: "USD",
      shares: [{ participantId: null, amount: 10 }],
    },
  });
  expect(added.status()).toBe(201);
  await storeSettlement(trip.id, { fromId: null, toId: ana.participantId, amount: 5 });
  await page.reload();

  await expect(page.getByText("Balances are incomplete.")).toBeVisible();
  await expect(historyHeading(page)).toBeVisible();
  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText("SGD 5.00");
  await expect(undoButtons(historyRows(page))).toHaveCount(1);
});

test("E2E-19: an older settlement shows on the viewer's own date with no recorder", async ({
  request,
  browser,
}) => {
  const debt = await createDebt(request);
  await storeSettlement(debt.trip.id, {
    fromId: debt.ben.participantId,
    toId: debt.ana.participantId,
    amount: 20,
    createdAt: new Date("2026-01-05T23:30:00.000Z"),
  });

  await onDevice(
    browser,
    async (page) => {
      await memberDevice(page, debt.trip, debt.ana, "Ana");
      await openBalances(page, debt.trip);

      await expect(balanceRows(page)).toContainText("Ben owes Ana SGD 30.00");
      await expect(historyRows(page)).toHaveCount(1);
      await expect(historyRows(page)).toContainText("Ben paid Ana");
      await expect(historyRows(page)).toContainText("SGD 20.00");
      await expect(historyRows(page)).toContainText("2026-01-06");
      await expect(historyRows(page)).not.toContainText("Recorded by");
      await expect(undoButtons(historyRows(page))).toBeEnabled();
    },
    { timezoneId: "Asia/Singapore" }
  );
});

test("E2E-20: the history stays in the trip currency after a refused country change", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  const deleted = await request.delete(
    `/api/trips/${debt.trip.id}/expenses/${debt.expenseId}`,
    { headers: asCreator(debt.trip) }
  );
  expect(deleted.status()).toBe(200);
  await creatorDevice(page, debt.trip);

  const moved = await request.patch(`/api/trips/${debt.trip.id}`, {
    headers: asCreator(debt.trip),
    data: {
      destinationCountry: "Japan",
      startDate: S.startDate,
      endDate: S.endDate,
      fromCurrency: "SGD",
    },
  });
  expect(moved.status()).toBe(409);
  expect(((await moved.json()) as { code: string }).code).toBe("trip-currency-fixed");

  await openBalances(page, debt.trip);

  await expect(historyRows(page)).toHaveCount(1);
  await expect(historyRows(page)).toContainText("SGD 20.00");
  await expect(page.getByText(/JPY/)).toHaveCount(0);
});

test("E2E-21: the history writes a whole-unit currency as stored", async ({ page, request }) => {
  const trip = await createTrip(request, J);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  for (const amount of [500, 333.33]) {
    await storeSettlement(trip.id, {
      fromId: ben.participantId,
      toId: ana.participantId,
      amount,
    });
  }
  await memberDevice(page, trip, ben, "Ben", J);

  await openBalances(page, trip);

  await expect(historyRows(page)).toHaveCount(2);
  await expect(historyRow(page, "JPY 500")).toHaveCount(1);
  await expect(historyRow(page, "JPY 500")).not.toContainText("JPY 500.00");
  await expect(historyRow(page, "JPY 333.33")).toHaveCount(1);
});

test("E2E-22: long names in the history do not widen the screen", async ({ page, request }) => {
  const anaName = "A".repeat(50);
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, anaName);
  const ben = await join(request, trip, "B".repeat(50));
  const expenseId = await addDebt(request, trip, ana, ben, 50);
  const paid = await pay(request, { trip, ana, ben, expenseId }, 20);
  await ok(undo(request, trip, entry(paid, 20).id, asMember(ben)));
  await memberDevice(page, trip, ana, anaName);
  await page.setViewportSize({ width: 360, height: 740 });

  await openBalances(page, trip);
  const row = historyRows(page);
  await expect(row).toHaveCount(1);
  await row.scrollIntoViewIfNeeded();

  await expect(row).toBeVisible();
  await expect(row).toContainText("Undone by");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
