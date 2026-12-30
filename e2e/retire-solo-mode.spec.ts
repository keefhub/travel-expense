// Old solo data on a device: offered for download and confirmed erasing.
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import {
  STORAGE_KEYS,
  button,
  createTrip,
  join,
  joinedEntry,
  linkOf,
  seedDevice,
} from "./support/sharedTrips";

// O: the old solo trip and everything stored with it.
const TRIP = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-03-01",
  endDate: "2026-03-10",
  budget: 100000,
};

const E1 = {
  id: "e1",
  amount: 1200,
  currency: "JPY",
  category: "Food",
  date: "2026-03-02",
  paymentMethod: "Cash",
  location: "Tokyo",
};

const E2 = {
  id: "e2",
  amount: 12.5,
  currency: "SGD",
  category: "Food",
  date: "2026-03-03",
  paymentMethod: "Cash",
  location: "Changi",
};

const O = {
  trip: TRIP,
  expenses: [E1, E2],
  categories: [{ name: "Souvenirs", isDefault: false }],
  exchangeRates: [{ currency: "SGD", rate: 110 }],
};

const SOLO = ["trip", "expenses", "categories", "exchangeRates"] as const;
type SoloData = Partial<Record<(typeof SOLO)[number], unknown>>;

const HEADER = "Date,Category,Currency,Amount,Payment Method,Location,Description";
const csvFile = (...lines: string[]) => `\uFEFF${[HEADER, ...lines].join("\r\n")}`;
const FILE = csvFile(
  "2026-03-02,Food,JPY,1200,Cash,Tokyo,",
  "2026-03-03,Food,SGD,12.50,Cash,Changi,"
);

const TRIP_LINE = "Japan, 2026-03-01 to 2026-03-10";
const UNREADABLE = "The old trip on this device cannot be read. Nothing has been erased.";
const NO_EXPENSES = "It has no expenses to download.";
const ERASE_FAILED = "The old trip could not be erased. Try again.";
const PARAGRAPHS = [
  "The old trip and its expenses are erased from this device and cannot be recovered.",
  "Its budget, exchange rates and categories are erased too, and are not in the CSV file.",
  "Your shared trips stay.",
];

const cardHeading = (page: Page) =>
  page.getByRole("heading", { level: 2, name: "Old trip", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Erase old trip?" });

/** The four solo values as stored, in the order of SOLO. */
const soloStrings = (page: Page) =>
  page.evaluate(
    (keys) => keys.map((key) => window.localStorage.getItem(key)),
    SOLO.map((name) => STORAGE_KEYS[name])
  );

/** What soloStrings returns while the seeded values are kept. */
const stringsOf = (data: SoloData) =>
  SOLO.map((name) => (data[name] === undefined ? null : JSON.stringify(data[name])));

const ABSENT = [null, null, null, null];

const writeSolo = (page: Page, data: SoloData) =>
  page.evaluate(
    (entries) => {
      for (const [key, value] of entries) window.localStorage.setItem(key, value);
    },
    SOLO.flatMap((name): [string, string][] =>
      data[name] === undefined ? [] : [[STORAGE_KEYS[name], JSON.stringify(data[name])]]
    )
  );

async function openSettings(page: Page, data: SoloData = O) {
  await seedDevice(page, data);
  await page.goto("/settings");
  await expect(cardHeading(page)).toBeVisible();
}

async function download(page: Page): Promise<{ name: string; text: string }> {
  const pending = page.waitForEvent("download");
  await button(page, "Download CSV").click();
  const file = await pending;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
}

async function openDialog(page: Page) {
  await button(page, "Erase old trip").click();
  await expect(dialog(page)).toBeVisible();
}

const confirmErase = (page: Page) =>
  dialog(page).getByRole("button", { name: "Erase for good", exact: true }).click();

async function expectCardGone(page: Page) {
  await expect(cardHeading(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("E2E-01: a stored old trip is shown on Settings and downloads as expenses.csv", async ({
  page,
}) => {
  await openSettings(page);
  await expect(page.getByText(TRIP_LINE)).toBeVisible();

  expect(await download(page)).toEqual({ name: "expenses.csv", text: FILE });
  expect(await soloStrings(page)).toEqual(stringsOf(O));
});

test("E2E-02: the CSV guards a formula and shows a large yen amount whole", async ({ page }) => {
  const data = { ...O, expenses: [{ ...E1, amount: 2000000000, location: "=x" }] };
  await openSettings(page, data);
  await expect(page.getByText(TRIP_LINE)).toBeVisible();

  expect(await download(page)).toEqual({
    name: "expenses.csv",
    text: csvFile("2026-03-02,Food,JPY,2000000000,Cash,'=x,"),
  });
  expect(await soloStrings(page)).toEqual(stringsOf(data));
});

test("E2E-03: erasing after a confirmation removes the four solo values for good", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openSettings(page);
  await openDialog(page);

  for (const text of PARAGRAPHS) {
    await expect(dialog(page).getByText(text, { exact: true })).toBeVisible();
  }
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(0);

  // "Erase for good" sits before "Cancel" in the tab order.
  const erase = dialog(page).getByRole("button", { name: "Erase for good" });
  await page.keyboard.press("Shift+Tab");
  await expect(erase).toBeFocused();
  await page.keyboard.press("Enter");

  await expectCardGone(page);
  expect(await soloStrings(page)).toEqual(ABSENT);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(cardHeading(page)).toHaveCount(0);
});

test("E2E-04: the old trip is kept when the erase is not confirmed", async ({ page }) => {
  await openSettings(page);

  const expectKept = async () => {
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(cardHeading(page)).toBeVisible();
    await expect(button(page, "Download CSV")).toBeVisible();
    expect(await soloStrings(page)).toEqual(stringsOf(O));
  };

  await openDialog(page);
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expectKept();

  await openDialog(page);
  await page.keyboard.press("Escape");
  await expectKept();

  await openDialog(page);
  await page.reload();
  await expectKept();

  await openDialog(page);
  await page.goto("/trip/new");
  await page.goBack();
  await expectKept();
});

const DAMAGED: { name: string; data: SoloData; key: "expenses" | "exchangeRates"; raw: string }[] = [
  { name: "expenses that do not parse", data: {}, key: "expenses", raw: "{bad" },
  { name: "expenses of the wrong shape", data: {}, key: "expenses", raw: '{"a":1}' },
  {
    name: "damaged rates beside an old trip",
    data: O,
    key: "exchangeRates",
    raw: '[{"currency":1}]',
  },
];

for (const { name, data, key, raw } of DAMAGED) {
  test(`E2E-05: ${name} are reported and not erased`, async ({ page }) => {
    await seedDevice(page, data);
    await page.addInitScript(
      ([storageKey, value]) => window.localStorage.setItem(storageKey, value),
      [STORAGE_KEYS[key], raw] as const
    );
    await page.goto("/settings");

    await expect(page.getByText(UNREADABLE)).toBeVisible();
    await expect(cardHeading(page)).toBeVisible();
    await expect(button(page, "Download CSV")).toHaveCount(0);
    await expect(button(page, "Erase old trip")).toHaveCount(0);

    const expected = stringsOf(data);
    expected[SOLO.indexOf(key)] = raw;
    expect(await soloStrings(page)).toEqual(expected);
  });
}

test("E2E-06: a failed erase keeps everything and can be tried again", async ({ page }) => {
  await openSettings(page);
  await page.evaluate((expensesKey) => {
    const original = Storage.prototype.removeItem;
    Object.assign(window, { restoreRemove: () => (Storage.prototype.removeItem = original) });
    Storage.prototype.removeItem = function (key: string) {
      if (key === expensesKey) throw new DOMException("blocked", "SecurityError");
      original.call(this, key);
    };
  }, STORAGE_KEYS.expenses);

  await openDialog(page);
  await confirmErase(page);
  await expect(dialog(page).getByText(ERASE_FAILED)).toBeVisible();
  await expect(page.locator("h2", { hasText: "Old trip" }).first()).toBeVisible();
  await expect(page.getByText(TRIP_LINE)).toBeVisible();
  expect(await soloStrings(page)).toEqual(stringsOf(O));

  await page.evaluate(() => (window as unknown as { restoreRemove: () => void }).restoreRemove());
  await confirmErase(page);
  await expectCardGone(page);
  expect(await soloStrings(page)).toEqual(ABSENT);
});

test("E2E-07: values damaged while the dialog is open are not erased", async ({ page }) => {
  await openSettings(page);
  await openDialog(page);
  await page.evaluate((key) => window.localStorage.setItem(key, "{bad"), STORAGE_KEYS.expenses);
  await confirmErase(page);

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(UNREADABLE)).toBeVisible();
  const expected = stringsOf(O);
  expected[SOLO.indexOf("expenses")] = "{bad";
  expect(await soloStrings(page)).toEqual(expected);
});

test("E2E-08: a full device still offers download and erase", async ({ page }) => {
  await seedDevice(page, O);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto("/settings");

  await expect(button(page, "Download CSV")).toBeVisible();
  await expect(button(page, "Erase old trip")).toBeVisible();
});

test("E2E-09: expenses without a trip can be downloaded", async ({ page }) => {
  await openSettings(page, { expenses: [E1] });

  await expect(button(page, "Download CSV")).toBeVisible();
  await expect(page.getByText(/Japan,/)).toHaveCount(0);
});

test("E2E-09: a trip without expenses has nothing to download and can be erased", async ({
  page,
}) => {
  await openSettings(page, { trip: TRIP });

  await expect(page.getByText(NO_EXPENSES)).toBeVisible();
  await expect(button(page, "Download CSV")).toHaveCount(0);

  await openDialog(page);
  await confirmErase(page);
  await expectCardGone(page);
  expect(await soloStrings(page)).toEqual(ABSENT);
});

test("E2E-10: a trip erased in another tab leaves this tab without a card or a file", async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let downloads = 0;
  page.on("download", () => downloads++);

  await openSettings(page);
  const other = await context.newPage();
  const eraseInOtherTab = async () => {
    await other.goto("/settings");
    await openDialog(other);
    await confirmErase(other);
    await expectCardGone(other);
  };

  await eraseInOtherTab();
  await button(page, "Download CSV").click();
  await expectCardGone(page);
  await page.waitForTimeout(500);
  expect(downloads).toBe(0);

  await writeSolo(page, O);
  await page.reload();
  await expect(cardHeading(page)).toBeVisible();
  await openDialog(page);
  await eraseInOtherTab();
  await confirmErase(page);
  await expectCardGone(page);
  await expect(page.getByText(ERASE_FAILED)).toHaveCount(0);
  expect(await soloStrings(page)).toEqual(ABSENT);
  expect(errors).toEqual([]);
});

test("E2E-25: erasing the old trip keeps the access to shared trips", async ({ page, request }) => {
  const linked = await createTrip(request);
  const korea = {
    destinationCountry: "South Korea",
    currency: "KRW",
    startDate: "2026-10-01",
    endDate: "2026-10-10",
  };
  const joined = await createTrip(request, korea);
  const sam = await join(request, joined, "Sam");
  const sharedTripLink = linkOf(linked);
  const joinedTrips = [joinedEntry(joined, sam, "Sam", korea)];

  await page.route("**/api/**", (route) => route.abort());
  await seedDevice(page, { ...O, sharedTripLink, joinedTrips });
  await page.goto("/settings");
  await expect(cardHeading(page)).toBeVisible();

  await openDialog(page);
  await confirmErase(page);
  await expectCardGone(page);

  expect(await soloStrings(page)).toEqual(ABSENT);
  expect(
    await page.evaluate(
      (keys) => keys.map((key) => window.localStorage.getItem(key)),
      [STORAGE_KEYS.sharedTripLink, STORAGE_KEYS.joinedTrips]
    )
  ).toEqual([JSON.stringify(sharedTripLink), JSON.stringify(joinedTrips)]);
});
