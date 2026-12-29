"use client";

import { useState } from "react";
import { buildShareUrl, regenerateShareLink } from "@/lib/sharedTrip";
import type { SharedTripLink } from "@/lib/types";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

// The share link of a trip, for its creator. The owner holds the link and is
// told the one that replaces it.
export default function ShareLinkPanel({
  link,
  onNewLink,
}: {
  link: SharedTripLink;
  onNewLink: (link: SharedTripLink) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { pending, run } = useSubmitOnce();

  function handleRegenerate() {
    run(async () => {
      setError(null);
      const result = await regenerateShareLink(link);
      if (result.ok) {
        setCopied(false);
        onNewLink(result.link);
      } else {
        setError(result.error);
      }
      return "again" as const;
    });
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildShareUrl(link.shareToken));
      setCopied(true);
    } catch {
      setError("Could not copy the link. Copy it manually instead.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="section-title">Share link</h2>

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
          disabled={pending}
          onClick={handleCopy}
        >
          Copy link
        </button>
        <button
          type="button"
          className="btn-text min-h-12"
          disabled={pending}
          onClick={handleRegenerate}
        >
          Generate new link
        </button>
      </div>
    </div>
  );
}
