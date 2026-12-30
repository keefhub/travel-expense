import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  J,
  asCreator,
  asMember,
  button,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  storedJoined,
  type CreatedSharedTrip,
  type Participant,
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

const DEFAULTS = ["Food", "Transport", "Accommodation", "Shopping", "Activities", "Others"];
const NONE_OF_ITS_OWN =
  "No custom categories yet. Add one from the record-expense page.";
const UNREACHABLE =
  "Could not reach the server. Check your connection and try again.";
const REMOVED = "You have been removed from this trip.";

const categoriesPath = (trip: CreatedSharedTrip) =>
  `/trips/${trip.shareToken}/categories`;

const screenHeading = (page: Page) =>
  page.getByRole("heading", { name: "Categories", exact: true });

/** The list item of one category on the screen. */
const categoryItem = (page: Page, name: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });

/** The names of the listed categories, in order, without their buttons. */
const categoryNames = (page: Page) =>
  page.getByRole("main").getByRole("listitem").locator("span");

const nameField = (page: Page) => page.getByLabel("Category name");

async function openAsAna(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(categoriesPath(trip));
  await expect(categoryItem(page, "Food")).toBeVisible();
}

/** A second device, on the categories screen as the given member. */
async function memberDevice(
  browser: Browser,
  trip: CreatedSharedTrip,
  member: Participant,
  name: string
): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, member, name)] });
  await page.goto(categoriesPath(trip));
  await expect(categoryItem(page, "Food")).toBeVisible();
  return page;
}

/** Opens the "Add category" window, types the name and presses "Add". */
async function addOnScreen(page: Page, name: string): Promise<void> {
  await button(page, "Add category").click();
  await nameField(page).fill(name);
  await button(page, "Add").click();
}

test("E2E-13: the owner and a member open the trip's Categories screen", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  const context = await browser.newContext();
  const bensPage = await context.newPage();
  await seedDevice(bensPage, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });

  for (const device of [page, bensPage]) {
    await device.goto(`/trips/${trip.shareToken}`);
    await device
      .getByRole("navigation", { name: "Trip" })
      .getByRole("link", { name: "Categories" })
      .click();

    await expect(device).toHaveURL(categoriesPath(trip));
    await expect(screenHeading(device)).toBeVisible();
    await expect(categoryNames(device)).toHaveText(DEFAULTS);
    await expect(button(device, "Rename")).toHaveCount(0);
    await expect(button(device, "Delete")).toHaveCount(0);
    await expect(device.getByText(NONE_OF_ITS_OWN)).toBeVisible();
  }
  await context.close();
});

test("E2E-14: a member adds a category, and a taken or blank name is refused", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await openAsAna(page, trip);

  await addOnScreen(page, "Ski pass");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const added = categoryItem(page, "Ski pass");
  await expect(added.getByRole("button", { name: "Rename" })).toBeVisible();
  await expect(added.getByRole("button", { name: "Delete" })).toBeVisible();

  await addOnScreen(page, "food");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("This category already exists.")).toBeVisible();

  await nameField(page).fill("   ");
  await button(page, "Add").click();
  await expect(dialog.getByText("Enter a category name.")).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Ski pass"));
});

test("E2E-15: a member renames a category, and a name past expenses use is refused", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  await spendOn(request, trip, "Boat");
  expect(await ana.remove("Boat")).toEqual(listed("Ski pass"));
  await openAsAna(page, trip);

  await categoryItem(page, "Ski pass").getByRole("button", { name: "Rename" }).click();
  await nameField(page).fill("Boat");
  await button(page, "Save").click();
  await expect(page.getByText("Past expenses already use this name.")).toBeVisible();
  await expect(nameField(page)).toHaveValue("Boat");

  await nameField(page).fill("Lift tickets");
  await button(page, "Save").click();
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Lift tickets"]);

  await page.reload();
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Lift tickets"]);
});

test("E2E-16: a member deletes a category after confirming", async ({ page, request }) => {
  const trip = await createTrip(request, BY_ANA);
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(
    listed("Ski pass")
  );
  await openAsAna(page, trip);
  const remove = categoryItem(page, "Ski pass").getByRole("button", { name: "Delete" });
  const dialog = page.getByRole("dialog");

  await remove.click();
  await expect(
    dialog.getByRole("heading", { name: "Delete this category?" })
  ).toBeVisible();
  await expect(
    dialog.getByText(
      '"Ski pass" is deleted for everyone on this trip. Past expenses still show it.'
    )
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(categoryItem(page, "Ski pass")).toBeVisible();

  await remove.click();
  await dialog.getByRole("button", { name: "Delete for everyone" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(categoryNames(page)).toHaveText(DEFAULTS);

  await page.reload();
  await expect(categoryNames(page)).toHaveText(DEFAULTS);
});

test("E2E-17: an add whose reply was lost is applied once when sent again", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await openAsAna(page, trip);
  let dropped = false;
  await page.route(`**/api/trips/${trip.id}/categories`, async (route) => {
    if (route.request().method() !== "POST" || dropped) return route.continue();
    dropped = true;
    await route.fetch();
    await route.abort();
  });

  await addOnScreen(page, "Ski pass");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(UNREACHABLE)).toBeVisible();
  await expect(nameField(page)).toHaveValue("Ski pass");

  await button(page, "Add").click();
  await expect(dialog).toHaveCount(0);
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);
  await expect(page.getByText("This category already exists.")).toHaveCount(0);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Ski pass"));
});

test("E2E-18: deleting a category someone else renamed changes nothing", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(
    listed("Ski pass")
  );
  await openAsAna(page, trip);
  await expect(categoryItem(page, "Ski pass")).toBeVisible();
  expect(
    await categoriesOf(request, trip, asMember(ben)).rename("Ski pass", "Lift tickets")
  ).toEqual(listed("Lift tickets"));

  await categoryItem(page, "Ski pass").getByRole("button", { name: "Delete" }).click();
  await button(page, "Delete for everyone").click();

  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "The categories have changed. Nothing was saved." })
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Lift tickets"]);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Lift tickets"));
});

test("E2E-19: a removed person is told, whatever they try to change", async ({
  request,
  browser,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const members: [Participant, string][] = [];
  for (const name of ["Ben", "Cara", "Dev"]) {
    members.push([await join(request, trip, name), name]);
  }
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(
    listed("Ski pass")
  );
  const pages: Page[] = [];
  for (const [member, name] of members) {
    const device = await memberDevice(browser, trip, member, name);
    await expect(categoryItem(device, "Ski pass")).toBeVisible();
    pages.push(device);
  }
  for (const [member] of members) await removeMember(request, trip, member);
  const [adder, renamer, deleter] = pages;

  await addOnScreen(adder, "Boat");

  await categoryItem(renamer, "Ski pass").getByRole("button", { name: "Rename" }).click();
  await nameField(renamer).fill("Snow");
  await button(renamer, "Save").click();

  await categoryItem(deleter, "Ski pass").getByRole("button", { name: "Delete" }).click();
  await button(deleter, "Delete for everyone").click();

  for (const device of pages) {
    await expect(device.getByRole("alert").filter({ hasText: REMOVED })).toBeVisible();
    await expect(device.getByText("Ski pass")).toHaveCount(0);
    await expect(device.getByText("Food", { exact: true })).toHaveCount(0);
  }
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Ski pass"));
  for (const device of pages) await device.context().close();
});

test("E2E-20: a screen that cannot load offers Retry and keeps the membership", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });
  const url = `**/api/trips/${trip.id}/categories`;
  await page.route(url, (route) =>
    route.request().method() === "GET" ? route.abort() : route.continue()
  );

  await page.goto(categoriesPath(trip));
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "This trip could not be loaded. Could not reach the server. Check your internet connection and try again.",
    })
  ).toBeVisible();
  await expect(screenHeading(page)).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(0);
  expect(await storedJoined(page)).toStrictEqual([joinedEntry(trip, ben, "Ben")]);

  await page.unroute(url);
  await button(page, "Retry").click();
  await expect(categoryNames(page)).toHaveText(DEFAULTS);
});

test("E2E-21: a name already on expenses is renamed without changing any money", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  const spent = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 1000,
      currency: "JPY",
      category: "Souvenirs",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [
        { participantId: null, amount: 500 },
        { participantId: ben.participantId, amount: 500 },
      ],
    },
  });
  expect(spent.status()).toBe(201);
  const settled = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers: asMember(ben),
    data: { fromId: ben.participantId, toId: null, amount: 200 },
  });
  expect(settled.status()).toBe(200);
  const balances = await readBalances(request, trip);
  const before = await readExpenses(request, trip);
  expect(before).toHaveLength(1);
  await openAsAna(page, trip);

  const old = categoryItem(page, "Souvenirs");
  await expect(old.getByRole("button", { name: "Delete" })).toBeVisible();
  await old.getByRole("button", { name: "Rename" }).click();
  await nameField(page).fill("Gifts");
  await button(page, "Save").click();

  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Gifts"]);
  expect(await readExpenses(request, trip)).toEqual([
    { ...before[0], category: "Gifts" },
  ]);
  expect(await readBalances(request, trip)).toEqual(balances);
});

test("E2E-28: a category someone else deleted can be added again from the same screen", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  await openAsAna(page, trip);
  await addOnScreen(page, "Ski pass");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categoryItem(page, "Ski pass")).toBeVisible();
  expect(await categoriesOf(request, trip, asMember(ben)).remove("Ski pass")).toEqual(
    listed()
  );

  await addOnScreen(page, "Ski pass");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);

  await page.reload();
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Ski pass"));
});
