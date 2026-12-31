"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
const TAP_AGAIN_MESSAGE = 'The link is ready. Tap "Share invite" again.';
type Checked = { shareToken: string | null; overtaken: boolean };

// How long a checked link may be shared without another check.
const CHECKED_FOR_MS = 60_000;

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

  // Reads again before a use. An older read still waiting is ignored. After a
  // later read, or once the panel is gone, this answer is `overtaken`: the panel
  // does not show it, and `shareToken` is still what the server said.
  async function check(): Promise<Checked> {
    const isNewest = overtake();
    const result = await fetchInvite(viewer);
    if (isNewest()) return { shareToken: settle(result), overtaken: false };
    const shareToken = result.ok ? result.data.shareToken : null;
    return { shareToken, overtaken: true };
  }

  // Reads again behind the panel: a failure leaves the link shown as it is.
  async function recheck() {
    const isNewest = overtake();
    const result = await fetchInvite(viewer);
    if (!isNewest()) return;
    if (result.ok) settle(result);
    else reportFailure?.(result.failure);
  }

  return { invite, setInvite, check, recheck, overtake, reload };
}

// The share menu, opened inside the tap when the link was checked just before: a
// phone refuses to open it after a slow check.
function useShareMenu(check: () => Promise<Checked>) {
  const checkedRef = useRef<{ shareToken: string; at: number } | null>(null);

  async function share(): Promise<string | null> {
    const checked = checkedRef.current;
    checkedRef.current = null;
    if (checked !== null && Date.now() - checked.at < CHECKED_FOR_MS) {
      const outcome = await shareInvite(checked.shareToken);
      return outcome === "refused" || outcome === "failed"
        ? SHARE_MENU_FAILED_MESSAGE
        : null;
    }
    const { shareToken, overtaken } = await check();
    // The menu does not open for someone who may have gone elsewhere.
    if (overtaken || shareToken === null) return null;
    const outcome = await shareInvite(shareToken);
    if (outcome === "refused") {
      checkedRef.current = { shareToken, at: Date.now() };
      return TAP_AGAIN_MESSAGE;
    }
    return outcome === "failed" ? SHARE_MENU_FAILED_MESSAGE : null;
  }

  // Any other action may change the link.
  const forget = useCallback(() => {
    checkedRef.current = null;
  }, []);

  return { share, forget };
}

// Whether the panel is still on screen.
function useIsShown() {
  const shownRef = useRef(false);
  useEffect(() => {
    shownRef.current = true;
    return () => {
      shownRef.current = false;
    };
  }, []);
  return shownRef;
}

// The invite, and what a person can do about it.
function useInvite(
  viewer: InviteViewer,
  onReplaced: (shareToken: string) => void,
  reportFailure?: (failure: TripFailure) => boolean
) {
  const { invite, setInvite, check, recheck, overtake, reload } =
    useCheckedInvite(viewer, reportFailure);
  const { share, forget } = useShareMenu(check);
  const shownRef = useIsShown();

  // A failed check takes the whole panel away, so there is nothing to say.
  async function showCode(): Promise<null> {
    forget();
    await check();
    return null;
  }

  async function replace(): Promise<string | null> {
    forget();
    const result = await replaceInvite(viewer);
    if (result.ok) {
      overtake();
      setInvite({ status: "ready", shareToken: result.shareToken });
      // A late reply must not move someone who has gone to another screen.
      if (shownRef.current) onReplaced(result.shareToken);
      return null;
    }
    const { failure } = result;
    if (failure !== null && reportFailure?.(failure)) return null;
    // The link may have been replaced all the same.
    void recheck();
    return result.error;
  }

  function retry() {
    setInvite({ status: "loading" });
    reload();
  }

  function copy() {
    forget();
    // A copy asked for is made, even if the panel has moved on meanwhile.
    return copyInviteLink(check().then(({ shareToken }) => shareToken));
  }

  return { invite, copy, share, showCode, replace, retry };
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
  const { invite, copy, share, showCode, replace, retry } = useInvite(
    viewer,
    onReplaced,
    reportFailure
  );

  if (invite.status === "ready") {
    return (
      <ShareLinkPanel
        url={buildShareUrl(invite.shareToken)}
        onCopy={copy}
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
