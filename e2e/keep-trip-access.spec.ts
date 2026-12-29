import { test, expect, type APIRequestContext } from "@playwright/test";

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
