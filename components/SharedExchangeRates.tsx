"use client";

import { useState } from "react";
import RateEditor, { type RateSaveOutcome } from "@/components/RateEditor";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { validateExchangeRateInput } from "@/lib/currency";
import type { TripViewer } from "@/lib/membership";
import { fetchTripRates, saveTripRate } from "@/lib/sharedRates";
import type { TripResult } from "@/lib/tripApi";
import { TRIP_ERRORS } from "@/lib/tripErrors";
import type { TripRates } from "@/lib/types";

const NOT_SAVED = "The rate could not be saved.";

function loadRates(viewer: TripViewer): Promise<TripResult<TripRates>> {
  return fetchTripRates(viewer.tripId, viewer.auth);
}

// The screen where any member of a shared trip reads and sets its rates.
export default function SharedExchangeRates({ token }: { token: string }) {
  const { state, reload, reloadStale, isStale, setData, reportFailure } =
    useSharedTrip(token, loadRates);
  // Kept here: it has to outlast the card that restarts on the fresh trip.
  const [changedNotice, setChangedNotice] = useState<string | null>(null);

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Exchange rates" state={state} onRetry={reload} />
    );
  }

  const { viewer } = state;
  const { tripCurrency, rates } = state.data;
  const rateOf = (currency: string) =>
    rates.find((r) => r.currency === currency);

  async function save(
    currency: string,
    rateInput: string,
    confirmed: boolean
  ): Promise<RateSaveOutcome> {
    setChangedNotice(null);
    const { error } = validateExchangeRateInput(
      currency,
      rateInput,
      tripCurrency
    );
    if (error !== undefined) return { status: "refused", message: error };

    const result = await saveTripRate(viewer.tripId, viewer.auth, {
      currency,
      rate: Number(rateInput.trim()),
      tripCurrency,
      confirmed,
    });
    if (result.ok) {
      setData({
        tripCurrency: result.data.tripCurrency,
        rates: result.data.rates,
      });
      return { status: "saved" };
    }

    const { failure } = result;
    if (reportFailure(failure)) return { status: "refused", message: null };
    if (failure.kind === "rate-needs-confirmation") {
      return { status: "needs-confirmation" };
    }
    if (failure.kind === "trip-currency-changed") {
      setChangedNotice(TRIP_ERRORS[failure.kind].message);
      reloadStale();
      return { status: "refused", message: null };
    }
    return { status: "refused", message: `${NOT_SAVED} ${failure.message}` };
  }

  return (
    <div className="page">
      <h1 className="page-title">Exchange rates</h1>
      {changedNotice && (
        <p role="alert" className="notice notice-danger">
          {changedNotice}
        </p>
      )}
      <RateEditor
        key={tripCurrency}
        currencies={rates.map((r) => r.currency)}
        tripCurrency={tripCurrency}
        savedRate={(currency) => rateOf(currency)?.rate ?? null}
        hint={(currency) => {
          const name = rateOf(currency)?.setByName;
          return name === undefined ? null : `Set by ${name}.`;
        }}
        save={save}
        disabled={isStale}
      />
    </div>
  );
}
