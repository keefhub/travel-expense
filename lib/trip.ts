import type { Trip, Expense, ExchangeRate, SharedTripLink } from "@/lib/types";
import { SAVE_ERROR_MESSAGE, type SaveResult } from "@/lib/storage";
import type { TripResult } from "@/lib/tripApi";
import { getCurrencyForCountry, isSupportedCountry } from "@/lib/countries";

export interface TripFormValues {
  destinationCountry: string;
  startDate: string;
  endDate: string;
  budget: string;
}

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
  const currency = deps.getCurrencyForCountry(values.destinationCountry);
  const trimmedBudget = values.budget.trim();

  const trip: Trip = {
    destinationCountry: values.destinationCountry,
    currency: currency ?? "",
    startDate: values.startDate,
    endDate: values.endDate,
    ...(trimmedBudget !== "" ? { budget: Number(trimmedBudget) } : {}),
  };

  const result = deps.saveTrip(trip);
  if (!result.ok) {
    return { status: "storage-error", error: result.error };
  }

  return { status: "saved", trip };
}

export const TRIP_ALREADY_SET_UP_MESSAGE =
  "A trip was already set up in another tab. Reload the page to see it.";

export type SubmitTripSetupResult = SubmitTripResult | { status: "trip-exists" };

// First-run setup never replaces a trip: one saved while the form was open would
// keep its rates and expenses beside the new currency.
export function submitTripSetup(
  values: TripFormValues,
  deps: {
    getSavedTrip: () => Trip | null;
    getCurrencyForCountry: (country: string) => string | null;
    saveTrip: (trip: Trip) => SaveResult;
  }
): SubmitTripSetupResult {
  const { errors } = validateTripForm(values);
  if (Object.keys(errors).length > 0) {
    return { status: "invalid", errors };
  }
  if (deps.getSavedTrip()) {
    return { status: "trip-exists" };
  }
  return buildAndSaveTrip(values, deps);
}

export type CurrencyChange = { from: string; to: string };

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
  if (from !== to) {
    if (confirmed?.from !== from || confirmed.to !== to) {
      return { status: "needs-currency-confirmation", from, to };
    }

    const clearedRates = deps.saveExchangeRates([]);
    if (!clearedRates.ok) {
      return { status: "storage-error", error: clearedRates.error };
    }
  }

  return buildAndSaveTrip(values, deps);
}

export const SHARED_TRIP_NOT_DELETED_MESSAGE =
  "The shared trip could not be deleted, so nothing was changed. Check your connection and try again.";

export type SubmitNewTripResult =
  | SubmitTripResult
  | { status: "needs-confirmation"; sharedTripId: string | null }
  | { status: "delete-failed" };

// `toldTripId` is the shared trip the warning on screen was about, or null for
// the solo warning. Nothing on the device changes until the server has confirmed
// that the shared trip is gone.
export async function submitNewTrip(
  values: TripFormValues,
  toldTripId: string | null,
  deps: {
    getCurrencyForCountry: (country: string) => string | null;
    saveTrip: (trip: Trip) => SaveResult;
    saveExpenses: (expenses: Expense[]) => SaveResult;
    saveExchangeRates: (rates: ExchangeRate[]) => SaveResult;
    getSharedTripLink: () => SharedTripLink | null;
    clearSharedTripLink: () => SaveResult;
    deleteSharedTrip: (link: SharedTripLink) => Promise<TripResult<null>>;
    isStorageAvailable: () => boolean;
  }
): Promise<SubmitNewTripResult> {
  const { errors } = validateTripForm(values);
  if (Object.keys(errors).length > 0) {
    return { status: "invalid", errors };
  }

  // Broken storage reads as "no link", so it has to be ruled out first.
  if (!deps.isStorageAvailable()) {
    return { status: "storage-error", error: SAVE_ERROR_MESSAGE };
  }

  const link = deps.getSharedTripLink();
  const linkTripId = link?.tripId ?? null;
  if (linkTripId !== toldTripId) {
    return { status: "needs-confirmation", sharedTripId: linkTripId };
  }

  if (link) {
    const deleted = await deps.deleteSharedTrip(link);
    if (!deleted.ok && deleted.failure.kind !== "trip-gone") {
      return { status: "delete-failed" };
    }

    const current = deps.getSharedTripLink();
    if (current && current.tripId !== toldTripId) {
      return { status: "needs-confirmation", sharedTripId: current.tripId };
    }
  }

  const clearedLink = deps.clearSharedTripLink();
  if (!clearedLink.ok) {
    return { status: "storage-error", error: clearedLink.error };
  }

  const clearedExpenses = deps.saveExpenses([]);
  if (!clearedExpenses.ok) {
    return { status: "storage-error", error: clearedExpenses.error };
  }

  const clearedRates = deps.saveExchangeRates([]);
  if (!clearedRates.ok) {
    return { status: "storage-error", error: clearedRates.error };
  }

  return buildAndSaveTrip(values, deps);
}
