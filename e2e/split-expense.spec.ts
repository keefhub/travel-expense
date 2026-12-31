// Splitting an expense: even and exact parts, and the parts of people who have left.
import { test, expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { localDatabase } from "./support/database";
import {
  SG,
  alertWith,
  asCreator,
  button,
  createTrip,
  expectBalances,
  fillRecordForm,
  join,
  joinNamed,
  joinedEntry,
  part,
  removeMember,
  seedDevice,
  setRate,
  spend,
  type CreatedSharedTrip,
  type NamedMember,
} from "./support/sharedTrips";

test.describe.configure({ timeout: 120_000 });

const MEMBERS_CHANGED =
  "The people on this trip have changed. Nothing was saved. Check the split and save again.";

const SPLIT_SUM = "The amounts must add up to the total.";

type ShareBody = ReturnType<typeof part>;

interface SplitBody {
  payerParticipantId: string | null;
  shares: ShareBody[];
}

interface Group {
  trip: CreatedSharedTrip;
  ana: NamedMember;
  ben: NamedMember;
  chen: NamedMember;
}

/** A trip in dollars with Ana, Ben and Chen. */
async function createGroup(request: APIRequestContext): Promise<Group> {
  const trip = await createTrip(request, SG);
  const ana = await joinNamed(request, trip, "Ana");
  const ben = await joinNamed(request, trip, "Ben");
  const chen = await joinNamed(request, trip, "Chen");
  return { trip, ana, ben, chen };
}

/** Ana paid 30 and Ana, Ben and Chen owe 10 each. */
const addThirty = (request: APIRequestContext, { trip, ana, ben, chen }: Group) =>
  spend(request, trip, "SGD", ana, [part(ana, 10), part(ben, 10), part(chen, 10)]);

// The same split as the server answers it.
function evenThree({ ana, ben, chen }: Group): SplitBody {
  return {
    payerParticipantId: ana.participantId,
    shares: [ana, ben, chen].map((p) => ({ participantId: p.participantId, amount: 10 })),
  };
}

async function patchSplit(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  expenseId: string,
  split: SplitBody
) {
  const response = await request.patch(`/api/trips/${trip.id}/expenses/${expenseId}`, {
    headers: asCreator(trip),
    data: split,
  });
  return { status: response.status(), body: (await response.json()) as unknown };
}

// The payer and split with the shares in a fixed order.
function sortedSplit({ payerParticipantId, shares }: SplitBody): SplitBody {
  return {
    payerParticipantId,
    shares: shares
      .map(({ participantId, amount }) => ({ participantId, amount }))
      .sort((a, b) => String(a.participantId).localeCompare(String(b.participantId))),
  };
}

async function storedSplit(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  expenseId: string
): Promise<SplitBody> {
  const response = await request.get(`/api/trips/${trip.id}/expenses/${expenseId}`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const { expense } = (await response.json()) as { expense: SplitBody };
  return sortedSplit(expense);
}

// The expense screen's own container: the heading sits in an inner wrapper.
function expenseDetail(page: Page): Locator {
  return page.getByRole("heading", { name: "Expense details" }).locator("..").locator("..");
}

// Seeds a participant's device and opens one expense.
async function openExpense(
  page: Page,
  trip: CreatedSharedTrip,
  who: NamedMember,
  expenseId: string
): Promise<Locator> {
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, who, who.name, SG)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  const detail = expenseDetail(page);
  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible({
    timeout: 30_000,
  });
  return detail;
}

// The view split lists exactly these people and amounts, in any order.
async function expectSplit(page: Page, split: Record<string, string>): Promise<void> {
  const rows = expenseDetail(page)
    .getByText("Split", { exact: true })
    .locator("..")
    .getByRole("listitem");
  await expect(rows).toHaveCount(Object.keys(split).length, { timeout: 30_000 });
  for (const [name, amount] of Object.entries(split)) {
    await expect(rows.filter({ hasText: name })).toContainText(amount);
  }
}

async function expectPayer(page: Page, name: string): Promise<void> {
  await expect(
    expenseDetail(page)
      .getByRole("listitem")
      .filter({ has: page.getByText("Payer", { exact: true }) })
  ).toContainText(name);
}

// A departed person's editor row, in the "Split among" block: name and amount,
// with nothing to tick or fill.
async function expectDepartedRow(page: Page, name: string, amount: string): Promise<void> {
  const block = expenseDetail(page).getByText("Split among", { exact: true }).locator("..");
  await expect(block).toContainText(new RegExp(`${name}\\s*${amount.replace(".", "\\.")}`));
  await expect(block.getByRole("checkbox", { name, exact: true })).toHaveCount(0);
  await expect(block.getByRole("textbox", { name: `${name} share` })).toHaveCount(0);
}

/** The record screen on Ana's device, filled in with an amount and split between all four. */
async function openRecord(page: Page, { trip, ana }: Group, amount: string): Promise<void> {
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ana, "Ana", SG)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(4, { timeout: 30_000 });
  await expect(page.getByRole("radio", { name: "Even" })).toBeChecked();
  await fillRecordForm(page, amount);
}

const tick = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });

test("an even split gives the odd cent away and adds up to the total", async ({
  page,
  request,
}) => {
  await openRecord(page, await createGroup(request), "10");
  await tick(page, "Trip creator").uncheck();

  await button(page, "Save expense").click();

  const rows = expenseDetail(page)
    .getByText("Split", { exact: true })
    .locator("..")
    .getByRole("listitem");
  await expect(rows).toHaveCount(3, { timeout: 30_000 });
  const amounts = (await rows.allTextContents()).map((text) => /[\d.]+$/.exec(text)?.[0]);
  expect(amounts.sort()).toEqual(["3.33", "3.33", "3.34"]);
});

test("exact parts are saved as entered, and refused until they add up or while nobody shares", async ({
  page,
  request,
}) => {
  await openRecord(page, await createGroup(request), "30");
  await page.getByRole("radio", { name: "Exact amount" }).check();
  await tick(page, "Trip creator").uncheck();
  await tick(page, "Chen").uncheck();
  await page.getByLabel("Ana share").fill("15.00");
  await page.getByLabel("Ben share").fill("10.00");
  await button(page, "Save expense").click();
  await expect(alertWith(page, SPLIT_SUM)).toBeVisible();

  await tick(page, "Ana").uncheck();
  await tick(page, "Ben").uncheck();
  await button(page, "Save expense").click();
  await expect(alertWith(page, "at least one participant")).toBeVisible();
  await expect(page).toHaveURL(/\/expenses\/new$/);

  await tick(page, "Ana").check();
  await tick(page, "Ben").check();
  await page.getByLabel("Ana share").fill("20.00");
  await page.getByLabel("Ben share").fill("10.00");
  await button(page, "Save expense").click();
  await expectSplit(page, { Ana: "20.00", Ben: "10.00" });
});

test("changing the split method starts the parts again", async ({ page, request }) => {
  await openRecord(page, await createGroup(request), "40");
  const anaShare = page.getByLabel("Ana share");
  await expect(anaShare).toHaveCount(0);

  await page.getByRole("radio", { name: "Exact amount" }).check();
  await expect(anaShare).toHaveValue("");
  await anaShare.fill("12.00");

  await page.getByRole("radio", { name: "Even" }).check();
  await expect(anaShare).toHaveCount(0);
  await expect(
    tick(page, "Ana").locator("../..").getByText("10.00", { exact: true })
  ).toBeVisible();
});

test("an even re-split keeps the departed person's share", async ({ page, request }) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addThirty(request, group);
  await removeMember(request, trip, chen);

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await expectDepartedRow(page, "Chen", "10.00");
  await detail.getByRole("radio", { name: "Even" }).check();
  await detail.getByRole("button", { name: "Save changes" }).click();

  const split = { Ana: "10.00", Ben: "10.00", Chen: "10.00" };
  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, split);
  await page.reload();
  await expectSplit(page, split);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expectBalances(page, ["Ben owes Ana SGD 10.00", "Chen owes Ana SGD 10.00"]);
});

test("a re-split divides only what the departed share leaves", async ({ page, request }) => {
  const { trip, ana, ben, chen } = await createGroup(request);
  await setRate(request, trip, "USD", 1.35);
  const expenseId = await spend(request, trip, "USD", ana, [
    part(ana, 3.33),
    part(ben, 3.33),
    part(chen, 3.34),
  ]);
  await removeMember(request, trip, chen);

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await detail.getByRole("checkbox", { name: "Ben", exact: true }).uncheck();
  await detail.getByLabel("Ana share").fill("6.66");
  await detail.getByRole("button", { name: "Save changes" }).click();

  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, { Ana: "6.66", Chen: "3.34" });

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expectBalances(page, ["Chen owes Ana SGD 4.51"]);
});

test("two split changes sent together leave one of them whole", async ({ request }) => {
  const group = await createGroup(request);
  const { trip, ana, ben, chen } = group;
  const first: SplitBody = {
    payerParticipantId: ana.participantId,
    shares: [{ participantId: ana.participantId, amount: 30 }],
  };
  const second: SplitBody = {
    payerParticipantId: ben.participantId,
    shares: [
      { participantId: ben.participantId, amount: 15 },
      { participantId: chen.participantId, amount: 15 },
    ],
  };
  const whole = [sortedSplit(first), sortedSplit(second)];

  for (let attempt = 1; attempt <= 20; attempt += 1) {
    const expenseId = await addThirty(request, group);

    const results = await Promise.all([
      patchSplit(request, trip, expenseId, first),
      patchSplit(request, trip, expenseId, second),
    ]);

    expect(results.map((result) => result.status)).toEqual([200, 200]);
    expect(whole).toContainEqual(await storedSplit(request, trip, expenseId));
  }
});

test("a person who leaves during a split edit is announced and nothing is saved", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addThirty(request, group);
  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await expect(detail.getByLabel("Chen share")).toHaveValue("10.00");
  await removeMember(request, trip, chen);

  await detail.getByLabel("Ana share").fill("5.00");
  await detail.getByLabel("Chen share").fill("15.00");
  await detail.getByRole("button", { name: "Save changes" }).click();

  await expect(detail.getByRole("alert")).toHaveText(MEMBERS_CHANGED, { timeout: 30_000 });
  await expect(detail.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expectSplit(page, { Ana: "10.00", Ben: "10.00", Chen: "10.00" });
  await expectPayer(page, "Ana");
  expect(await storedSplit(request, trip, expenseId)).toEqual(sortedSplit(evenThree(group)));

  await detail.getByRole("button", { name: "Edit expense" }).click();
  await expectDepartedRow(page, "Chen", "10.00");
});

test("the route refuses a split that changes a departed share or names someone gone", async ({
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, ben, chen } = group;
  const expenseId = await addThirty(request, group);
  await removeMember(request, trip, chen);

  const patch = (shares: ShareBody[], payer: NamedMember = ana) =>
    patchSplit(request, trip, expenseId, { payerParticipantId: payer.participantId, shares });
  const changed = { status: 409, body: { code: "members-changed", error: MEMBERS_CHANGED } };

  expect(await patch([part(ana, 15), part(ben, 15)])).toMatchObject(changed);
  expect(await patch([part(ana, 15), part(ben, 10), part(chen, 5)])).toMatchObject(changed);
  expect(await patch([part(ana, 10), part(ben, 10), part(chen, 10)], chen)).toMatchObject(changed);
  expect(
    await patch([
      part(ana, 10),
      part(ben, 10),
      part(chen, 10),
      { participantId: "not-on-this-trip", amount: 0 },
    ])
  ).toMatchObject(changed);
  expect(await patch([part(chen, 10), part(ana, 10), part(ben, 5)])).toEqual({
    status: 400,
    body: { error: "Invalid expense data." },
  });

  expect(await storedSplit(request, trip, expenseId)).toEqual(sortedSplit(evenThree(group)));
});

test("an expense owed only by a departed person can still change its payer", async ({
  page,
  request,
}) => {
  const { trip, ana, ben, chen } = await createGroup(request);
  const expenseId = await spend(request, trip, "SGD", ana, [part(chen, 30)]);
  await removeMember(request, trip, chen);

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await expectDepartedRow(page, "Chen", "30.00");
  for (const name of ["Trip creator", "Ana", "Ben"]) {
    await expect(detail.getByRole("checkbox", { name, exact: true })).not.toBeChecked();
  }
  await detail.locator("#payer").selectOption(ben.participantId);
  await detail.getByRole("button", { name: "Save changes" }).click();

  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(detail.getByRole("alert")).toHaveCount(0);
  await expectPayer(page, "Ben");
  await expectSplit(page, { Chen: "30.00" });
});

test("current members' amounts must add up to what the departed share leaves", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addThirty(request, group);
  await removeMember(request, trip, chen);
  let patches = 0;
  await page.route("**/api/trips/*/expenses/*", async (route) => {
    if (route.request().method() === "PATCH") patches += 1;
    await route.continue();
  });

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await detail.getByLabel("Ana share").fill("15.00");
  await detail.getByLabel("Ben share").fill("15.00");
  await detail.getByRole("button", { name: "Save changes" }).click();

  await expect(detail.getByRole("alert")).toHaveText(SPLIT_SUM);
  expect(patches).toBe(0);

  await detail.getByLabel("Ana share").fill("5.00");
  await detail.getByLabel("Ben share").fill("15.00");
  await detail.getByRole("button", { name: "Save changes" }).click();

  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, { Ana: "5.00", Ben: "15.00", Chen: "10.00" });
  expect(patches).toBe(1);
});

test("a failed reload after members changed can be retried", async ({ page, request }) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addThirty(request, group);
  let failing = false;
  await page.route("**/api/trips/*/expenses/*", async (route) => {
    if (!failing || route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 500, json: { error: "Could not load the expense." } });
  });

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await expect(detail.getByLabel("Chen share")).toHaveValue("10.00");
  await removeMember(request, trip, chen);
  await detail.getByLabel("Ana share").fill("5.00");
  await detail.getByLabel("Chen share").fill("15.00");
  failing = true;
  await detail.getByRole("button", { name: "Save changes" }).click();

  const failed = page.getByRole("heading", { name: "Expense details" }).locator("..");
  await expect(failed.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 30_000 });
  await expect(failed.getByRole("alert")).toHaveText(
    "This trip could not be loaded. The server had a problem. Try again."
  );
  failing = false;
  await failed.getByRole("button", { name: "Retry" }).click();

  await expectSplit(page, { Ana: "10.00", Ben: "10.00", Chen: "10.00" });
  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible();
});

test("two clicks on Save changes in one tick send one request", async ({ page, request }) => {
  const group = await createGroup(request);
  const { trip, ana } = group;
  const expenseId = await addThirty(request, group);
  let patches = 0;
  await page.route("**/api/trips/*/expenses/*", async (route) => {
    if (route.request().method() === "PATCH") {
      patches += 1;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    await route.continue();
  });

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit expense" }).click();
  await detail.getByRole("radio", { name: "Even" }).check();
  await detail.getByRole("button", { name: "Save changes" }).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });

  await expect(detail.getByRole("button", { name: "Edit expense" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, { Ana: "10.00", Ben: "10.00", Chen: "10.00" });
  expect(patches).toBe(1);
});

// The API cannot store two departed rows for one person, so the second row is
// written straight to the database.
test("a split with two departed rows for one person cannot be changed", async ({ request }) => {
  const group = await createGroup(request);
  const { trip, ana, ben, chen } = group;
  const expenseId = await addThirty(request, group);
  await removeMember(request, trip, chen);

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
    const before = await storedSplit(request, trip, expenseId);
    expect(before.shares).toHaveLength(4);

    expect(
      await patchSplit(request, trip, expenseId, {
        payerParticipantId: ben.participantId,
        shares: [part(ana, 10), part(ben, 10), part(chen, 10)],
      })
    ).toEqual({ status: 400, body: { error: "Invalid expense data." } });
    expect(await storedSplit(request, trip, expenseId)).toEqual(before);
  } finally {
    await db.$disconnect();
  }
});

interface StoredExpense {
  amount: number;
  payerParticipantId: string | null;
  shares: { participantId: string | null; amount: number }[];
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
      currency: SG.currency,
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

test("an expense naming a removed member is refused as members-changed and not stored", async ({
  request,
}) => {
  const trip = await createTrip(request, SG);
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
    const refused = await postExpense(request, trip, ana.participantId, ...sharers);
    expect(refused.status()).toBe(400);
    expect(await refused.json()).toEqual({ error: "Invalid expense data." });
  }

  expect(await storedExpenses(request, trip)).toEqual([]);
});

test("the record screen drops a person removed meanwhile and saves on the second press", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, SG);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ana, "Ana", SG)] });

  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  const benBox = page.getByRole("checkbox", { name: "Ben", exact: true });
  await expect(benBox).toBeChecked({ timeout: 30_000 });
  await fillRecordForm(page, "30");
  await removeMember(request, trip, ben);

  await button(page, "Save expense").click();

  await expect(alertWith(page, MEMBERS_CHANGED)).toBeVisible();
  await expect(page.getByText("Could not reach the server")).toHaveCount(0);
  await expect(benBox).toHaveCount(0);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("30");
  await expect(page.getByLabel("Location")).toHaveValue("Bugis");
  expect(await storedExpenses(request, trip)).toEqual([]);

  await button(page, "Save expense").click();
  await expect(page).not.toHaveURL(/\/expenses\/new$/);

  const saved = await storedExpenses(request, trip);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ amount: 30, payerParticipantId: ana.participantId });
  expect(saved[0].shares).toHaveLength(2);
  expect(saved[0].shares.map((s) => s.participantId)).not.toContain(ben.participantId);
});

test("the record screen keeps what was typed when the members cannot be re-read", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, SG);
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ana, "Ana", SG)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
  const benBox = page.getByRole("checkbox", { name: "Ben", exact: true });
  await expect(benBox).toBeChecked({ timeout: 30_000 });
  await fillRecordForm(page, "30");
  await removeMember(request, trip, ben);
  let failing = true;
  let failed = 0;
  await page.route("**/api/trips/*/participants", (route) => {
    if (!failing) return route.continue();
    failed += 1;
    return route.abort();
  });

  await button(page, "Save expense").click();
  await expect(alertWith(page, MEMBERS_CHANGED)).toBeVisible();
  await expect.poll(() => failed).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("30");
  await expect(page.getByLabel("Location")).toHaveValue("Bugis");

  failing = false;
  await button(page, "Save expense").click();
  await expect(benBox).toHaveCount(0);
  await button(page, "Save expense").click();
  await expect(page).not.toHaveURL(/\/expenses\/new$/);
  expect(await storedExpenses(request, trip)).toHaveLength(1);
});
