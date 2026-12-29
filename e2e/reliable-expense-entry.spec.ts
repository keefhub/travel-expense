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

// Creates a shared trip with member Ana and seeds Ana's device. Answers the
// path of her "Record an expense" screen.
async function seedSharedTripAsAna(
  page: Page,
  request: APIRequestContext
): Promise<string> {
  const created = await request.post("/api/trips", { data: TRIP });
  expect(created.status()).toBe(201);
  const trip = (await created.json()) as { id: string; shareToken: string };

  const joined = await request.post(`/api/join/${trip.shareToken}`, {
    data: { name: "Ana" },
  });
  expect(joined.status()).toBe(201);
  const ana = (await joined.json()) as {
    participantId: string;
    participantToken: string;
  };

  await page.addInitScript(
    (entry) => {
      window.localStorage.setItem("travel-expense:joined-trips", JSON.stringify([entry]));
    },
    {
      tripId: trip.id,
      shareToken: trip.shareToken,
      participantId: ana.participantId,
      participantToken: ana.participantToken,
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

    await expect(page).toHaveURL("/");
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
