"use client";

import { useCallback, useState } from "react";
import ShareLinkPanel from "@/components/ShareLinkPanel";
import { useNewestRead } from "@/hooks/useSharedTrip";
import {
  buildShareUrl,
  copyInviteLink,
  fetchInvite,
  replaceInvite,
  type InviteViewer,
} from "@/lib/invite";
import type { TripFailure } from "@/lib/tripApi";

type InviteState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; shareToken: string };

// The invite as last read, and the two things a person can do about it.
function useInvite(
  viewer: InviteViewer,
  onReplaced: (shareToken: string) => void,
  reportFailure?: (failure: TripFailure) => boolean
) {
  const [invite, setInvite] = useState<InviteState>({ status: "loading" });
  const read = useCallback(
    async (isNewest: () => boolean) => {
      const result = await fetchInvite(viewer);
      if (!isNewest()) return;
      if (result.ok) {
        setInvite({ status: "ready", shareToken: result.data.shareToken });
      } else if (!reportFailure?.(result.failure)) {
        setInvite({ status: "failed" });
      }
    },
    [viewer, reportFailure]
  );
  const { reload, overtake } = useNewestRead(read);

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

  return { invite, replace, retry };
}

// The current invite link of a shared trip. Only the owner can replace it.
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
  const { invite, replace, retry } = useInvite(
    viewer,
    onReplaced,
    reportFailure
  );

  if (invite.status === "ready") {
    const { shareToken } = invite;
    return (
      <ShareLinkPanel
        url={buildShareUrl(shareToken)}
        onCopy={() => copyInviteLink(shareToken)}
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
