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
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Invite friends</h2>

        {error && <p role="alert">{error}</p>}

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
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Invite friends</h2>

      <p className="font-mono text-sm break-all">
        {buildShareUrl(link.shareToken)}
      </p>

      {error && <p role="alert">{error}</p>}
      {copied && (
        <p role="status" className="text-sm text-(--success-text)">
          Link copied.
        </p>
      )}

      <div className="flex gap-4">
        <button
          type="button"
          className="btn-secondary"
          disabled={isPending}
          onClick={handleCopy}
        >
          Copy link
        </button>
        <button
          type="button"
          className="btn-text"
          disabled={isPending}
          onClick={handleRegenerate}
        >
          Generate new link
        </button>
      </div>

      <Link href={`/trips/${link.shareToken}/participants`} className="link">
        Manage participants
      </Link>

      <Link href={`/trips/${link.shareToken}/balances`} className="link">
        View balances
      </Link>
    </div>
  );
}
