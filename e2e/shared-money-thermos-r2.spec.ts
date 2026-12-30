// Thermos fix R2: a removed person on a new expense, and one write in flight on Balances.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  asCreator,
  asMember,
  button,
  createTrip,
  fillRecordForm,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
} from "./support/sharedTrips";

const S = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
};

const MEMBERS_CHANGED =
  "The people on this trip have changed. Nothing was saved. Check the split and save again.";

interface StoredExpense {
  amount: number;
  payerParticipantId: string | null;
  shares: { participantId: string | null; amount: number }[];
}

interface Debt {
  trip: CreatedSharedTrip;
  ana: Participant;
  ben: Participant;
}

/** Ana paid 50 that Ben owes. */
async function createDebt(request: APIRequestContext): Promise<Debt> {
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const added = await postExpense(request, trip, ana.participantId, ben.participantId);
  expect(added.status()).toBe(201);
  return { trip, ana, ben };
}

function postExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  payerId: string | null,
  ...sharers: (string | null)[]
) {
  return request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 50,
      currency: S.currency,
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Singapore",
      payerParticipantId: payerId,
      shares: sharers.map((participantId) => ({ participantId, amount: 50 / sharers.length })),
    },
  });
}

async function storedExpenses(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<StoredExpense[]> {
  const response = await request.get(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { expenses: StoredExpense[] }).expenses;
}

/** Ben pays Ana, sent by Ben. */
async function pay(request: APIRequestContext, debt: Debt, amount: number): Promise<void> {
  const response = await request.post(`/api/trips/${debt.trip.id}/settlements`, {
    headers: asMember(debt.ben),
    data: { fromId: debt.ben.participantId, toId: debt.ana.participantId, amount },
  });
  expect(response.status()).toBe(200);
}

/** Ben's Balances screen. */
async function openBalances(page: Page, debt: Debt): Promise<void> {
  await seedDevice(page, { joinedTrips: [joinedEntry(debt.trip, debt.ben, "Ben", S)] });
  await page.goto(`/trips/${debt.trip.shareToken}/balances`);
  await expect(page.getByRole("heading", { name: "Balances", exact: true })).toBeVisible({
    timeout: 30_000,
  });
}

/** A request held back until `release` is called; `held` counts those waiting. */
async function holdRequests(page: Page, url: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sent: string[] = [];
  await page.route(url, async (route) => {
    sent.push(route.request().url());
    await released;
    await route.continue();
  });
  return { release: () => release(), held: () => sent.length };
}

/** The "Settle" button of a balance line, not the dialog's. */
const lineSettle = (page: Page) =>
  page
    .getByRole("heading", { name: "Balances", exact: true })
    .locator("..")
    .getByRole("listitem")
    .getByRole("button", { name: "Settle", exact: true });
const dialogButton = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true });
const historyRows = (page: Page) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: " paid " });
// The confirming button reads "Working..." while a write is being sent.
const confirmUndo = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: /^(Yes, undo|Working\.\.\.)$/ });

test("an expense naming a removed member is refused as members-changed and not stored", async ({
  request,
}) => {
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  await removeMember(request, trip, ben);

  const inSplit = await postExpense(
    request,
    trip,
    ana.participantId,
    ana.participantId,
    ben.participantId
  );
  const asPayer = await postExpense(request, trip, ben.participantId, ana.participantId);
  for (const [where, reply] of [
    ["in the split", inSplit],
    ["as the payer", asPayer],
  ] as const) {
    expect(reply.status(), where).toBe(409);
    expect(await reply.json(), where).toMatchObject({ code: "members-changed" });
  }

  // An id that was never on the trip stays invalid data, also beside a removed one.
  for (const sharers of [["nobody"], ["nobody", ben.participantId]]) {
    const reply = await postExpense(request, trip, ana.participantId, ...sharers);
    expect(reply.status()).toBe(400);
    expect(await reply.json()).toEqual({ error: "Invalid expense data." });
  }

  expect(await storedExpenses(request, trip)).toEqual([]);
});

test("the record screen drops a person removed meanwhile and saves on the second press", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ana, "Ana", S)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  const benBox = page.getByRole("checkbox", { name: "Ben", exact: true });
  await expect(benBox).toBeChecked({ timeout: 30_000 });
  await fillRecordForm(page, "30");
  await removeMember(request, trip, ben);

  await button(page, "Save expense").click();

  await expect(page.getByRole("alert").filter({ hasText: MEMBERS_CHANGED })).toBeVisible();
  await expect(page.getByText("Could not reach the server")).toHaveCount(0);
  await expect(benBox).toHaveCount(0);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("30");
  await expect(page.getByLabel("Location")).toHaveValue("Bugis");
  expect(await storedExpenses(request, trip)).toEqual([]);

  await button(page, "Save expense").click();
  await expect(page).not.toHaveURL(/\/expenses\/new$/);

  const stored = await storedExpenses(request, trip);
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ amount: 30, payerParticipantId: ana.participantId });
  expect(stored[0].shares).toHaveLength(2);
  expect(stored[0].shares.map((s) => s.participantId)).not.toContain(ben.participantId);
});

test("the Settle dialog cannot send a payment while an undo is being sent", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  await openBalances(page, debt);
  await expect(historyRows(page)).toHaveCount(1);
  const undo = await holdRequests(page, "**/api/trips/*/settlements/*/undo");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await confirmUndo(page).click();
  await expect.poll(undo.held).toBe(1);
  await lineSettle(page).click();

  await expect(dialogButton(page, "Settle")).toBeDisabled();

  undo.release();
  await expect(historyRows(page)).toContainText("Undone by Ben");
  // The dialog was opened on the balances the undo has just replaced.
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("an undo cannot be confirmed while a settlement is being sent", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await pay(request, debt, 20);
  await pay(request, debt, 5);
  await openBalances(page, debt);
  await expect(historyRows(page)).toHaveCount(2);
  const settlement = await holdRequests(page, "**/api/trips/*/settlements");
  const undoSent: string[] = [];
  page.on("request", (sent) => {
    if (new URL(sent.url()).pathname.endsWith("/undo")) undoSent.push(sent.url());
  });

  // Newest first: the confirmation takes the place of the payment of 5.
  await historyRows(page).nth(0).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(confirmUndo(page)).toBeEnabled();
  await lineSettle(page).click();
  await dialogButton(page, "Settle").click();
  await expect.poll(settlement.held).toBe(1);
  await dialogButton(page, "Cancel").click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await expect(confirmUndo(page)).toBeDisabled();
  await expect(
    historyRows(page).getByRole("button", { name: "Undo", exact: true })
  ).toBeDisabled();

  settlement.release();
  await expect(historyRows(page)).toHaveCount(3);
  expect(undoSent).toEqual([]);
});
