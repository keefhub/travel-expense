// Settling a balance: paying it, being refused, and never recording a payment twice.
import { test, expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import {
  SG,
  asCreator,
  asMember,
  balancesScreen,
  createTrip,
  expectBalances,
  holdRequests,
  joinNamed,
  joinedEntry,
  part,
  removeMember,
  seedDevice,
  spend,
  type CreatedSharedTrip,
  type NamedMember,
} from "./support/sharedTrips";

const BALANCE_CHANGED = "This balance has changed. Nothing was recorded.";
const INVALID = { error: "Invalid settlement." };

// D20: Ana and Ben joined, SGD 20.00 paid by Ana and owed by Ben.
interface Debt {
  trip: CreatedSharedTrip;
  ana: NamedMember;
  ben: NamedMember;
}

interface SettlementBody {
  fromId: string;
  toId: string;
  amount: number;
  retryKey?: string;
}

async function createDebt(request: APIRequestContext): Promise<Debt> {
  const trip = await createTrip(request, SG);
  const ana = await joinNamed(request, trip, "Ana");
  const ben = await joinNamed(request, trip, "Ben");
  await spend(request, trip, "SGD", ana, [part(ben, 20)]);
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
  trip: CreatedSharedTrip,
  headers: Record<string, string>,
  data: SettlementBody
) {
  const response = await request.post(`/api/trips/${trip.id}/settlements`, {
    headers,
    data,
  });
  return { status: response.status(), body: (await response.json()) as unknown };
}

async function balanceLines(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<unknown[]> {
  const response = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { balances: { lines: unknown[] } };
  return body.balances.lines;
}

// Seeds a participant's device and opens the balances screen.
async function openBalances(page: Page, debt: Debt, who: NamedMember): Promise<void> {
  await seedDevice(page, { joinedTrips: [joinedEntry(debt.trip, who, who.name, SG)] });
  await page.goto(`/trips/${debt.trip.shareToken}/balances`);
  await expectOwed(page, "20.00");
}

const expectOwed = (page: Page, amount: string) =>
  expectBalances(page, [`Ben owes Ana SGD ${amount}`]);

const expectSettledUp = (page: Page) => expectBalances(page, []);

function dialogSettle(page: Page): Locator {
  return page.getByRole("dialog").getByRole("button", { name: "Settle" });
}

async function openDialog(page: Page): Promise<void> {
  await balancesScreen(page).getByRole("listitem").getByRole("button", { name: "Settle" }).click();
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
  await expect(balancesScreen(page).getByRole("alert")).toContainText("Could not reach the server");
}

function expectKeys(sent: SettlementBody[]): [string, string] {
  expect(sent).toHaveLength(2);
  const [first, second] = sent.map((body) => body.retryKey);
  expect(first).toEqual(expect.stringMatching(/.+/));
  expect(second).toEqual(expect.stringMatching(/.+/));
  return [first as string, second as string];
}

test.describe.configure({ timeout: 120_000 });

test("two payments of one balance sent together record only one", async ({ request }) => {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const debt = await createDebt(request);

    const results = await Promise.all([
      settleByApi(request, debt.trip, asMember(debt.ana), payment(debt, 20, `ana-${attempt}`)),
      settleByApi(request, debt.trip, asMember(debt.ben), payment(debt, 20, `ben-${attempt}`)),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(results.find((result) => result.status === 409)?.body).toMatchObject({
      code: "balance-changed",
      error: BALANCE_CHANGED,
    });
    expect(await balanceLines(request, debt.trip)).toEqual([]);
  }
});

test("two devices settling together end settled, and only one is told the balance changed", async ({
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

test("a part payment sent again after a lost reply is recorded once", async ({ page, request }) => {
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

test("two equal part payments are both recorded", async ({ page, request }) => {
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

test("a different amount after a lost reply is a new payment", async ({ page, request }) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: true });
  await openBalances(page, debt, debt.ben);

  await settleWithLostReply(page, "5");
  await settle(page, "7");

  await expectOwed(page, "8.00");
  const [first, second] = expectKeys(sent);
  expect(second).not.toBe(first);
});

test("the same amount after reloading the page is a new payment", async ({ page, request }) => {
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

test("the route repeats a stored key, and refuses it for another amount or an empty one", async ({
  request,
}) => {
  const debt = await createDebt(request);
  const post = (amount: number, retryKey: string) =>
    settleByApi(request, debt.trip, asMember(debt.ben), payment(debt, amount, retryKey));
  const settled = { status: 200, body: { balances: { lines: [] } } };
  const invalid = { status: 400, body: INVALID };

  expect(await post(20, "k1")).toMatchObject(settled);
  expect(await post(20, "k1")).toMatchObject(settled);
  expect(await post(5, "k1")).toEqual(invalid);
  expect(await post(5, "")).toEqual(invalid);
  expect(await balanceLines(request, debt.trip)).toEqual([]);
});

test("a changed balance is still announced after the reload fails and is retried", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);
  await openDialog(page);

  const other = await settleByApi(request, debt.trip, asMember(debt.ana), payment(debt, 5));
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

test("two clicks on Settle in one tick send one request, with the button disabled", async ({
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

test("Settle stays disabled while the balances reload after a changed balance", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);
  await openDialog(page);
  const other = await settleByApi(request, debt.trip, asMember(debt.ana), payment(debt, 5));
  expect(other.status).toBe(200);
  const balances = await holdRequests(page, "**/api/trips/*/balances");

  await dialogSettle(page).click();

  const screen = balancesScreen(page);
  const rowSettle = screen.getByRole("listitem").getByRole("button", { name: "Settle" });
  await expect(screen.getByRole("alert")).toHaveText(BALANCE_CHANGED, { timeout: 30_000 });
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(balances.held).toBeGreaterThan(0);
  await expectOwed(page, "20.00");
  await expect(rowSettle).toBeDisabled();

  balances.release();
  await expectOwed(page, "15.00");
  await expect(rowSettle).toBeEnabled();
});

test("the person who owes settles in full on their own device, and it stays settled", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);

  await openDialog(page);
  await expect(page.getByRole("dialog").getByLabel("Amount to settle")).toHaveValue("20.00");
  await dialogSettle(page).click();
  await expectSettledUp(page);

  await page.reload();
  await expectSettledUp(page);
});

test("an expense after a part payment adds to what is left", async ({ page, request }) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);
  await settle(page, "5");
  await expectOwed(page, "15.00");

  await spend(request, debt.trip, "SGD", debt.ana, [part(debt.ben, 10)]);

  await page.reload();
  await expectOwed(page, "25.00");
});

test("an unusable amount, one above the balance and a cancelled payment send nothing", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  const sent = await watchSettlements(page, { loseFirst: false });
  await openBalances(page, debt, debt.ben);
  const dialog = page.getByRole("dialog");

  for (const amount of ["0", "-5", "abc", "0.004", "0x5", "1e1", "25"]) {
    await openDialog(page);
    await dialog.getByLabel("Amount to settle").fill(amount);
    await dialogSettle(page).click();

    await expect(dialog.getByRole("alert"), amount).toBeVisible();
    if (amount === "25") {
      await expect(dialog.getByRole("alert")).toContainText("more than the outstanding balance");
    }
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  }

  await expectOwed(page, "20.00");
  expect(sent).toEqual([]);
});

test("the balance of a person who has left can be settled", async ({ page, request }) => {
  const debt = await createDebt(request);
  await removeMember(request, debt.trip, debt.ben);
  await openBalances(page, debt, debt.ana);

  await openDialog(page);
  await dialogSettle(page).click();

  await expectSettledUp(page);
});

test("a payment that cannot reach the server says so and the balance stays", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await page.route("**/api/trips/*/settlements", (route) => route.abort());
  await openBalances(page, debt, debt.ben);

  await settleWithLostReply(page, "20");

  await expectOwed(page, "20.00");
  expect(await balanceLines(request, debt.trip)).toHaveLength(1);
});

test("the payment window stays while a payment is sent, and gives up on one that never answers", async ({
  page,
  request,
}) => {
  const debt = await createDebt(request);
  await openBalances(page, debt, debt.ben);
  // Never answered.
  await page.route("**/api/trips/*/settlements", () => {});

  await openDialog(page);
  await dialogSettle(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();

  await expect(dialog).toBeHidden({ timeout: 20_000 });
  await expect(balancesScreen(page).getByRole("alert")).toContainText("Could not reach the server");
  await expectOwed(page, "20.00");
});
