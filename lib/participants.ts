import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";
import type { ParticipantSummary } from "@/lib/types";

export type { ParticipantAuth };

export async function getParticipants(
  tripId: string,
  auth: ParticipantAuth
): Promise<TripResult<ParticipantSummary[]>> {
  const result = await tripRequest<{ participants: ParticipantSummary[] }>(
    `/api/trips/${tripId}/participants`,
    { auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.participants };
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
