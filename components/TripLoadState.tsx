"use client";

import Link from "next/link";
import type { SharedTripState } from "@/hooks/useSharedTrip";
import { TRIP_ERRORS, leftMessage } from "@/lib/tripErrors";
import { PageSkeleton } from "@/components/Skeleton";

const NOT_LOADED = "This trip could not be loaded.";

// What a shared-trip screen shows when it has no trip to show.
export default function TripLoadState({
  heading,
  state,
  onRetry,
  missing,
}: {
  heading: string;
  state: SharedTripState<unknown>;
  onRetry(): void;
  // Where to go from a screen whose record is not there.
  missing?: { href: string; label: string };
}) {
  if (state.status === "loading") return <PageSkeleton />;
  if (state.status === "ready") return null;

  if (state.status === "failed") {
    // An expense that is not there is not a trip that failed to load, and trying
    // again does not bring it back.
    const refusal =
      state.kind === "expense-not-found" || state.kind === "expense-deleted"
        ? TRIP_ERRORS[state.kind].message
        : null;
    return (
      <div className="page">
        <h1 className="page-title">{heading}</h1>
        <p role="alert" className="notice notice-danger">
          {refusal ??
            (state.kind === "no-reply"
              ? `${NOT_LOADED} Could not reach the server. Check your internet connection and try again.`
              : `${NOT_LOADED} The server had a problem. Try again.`)}
        </p>
        {refusal === null && (
          <button
            type="button"
            className="btn-secondary self-start"
            onClick={onRetry}
          >
            Retry
          </button>
        )}
        {refusal !== null && missing && (
          <Link href={missing.href} className="link self-start">
            {missing.label}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="page-title">{heading}</h1>
      <p role="alert" className="notice notice-danger">{leftMessage(state.reason)}</p>
      <Link href="/" className="link self-start">
        Back to home
      </Link>
    </div>
  );
}
