import type {
  Trip,
  SharedTripLink,
  CreatedTrip,
  JoinedTrip,
} from "@/lib/types";

export type TripRole = "own" | "created" | "joined";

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
  const { destinationCountry, startDate, endDate } = trip;
  return {
    role,
    label: destinationCountry,
    href: `/trips/${shareToken}`,
    shareToken,
    dates: { startDate, endDate },
  };
}

// The solo trip (or the old link without one) first, then created and joined
// trips in the order storage holds them. Never sorted.
export function getSwitcherEntries(
  trip: Trip | null,
  sharedLink: SharedTripLink | null,
  created: CreatedTrip[],
  joined: JoinedTrip[],
): SwitcherEntry[] {
  const entries: SwitcherEntry[] = [];

  if (trip !== null) {
    entries.push({
      role: sharedLink !== null ? "created" : "own",
      label: trip.destinationCountry,
      href: "/",
      shareToken: sharedLink?.shareToken,
      dates: { startDate: trip.startDate, endDate: trip.endDate },
    });
  } else if (sharedLink !== null) {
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
