"use client";

import Link from "next/link";
import { useState } from "react";
import type { SharedTripLink, Trip } from "@/lib/types";
import { getSharedTripLink } from "@/lib/storage";
import { generateShareLink } from "@/lib/sharedTrip";
import { TRIP_SCREENS } from "@/lib/tripScreens";
import Chevron from "@/components/Chevron";
import ConfirmPanel from "@/components/ConfirmPanel";
import ShareLinkPanel from "@/components/ShareLinkPanel";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

export default function ShareTripLink({ trip }: { trip: Trip }) {
  const [link, setLink] = useState<SharedTripLink | null>(() =>
    getSharedTripLink(),
  );
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pending: isPending, run } = useSubmitOnce();

  function handleInvite() {
    setError(null);
    // Another tab may have shared the trip since this one was opened.
    const stored = getSharedTripLink();
    if (stored) {
      setLink(stored);
    } else {
      setConfirming(true);
    }
  }

  function handleShare() {
    run(async () => {
      const result = await generateShareLink(trip);
      if (result.ok) {
        setLink(result.link);
      } else {
        setError(result.error);
      }
      setConfirming(false);
      return "again" as const;
    });
  }

  if (link === null) {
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
            onCancel={() => setConfirming(false)}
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

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="section-title">Invite friends</h2>

      <ShareLinkPanel link={link} onNewLink={setLink} />

      {/* Pulled out to the card's edges, so the rows line up with the lists elsewhere. */}
      <div className="-mx-4 -mb-4 border-t border-(--border)">
        <Link
          href={`/trips/${link.shareToken}`}
          className="row border-b border-(--border) font-medium"
        >
          View shared trip
          <Chevron />
        </Link>
        {Object.values(TRIP_SCREENS).map(({ path, label }) =>
          label.creator === null ? null : (
            <Link
              key={path}
              href={`/trips/${link.shareToken}/${path}`}
              className="row border-b border-(--border) font-medium last:border-b-0"
            >
              {label.creator}
              <Chevron />
            </Link>
          )
        )}
      </div>
    </div>
  );
}
