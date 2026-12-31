// Fixes from the first review of the shared-only app: typed input survives a
// failed category re-read, owner controls go when ownership does, and a category
// retry key has a length limit.
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  addExpense,
  asCreator,
  button,
  createTrip,
  createdEntry,
  handOver,
  join,
  openEditor,
  seedDevice,
  J,
  type CreatedSharedTrip,
  type TripData,
} from "./support/sharedTrips";

const BY_ANA: TripData & { creatorName: string } = { ...J, creatorName: "Ana" };
const CHOOSE_AGAIN =
  "The categories have changed. Nothing was saved. Choose a category and save again.";
const DEFAULTS = ["Food", "Transport", "Accommodation", "Shopping", "Activities", "Others"];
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

test("a former owner's open trip page drops the owner controls after a refusal", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, BY_ANA);
  const ben = await join(request, trip, "Ben");
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(button(page, "Generate new link")).toBeVisible({ timeout: 20_000 });
  await expect(button(page, "Delete trip")).toBeVisible();

  await handOver(request, trip, ben);
  await button(page, "Generate new link").click();

  await expect(mainAlert(page, "Only the trip owner can do this.")).toBeVisible();
  await expect(button(page, "Generate new link")).toHaveCount(0);
  await expect(button(page, "Delete trip")).toHaveCount(0);
  await expect(button(page, "Copy link")).toBeVisible();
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
