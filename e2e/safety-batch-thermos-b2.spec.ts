import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";

const TRIP = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

const BALANCE_CHANGED = "This balance has changed. Nothing was recorded.";

interface SharedTrip {
  id: string;
  shareToken: string;
  creatorToken: string;
}

interface Participant {
  participantId: string;
  participantToken: string;
  name: string;
}

const asCreator = (trip: SharedTrip) => ({ "x-creator-token": trip.creatorToken });

async function createTrip(request: APIRequestContext): Promise<SharedTrip> {
  const created = await request.post("/api/trips", { data: TRIP });
  expect(created.status()).toBe(201);
  return (await created.json()) as SharedTrip;
}

async function join(
  request: APIRequestContext,
  trip: SharedTrip,
  name: string
): Promise<Participant> {
  const response = await request.post(`/api/join/${trip.shareToken}`, { data: { name } });
  expect(response.status()).toBe(201);
  return { ...((await response.json()) as Participant), name };
}

// Records an expense in the trip's currency, as the creator, and returns its id.
async function addExpense(
  request: APIRequestContext,
  trip: SharedTrip,
  payer: Participant,
  shares: { participant: Participant; amount: number }[]
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: shares.reduce((sum, share) => sum + share.amount, 0),
      currency: TRIP.currency,
      category: "Food",
      date: "2026-01-05",
      paymentMethod: "Cash",
      location: "Singapore",
      payerParticipantId: payer.participantId,
      shares: shares.map((share) => ({
        participantId: share.participant.participantId,
        amount: share.amount,
      })),
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

test("Settle stays disabled while the balances reload after a changed balance", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  await addExpense(request, trip, ana, [{ participant: ben, amount: 20 }]);

  await page.addInitScript(
    (entry) => {
      window.localStorage.setItem("travel-expense:joined-trips", JSON.stringify([entry]));
    },
    {
      tripId: trip.id,
      shareToken: trip.shareToken,
      participantId: ben.participantId,
      participantToken: ben.participantToken,
      participantName: ben.name,
      trip: { id: trip.id, ...TRIP },
    }
  );
  await page.goto(`/trips/${trip.shareToken}/balances`);

  const screen = page.getByRole("heading", { name: "Balances" }).locator("..");
  const row = screen.getByRole("listitem");
  const rowSettle = row.getByRole("button", { name: "Settle" });
  await expect(row).toContainText("Ben owes Ana SGD 20.00", { timeout: 30_000 });
  await rowSettle.click();
  await expect(page.getByRole("dialog")).toBeVisible();

  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asCreator(trip),
    data: { fromId: ben.participantId, toId: ana.participantId, amount: 5 },
  });
  expect(settled.status()).toBe(200);

  // Every balances read from here on waits until the test lets it through.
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

  await page.getByRole("dialog").getByRole("button", { name: "Settle" }).click();
  await expect(screen.getByRole("alert")).toHaveText(BALANCE_CHANGED, { timeout: 30_000 });
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(row).toContainText("Ben owes Ana SGD 20.00");
  await expect(rowSettle).toBeDisabled();

  release();
  await expect(row).toContainText("Ben owes Ana SGD 15.00", { timeout: 30_000 });
  await expect(rowSettle).toBeEnabled();
});

// The API cannot store two departed rows for one person, so the second row is
// written straight to the database, which must be a local one.
async function localDatabase(): Promise<PrismaClient> {
  const connectionString = process.env.DATABASE_URL ?? "";
  const host = URL.parse(connectionString)?.hostname;
  expect(
    host === "localhost" || host === "127.0.0.1",
    "DATABASE_URL must be on localhost or 127.0.0.1"
  ).toBe(true);
  await import(pathToFileURL(path.resolve(".github/cicd/local-postgres.mjs")).href);
  return new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });
}

test("a split with two departed rows for one person cannot be changed", async ({ request }) => {
  const trip = await createTrip(request);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  const expenseId = await addExpense(request, trip, ana, [
    { participant: ana, amount: 10 },
    { participant: ben, amount: 10 },
    { participant: chen, amount: 10 },
  ]);
  const removed = await request.delete(
    `/api/trips/${trip.id}/participants/${chen.participantId}`,
    { headers: asCreator(trip) }
  );
  expect(removed.ok()).toBe(true);

  const db = await localDatabase();
  try {
    await db.expenseShare.create({
      data: {
        expenseId,
        participantId: null,
        participantIdSnapshot: chen.participantId,
        name: chen.name,
        amount: 10,
      },
    });
    const storedSplit = () =>
      db.expense.findUniqueOrThrow({
        where: { id: expenseId },
        select: {
          payerParticipantId: true,
          shares: {
            select: { id: true, participantIdSnapshot: true, amount: true },
            orderBy: { id: "asc" },
          },
        },
      });
    const before = await storedSplit();
    expect(before.payerParticipantId).toBe(ana.participantId);
    expect(before.shares).toHaveLength(4);

    const response = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers: asCreator(trip),
      data: {
        payerParticipantId: ben.participantId,
        shares: [ana, ben, chen].map((participant) => ({
          participantId: participant.participantId,
          amount: 10,
        })),
      },
    });

    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid expense data." });
    expect(await storedSplit()).toEqual(before);
  } finally {
    await db.$disconnect();
  }
});
