// What this device holds about a shared trip: who it is there, and the one place
// that forgets a trip.
import { getJoinedTrips, saveJoinedTrips } from "@/lib/storage";
import {
  findCreatorAccess,
  forgetCreatedTrip,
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
import type { TripExit } from "@/lib/tripErrors";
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

export function resolveViewer(token: string): TripViewer | null {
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

function isMembership(
  entry: JoinedTrip,
  tripId: string,
  participantToken: string
): boolean {
  return (
    entry.tripId === tripId && entry.participantToken === participantToken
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
    saveJoinedTrips(
      getJoinedTrips().map((entry) =>
        isMembership(entry, viewer.tripId, viewer.auth.token)
          ? { ...entry, trip }
          : entry
      )
    );
  }
  return result;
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

// After a confirmed refusal. A creator access is forgotten only when the server
// has said the trip is gone.
export function forgetAfterExit(viewer: TripViewer, reason: TripExit): void {
  if (viewer.role === "participant") {
    forgetMembership(viewer.tripId, viewer.auth.token);
  } else if (reason === "deleted") {
    forgetCreatedTrip(viewer.tripId);
  }
}
