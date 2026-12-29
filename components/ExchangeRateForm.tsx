"use client";

import { useState, type FormEvent } from "react";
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
import Field from "@/components/Field";

const CURRENCY_CHANGED_MESSAGE =
  "The trip currency has changed, so this rate was not saved. Reload the page to enter a rate for the new currency.";

function RateInput({
  currency,
  tripCurrency,
}: {
  currency: string;
  tripCurrency: string;
}) {
  const [rateInput, setRateInput] = useState(() => {
    const existing = getExchangeRates().find((r) => r.currency === currency);
    return existing ? String(existing.rate) : "";
  });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const result = submitExchangeRate(currency, rateInput, tripCurrency, {
      // Broken storage reads as "no trip", so let the save report it instead.
      getSavedTripCurrency: () =>
        isStorageAvailable() ? (getTrip()?.currency ?? null) : tripCurrency,
      getExchangeRates,
      saveExchangeRates,
    });
    setSaved(result.status === "saved");
    switch (result.status) {
      case "invalid":
      case "storage-error":
        setError(result.error);
        break;
      case "currency-changed":
        setError(CURRENCY_CHANGED_MESSAGE);
        break;
      case "saved":
        setError(null);
        break;
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field id="rateValue" label={`Rate (1 ${currency} = ? ${tripCurrency})`} error={error}>
        {(control) => (
          <input
            {...control}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={rateInput}
            onChange={(e) => setRateInput(e.target.value)}
            className="font-mono"
          />
        )}
      </Field>

      {saved && (
        <p role="status" className="notice notice-success">
          Exchange rate saved.
        </p>
      )}

      <button type="submit" className="btn-secondary">
        Save exchange rate
      </button>
    </form>
  );
}

export default function ExchangeRateForm({ trip }: { trip: Trip }) {
  const currencyOptions = getCurrenciesNeedingRates(
    getExpenses(),
    trip.currency,
  );
  const [currency, setCurrency] = useState(currencyOptions[0] ?? "");

  if (currencyOptions.length === 0) {
    return (
      <div className="card flex flex-col gap-2">
        <h2 className="section-title">Exchange rate</h2>
        <p className="text-sm text-(--muted)">No other currencies recorded yet.</p>
      </div>
    );
  }

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="section-title">Exchange rate</h2>

      <Field id="rateCurrency" label="Currency">
        {(control) => (
          <select {...control} value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencyOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </Field>

      <RateInput
        key={currency}
        currency={currency}
        tripCurrency={trip.currency}
      />
    </div>
  );
}
