import { test, expect, type APIRequestContext, type Page } from "@playwright/test";

// Keys and shapes come from lib/storage.ts and lib/types.ts.
const TRIP = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2027-03-01",
  endDate: "2027-03-31",
};

// Writes the solo trip before the first render.
async function seedSoloTrip(page: Page): Promise<void> {
  await page.addInitScript((trip) => {
    window.localStorage.setItem("travel-expense:trip", JSON.stringify(trip));
  }, TRIP);
}

interface SharedTripWithAna {
  id: string;
  shareToken: string;
  creatorToken: string;
  participantId: string;
  participantToken: string;
}

// Creates a shared trip on the server and joins it as Ana.
async function createSharedTripWithAna(
  request: APIRequestContext
): Promise<SharedTripWithAna> {
  const created = await request.post("/api/trips", { data: TRIP });
  expect(created.status()).toBe(201);
  const trip = (await created.json()) as {
    id: string;
    shareToken: string;
    creatorToken: string;
  };

  const joined = await request.post(`/api/join/${trip.shareToken}`, {
    data: { name: "Ana" },
  });
  expect(joined.status()).toBe(201);
  const ana = (await joined.json()) as {
    participantId: string;
    participantToken: string;
  };

  return {
    id: trip.id,
    shareToken: trip.shareToken,
    creatorToken: trip.creatorToken,
    participantId: ana.participantId,
    participantToken: ana.participantToken,
  };
}

// Creates a shared trip with member Ana and seeds Ana's device. Answers the
// path of her "Record an expense" screen.
async function seedSharedTripAsAna(
  page: Page,
  request: APIRequestContext
): Promise<string> {
  return seedAnaDevice(page, await createSharedTripWithAna(request));
}

// Seeds Ana's device with a trip she has joined. Answers the path of her
// "Record an expense" screen.
async function seedAnaDevice(page: Page, trip: SharedTripWithAna): Promise<string> {
  await page.addInitScript(
    (entry) => {
      window.localStorage.setItem("travel-expense:joined-trips", JSON.stringify([entry]));
    },
    {
      tripId: trip.id,
      shareToken: trip.shareToken,
      participantId: trip.participantId,
      participantToken: trip.participantToken,
      participantName: "Ana",
      trip: { id: trip.id, ...TRIP },
    }
  );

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

  test("E2E-01: a new solo expense starts with the local date early in the morning", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2027-03-15T07:00:00+08:00"));
    await seedSoloTrip(page);

    await openForm(page, "/expenses/new");

    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
  });

  test("E2E-02: a new shared expense starts with the local date and the untouched form leaves without a dialog", async ({
    page,
    request,
  }) => {
    await page.clock.setFixedTime(new Date("2027-03-15T07:00:00+08:00"));
    const path = await seedSharedTripAsAna(page, request);
    const dialogs = watchDialogs(page);

    await openForm(page, path);
    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
    await bottomBarLink(page, "Home").click();

    await expect(page).toHaveURL(path.replace("/expenses/new", ""));
    expect(dialogs).toEqual([]);
  });

  test("E2E-05 [guard]: an untouched form is not unsaved and the date stays as it was when the form opened", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2027-03-15T23:59:00+08:00"));
    await seedSoloTrip(page);
    const dialogs = watchDialogs(page);

    await openForm(page, "/expenses/new");
    await bottomBarLink(page, "Home").click();
    await expect(page).toHaveURL("/");
    expect(dialogs).toEqual([]);

    await bottomBarLink(page, "Add Expense").click();
    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
    await page.clock.setFixedTime(new Date("2027-03-16T00:01:00+08:00"));
    await page.getByLabel("Amount").fill("5");

    await expect(page.getByLabel("Amount")).toHaveValue("5");
    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
  });
});

test.describe("in America/New_York", () => {
  test.use({ timezoneId: "America/New_York" });

  test("E2E-03: a new solo expense starts with the local date late in the evening", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2027-03-15T21:00:00-04:00"));
    await seedSoloTrip(page);

    await openForm(page, "/expenses/new");

    await expect(page.getByLabel("Date")).toHaveValue("2027-03-15");
  });

  test("E2E-04: a new shared expense starts with the local date late in the evening", async ({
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

// The stored solo expenses, as lib/storage.ts keeps them.
async function storedExpenses(page: Page): Promise<unknown[]> {
  const raw = await page.evaluate(() =>
    window.localStorage.getItem("travel-expense:expenses")
  );
  return raw === null ? [] : (JSON.parse(raw) as unknown[]);
}

// Fills either expense form with the "Filled" values, an amount of 1000000000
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

test("E2E-07: the solo form refuses an amount above the limit and saves one equal to it", async ({
  page,
}) => {
  await seedSoloTrip(page);
  await openForm(page, "/expenses/new");
  await fillAboveLimit(page);
  const save = page.getByRole("button", { name: "Save expense" });

  await save.click();
  await expectRefused(page, "1000000000");
  expect(await storedExpenses(page)).toEqual([]);

  await page.getByLabel("Amount", { exact: true }).fill("999999999.01");
  await save.click();
  await expectRefused(page, "999999999.01");
  expect(await storedExpenses(page)).toEqual([]);

  await page.getByLabel("Amount", { exact: true }).fill("999999999");
  await save.click();

  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("link").filter({ hasText: "VND 999999999.00" })
  ).toHaveCount(1);
  const stored = await storedExpenses(page);
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ amount: 999999999, currency: "VND" });
});

test("E2E-08: the shared form refuses an amount above the limit without sending it", async ({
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

test("E2E-09: the shared trip refuses an amount above the limit sent without the form", async ({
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

test("E2E-10 [guard]: an expense already saved above the limit is still listed and unchanged", async ({
  page,
}) => {
  await seedSoloTrip(page);
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "travel-expense:expenses",
      JSON.stringify([
        {
          id: "stored-above-limit",
          amount: 2000000000,
          currency: "USD",
          category: "Food",
          date: "2027-03-02",
          paymentMethod: "Cash",
          location: "Hanoi",
        },
      ])
    );
  });

  await page.goto("/");

  await expect(
    page.getByRole("link").filter({ hasText: "USD 2000000000.00" })
  ).toHaveCount(1);
  const stored = await storedExpenses(page);
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ amount: 2000000000, currency: "USD" });
});

// Fills either expense form with the "Filled" values and an amount of 30 SGD.
async function fillThirty(page: Page): Promise<void> {
  await page.getByLabel("Amount", { exact: true }).fill("30");
  await page.getByLabel("Currency").selectOption("SGD");
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Hanoi");
}

// Clicks "Save expense" twice before the page can re-render.
async function clickTwiceAtOnce(page: Page): Promise<void> {
  await page
    .getByRole("button", { name: "Save expense" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
}

test("E2E-11: tapping Save expense twice on the solo form records one expense", async ({
  page,
}) => {
  await seedSoloTrip(page);
  await openForm(page, "/expenses/new");
  await fillThirty(page);

  await clickTwiceAtOnce(page);

  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("link").filter({ hasText: "SGD 30.00" })
  ).not.toHaveCount(0);
  expect(await storedExpenses(page)).toHaveLength(1);
});

test("E2E-12: tapping Save expense twice on the shared form records one expense", async ({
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
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === expensesApi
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

test("E2E-13: the solo form saves again after the device could not store the expense", async ({
  page,
}) => {
  await seedSoloTrip(page);
  await openForm(page, "/expenses/new");
  await fillThirty(page);

  // Writing the expenses key throws until the flag is cleared.
  await page.evaluate(() => {
    const realSetItem = Storage.prototype.setItem;
    document.documentElement.dataset.failExpenseWrites = "1";
    Storage.prototype.setItem = function (key: string, value: string) {
      if (
        key === "travel-expense:expenses" &&
        document.documentElement.dataset.failExpenseWrites === "1"
      ) {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      }
      realSetItem.call(this, key, value);
    };
  });

  await page.getByRole("button", { name: "Save expense" }).click();

  await expect(page.locator("form").getByRole("alert")).toHaveText([
    "Your data could not be saved. Local storage may be full or unavailable.",
  ]);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveValue("30");
  expect(await storedExpenses(page)).toEqual([]);

  await page.evaluate(() => {
    delete document.documentElement.dataset.failExpenseWrites;
  });
  await clickTwiceAtOnce(page);

  await expect(page).toHaveURL("/");
  await expect(
    page.getByRole("link").filter({ hasText: "SGD 30.00" })
  ).not.toHaveCount(0);
  expect(await storedExpenses(page)).toHaveLength(1);
});
