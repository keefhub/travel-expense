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

// `unreadable` is what text that does not parse reads as.
function safeGetItem<T>(key: string, fallback: T, unreadable = fallback): T {
  if (!isStorageAvailable()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return unreadable;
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

const hasTexts = (value: unknown, fields: string[]): value is Fields =>
  isObject(value) &&
  fields.every((field) => typeof value[field] === "string" && value[field] !== "");

// Null also for a damaged link, which is left as it is.
export function getSharedTripLink(): SharedTripLink | null {
  const link = safeGetItem<unknown>(STORAGE_KEYS.sharedTripLink, null);
  return hasTexts(link, ["tripId", "shareToken", "creatorToken"])
    ? (link as unknown as SharedTripLink)
    : null;
}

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
    hasTexts(entry, ["tripId", "shareToken", token]);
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

const LIST_TOKENS = {
  createdTrips: "creatorToken",
  joinedTrips: "participantToken",
} as const;

// Whether the stored text is not a list at all, so that nothing can be added.
export function isTripListDamaged(list: keyof typeof LIST_TOKENS): boolean {
  return readTripList(STORAGE_KEYS[list], LIST_TOKENS[list]) === null;
}

// Moves a damaged list's text to a key of its own, so that a new list can begin.
// Only when the person asks for it.
export function setAsideTripList(list: keyof typeof LIST_TOKENS): SaveResult {
  if (!isTripListDamaged(list)) return { ok: true };
  const key = STORAGE_KEYS[list];
  try {
    const text = window.localStorage.getItem(key) ?? "";
    window.localStorage.setItem(`${key}:damaged-${crypto.randomUUID()}`, text);
    window.localStorage.removeItem(key);
    return { ok: true };
  } catch {
    return { ok: false, error: SAVE_ERROR_MESSAGE };
  }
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

// Nothing is written over a value that is damaged.
export function saveReplacedLink(oldToken: string, newToken: string): void {
  const links = safeGetItem<unknown>(STORAGE_KEYS.replacedLinks, {}, "damaged");
  if (links !== null && !isObject(links)) return;
  safeSetItem(STORAGE_KEYS.replacedLinks, { ...links, [oldToken]: newToken });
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
