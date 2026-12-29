// What this device holds about a shared trip: who it is there, and the one place
// that forgets a joined trip.
import {
  getJoinedTrips,
  getSharedTripLink,
  getTrip,
  saveJoinedTrips,
} from "@/lib/storage";
import { findJoinedTrip } from "@/lib/join";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";
import type { JoinedTrip, SharedTripSummary, Trip } from "@/lib/types";

export type TripViewer =
  | {
      role: "creator";
      tripId: string;
      auth: ParticipantAuth;
      optionId: string;
      localTrip: Trip | null;
    }
  | {
      role: "participant";
      tripId: string;
      auth: ParticipantAuth;
      optionId: string;
      joined: JoinedTrip;
    };

export function resolveViewer(token: string): TripViewer | null {
  const link = getSharedTripLink();
  if (link !== null && link.shareToken === token) {
    return {
      role: "creator",
      tripId: link.tripId,
      auth: { role: "creator", token: link.creatorToken },
      optionId: TRIP_CREATOR_ID,
      localTrip: getTrip(),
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

function isMembership(
  entry: JoinedTrip,
  tripId: string,
  participantToken: string
): boolean {
  return (
    entry.tripId === tripId && entry.participantToken === participantToken
  );
}

// Asks by trip id and participant token, so a replaced share link does not
// affect the answer.
export async function loadMembership(
  viewer: Extract<TripViewer, { role: "participant" }>
): Promise<TripResult<JoinedTrip>> {
  const result = await tripRequest<SharedTripSummary>(
    `/api/join/membership/${viewer.tripId}`,
    { auth: viewer.auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
  if (!result.ok) return result;

  const updated: JoinedTrip = { ...viewer.joined, trip: result.data };
  saveJoinedTrips(
    getJoinedTrips().map((entry) =>
      isMembership(entry, viewer.tripId, viewer.auth.token) ? updated : entry
    )
  );
  return { ok: true, data: updated };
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
