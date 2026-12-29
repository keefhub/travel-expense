import type { SharedTripSummary, JoinedTrip } from "@/lib/types";
import { getJoinedTrips, saveJoinedTrips } from "@/lib/storage";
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

export function validateJoinName(name: string): { error?: string } {
  if (name.trim() === "") {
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
  name: string
): Promise<TripResult<{ joined: JoinedTrip; persisted: boolean }>> {
  const result = await tripRequest<{
    participantId: string;
    participantToken: string;
    trip: SharedTripSummary;
  }>(`/api/join/${token}`, { method: "POST", body: { name } });
  if (!result.ok) return result;

  const { data } = result;
  const joined: JoinedTrip = {
    tripId: data.trip.id,
    shareToken: token,
    participantId: data.participantId,
    participantToken: data.participantToken,
    participantName: name.trim().slice(0, 50),
    trip: data.trip,
  };

  const saveResult = saveJoinedTrips([...getJoinedTrips(), joined]);

  return { ok: true, data: { joined, persisted: saveResult.ok } };
}
