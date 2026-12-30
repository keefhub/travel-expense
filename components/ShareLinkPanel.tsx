"use client";

import { useState } from "react";
import QrCode from "@/components/QrCode";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

type LinkAction = () => Promise<string | null>;

// Runs one action at a time and shows what it answered.
function useLinkActions() {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { pending, run } = useSubmitOnce();

  // `action` is called inside the press: a copy depends on it.
  function act(action: LinkAction, onDone?: () => void) {
    run(async () => {
      setError(null);
      setCopied(false);
      const problem = await action();
      if (problem !== null) {
        setError(problem);
      } else {
        onDone?.();
      }
      return "again" as const;
    });
  }

  const markCopied = () => setCopied(true);

  return { error, copied, pending, act, markCopied };
}

function LinkMessages({
  error,
  copied,
}: {
  error: string | null;
  copied: boolean;
}) {
  return (
    <>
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
    </>
  );
}

// The buttons of the card; an action without a handler has none.
function LinkButtons({
  pending,
  isCodeOpen,
  onShare,
  onCopy,
  onToggleCode,
  onReplace,
}: {
  pending: boolean;
  isCodeOpen: boolean;
  onShare?: () => void;
  onCopy: () => void;
  onToggleCode?: () => void;
  onReplace?: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {onShare && (
        <button
          type="button"
          className="btn-primary flex-1"
          disabled={pending}
          onClick={onShare}
        >
          Share invite
        </button>
      )}
      <button
        type="button"
        className={`${onShare ? "btn-secondary" : "btn-primary"} flex-1`}
        disabled={pending}
        onClick={onCopy}
      >
        Copy link
      </button>
      {onToggleCode && (
        <button
          type="button"
          className="btn-secondary flex-1"
          disabled={pending}
          onClick={onToggleCode}
        >
          {isCodeOpen ? "Hide QR code" : "Show QR code"}
        </button>
      )}
      {onReplace && (
        <button
          type="button"
          className="btn-text min-h-12"
          disabled={pending}
          onClick={onReplace}
        >
          Generate new link
        </button>
      )}
    </div>
  );
}

// The share link of a trip. Each action answers the sentence to show when it
// fails; without `onShare`, `onShowCode` or `onReplace` that action is not
// offered.
export default function ShareLinkPanel({
  url,
  onCopy,
  onShare,
  onShowCode,
  onReplace,
}: {
  url: string;
  onCopy: LinkAction;
  onShare?: LinkAction;
  onShowCode?: LinkAction;
  onReplace?: LinkAction;
}) {
  const { error, copied, pending, act, markCopied } = useLinkActions();
  const [isCodeOpen, setCodeOpen] = useState(false);

  function toggleCode(showCode: LinkAction) {
    if (isCodeOpen) setCodeOpen(false);
    else act(showCode, () => setCodeOpen(true));
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="section-title">Share link</h2>

      <p className="rounded-[0.625rem] border border-(--border) bg-(--field) px-3 py-2.5 font-mono text-sm break-all">
        {url}
      </p>

      {isCodeOpen && <QrCode text={url} />}
      <LinkMessages error={error} copied={copied} />

      <LinkButtons
        pending={pending}
        isCodeOpen={isCodeOpen}
        onShare={onShare && (() => act(onShare))}
        onCopy={() => act(onCopy, markCopied)}
        onToggleCode={onShowCode && (() => toggleCode(onShowCode))}
        onReplace={onReplace && (() => act(onReplace))}
      />
    </div>
  );
}
