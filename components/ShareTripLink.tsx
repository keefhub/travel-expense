"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { SharedTripLink, Trip } from "@/lib/types";
import { getSharedTripLink } from "@/lib/storage";
import { generateShareLink } from "@/lib/sharedTrip";
import {
  buildShareUrl,
  copyInviteLink,
  fetchInvite,
  replaceInvite,
} from "@/lib/invite";
import { loadTrip } from "@/lib/membership";
import { isOwner } from "@/lib/tripOwner";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import Chevron from "@/components/Chevron";
import ConfirmPanel from "@/components/ConfirmPanel";
import InvitePanel from "@/components/InvitePanel";
import ShareLinkPanel from "@/components/ShareLinkPanel";
import { TripScreenRows } from "@/components/SharedTripHome";
import { useNewestRead } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

// What the server says about the trip behind the stored link.
type CardRead = {
  tripId: string;
  ownedElsewhere: boolean;
  shareToken: string | null; // the current invite, when it could be read
};

// The stored link is the founder's. It stands until the server says otherwise.
function useCardRead({ tripId, shareToken, creatorToken }: SharedTripLink) {
  const [answer, setAnswer] = useState<CardRead | null>(null);
  // Without the share token, so a replacement does not start the read again.
  const viewer = useMemo(
    () => ({
      role: "creator" as const,
      tripId,
      auth: { role: "creator" as const, token: creatorToken },
      optionId: TRIP_CREATOR_ID,
      source: "link" as const,
    }),
    [tripId, creatorToken]
  );

  const read = useCallback(
    async (isNewest: () => boolean) => {
      const [trip, invite] = await Promise.all([
        loadTrip(viewer),
        fetchInvite(viewer),
      ]);
      if (!isNewest()) return;
      setAnswer({
        tripId: viewer.tripId,
        ownedElsewhere: trip.ok && !isOwner(viewer.optionId, trip.data),
        shareToken: invite.ok ? invite.data.shareToken : null,
      });
    },
    [viewer]
  );
  const { overtake } = useNewestRead(read);

  const current = answer?.tripId === tripId ? answer : null;
  return {
    viewer,
    ownedElsewhere: current?.ownedElsewhere ?? false,
    shownToken: current?.shareToken ?? shareToken,
    replaced(next: string) {
      overtake();
      setAnswer({ tripId, ownedElsewhere: false, shareToken: next });
    },
  };
}

// The card once the trip is shared. Another owner leaves the founder a member.
function SharedTripCard({
  link,
  onLink,
}: {
  link: SharedTripLink;
  onLink: (link: SharedTripLink) => void;
}) {
  const { viewer, ownedElsewhere, shownToken, replaced } = useCardRead(link);
  async function replace(): Promise<string | null> {
    const result = await replaceInvite(viewer);
    if (result.ok) {
      replaced(result.shareToken);
      onLink({ ...link, shareToken: result.shareToken });
      return null;
    }
    // The trip is no longer held, and another trip's link is stored.
    const stored = getSharedTripLink();
    if (result.failure === null && stored && stored.tripId !== link.tripId) {
      onLink(stored);
      return null;
    }
    return result.error;
  }

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="section-title">Invite friends</h2>
      {ownedElsewhere ? (
        <InvitePanel
          viewer={viewer}
          isOwner={false}
          onReplaced={() => {}}
        />
      ) : (
        <ShareLinkPanel
          url={buildShareUrl(shownToken)}
          onCopy={() => copyInviteLink(shownToken)}
          onReplace={replace}
        />
      )}

      {/* Pulled out to the card's edges, so the rows line up with the lists elsewhere. */}
      <div className="-mx-4 -mb-4 border-t border-(--border)">
        <Link
          href={`/trips/${link.shareToken}`}
          className="row border-b border-(--border) font-medium"
        >
          View shared trip
          <Chevron />
        </Link>
        <TripScreenRows
          shareToken={link.shareToken}
          as={ownedElsewhere ? "member" : "owner"}
          rowClassName="row border-b border-(--border) font-medium last:border-b-0"
        />
      </div>
    </div>
  );
}

// Sharing a trip that has no link yet, behind a confirmation.
function useShareTrip(trip: Trip, onLink: (link: SharedTripLink) => void) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pending: isPending, run } = useSubmitOnce();

  function handleInvite() {
    setError(null);
    // Another tab may have shared the trip since this one was opened.
    const stored = getSharedTripLink();
    if (stored) {
      onLink(stored);
    } else {
      setConfirming(true);
    }
  }

  function handleShare() {
    run(async () => {
      const result = await generateShareLink(trip);
      if (result.ok) {
        onLink(result.link);
      } else {
        setError(result.error);
      }
      setConfirming(false);
      return "again" as const;
    });
  }

  return {
    confirming,
    error,
    isPending,
    handleInvite,
    handleShare,
    cancel: () => setConfirming(false),
  };
}

// The card before the trip is shared.
function UnsharedTripCard({
  trip,
  onLink,
}: {
  trip: Trip;
  onLink: (link: SharedTripLink) => void;
}) {
  const { confirming, error, isPending, handleInvite, handleShare, cancel } =
    useShareTrip(trip, onLink);

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="section-title">Invite friends</h2>

      {error && (
        <p role="alert" className="notice notice-danger">
          {error}
        </p>
      )}

      {confirming ? (
        <ConfirmPanel
          title="Share this trip?"
          headingLevel={3}
          confirmLabel="Share trip"
          tone="primary"
          pending={isPending}
          error={null}
          onConfirm={handleShare}
          onCancel={cancel}
        >
          <p>Expenses you have already recorded stay private to you. Friends will not see them.</p>
          <p>Your dashboard will not include shared expenses.</p>
        </ConfirmPanel>
      ) : (
        <button
          type="button"
          className="btn-primary"
          disabled={isPending}
          onClick={handleInvite}
        >
          Invite friends
        </button>
      )}
    </div>
  );
}

export default function ShareTripLink({ trip }: { trip: Trip }) {
  const [link, setLink] = useState<SharedTripLink | null>(() =>
    getSharedTripLink(),
  );

  return link === null ? (
    <UnsharedTripCard trip={trip} onLink={setLink} />
  ) : (
    <SharedTripCard link={link} onLink={setLink} />
  );
}
