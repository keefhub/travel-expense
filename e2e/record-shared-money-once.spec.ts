import {
  test,
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

const TRIP = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

const BALANCE_CHANGED = "This balance has changed. Nothing was recorded.";
const INVALID = { error: "Invalid settlement." };
const SETTLED = "Everyone is settled up.";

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

// D20: Ana and Ben joined, SGD 20.00 paid by Ana and owed by Ben.
interface Debt {
  trip: SharedTrip;
  ana: Participant;
  ben: Participant;
}

interface SettlementBody {
  fromId: string;
  toId: string;
  amount: number;
  retryKey?: string;
}

const asCreator = (trip: SharedTrip) => ({ "x-creator-token": trip.creatorToken });
const asParticipant = (participant: Participant) => ({
  "x-participant-token": participant.participantToken,
});

async function join(
  request: APIRequestContext,
  trip: SharedTrip,
  name: string
): Promise<Participant> {
  const response = await request.post(`/api/join/${trip.shareToken}`, { data: { name } });
  expect(response.status()).toBe(201);
  return { ...((await response.json()) as Participant), name };
}

async function createDebt(request: APIRequestContext): Promise<Debt> {
  const created = await request.post("/api/trips", { data: TRIP });
  expect(created.status()).toBe(201);
  const trip = (await created.json()) as SharedTrip;
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const expense = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 20,
      currency: TRIP.currency,
      category: "Food",
      date: "2026-01-05",
      paymentMethod: "Cash",
      location: "Singapore",
      payerParticipantId: ana.participantId,
      shares: [{ participantId: ben.participantId, amount: 20 }],
    },
  });
  expect(expense.status()).toBe(201);
  return { trip, ana, ben };
}

// Ben paying Ana, as the settlements route takes it.
function payment(debt: Debt, amount: number, retryKey?: string): SettlementBody {
  return {
    fromId: debt.ben.participantId,
    toId: debt.ana.participantId,
    amount,
    ...(retryKey === undefined ? {} : { retryKey }),
  };
}

async function settleByApi(
  request: APIRequestContext,
  trip: SharedTrip,
  headers: Record<string, string>,
  data: SettlementBody
) {
  const response = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers,
    data,
  });
  return { status: response.status(), body: (await response.json()) as unknown };
}

async function balanceLines(request: APIRequestContext, trip: SharedTrip): Promise<unknown[]> {
  const response = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { balances: { lines: unknown[] } };
  return body.balances.lines;
}

// The component's own container, which keeps alerts apart from Next.js's route
// announcer.
function balancesScreen(page: Page): Locator {
  return page.getByRole("heading", { name: "Balances" }).locator("..");
}

// Seeds a participant's device and opens the balances screen.
async function openBalances(page: Page, debt: Debt, who: Participant): Promise<void> {
  await page.addInitScript(
    (entry) => {
      window.localStorage.setItem("travel-expense:joined-trips", JSON.stringify([entry]));
    },
    {
      tripId: debt.trip.id,
      shareToken: debt.trip.shareToken,
      participantId: who.participantId,
      participantToken: who.participantToken,
      participantName: who.name,
      trip: { id: debt.trip.id, ...TRIP },
    }
  );
  await page.goto(`/trips/${debt.trip.shareToken}/balances`);
  await expectOwed(page, "20.00");
}

async function expectOwed(page: Page, amount: string): Promise<void> {
  const rows = balancesScreen(page).getByRole("listitem");
  await expect(rows).toHaveCount(1, { timeout: 30_000 });
  await expect(rows).toContainText(`Ben owes Ana SGD ${amount}`, { timeout: 30_000 });
}

async function expectSettledUp(page: Page): Promise<void> {
  const screen = balancesScreen(page);
  await expect(screen.getByText(SETTLED)).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByRole("listitem")).toHaveCount(0);
}

function dialogSettle(page: Page): Locator {
  return page.getByRole("dialog").getByRole("button", { name: "Settle" });
}

async function openDialog(page: Page): Promise<void> {
  await balancesScreen(page)
    .getByRole("listitem")
    .getByRole("button", { name: "Settle" })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

async function settle(page: Page, amount: string): Promise<void> {
  await openDialog(page);
  await page.getByRole("dialog").getByLabel("Amount to settle").fill(amount);
  await dialogSettle(page).click();
  await expect(page.getByRole("dialog")).toBeHidden({ timeout: 30_000 });
}

// Keeps the body of every settlement request the page sends. With `loseFirst`,
// the first one reaches the server and its reply never reaches the browser.
async function watchSettlements(
  page: Page,
  { loseFirst }: { loseFirst: boolean }
): Promise<SettlementBody[]> {
  const sent: SettlementBody[] = [];
  await page.route("**/api/trips/*/settlements", async (route) => {
    sent.push(route.request().postDataJSON() as SettlementBody);
    if (loseFirst && sent.length === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort();
      return;
    }
    await route.continue();
  });
  return sent;
}

async function settleWithLostReply(page: Page, amount: string): Promise<void> {
  await settle(page, amount);
  await expect(balancesScreen(page).getByRole("alert")).toContainText(
    "Could not reach the server"
  );
}

function expectKeys(sent: SettlementBody[]): [string, string] {
  expect(sent).toHaveLength(2);
  const [first, second] = sent.map((body) => body.retryKey);
  expect(first).toEqual(expect.stringMatching(/.+/));
  expect(second).toEqual(expect.stringMatching(/.+/));
  return [first as string, second as string];
}

test.describe.configure({ timeout: 120_000 });

test("E2E-01: two payments of one balance sent together record only one", async ({
  request,
}) => {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const debt = await createDebt(request);

    const results = await Promise.all([
      settleByApi(request, debt.trip, asParticipant(debt.ana), payment(debt, 20, `ana-${attempt}`)),
      settleByApi(request, debt.trip, asParticipant(debt.ben), payment(debt, 20, `ben-${attempt}`)),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(results.find((result) => result.status === 409)?.body).toMatchObject({
      code: "balance-changed",
      error: BALANCE_CHANGED,
    });
    expect(await balanceLines(request, debt.trip)).toEqual([]);
  }
});

test("E2E-02: two devices settling together end settled, and only one is told the balance changed", async ({
  browser,
  request,
}) => {
  const debt = await createDebt(request);
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [anaPage, benPage] = await Promise.all(contexts.map((context) => context.newPage()));
  const pages = [anaPage, benPage];

  // Neither request goes on until both have been sent.
  let arrived = 0;
  let release: () => void = () => {};
  const bothSent = new Promise<void>((resolve) => {
    release = resolve;
  });
  for (const page of pages) {
    await page.route("**/api/trips/*/settlements", async (route) => {
      arrived += 1;
      if (arrived === 2) release();
      await bothSent;
      await route.continue();
    });
  }

  await openBalances(anaPage, debt, debt.ana);
  await openBalances(benPage, debt, debt.ben);
  for (const page of pages) {
    await openDialog(page);
    await expect(page.getByRole("dialog").getByLabel("Amount to settle")).toHaveValue("20.00");
  }

  await Promise.all(pages.map((page) => dialogSettle(page).click()));

  for (const page of pages) {
    await expect(page.getByRole("dialog")).toBeHidden({ timeout: 30_000 });
    await expectSettledUp(page);
    await expect(balancesScreen(page).getByText(/owes/)).toHaveCount(0);
  }
  const alerts: string[] = [];
  for (const page of pages) {
    alerts.push(...(await balancesScreen(page).getByRole("alert").allTextContents()));
  }
  expect(alerts).toEqual([BALANCE_CHANGED]);

  await Promise.all(contexts.map((context) => context.close()));
});

test("E2E-03: settling in full again after a lost reply records it once", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: true });
  await openBalances(page, debt, debt.ben);

  await settleWithLostReply(page, "20");
  await settle(page, "20");

  await expectSettledUp(page);
  await expect(balancesScreen(page).getByRole("alert")).toHaveCount(0);
  expect(await balanceLines(request, debt.trip)).toEqual([]);
  const [first, second] = expectKeys(sent);
  expect(second).toBe(first);
});

test("E2E-04: a part payment sent again after a lost reply is recorded once", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: true });
  await openBalances(page, debt, debt.ben);

  await settleWithLostReply(page, "5");
  await settle(page, "5");

  await expectOwed(page, "15.00");
  await page.reload();
  await expectOwed(page, "15.00");
  const [first, second] = expectKeys(sent);
  expect(second).toBe(first);
});

test("E2E-05: two equal part payments are both recorded", async ({ page, request }) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: false });
  await openBalances(page, debt, debt.ben);

  await settle(page, "5");
  await expectOwed(page, "15.00");
  await settle(page, "5");
  await expectOwed(page, "10.00");

  await page.reload();
  await expectOwed(page, "10.00");
  const [first, second] = expectKeys(sent);
  expect(second).not.toBe(first);
});

test("E2E-06: a different amount after a lost reply is a new payment", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: true });
  await openBalances(page, debt, debt.ben);

  await settleWithLostReply(page, "5");
  await settle(page, "7");

  await expectOwed(page, "8.00");
  const [first, second] = expectKeys(sent);
  expect(second).not.toBe(first);
});

test("E2E-07: the same amount after reloading the page is a new payment", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: true });
  await openBalances(page, debt, debt.ben);

  await settleWithLostReply(page, "5");
  await page.reload();
  await expectOwed(page, "15.00");
  await settle(page, "5");

  await expectOwed(page, "10.00");
  const [first, second] = expectKeys(sent);
  expect(second).not.toBe(first);
});

test("E2E-08: the route repeats a stored key, and refuses it for another amount or an empty one", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const post = (amount: number, retryKey: string) =>
    settleByApi(request, debt.trip, asParticipant(debt.ben), payment(debt, amount, retryKey));
  const settled = { status: 200, body: { balances: { lines: [] } } };
  const invalid = { status: 400, body: INVALID };

  expect(await post(20, "k1")).toMatchObject(settled);
  expect(await post(20, "k1")).toMatchObject(settled);
  expect(await post(5, "k1")).toEqual(invalid);
  expect(await post(5, "")).toEqual(invalid);
  expect(await balanceLines(request, debt.trip)).toEqual([]);
});

test("E2E-09: a changed balance is still announced after the reload fails and is retried", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);
  await openDialog(page);

  const other = await settleByApi(request, debt.trip, asParticipant(debt.ana), payment(debt, 5));
  expect(other.status).toBe(200);
  let failing = true;
  await page.route("**/api/trips/*/balances", async (route) => {
    if (!failing) {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 500, json: { error: "Could not load balances." } });
  });

  await dialogSettle(page).click();

  const screen = balancesScreen(page);
  await expect(screen.getByRole("alert")).toHaveText(
    "This trip could not be loaded. The server had a problem. Try again.",
    { timeout: 30_000 }
  );
  failing = false;
  await screen.getByRole("button", { name: "Retry" }).click();

  await expectOwed(page, "15.00");
  await expect(screen.getByRole("alert")).toHaveText(BALANCE_CHANGED);
});

test("E2E-10 [guard]: a removed person cannot record a payment", async ({ page, request }) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);
  await openDialog(page);

  const removed = await request.delete(
    `/api/trips/${debt.trip.id}/participants/${debt.ben.participantId}`,
    { headers: asCreator(debt.trip) }
  );
  expect(removed.status()).toBe(200);
  await dialogSettle(page).click();

  await expect(balancesScreen(page).getByRole("alert")).toHaveText(
    "You have been removed from this trip.",
    { timeout: 30_000 }
  );
  expect(await balanceLines(request, debt.trip)).toMatchObject([
    { fromId: debt.ben.participantId, toId: debt.ana.participantId, amount: 20 },
  ]);
});

test("E2E-11: two clicks on Settle in one tick send one request, with the button disabled", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  let requests = 0;
  await page.route("**/api/trips/*/settlements", async (route) => {
    requests += 1;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await openBalances(page, debt, debt.ben);
  await openDialog(page);

  await dialogSettle(page).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });

  await expect(dialogSettle(page)).toBeDisabled({ timeout: 900 });
  await expectSettledUp(page);
  expect(requests).toBe(1);
});

// A new shared trip with Ana, Ben and Chen joined, a USD rate of 1.35, and
// USD 10.00 split between those three in that order. `paidBy` picks the payer.
async function createUsdSplit(
  request: APIRequestContext,
  paidBy: (ana: Participant) => string | null
) {
  const created = await request.post("/api/trips", { data: TRIP });
  expect(created.status()).toBe(201);
  const trip = (await created.json()) as SharedTrip;
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  const rate = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency: "USD", rate: 1.35 },
  });
  expect(rate.status()).toBe(200);
  const expense = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 10,
      currency: "USD",
      category: "Food",
      date: "2026-01-05",
      paymentMethod: "Cash",
      location: "Singapore",
      payerParticipantId: paidBy(ana),
      shares: [
        { participantId: ana.participantId, amount: 3.33 },
        { participantId: ben.participantId, amount: 3.33 },
        { participantId: chen.participantId, amount: 3.34 },
      ],
    },
  });
  expect(expense.status()).toBe(201);
  const body = (await expense.json()) as { expense: { id: string } };
  return { trip, ana, ben, chen, expenseId: body.expense.id };
}

async function removeParticipant(
  request: APIRequestContext,
  trip: SharedTrip,
  participant: Participant
): Promise<void> {
  const response = await request.delete(
    `/api/trips/${trip.id}/participants/${participant.participantId}`,
    { headers: asCreator(trip) }
  );
  expect(response.status()).toBe(200);
}

// The balances screen shows exactly these rows, in any order.
async function expectRows(page: Page, lines: string[]): Promise<void> {
  const rows = balancesScreen(page).getByRole("listitem");
  await expect(rows).toHaveCount(lines.length, { timeout: 30_000 });
  for (const line of lines) {
    await expect(rows.filter({ hasText: line })).toHaveCount(1);
  }
}

test("E2E-12: a departed person's converted share is rounded on its own", async ({
  page,
  request,
}) => {
  const { trip, ana, chen } = await createUsdSplit(request, (payer) => payer.participantId);
  await removeParticipant(request, trip, chen);

  await page.addInitScript(
    (entry) => {
      window.localStorage.setItem("travel-expense:joined-trips", JSON.stringify([entry]));
    },
    {
      tripId: trip.id,
      shareToken: trip.shareToken,
      participantId: ana.participantId,
      participantToken: ana.participantToken,
      participantName: ana.name,
      trip: { id: trip.id, ...TRIP },
    }
  );
  await page.goto(`/trips/${trip.shareToken}/balances`);

  await expectRows(page, ["Ben owes Ana SGD 4.49", "Chen owes Ana SGD 4.51"]);
});

test("E2E-13: when every share is departed the payer is credited their sum", async ({
  page,
  request,
}) => {
  const { trip, ana, ben, chen } = await createUsdSplit(request, () => null);
  for (const participant of [ana, ben, chen]) {
    await removeParticipant(request, trip, participant);
  }

  await page.addInitScript(
    ({ local, link }) => {
      window.localStorage.setItem("travel-expense:trip", JSON.stringify(local));
      window.localStorage.setItem("travel-expense:shared-trip-link", JSON.stringify(link));
    },
    {
      local: TRIP,
      link: { tripId: trip.id, shareToken: trip.shareToken, creatorToken: trip.creatorToken },
    }
  );
  await page.goto(`/trips/${trip.shareToken}/balances`);

  await expectRows(page, [
    "Ana owes Trip creator SGD 4.50",
    "Ben owes Trip creator SGD 4.50",
    "Chen owes Trip creator SGD 4.51",
  ]);
});

const MEMBERS_CHANGED =
  "The people on this trip have changed. Nothing was saved. Check the split and save again.";
const SPLIT_SUM = "The amounts must add up to the total.";

interface ShareBody {
  participantId: string | null;
  amount: number;
}

interface SplitBody {
  payerParticipantId: string | null;
  shares: ShareBody[];
}

interface Group {
  trip: SharedTrip;
  ana: Participant;
  ben: Participant;
  chen: Participant;
}

// A new shared trip with Ana, Ben and Chen joined.
async function createGroup(request: APIRequestContext): Promise<Group> {
  const created = await request.post("/api/trips", { data: TRIP });
  expect(created.status()).toBe(201);
  const trip = (await created.json()) as SharedTrip;
  const ana = await join(request, trip, "Ana");
  const ben = await join(request, trip, "Ben");
  const chen = await join(request, trip, "Chen");
  return { trip, ana, ben, chen };
}

async function addExpense(
  request: APIRequestContext,
  trip: SharedTrip,
  split: SplitBody
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: 30,
      currency: TRIP.currency,
      category: "Food",
      date: "2026-01-05",
      paymentMethod: "Cash",
      location: "Singapore",
      ...split,
    },
  });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { expense: { id: string } };
  return body.expense.id;
}

// S30's split: Ana pays, and Ana, Ben and Chen owe 10.00 each.
function evenThree({ ana, ben, chen }: Group): SplitBody {
  return {
    payerParticipantId: ana.participantId,
    shares: [ana, ben, chen].map((p) => ({ participantId: p.participantId, amount: 10 })),
  };
}

async function patchSplit(
  request: APIRequestContext,
  trip: SharedTrip,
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
  trip: SharedTrip,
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
  trip: SharedTrip,
  who: Participant,
  expenseId: string
): Promise<Locator> {
  await page.addInitScript(
    (entry) => {
      window.localStorage.setItem("travel-expense:joined-trips", JSON.stringify([entry]));
    },
    {
      tripId: trip.id,
      shareToken: trip.shareToken,
      participantId: who.participantId,
      participantToken: who.participantToken,
      participantName: who.name,
      trip: { id: trip.id, ...TRIP },
    }
  );
  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  const detail = expenseDetail(page);
  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible({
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

test("E2E-14: an even re-split keeps the departed person's share", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addExpense(request, trip, evenThree(group));
  await removeParticipant(request, trip, chen);

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await expectDepartedRow(page, "Chen", "10.00");
  await detail.getByRole("radio", { name: "Even" }).check();
  await detail.getByRole("button", { name: "Save split" }).click();

  const split = { Ana: "10.00", Ben: "10.00", Chen: "10.00" };
  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, split);
  await page.reload();
  await expectSplit(page, split);

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expectRows(page, ["Ben owes Ana SGD 10.00", "Chen owes Ana SGD 10.00"]);
});

test("E2E-15: a re-split divides only what the departed share leaves", async ({
  page,
  request,
}) => {
  const { trip, ana, chen, expenseId } = await createUsdSplit(
    request,
    (payer) => payer.participantId
  );
  await removeParticipant(request, trip, chen);

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await detail.getByRole("checkbox", { name: "Ben", exact: true }).uncheck();
  await detail.getByLabel("Ana share").fill("6.66");
  await detail.getByRole("button", { name: "Save split" }).click();

  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, { Ana: "6.66", Chen: "3.34" });

  await page.goto(`/trips/${trip.shareToken}/balances`);
  await expectRows(page, ["Chen owes Ana SGD 4.51"]);
});

test("E2E-16: two split changes sent together leave one of them whole", async ({ request }) => {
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
    const expenseId = await addExpense(request, trip, evenThree(group));

    const results = await Promise.all([
      patchSplit(request, trip, expenseId, first),
      patchSplit(request, trip, expenseId, second),
    ]);

    expect(results.map((result) => result.status)).toEqual([200, 200]);
    expect(whole).toContainEqual(await storedSplit(request, trip, expenseId));
  }
});

test("E2E-17: a person who leaves during a split edit is announced and nothing is saved", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addExpense(request, trip, evenThree(group));
  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await expect(detail.getByLabel("Chen share")).toHaveValue("10.00");
  await removeParticipant(request, trip, chen);

  await detail.getByLabel("Ana share").fill("5.00");
  await detail.getByLabel("Chen share").fill("15.00");
  await detail.getByRole("button", { name: "Save split" }).click();

  await expect(detail.getByRole("alert")).toHaveText(MEMBERS_CHANGED, { timeout: 30_000 });
  await expect(detail.getByRole("button", { name: "Save split" })).toHaveCount(0);
  await expectSplit(page, { Ana: "10.00", Ben: "10.00", Chen: "10.00" });
  await expectPayer(page, "Ana");
  expect(await storedSplit(request, trip, expenseId)).toEqual(sortedSplit(evenThree(group)));

  await detail.getByRole("button", { name: "Edit split" }).click();
  await expectDepartedRow(page, "Chen", "10.00");
});

test("E2E-18: the route refuses a split that changes a departed share or names someone gone", async ({
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, ben, chen } = group;
  const expenseId = await addExpense(request, trip, evenThree(group));
  await removeParticipant(request, trip, chen);

  const share = (who: Participant, amount: number) => ({
    participantId: who.participantId,
    amount,
  });
  const patch = (shares: ShareBody[], payer: Participant = ana) =>
    patchSplit(request, trip, expenseId, { payerParticipantId: payer.participantId, shares });
  const changed = { status: 409, body: { code: "members-changed", error: MEMBERS_CHANGED } };

  expect(await patch([share(ana, 15), share(ben, 15)])).toMatchObject(changed);
  expect(await patch([share(ana, 15), share(ben, 10), share(chen, 5)])).toMatchObject(changed);
  expect(
    await patch([share(ana, 10), share(ben, 10), share(chen, 10)], chen)
  ).toMatchObject(changed);
  expect(
    await patch([
      share(ana, 10),
      share(ben, 10),
      share(chen, 10),
      { participantId: "not-on-this-trip", amount: 0 },
    ])
  ).toMatchObject(changed);
  expect(await patch([share(chen, 10), share(ana, 10), share(ben, 5)])).toEqual({
    status: 400,
    body: { error: "Invalid expense data." },
  });

  expect(await storedSplit(request, trip, expenseId)).toEqual(sortedSplit(evenThree(group)));
});

test("E2E-19: an expense owed only by a departed person can still change its payer", async ({
  page,
  request,
}) => {
  const { trip, ana, ben, chen } = await createGroup(request);
  const expenseId = await addExpense(request, trip, {
    payerParticipantId: ana.participantId,
    shares: [{ participantId: chen.participantId, amount: 30 }],
  });
  await removeParticipant(request, trip, chen);

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await expectDepartedRow(page, "Chen", "30.00");
  for (const name of ["Trip creator", "Ana", "Ben"]) {
    await expect(detail.getByRole("checkbox", { name, exact: true })).not.toBeChecked();
  }
  await detail.locator("#payer").selectOption(ben.participantId);
  await detail.getByRole("button", { name: "Save split" }).click();

  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(detail.getByRole("alert")).toHaveCount(0);
  await expectPayer(page, "Ben");
  await expectSplit(page, { Chen: "30.00" });
});

test("E2E-20: current members' amounts must add up to what the departed share leaves", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addExpense(request, trip, evenThree(group));
  await removeParticipant(request, trip, chen);
  let patches = 0;
  await page.route("**/api/trips/*/expenses/*", async (route) => {
    if (route.request().method() === "PATCH") patches += 1;
    await route.continue();
  });

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await detail.getByLabel("Ana share").fill("15.00");
  await detail.getByLabel("Ben share").fill("15.00");
  await detail.getByRole("button", { name: "Save split" }).click();

  await expect(detail.getByRole("alert")).toHaveText(SPLIT_SUM);
  expect(patches).toBe(0);

  await detail.getByLabel("Ana share").fill("5.00");
  await detail.getByLabel("Ben share").fill("15.00");
  await detail.getByRole("button", { name: "Save split" }).click();

  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, { Ana: "5.00", Ben: "15.00", Chen: "10.00" });
  expect(patches).toBe(1);
});

test("E2E-21: a failed reload after members changed can be retried", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana, chen } = group;
  const expenseId = await addExpense(request, trip, evenThree(group));
  let failing = false;
  await page.route("**/api/trips/*/expenses/*", async (route) => {
    if (!failing || route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 500, json: { error: "Could not load the expense." } });
  });

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await expect(detail.getByLabel("Chen share")).toHaveValue("10.00");
  await removeParticipant(request, trip, chen);
  await detail.getByLabel("Ana share").fill("5.00");
  await detail.getByLabel("Chen share").fill("15.00");
  failing = true;
  await detail.getByRole("button", { name: "Save split" }).click();

  const failed = page.getByRole("heading", { name: "Expense details" }).locator("..");
  await expect(failed.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: 30_000 });
  await expect(failed.getByRole("alert")).toHaveText(
    "This trip could not be loaded. The server had a problem. Try again."
  );
  failing = false;
  await failed.getByRole("button", { name: "Retry" }).click();

  await expectSplit(page, { Ana: "10.00", Ben: "10.00", Chen: "10.00" });
  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible();
});

test("E2E-22 [guard]: two clicks on Save split in one tick send one request", async ({
  page,
  request,
}) => {
  const group = await createGroup(request);
  const { trip, ana } = group;
  const expenseId = await addExpense(request, trip, evenThree(group));
  let patches = 0;
  await page.route("**/api/trips/*/expenses/*", async (route) => {
    if (route.request().method() === "PATCH") {
      patches += 1;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    await route.continue();
  });

  const detail = await openExpense(page, trip, ana, expenseId);
  await detail.getByRole("button", { name: "Edit split" }).click();
  await detail.getByRole("radio", { name: "Even" }).check();
  await detail.getByRole("button", { name: "Save split" }).evaluate((button: HTMLElement) => {
    button.click();
    button.click();
  });

  await expect(detail.getByRole("button", { name: "Edit split" })).toBeVisible({
    timeout: 30_000,
  });
  await expectSplit(page, { Ana: "10.00", Ben: "10.00", Chen: "10.00" });
  expect(patches).toBe(1);
});
