import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  addExpense,
  asCreator,
  button,
  createTrip,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  type CreatedSharedTrip,
  type TripData,
} from "./support/sharedTrips";

// Trip S: Singapore, SGD, budget 1000.
const S: TripData = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-03-01",
  endDate: "2026-03-10",
  budget: 1000,
};

type Spend = [date: string, category: string, currency: string, amount: number];

/** Records expenses the creator paid and owes in full, returning their ids in order. */
async function spend(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  ...expenses: Spend[]
): Promise<string[]> {
  const ids: string[] = [];
  for (const [date, category, currency, amount] of expenses) {
    const response = await request.post(`/api/trips/${trip.id}/expenses`, {
      headers: asCreator(trip),
      data: {
        amount,
        currency,
        category,
        date,
        paymentMethod: "Cash",
        location: "Bugis",
        payerParticipantId: null,
        shares: [{ participantId: null, amount }],
      },
    });
    expect(response.status()).toBe(201);
    ids.push(((await response.json()) as { expense: { id: string } }).expense.id);
  }
  return ids;
}

async function setRate(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  currency: string,
  rate: number
): Promise<void> {
  const response = await request.put(`/api/trips/${trip.id}/exchange-rates`, {
    headers: asCreator(trip),
    data: { currency, rate },
  });
  expect(response.status()).toBe(200);
}

/** Puts a joined member's membership on this device. */
async function asJoinedMember(
  page: Page,
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  data: TripData = S
) {
  const member = await join(request, trip, "Ben");
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, member, "Ben", data)] });
  return member;
}

/** A member's device opens the trip page. */
async function openAsMember(
  page: Page,
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  data: TripData = S
): Promise<void> {
  await asJoinedMember(page, request, trip, data);
  await page.goto(`/trips/${trip.shareToken}`);
}

/** E2E-01's trip: a JPY rate and six expenses. Returns the expense ids by date. */
async function sixExpenses(request: APIRequestContext) {
  const trip = await createTrip(request, S);
  await setRate(request, trip, "JPY", 0.009);
  const ids = await spend(
    request,
    trip,
    ["2026-03-01", "Food", "SGD", 10],
    ["2026-03-02", "food", "SGD", 60],
    ["2026-03-03", "Transport", "SGD", 20],
    ["2026-03-04", "Accommodation", "JPY", 10000],
    ["2026-03-05", "Transport", "SGD", 30],
    ["2026-03-06", "Food", "SGD", 40]
  );
  return { trip, ids };
}

const heading = (page: Page, name: string) =>
  page.getByRole("main").getByRole("heading", { name, exact: true });

/** The section under a heading. `has` is looked for inside each section, so it names no `main`. */
const section = (page: Page, name: string) =>
  page
    .getByRole("main")
    .locator("section")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

/** The big converted figure of the total section; the per-currency lines are list items. */
const total = (page: Page, amount: string) =>
  section(page, "Total spending")
    .locator("p")
    .filter({ hasText: new RegExp(`^\\s*${amount.replace(".", "\\.")}\\s*$`) });

/** Each element in turn holds all of its texts, and there are no others. */
async function expectRows(rows: ReturnType<Page["getByRole"]>, expected: string[][]) {
  await expect(rows).toHaveCount(expected.length);
  for (const [index, texts] of expected.entries()) {
    for (const text of texts) {
      await expect(rows.nth(index)).toContainText(text);
    }
  }
}

const categoryItems = (page: Page) =>
  section(page, "Spending by category").getByRole("listitem");
const recentLinks = (page: Page) => section(page, "Recent transactions").getByRole("link");

test("E2E-01: a member sees the total, budget, categories and recent expenses", async ({
  page,
  request,
}) => {
  const { trip, ids } = await sixExpenses(request);
  await openAsMember(page, request, trip);

  await expect(total(page, "SGD 250.00")).toBeVisible();
  const lines = section(page, "Total spending").getByRole("listitem");
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: /^JPY 10000$/ })).toHaveCount(1);
  await expect(lines.filter({ hasText: /^SGD 160\.00$/ })).toHaveCount(1);

  await expect(section(page, "Budget").getByText("Remaining: SGD 750.00")).toBeVisible();
  await expect(section(page, "Budget").getByText("Budget: SGD 1000.00")).toBeVisible();
  await expect(
    page.getByRole("main").getByText("Budget: SGD 1000.00", { exact: true })
  ).toHaveCount(1);

  await expectRows(categoryItems(page), [
    ["Food", "SGD 110.00"],
    ["Accommodation", "SGD 90.00"],
    ["Transport", "SGD 50.00"],
  ]);

  await expectRows(recentLinks(page), [
    ["2026-03-06", "Food", "SGD 40.00"],
    ["2026-03-05", "Transport", "SGD 30.00"],
    ["2026-03-04", "Accommodation", "JPY 10000"],
    ["2026-03-03", "Transport", "SGD 20.00"],
    ["2026-03-02", "food", "SGD 60.00"],
  ]);
  for (const [index, id] of [ids[5], ids[4], ids[3], ids[2], ids[1]].entries()) {
    await expect(recentLinks(page).nth(index)).toHaveAttribute(
      "href",
      `/trips/${trip.shareToken}/expenses/${id}`
    );
  }
});

test("E2E-02: recent expenses show more, show less and open an expense", async ({
  page,
  request,
}) => {
  const { trip, ids } = await sixExpenses(request);
  await openAsMember(page, request, trip);
  await expect(recentLinks(page)).toHaveCount(5);

  await button(page, "Show more").click();
  await expect(recentLinks(page)).toHaveCount(6);
  await expect(recentLinks(page).nth(5)).toContainText("2026-03-01");
  await expect(recentLinks(page).nth(5)).toContainText("SGD 10.00");

  await button(page, "Show less").click();
  await expect(recentLinks(page)).toHaveCount(5);

  await recentLinks(page).first().click();
  await expect(page).toHaveURL(
    new RegExp(`/trips/${trip.shareToken}/expenses/${ids[5]}$`)
  );
});

test("E2E-03: a trip with no expenses shows zero and no categories", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await openAsMember(page, request, trip);

  await expect(total(page, "SGD 0.00")).toBeVisible();
  await expect(section(page, "Budget").getByText("Remaining: SGD 1000.00")).toBeVisible();
  await expect(
    section(page, "Recent transactions").getByText("No expenses recorded yet.")
  ).toBeVisible();
  await expect(heading(page, "Spending by category")).toHaveCount(0);
  await expect(page.getByRole("main").getByText(/incomplete/i)).toHaveCount(0);
});

test("E2E-04: an expense without a rate marks the figures incomplete", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await spend(
    request,
    trip,
    ["2026-03-01", "Food", "SGD", 50],
    ["2026-03-02", "Transport", "USD", 20]
  );
  await openAsMember(page, request, trip);

  const totals = section(page, "Total spending");
  await expect(total(page, "SGD 50.00")).toBeVisible();
  await expect(totals.getByRole("listitem")).toHaveCount(2);
  await expect(totals.getByRole("listitem").filter({ hasText: /^SGD 50\.00$/ })).toHaveCount(1);
  await expect(totals.getByRole("listitem").filter({ hasText: /^USD 20\.00$/ })).toHaveCount(1);
  await expect(totals.getByRole("status")).toHaveText(
    "Converted total is incomplete. Missing a rate for USD."
  );

  const budget = section(page, "Budget");
  await expect(budget.getByText("Remaining: SGD 950.00")).toBeVisible();
  await expect(budget.getByText("Budget: SGD 1000.00")).toBeVisible();
  await expect(budget.getByText("Remaining budget is incomplete.")).toBeVisible();

  await expectRows(categoryItems(page), [["Food", "SGD 50.00"]]);
  await expect(
    section(page, "Spending by category").getByText("Category totals are incomplete.")
  ).toBeVisible();

  await expectRows(recentLinks(page), [["USD 20.00"], ["SGD 50.00"]]);
});

test("E2E-05: when nothing converts the total is zero and no category shows", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await spend(
    request,
    trip,
    ["2026-03-01", "Food", "USD", 20],
    ["2026-03-02", "Food", "THB", 30]
  );
  await openAsMember(page, request, trip);

  await expect(total(page, "SGD 0.00")).toBeVisible();
  await expect(section(page, "Total spending").getByRole("status")).toHaveText(
    "Converted total is incomplete. Missing a rate for THB, USD."
  );
  await expect(section(page, "Budget").getByText("Remaining: SGD 1000.00")).toBeVisible();
  await expect(
    section(page, "Budget").getByText("Remaining budget is incomplete.")
  ).toBeVisible();
  await expect(heading(page, "Spending by category")).toHaveCount(0);
});

test("E2E-06: each expense is rounded before it is added", async ({ page, request }) => {
  const trip = await createTrip(request, S);
  await setRate(request, trip, "JPY", 0.009);
  await spend(
    request,
    trip,
    ["2026-03-01", "Food", "JPY", 1006],
    ["2026-03-02", "Transport", "JPY", 1006]
  );
  await openAsMember(page, request, trip);

  await expect(total(page, "SGD 18.10")).toBeVisible();
  const items = categoryItems(page);
  await expect(items).toHaveCount(2);
  await expect(items.filter({ hasText: "Food" })).toContainText("SGD 9.05");
  await expect(items.filter({ hasText: "Transport" })).toContainText("SGD 9.05");
});

test("E2E-07: a yen trip rounds each expense to whole yen", async ({ page, request }) => {
  const data: TripData = { ...S, destinationCountry: "Japan", currency: "JPY" };
  const trip = await createTrip(request, data);
  await setRate(request, trip, "USD", 150.4);
  await spend(
    request,
    trip,
    ["2026-03-01", "Food", "USD", 1],
    ["2026-03-02", "Food", "USD", 1],
    ["2026-03-03", "Food", "USD", 1]
  );
  await openAsMember(page, request, trip, data);

  await expect(total(page, "JPY 450")).toBeVisible();
  await expect(section(page, "Budget").getByText("Budget: JPY 1000")).toBeVisible();
  await expect(
    section(page, "Budget").getByText("Remaining: JPY 550", { exact: true })
  ).toBeVisible();
  await expectRows(categoryItems(page), [["Food", "JPY 450"]]);
});

test("E2E-08: spending over the budget shows a negative remainder", async ({
  page,
  request,
}) => {
  const data: TripData = { ...S, budget: 100 };
  const trip = await createTrip(request, data);
  await spend(request, trip, ["2026-03-01", "Food", "SGD", 150]);
  await openAsMember(page, request, trip, data);

  await expect(section(page, "Budget").getByText("Remaining: SGD -50.00")).toBeVisible();
  await expect(section(page, "Budget").getByText("Over budget.")).toBeVisible();
});

test("E2E-09: a trip with no budget has no Budget section", async ({ page, request }) => {
  const data: TripData = { ...S, budget: undefined };
  const trip = await createTrip(request, data);
  await spend(request, trip, ["2026-03-01", "Food", "SGD", 5]);
  await openAsMember(page, request, trip, data);

  await expect(total(page, "SGD 5.00")).toBeVisible();
  await expect(heading(page, "Budget")).toHaveCount(0);
  await expect(page.getByRole("main").getByText(/^Budget:/)).toHaveCount(0);
  await expect(page.getByRole("main").getByText(/^Remaining:/)).toHaveCount(0);
});

test("E2E-10: categories are grouped under their current spelling", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  const url = `/api/trips/${trip.id}/categories`;
  const headers = asCreator(trip);
  for (const [name, retryKey] of [
    ["Souvenirs", "k1"],
    ["Dives", "k2"],
  ]) {
    const added = await request.post(url, { headers, data: { name, retryKey } });
    expect(added.status()).toBe(200);
  }
  await spend(
    request,
    trip,
    ["2026-03-03", "Souvenirs", "SGD", 20],
    ["2026-03-01", "Dives", "SGD", 10],
    ["2026-03-02", "dives", "SGD", 5]
  );
  const renamed = await request.patch(url, {
    headers,
    data: { from: "Souvenirs", to: "Gifts" },
  });
  expect(renamed.status()).toBe(200);
  const deleted = await request.delete(url, { headers, data: { name: "Dives" } });
  expect(deleted.status()).toBe(200);

  await openAsMember(page, request, trip);

  await expectRows(categoryItems(page), [
    ["Gifts", "SGD 20.00"],
    ["dives", "SGD 15.00"],
  ]);
  await expectRows(recentLinks(page), [["Gifts"], ["dives"], ["Dives"]]);
});

test("E2E-11: a failed read shows no figure and Retry loads the dashboard", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await spend(request, trip, ["2026-03-01", "Food", "SGD", 5]);
  await page.route("**/api/trips/*/expenses", (route) => route.abort());
  await openAsMember(page, request, trip);

  await expect(
    page.getByRole("alert").filter({
      hasText:
        "This trip could not be loaded. Could not reach the server. Check your internet connection and try again.",
    })
  ).toBeVisible();
  await expect(heading(page, "Total spending")).toHaveCount(0);
  await expect(page.getByText("SGD 0.00")).toHaveCount(0);

  await page.evaluate(() => document.body.setAttribute("data-e2e-same-load", "1"));
  await page.unroute("**/api/trips/*/expenses");
  await button(page, "Retry").click();

  await expect(total(page, "SGD 5.00")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-e2e-same-load", "1");
});

test("E2E-12: a member who has just joined sees the dashboard", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await spend(request, trip, ["2026-03-01", "Food", "SGD", 5]);
  await page.goto(`/join/${trip.shareToken}`);
  await page.getByLabel("Your name").fill("Ben");
  await button(page, "Join").click();

  await expect(page.getByText("Joined as Ben.")).toBeVisible();
  await expect(total(page, "SGD 5.00")).toBeVisible();
  await expect(
    page.getByRole("main").getByText("Budget: SGD 1000.00", { exact: true })
  ).toBeVisible();
});

test("E2E-13 [guard]: a removed member sees no dashboard and no download", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await addExpense(request, trip, 5, "SGD");
  const member = await asJoinedMember(page, request, trip);
  await removeMember(request, trip, member);
  await page.goto(`/trips/${trip.shareToken}`);

  await expect(page.getByText("You have been removed from this trip.")).toBeVisible();
  for (const name of ["Total spending", "Spending by category", "Recent transactions"]) {
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  }
  await expect(button(page, "Export expenses")).toHaveCount(0);
});

test("E2E-23: rates read for another trip currency fail the load", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await spend(request, trip, ["2026-03-01", "Food", "JPY", 1000]);
  await page.route("**/api/trips/*/exchange-rates", (route) =>
    route.fulfill({
      json: { tripCurrency: "USD", rates: [{ currency: "JPY", rate: 0.007 }] },
    })
  );
  await openAsMember(page, request, trip);

  await expect(
    page.getByRole("alert").filter({
      hasText: "This trip could not be loaded. The server had a problem. Try again.",
    })
  ).toBeVisible();
  await expect(heading(page, "Total spending")).toHaveCount(0);
  await expect(page.getByText("SGD 7.00")).toHaveCount(0);

  await page.unroute("**/api/trips/*/exchange-rates");
  await button(page, "Retry").click();

  await expect(heading(page, "Total spending")).toBeVisible();
});

test("E2E-24: amounts that round to zero are listed at 0% with no ring", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, S);
  await setRate(request, trip, "JPY", 0.001);
  await spend(request, trip, ["2026-03-01", "Food", "JPY", 1]);
  await openAsMember(page, request, trip);

  await expect(total(page, "SGD 0.00")).toBeVisible();
  await expectRows(categoryItems(page), [["Food", "SGD 0.00", "0%"]]);
  await expect(page.getByRole("img", { name: /^Spending by category/ })).toHaveCount(0);
  await expect(page.getByText("NaN")).toHaveCount(0);
});
