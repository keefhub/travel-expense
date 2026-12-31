import type { Trip, SharedTripDetails, SharedTripLink } from "@/lib/types";
import { getCurrencyForCountry } from "@/lib/countries";
import { isStorageAvailable, isTripListDamaged } from "@/lib/storage";
import { addCreatedTrip } from "@/lib/deviceTrips";
import {
  currencyChangeToConfirm,
  summaryOf,
  tripFromForm,
  validateTripForm,
  type CurrencyChange,
  type SetupValues,
  type StoredBudget,
  type TripFormValues,
  type TripValidationResult,
} from "@/lib/trip";
import { nameProblem } from "@/lib/names";
import { TRIP_ERRORS } from "@/lib/tripErrors";
import {
  REPLY_TIMEOUT_MS,
  UNREACHABLE_MESSAGE,
  tripRequest,
  type ParticipantAuth,
  type TripFailure,
  type TripResult,
} from "@/lib/tripApi";

// No time limit: giving up invites a duplicate.
function postTrip(trip: Trip, creatorName: string) {
  return tripRequest<{
    id: string;
    shareToken: string;
    creatorToken: string;
  }>("/api/trips", {
    method: "POST",
    body: {
      destinationCountry: trip.destinationCountry,
      currency: trip.currency,
      startDate: trip.startDate,
      endDate: trip.endDate,
      budget: trip.budget,
      creatorName,
    },
  });
}

export const TRIP_NOT_CREATED_MESSAGE =
  "The trip could not be created. Try again.";

export const TRIP_NOT_SAVED_MESSAGE =
  "The trip could not be saved on this device. Local storage may be full or unavailable.";

export type CreateSharedTripResult =
  | {
      status: "invalid";
      errors: TripValidationResult["errors"] & { creatorName?: string };
    }
  // The created trips on this device cannot be read, so nothing was sent.
  | { status: "damaged-list" }
  | { status: "storage-error"; error: string }
  | { status: "failed"; error: string }
  | { status: "saved"; access: SharedTripLink };

// Adds to the trips this device holds and removes nothing.
export async function createSharedTrip(
  values: SetupValues
): Promise<CreateSharedTripResult> {
  const nameError = nameProblem(values.creatorName);
  const errors = {
    ...validateTripForm(values).errors,
    ...(nameError !== null ? { creatorName: nameError } : {}),
  };
  if (Object.keys(errors).length > 0) return { status: "invalid", errors };

  // A trip whose creator token cannot be kept is not worth creating.
  if (isTripListDamaged("createdTrips")) return { status: "damaged-list" };
  if (!isStorageAvailable()) {
    return { status: "storage-error", error: TRIP_NOT_SAVED_MESSAGE };
  }

  const trip = tripFromForm(values, getCurrencyForCountry);

  const result = await postTrip(trip, values.creatorName);
  if (!result.ok) {
    return {
      status: "failed",
      error:
        result.failure.kind === "no-reply"
          ? UNREACHABLE_MESSAGE
          : TRIP_NOT_CREATED_MESSAGE,
    };
  }

  const access: SharedTripLink = {
    tripId: result.data.id,
    shareToken: result.data.shareToken,
    creatorToken: result.data.creatorToken,
  };
  const saveResult = addCreatedTrip({
    ...access,
    trip: summaryOf({ ...trip, id: access.tripId }),
  });
  if (!saveResult.ok) {
    return { status: "storage-error", error: TRIP_NOT_SAVED_MESSAGE };
  }

  return { status: "saved", access };
}

export type SaveTripDetailsResult =
  | { status: "invalid"; errors: TripValidationResult["errors"] }
  | ({ status: "needs-currency-confirmation" } & CurrencyChange)
  | { status: "failed"; failure: TripFailure }
  | { status: "saved" };

// `opened` is the trip the form was opened with: the server saves nothing if the
// trip has another currency by now.
export async function saveTripDetails(
  tripId: string,
  auth: ParticipantAuth,
  values: TripFormValues,
  opened: StoredBudget,
  confirmed: CurrencyChange | null
): Promise<SaveTripDetailsResult> {
  const { errors } = validateTripForm(values, opened);
  if (Object.keys(errors).length > 0) return { status: "invalid", errors };

  const trip = tripFromForm(values, getCurrencyForCountry);
  const unconfirmed = currencyChangeToConfirm(
    opened.currency,
    trip.currency,
    confirmed
  );
  if (unconfirmed !== null) {
    // Not asked about when it is going to be refused. A check that fails leaves
    // the refusal to the save.
    const check = await tripRequest<{ currencyFixed: boolean }>(
      `/api/trips/${tripId}?currency-fixed`,
      { auth, timeoutMs: REPLY_TIMEOUT_MS }
    );
    if (check.ok && check.data.currencyFixed) {
      const kind = "trip-currency-fixed";
      const { message } = TRIP_ERRORS[kind];
      return { status: "failed", failure: { kind, message } };
    }
    return { status: "needs-currency-confirmation", ...unconfirmed };
  }

  // Time limited: the same change sent again is safe.
  const result = await tripRequest<SharedTripDetails>(`/api/trips/${tripId}`, {
    method: "PATCH",
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
    body: {
      destinationCountry: trip.destinationCountry,
      startDate: trip.startDate,
      endDate: trip.endDate,
      budget: trip.budget,
      fromCurrency: opened.currency,
    },
  });
  if (!result.ok) return { status: "failed", failure: result.failure };
  return { status: "saved" };
}

export function deleteTrip(viewer: {
  tripId: string;
  auth: ParticipantAuth;
}): Promise<TripResult<{ ok: true }>> {
  // Time limited: sending it again is safe.
  return tripRequest<{ ok: true }>(`/api/trips/${viewer.tripId}`, {
    method: "DELETE",
    auth: viewer.auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}
