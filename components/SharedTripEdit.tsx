"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TripEditForm, { type TripEditOutcome } from "@/components/TripEditForm";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip, type SharedTripState } from "@/hooks/useSharedTrip";
import { loadTrip } from "@/lib/membership";
import { saveTripDetails } from "@/lib/sharedTrip";
import type { CurrencyChange, TripFormValues } from "@/lib/trip";
import type { TripFailure } from "@/lib/tripApi";
import { TRIP_ERRORS } from "@/lib/tripErrors";
import { isOwner } from "@/lib/tripOwner";
import type { SharedTripDetails } from "@/lib/types";

const NOT_SAVED = "The trip details could not be saved.";

// Whether this device owns the trip, or null until it has loaded. Anyone else is
// sent home. Judged once, on the first trip loaded: a failed save reads the trip
// again and must not move the person off the screen.
function useJudgedOwner(
  token: string,
  state: SharedTripState<SharedTripDetails>
): boolean | null {
  const router = useRouter();
  const [judged, setJudged] = useState<{ token: string; owns: boolean } | null>(
    null
  );
  if (state.status === "ready" && judged?.token !== token) {
    setJudged({ token, owns: isOwner(state.viewer.optionId, state.data) });
  }
  const owns = judged?.token === token ? judged.owns : null;
  useEffect(() => {
    if (owns === false) router.replace("/");
  }, [owns, router]);
  return owns;
}

// What the form does about a save the server did not take.
function refusedSave(
  failure: TripFailure,
  screen: {
    reportFailure: (failure: TripFailure) => boolean;
    showChanged: (notice: string) => void;
    reloadStale: () => void;
  }
): TripEditOutcome {
  const closed = { status: "refused", keepConfirmation: false } as const;
  if (screen.reportFailure(failure)) return { ...closed, error: null };
  if (failure.kind === "trip-currency-changed") {
    screen.showChanged(TRIP_ERRORS[failure.kind].message);
    screen.reloadStale();
    return { ...closed, error: null };
  }
  if (failure.kind === "trip-currency-fixed") {
    return { ...closed, error: failure.message, keepCurrency: true };
  }
  return {
    status: "refused",
    error: `${NOT_SAVED} ${failure.message}`,
    keepConfirmation: true,
  };
}

// The owner's screen for a shared trip's destination, dates and budget.
export default function SharedTripEdit({ token }: { token: string }) {
  const { state, reload, reloadStale, isStale, reportFailure } = useSharedTrip(
    token,
    loadTrip
  );
  const owns = useJudgedOwner(token, state);
  // Kept here: it has to outlast the form that restarts on the fresh trip.
  const [changedNotice, setChangedNotice] = useState<string | null>(null);

  if (state.status !== "ready" || !owns) {
    return (
      <TripLoadState
        heading="Trip settings"
        state={state.status === "ready" ? { status: "loading" } : state}
        onRetry={reload}
      />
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

    return refusedSave(result.failure, {
      reportFailure,
      showChanged: setChangedNotice,
      reloadStale,
    });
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
