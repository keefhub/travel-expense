// Shared helpers for specs that work with real shared trips.
import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from "@playwright/test";

// J: Japan, JPY, ten days, budget 200000.
export const J = {
  destinationCountry: "Japan",
  currency: "JPY",
  startDate: "2026-10-01",
  endDate: "2026-10-10",
  budget: 200000,
};

export interface TripData {
  destinationCountry: string;
  currency: string;
  startDate: string;
  endDate: string;
  budget?: number;
}

export interface CreatedSharedTrip {
  id: string;
  shareToken: string;
  creatorToken: string;
}

export interface Participant {
  participantId: string;
  participantToken: string;
}

export async function createTrip(
  request: APIRequestContext,
  data: TripData = J
): Promise<CreatedSharedTrip> {
  const response = await request.post("/api/trips", { data });
  expect(response.status()).toBe(201);
  return (await response.json()) as CreatedSharedTrip;
}

export async function join(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  name: string
): Promise<Participant> {
  const response = await request.post(`/api/join/${trip.shareToken}`, { data: { name } });
  expect(response.status()).toBe(201);
  return (await response.json()) as Participant;
}

export const asCreator = (trip: CreatedSharedTrip) => ({
  "x-creator-token": trip.creatorToken,
});

export const asMember = (member: Participant) => ({
  "x-participant-token": member.participantToken,
});

/** An expense the creator paid and owes in full. */
export async function addExpense(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  amount = 1000,
  currency = "JPY"
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount,
      currency,
      category: "Food",
      date: "2026-10-02",
      paymentMethod: "Cash",
      location: "Tokyo",
      payerParticipantId: null,
      shares: [{ participantId: null, amount }],
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

export async function removeMember(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  member: Participant
): Promise<void> {
  const response = await request.delete(
    `/api/trips/${trip.id}/participants/${member.participantId}`,
    { headers: asCreator(trip) }
  );
  expect(response.status()).toBe(200);
}

/** The creator makes a member the owner of the trip. */
export async function handOver(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  member: Participant
): Promise<void> {
  const response = await request.put(`/api/trips/${trip.id}/owner`, {
    headers: asCreator(trip),
    data: { ownerId: member.participantId },
  });
  expect(response.status()).toBe(200);
}

// Keys come from lib/storage.ts.
export const STORAGE_KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  categories: "travel-expense:categories",
  exchangeRates: "travel-expense:exchange-rates",
  sharedTripLink: "travel-expense:shared-trip-link",
  joinedTrips: "travel-expense:joined-trips",
  createdTrips: "travel-expense:created-trips",
} as const;

/**
 * Writes local storage before the page's first render. It writes once per tab, so
 * what the app changes afterwards survives a reload or a navigation.
 */
export async function seedDevice(
  page: Page,
  data: Partial<Record<keyof typeof STORAGE_KEYS, unknown>>
): Promise<void> {
  await page.addInitScript(
    ([keys, values]) => {
      if (window.sessionStorage.getItem("e2e:seeded") !== null) return;
      window.sessionStorage.setItem("e2e:seeded", "1");
      for (const [name, value] of Object.entries(values)) {
        window.localStorage.setItem(keys[name as keyof typeof keys], JSON.stringify(value));
      }
    },
    [STORAGE_KEYS, data] as const
  );
}

/** The trip as a device stores it: the summary fields only, so no budget. */
export const summaryOf = (trip: CreatedSharedTrip, data: TripData = J) => ({
  id: trip.id,
  destinationCountry: data.destinationCountry,
  currency: data.currency,
  startDate: data.startDate,
  endDate: data.endDate,
});

/** The old single creator link. */
export const linkOf = (trip: CreatedSharedTrip) => ({
  tripId: trip.id,
  shareToken: trip.shareToken,
  creatorToken: trip.creatorToken,
});

export const createdEntry = (trip: CreatedSharedTrip, data: TripData = J) => ({
  ...linkOf(trip),
  trip: summaryOf(trip, data),
});

export const joinedEntry = (
  trip: CreatedSharedTrip,
  member: Participant,
  name: string,
  data: TripData = J
) => ({
  tripId: trip.id,
  shareToken: trip.shareToken,
  participantId: member.participantId,
  participantToken: member.participantToken,
  participantName: name,
  trip: summaryOf(trip, data),
});

export function storedJoined(page: Page): Promise<ReturnType<typeof joinedEntry>[]> {
  return page.evaluate(
    (key) =>
      JSON.parse(window.localStorage.getItem(key) ?? "[]") as ReturnType<typeof joinedEntry>[],
    STORAGE_KEYS.joinedTrips
  );
}

/** Every POST that creates a shared trip, as sent by this page. */
export function countCreates(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/trips") {
      sent.push(request.url());
    }
  });
  return sent;
}

/** Fills the trip setup form on the current page. Does not submit it. */
export async function fillTripSetup(page: Page, data: TripData = J): Promise<void> {
  await page.getByLabel("Your name").fill("Amira");
  await page.getByLabel("Destination country").selectOption(data.destinationCountry);
  await page.getByLabel("Start date").fill(data.startDate);
  await page.getByLabel("End date").fill(data.endDate);
  await page
    .getByLabel("Budget (optional)")
    .fill(data.budget === undefined ? "" : String(data.budget));
}

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Opens an expense's details on this page's device and presses "Edit expense". */
export async function openEditor(
  page: Page,
  trip: CreatedSharedTrip,
  expenseId: string
): Promise<void> {
  await page.goto(`/trips/${trip.shareToken}/expenses/${expenseId}`);
  await button(page, "Edit expense").click();
  await expect(button(page, "Save changes")).toBeVisible();
}

/** Saves and waits for the editor to close. */
export async function saveChanges(page: Page): Promise<void> {
  await button(page, "Save changes").click();
  await expect(button(page, "Save changes")).toHaveCount(0);
}

/** Fills the record screen's mandatory fields; who paid and the split keep their state. */
export async function fillRecordForm(page: Page, amount: string): Promise<void> {
  await page.getByLabel("Amount", { exact: true }).fill(amount);
  await page.getByLabel("Category").selectOption("Food");
  await page.getByLabel("Date").fill("2026-03-01");
  await page.getByLabel("Payment method").selectOption("Cash");
  await page.getByLabel("Location").fill("Bugis");
}

/** A second trip, told apart from J by its destination. */
export const FRANCE = {
  destinationCountry: "France",
  currency: "EUR",
  startDate: "2026-02-01",
  endDate: "2026-02-10",
};

/** The id the server gives the person who created the trip. */
export const CREATOR = "__creator__";

export const GONE = "This trip is no longer available.";
export const REMOVED = "You have been removed from this trip.";

/** The screen's own alert: the filter leaves out Next.js's route announcer. */
export const alertWith = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

/** A link of the app's own navigation bar. */
export const barLink = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name, exact: true });

/** The text stored under a key, so that any rewrite of a value shows. */
export const stored = (page: Page, key: keyof typeof STORAGE_KEYS) =>
  page.evaluate((name) => window.localStorage.getItem(name), STORAGE_KEYS[key]);

export const storedJson = async (page: Page, key: keyof typeof STORAGE_KEYS): Promise<unknown> =>
  JSON.parse((await stored(page, key)) ?? "null") as unknown;

/**
 * The status and body of a reply. A body that is not JSON is kept as text, so a
 * missing route shows up in the diff instead of as a parse error.
 */
export async function reply(response: APIResponse): Promise<{ status: number; body: unknown }> {
  const text = await response.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text.
  }
  return { status: response.status(), body };
}

/** The names a trip lists, as the server tells its creator. */
export async function participantNames(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<string[]> {
  const response = await request.get(`/api/trips/${trip.id}/participants`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { participants: { name: string }[] };
  return body.participants.map((participant) => participant.name);
}

/** Replaces the trip's link and returns the new share token. */
export async function newLink(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/regenerate`, {
    headers: asCreator(trip),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { shareToken: string }).shareToken;
}

export async function deleteTrip(
  request: APIRequestContext,
  trip: CreatedSharedTrip
): Promise<void> {
  const response = await request.delete(`/api/trips/${trip.id}`, { headers: asCreator(trip) });
  expect(response.status()).toBe(200);
}

/** One person's part of an expense: what they paid or what they owe. Nobody means the creator. */
export const part = (person: Participant | null, amount: number) => ({
  participantId: person?.participantId ?? null,
  amount,
});

/** An expense one person paid for the people in `shares`. */
export async function spend(
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  currency: string,
  payer: Participant | null,
  shares: ReturnType<typeof part>[]
): Promise<string> {
  const response = await request.post(`/api/trips/${trip.id}/expenses`, {
    headers: asCreator(trip),
    data: {
      amount: shares.reduce((sum, share) => sum + share.amount, 0),
      currency,
      category: "Food",
      date: "2026-01-05",
      paymentMethod: "Cash",
      location: "Orchard",
      payerParticipantId: payer?.participantId ?? null,
      shares,
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { expense: { id: string } }).expense.id;
}

/** Another person's device, with its own storage. The caller closes its context. */
export async function newDevice(
  browser: Browser,
  data: Parameters<typeof seedDevice>[1] = {}
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await seedDevice(page, data);
  return page;
}

/** Singapore, in dollars: amounts have cents. */
export const SG = {
  destinationCountry: "Singapore",
  currency: "SGD",
  startDate: "2026-01-01",
  endDate: "2026-01-10",
};

export type NamedMember = Participant & { name: string };

export const joinNamed = async (
  request: APIRequestContext,
  trip: CreatedSharedTrip,
  name: string
): Promise<NamedMember> => ({ ...(await join(request, trip, name)), name });

export async function setRate(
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

/** The balances screen's own list, apart from the history below it. */
export const balancesScreen = (page: Page) => heading(page, "Balances").locator("..");

/** The balances screen shows exactly these lines, in any order. */
export async function expectBalances(page: Page, lines: string[]): Promise<void> {
  // Generous: the dev server compiles a route on its first request.
  await expect(balancesScreen(page)).toBeVisible({ timeout: 30_000 });
  const rows = balancesScreen(page).getByRole("listitem");
  if (lines.length === 0) {
    await expect(balancesScreen(page).getByText("Everyone is settled up.")).toBeVisible();
  }
  await expect(rows).toHaveCount(lines.length, { timeout: 30_000 });
  for (const line of lines) await expect(rows.filter({ hasText: line })).toHaveCount(1);
}

/** Holds matching requests back until `release` is called; `held` counts them. */
export async function holdRequests(page: Page, url: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let count = 0;
  await page.route(url, async (route) => {
    count += 1;
    await released;
    await route.continue();
  });
  return { release: () => release(), held: () => count };
}
