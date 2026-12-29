"use client";

import type { Trip } from "@/lib/types";
import {
  getExpenses,
  getExchangeRates,
  getTrip,
  isStorageAvailable,
  saveExchangeRates,
} from "@/lib/storage";
import {
  submitExchangeRate,
  getCurrenciesNeedingRates,
} from "@/lib/currency";
import RateEditor, { type RateSaveOutcome } from "@/components/RateEditor";

const CURRENCY_CHANGED_MESSAGE =
  "The trip currency has changed, so this rate was not saved. Reload the page to enter a rate for the new currency.";

// The rate card of a solo trip, over this device's storage.
export default function ExchangeRateForm({ trip }: { trip: Trip }) {
  function save(currency: string, rateInput: string): RateSaveOutcome {
    const result = submitExchangeRate(currency, rateInput, trip.currency, {
      // Broken storage reads as "no trip", so let the save report it instead.
      getSavedTripCurrency: () =>
        isStorageAvailable() ? (getTrip()?.currency ?? null) : trip.currency,
      getExchangeRates,
      saveExchangeRates,
    });
    switch (result.status) {
      case "invalid":
      case "storage-error":
        return { status: "refused", message: result.error };
      case "currency-changed":
        return { status: "refused", message: CURRENCY_CHANGED_MESSAGE };
      case "saved":
        return { status: "saved" };
    }
  }

  return (
    <RateEditor
      currencies={getCurrenciesNeedingRates(getExpenses(), trip.currency)}
      tripCurrency={trip.currency}
      savedRate={(currency) =>
        getExchangeRates().find((r) => r.currency === currency)?.rate ?? null
      }
      save={save}
    />
  );
}
