import type {
  JoinedTrip,
  SharedTripDetails,
  SharedTripSummary,
} from "@/lib/types";
import { cleanName } from "@/lib/names";
import { getJoinedTrips, saveJoinedTrips } from "@/lib/storage";
import { summaryOf } from "@/lib/trip";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type TripResult,
} from "@/lib/tripApi";

export function findJoinedTrip(
  joinedTrips: JoinedTrip[],
  token: string
): JoinedTrip | null {
  return joinedTrips.find((trip) => trip.shareToken === token) ?? null;
}

const JOIN_KEY_PREFIX = "travel-expense:join-key:";

// The retry key of the join through one link, kept for the tab, so that a join
// sent again after a reload is still the same person. `fresh` gives the key when
// none is kept, and must answer the same each time should keeping it fail.
export function keptJoinKey(token: string, fresh: () => string): string {
  try {
    const kept = window.sessionStorage.getItem(JOIN_KEY_PREFIX + token);
    if (kept !== null) return kept;
    const key = fresh();
    window.sessionStorage.setItem(JOIN_KEY_PREFIX + token, key);
    return key;
  } catch {
    return fresh();
  }
}

// Once the device holds the membership: a later join is a new one.
export function forgetJoinKey(token: string): void {
  try {
    window.sessionStorage.removeItem(JOIN_KEY_PREFIX + token);
  } catch {
    // Never kept.
  }
}

export function validateJoinName(name: string): { error?: string } {
  if (cleanName(name) === null) {
    return { error: "Enter your name to join." };
  }
  return {};
}

export async function resolveTripByToken(
  token: string
): Promise<TripResult<SharedTripSummary>> {
  return tripRequest<SharedTripSummary>(`/api/join/${token}`, {
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function joinTrip(
  token: string,
  name: string,
  retryKey: string
): Promise<
  TripResult<{
    joined: JoinedTrip;
    details: SharedTripDetails;
    persisted: boolean;
  }>
> {
  const result = await tripRequest<{
    participantId: string;
    participantToken: string;
    trip: SharedTripDetails;
  }>(`/api/join/${token}`, {
    method: "POST",
    body: { name, retryKey },
    // Time limited: the same key sent again makes no second member.
    timeoutMs: REPLY_TIMEOUT_MS,
  });
  if (!result.ok) return result;

  const { data } = result;
  const joined: JoinedTrip = {
    tripId: data.trip.id,
    shareToken: token,
    participantId: data.participantId,
    participantToken: data.participantToken,
    // The server has accepted the name, so it cleans to the one it stored.
    participantName: cleanName(name) ?? "",
    trip: summaryOf(data.trip),
  };

  const saveResult = saveJoinedTrips([...getJoinedTrips(), joined]);

  return {
    ok: true,
    data: { joined, details: data.trip, persisted: saveResult.ok },
  };
}
