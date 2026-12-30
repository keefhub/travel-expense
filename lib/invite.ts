// The invite link of a shared trip: reading it, replacing it and copying it.
import {
  REPLY_TIMEOUT_MS,
  UNREACHABLE_MESSAGE,
  tripRequest,
  type ParticipantAuth,
  type TripFailure,
  type TripResult,
} from "@/lib/tripApi";
import { creatorAccesses, updateCreatorAccess } from "@/lib/deviceTrips";
import { updateJoinedEntry } from "@/lib/membership";
import {
  SAVE_ERROR_MESSAGE,
  getJoinedTrips,
  isStorageAvailable,
  type SaveResult,
} from "@/lib/storage";

export type InviteViewer = { tripId: string; auth: ParticipantAuth };

export type ReplaceInviteResult =
  | { ok: true; shareToken: string }
  | { ok: false; error: string; failure: TripFailure | null };

export function buildShareUrl(shareToken: string): string {
  return `${window.location.origin}/join/${shareToken}`;
}

export function fetchInvite(
  viewer: InviteViewer
): Promise<TripResult<{ shareToken: string }>> {
  return tripRequest<{ shareToken: string }>(
    `/api/trips/${viewer.tripId}/invite`,
    { auth: viewer.auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
}

// Writes the token to the entry the viewer's role names. Null when this device no
// longer holds that entry.
function storeShareToken(
  { tripId, auth }: InviteViewer,
  shareToken: string
): SaveResult | null {
  if (auth.role === "creator") {
    const isHeld = creatorAccesses().some((access) => access.tripId === tripId);
    return isHeld ? updateCreatorAccess(tripId, { shareToken }) : null;
  }
  const isHeld = getJoinedTrips().some(
    (entry) =>
      entry.tripId === tripId && entry.participantToken === auth.token
  );
  return isHeld
    ? updateJoinedEntry(tripId, auth.token, { shareToken })
    : null;
}

export async function replaceInvite(
  viewer: InviteViewer
): Promise<ReplaceInviteResult> {
  const result = await tripRequest<{ shareToken: string }>(
    `/api/trips/${viewer.tripId}/regenerate`,
    { method: "POST", auth: viewer.auth }
  );
  if (!result.ok) {
    const { failure } = result;
    return { ok: false, error: failure.message, failure };
  }

  // Broken storage would read as "not held".
  if (!isStorageAvailable()) {
    return { ok: false, error: SAVE_ERROR_MESSAGE, failure: null };
  }

  const { shareToken } = result.data;
  // The entry may have been cleared or replaced while this request was waiting.
  const saved = storeShareToken(viewer, shareToken);
  if (saved === null) {
    return { ok: false, error: UNREACHABLE_MESSAGE, failure: null };
  }
  if (!saved.ok) return { ok: false, error: SAVE_ERROR_MESSAGE, failure: null };
  return { ok: true, shareToken };
}

// Null once copied, else the sentence to show.
export async function copyInviteLink(
  shareToken: string
): Promise<string | null> {
  try {
    await navigator.clipboard.writeText(buildShareUrl(shareToken));
    return null;
  } catch {
    return "Could not copy the link. Copy it manually instead.";
  }
}
