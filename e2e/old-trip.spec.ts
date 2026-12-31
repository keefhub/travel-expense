// The old solo trip left on a device: it can only be downloaded or erased.
import { readFile } from "node:fs/promises";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import {
  barLink,
  newDevice,
  STORAGE_KEYS,
  button,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  linkOf,
  seedDevice,
  storedJson,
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

test("the CSV guards a formula and shows a large yen amount whole", async ({ page }) => {
  const data = { ...O, expenses: [{ ...E1, amount: 2000000000, location: "=x" }] };
  await openSettings(page, data);
  await expect(page.getByText(TRIP_LINE)).toBeVisible();

  expect(await download(page)).toEqual({
    name: "expenses.csv",
    text: csvFile("2026-03-02,Food,JPY,2000000000,Cash,'=x,"),
  });
  expect(await soloStrings(page)).toEqual(stringsOf(data));
});

test("erasing after a confirmation removes the four solo values for good", async ({ page }) => {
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

test("the old trip is kept when the erase is not confirmed", async ({ page }) => {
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

const DAMAGED: { name: string; data: SoloData; key: "expenses" | "exchangeRates"; raw: string }[] =
  [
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
  test(`${name} are reported and not erased`, async ({ page }) => {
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

test("a failed erase keeps everything and can be tried again", async ({ page }) => {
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

test("values damaged while the dialog is open are not erased", async ({ page }) => {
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

test("a full device still offers download and erase", async ({ page }) => {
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

test("expenses without a trip can be downloaded", async ({ page }) => {
  await openSettings(page, { expenses: [E1] });

  await expect(button(page, "Download CSV")).toBeVisible();
  await expect(page.getByText(/Japan,/)).toHaveCount(0);
});

test("a trip without expenses has nothing to download and can be erased", async ({ page }) => {
  await openSettings(page, { trip: TRIP });

  await expect(page.getByText(NO_EXPENSES)).toBeVisible();
  await expect(button(page, "Download CSV")).toHaveCount(0);

  await openDialog(page);
  await confirmErase(page);
  await expectCardGone(page);
  expect(await soloStrings(page)).toEqual(ABSENT);
});

test("a trip erased in another tab leaves this tab without a card or a file", async ({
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

test("erasing the old trip keeps the access to shared trips", async ({ page, request }) => {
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

// J, the joined trip of the rows below, and C, the created one.
const KOREA = {
  destinationCountry: "South Korea",
  currency: "KRW",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
};

const THAILAND = {
  destinationCountry: "Thailand",
  currency: "THB",
  startDate: "2026-11-01",
  endDate: "2026-11-05",
};

async function joinedKorea(request: APIRequestContext) {
  const trip = await createTrip(request, KOREA);
  const sam = await join(request, trip, "Sam");
  return { trip, entry: joinedEntry(trip, sam, "Sam", KOREA) };
}

const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });

const tripLink = (page: Page, name: string) => page.getByRole("main").getByRole("link", { name });

const setupTitle = (page: Page) =>
  page.getByRole("heading", { name: "Set up your trip", exact: true });

const tripHeading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

const atPath = (page: Page, path: string) =>
  expect.poll(() => new URL(page.url()).pathname).toBe(path);

/** `/` while an old trip exists: one h1 "Home" and the card. */
async function expectHomeWithCard(page: Page) {
  await atPath(page, "/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Home"]);
  await expect(cardHeading(page)).toBeVisible();
}

/** Writes a raw value once per tab, before the first render. */
async function seedRaw(page: Page, key: string, raw: string) {
  await page.addInitScript(
    ([storageKey, value]) => {
      if (window.sessionStorage.getItem(`e2e:raw:${storageKey}`) !== null) return;
      window.sessionStorage.setItem(`e2e:raw:${storageKey}`, "1");
      window.localStorage.setItem(storageKey, value);
    },
    [key, raw] as const
  );
}

test("/ offers the old trip for download above the setup form", async ({ page }) => {
  await seedDevice(page, O);
  await page.goto("/");

  await expectHomeWithCard(page);
  await expect(page.getByText(TRIP_LINE)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Set up your trip" })).toBeVisible();
  expect(await download(page)).toEqual({ name: "expenses.csv", text: FILE });
  expect(await soloStrings(page)).toEqual(stringsOf(O));
});

test("/ with an old trip and a joined trip stays put and links no solo screen", async ({
  page,
  request,
}) => {
  const korea = await joinedKorea(request);
  await seedDevice(page, { ...O, joinedTrips: [korea.entry] });
  await page.goto("/");

  await expectHomeWithCard(page);
  await expect(tripLink(page, "South Korea — Joined")).toBeVisible();
  await expect(link(page, "New trip")).toHaveAttribute("href", "/trip/new");
  await expect(barLink(page, "Add Expense")).toHaveAttribute(
    "href",
    `/trips/${korea.trip.shareToken}/expenses/new`
  );
  await expect(
    page.locator('a[href="/trip/edit"], a[href="/categories"], a[href^="/expenses/"]')
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Edit trip" })).toHaveCount(0);
  await expect(barLink(page, "Categories")).toHaveCount(0);
  await expect(setupTitle(page)).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Primary" }).locator('[aria-current="page"]')
  ).toHaveText(["Home"]);
  await atPath(page, "/");
});

test("an empty device is offered only a shared trip", async ({ page }) => {
  await page.goto("/");
  await expect(setupTitle(page)).toBeVisible();
  await expect(cardHeading(page)).toHaveCount(0);
  await expect(barLink(page, "Categories")).toHaveCount(0);
  await expect(barLink(page, "Add Expense")).toHaveAttribute("href", "/");

  await page.goto("/settings");
  await expect(page.getByRole("main").getByLabel("Theme")).toBeVisible();
  await expect(cardHeading(page)).toHaveCount(0);
  await expect(button(page, "Reset app data")).toHaveCount(0);
  await expect(page.getByText("Export expenses")).toHaveCount(0);
});

test("Settings on a device with a created trip holds only the theme", async ({ page, request }) => {
  const trip = await createTrip(request, THAILAND);
  await seedDevice(page, { createdTrips: [createdEntry(trip, THAILAND)] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page, "Thailand")).toBeVisible();
  await barLink(page, "Settings").click();

  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByLabel("Theme")).toBeVisible();
  await expect(button(page, "Reset app data")).toHaveCount(0);
  for (const text of [/Invite friends/i, /Trip currency/i, /Exchange rate/i]) {
    await expect(main.getByText(text)).toHaveCount(0);
  }
});

test("erasing on / leaves only the setup form", async ({ page }) => {
  await seedDevice(page, O);
  await page.goto("/");
  await expectHomeWithCard(page);
  await openDialog(page);
  await confirmErase(page);
  await expectCardGone(page);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Set up your trip"]);
  await expect(cardHeading(page)).toHaveCount(0);
});

test("after erasing on / the shared trips open and the old link keeps its creator", async ({
  page,
  request,
}) => {
  const linked = await createTrip(request);
  await join(request, linked, "Mei");
  const korea = await joinedKorea(request);
  await seedDevice(page, { ...O, sharedTripLink: linkOf(linked), joinedTrips: [korea.entry] });
  await page.goto("/");
  await expectHomeWithCard(page);
  await openDialog(page);
  await confirmErase(page);

  await atPath(page, `/trips/${linked.shareToken}`);
  await expect(tripHeading(page, "Japan")).toBeVisible();

  const open = async (name: string) => {
    await button(page, "Switch trip").click();
    const rows = page.getByRole("dialog").getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: "Shared trip — Created" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "South Korea — Joined" })).toHaveCount(1);
    await page.getByRole("dialog").getByRole("link", { name }).click();
  };

  await open("South Korea — Joined");
  await atPath(page, `/trips/${korea.trip.shareToken}`);
  await expect(page.getByText("Joined as Sam.")).toBeVisible();

  await open("Shared trip — Created");
  await atPath(page, `/trips/${linked.shareToken}`);
  await page.getByRole("link", { name: "Manage participants" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Mei" }).getByRole("button", { name: "Remove" })
  ).toBeVisible();
});

test("the old link is listed as Shared trip and its join address opens it", async ({
  page,
  request,
}) => {
  const linked = await createTrip(request);
  const thailand = await createTrip(request, THAILAND);
  await seedDevice(page, {
    ...O,
    sharedTripLink: linkOf(linked),
    createdTrips: [createdEntry(thailand, THAILAND)],
  });
  await page.goto("/");
  await expectHomeWithCard(page);

  await button(page, "Switch trip").click();
  const rows = page.getByRole("dialog").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: "Shared trip — Created" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "Thailand — Created" })).toHaveCount(1);
  await expect(page.getByRole("dialog").getByText("Own trip")).toHaveCount(0);

  await page.goto(`/join/${linked.shareToken}`);
  await atPath(page, `/trips/${linked.shareToken}`);
  await expect(tripHeading(page, "Japan")).toBeVisible();
});

test("an unreadable old trip does not block a joined trip", async ({ page, request }) => {
  const korea = await joinedKorea(request);
  await seedDevice(page, { trip: {}, joinedTrips: [korea.entry] });
  await seedRaw(page, STORAGE_KEYS.expenses, "{bad");
  await page.goto("/");

  await expect(page.getByText(UNREADABLE)).toBeVisible();
  await expect(button(page, "Erase old trip")).toHaveCount(0);
  await tripLink(page, "South Korea — Joined").click();

  await atPath(page, `/trips/${korea.trip.shareToken}`);
  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  expect(
    await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEYS.expenses)
  ).toBe("{bad");
});

test("Home leads to the old trip except while a shared trip is on screen", async ({
  page,
  request,
}) => {
  const trip = await createTrip(request, THAILAND);
  await seedDevice(page, { ...O, createdTrips: [createdEntry(trip, THAILAND)] });
  await page.goto("/settings");
  await expect(cardHeading(page)).toBeVisible();
  await barLink(page, "Home").click();
  await expectHomeWithCard(page);

  await page.goto(`/trips/${trip.shareToken}`);
  await expect(tripHeading(page, "Thailand")).toBeVisible();
  await expect(barLink(page, "Home")).toHaveAttribute("href", `/trips/${trip.shareToken}`);
  await barLink(page, "Settings").click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await barLink(page, "Home").click();
  await expectHomeWithCard(page);
});

test("the old solo addresses lead to the old trip card, or to setup on an empty device", async ({
  page,
  request,
  browser,
}) => {
  const korea = await joinedKorea(request);
  const empty = await newDevice(browser);
  await seedDevice(page, { ...O, joinedTrips: [korea.entry] });

  for (const address of ["/expenses/new", "/expenses/e1", "/categories", "/trip/edit"]) {
    await page.goto(address);
    await atPath(page, "/");
    await expect(cardHeading(page)).toBeVisible();
    await expect(button(page, "Download CSV")).toBeVisible();

    await empty.goto(address);
    await atPath(empty, "/");
    await expect(empty.getByLabel("Your name")).toBeVisible();
    await expect(button(empty, "Save expense")).toHaveCount(0);
  }
  await empty.context().close();
});

test("the old new-expense address opens the held trip, not its form", async ({ page, request }) => {
  const trip = await createTrip(request, THAILAND);
  await seedDevice(page, { createdTrips: [createdEntry(trip, THAILAND)] });
  await page.goto("/expenses/new");

  await expect(tripHeading(page, "Thailand")).toBeVisible();
  await atPath(page, `/trips/${trip.shareToken}`);
  await expect(page.getByLabel("Amount", { exact: true })).toHaveCount(0);
});

test("a browser that refuses reads is offered setup and no old trip", async ({ page }) => {
  await seedDevice(page, O);
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
  await page.goto("/");

  await expect(setupTitle(page)).toBeVisible();
  await expect(cardHeading(page)).toHaveCount(0);
});

test("the old app's data is offered on / and Settings and left unchanged", async ({
  page,
  request,
}) => {
  const linked = await createTrip(request);
  const korea = await joinedKorea(request);
  const data = { ...O, sharedTripLink: linkOf(linked), joinedTrips: [korea.entry] };
  await seedDevice(page, data);
  const keys = Object.keys(data) as (keyof typeof data)[];
  const strings = () =>
    page.evaluate(
      (names) => names.map((name) => window.localStorage.getItem(name)),
      keys.map((key) => STORAGE_KEYS[key])
    );
  const seeded = keys.map((key) => JSON.stringify(data[key]));

  await page.goto("/");
  await expectHomeWithCard(page);
  await expect(button(page, "Download CSV")).toBeVisible();

  await page.goto("/settings");
  await expect(cardHeading(page)).toBeVisible();
  await expect(button(page, "Download CSV")).toBeVisible();

  await button(page, "Switch trip").click();
  await page.getByRole("dialog").getByRole("link", { name: "South Korea — Joined" }).click();
  await expect(page.getByText("Joined as Sam.")).toBeVisible();
  expect(await strings()).toEqual(seeded);
});

test("erasing the old trip keeps what was typed in the setup form", async ({ page }) => {
  await seedDevice(page, O);
  await page.goto("/");
  await expectHomeWithCard(page);
  await page.getByLabel("Your name").fill("Amira");
  await page.getByLabel("Destination country").selectOption("Japan");

  // The form warns before a reload, not before this.
  await openDialog(page);
  await confirmErase(page);
  await expectCardGone(page);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Set up your trip"]);
  await expect(page.getByLabel("Your name")).toHaveValue("Amira");
  await expect(page.getByLabel("Destination country")).toHaveValue("Japan");
});

test("erasing the old trip keeps the trips created on this device", async ({ page, request }) => {
  const trip = await createTrip(request, THAILAND);
  const createdTrips = [createdEntry(trip, THAILAND)];
  await page.route("**/api/**", (route) => route.abort());
  await seedDevice(page, { ...O, createdTrips });
  await page.goto("/settings");

  await openDialog(page);
  await confirmErase(page);
  await expectCardGone(page);

  expect(await soloStrings(page)).toEqual(ABSENT);
  expect(await storedJson(page, "createdTrips")).toEqual(createdTrips);
});
