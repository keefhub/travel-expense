"use client";

import Link from "next/link";
import { useState } from "react";
import type { SharedTripLink, Trip } from "@/lib/types";
import { getSharedTripLink } from "@/lib/storage";
import {
  buildShareUrl,
  generateShareLink,
  regenerateShareLink,
} from "@/lib/sharedTrip";
import Chevron from "@/components/Chevron";
import ConfirmPanel from "@/components/ConfirmPanel";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

export default function ShareTripLink({ trip }: { trip: Trip }) {
  const [link, setLink] = useState<SharedTripLink | null>(() =>
    getSharedTripLink(),
  );
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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

  function handleRegenerate() {
    run(async () => {
      setError(null);
      const result = await regenerateShareLink(link as SharedTripLink);
      if (result.ok) {
        setLink(result.link);
        setCopied(false);
      } else {
        setError(result.error);
      }
      return "again" as const;
    });
  }

  async function handleCopy() {
    try {
      const url = buildShareUrl((link as SharedTripLink).shareToken);
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Could not copy the link. Copy it manually instead.");
    }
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

      <p className="rounded-[0.625rem] border border-(--border) bg-(--field) px-3 py-2.5 font-mono text-sm break-all">
        {buildShareUrl(link.shareToken)}
      </p>

      {error && (
        <p role="alert" className="notice notice-danger">
          {error}
        </p>
      )}
      {copied && (
        <p role="status" className="notice notice-success">
          Link copied.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={isPending}
          onClick={handleCopy}
        >
          Copy link
        </button>
        <button
          type="button"
          className="btn-text min-h-12"
          disabled={isPending}
          onClick={handleRegenerate}
        >
          Generate new link
        </button>
      </div>

      {/* Pulled out to the card's edges, so the rows line up with the lists elsewhere. */}
      <div className="-mx-4 -mb-4 border-t border-(--border)">
        <Link
          href={`/trips/${link.shareToken}/participants`}
          className="row border-b border-(--border) font-medium"
        >
          Manage participants
          <Chevron />
        </Link>
        <Link href={`/trips/${link.shareToken}/balances`} className="row font-medium">
          View balances
          <Chevron />
        </Link>
      </div>
    </div>
  );
}
