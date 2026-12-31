import type { Trip, SharedTripSummary } from "@/lib/types";
import { getCurrencyForCountry, isSupportedCountry } from "@/lib/countries";
import {
  decimalText,
  isWholeUnitCurrency,
  readDecimal,
  toUnits,
  writingProblem,
} from "@/lib/money";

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

const MAX_BUDGET = 1_000_000_000_000;

// A budget as it is stored; null and undefined both mean none.
export type StoredBudget = { currency: string; budget?: number | null };

// Why a budget cannot be saved, or null. One already stored may stay.
export function budgetProblem(
  budget: number,
  currency: string,
  stored?: StoredBudget
): string | null {
  if (budget === stored?.budget && currency === stored.currency) return null;
  if (!(budget > 0)) return "Enter a budget greater than 0.";
  if (budget > MAX_BUDGET) {
    return `Enter a budget of ${MAX_BUDGET.toLocaleString("en-US")} or less.`;
  }
  return toUnits(budget, currency) === 0
    ? `Enter a budget of at least ${isWholeUnitCurrency(currency) ? 1 : 0.01}.`
    : null;
}

// `stored` is the trip being edited, if there is one.
export function validateTripForm(
  values: TripFormValues,
  stored?: StoredBudget
): TripValidationResult {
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
    const problem =
      writingProblem(trimmedBudget) ??
      budgetProblem(
        readDecimal(trimmedBudget),
        getCurrencyForCountry(values.destinationCountry) ?? "",
        stored
      );
    if (problem !== null) errors.budget = problem;
  }

  return { errors };
}

export function getTripFormValues(trip: Trip): TripFormValues {
  return {
    destinationCountry: trip.destinationCountry,
    startDate: trip.startDate,
    endDate: trip.endDate,
    budget: trip.budget !== undefined ? decimalText(trip.budget) : "",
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
    ...(budget !== "" ? { budget: readDecimal(budget) } : {}),
  };
}

// What this device stores of a shared trip: never the budget.
export function summaryOf(trip: SharedTripSummary): SharedTripSummary {
  const { id, destinationCountry, currency, startDate, endDate } = trip;
  return { id, destinationCountry, currency, startDate, endDate };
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
