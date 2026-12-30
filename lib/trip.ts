import type { Trip, ExchangeRate, SharedTripSummary } from "@/lib/types";
import type { SaveResult } from "@/lib/storage";
import { getCurrencyForCountry, isSupportedCountry } from "@/lib/countries";

export interface TripFormValues {
  destinationCountry: string;
  startDate: string;
  endDate: string;
  budget: string;
}

// Trip setup also asks the creator's name; the edit form does not.
export type SetupValues = TripFormValues & { creatorName: string };

export interface TripValidationResult {
  errors: Partial<Record<keyof TripFormValues, string>>;
}

export function calculateTripDurationDays(startDate: string, endDate: string): number {
  const start = new Date(startDate + "T00:00:00Z").getTime();
  const end = new Date(endDate + "T00:00:00Z").getTime();
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((end - start) / msPerDay) + 1;
}

export function validateTripForm(values: TripFormValues): TripValidationResult {
  const errors: TripValidationResult["errors"] = {};

  if (values.destinationCountry.trim() === "" || !isSupportedCountry(values.destinationCountry)) {
    errors.destinationCountry = "Select a supported destination country.";
  }

  if (values.startDate.trim() === "") {
    errors.startDate = "Enter a start date.";
  }

  if (values.endDate.trim() === "") {
    errors.endDate = "Enter an end date.";
  } else if (values.startDate.trim() !== "" && values.endDate < values.startDate) {
    errors.endDate = "End date cannot be earlier than the start date.";
  }

  const trimmedBudget = values.budget.trim();
  if (trimmedBudget !== "") {
    const parsed = Number(trimmedBudget);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.budget = "Enter a budget greater than 0.";
    }
  }

  return { errors };
}

export function getTripFormValues(trip: Trip): TripFormValues {
  return {
    destinationCountry: trip.destinationCountry,
    startDate: trip.startDate,
    endDate: trip.endDate,
    budget: trip.budget !== undefined ? String(trip.budget) : "",
  };
}

// A budget is an amount in one currency, so it does not follow the trip into
// another. The opened trip's budget returns when its currency does.
export function changeTripCountry(
  values: TripFormValues,
  country: string,
  openedTrip: Trip
): TripFormValues {
  const next = { ...values, destinationCountry: country };
  const currency = getCurrencyForCountry(country);
  if (currency === getCurrencyForCountry(values.destinationCountry)) {
    return next;
  }
  const budget = currency === openedTrip.currency ? getTripFormValues(openedTrip).budget : "";
  return { ...next, budget };
}

export function tripFromForm(
  values: TripFormValues,
  currencyOf: (country: string) => string | null
): Trip {
  const budget = values.budget.trim();
  return {
    destinationCountry: values.destinationCountry,
    currency: currencyOf(values.destinationCountry) ?? "",
    startDate: values.startDate,
    endDate: values.endDate,
    ...(budget !== "" ? { budget: Number(budget) } : {}),
  };
}

// What this device stores of a shared trip: never the budget.
export function summaryOf(trip: SharedTripSummary): SharedTripSummary {
  const { id, destinationCountry, currency, startDate, endDate } = trip;
  return { id, destinationCountry, currency, startDate, endDate };
}

export type SubmitTripResult =
  | { status: "invalid"; errors: TripValidationResult["errors"] }
  | { status: "saved"; trip: Trip }
  | { status: "storage-error"; error: string };

function buildAndSaveTrip(
  values: TripFormValues,
  deps: {
    getCurrencyForCountry: (country: string) => string | null;
    saveTrip: (trip: Trip) => SaveResult;
  }
): SubmitTripResult {
  const trip = tripFromForm(values, deps.getCurrencyForCountry);

  const result = deps.saveTrip(trip);
  if (!result.ok) {
    return { status: "storage-error", error: result.error };
  }

  return { status: "saved", trip };
}

export type CurrencyChange = { from: string; to: string };

// The change still to be agreed to before a save from one currency to another,
// or null when there is nothing to ask.
export function currencyChangeToConfirm(
  from: string,
  to: string,
  confirmed: CurrencyChange | null
): CurrencyChange | null {
  if (from === to || (confirmed?.from === from && confirmed.to === to)) {
    return null;
  }
  return { from, to };
}

export type SubmitTripEditResult =
  | SubmitTripResult
  | ({ status: "needs-currency-confirmation" } & CurrencyChange);

// `confirmed` is the pair of currencies the traveller agreed to, or null. The
// rates are cleared before the trip is written, so a half-failed save can lose
// rates but never pairs an old rate or budget with the new currency.
export function submitTripEdit(
  values: TripFormValues,
  confirmed: CurrencyChange | null,
  deps: {
    getSavedTrip: () => Trip;
    getCurrencyForCountry: (country: string) => string | null;
    saveTrip: (trip: Trip) => SaveResult;
    saveExchangeRates: (rates: ExchangeRate[]) => SaveResult;
  }
): SubmitTripEditResult {
  const { errors } = validateTripForm(values);
  if (Object.keys(errors).length > 0) {
    return { status: "invalid", errors };
  }

  const from = deps.getSavedTrip().currency;
  const to = deps.getCurrencyForCountry(values.destinationCountry) ?? "";
  const unconfirmed = currencyChangeToConfirm(from, to, confirmed);
  if (unconfirmed !== null) {
    return { status: "needs-currency-confirmation", ...unconfirmed };
  }
  if (from !== to) {
    const clearedRates = deps.saveExchangeRates([]);
    if (!clearedRates.ok) {
      return { status: "storage-error", error: clearedRates.error };
    }
  }

  return buildAndSaveTrip(values, deps);
}
