// A trip's own categories: adding, renaming and deleting them, and what that does to expenses.
import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from "@playwright/test";
import { randomBytes } from "node:crypto";
import { localDatabase } from "./support/database";
import {
  REMOVED,
  addExpense,
  reply,
  J,
  asCreator,
  asMember,
  button,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  openEditor,
  removeMember,
  seedDevice,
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
    error: "The categories have changed. Nothing was saved. Choose a category and save again.",
    code: "expense-category-changed",
  },
};

const INVALID = { status: 400, body: { error: "Invalid category data." } };

const listed = (...categories: string[]) => ({ status: 200, body: { categories } });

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
    remove: async (name: string) => reply(await request.delete(url, { headers, data: { name } })),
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

test("a member adds a category that only that trip lists", async ({ request }) => {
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

test("a blank, taken or too long name is refused", async ({ request }) => {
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

test("names already on expenses are listed without being stored", async ({ request }) => {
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

test("a rename rewrites every spelling on the expenses and nothing else", async ({ request }) => {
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

test("a rename or delete that cannot apply is refused", async ({ request }) => {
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

test("a deleted category stays on its expense and can come back", async ({ request }) => {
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

test("a deleted category is refused on a save that does not already hold it", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const e = await spendOn(request, trip, "Ski pass");
  const f = await spendOn(request, trip, "Food");
  expect(await ana.remove("Ski pass")).toEqual(listed());

  expect(await reply(await postExpense(request, trip, "Ski pass"))).toEqual(EXPENSE_CHANGED);
  expect(await readExpenses(request, trip)).toHaveLength(2);

  expect((await patchExpense(request, trip, e, { location: "Osaka" })).status).toBe(200);
  expect((await readExpenses(request, trip)).find((x) => x.id === e)).toMatchObject({
    category: "Ski pass",
    location: "Osaka",
  });

  expect(await patchExpense(request, trip, f, { category: "Ski pass" })).toEqual(EXPENSE_CHANGED);
  expect((await readExpenses(request, trip)).find((x) => x.id === f)).toMatchObject({
    category: "Food",
  });
});

test("a renamed category's old name is refused in any spelling", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  expect(await ana.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));

  expect(await reply(await postExpense(request, trip, "Ski pass"))).toEqual(EXPENSE_CHANGED);
  expect(await reply(await postExpense(request, trip, "SKI PASS"))).toEqual(EXPENSE_CHANGED);
  expect((await postExpense(request, trip, "Lift tickets")).status()).toBe(201);
  expect((await postExpense(request, trip, "Paddle")).status()).toBe(201);
  expect(await ana.list()).toEqual(listed("Lift tickets", "Paddle"));
});

test("an edit keeps a name that was only on the edited expense", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const expenseId = await spendOn(request, trip, "Souvenirs");

  expect((await patchExpense(request, trip, expenseId, { category: "Food" })).status).toBe(200);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Souvenirs"));
});

const DEFAULTS = ["Food", "Transport", "Accommodation", "Shopping", "Activities", "Others"];

const NONE_OF_ITS_OWN = "No custom categories yet.";

const UNREACHABLE = "Could not reach the server. Check your connection and try again.";

const categoriesPath = (trip: CreatedSharedTrip) => `/trips/${trip.shareToken}/categories`;

const screenHeading = (page: Page) =>
  page.getByRole("heading", { name: "Categories", exact: true });

/** The list item of one category on the screen. */
const categoryItem = (page: Page, name: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) });

/** The names of the listed categories, in order, without their buttons. */
const categoryNames = (page: Page) => page.getByRole("main").getByRole("listitem").locator("span");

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

test("the owner and a member open the trip's Categories screen", async ({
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
    await expect(device.getByText(NONE_OF_ITS_OWN, { exact: true })).toBeVisible();
  }
  await context.close();
});

test("a member adds a category, and a taken or blank name is refused", async ({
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

test("a member renames a category, and a name past expenses use is refused", async ({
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

test("a member deletes a category after confirming", async ({ page, request }) => {
  const trip = await createTrip(request, BY_ANA);
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  await openAsAna(page, trip);
  const remove = categoryItem(page, "Ski pass").getByRole("button", { name: "Delete" });
  const dialog = page.getByRole("dialog");

  await remove.click();
  await expect(dialog.getByRole("heading", { name: "Delete this category?" })).toBeVisible();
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

test("an add whose reply was lost is applied once when sent again", async ({ page, request }) => {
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

test("deleting a category someone else renamed changes nothing", async ({ page, request }) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  await openAsAna(page, trip);
  await expect(categoryItem(page, "Ski pass")).toBeVisible();
  expect(
    await categoriesOf(request, trip, asMember(ben)).rename("Ski pass", "Lift tickets")
  ).toEqual(listed("Lift tickets"));

  await categoryItem(page, "Ski pass").getByRole("button", { name: "Delete" }).click();
  await button(page, "Delete for everyone").click();

  await expect(
    page.getByRole("alert").filter({ hasText: "The categories have changed. Nothing was saved." })
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Lift tickets"]);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Lift tickets"));
});

test("a removed person is told, whatever they try to change", async ({ request, browser }) => {
  const trip = await createTrip(request, BY_ANA);
  const members: [Participant, string][] = [];
  for (const name of ["Ben", "Cara", "Dev"]) {
    members.push([await join(request, trip, name), name]);
  }
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(listed("Ski pass"));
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

test("a name already on expenses is renamed without changing any money", async ({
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
  expect(await readExpenses(request, trip)).toEqual([{ ...before[0], category: "Gifts" }]);
  expect(await readBalances(request, trip)).toEqual(balances);
});

test("a category someone else deleted can be added again from the same screen", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  await openAsAna(page, trip);
  await addOnScreen(page, "Ski pass");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categoryItem(page, "Ski pass")).toBeVisible();
  expect(await categoriesOf(request, trip, asMember(ben)).remove("Ski pass")).toEqual(listed());

  await addOnScreen(page, "Ski pass");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);

  await page.reload();
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);
  expect(await categoriesOf(request, trip).list()).toEqual(listed("Ski pass"));
});

const ADD_NEW = "+ Add New";

const SELECT_ONE = "Select a category";

const CHOOSE_AGAIN = EXPENSE_CHANGED.body.error;

/** The category choices of the record form or of the editor. */
const categorySelect = (page: Page) => page.getByLabel("Category", { exact: true });

const categoryOptions = (page: Page) => categorySelect(page).locator("option");

/** Every option of a form's category list, in order, with these names after the defaults. */
const choices = (...own: string[]) => [ADD_NEW, SELECT_ONE, ...DEFAULTS, ...own];

/** One field row of an expense's details. */
const detailRow = (page: Page, label: string, value: string) =>
  page.getByRole("listitem").filter({ hasText: new RegExp(`^${label}\\s*${value}$`) });

const recordPath = (trip: CreatedSharedTrip) => `/trips/${trip.shareToken}/expenses/new`;

/** Opens the record form on a device already seeded and waits for it to load. */
async function openRecordForm(page: Page, trip: CreatedSharedTrip): Promise<void> {
  await page.goto(recordPath(trip));
  await expect(button(page, "Save expense")).toBeVisible();
}

/** Fills the record form's other mandatory fields. */
async function fillRest(page: Page): Promise<void> {
  await page.getByLabel("Amount", { exact: true }).fill("1000");
  await page.getByLabel("Date").fill("2026-10-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Hanoi");
}

test("a category a member adds while recording is offered to everyone", async ({
  page,
  request,
  browser,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openRecordForm(page, trip);

  await categorySelect(page).selectOption({ label: ADD_NEW });
  await nameField(page).fill("Ski pass");
  await button(page, "Add").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(categorySelect(page)).toHaveValue("Ski pass");
  await fillRest(page);
  await button(page, "Save expense").click();
  await expect(detailRow(page, "Category", "Ski pass")).toHaveCount(1);
  const expensePath = new URL(page.url()).pathname;

  const context = await browser.newContext();
  const bensPage = await context.newPage();
  await seedDevice(bensPage, {
    joinedTrips: [joinedEntry(trip, ben, "Ben")],
    categories: [{ name: "Device only", isDefault: false }],
  });
  await bensPage.goto(expensePath);
  await expect(detailRow(bensPage, "Category", "Ski pass")).toHaveCount(1);
  await openRecordForm(bensPage, trip);
  await expect(categoryOptions(bensPage)).toHaveText(choices("Ski pass"));
  await bensPage.goto(categoriesPath(trip));
  await expect(categoryItem(bensPage, "Ski pass")).toBeVisible();
  await context.close();
});

test("a renamed or deleted category leaves the choices and stays on its expense", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  const ana = categoriesOf(request, trip);
  const asBen = categoriesOf(request, trip, asMember(ben));
  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const e = await spendOn(request, trip, "Ski pass");
  expect(await asBen.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));

  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openRecordForm(page, trip);
  await expect(categoryOptions(page)).toHaveText(choices("Lift tickets"));

  expect(await asBen.remove("Lift tickets")).toEqual(listed());
  await openRecordForm(page, trip);
  await expect(categoryOptions(page)).toHaveText(choices());

  await openEditor(page, trip, e);
  await expect(categoryOptions(page)).toHaveText(choices("Lift tickets"));
  await expect(categorySelect(page)).toHaveValue("Lift tickets");
  await page.getByLabel("Location").fill("Osaka");
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);
  await expect(detailRow(page, "Category", "Lift tickets")).toHaveCount(1);
  expect(await readExpenses(request, trip)).toMatchObject([
    { id: e, category: "Lift tickets", location: "Osaka" },
  ]);
});

test("a category deleted while recording is refused, and what was typed stays", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openRecordForm(page, trip);
  await categorySelect(page).selectOption("Ski pass");
  await fillRest(page);
  expect(await categoriesOf(request, trip, asMember(ben)).remove("Ski pass")).toEqual(listed());

  await button(page, "Save expense").click();

  await expect(page.getByRole("alert").filter({ hasText: CHOOSE_AGAIN })).toBeVisible();
  await expect(categoryOptions(page)).toHaveText(choices());
  await expect(categorySelect(page)).toHaveValue("");
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("1000");
  await expect(page.getByLabel("Date")).toHaveValue("2026-10-02");
  await expect(page.getByLabel("Payment method")).toHaveValue("Cash");
  await expect(page.getByLabel("Location")).toHaveValue("Hanoi");
  expect(await readExpenses(request, trip)).toEqual([]);

  await categorySelect(page).selectOption("Food");
  await button(page, "Save expense").click();
  await expect(detailRow(page, "Category", "Food")).toHaveCount(1);
  expect(await readExpenses(request, trip)).toMatchObject([
    { category: "Food", location: "Hanoi" },
  ]);
});

test("a re-save after a category change cannot overwrite another member's edit", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const e = await spendOn(request, trip, "Food");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openEditor(page, trip, e);
  await categorySelect(page).selectOption("Ski pass");
  await page.getByLabel("Location").fill("Hanoi");
  expect(
    await categoriesOf(request, trip, asMember(ben)).rename("Ski pass", "Lift tickets")
  ).toEqual(listed("Lift tickets"));

  // Ben's edit lands before the category re-read answers, while the editor is
  // still open: only the editor's own expense version can refuse the re-save.
  let bensEditSent = false;
  await page.route(`**/api/trips/${trip.id}/categories`, async (route) => {
    if (route.request().method() === "GET" && !bensEditSent) {
      bensEditSent = true;
      const patched = await request.patch(`/api/trips/${trip.id}/expenses/${e}`, {
        headers: asMember(ben),
        data: { location: "Hue" },
      });
      expect(patched.status()).toBe(200);
    }
    await route.continue();
  });

  await button(page, "Save changes").click();

  await expect(page.getByRole("alert").filter({ hasText: CHOOSE_AGAIN })).toBeVisible();
  await expect(categoryOptions(page)).toHaveText(choices("Lift tickets"));
  await expect(categorySelect(page)).toHaveValue("");
  await expect(page.getByLabel("Location")).toHaveValue("Hanoi");

  await categorySelect(page).selectOption("Lift tickets");
  await button(page, "Save changes").click();

  await expect(
    page.getByRole("alert").filter({ hasText: "This expense has changed. Nothing was saved." })
  ).toBeVisible();
  expect(await readExpenses(request, trip)).toMatchObject([
    { id: e, category: "Food", location: "Hue" },
  ]);
});

test("a form whose categories cannot load offers Retry", async ({ page, request }) => {
  const trip = await createTrip(request, BY_ANA);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  const url = `**/api/trips/${trip.id}/categories`;
  await page.route(url, (route) =>
    route.request().method() === "GET" ? route.abort() : route.continue()
  );

  await page.goto(recordPath(trip));
  await expect(
    page.getByRole("alert").filter({ hasText: "This trip could not be loaded." })
  ).toBeVisible();
  await expect(button(page, "Retry")).toBeVisible();
  await expect(button(page, "Save expense")).toHaveCount(0);
  await expect(categorySelect(page)).toHaveCount(0);

  await page.unroute(url);
  await button(page, "Retry").click();
  await expect(button(page, "Save expense")).toBeVisible();
  await expect(categoryOptions(page)).toHaveText(choices());
});

test("two spellings on expenses are one choice, and the editor keeps its own", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await spendOn(request, trip, "Souvenirs");
  const e = await spendOn(request, trip, "souvenirs");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openEditor(page, trip, e);

  await expect(categoryOptions(page)).toHaveText(choices("souvenirs"));
  await expect(categorySelect(page)).toHaveValue("souvenirs");
  await page.getByLabel("Location").fill("Osaka");
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);

  await expect(detailRow(page, "Category", "souvenirs")).toHaveCount(1);
  expect((await readExpenses(request, trip)).find((x) => x.id === e)).toMatchObject({
    category: "souvenirs",
    location: "Osaka",
  });
});

test("an edit open during a rename of capitals only keeps the new name", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const e = await spendOn(request, trip, "ski pass");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openEditor(page, trip, e);
  expect(await categoriesOf(request, trip).rename("ski pass", "Ski Pass")).toEqual(
    listed("Ski Pass")
  );

  await page.getByLabel("Location").fill("Osaka");
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);

  await expect(detailRow(page, "Category", "Ski Pass")).toHaveCount(1);
  expect(await readExpenses(request, trip)).toMatchObject([
    { id: e, category: "Ski Pass", location: "Osaka" },
  ]);
});

test("an edit open while its category is renamed and the old name added again keeps the new name", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const categories = categoriesOf(request, trip);
  expect(await categories.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  const e = await spendOn(request, trip, "Ski pass");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openEditor(page, trip, e);
  expect(await categories.rename("Ski pass", "Lift tickets")).toEqual(listed("Lift tickets"));
  expect(await categories.add("Ski pass", "k2")).toEqual(listed("Lift tickets", "Ski pass"));

  await page.getByLabel("Location").fill("Osaka");
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);

  await expect(detailRow(page, "Category", "Lift tickets")).toHaveCount(1);
  expect(await readExpenses(request, trip)).toMatchObject([
    { id: e, category: "Lift tickets", location: "Osaka" },
  ]);
});

// What a refused save keeps when the categories cannot be read again.

const CHOICES = ["+ Add New", "Select a category", ...DEFAULTS];

const categoriesUrl = (trip: CreatedSharedTrip) => `/api/trips/${trip.id}/categories`;

async function addSkiPass(request: APIRequestContext, trip: CreatedSharedTrip): Promise<void> {
  const response = await request.post(categoriesUrl(trip), {
    headers: asCreator(trip),
    data: { name: "Ski pass", retryKey: "k1" },
  });
  expect(response.status()).toBe(200);
}

async function deleteSkiPass(request: APIRequestContext, trip: CreatedSharedTrip): Promise<void> {
  const response = await request.delete(categoriesUrl(trip), {
    headers: asCreator(trip),
    data: { name: "Ski pass" },
  });
  expect(response.status()).toBe(200);
}

async function listCategories(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<string[]> {
  const response = await request.get(categoriesUrl(trip), { headers: asCreator(trip) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { categories: string[] }).categories;
}

const category = (page: Page) => page.getByLabel("Category", { exact: true });

const mainAlert = (page: Page, text: string) =>
  page.getByRole("main").getByRole("alert").filter({ hasText: text });

/** Aborts this page's category reads until the returned function is called. */
async function blockCategoryReads(page: Page, trip: CreatedSharedTrip): Promise<() => void> {
  let blocked = true;
  await page.route(`**${categoriesUrl(trip)}`, (route) =>
    blocked && route.request().method() === "GET" ? route.abort() : route.continue()
  );
  return () => {
    blocked = false;
  };
}

/** Presses a save button and waits for the category re-read it causes to fail. */
async function saveWithFailingReread(
  page: Page,
  trip: CreatedSharedTrip,
  label: string
): Promise<void> {
  const failed = page.waitForEvent("requestfailed", (sent) =>
    sent.url().endsWith(categoriesUrl(trip))
  );
  await button(page, label).click();
  await failed;
  // Nothing visible marks the end of a failed re-read: give a wrong reaction time to show.
  await page.waitForTimeout(1_000);
}

async function expectTypedInput(page: Page, location: string): Promise<void> {
  await expect(mainAlert(page, CHOOSE_AGAIN)).toBeVisible();
  await expect(page.getByText(/This trip could not be loaded/)).toHaveCount(0);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("1000");
  await expect(page.getByLabel("Date")).toHaveValue("2026-10-02");
  await expect(page.getByLabel("Payment method")).toHaveValue("Cash");
  await expect(page.getByLabel("Location")).toHaveValue(location);
}

test("a refused new expense stays typed when the category re-read fails", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await addSkiPass(request, trip);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expect(button(page, "Save expense")).toBeVisible({ timeout: 20_000 });
  await category(page).selectOption("Ski pass");
  await page.getByLabel("Amount", { exact: true }).fill("1000");
  await page.getByLabel("Date").fill("2026-10-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Hanoi");
  await deleteSkiPass(request, trip);
  const unblock = await blockCategoryReads(page, trip);

  await saveWithFailingReread(page, trip, "Save expense");

  await expectTypedInput(page, "Hanoi");
  await expect(category(page)).toHaveValue("Ski pass");

  unblock();
  await button(page, "Save expense").click();

  await expect(category(page).locator("option")).toHaveText(CHOICES);
  await expect(category(page)).toHaveValue("");
  await expectTypedInput(page, "Hanoi");
});

test("a refused edit stays typed when the category re-read fails", async ({ page, request }) => {
  const trip = await createTrip(request, BY_ANA);
  await addSkiPass(request, trip);
  const expenseId = await addExpense(request, trip);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openEditor(page, trip, expenseId);
  await category(page).selectOption("Ski pass");
  await page.getByLabel("Location").fill("Hanoi");
  await deleteSkiPass(request, trip);
  const unblock = await blockCategoryReads(page, trip);

  await saveWithFailingReread(page, trip, "Save changes");

  await expectTypedInput(page, "Hanoi");
  await expect(category(page)).toHaveValue("Ski pass");

  unblock();
  await button(page, "Save changes").click();

  await expect(category(page).locator("option")).toHaveText(CHOICES);
  await expect(category(page)).toHaveValue("");
  await expectTypedInput(page, "Hanoi");
});

test("a category retry key longer than 100 characters is refused", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const add = (retryKey: string) =>
    request.post(categoriesUrl(trip), {
      headers: asCreator(trip),
      data: { name: "Ski pass", retryKey },
    });

  const tooLong = await add("k".repeat(101));

  expect(tooLong.status()).toBe(400);
  expect(await tooLong.json()).toEqual({ error: "Invalid category data." });
  expect(await listCategories(request, trip)).toEqual([]);

  expect((await add("k".repeat(100))).status()).toBe(200);
  expect(await listCategories(request, trip)).toEqual(["Ski pass"]);
});

// Random, so that the database cannot compress it into an index entry that fits.
const overLong = () => randomBytes(2000).toString("hex");

test("a category longer than the limit is refused on an expense, and a stored one stops nothing", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  const expenseId = await spendOn(request, trip, "Food");

  const refused = { status: 400, body: { error: "Invalid expense data." } };
  expect(await reply(await postExpense(request, trip, overLong()))).toEqual(refused);
  expect(await patchExpense(request, trip, expenseId, { category: overLong() })).toEqual(refused);

  // One stored before there was a limit.
  const stored = overLong();
  const database = await localDatabase();
  try {
    await database.expense.update({ where: { id: expenseId }, data: { category: stored } });
  } finally {
    await database.$disconnect();
  }

  expect(await ana.add("Ski pass", "k1")).toEqual(listed("Ski pass"));
  await spendOn(request, trip, "Boat");
  expect(await ana.list()).toEqual(listed("Boat", "Ski pass"));
  const kept = await patchExpense(request, trip, expenseId, {
    category: stored,
    location: "Osaka",
  });
  expect(kept.status).toBe(200);
});

test("an older category read that answers late does not replace a newer list", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await addSkiPass(request, trip);
  const expenseId = await addExpense(request, trip);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await openEditor(page, trip, expenseId);
  await category(page).selectOption("Ski pass");
  await deleteSkiPass(request, trip);

  // The re-read after the refusal answers with the list of this moment, but late.
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = false;
  let answered = false;
  await page.route(`**/api/trips/${trip.id}/categories`, async (route) => {
    if (held) return route.continue();
    held = true;
    const response = await route.fetch();
    await released;
    await route.fulfill({ response });
    answered = true;
  });
  await button(page, "Save changes").click();
  await expect.poll(() => held).toBe(true);

  expect((await categoriesOf(request, trip).add("Gifts", "k9")).status).toBe(200);
  // Someone else edits the expense, so the next save makes the screen read again.
  expect((await patchExpense(request, trip, expenseId, { location: "Osaka" })).status).toBe(200);
  await category(page).selectOption("Food");
  await page.getByLabel("Location").fill("Hanoi");
  await button(page, "Save changes").click();
  await expect(page.getByText("This expense has changed. Nothing was saved.")).toBeVisible();
  await expect(button(page, "Edit expense")).toBeEnabled();

  release();
  await expect.poll(() => answered).toBe(true);
  await page.waitForTimeout(500);
  await button(page, "Edit expense").click();
  await expect(category(page).locator("option", { hasText: "Gifts" })).toHaveCount(1);
});

test("a name someone else added meanwhile is listed when it is refused as taken", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  await openAsAna(page, trip);
  await expect(categoryNames(page)).toHaveText(DEFAULTS);
  expect(await categoriesOf(request, trip).add("Ski pass", "k1")).toEqual(listed("Ski pass"));

  await addOnScreen(page, "ski pass");

  await expect(
    page.getByRole("dialog").getByText("This category already exists.")
  ).toBeVisible();
  await expect(categoryNames(page)).toHaveText([...DEFAULTS, "Ski pass"]);
});

test("a list read while a category is renamed does not hold both names", async ({ request }) => {
  const trip = await createTrip(request, BY_ANA);
  const ana = categoriesOf(request, trip);
  expect(await ana.add("Snacks", "k1")).toEqual(listed("Snacks"));
  await spendOn(request, trip, "Snacks");

  const database = await localDatabase();
  let pending: ReturnType<typeof ana.list> | undefined;
  try {
    // The read stops between the categories and the expenses; the rename lands there.
    await database.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe('LOCK TABLE "Expense" IN ACCESS EXCLUSIVE MODE');
        pending = ana.list();
        await expect
          .poll(async () => {
            const rows = await database.$queryRawUnsafe<{ waiting: number }[]>(
              `SELECT count(*)::int AS waiting FROM pg_locks
               WHERE NOT granted AND relation = '"Expense"'::regclass`
            );
            return rows[0].waiting;
          })
          .toBeGreaterThan(0);
        await tx.tripCategory.updateMany({
          where: { tripId: trip.id, key: "snacks" },
          data: { name: "Treats", key: "treats" },
        });
        await tx.expense.updateMany({ where: { tripId: trip.id }, data: { category: "Treats" } });
      },
      { timeout: 8_000 }
    );
  } finally {
    await database.$disconnect();
  }

  expect([listed("Snacks"), listed("Treats")]).toContainEqual(await pending);
});

test("an add sent again after its category was deleted or renamed is not called done", async ({
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const categories = categoriesOf(request, trip);
  await categories.add("Ski pass", "k1");
  await categories.remove("Ski pass");
  expect(await categories.add("Ski pass", "k1")).toEqual(CHANGED);
  await categories.add("Visa", "k2");
  await categories.rename("Visa", "Permit");
  expect(await categories.add("Visa", "k2")).toEqual(CHANGED);
  expect(await categories.list()).toEqual(listed("Permit"));
});
