import { test, expect, type APIRequestContext, type Page, type Route } from "@playwright/test";
import { encode } from "uqr";
import {
  asCreator,
  button,
  createTrip,
  createdEntry,
  join,
  joinedEntry,
  removeMember,
  seedDevice,
  storedJoined,
  type CreatedSharedTrip,
  type Participant,
} from "./support/sharedTrips";

const NOT_LOADED = "The invite link could not be loaded.";
const NO_SHARE_MENU = "Could not open the share menu. Copy the link instead.";

type ShareData = { url?: string; title?: string; text?: string };
type Probe = Window & { e2eShares?: ShareData[]; e2eWrites?: number };

// T: a fresh trip J with joined member Ben.
interface Trip {
  trip: CreatedSharedTrip;
  ben: Participant;
}

async function createT(request: APIRequestContext): Promise<Trip> {
  const trip = await createTrip(request);
  const ben = await join(request, trip, "Ben");
  return { trip, ben };
}

/** Replaces `navigator.share` before load by a stub that records and resolves or rejects. */
async function stubShareMenu(page: Page, rejectWith?: string): Promise<void> {
  await page.addInitScript((errorName) => {
    const probe = window as Probe;
    probe.e2eShares = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: ShareData) => {
        probe.e2eShares?.push({ ...data });
        return errorName === null
          ? Promise.resolve()
          : Promise.reject(new DOMException("e2e", errorName));
      },
    });
  }, rejectWith ?? null);
}

async function removeShareMenu(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Reflect.deleteProperty(navigator, "share");
    Reflect.deleteProperty(Navigator.prototype, "share");
  });
}

const shares = (page: Page) => page.evaluate(() => (window as Probe).e2eShares ?? []);

const joinUrl = (baseURL: string | undefined, shareToken: string) =>
  `${new URL(baseURL ?? "").origin}/join/${shareToken}`;

const linkText = (page: Page, url: string) => page.getByText(url, { exact: true });
const anyJoinText = (page: Page) => page.getByText(/\/join\//);
const heading = (page: Page) => page.getByRole("heading", { name: "Share link", exact: true });
const qrImage = (page: Page) =>
  page.getByRole("img", { name: "QR code for the invite link", exact: true });
const mainAlerts = (page: Page) => page.getByRole("main").getByRole("alert");

/** The image holds exactly the squares `uqr` gives for `url`, one path step per dark one. */
async function expectCodeOf(page: Page, url: string): Promise<void> {
  const { size, data } = encode(url, { ecc: "M", border: 4 });
  const d = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x},${y}h1v1h-1z` : "")))
    .join("");
  const image = qrImage(page);
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("viewBox", `0 0 ${size} ${size}`);
  await expect(image.locator("path")).toHaveAttribute("d", d);
}

/** Ben's page, loaded with the invite shown. */
async function openBen(page: Page, { trip, ben }: Trip, url: string): Promise<void> {
  await seedDevice(page, { joinedTrips: [joinedEntry(trip, ben, "Ben")] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(page.getByRole("link", { name: "View participants", exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(linkText(page, url)).toBeVisible();
}

/** Holds every `/invite` request from now on until `release` is called. */
async function holdInvite(page: Page, trip: CreatedSharedTrip) {
  let open = () => {};
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  const sent: string[] = [];
  await page.route(`**/api/trips/${trip.id}/invite`, async (route) => {
    sent.push(route.request().url());
    await gate;
    await route.continue();
  });
  return { sent, release: () => open() };
}

/** Aborts `/invite` requests until `letThrough` is called. */
async function blockInvite(page: Page, trip: CreatedSharedTrip) {
  let blocked = true;
  await page.route(`**/api/trips/${trip.id}/invite`, (route) =>
    blocked ? route.abort() : route.continue()
  );
  return () => {
    blocked = false;
  };
}

const clipboardText = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function expectNoInvite(page: Page): Promise<void> {
  await expect(button(page, "Share invite")).toHaveCount(0);
  await expect(button(page, "Copy link")).toHaveCount(0);
  await expect(anyJoinText(page)).toHaveCount(0);
  await expect(qrImage(page)).toHaveCount(0);
}

test("E2E-01: a member sees the invite and only the owner can replace the link", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await stubShareMenu(page);
  await openBen(page, t, url);

  await expect(heading(page)).toBeVisible();
  await expect(button(page, "Share invite")).toBeVisible();
  await expect(button(page, "Copy link")).toBeVisible();
  await expect(button(page, "Generate new link")).toHaveCount(0);

  const context = await browser.newContext();
  try {
    const creator = await context.newPage();
    await stubShareMenu(creator);
    await seedDevice(creator, { createdTrips: [createdEntry(t.trip)] });
    await creator.goto(`/trips/${t.trip.shareToken}`);
    await expect(linkText(creator, url)).toBeVisible({ timeout: 30_000 });
    await expect(heading(creator)).toBeVisible();
    await expect(button(creator, "Share invite")).toBeVisible();
    await expect(button(creator, "Copy link")).toBeVisible();
    await expect(button(creator, "Generate new link")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("E2E-02: a member sends the join address alone to the share menu", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await stubShareMenu(page);
  await openBen(page, t, url);
  const before = await storedJoined(page);

  await button(page, "Share invite").click();

  await expect.poll(() => shares(page)).toHaveLength(1);
  await expect(button(page, "Share invite")).toBeEnabled();
  expect(await shares(page)).toStrictEqual([{ url }]);
  await expect(mainAlerts(page)).toHaveCount(0);
  expect(await storedJoined(page)).toEqual(before);
});

test("E2E-03: the shared address opens the join screen for a friend", async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const t = await createT(request);
  await stubShareMenu(page);
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));
  await button(page, "Share invite").click();
  await expect.poll(() => shares(page)).toHaveLength(1);
  const [{ url }] = await shares(page);
  expect(url).toBeTruthy();

  const context = await browser.newContext();
  try {
    const friend = await context.newPage();
    await friend.goto(url ?? "");
    await expect(friend.getByLabel("Your name")).toBeVisible({ timeout: 30_000 });
  } finally {
    await context.close();
  }
});

test("E2E-04: a member shares the current link after the owner replaced it", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const oldUrl = joinUrl(baseURL, t.trip.shareToken);
  await stubShareMenu(page);
  await openBen(page, t, oldUrl);
  const replaced = await request.post(`/api/trips/${t.trip.id}/regenerate`, {
    headers: asCreator(t.trip),
  });
  expect(replaced.status()).toBe(200);
  const { shareToken } = (await replaced.json()) as { shareToken: string };
  const newUrl = joinUrl(baseURL, shareToken);

  await button(page, "Share invite").click();

  await expect.poll(() => shares(page)).toHaveLength(1);
  expect(await shares(page)).toStrictEqual([{ url: newUrl }]);
  await expect(linkText(page, newUrl)).toBeVisible();
  await expect(page.getByText(`/join/${t.trip.shareToken}`)).toHaveCount(0);
});

test("E2E-05: nothing is shared when the current invite cannot be checked", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  await stubShareMenu(page);
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));
  await blockInvite(page, t.trip);

  await button(page, "Share invite").click();

  await expect(page.getByText(NOT_LOADED, { exact: true })).toBeVisible();
  await expect(button(page, "Try again")).toBeVisible();
  expect(await shares(page)).toEqual([]);
  await expectNoInvite(page);
});

test("E2E-06: trying again brings the invite back and it can be shared", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await stubShareMenu(page);
  await openBen(page, t, url);
  const letThrough = await blockInvite(page, t.trip);
  await button(page, "Share invite").click();
  await expect(page.getByText(NOT_LOADED, { exact: true })).toBeVisible();
  expect(await shares(page)).toEqual([]);
  letThrough();

  await button(page, "Try again").click();

  await expect(linkText(page, url)).toBeVisible();
  await expect(button(page, "Copy link")).toBeVisible();
  await button(page, "Share invite").click();
  await expect.poll(() => shares(page)).toHaveLength(1);
  expect(await shares(page)).toStrictEqual([{ url }]);
});

test("E2E-07: a removed person pressing Share invite gets no invite", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  await stubShareMenu(page);
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));
  await removeMember(request, t.trip, t.ben);

  await button(page, "Share invite").click();

  await expect(
    page.getByText("You have been removed from this trip.", { exact: true })
  ).toBeVisible();
  expect(await shares(page)).toEqual([]);
  await expect(anyJoinText(page)).toHaveCount(0);
  await expect(button(page, "Copy link")).toHaveCount(0);
  await expect.poll(() => storedJoined(page)).toEqual([]);
});

test("E2E-08: copying the link of a deleted trip says the trip is gone", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));
  const deleted = await request.delete(`/api/trips/${t.trip.id}`, {
    headers: asCreator(t.trip),
  });
  expect(deleted.status()).toBe(200);

  await button(page, "Copy link").click();

  await expect(
    page.getByText("This trip is no longer available.", { exact: true })
  ).toBeVisible();
  await expect(anyJoinText(page)).toHaveCount(0);
  await expect(button(page, "Copy link")).toHaveCount(0);
});

test("E2E-09: closing the share menu says nothing", async ({ page, request, baseURL }) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await stubShareMenu(page, "AbortError");
  await openBen(page, t, url);

  await button(page, "Share invite").click();

  await expect.poll(() => shares(page)).toHaveLength(1);
  await expect(button(page, "Share invite")).toBeEnabled();
  await expect(mainAlerts(page)).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);
  await expect(linkText(page, url)).toBeVisible();
});

test("E2E-10: a share menu that does not open says to copy the link", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await stubShareMenu(page, "NotAllowedError");
  await openBen(page, t, url);

  await button(page, "Share invite").click();

  await expect(mainAlerts(page).filter({ hasText: NO_SHARE_MENU })).toHaveText(NO_SHARE_MENU);
  await expect(linkText(page, url)).toBeVisible();
  await expect(button(page, "Copy link")).toBeVisible();
});

test("E2E-11: a second tap while the invite is being checked does nothing", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  await stubShareMenu(page);
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));
  const held = await holdInvite(page, t.trip);

  await button(page, "Share invite").evaluate((element: HTMLElement) => {
    element.click();
    element.click();
  });

  await expect.poll(() => held.sent.length).toBeGreaterThan(0);
  await expect(button(page, "Share invite")).toBeDisabled();
  await expect(button(page, "Copy link")).toBeDisabled();
  held.release();
  await expect.poll(() => shares(page)).toHaveLength(1);
  await expect(button(page, "Share invite")).toBeEnabled();
  expect(held.sent).toHaveLength(1);
  expect(await shares(page)).toHaveLength(1);
});

test("E2E-12: Copy link claims the clipboard before the invite check answers", async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => {
    const probe = window as Probe;
    probe.e2eWrites = 0;
    const original = navigator.clipboard.write.bind(navigator.clipboard);
    navigator.clipboard.write = (items) => {
      probe.e2eWrites = (probe.e2eWrites ?? 0) + 1;
      return original(items);
    };
  });
  await openBen(page, t, url);
  const held = await holdInvite(page, t.trip);

  await button(page, "Copy link").click();
  // Read once: the write has to be made inside the press, not after a wait.
  const writes = await page.evaluate(() => (window as Probe).e2eWrites);
  expect(writes).toBe(1);
  await expect.poll(() => held.sent.length).toBe(1);
  held.release();

  await expect(page.getByText("Link copied.", { exact: true })).toBeVisible();
  expect(await clipboardText(page)).toBe(url);
});

test("E2E-15: a member shows the invite as a QR code drawn on the device and hides it", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await openBen(page, t, url);
  const origins: string[] = [];
  page.on("request", (sent) => origins.push(new URL(sent.url()).origin));

  await button(page, "Show QR code").click();

  await expectCodeOf(page, url);
  await expect(linkText(page, url)).toBeVisible();
  await expect(button(page, "Generate new link")).toHaveCount(0);
  const appOrigin = new URL(url).origin;
  expect(origins.filter((origin) => origin !== appOrigin)).toEqual([]);

  await button(page, "Hide QR code").click();

  await expect(qrImage(page)).toHaveCount(0);
  await expect(button(page, "Show QR code")).toBeVisible();
});

test("E2E-16: the QR code holds the current invite after the owner replaced the link", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));
  const replaced = await request.post(`/api/trips/${t.trip.id}/regenerate`, {
    headers: asCreator(t.trip),
  });
  expect(replaced.status()).toBe(200);
  const { shareToken } = (await replaced.json()) as { shareToken: string };
  const newUrl = joinUrl(baseURL, shareToken);

  await button(page, "Show QR code").click();

  await expectCodeOf(page, newUrl);
  await expect(linkText(page, newUrl)).toBeVisible();
  await expect(page.getByText(`/join/${t.trip.shareToken}`)).toHaveCount(0);
});

test("E2E-17: a phone without a share menu still shows the code and the copy action", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await removeShareMenu(page);
  await openBen(page, t, url);

  await button(page, "Show QR code").click();

  await expectCodeOf(page, url);
  await expect(button(page, "Copy link")).toBeVisible();
  await expect(button(page, "Share invite")).toHaveCount(0);
});

test("E2E-18: the QR code fits a small dark screen and stays black on white", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  await page.setViewportSize({ width: 375, height: 760 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openBen(page, t, joinUrl(baseURL, t.trip.shareToken));

  await button(page, "Show QR code").click();

  const image = qrImage(page);
  await expect(image).toBeVisible();
  const box = await image.boundingBox();
  expect(box).not.toBeNull();
  const { x, width, height } = box ?? { x: -1, width: 0, height: 0 };
  expect(width).toBeGreaterThanOrEqual(240);
  expect(Math.abs(width - height)).toBeLessThanOrEqual(1);
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(image.locator("rect")).toHaveCSS("fill", "rgb(255, 255, 255)");
  await expect(image.locator("path")).toHaveCSS("fill", "rgb(0, 0, 0)");
});

test("E2E-19: an open code is taken away when the current invite cannot be checked", async ({
  page,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await openBen(page, t, url);
  await button(page, "Show QR code").click();
  await expect(qrImage(page)).toBeVisible();
  const letThrough = await blockInvite(page, t.trip);

  await button(page, "Copy link").click();

  await expect(page.getByText(NOT_LOADED, { exact: true })).toBeVisible();
  await expect(qrImage(page)).toHaveCount(0);
  await expect(anyJoinText(page)).toHaveCount(0);
  letThrough();

  await button(page, "Try again").click();

  await expect(linkText(page, url)).toBeVisible();
  await expect(button(page, "Show QR code")).toBeVisible();
  await expect(qrImage(page)).toHaveCount(0);
});

test("E2E-20: after replacing the link the owner shares and shows only the new one", async ({
  page,
  request,
  baseURL,
}) => {
  const trip = await createTrip(request);
  const oldUrl = joinUrl(baseURL, trip.shareToken);
  await stubShareMenu(page);
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(linkText(page, oldUrl)).toBeVisible({ timeout: 30_000 });

  await button(page, "Generate new link").click();
  await page.waitForURL(
    ({ pathname }) => pathname.startsWith("/trips/") && pathname !== `/trips/${trip.shareToken}`
  );
  const newToken = new URL(page.url()).pathname.slice("/trips/".length);
  const newUrl = joinUrl(baseURL, newToken);
  await expect(linkText(page, newUrl)).toBeVisible({ timeout: 30_000 });

  await button(page, "Share invite").click();
  await expect.poll(() => shares(page)).toHaveLength(1);
  expect(await shares(page)).toStrictEqual([{ url: newUrl }]);
  await button(page, "Show QR code").click();

  await expectCodeOf(page, newUrl);
  await expect(page.getByText(`/join/${trip.shareToken}`)).toHaveCount(0);
});

test("E2E-13: an older reply arriving after a copy never brings back a stale link", async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const trip = await createTrip(request);
  const url = joinUrl(baseURL, trip.shareToken);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route(`**/api/trips/${trip.id}/regenerate`, (route) => route.abort());
  await seedDevice(page, { createdTrips: [createdEntry(trip)] });
  await page.goto(`/trips/${trip.shareToken}`);
  await expect(linkText(page, url)).toBeVisible({ timeout: 30_000 });
  const held: Route[] = [];
  await page.route(`**/api/trips/${trip.id}/invite`, async (route) => {
    if (held.length === 0) {
      held.push(route);
      return;
    }
    await route.continue();
  });

  await button(page, "Generate new link").click();
  await expect.poll(() => held.length).toBe(1);
  await button(page, "Copy link").click();
  await expect(page.getByText("Link copied.", { exact: true })).toBeVisible();

  const arrived = page.waitForResponse((response) => response.request() === held[0].request());
  await held[0].fulfill({ status: 200, json: { shareToken: "stale-token" } });
  await (await arrived).finished();
  // Give the app the time to act on the late reply, were it going to.
  await page.waitForTimeout(500);

  expect(await clipboardText(page)).toBe(url);
  await expect(linkText(page, url)).toBeVisible();
  await expect(page.getByText(/stale-token/)).toHaveCount(0);
});

test("E2E-14: without a share menu the member can still copy the invite", async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const t = await createT(request);
  const url = joinUrl(baseURL, t.trip.shareToken);
  await removeShareMenu(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openBen(page, t, url);

  await expect(button(page, "Copy link")).toBeVisible();
  await expect(button(page, "Share invite")).toHaveCount(0);
  await button(page, "Copy link").click();

  await expect(page.getByText("Link copied.", { exact: true })).toBeVisible();
  expect(await clipboardText(page)).toBe(url);
});
