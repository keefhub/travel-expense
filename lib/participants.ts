import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";
import { saveMemberName, type TripViewer } from "@/lib/membership";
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
export async function loadParticipants(
  viewer: TripViewer
): Promise<TripResult<TripMembers>> {
  const result = await getParticipants(viewer.tripId, viewer.auth);
  if (result.ok && viewer.role === "participant") {
    const own = result.data.participants.find((p) => p.id === viewer.optionId);
    if (own) saveMemberName(viewer.tripId, viewer.auth.token, own.name);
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

export async function removeParticipant(
  tripId: string,
  participantId: string,
  auth: ParticipantAuth
): Promise<TripResult<null>> {
  const result = await tripRequest<unknown>(
    `/api/trips/${tripId}/participants/${participantId}`,
    { method: "DELETE", auth }
  );
  if (!result.ok) return result;
  return { ok: true, data: null };
}
