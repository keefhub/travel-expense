import { test, expect, type APIRequestContext } from "@playwright/test";
import {
  J,
  asCreator,
  asMember,
  createTrip,
  join,
} from "./support/sharedTrips";

const J_NO_BUDGET = {
  destinationCountry: J.destinationCountry,
  currency: J.currency,
  startDate: J.startDate,
  endDate: J.endDate,
};

const INVALID_TRIP = { status: 400, body: { error: "Invalid trip data." } };

// The status and body of one GET. A body that is not JSON is kept as text, so a
// missing route shows up in the diff instead of as a parse error.
async function read(
  request: APIRequestContext,
  path: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: unknown }> {
  const response = await request.get(path, { headers });
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

test("E2E-01: a member of a trip reads it with its budget", async ({ request }) => {
  const trip = await createTrip(request);
  const alex = await join(request, trip, "Alex");
  const plain = await createTrip(request, J_NO_BUDGET);

  expect({
    creator: await read(request, `/api/trips/${trip.id}`, asCreator(trip)),
    member: await read(request, `/api/trips/${trip.id}`, asMember(alex)),
    membership: await read(request, `/api/join/membership/${trip.id}`, asMember(alex)),
    noBudget: await read(request, `/api/trips/${plain.id}`, asCreator(plain)),
  }).toStrictEqual({
    creator: { status: 200, body: { id: trip.id, ...J } },
    member: { status: 200, body: { id: trip.id, ...J } },
    membership: { status: 200, body: { id: trip.id, ...J } },
    noBudget: { status: 200, body: { id: plain.id, ...J_NO_BUDGET } },
  });
});

test("E2E-02: only a member reads a trip, and a deleted trip is gone", async ({ request }) => {
  const tripA = await createTrip(request);
  const tripB = await createTrip(request);
  const path = `/api/trips/${tripA.id}`;
  const notAMember = {
    status: 403,
    body: { error: "Not authorized.", code: "not-a-member" },
  };

  const noToken = await read(request, path);
  const otherCreator = await read(request, path, asCreator(tripB));

  expect({ noToken, otherCreator }).toEqual({
    noToken: notAMember,
    otherCreator: notAMember,
  });
  expect(JSON.stringify([noToken.body, otherCreator.body])).not.toContain(J.destinationCountry);

  const deleted = await request.delete(path, { headers: asCreator(tripA) });
  expect(deleted.status()).toBe(200);

  expect(await read(request, path, asCreator(tripA))).toEqual({
    status: 404,
    body: { error: "Trip not found.", code: "trip-gone" },
  });
});

test("E2E-03: a new trip with an unsupported country, dates or budget is refused", async ({
  request,
}) => {
  const post = async (data: Record<string, unknown>) => {
    const response = await request.post("/api/trips", { data });
    return { status: response.status(), body: (await response.json()) as unknown };
  };

  expect({
    endBeforeStart: await post({ ...J, startDate: "2026-10-01", endDate: "2026-09-30" }),
    budgetZero: await post({ ...J, budget: 0 }),
    budgetNegative: await post({ ...J, budget: -5 }),
    unknownCountry: await post({ ...J, destinationCountry: "Atlantis" }),
  }).toEqual({
    endBeforeStart: INVALID_TRIP,
    budgetZero: INVALID_TRIP,
    budgetNegative: INVALID_TRIP,
    unknownCountry: INVALID_TRIP,
  });

  const oneDay = await post({ ...J_NO_BUDGET, endDate: J_NO_BUDGET.startDate });
  expect(oneDay.status).toBe(201);
});

test("E2E-04: [guard] a link holder who has not joined is not told the budget", async ({
  request,
}) => {
  const trip = await createTrip(request);

  expect(await read(request, `/api/join/${trip.shareToken}`)).toStrictEqual({
    status: 200,
    body: { id: trip.id, ...J_NO_BUDGET },
  });
});
