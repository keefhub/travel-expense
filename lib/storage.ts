import type {
  Trip,
  Category,
  Expense,
  ExchangeRate,
  SharedTripLink,
  CreatedTrip,
  JoinedTrip,
} from "@/lib/types";

export const STORAGE_KEYS = {
  trip: "travel-expense:trip",
  expenses: "travel-expense:expenses",
  categories: "travel-expense:categories",
  exchangeRates: "travel-expense:exchange-rates",
  sharedTripLink: "travel-expense:shared-trip-link",
  joinedTrips: "travel-expense:joined-trips",
  createdTrips: "travel-expense:created-trips",
} as const;

export type SaveResult = { ok: true } | { ok: false; error: string };

export const SAVE_ERROR_MESSAGE = "Your data could not be saved. Local storage may be full or unavailable.";

export function isStorageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const probeKey = "travel-expense:__probe__";
    window.localStorage.setItem(probeKey, "1");
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

function safeGetItem<T>(key: string, fallback: T): T {
  if (!isStorageAvailable()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSetItem(key: string, value: unknown): SaveResult {
  if (!isStorageAvailable()) return { ok: false, error: SAVE_ERROR_MESSAGE };
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch {
    return { ok: false, error: SAVE_ERROR_MESSAGE };
  }
}

export function getTrip(): Trip | null {
  return safeGetItem<Trip | null>(STORAGE_KEYS.trip, null);
}

export function saveTrip(trip: Trip): SaveResult {
  return safeSetItem(STORAGE_KEYS.trip, trip);
}

export function getCategories(): Category[] {
  return safeGetItem<Category[]>(STORAGE_KEYS.categories, []);
}

export function saveCategories(categories: Category[]): SaveResult {
  return safeSetItem(STORAGE_KEYS.categories, categories);
}

export function getExpenses(): Expense[] {
  return safeGetItem<Expense[]>(STORAGE_KEYS.expenses, []);
}

export function saveExpenses(expenses: Expense[]): SaveResult {
  return safeSetItem(STORAGE_KEYS.expenses, expenses);
}

export function getExchangeRates(): ExchangeRate[] {
  return safeGetItem<ExchangeRate[]>(STORAGE_KEYS.exchangeRates, []);
}

export function saveExchangeRates(rates: ExchangeRate[]): SaveResult {
  return safeSetItem(STORAGE_KEYS.exchangeRates, rates);
}

export function getSharedTripLink(): SharedTripLink | null {
  return safeGetItem<SharedTripLink | null>(STORAGE_KEYS.sharedTripLink, null);
}

export function saveSharedTripLink(link: SharedTripLink): SaveResult {
  return safeSetItem(STORAGE_KEYS.sharedTripLink, link);
}

// Only the old single link, and only when it is that trip's.
export function removeSharedTripLink(tripId: string): void {
  if (!isStorageAvailable() || getSharedTripLink()?.tripId !== tripId) return;
  try {
    window.localStorage.removeItem(STORAGE_KEYS.sharedTripLink);
  } catch {
    // Kept: the server refuses it again on the next visit.
  }
}

// Newest last. Only lib/deviceTrips.ts calls these two.
export function getCreatedTrips(): CreatedTrip[] {
  return safeGetItem<CreatedTrip[]>(STORAGE_KEYS.createdTrips, []);
}

export function saveCreatedTrips(trips: CreatedTrip[]): SaveResult {
  return safeSetItem(STORAGE_KEYS.createdTrips, trips);
}

export function getJoinedTrips(): JoinedTrip[] {
  return safeGetItem<JoinedTrip[]>(STORAGE_KEYS.joinedTrips, []);
}

export function saveJoinedTrips(trips: JoinedTrip[]): SaveResult {
  return safeSetItem(STORAGE_KEYS.joinedTrips, trips);
}

export interface SoloValues {
  trip: string | null;
  expenses: string | null;
  categories: string | null;
  exchangeRates: string | null;
}

// The old solo values as stored; null when reading throws. No write test, so a
// full device can still be read.
export function readSoloValues(): SoloValues | null {
  try {
    const read = (key: string) => window.localStorage.getItem(key);
    return {
      trip: read(STORAGE_KEYS.trip),
      expenses: read(STORAGE_KEYS.expenses),
      categories: read(STORAGE_KEYS.categories),
      exchangeRates: read(STORAGE_KEYS.exchangeRates),
    };
  } catch {
    return null;
  }
}

// Only the four solo values, the trip record last. No write test.
export function removeSoloData(): SaveResult {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.expenses);
    window.localStorage.removeItem(STORAGE_KEYS.categories);
    window.localStorage.removeItem(STORAGE_KEYS.exchangeRates);
    window.localStorage.removeItem(STORAGE_KEYS.trip);
    return { ok: true };
  } catch {
    return { ok: false, error: SAVE_ERROR_MESSAGE };
  }
}

// Never removes the shared link, the created trips or the joined trips: their tokens are the only
// proof of who this device is. A shared trip's record stays with its link.
export function resetAppData(): SaveResult {
  if (!isStorageAvailable()) return { ok: false, error: SAVE_ERROR_MESSAGE };
  try {
    // Auxiliary collections first, the trip record last: if a later removeItem
    // in this sequence ever did throw, a reported failure leaves the
    // most-authoritative piece of data still intact rather than already gone.
    window.localStorage.removeItem(STORAGE_KEYS.expenses);
    window.localStorage.removeItem(STORAGE_KEYS.categories);
    window.localStorage.removeItem(STORAGE_KEYS.exchangeRates);
    if (getSharedTripLink() === null) {
      window.localStorage.removeItem(STORAGE_KEYS.trip);
    }
    return { ok: true };
  } catch {
    return { ok: false, error: SAVE_ERROR_MESSAGE };
  }
}
