"use client";

import { useState } from "react";
import RateEditor, { type RateSaveOutcome } from "@/components/RateEditor";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { validateExchangeRateInput } from "@/lib/currency";
import type { TripViewer } from "@/lib/membership";
import { decimalText, readDecimal } from "@/lib/money";
import { fetchTripRates, saveTripRate } from "@/lib/sharedRates";
import type { TripFailure, TripResult } from "@/lib/tripApi";
import { TRIP_ERRORS } from "@/lib/tripErrors";
import type { TripRates } from "@/lib/types";

const NOT_SAVED = "The rate could not be saved.";

function loadRates(viewer: TripViewer): Promise<TripResult<TripRates>> {
  return fetchTripRates(viewer.tripId, viewer.auth);
}

// What a save needs from the screen showing it.
type RatesScreen = {
  setData: (rates: TripRates) => void;
  shownRate: (currency: string) => number | null;
  reportFailure: (failure: TripFailure) => boolean;
  reloadStale: () => void;
  showChanged: (notice: string | null) => void;
};

// Reads the rates again, keeping what was typed, and says what is saved now.
async function showNewerRate(
  viewer: TripViewer,
  currency: string,
  fallback: string,
  screen: RatesScreen
): Promise<string> {
  const fresh = await fetchTripRates(viewer.tripId, viewer.auth);
  if (!fresh.ok) return fallback;
  screen.setData(fresh.data);
  const { tripCurrency, rates } = fresh.data;
  const rate = rates.find((r) => r.currency === currency)?.rate;
  return rate === undefined || rate === null
    ? fallback
    : `This rate has changed to 1 ${currency} = ${decimalText(rate)} ${tripCurrency}. Nothing was saved.`;
}

async function saveSharedRate(
  viewer: TripViewer,
  tripCurrency: string,
  entry: { currency: string; rateInput: string; confirmed: boolean },
  screen: RatesScreen
): Promise<RateSaveOutcome> {
  const { currency, rateInput, confirmed } = entry;
  screen.showChanged(null);
  const { error } = validateExchangeRateInput(currency, rateInput, tripCurrency);
  if (error !== undefined) return { status: "refused", message: error };

  const result = await saveTripRate(viewer.tripId, viewer.auth, {
    currency,
    rate: readDecimal(rateInput),
    tripCurrency,
    previousRate: screen.shownRate(currency),
    confirmed,
  });
  if (result.ok) {
    screen.setData({
      tripCurrency: result.data.tripCurrency,
      rates: result.data.rates,
    });
    return { status: "saved" };
  }

  const { failure } = result;
  if (screen.reportFailure(failure)) return { status: "refused", message: null };
  if (failure.kind === "rate-needs-confirmation") {
    return { status: "needs-confirmation" };
  }
  if (failure.kind === "rate-changed") {
    return {
      status: "refused",
      message: await showNewerRate(viewer, currency, failure.message, screen),
    };
  }
  if (failure.kind === "trip-currency-changed") {
    screen.showChanged(TRIP_ERRORS[failure.kind].message);
    screen.reloadStale();
    return { status: "refused", message: null };
  }
  return { status: "refused", message: `${NOT_SAVED} ${failure.message}` };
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
        save={(currency, rateInput, confirmed) =>
          saveSharedRate(
            viewer,
            tripCurrency,
            { currency, rateInput, confirmed },
            {
              setData,
              shownRate: (of) => rateOf(of)?.rate ?? null,
              reportFailure,
              reloadStale,
              showChanged: setChangedNotice,
            }
          )
        }
        disabled={isStale}
      />
    </div>
  );
}
