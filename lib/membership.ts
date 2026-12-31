// What this device holds about a shared trip: who it is there, and the one place
// that forgets a trip.
import {
  getJoinedTrips,
  getReplacedLinks,
  saveJoinedTrips,
  saveReplacedLink,
  type SaveResult,
} from "@/lib/storage";
import {
  findCreatorAccess,
  forgetCreatorAccess,
  updateCreatorAccess,
  type CreatorAccess,
} from "@/lib/deviceTrips";
import { findJoinedTrip } from "@/lib/join";
import { summaryOf } from "@/lib/trip";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";
import { leavesTrip } from "@/lib/tripErrors";
import type {
  JoinedTrip,
  SharedTripDetails,
} from "@/lib/types";

export type TripViewer =
  | {
      role: "creator";
      tripId: string;
      auth: ParticipantAuth;
      optionId: string;
      source: CreatorAccess["source"];
    }
  | {
      role: "participant";
      tripId: string;
      auth: ParticipantAuth;
      optionId: string;
      joined: JoinedTrip;
    };

const isHeld = (shareToken: string): boolean =>
  findCreatorAccess(shareToken) !== null ||
  findJoinedTrip(getJoinedTrips(), shareToken) !== null;

// The links replaced on this device, so that a screen still at an old address
// keeps working, also after a reload. Held in memory too, should storage fail.
const replacedLinks = new Map<string, string>();

export function noteReplacedLink(oldToken: string, newToken: string): void {
  replacedLinks.set(oldToken, newToken);
  saveReplacedLink(oldToken, newToken);
}

// Where a replaced link leads now. A token this device still holds is not
// followed any further: a member's own entry may keep the old link.
export function currentToken(shareToken: string): string {
  const stored = getReplacedLinks();
  const seen = new Set<string>();
  let token = shareToken;
  while (!seen.has(token) && !isHeld(token)) {
    seen.add(token);
    const next =
      replacedLinks.get(token) ??
      (Object.hasOwn(stored, token) ? stored[token] : undefined);
    if (typeof next !== "string") break;
    token = next;
  }
  return token;
}

export function resolveViewer(shareToken: string): TripViewer | null {
  const token = currentToken(shareToken);
  const access = findCreatorAccess(token);
  if (access !== null) {
    return {
      role: "creator",
      tripId: access.tripId,
      auth: { role: "creator", token: access.creatorToken },
      optionId: TRIP_CREATOR_ID,
      source: access.source,
    };
  }

  const joined = findJoinedTrip(getJoinedTrips(), token);
  if (joined === null) return null;

  return {
    role: "participant",
    tripId: joined.tripId,
    auth: { role: "participant", token: joined.participantToken },
    optionId: joined.participantId,
    joined,
  };
}

export function isMembership(
  entry: JoinedTrip,
  tripId: string,
  participantToken: string
): boolean {
  return (
    entry.tripId === tripId && entry.participantToken === participantToken
  );
}

// Changes the stored copy of one membership. Other entries are left alone.
export function updateJoinedEntry(
  tripId: string,
  participantToken: string,
  patch: Partial<Pick<JoinedTrip, "shareToken" | "trip">>
): SaveResult {
  return saveJoinedTrips(
    getJoinedTrips().map((entry) =>
      isMembership(entry, tripId, participantToken)
        ? { ...entry, ...patch }
        : entry
    )
  );
}

// Asks by trip id and token, so a replaced share link does not affect the
// answer. A successful read refreshes the trip in the member's or the created
// entry.
export async function loadTrip(
  viewer: TripViewer
): Promise<TripResult<SharedTripDetails>> {
  const path =
    viewer.role === "creator"
      ? `/api/trips/${viewer.tripId}`
      : `/api/join/membership/${viewer.tripId}`;
  const result = await tripRequest<SharedTripDetails>(path, {
    auth: viewer.auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
  if (!result.ok) return result;

  const trip = summaryOf(result.data);
  if (viewer.role === "creator") {
    updateCreatorAccess(viewer.tripId, { trip });
  } else {
    updateJoinedEntry(viewer.tripId, viewer.auth.token, { trip });
  }
  return result;
}

// Whether this device is still on the trip behind a link it holds. Only a
// confirmed refusal says it is not, and then the access is forgotten.
export async function isStillOn(shareToken: string): Promise<boolean> {
  const viewer = resolveViewer(shareToken);
  if (viewer === null) return false;
  const result = await loadTrip(viewer);
  if (result.ok || leavesTrip(result.failure) === null) return true;
  // A creator who left is refused as `creator-left`, so `not-a-member` for one
  // is a server fault.
  if (viewer.role === "creator" && result.failure.kind === "not-a-member") {
    return true;
  }
  forgetAfterExit(viewer);
  return false;
}

// The one place that changes a joined entry's name. Nothing is written unless
// this device holds the membership under another name.
export function saveMemberName(
  tripId: string,
  participantToken: string,
  name: string
): void {
  const joined = getJoinedTrips();
  const isStale = (entry: JoinedTrip) =>
    isMembership(entry, tripId, participantToken) &&
    entry.participantName !== name;
  if (!joined.some(isStale)) return;
  saveJoinedTrips(
    joined.map((entry) =>
      isStale(entry) ? { ...entry, participantName: name } : entry
    )
  );
}

export function forgetMembership(
  tripId: string,
  participantToken: string
): void {
  saveJoinedTrips(
    getJoinedTrips().filter(
      (entry) => !isMembership(entry, tripId, participantToken)
    )
  );
}

// After a confirmed refusal, which proves this access is of no more use.
export function forgetAfterExit(viewer: TripViewer): void {
  if (viewer.role === "participant") {
    forgetMembership(viewer.tripId, viewer.auth.token);
  } else {
    forgetCreatorAccess(viewer.tripId);
  }
}
