import { test, expect, type APIRequestContext } from "@playwright/test";
import {
  STORAGE_KEYS,
  addExpense,
  asCreator,
  asMember,
  createTrip,
  join,
  removeMember,
  storedJoined,
  summaryOf,
  type CreatedSharedTrip,
  type TripData,
} from "./support/sharedTrips";

// Trip T: Japan, JPY, five days, no budget, created by Mei.
const T = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2027-03-01",
  endDate: "2027-03-05",
};

const T_WITH_MEI = { ...T, creatorName: "Mei" };

// A change of T that is valid on its own.
const LONGER = {
  destinationCountry: "Japan",
  startDate: "2027-03-01",
  endDate: "2027-03-08",
  fromCurrency: "JPY",
};

// The status and body of one reply. A body that is not JSON is kept as text, so a
// missing route shows up in the diff instead of as a parse error.
async function send(
  request: APIRequestContext,
  method: "GET" | "PATCH",
  trip: CreatedSharedTrip,
  headers: Record<string, string>,
  data?: Record<string, unknown>
): Promise<{ status: number; body: unknown }> {
  const response = await request.fetch(`/api/trips/${trip.id}`, { method, headers, data });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

test("E2E-03: a change of details that is invalid or not by the creator is refused", async ({
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const other = await createTrip(request, T_WITH_MEI);
  const sam = await join(request, trip, "Sam");
  const kim = await join(request, trip, "Kim");
  await removeMember(request, trip, kim);

  const first = await send(request, "GET", trip, asCreator(trip));
  expect(first.status).toBe(200);

  const patch = (headers: Record<string, string>, data: Record<string, unknown>) =>
    send(request, "PATCH", trip, headers, data);

  const invalid = { status: 400, body: { error: "Invalid trip data." } };
  const notAMember = {
    status: 403,
    body: { error: "Not authorized.", code: "not-a-member" },
  };

  expect({
    endBeforeStart: await patch(asCreator(trip), { ...LONGER, endDate: "2027-02-28" }),
    budgetZero: await patch(asCreator(trip), { ...LONGER, budget: 0 }),
    member: await patch(asMember(sam), LONGER),
    removedMember: await patch(asMember(kim), LONGER),
    otherCreator: await patch(asCreator(other), LONGER),
    noToken: await patch({}, LONGER),
  }).toStrictEqual({
    endBeforeStart: invalid,
    budgetZero: invalid,
    member: { status: 403, body: { error: "Not authorized." } },
    removedMember: notAMember,
    otherCreator: notAMember,
    noToken: notAMember,
  });

  const after = await send(request, "GET", trip, asCreator(trip));
  expect(after).toStrictEqual(first);
  expect(after.body).not.toHaveProperty("editedByName");
});

test("E2E-07: a new country with the same currency is saved, another currency is not", async ({
  request,
}) => {
  const france: TripData = {
    destinationCountry: "France",
    currency: "EUR",
    startDate: "2027-03-01",
    endDate: "2027-03-05",
    budget: 500,
  };
  const trip = await createTrip(request, france);
  await addExpense(request, trip, 20, "EUR");

  const body = {
    destinationCountry: "Germany",
    startDate: "2027-03-01",
    endDate: "2027-03-08",
    fromCurrency: "EUR",
  };

  const germany = await send(request, "PATCH", trip, asCreator(trip), body);
  expect(germany).toMatchObject({
    status: 200,
    body: {
      id: trip.id,
      destinationCountry: "Germany",
      currency: "EUR",
      startDate: "2027-03-01",
      endDate: "2027-03-08",
    },
  });
  expect(germany.body).not.toHaveProperty("budget");

  const sentence = "The trip currency cannot change once an expense exists.";
  expect(
    await send(request, "PATCH", trip, asCreator(trip), {
      ...body,
      destinationCountry: "Japan",
    })
  ).toStrictEqual({
    status: 409,
    body: { error: sentence, code: "trip-currency-fixed" },
  });
});

test("E2E-08: a change sent again succeeds, and one from the old currency does not", async ({
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const singapore = {
    destinationCountry: "Singapore",
    startDate: T.startDate,
    endDate: T.endDate,
    fromCurrency: "JPY",
  };

  const first = await send(request, "PATCH", trip, asCreator(trip), singapore);
  expect(first.status).toBe(200);

  const again = await send(request, "PATCH", trip, asCreator(trip), singapore);
  expect(again).toStrictEqual(first);

  const sentence = "The trip currency has changed. Nothing was saved.";
  expect(
    await send(request, "PATCH", trip, asCreator(trip), {
      ...singapore,
      destinationCountry: "France",
    })
  ).toStrictEqual({
    status: 409,
    body: { error: sentence, code: "trip-currency-changed" },
  });

  expect(await send(request, "GET", trip, asCreator(trip))).toMatchObject({
    status: 200,
    body: { destinationCountry: "Singapore", currency: "SGD" },
  });
});

test("E2E-14: a new member sees the creator's change, and the device keeps the summary only", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, T_WITH_MEI);
  const changed = await send(request, "PATCH", trip, asCreator(trip), {
    ...LONGER,
    budget: 200000,
  });
  expect(changed.status).toBe(200);

  await page.goto(`/join/${trip.shareToken}`);
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Join" }).click();

  await expect(page.getByText("Joined as Ana.")).toBeVisible();
  await expect(page.getByText("8 days", { exact: true })).toBeVisible();
  await expect(page.getByText("Budget: JPY 200000")).toBeVisible();
  await expect(page.getByText("Details last edited by Mei.")).toBeVisible();

  await expect.poll(async () => (await storedJoined(page)).length).toBe(1);
  const [entry] = await storedJoined(page);
  expect(entry.trip, STORAGE_KEYS.joinedTrips).toStrictEqual(
    summaryOf(trip, { ...T, endDate: "2027-03-08" })
  );
});
