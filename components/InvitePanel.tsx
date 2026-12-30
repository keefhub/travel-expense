"use client";

import { useCallback, useState } from "react";
import ShareLinkPanel from "@/components/ShareLinkPanel";
import { useNewestRead } from "@/hooks/useSharedTrip";
import {
  buildShareUrl,
  canShareInvite,
  copyInviteLink,
  fetchInvite,
  replaceInvite,
  shareInvite,
  type InviteViewer,
} from "@/lib/invite";
import type { TripFailure } from "@/lib/tripApi";

type InviteState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; shareToken: string };

const SHARE_MENU_FAILED_MESSAGE =
  "Could not open the share menu. Copy the link instead.";

// The invite as last read, and the ways to read it again.
function useCheckedInvite(
  viewer: InviteViewer,
  reportFailure?: (failure: TripFailure) => boolean
) {
  const [invite, setInvite] = useState<InviteState>({ status: "loading" });
  // Shows what a read answered. The token, or null when it failed.
  const settle = useCallback(
    (result: Awaited<ReturnType<typeof fetchInvite>>): string | null => {
      if (result.ok) {
        const { shareToken } = result.data;
        setInvite({ status: "ready", shareToken });
        return shareToken;
      }
      if (!reportFailure?.(result.failure)) setInvite({ status: "failed" });
      return null;
    },
    [reportFailure]
  );
  const read = useCallback(
    async (isNewest: () => boolean) => {
      const result = await fetchInvite(viewer);
      if (isNewest()) settle(result);
    },
    [viewer, settle]
  );
  const { reload, overtake } = useNewestRead(read);

  // Reads again before a use. An older read still waiting is ignored.
  async function check(): Promise<string | null> {
    overtake();
    return settle(await fetchInvite(viewer));
  }

  return { invite, setInvite, check, reload, overtake };
}

// The invite, and what a person can do about it.
function useInvite(
  viewer: InviteViewer,
  onReplaced: (shareToken: string) => void,
  reportFailure?: (failure: TripFailure) => boolean
) {
  const { invite, setInvite, check, reload, overtake } = useCheckedInvite(
    viewer,
    reportFailure
  );

  async function share(): Promise<string | null> {
    const shareToken = await check();
    if (shareToken === null) return null;
    const outcome = await shareInvite(shareToken);
    return outcome === "failed" ? SHARE_MENU_FAILED_MESSAGE : null;
  }

  // A failed check takes the whole panel away, so there is nothing to say.
  async function showCode(): Promise<null> {
    await check();
    return null;
  }

  async function replace(): Promise<string | null> {
    const result = await replaceInvite(viewer);
    if (result.ok) {
      overtake();
      setInvite({ status: "ready", shareToken: result.shareToken });
      onReplaced(result.shareToken);
      return null;
    }
    if (result.failure !== null && reportFailure?.(result.failure)) return null;
    reload();
    return result.error;
  }

  function retry() {
    setInvite({ status: "loading" });
    reload();
  }

  return { invite, check, share, showCode, replace, retry };
}

// The current invite link of a shared trip, checked again before each use. Only
// the owner can replace it.
export default function InvitePanel({
  viewer,
  isOwner,
  onReplaced,
  reportFailure,
}: {
  viewer: InviteViewer;
  isOwner: boolean;
  onReplaced: (shareToken: string) => void;
  reportFailure?: (failure: TripFailure) => boolean;
}) {
  const { invite, check, share, showCode, replace, retry } = useInvite(
    viewer,
    onReplaced,
    reportFailure
  );

  if (invite.status === "ready") {
    return (
      <ShareLinkPanel
        url={buildShareUrl(invite.shareToken)}
        onCopy={() => copyInviteLink(check())}
        onShare={canShareInvite() ? share : undefined}
        onShowCode={showCode}
        onReplace={isOwner ? replace : undefined}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="section-title">Share link</h2>
      {invite.status === "failed" && (
        <>
          <p role="alert" className="notice notice-danger">
            The invite link could not be loaded.
          </p>
          <button type="button" className="btn-secondary" onClick={retry}>
            Try again
          </button>
        </>
      )}
    </div>
  );
}
