import type { Trip, SharedTripLink } from "@/lib/types";
import {
  SAVE_ERROR_MESSAGE,
  getSharedTripLink,
  getTrip,
  isStorageAvailable,
  saveSharedTripLink,
} from "@/lib/storage";
import { creatorAccesses, updateCreatorAccess } from "@/lib/deviceTrips";
import {
  REPLY_TIMEOUT_MS,
  UNREACHABLE_MESSAGE,
  tripRequest,
  type TripResult,
} from "@/lib/tripApi";

export type ShareLinkResult =
  | { ok: true; link: SharedTripLink }
  | { ok: false; error: string };

export function buildShareUrl(shareToken: string): string {
  return `${window.location.origin}/join/${shareToken}`;
}

function storeLink(link: SharedTripLink): ShareLinkResult {
  const saveResult = saveSharedTripLink(link);
  if (!saveResult.ok) {
    return { ok: false, error: saveResult.error };
  }
  return { ok: true, link };
}

// A stored link holds a creator token, so it is never replaced by a new trip.
// No time limit on either call: giving up invites a duplicate.
export async function generateShareLink(trip: Trip): Promise<ShareLinkResult> {
  const existing = getSharedTripLink();
  if (existing) return { ok: true, link: existing };

  // Another tab may have edited the trip since the caller read it.
  const posted = getTrip() ?? trip;

  const result = await tripRequest<{
    id: string;
    shareToken: string;
    creatorToken: string;
  }>("/api/trips", {
    method: "POST",
    body: {
      destinationCountry: posted.destinationCountry,
      currency: posted.currency,
      startDate: posted.startDate,
      endDate: posted.endDate,
      budget: posted.budget,
    },
  });

  // Another tab may have stored a link while this request was waiting.
  const stored = getSharedTripLink();
  if (stored) return { ok: true, link: stored };

  if (!result.ok) {
    return { ok: false, error: UNREACHABLE_MESSAGE };
  }

  // Broken storage would read as "no trip".
  if (!isStorageAvailable()) return { ok: false, error: SAVE_ERROR_MESSAGE };

  // The trip may have been replaced or removed too: the new link is not its link.
  const current = getTrip();
  if (
    !current ||
    current.destinationCountry !== posted.destinationCountry ||
    current.startDate !== posted.startDate ||
    current.endDate !== posted.endDate
  ) {
    return { ok: false, error: UNREACHABLE_MESSAGE };
  }

  return storeLink({
    tripId: result.data.id,
    shareToken: result.data.shareToken,
    creatorToken: result.data.creatorToken,
  });
}

export async function regenerateShareLink(
  link: SharedTripLink
): Promise<ShareLinkResult> {
  const result = await tripRequest<{ shareToken: string }>(
    `/api/trips/${link.tripId}/regenerate`,
    { method: "POST", auth: { role: "creator", token: link.creatorToken } }
  );

  if (!result.ok) {
    return { ok: false, error: UNREACHABLE_MESSAGE };
  }

  // Broken storage would read as "no link".
  if (!isStorageAvailable()) return { ok: false, error: SAVE_ERROR_MESSAGE };

  const { shareToken } = result.data;

  // The access may have been cleared or replaced while this request was waiting.
  const held = creatorAccesses().find((access) => access.tripId === link.tripId);
  if (held === undefined) {
    const stored = getSharedTripLink();
    return stored
      ? { ok: true, link: stored }
      : { ok: false, error: UNREACHABLE_MESSAGE };
  }

  const saveResult = updateCreatorAccess(link.tripId, { shareToken });
  if (!saveResult.ok) return { ok: false, error: saveResult.error };
  return {
    ok: true,
    link: { tripId: held.tripId, creatorToken: held.creatorToken, shareToken },
  };
}

export function deleteSharedTrip(link: SharedTripLink): Promise<TripResult<null>> {
  return tripRequest<null>(`/api/trips/${link.tripId}`, {
    method: "DELETE",
    auth: { role: "creator", token: link.creatorToken },
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}
