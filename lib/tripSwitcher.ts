import type {
  SharedTripLink,
  CreatedTrip,
  JoinedTrip,
} from "@/lib/types";

export type TripRole = "created" | "joined";

export interface SwitcherEntry {
  role: TripRole;
  label: string;
  href: string;
  shareToken?: string;
  dates?: { startDate: string; endDate: string };
}

function sharedEntry(
  role: TripRole,
  shareToken: string,
  trip: CreatedTrip["trip"]
): SwitcherEntry {
  const href = `/trips/${shareToken}`;
  // A damaged entry may have lost its trip and still hold the way in.
  if (typeof trip?.destinationCountry !== "string") {
    return { role, label: "Shared trip", href, shareToken };
  }
  const { destinationCountry, startDate, endDate } = trip;
  return {
    role,
    label: destinationCountry,
    href,
    shareToken,
    dates: { startDate, endDate },
  };
}

// The old link first, then created and joined trips in the order storage holds
// them. Never sorted.
export function getSwitcherEntries(
  sharedLink: SharedTripLink | null,
  created: CreatedTrip[],
  joined: JoinedTrip[],
): SwitcherEntry[] {
  const entries: SwitcherEntry[] = [];

  if (sharedLink !== null) {
    // The old link stores no destination.
    entries.push({
      role: "created",
      label: "Shared trip",
      href: `/trips/${sharedLink.shareToken}`,
      shareToken: sharedLink.shareToken,
    });
  }

  for (const entry of created) {
    entries.push(sharedEntry("created", entry.shareToken, entry.trip));
  }

  for (const jt of joined) {
    entries.push(sharedEntry("joined", jt.shareToken, jt.trip));
  }

  return entries;
}

// The share token of the shared trip on screen, or null on any other address.
export function viewedTripToken(pathname: string): string | null {
  return /^\/trips\/([^/]+)/.exec(pathname)?.[1] ?? null;
}
