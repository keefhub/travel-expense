// What every screen shares: size, contrast, dialogs, field errors and navigation.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { STORAGE_KEYS } from "../lib/storage";
import { createdEntry, createTrip, seedDevice } from "./support/sharedTrips";

// What the redesign promises on every screen (design.md): it fits a phone, every control is easy to
// tap, colours are readable in both themes, and a dialog never traps or loses anything.

const TRIP = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-03-01",
  endDate: "2026-03-10",
  budget: 100000,
};

const expense = (id: string, amount: number, currency: string, category: string) => ({
  id,
  amount,
  currency,
  category,
  date: "2026-03-02",
  paymentMethod: "Cash",
  location: "Kyoto",
});

const SEED = {
  [STORAGE_KEYS.trip]: TRIP,
  [STORAGE_KEYS.expenses]: [
    expense("e1", 999999999, "JPY", "Food"),
    expense("e2", 45.5, "USD", "A category with a rather long name"),
  ],
  [STORAGE_KEYS.categories]: [{ name: "A category with a rather long name", isDefault: false }],
};

async function seed(page: Page, data: Record<string, unknown> = SEED) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }, data);
}

/** Opens the record form of a shared trip this device created. */
async function openRecordForm(page: Page, request: APIRequestContext) {
  const trip = await createTrip(request);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}/expenses/new`);
}

const SCREENS = [
  { path: "/", heading: "Home" },
  { path: "/settings", heading: "Settings" },
  { path: "/trip/new", heading: "Set up your trip" },
];

for (const { path, heading } of SCREENS) {
  test(`${path} fits a 375px phone and every control is at least 44px tall`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await seed(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375
    );

    const controls = page
      .locator("main, nav")
      .locator("button, a, select, input:not([type=radio]):not([type=checkbox])");
    const heights = await controls.evaluateAll((elements) =>
      elements.map((element) => ({
        name: element.getAttribute("aria-label") ?? element.id ?? element.textContent,
        height: element.getBoundingClientRect().height,
      }))
    );
    expect(heights.length).toBeGreaterThan(4);
    expect(heights.filter(({ height }) => height < 44)).toEqual([]);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`text and control colours are readable in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");

    const ratios = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement("span"));
      const luminance = (token: string) => {
        probe.style.color = `var(--${token})`;
        const [r, g, b] = getComputedStyle(probe)
          .color.match(/[\d.]+/g)!
          .map(Number)
          .map((v) => v / 255)
          .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a: string, b: string) => {
        const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (high + 0.05) / (low + 0.05);
      };
      const surfaces = ["background", "surface", "field"];
      const texts = ["foreground", "muted", "accent-text", "danger", "warning", "success"];
      const pairs: [string, string, number][] = [
        ...texts.flatMap((t) => surfaces.map((s): [string, string, number] => [t, s, 4.5])),
        ...["accent", "border-strong"].flatMap((t) =>
          surfaces.map((s): [string, string, number] => [t, s, 3])
        ),
        ["accent-foreground", "accent", 4.5],
        ["accent-text", "accent-soft", 4.5],
        ["danger-foreground", "danger", 4.5],
        ["panel-foreground", "panel", 4.5],
        ["panel-muted", "panel", 4.5],
        ["panel-warning", "panel", 4.5],
      ];
      return pairs.map(([a, b, min]) => ({ pair: `${a} on ${b}`, min, ratio: ratio(a, b) }));
    });

    expect(ratios.filter(({ ratio, min }) => !(ratio >= min))).toEqual([]);
  });
}

test("a dialog keeps typed text on a press outside, and Escape closes it and gives focus back", async ({
  page,
  request,
}) => {
  await openRecordForm(page, request);
  const category = page.getByLabel("Category", { exact: true });
  await category.focus();
  await category.selectOption({ index: 0 });

  const dialog = page.getByRole("dialog", { name: "Add category" });
  const name = dialog.getByLabel("Category name");
  await expect(name).toBeFocused();
  await name.fill("Museums");

  await page.mouse.click(10, 10);
  await expect(name).toHaveValue("Museums");

  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () =>
          document.activeElement?.closest("main, nav") !== null &&
          document.activeElement?.closest("dialog") === null
      )
    ).toBe(false);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(category).toBeFocused();
  await expect(page.getByRole("option", { name: "Museums" })).toHaveCount(0);
});

test("a field's error is tied to the field", async ({ page, request }) => {
  await openRecordForm(page, request);
  await page.getByRole("button", { name: "Save expense" }).click();

  const amount = page.getByLabel("Amount", { exact: true });
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(amount).toHaveAccessibleDescription("Enter an amount.");
});

test("the navigation is at the bottom on a phone and at the top on a desktop", async ({ page }) => {
  await seed(page);
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav).toBeVisible();
  const phone = await nav.boundingBox();
  expect(Math.round(phone!.y + phone!.height)).toBe(760);

  await page.setViewportSize({ width: 1280, height: 800 });
  const desktop = await nav.boundingBox();
  expect(desktop!.y).toBe(0);
  const title = await page.getByRole("heading", { name: "Home" }).boundingBox();
  expect(title!.y).toBeGreaterThanOrEqual(desktop!.height);
});

test("an unknown address says so and leads home", async ({ page }) => {
  await seed(page);
  await page.goto("/nothing-here");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
});

test("large amounts stay whole on a 320px phone", async ({ page, request }) => {
  test.slow();
  await page.setViewportSize({ width: 320, height: 700 });
  await openRecordForm(page, request);
  const amount = page.getByLabel("Amount", { exact: true });
  await amount.fill("999999999");
  expect(await amount.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2026-03-02");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Kyoto");
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByRole("heading", { name: "Expense details" })).toBeVisible({
    timeout: 30_000,
  });
  // By address: on a phone this narrow the dev server's own badge covers the bar.
  await page.goto(new URL(page.url()).pathname.replace(/\/expenses\/.*/, ""));

  const total = page.getByRole("listitem").filter({ hasText: "100%" }).getByText(/999999999/);
  await expect(total).toBeVisible({ timeout: 30_000 });
  // One line high: the number is not broken in two.
  expect((await total.boundingBox())!.height).toBeLessThan(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
