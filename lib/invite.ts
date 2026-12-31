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
import {
  isMembership,
  noteReplacedLink,
  updateJoinedEntry,
} from "@/lib/membership";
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
  const held =
    auth.role === "creator"
      ? creatorAccesses().find((access) => access.tripId === tripId)
      : getJoinedTrips().find((entry) =>
          isMembership(entry, tripId, auth.token)
        );
  if (held === undefined) return null;
  const saved =
    auth.role === "creator"
      ? updateCreatorAccess(tripId, { shareToken })
      : updateJoinedEntry(tripId, auth.token, { shareToken });
  if (saved.ok) noteReplacedLink(held.shareToken, shareToken);
  return saved;
}

export async function replaceInvite(
  viewer: InviteViewer
): Promise<ReplaceInviteResult> {
  const result = await tripRequest<{ shareToken: string }>(
    `/api/trips/${viewer.tripId}/regenerate`,
    // Time limited: asking again only makes another link.
    { method: "POST", auth: viewer.auth, timeoutMs: REPLY_TIMEOUT_MS }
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

const COPY_FAILED_MESSAGE =
  "Could not copy the link. Copy it manually instead.";

// Null once copied; else the sentence to show, also when the pending token turns
// out null and there is nothing to copy. Nothing is awaited before the clipboard call: some phone browsers
// refuse a copy made after a network wait.
export async function copyInviteLink(
  shareToken: string | Promise<string | null>
): Promise<string | null> {
  const pending = Promise.resolve(shareToken);
  try {
    if (typeof ClipboardItem === "undefined") {
      const token = await pending;
      if (token === null) return COPY_FAILED_MESSAGE;
      await navigator.clipboard.writeText(buildShareUrl(token));
    } else {
      const text = pending.then((token) => {
        if (token === null) throw new Error("No link to copy");
        return new Blob([buildShareUrl(token)], { type: "text/plain" });
      });
      // The clipboard may refuse without ever reading it.
      text.catch(() => {});
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": text }),
      ]);
    }
    return null;
  } catch {
    return COPY_FAILED_MESSAGE;
  }
}

export function canShareInvite(): boolean {
  return typeof navigator.share === "function";
}

// Hands the join address, and nothing else, to the phone's share menu. "refused"
// is what a phone answers when too long has passed since the tap.
export async function shareInvite(
  shareToken: string
): Promise<"shared" | "closed" | "refused" | "failed"> {
  try {
    await navigator.share({ url: buildShareUrl(shareToken) });
    return "shared";
  } catch (error) {
    const name = error instanceof DOMException ? error.name : null;
    if (name === "AbortError") return "closed";
    return name === "NotAllowedError" ? "refused" : "failed";
  }
}
