import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";
import { saveMemberName, type TripViewer } from "@/lib/membership";
import { findJoinedTrip } from "@/lib/join";
import { getJoinedTrips } from "@/lib/storage";
import type { TripMembers } from "@/lib/types";

export async function getParticipants(
  tripId: string,
  auth: ParticipantAuth
): Promise<TripResult<TripMembers>> {
  return tripRequest<TripMembers>(`/api/trips/${tripId}/participants`, {
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

// The roster as a `load` for hooks/useSharedTrip.ts, which needs it stable. A
// member's saved name follows the listed one, in case a rename's reply was lost.
// Not when the saved name changed during the read: the reply may predate it.
export async function loadParticipants(
  viewer: TripViewer
): Promise<TripResult<TripMembers>> {
  const result = await getParticipants(viewer.tripId, viewer.auth);
  if (result.ok && viewer.role === "participant") {
    const own = result.data.participants.find((p) => p.id === viewer.optionId);
    const saved = findJoinedTrip(getJoinedTrips(), viewer.joined.shareToken);
    if (own && saved?.participantName === viewer.joined.participantName) {
      saveMemberName(viewer.tripId, viewer.auth.token, own.name);
    }
  }
  return result;
}

export async function renameParticipant(
  tripId: string,
  participantId: string,
  name: string,
  auth: ParticipantAuth
): Promise<TripResult<{ name: string }>> {
  return tripRequest<{ name: string }>(
    `/api/trips/${tripId}/participants/${participantId}`,
    { method: "PATCH", auth, body: { name }, timeoutMs: REPLY_TIMEOUT_MS }
  );
}

// Sending it again is safe: it answers the list when the owner already is that one.
export async function makeOwner(
  tripId: string,
  ownerId: string,
  auth: ParticipantAuth
): Promise<TripResult<TripMembers>> {
  return tripRequest<TripMembers>(`/api/trips/${tripId}/owner`, {
    method: "PUT",
    auth,
    body: { ownerId },
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function removeParticipant(
  tripId: string,
  participantId: string,
  auth: ParticipantAuth
): Promise<TripResult<null>> {
  const result = await tripRequest<unknown>(
    `/api/trips/${tripId}/participants/${participantId}`,
    // Time limited: removing someone already gone succeeds.
    { method: "DELETE", auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
  if (!result.ok) return result;
  return { ok: true, data: null };
}
