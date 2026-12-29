// The confirmed refusals of the trip routes. A device may forget a trip only on
// a reply carrying one of these codes with that code's status.

export type TripErrorCode = "trip-gone" | "not-a-member" | "link-invalid";

export const TRIP_ERRORS: Record<
  TripErrorCode,
  {
    status: number;
    error: string;
    message: string;
    leaves: "removed" | "deleted" | null;
  }
> = {
  "trip-gone": {
    status: 404,
    error: "Trip not found.",
    message: "This trip is no longer available.",
    leaves: "deleted",
  },
  "not-a-member": {
    status: 403,
    error: "Not authorized.",
    message: "You have been removed from this trip.",
    leaves: "removed",
  },
  "link-invalid": {
    status: 404,
    error: "This link isn't valid.",
    message: "This link isn't valid or the trip is no longer available.",
    leaves: null,
  },
};

export function refuse(code: TripErrorCode): Response {
  const { error, status } = TRIP_ERRORS[code];
  return Response.json({ error, code }, { status });
}
