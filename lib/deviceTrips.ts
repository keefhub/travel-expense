// The shared trips this device holds. A creator access is kept either in the old
// single link or in the created trips, and a write goes back where it came from.
import {
  getCreatedTrips,
  getJoinedTrips,
  getSharedTripLink,
  getTrip,
  removeSharedTripLink,
  saveCreatedTrips,
  saveSharedTripLink,
  type SaveResult,
} from "@/lib/storage";
import { getSwitcherEntries, type SwitcherEntry } from "@/lib/tripSwitcher";
import type { TripExit } from "@/lib/tripErrors";
import type {
  CreatedTrip,
  SharedTripLink,
  SharedTripSummary,
} from "@/lib/types";

export type CreatorAccess = SharedTripLink & { source: "link" | "created" };

export type HeldTrip =
  | { role: "creator"; shareToken: string; source: CreatorAccess["source"] }
  | { role: "participant"; shareToken: string };

// The old link first, then the created trips in the order storage holds them.
export function creatorAccesses(): CreatorAccess[] {
  const link = getSharedTripLink();
  return [
    ...(link !== null ? [{ ...link, source: "link" as const }] : []),
    ...getCreatedTrips().map((entry) => ({
      ...entry,
      source: "created" as const,
    })),
  ];
}

export function findCreatorAccess(shareToken: string): CreatorAccess | null {
  return (
    creatorAccesses().find((access) => access.shareToken === shareToken) ?? null
  );
}

export function heldTrip(tripId: string): HeldTrip | null {
  const access = creatorAccesses().find((entry) => entry.tripId === tripId);
  if (access !== undefined) {
    const { shareToken, source } = access;
    return { role: "creator", shareToken, source };
  }
  const joined = getJoinedTrips().find((entry) => entry.tripId === tripId);
  if (joined === undefined) return null;
  return { role: "participant", shareToken: joined.shareToken };
}

export function addCreatedTrip(entry: CreatedTrip): SaveResult {
  return saveCreatedTrips([...getCreatedTrips(), entry]);
}

// The old link stores no trip and is rewritten only for a new share token. A
// trip that no access holds is left alone.
export function updateCreatorAccess(
  tripId: string,
  changes: { shareToken?: string; trip?: SharedTripSummary }
): SaveResult {
  const link = getSharedTripLink();
  if (link?.tripId === tripId) {
    if (changes.shareToken === undefined) return { ok: true };
    return saveSharedTripLink({ ...link, shareToken: changes.shareToken });
  }

  const created = getCreatedTrips();
  if (!created.some((entry) => entry.tripId === tripId)) return { ok: true };
  return saveCreatedTrips(
    created.map((entry) =>
      entry.tripId === tripId ? { ...entry, ...changes } : entry
    )
  );
}

// The old single link goes only when the server has said the creator was
// removed; a deleted trip keeps it.
export function forgetCreatorAccess(tripId: string, reason: TripExit): void {
  if (reason === "removed") removeSharedTripLink(tripId);
  saveCreatedTrips(
    getCreatedTrips().filter((entry) => entry.tripId !== tripId)
  );
}

// Every trip this device holds, in the switcher's order.
export function deviceEntries(): SwitcherEntry[] {
  return getSwitcherEntries(
    getTrip(),
    getSharedTripLink(),
    getCreatedTrips(),
    getJoinedTrips()
  );
}

// The trip the app opens on: the solo trip, else the newest created trip, else
// the old link, else the first joined trip.
export function homeEntry(): SwitcherEntry | null {
  const entries = deviceEntries();
  const newest = getTrip() === null ? getCreatedTrips().at(-1) : undefined;
  if (newest !== undefined) {
    const entry = entries.find((e) => e.shareToken === newest.shareToken);
    if (entry !== undefined) return entry;
  }
  return entries[0] ?? null;
}
