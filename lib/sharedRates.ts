// The client for a shared trip's exchange rates.
import type { TripRates } from "@/lib/types";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";

function ratesPath(tripId: string): string {
  return `/api/trips/${tripId}/exchange-rates`;
}

export function fetchTripRates(
  tripId: string,
  auth: ParticipantAuth
): Promise<TripResult<TripRates>> {
  return tripRequest<TripRates>(ratesPath(tripId), {
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

// Time limited: the same rate sent again is safe.
export function saveTripRate(
  tripId: string,
  auth: ParticipantAuth,
  body: {
    currency: string;
    rate: number;
    tripCurrency: string;
    // The rate the screen showed; null when none was saved.
    previousRate: number | null;
    confirmed: boolean;
  }
): Promise<TripResult<TripRates>> {
  return tripRequest<TripRates>(ratesPath(tripId), {
    method: "PUT",
    auth,
    body,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}
