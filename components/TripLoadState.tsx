"use client";

import Link from "next/link";
import type { SharedTripState } from "@/hooks/useSharedTrip";
import { TRIP_ERRORS } from "@/lib/tripErrors";

const NOT_LOADED = "This trip could not be loaded.";

// What a shared-trip screen shows when it has no trip to show.
export default function TripLoadState({
  heading,
  state,
  onRetry,
}: {
  heading: string;
  state: SharedTripState<unknown>;
  onRetry(): void;
}) {
  if (state.status === "loading" || state.status === "ready") return null;

  if (state.status === "failed") {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-semibold">{heading}</h1>
        <p role="alert">
          {state.kind === "no-reply"
            ? `${NOT_LOADED} Could not reach the server. Check your internet connection and try again.`
            : `${NOT_LOADED} The server had a problem. Try again.`}
        </p>
        <button
          type="button"
          className="btn-secondary self-start"
          onClick={onRetry}
        >
          Retry
        </button>
      </div>
    );
  }

  const code = state.reason === "removed" ? "not-a-member" : "trip-gone";

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{heading}</h1>
      <p role="alert">{TRIP_ERRORS[code].message}</p>
      <Link href="/" className="link self-start">
        Back to home
      </Link>
    </div>
  );
}
