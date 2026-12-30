// Shared helpers for specs that work with real shared trips.
import { expect, type APIRequestContext, type Page } from "@playwright/test";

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

export const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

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
