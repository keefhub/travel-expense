import { test, expect, type APIRequestContext, type APIResponse } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  J,
  asCreator,
  asMember,
  createTrip,
  join,
  removeMember,
  type CreatedSharedTrip,
  type TripData,
} from "./support/sharedTrips";

const BY_ANA: TripData & { creatorName: string } = { ...J, creatorName: "Ana" };

const EXISTS = {
  status: 409,
  body: { error: "This category already exists.", code: "category-exists" },
};
const IN_USE = {
  status: 409,
  body: { error: "Past expenses already use this name.", code: "category-in-use" },
};
const CHANGED = {
  status: 409,
  body: {
    error: "The categories have changed. Nothing was saved.",
    code: "category-changed",
  },
};
const EXPENSE_CHANGED = {
  status: 409,
  body: {
    error:
      "The categories have changed. Nothing was saved. Choose a category and save again.",
    code: "expense-category-changed",
  },
};
const INVALID = { status: 400, body: { error: "Invalid category data." } };
const NOT_A_MEMBER = {
  status: 403,
  body: { error: "Not authorized.", code: "not-a-member" },
};

const listed = (...categories: string[]) => ({ status: 200, body: { categories } });

// The status and body of a reply. A body that is not JSON is kept as text, so a
// missing route shows up in the diff instead of as a parse error.
async function reply(response: APIResponse): Promise<{ status: number; body: unknown }> {
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

/** The category calls of one trip, by the creator unless other headers are given. */
function categoriesOf(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  headers: Record<string, string> = asCreator(trip)
) {
  const url = `/api/trips/${trip.id}/categories`;
  return {
    list: async () => reply(await request.get(url, { headers })),
    add: async (name: string, retryKey: string) =>
      reply(await request.post(url, { headers, data: { name, retryKey } })),
    rename: async (from: string, to: string) =>
      reply(await request.patch(url, { headers, data: { from, to } })),
    remove: async (name: string) =>
      reply(await request.delete(url, { headers, data: { name } })),
  };
}

/** Sends an expense of 1000 JPY under `category`, which the creator paid and owes. */
function postExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  category: string
): Promise<APIResponse> {
  return request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 1000,
      currency: "JPY",
      category,
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [{ participantId: null, amount: 1000 }],
    },
  });
}

/** The same expense, which must be saved. Returns its id. */
async function spendOn(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  category: string
): Promise<string> {
  const response = await postExpense(request, trip, category);
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** Changes the named fields of an expense, as the creator. */
async function patchExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  expenseId: string,
  data: { category?: string; location?: string }
): Promise<{ status: number; body: unknown }> {
  return reply(
    await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
      headers: asCreator(trip),
      data,
    })
  );
}

interface ReadExpense {
  id: string;
  amount: number;
  category: string;
  location: string;
  version: number;
  editedByName?: string;
  payers: unknown[];
  shares: unknown[];
}

async function readExpenses(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<ReadExpense[]> {
  const response = await request.get(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { expenses: ReadExpense[] }).expenses;
}

async function readBalances(request: APIRequestContext, trip: CreatedSharedTrip) {
  const result = await reply(
    await request.get(`/api/trips/${trip.id}/balances`, { headers: asCreator(trip) })
  );
  expect(result.status).toBe(200);
  return result.body;
}

test("E2E-01: a member adds a category that only that trip lists", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  const other = await createTrip(request);
  const ana = categoriesOf(request, trip);

  expect(await ana.list()).toEqual(listed());
  expect(await categoriesOf(request, trip, asMember(ben)).add(" Ski pass ", "k1")).toEqual(
    listed("Ski pass")
  );
  expect(await ana.list()).toEqual(listed("Ski pass"));
  expect(await categoriesOf(request, other).list()).toEqual(listed());
});

test("E2E-02: an add sent again with its retry key is applied once", async ({ request }) => {
  const ana = categoriesOf(request, await createTrip(request, BY_ANA));

  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  expect(await ana.add("Ski pass", "k2")).toEqual(EXISTS);
});

test("E2E-03: a blank, taken or too long name is refused", async ({ request }) => {
  const ana = categoriesOf(request, await createTrip(request, BY_ANA));
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));

  expect(await ana.add("   ", "k2")).toEqual({
    status: 400,
    body: { error: "Enter a category name." },
  });
  expect(await ana.add(" ski PASS ", "k3")).toEqual(EXISTS);
  expect(await ana.add("food", "k4")).toEqual(EXISTS);
  expect(await ana.add("a".repeat(51), "k5")).toEqual({
    status: 400,
    body: { error: "Category names can be at most 50 characters." },
  });
  expect(await ana.add("a".repeat(50), "k6")).toEqual(listed("a".repeat(50), "Ski pass"));
  expect(await ana.list()).toEqual(listed("a".repeat(50), "Ski pass"));
});

test("E2E-04: names already on expenses are listed without being stored", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await spendOn(request, trip, "Souvenirs");
  await spendOn(request, trip, "souvenirs");
  await spendOn(request, trip, "food");

  const database = await localDatabase();
  try {
    // Each expense write stores the names already there, so drop those rows to
    // start from expenses saved before the table existed.
    await database.$executeRaw`DELETE FROM "TripCategory" WHERE "tripId" = ${trip.id}`;

    expect(await categoriesOf(request, trip).list()).toEqual(listed("Souvenirs"));

    // Raw SQL, so the file typechecks before the client knows the table.
    expect(
      await database.$queryRaw`SELECT "id" FROM "TripCategory" WHERE "tripId" = ${trip.id}`
    ).toEqual([]);
  } finally {
    await database.$disconnect();
  }
});

test("E2E-05: a rename rewrites every spelling on the expenses and nothing else", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  await spendOn(request, trip, "Ski pass");
  await spendOn(request, trip, "Ski pass");
  await spendOn(request, trip, "ski pass");
  const before = await readExpenses(request, trip);
  const balances = await readBalances(request, trip);

  const asBen = categoriesOf(request, trip, asMember(ben));
  expect(await asBen.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));
  expect(await asBen.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));

  const after = await readExpenses(request, trip);
  expect(after).toHaveLength(3);
  expect(after).toEqual(before.map((e) => ({ ...e, category: "Lift tickets" })));
  for (const expense of after) {
    expect(expense.version).toBe(0);
    expect(expense.editedByName).toBeUndefined();
  }
  expect(await ana.list()).toEqual(listed("Lift tickets"));
  expect(await readBalances(request, trip)).toEqual(balances);
});

test("E2E-06: a rename or delete that cannot apply is refused", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  expect(await ana.add("Boat", "k2")).toEqual(listed("Boat", "Ski pass"));
  await spendOn(request, trip, "Boat");
  expect(await ana.remove("Boat")).toEqual(listed("Ski pass"));

  expect(await ana.rename("Ski pass", "Boat")).toEqual(IN_USE);
  expect(await ana.rename("Ski pass", "food")).toEqual(EXISTS);
  expect(await ana.rename("Nope", "Snow")).toEqual(CHANGED);
  expect(await ana.rename("Food", "Snow")).toEqual(INVALID);
  expect(await ana.remove("Food")).toEqual(INVALID);
  expect(await ana.list()).toEqual(listed("Ski pass"));
  expect(await ana.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));
  expect(await ana.rename("Ski pass", "Snow")).toEqual(CHANGED);
  expect(await ana.list()).toEqual(listed("Lift tickets"));
});

test("E2E-07: a deleted category stays on its expense and can come back", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const expenseId = await spendOn(request, trip, "Ski pass");
  expect(await ana.add("Boat", "k2")).toEqual(listed("Boat", "Ski pass"));
  expect(await ana.remove("Boat")).toEqual(listed("Ski pass"));

  expect(await ana.remove("Ski pass")).toEqual(listed());
  expect(await ana.remove("Ski pass")).toEqual(listed());
  const [expense] = await readExpenses(request, trip);
  expect(expense).toMatchObject({ id: expenseId, category: "Ski pass" });

  expect(await ana.add("ski pass", "k3")).toEqual(listed("ski pass"));
  expect(await ana.rename("ski pass", "Boat")).toEqual(listed("Boat"));
  expect(await ana.remove("ski pass")).toEqual(CHANGED);
});

test("E2E-08: a change of capitals alone renames the category", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const expenseId = await spendOn(request, trip, "ski pass");

  expect(await categoriesOf(request, trip).rename("ski pass", "Ski Pass")).toEqual(
    listed("Ski Pass")
  );
  const [expense] = await readExpenses(request, trip);
  expect(expense).toMatchObject({ id: expenseId, category: "Ski Pass" });
});

test("E2E-09: a removed person and a stranger can neither read nor change categories", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const other = await createTrip(request);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const cara = await join(request, trip, "Cara");
  await removeMember(request, trip, cara);

  const asCara = categoriesOf(request, trip, asMember(cara));
  const refused = [
    await asCara.list(),
    await asCara.add("Boat", "k2"),
    await asCara.rename("Ski pass", "Boat"),
    await asCara.remove("Ski pass"),
    await categoriesOf(request, trip, asCreator(other)).list(),
  ];
  for (const result of refused) {
    expect(result).toEqual(NOT_A_MEMBER);
    expect(JSON.stringify(result.body)).not.toContain("Ski pass");
  }
  expect(await ana.list()).toEqual(listed("Ski pass"));
});

test("E2E-10: a deleted category is refused on a save that does not already hold it", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const e = await spendOn(request, trip, "Ski pass");
  const f = await spendOn(request, trip, "Food");
  expect(await ana.remove("Ski pass")).toEqual(listed());

  expect(await reply(await postExpense(request, trip, "Ski pass"))).toEqual(
    EXPENSE_CHANGED
  );
  expect(await readExpenses(request, trip)).toHaveLength(2);

  expect((await patchExpense(request, trip, e, { location: "Osaka" })).status).toBe(200);
  expect((await readExpenses(request, trip)).find((x) => x.id === e)).toMatchObject({
    category: "Ski pass",
    location: "Osaka",
  });

  expect(await patchExpense(request, trip, f, { category: "Ski pass" })).toEqual(
    EXPENSE_CHANGED
  );
  expect((await readExpenses(request, trip)).find((x) => x.id === f)).toMatchObject({
    category: "Food",
  });
});

test("E2E-11: a renamed category's old name is refused in any spelling", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  expect(await ana.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));

  expect(await reply(await postExpense(request, trip, "Ski pass"))).toEqual(
    EXPENSE_CHANGED
  );
  expect(await reply(await postExpense(request, trip, "SKI PASS"))).toEqual(
    EXPENSE_CHANGED
  );
  expect((await postExpense(request, trip, "Lift tickets")).status()).toBe(201);
  expect((await postExpense(request, trip, "Paddle")).status()).toBe(201);
  expect(await ana.list()).toEqual(listed("Lift tickets", "Paddle"));
});

test("E2E-12: an edit keeps a name that was only on the edited expense", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const expenseId = await spendOn(request, trip, "Souvenirs");

  expect((await patchExpense(request, trip, expenseId, { category: "Food" })).status).toBe(
    200
  );
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Souvenirs"));
});
