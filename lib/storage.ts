import type {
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
  replacedLinks: "travel-expense:replaced-links",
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

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A stored list of trips, its damaged entries apart. Null when the stored text is
// not a list at all: it is then left as it is, and never written over.
function readTripList<T>(
  key: string,
  token: "creatorToken" | "participantToken"
): { entries: T[]; damaged: unknown[] } | null {
  const none = { entries: [], damaged: [] };
  if (!isStorageAvailable()) return none;
  let value: unknown;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return none;
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (value === null) return none;
  if (!Array.isArray(value)) return null;
  const isEntry = (entry: unknown) =>
    isObject(entry) &&
    ["tripId", "shareToken", token].every(
      (field) => typeof entry[field] === "string"
    );
  return {
    entries: value.filter(isEntry) as T[],
    damaged: value.filter((entry) => !isEntry(entry)),
  };
}

// Damaged entries are written back beside the others.
function saveTripList<T>(
  key: string,
  token: "creatorToken" | "participantToken",
  entries: T[]
): SaveResult {
  const stored = readTripList<T>(key, token);
  if (stored === null) return { ok: false, error: SAVE_ERROR_MESSAGE };
  return safeSetItem(key, [...stored.damaged, ...entries]);
}

// Newest last. Only lib/deviceTrips.ts calls these three.
export function getCreatedTrips(): CreatedTrip[] {
  const list = readTripList<CreatedTrip>(
    STORAGE_KEYS.createdTrips,
    "creatorToken"
  );
  return list?.entries ?? [];
}

export function saveCreatedTrips(trips: CreatedTrip[]): SaveResult {
  return saveTripList(STORAGE_KEYS.createdTrips, "creatorToken", trips);
}

// Whether a new creator access could be kept.
export function canSaveCreatedTrips(): boolean {
  return (
    isStorageAvailable() &&
    readTripList(STORAGE_KEYS.createdTrips, "creatorToken") !== null
  );
}

export function getJoinedTrips(): JoinedTrip[] {
  const list = readTripList<JoinedTrip>(
    STORAGE_KEYS.joinedTrips,
    "participantToken"
  );
  return list?.entries ?? [];
}

export function saveJoinedTrips(trips: JoinedTrip[]): SaveResult {
  return saveTripList(STORAGE_KEYS.joinedTrips, "participantToken", trips);
}

// Old share token to the one that replaced it.
export function getReplacedLinks(): Record<string, string> {
  const links = safeGetItem<unknown>(STORAGE_KEYS.replacedLinks, null);
  return isObject(links) ? (links as Record<string, string>) : {};
}

export function saveReplacedLink(oldToken: string, newToken: string): void {
  safeSetItem(STORAGE_KEYS.replacedLinks, {
    ...getReplacedLinks(),
    [oldToken]: newToken,
  });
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
