"use client";

import { useState } from "react";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

type LinkAction = () => Promise<string | null>;

// Runs one action at a time and shows what it answered.
function useLinkActions() {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { pending, run } = useSubmitOnce();

  // `action` is called inside the press: a copy depends on it.
  function act(action: LinkAction, isCopy = false) {
    run(async () => {
      setError(null);
      setCopied(false);
      const problem = await action();
      if (problem !== null) {
        setError(problem);
      } else if (isCopy) {
        setCopied(true);
      }
      return "again" as const;
    });
  }

  return { error, copied, pending, act };
}

// The share link of a trip. Each action answers the sentence to show when it
// fails; without `onShare` or `onReplace` that action is not offered.
export default function ShareLinkPanel({
  url,
  onCopy,
  onShare,
  onReplace,
}: {
  url: string;
  onCopy: LinkAction;
  onShare?: LinkAction;
  onReplace?: LinkAction;
}) {
  const { error, copied, pending, act } = useLinkActions();

  return (
    <div className="flex flex-col gap-4">
      <h2 className="section-title">Share link</h2>

      <p className="rounded-[0.625rem] border border-(--border) bg-(--field) px-3 py-2.5 font-mono text-sm break-all">
        {url}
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
        {onShare && (
          <button
            type="button"
            className="btn-primary flex-1"
            disabled={pending}
            onClick={() => act(onShare)}
          >
            Share invite
          </button>
        )}
        <button
          type="button"
          className={`${onShare ? "btn-secondary" : "btn-primary"} flex-1`}
          disabled={pending}
          onClick={() => act(onCopy, true)}
        >
          Copy link
        </button>
        {onReplace && (
          <button
            type="button"
            className="btn-text min-h-12"
            disabled={pending}
            onClick={() => act(onReplace)}
          >
            Generate new link
          </button>
        )}
      </div>
    </div>
  );
}
