// Recording an expense: the form, unsaved input, and saves that fail.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  createTrip,
  fillRecordForm,
  join,
  joinedEntry,
  seedDevice,
  type CreatedSharedTrip,
  type Participant,
} from "./support/sharedTrips";

const TRIP = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2027-03-01",
  endDate: "2027-03-31",
};

type SharedTripWithAna = CreatedSharedTrip & Participant;

async function createSharedTripWithAna(request: APIRequestContext): Promise<SharedTripWithAna> {
  const trip = await createTrip(request, TRIP);
  return { ...trip, ...(await join(request, trip, "Ana")) };
}

// A trip with member Ana on her device. Answers the path of her "Record an expense" screen.
const seedSharedTripAsAna = async (page: Page, request: APIRequestContext) =>
  seedAnaDevice(page, await createSharedTripWithAna(request));

// Seeds Ana's device with a trip she has joined. Answers the path of her
// "Record an expense" screen.
async function seedAnaDevice(page: Page, trip: SharedTripWithAna): Promise<string> {
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, trip, "Ana", TRIP)] });
  return `/trips/${trip.shareToken}/expenses/new`;
}

async function openForm(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Record an expense" })).toBeVisible();
  await expect(page.getByLabel("Date")).toBeVisible();
}

function bottomBarLink(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name });
}

// Records every dialog the page opens, and refuses it so the page stays put.
function watchDialogs(page: Page): string[] {
  const messages: string[] = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    void dialog.dismiss();
  });
  return messages;
}

test.describe("in Asia/Singapore", () => {
  test.use({ timezoneId: "Asia/Singapore" });

  test("a new expense starts with the local date, keeps it past midnight, and leaves without a question while untouched", async ({
    page,
    request,
  }) => {
    // Still the day before in UTC.
    await page.clock.setFixedTime(new Date("2027-03-15T07:00:00+08:00"));
    const path = await seedSharedTripAsAna(page, request);
    const dialogs = watchDialogs(page);

    await openForm(page, path);
    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
    await bottomBarLink(page, "Home").click();
    await expect(page).toHaveURL(path.replace("/expenses/new", ""));
    expect(dialogs).toEqual([]);

    await page.clock.setFixedTime(new Date("2027-03-15T23:59:00+08:00"));
    await bottomBarLink(page, "Add Expense").click();
    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
    await page.clock.setFixedTime(new Date("2027-03-16T00:01:00+08:00"));
    await page.getByLabel("Amount", { exact: true }).fill("5");

    await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("5");
    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
  });
});

test.describe("in America/New_York", () => {
  test.use({ timezoneId: "America/New_York" });

  test("a new expense starts with the local date late in the evening", async ({
    page,
    request,
  }) => {
    await page.clock.setFixedTime(new Date("2027-03-15T21:00:00-04:00"));
    const path = await seedSharedTripAsAna(page, request);

    await openForm(page, path);

    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
  });
});

const LIMIT_MESSAGE = "Enter an amount of 999,999,999 or less.";

// Fills the expense form with the "Filled" values, an amount of 1000000000
// VND and the description "Boat".
async function fillAboveLimit(page: Page): Promise<void> {
  await page.getByLabel("Amount", { exact: true }).fill("1000000000");
  await page.getByLabel("Currency").selectOption("VND");
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Hanoi");
  await page.getByLabel("Description (optional)").fill("Boat");
}

// The refusal under "Amount", with everything typed still in the form.
async function expectRefused(page: Page, amount: string): Promise<void> {
  await expect(page.locator("form").getByRole("alert")).toHaveText([LIMIT_MESSAGE]);
  await expect(page.getByRole("heading", { name: "Record an expense" })).toBeVisible();
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue(amount);
  await expect(page.getByLabel("Currency")).toHaveValue("VND");
  await expect(page.getByLabel("Category")).toHaveValue("Food");
  await expect(page.getByLabel("Payment method")).toHaveValue("Cash");
  await expect(page.getByLabel("Location")).toHaveValue("Hanoi");
  await expect(page.getByLabel("Description (optional)")).toHaveValue("Boat");
}

test("the shared form refuses an amount above the limit without sending it", async ({
  page,
  request,
}) => {
  const path = await seedSharedTripAsAna(page, request);
  const sent: string[] = [];
  page.on("request", (outgoing) => {
    const { pathname } = new URL(outgoing.url());
    if (outgoing.method() === "POST" && pathname.endsWith("/expenses")) {
      sent.push(pathname);
    }
  });

  await openForm(page, path);
  await fillAboveLimit(page);
  const save = page.getByRole("button", { name: "Save expense" });

  await save.click();
  await expectRefused(page, "1000000000");
  expect(sent).toEqual([]);

  await page.getByLabel("Amount", { exact: true }).fill("999999999.01");
  await save.click();
  await expectRefused(page, "999999999.01");
  expect(sent).toEqual([]);

  await page.getByLabel("Amount", { exact: true }).fill("999999999");
  await save.click();

  const details = page.getByRole("heading", { name: "Expense details" }).locator("..");
  await expect(details).toContainText(/VND 999999999(?![\d.])/);
  // Only the third tap reached the server.
  expect(sent).toHaveLength(1);
});

test("the shared trip refuses an amount above the limit sent without the form", async ({
  request,
}) => {
  const trip = await createSharedTripWithAna(request);
  const record = (amount: number) =>
    request.post(`/api/trips/${trip.id}/expenses`, {
      headers: { "x-participant-token": trip.participantToken },
      data: {
        amount,
        currency: "USD",
        category: "Food",
        date: "2027-03-15",
        paymentMethod: "Cash",
        location: "Hanoi",
        payerParticipantId: trip.participantId,
        shares: [{ participantId: null, amount }],
      },
    });

  for (const amount of [1000000000, 999999999.01]) {
    const refused = await record(amount);
    expect(refused.status()).toBe(400);
    expect(await refused.json()).toEqual({
      error: LIMIT_MESSAGE,
      code: "expense-amount-too-large",
    });
  }

  const balances = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: { "x-creator-token": trip.creatorToken },
  });
  expect(balances.status()).toBe(200);
  expect(((await balances.json()) as { balances: unknown }).balances).toEqual({
    lines: [],
    isComplete: true,
    missingCurrencies: [],
  });

  expect((await record(999999999)).status()).toBe(201);
});

// Fills the expense form with the "Filled" values and an amount of 30 SGD.
async function fillThirty(page: Page): Promise<void> {
  await page.getByLabel("Amount", { exact: true }).fill("30");
  await page.getByLabel("Currency").selectOption("SGD");
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Hanoi");
}

// Clicks "Save expense" twice before the page can re-render.
async function clickTwiceAtOnce(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Save expense" }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
}

test("tapping Save expense twice on the shared form records one expense", async ({
  page,
  request,
}) => {
  const trip = await createSharedTripWithAna(request);
  const path = await seedAnaDevice(page, trip);
  const expensesApi = `/api/trips/${trip.id}/expenses`;
  const sent: string[] = [];
  page.on("request", (outgoing) => {
    const { pathname } = new URL(outgoing.url());
    if (outgoing.method() === "POST" && pathname === expensesApi) {
      sent.push(pathname);
    }
  });

  await openForm(page, path);
  await fillThirty(page);
  // Both are on the split, evenly, as the form opens.
  await page.getByLabel("Payer").selectOption({ label: "Ana" });
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(page.getByRole("radio", { name: "Even" })).toBeChecked();

  // Holds the request for the page that follows a save.
  let release = (): void => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = 0;
  const detailsPrefix = path.replace(/new$/, "");
  await page.route(
    (url) => url.pathname.startsWith(detailsPrefix) && url.pathname !== path,
    async (route) => {
      held += 1;
      await released;
      await route.continue();
    }
  );

  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === expensesApi
  );
  await clickTwiceAtOnce(page);
  expect((await answered).status()).toBe(201);
  await expect.poll(() => held).toBeGreaterThan(0);
  // Lets the form render what follows the answer.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );

  const save = page.getByRole("button", { name: "Save expense" });
  await expect(save).toBeDisabled();
  await save.evaluate((button: HTMLButtonElement) => button.click());
  await expect(save).toBeDisabled();

  release();

  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  expect(sent).toHaveLength(1);
  const balances = await request.get(`/api/trips/${trip.id}/balances`, {
    headers: { "x-creator-token": trip.creatorToken },
  });
  expect(balances.status()).toBe(200);
  expect(await balances.json()).toMatchObject({
    balances: { lines: [{ toName: "Ana", amount: 15 }] },
  });
});

test("an expense sent again after a lost reply is recorded once", async ({ page, request }) => {
  const trip = await createSharedTripWithAna(request);
  const path = await seedAnaDevice(page, trip);
  let sent = 0;
  await page.route(`**/api/trips/${trip.id}/expenses`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent += 1;
    if (sent > 1) return route.continue();
    // Saved, but the reply never reaches the page.
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  const headers = { "x-creator-token": trip.creatorToken };
  const storedCount = async () => {
    const response = await request.get(`/api/trips/${trip.id}/expenses`, { headers });
    return ((await response.json()) as { expenses: unknown[] }).expenses.length;
  };

  await openForm(page, path);
  await fillThirty(page);
  const save = page.getByRole("button", { name: "Save expense" });
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not reach" })).toBeVisible();

  // Changed before being sent again: it is neither recorded twice nor silently dropped.
  await page.getByLabel("Location").fill("Hue");
  await save.click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "This expense was already saved, so your changes were not." })
  ).toBeVisible();
  expect(await storedCount()).toBe(1);

  await page.getByLabel("Location").fill("Hanoi");
  await save.click();
  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible();
  expect(await storedCount()).toBe(1);
});

test("browser Back asks before discarding an unsaved expense", async ({ page, request }) => {
  const path = await seedSharedTripAsAna(page, request);
  const tripPath = path.replace("/expenses/new", "");
  await page.goto(tripPath);
  await page.getByRole("link", { name: "Add expense", exact: true }).click();
  await page.getByLabel("Amount", { exact: true }).fill("12");
  const messages: string[] = [];
  let leave = false;
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    void (leave ? dialog.accept() : dialog.dismiss());
  });

  await page.evaluate(() => window.history.back());
  await expect.poll(() => messages.length).toBe(1);
  await expect(page).toHaveURL(path);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("12");

  leave = true;
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(tripPath);
  await expect(page.getByRole("link", { name: "Add expense", exact: true })).toBeVisible();
  expect(messages).toEqual(Array(2).fill("Leaving this page will discard your unsaved expense. Continue?"));
});

test("browser Back after a saved expense asks nothing", async ({ page, request }) => {
  const path = await seedSharedTripAsAna(page, request);
  await page.goto(path.replace("/expenses/new", ""));
  await page.getByRole("link", { name: "Add expense", exact: true }).click();
  await fillRecordForm(page, "12");
  const dialogs = watchDialogs(page);
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible({
    timeout: 30_000,
  });

  await page.goBack();

  await expect(page.getByRole("heading", { name: "Record an expense" })).toBeVisible();
  expect(dialogs).toEqual([]);
});

const COMMAS = "Do not use commas. Write the number like 1000 or 1.5.";
const PLAIN = "Use only digits and a point. Write the number like 1000 or 1.5.";
const TOO_SMALL = "Amounts smaller than 0.01 cannot be recorded.";

test("a number with a comma is refused with the reason, never guessed at", async ({
  page,
  request,
}) => {
  await openForm(page, await seedSharedTripAsAna(page, request));
  await fillRecordForm(page, "1,5");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("alert").filter({ hasText: COMMAS })).toBeVisible();

  await page.getByLabel("Amount", { exact: true }).fill("1000");
  await page.getByRole("radio", { name: "Exact amount" }).check();
  await page.getByRole("textbox", { name: /Ana/ }).fill("1,000");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("alert").filter({ hasText: COMMAS })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Record an expense" })).toBeVisible();
});

test("a number that is not written as plain decimals, or shows as 0.00, is refused", async ({
  page,
  request,
}) => {
  await openForm(page, await seedSharedTripAsAna(page, request));
  await fillRecordForm(page, "5");
  const amount = page.getByLabel("Amount", { exact: true });
  const save = page.getByRole("button", { name: "Save expense" });
  const refused = async (message: string) => {
    await save.click();
    await expect(page.locator("form").getByRole("alert")).toHaveText([message]);
  };

  for (const typed of ["0x10", "1e3"]) {
    await amount.fill(typed);
    await refused(PLAIN);
  }
  await amount.fill("0.004");
  await refused(TOO_SMALL);

  await amount.fill("5");
  await page.getByRole("radio", { name: "Exact amount" }).check();
  const ana = page.getByRole("textbox", { name: /Ana/ });
  const creator = page.getByRole("textbox", { name: /creator/i });
  await creator.fill("0");
  await ana.fill("0x5");
  await refused(PLAIN);
  await creator.fill("0.001");
  await ana.fill("5");
  await refused(TOO_SMALL);
  await expect(page.getByRole("heading", { name: "Record an expense" })).toBeVisible();
});

test("the server refuses an amount or a share that shows as 0.00", async ({ request }) => {
  const trip = await createSharedTripWithAna(request);
  const record = (amount: number, shares: number[]) =>
    request.post(`/api/trips/${trip.id}/expenses`, {
      headers: { "x-participant-token": trip.participantToken },
      data: {
        amount,
        currency: "SGD",
        category: "Food",
        date: "2027-03-15",
        paymentMethod: "Cash",
        location: "Hanoi",
        payerParticipantId: trip.participantId,
        shares: [null, trip.participantId].map((participantId, index) => ({
          participantId,
          amount: shares[index],
        })),
      },
    });

  const tiny = await record(0.004, [0, 0.004]);
  expect(tiny.status()).toBe(400);
  expect(await tiny.json()).toEqual({ error: TOO_SMALL });
  expect((await record(5, [0.004, 5])).status()).toBe(400);
  expect((await record(0.01, [0, 0.01])).status()).toBe(201);
});

test("leaving while an expense is being saved says so, and the late reply moves nobody", async ({
  page,
  request,
}) => {
  const trip = await createSharedTripWithAna(request);
  const path = await seedAnaDevice(page, trip);
  const tripPath = path.replace("/expenses/new", "");
  await page.goto(tripPath);
  await page.getByRole("link", { name: "Add expense", exact: true }).click();
  await fillRecordForm(page, "12");
  const messages: string[] = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    void dialog.accept();
  });
  let release = (): void => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/trips/${trip.id}/expenses`, async (route) => {
    if (route.request().method() === "POST") await released;
    await route.continue();
  });
  const sent = page.waitForRequest((outgoing) => outgoing.method() === "POST");
  await page.getByRole("button", { name: "Save expense" }).click();
  await sent;

  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(tripPath);
  expect(messages).toEqual([
    "Your expense is still being saved, and may be saved even if you leave. Leave this page?",
  ]);
  await expect(page.getByRole("link", { name: "Add expense", exact: true })).toBeVisible();

  // A new form is open by the time the reply lands: what is typed in it stays.
  await page.getByRole("link", { name: "Add expense", exact: true }).click();
  await page.getByLabel("Amount", { exact: true }).fill("34");
  const answered = page.waitForResponse((response) => response.request().method() === "POST");
  release();
  expect((await answered).status()).toBe(201);
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(path);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("34");
});

for (const { when, leave } of [
  { when: "before the question is answered", leave: false },
  { when: "right after the person chose to stay", leave: false },
  { when: "before the question is answered", leave: true },
]) {
  test(`a save answered ${when} ${leave ? "does not pull back someone who leaves" : "still opens the expense"}`, async ({
    page,
    request,
  }) => {
    const trip = await createSharedTripWithAna(request);
    const path = await seedAnaDevice(page, trip);
    const tripPath = path.replace("/expenses/new", "");
    // Returning to the form after "Cancel" waits for the test, so that the reply
    // is always handled while the address is still the previous page's.
    await page.addInitScript(() => {
      const go = window.history.go.bind(window.history);
      window.history.go = (delta) =>
        window.addEventListener("test:return", () => go(delta), { once: true });
    });
    await page.goto(tripPath);
    await page.getByRole("link", { name: "Add expense", exact: true }).click();
    await fillRecordForm(page, "12");
    let release = (): void => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The page reports no response while a question is open, so the route does.
    let replied: (status: number) => void = () => {};
    const answered = new Promise<number>((resolve) => {
      replied = resolve;
    });
    await page.route(`**/api/trips/${trip.id}/expenses`, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await released;
      const response = await route.fetch();
      await route.fulfill({ response });
      replied(response.status());
    });
    const sent = page.waitForRequest((outgoing) => outgoing.method() === "POST");
    await page.getByRole("button", { name: "Save expense" }).click();
    await sent;

    const asked = page.waitForEvent("dialog");
    await page.evaluate(() => window.setTimeout(() => window.history.back()));
    const question = await asked;
    expect(question.message()).toContain("Your expense is still being saved");
    const reply = async () => {
      release();
      expect(await answered).toBe(201);
    };
    if (when === "before the question is answered") await reply();
    await (leave ? question.accept() : question.dismiss());
    if (when !== "before the question is answered") await reply();
    // Long enough for the page to have handled the reply.
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(tripPath);

    if (leave) {
      await expect(page.getByRole("link", { name: "Add expense", exact: true })).toBeVisible();
      return;
    }
    await page.evaluate(() => window.dispatchEvent(new Event("test:return")));
    await expect(page).toHaveURL(new RegExp(`${tripPath}/expenses/(?!new$)[^/]+$`));
    await expect(page.getByRole("button", { name: "Edit expense" })).toBeVisible();
  });
}

test("a save answered while the page the person left for is still loading does not pull them back", async ({
  page,
  request,
}) => {
  const trip = await createSharedTripWithAna(request);
  const path = await seedAnaDevice(page, trip);
  let answer = (): void => {};
  const mayAnswer = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(`**/api/trips/${trip.id}/expenses`, async (route) => {
    if (route.request().method() === "POST") await mayAnswer;
    await route.continue();
  });
  await openForm(page, path);
  await fillRecordForm(page, "12");
  let release = (): void => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let documentAsked = false;
  await page.route("**/settings", async (route) => {
    if (!route.request().isNavigationRequest()) return route.continue();
    documentAsked = true;
    await released;
    await route.continue();
  });
  const opened: string[] = [];
  page.on("request", (outgoing) => {
    const { pathname } = new URL(outgoing.url());
    if (/^\/trips\/[^/]+\/expenses\/(?!new)/.test(pathname)) opened.push(pathname);
  });
  page.on("dialog", (dialog) => void dialog.accept());
  const sent = page.waitForRequest((outgoing) => outgoing.method() === "POST");
  await page.getByRole("button", { name: "Save expense" }).click();
  await sent;

  await bottomBarLink(page, "Settings").click({ noWaitAfter: true });
  await expect.poll(() => documentAsked).toBe(true);
  const answered = page.waitForResponse((response) => response.request().method() === "POST");
  answer();
  expect((await answered).status()).toBe(201);
  // Long enough for the page to have handled the reply.
  await page.waitForTimeout(1500);
  expect(opened).toEqual([]);

  release();
  await expect(page).toHaveURL("/settings");
});

test("declining to leave returns to the form in a browser without the Navigation API", async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "navigation", { value: undefined });
  });
  const path = await seedSharedTripAsAna(page, request);
  const tripPath = path.replace("/expenses/new", "");
  const record = page.getByRole("heading", { name: "Record an expense" });
  // The history: the list, the trip, the form, Settings.
  await page.goto(`${tripPath}/expenses`);
  await bottomBarLink(page, "Home").click();
  await expect(page).toHaveURL(tripPath);
  await bottomBarLink(page, "Add Expense").click();
  await expect(record).toBeVisible();
  await bottomBarLink(page, "Settings").click();
  await expect(page).toHaveURL("/settings");
  await page.goBack();
  await expect(record).toBeVisible();
  await page.getByLabel("Amount", { exact: true }).fill("12");
  const messages: string[] = [];
  let leave = false;
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    void (leave ? dialog.accept() : dialog.dismiss());
  });

  for (const [index, steps] of [1, -2, -1].entries()) {
    await page.evaluate((by) => window.history.go(by), steps);
    await expect.poll(() => messages.length).toBe(index + 1);
    await expect(page).toHaveURL(path);
    await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("12");
  }

  // Back on the form's own entry: one step back is the trip.
  leave = true;
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(tripPath);
});
