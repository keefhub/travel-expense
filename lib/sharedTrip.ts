import type { Trip, SharedTripLink } from "@/lib/types";
import { getCurrencyForCountry } from "@/lib/countries";
import {
  SAVE_ERROR_MESSAGE,
  getSharedTripLink,
  getTrip,
  isStorageAvailable,
  saveSharedTripLink,
} from "@/lib/storage";
import {
  addCreatedTrip,
  creatorAccesses,
  updateCreatorAccess,
} from "@/lib/deviceTrips";
import {
  validateTripForm,
  type TripFormValues,
  type TripValidationResult,
} from "@/lib/trip";
import { UNREACHABLE_MESSAGE, tripRequest } from "@/lib/tripApi";

export type ShareLinkResult =
  | { ok: true; link: SharedTripLink }
  | { ok: false; error: string };

export function buildShareUrl(shareToken: string): string {
  return `${window.location.origin}/join/${shareToken}`;
}

function storeLink(link: SharedTripLink): ShareLinkResult {
  const saveResult = saveSharedTripLink(link);
  if (!saveResult.ok) {
    return { ok: false, error: saveResult.error };
  }
  return { ok: true, link };
}

// No time limit: giving up invites a duplicate.
function postTrip(trip: Trip) {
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
    },
  });
}

export const TRIP_NOT_CREATED_MESSAGE =
  "The trip could not be created. Try again.";

export const TRIP_NOT_SAVED_MESSAGE =
  "The trip could not be saved on this device. Local storage may be full or unavailable.";

export type CreateSharedTripResult =
  | { status: "invalid"; errors: TripValidationResult["errors"] }
  | { status: "storage-error"; error: string }
  | { status: "failed"; error: string }
  | { status: "saved"; access: SharedTripLink };

// Adds to the trips this device holds and removes nothing.
export async function createSharedTrip(
  values: TripFormValues
): Promise<CreateSharedTripResult> {
  const { errors } = validateTripForm(values);
  if (Object.keys(errors).length > 0) return { status: "invalid", errors };

  // A trip whose creator token cannot be kept is not worth creating.
  if (!isStorageAvailable()) {
    return { status: "storage-error", error: TRIP_NOT_SAVED_MESSAGE };
  }

  const budget = values.budget.trim();
  const trip: Trip = {
    destinationCountry: values.destinationCountry,
    currency: getCurrencyForCountry(values.destinationCountry) ?? "",
    startDate: values.startDate,
    endDate: values.endDate,
    ...(budget !== "" ? { budget: Number(budget) } : {}),
  };

  const result = await postTrip(trip);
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
  // The summary only: the budget is read from the server.
  const saveResult = addCreatedTrip({
    ...access,
    trip: {
      id: access.tripId,
      destinationCountry: trip.destinationCountry,
      currency: trip.currency,
      startDate: trip.startDate,
      endDate: trip.endDate,
    },
  });
  if (!saveResult.ok) {
    return { status: "storage-error", error: TRIP_NOT_SAVED_MESSAGE };
  }

  return { status: "saved", access };
}

// A stored link holds a creator token, so it is never replaced by a new trip.
export async function generateShareLink(trip: Trip): Promise<ShareLinkResult> {
  const existing = getSharedTripLink();
  if (existing) return { ok: true, link: existing };

  // Another tab may have edited the trip since the caller read it.
  const posted = getTrip() ?? trip;

  const result = await postTrip(posted);

  // Another tab may have stored a link while this request was waiting.
  const stored = getSharedTripLink();
  if (stored) return { ok: true, link: stored };

  if (!result.ok) {
    return { ok: false, error: UNREACHABLE_MESSAGE };
  }

  // Broken storage would read as "no trip".
  if (!isStorageAvailable()) return { ok: false, error: SAVE_ERROR_MESSAGE };

  // The trip may have been replaced or removed too: the new link is not its link.
  const current = getTrip();
  if (
    !current ||
    current.destinationCountry !== posted.destinationCountry ||
    current.startDate !== posted.startDate ||
    current.endDate !== posted.endDate
  ) {
    return { ok: false, error: UNREACHABLE_MESSAGE };
  }

  return storeLink({
    tripId: result.data.id,
    shareToken: result.data.shareToken,
    creatorToken: result.data.creatorToken,
  });
}

export async function regenerateShareLink(
  link: SharedTripLink
): Promise<ShareLinkResult> {
  const result = await tripRequest<{ shareToken: string }>(
    `/api/trips/${link.tripId}/regenerate`,
    { method: "POST", auth: { role: "creator", token: link.creatorToken } }
  );

  if (!result.ok) {
    return { ok: false, error: UNREACHABLE_MESSAGE };
  }

  // Broken storage would read as "no link".
  if (!isStorageAvailable()) return { ok: false, error: SAVE_ERROR_MESSAGE };

  const { shareToken } = result.data;

  // The access may have been cleared or replaced while this request was waiting.
  const held = creatorAccesses().find((access) => access.tripId === link.tripId);
  if (held === undefined) {
    const stored = getSharedTripLink();
    return stored
      ? { ok: true, link: stored }
      : { ok: false, error: UNREACHABLE_MESSAGE };
  }

  const saveResult = updateCreatorAccess(link.tripId, { shareToken });
  if (!saveResult.ok) return { ok: false, error: saveResult.error };
  return {
    ok: true,
    link: { tripId: held.tripId, creatorToken: held.creatorToken, shareToken },
  };
}
