"use client";

import { useState } from "react";
import TripEditForm, { type TripEditOutcome } from "@/components/TripEditForm";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { loadTrip, type TripViewer } from "@/lib/membership";
import { saveTripDetails } from "@/lib/sharedTrip";
import type { CurrencyChange, TripFormValues } from "@/lib/trip";
import { TRIP_ERRORS } from "@/lib/tripErrors";

const NOT_SAVED = "The trip details could not be saved.";

function isCreator(viewer: TripViewer): boolean {
  return viewer.role === "creator";
}

// The creator's screen for a shared trip's destination, dates and budget.
export default function SharedTripEdit({ token }: { token: string }) {
  const { state, reload, reloadStale, isStale, reportFailure } = useSharedTrip(
    token,
    loadTrip,
    isCreator
  );
  // Kept here: it has to outlast the form that restarts on the fresh trip.
  const [changedNotice, setChangedNotice] = useState<string | null>(null);

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Trip settings" state={state} onRetry={reload} />
    );
  }

  const { viewer, data: trip } = state;

  async function submit(
    values: TripFormValues,
    confirmed: CurrencyChange | null
  ): Promise<TripEditOutcome> {
    setChangedNotice(null);
    const result = await saveTripDetails(
      viewer.tripId,
      viewer.auth,
      values,
      trip.currency,
      confirmed
    );
    if (result.status !== "failed") return result;

    const { failure } = result;
    const closed = { status: "refused", keepConfirmation: false } as const;
    if (reportFailure(failure)) return { ...closed, error: null };
    if (failure.kind === "trip-currency-changed") {
      setChangedNotice(TRIP_ERRORS[failure.kind].message);
      reloadStale();
      return { ...closed, error: null };
    }
    if (failure.kind === "trip-currency-fixed") {
      return { ...closed, error: failure.message };
    }
    return {
      status: "refused",
      error: `${NOT_SAVED} ${failure.message}`,
      keepConfirmation: true,
    };
  }

  return (
    <TripEditForm
      key={trip.currency}
      trip={trip}
      submit={submit}
      savedHref={`/trips/${token}`}
      confirmationNotes={[
        "The trip's saved exchange rates will be cleared for everyone, and the old budget will not carry over.",
      ]}
      disabled={isStale}
      notice={changedNotice}
    />
  );
}
