"use client";

import { useState } from "react";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

// The share link of a trip. `onCopy` and `onReplace` answer the sentence to show
// when they fail; without `onReplace` the link cannot be replaced.
export default function ShareLinkPanel({
  url,
  onCopy,
  onReplace,
}: {
  url: string;
  onCopy: () => Promise<string | null>;
  onReplace?: () => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { pending, run } = useSubmitOnce();

  function handleReplace(replace: () => Promise<string | null>) {
    run(async () => {
      setError(null);
      const problem = await replace();
      if (problem === null) {
        setCopied(false);
      } else {
        setError(problem);
      }
      return "again" as const;
    });
  }

  async function handleCopy() {
    const problem = await onCopy();
    if (problem === null) {
      setCopied(true);
    } else {
      setError(problem);
    }
  }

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
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={pending}
          onClick={handleCopy}
        >
          Copy link
        </button>
        {onReplace && (
          <button
            type="button"
            className="btn-text min-h-12"
            disabled={pending}
            onClick={() => handleReplace(onReplace)}
          >
            Generate new link
          </button>
        )}
      </div>
    </div>
  );
}
