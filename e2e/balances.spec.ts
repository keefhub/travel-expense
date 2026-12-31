// Who owes whom.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  SG,
  asCreator,
  balancesScreen,
  createTrip,
  createdEntry,
  expectBalances,
  joinNamed,
  part,
  removeMember,
  seedDevice,
  setRate,
  spend,
  type CreatedSharedTrip,
  type NamedMember,
} from "./support/sharedTrips";
import { localDatabase } from "./support/database";

/** A trip in dollars with Ana, Ben and Chen. */
async function group(request: APIRequestContext) {
  const trip = await createTrip(request, SG);
  const ana = await joinNamed(request, trip, "Ana");
  const ben = await joinNamed(request, trip, "Ben");
  const chen = await joinNamed(request, trip, "Chen");
  return { trip, ana, ben, chen };
}

/** Opens the balances on the creator's device, who is "Trip creator". */
async function openBalances(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await seedDevice(page, { createdTrips: [createdEntry(trip, SG)] });
  await page.goto(`/trips/${trip.shareToken}/balances`);
}

test("everyone who shares a bill owes the payer their part, down to the cent", async ({
  page,
  request,
}) => {
  const { trip, ana, ben, chen } = await group(request);
  await spend(request, trip, "SGD", null, [part(null, 10), part(ana, 10), part(ben, 10)]);
  await spend(request, trip, "SGD", null, [part(null, 3.33), part(ana, 3.33), part(chen, 3.34)]);
  await openBalances(page, trip);

  await expectBalances(page, [
    "Ana owes Trip creator SGD 13.33",
    "Ben owes Trip creator SGD 10.00",
    "Chen owes Trip creator SGD 3.34",
  ]);
  await expect(
    balancesScreen(page).getByRole("listitem").getByRole("button", { name: "Settle" })
  ).toHaveCount(3);
});

test("a chain of debts becomes one line without the person in the middle", async ({
  page,
  request,
}) => {
  const { trip, ana, ben } = await group(request);
  await spend(request, trip, "SGD", ben, [part(null, 10)]);
  await spend(request, trip, "SGD", ana, [part(ben, 10)]);
  await openBalances(page, trip);

  await expectBalances(page, ["Trip creator owes Ana SGD 10.00"]);
  await expect(page.locator("body")).not.toContainText("Ben");
});

test("two debts that cancel leave everyone settled up", async ({ page, request }) => {
  const { trip, ana } = await group(request);
  await spend(request, trip, "SGD", null, [part(ana, 20)]);
  await spend(request, trip, "SGD", ana, [part(null, 20)]);
  await openBalances(page, trip);

  await expectBalances(page, []);
});

/** USD 10.00 split between Ana, Ben and Chen, at a rate of 1.35. */
async function usdSplit(
  request: APIRequestContext,
  { trip, ana, ben, chen }: Awaited<ReturnType<typeof group>>,
  payer: NamedMember | null
): Promise<void> {
  await setRate(request, trip, "USD", 1.35);
  await spend(request, trip, "USD", payer, [part(ana, 3.33), part(ben, 3.33), part(chen, 3.34)]);
}

test("a departed person's converted share is rounded on its own", async ({ page, request }) => {
  const people = await group(request);
  await usdSplit(request, people, people.ana);
  await removeMember(request, people.trip, people.chen);
  await openBalances(page, people.trip);

  await expectBalances(page, ["Ben owes Ana SGD 4.49", "Chen owes Ana SGD 4.51"]);
});

test("when every share is departed the payer is credited their sum", async ({ page, request }) => {
  const people = await group(request);
  await usdSplit(request, people, null);
  for (const person of [people.ana, people.ben, people.chen]) {
    await removeMember(request, people.trip, person);
  }
  await openBalances(page, people.trip);

  await expectBalances(page, [
    "Ana owes Trip creator SGD 4.50",
    "Ben owes Trip creator SGD 4.50",
    "Chen owes Trip creator SGD 4.51",
  ]);
});

test("someone with a share of nothing owes nothing after conversion", async ({ page, request }) => {
  const { trip, ana, ben, chen } = await group(request);
  await setRate(request, trip, "USD", 1.006);
  await spend(request, trip, "USD", null, [part(ana, 1), part(ben, 1), part(chen, 0)]);
  await openBalances(page, trip);

  await expectBalances(page, ["Ana owes Trip creator SGD 1.01", "Ben owes Trip creator SGD 1.00"]);
});

test("balances with a rate missing show no lines at all", async ({ page, request }) => {
  const { trip, ana, ben } = await group(request);
  // A debt in the trip currency, which needs no rate, and one that does.
  await spend(request, trip, "SGD", null, [part(ana, 10)]);
  await spend(request, trip, "USD", null, [part(ben, 5)]);
  const response = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(await response.json()).toMatchObject({
    balances: { isComplete: false, missingCurrencies: ["USD"], lines: [] },
  });

  await openBalances(page, trip);

  await expect(balancesScreen(page).getByText("Missing a rate for USD.")).toBeVisible();
  await expect(balancesScreen(page).getByRole("listitem")).toHaveCount(0);
  await expect(balancesScreen(page).getByRole("button", { name: "Settle" })).toHaveCount(0);
  await expect(page.getByText("Everyone is settled up.")).toHaveCount(0);
});

test("balances are read from one moment, whatever is written while they are read", async ({
  request,
}) => {
  const trip = await createTrip(request, SG);
  const ben = await joinNamed(request, trip, "Ben");
  await spend(request, trip, "SGD", null, [part(ben, 100)]);
  const database = await localDatabase();
  try {
    for (const path of ["balances", "unsettled"]) {
      let reply!: ReturnType<APIRequestContext["get"]>;
      // Holding the payments stops the read half way, after the expenses.
      await database.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe('LOCK TABLE "Settlement" IN ACCESS EXCLUSIVE MODE');
          reply = request.get(`/api/trips/${trip.id}/${path}`, { headers: asCreator(trip) });
          await expect
            .poll(async () => {
              const [{ waiting }] = await database.$queryRawUnsafe<{ waiting: number }[]>(
                `SELECT count(*)::int AS waiting FROM pg_locks
                 WHERE relation = '"Settlement"'::regclass AND NOT granted`
              );
              return waiting;
            })
            .toBeGreaterThan(0);
          // Paid off and paid back in one write: any one moment still owes 100.
          await tx.expense.create({
            data: {
              tripId: trip.id,
              amount: 50,
              currency: "SGD",
              category: "Food",
              date: new Date("2026-01-05"),
              paymentMethod: "Cash",
              location: "Orchard",
              payerName: "Trip creator",
              shares: {
                create: [
                  {
                    participantId: ben.participantId,
                    participantIdSnapshot: ben.participantId,
                    name: "Ben",
                    amount: 50,
                  },
                ],
              },
            },
            select: { id: true },
          });
          await tx.settlement.create({
            data: { tripId: trip.id, fromId: ben.participantId, toId: null, amount: 150 },
            select: { id: true },
          });
        },
        { timeout: 20_000 }
      );
      const body = JSON.stringify(await (await reply).json());
      expect(body, path).toContain('"amount":100');
      // The next round starts from the same 100.
      await database.settlement.deleteMany({ where: { tripId: trip.id } });
      await database.expense.deleteMany({ where: { tripId: trip.id, amount: 50 } });
    }
  } finally {
    await database.$disconnect();
  }
});
