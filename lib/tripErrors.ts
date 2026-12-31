// The confirmed refusals of the trip routes. A device may forget a trip only on
// a reply carrying one of these codes with that code's status.

import { EXPENSE_LIMIT_MESSAGE } from "./expenses";

export type TripErrorCode =
  | "trip-gone"
  | "not-a-member"
  | "link-invalid"
  | "balance-changed"
  | "members-changed"
  | "expense-amount-too-large"
  | "trip-currency-fixed"
  | "trip-currency-changed"
  | "rate-needs-confirmation"
  | "rate-changed"
  | "expense-not-found"
  | "expense-deleted"
  | "expense-changed"
  | "expense-already-saved"
  | "not-your-settlement"
  | "owner-only"
  | "owner-stays"
  | "new-owner-left"
  | "creator-left"
  | "category-exists"
  | "category-in-use"
  | "category-changed"
  | "expense-category-changed";

export type TripFailureKind = "no-reply" | "server-error" | TripErrorCode;

// How a confirmed refusal says this device is out of the trip.
export type TripExit = "removed" | "deleted";

export const TRIP_ERRORS: Record<
  TripErrorCode,
  {
    status: number;
    error: string;
    message: string;
    leaves: TripExit | null;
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
  "balance-changed": {
    status: 409,
    error: "This balance has changed. Nothing was recorded.",
    message: "This balance has changed. Nothing was recorded.",
    leaves: null,
  },
  "members-changed": {
    status: 409,
    error:
      "The people on this trip have changed. Nothing was saved. Check the split and save again.",
    message:
      "The people on this trip have changed. Nothing was saved. Check the split and save again.",
    leaves: null,
  },
  "expense-amount-too-large": {
    status: 400,
    error: EXPENSE_LIMIT_MESSAGE,
    message: EXPENSE_LIMIT_MESSAGE,
    leaves: null,
  },
  "trip-currency-fixed": {
    status: 409,
    error: "The trip currency cannot change once an expense exists.",
    message: "The trip currency cannot change once an expense exists.",
    leaves: null,
  },
  "trip-currency-changed": {
    status: 409,
    error: "The trip currency has changed. Nothing was saved.",
    message: "The trip currency has changed. Nothing was saved.",
    leaves: null,
  },
  "rate-needs-confirmation": {
    status: 409,
    error:
      "A payment has been settled on this trip. Confirm the new rate to save it.",
    message:
      "A payment has been settled on this trip. Confirm the new rate to save it.",
    leaves: null,
  },
  "rate-changed": {
    status: 409,
    error: "This rate has changed. Nothing was saved.",
    message: "This rate has changed. Nothing was saved.",
    leaves: null,
  },
  "expense-not-found": {
    status: 404,
    error: "Expense not found.",
    message: "Expense not found.",
    leaves: null,
  },
  "expense-deleted": {
    status: 404,
    error: "This expense has been deleted.",
    message: "This expense has been deleted.",
    leaves: null,
  },
  "expense-changed": {
    status: 409,
    error: "This expense has changed. Nothing was saved.",
    message: "This expense has changed. Nothing was saved.",
    leaves: null,
  },
  "expense-already-saved": {
    status: 409,
    error:
      "This expense was already saved, so your changes were not. Check it under Expenses.",
    message:
      "This expense was already saved, so your changes were not. Check it under Expenses.",
    leaves: null,
  },
  "not-your-settlement": {
    status: 403,
    error: "Only the two people involved or the trip owner can do this.",
    message: "Only the two people involved or the trip owner can do this.",
    leaves: null,
  },
  "owner-only": {
    status: 403,
    error: "Only the trip owner can do this.",
    message: "Only the trip owner can do this.",
    leaves: null,
  },
  "owner-stays": {
    status: 409,
    error: "The trip owner cannot leave. Make someone else the owner first.",
    message: "The trip owner cannot leave. Make someone else the owner first.",
    leaves: null,
  },
  "new-owner-left": {
    status: 409,
    error: "The people on this trip have changed. Nothing was saved.",
    message: "The people on this trip have changed. Nothing was saved.",
    leaves: null,
  },
  "creator-left": {
    status: 403,
    error: "Not authorized.",
    message: "You have been removed from this trip.",
    leaves: "removed",
  },
  "category-exists": {
    status: 409,
    error: "This category already exists.",
    message: "This category already exists.",
    leaves: null,
  },
  "category-in-use": {
    status: 409,
    error: "Past expenses already use this name.",
    message: "Past expenses already use this name.",
    leaves: null,
  },
  "category-changed": {
    status: 409,
    error: "The categories have changed. Nothing was saved.",
    message: "The categories have changed. Nothing was saved.",
    leaves: null,
  },
  "expense-category-changed": {
    status: 409,
    error:
      "The categories have changed. Nothing was saved. Choose a category and save again.",
    message:
      "The categories have changed. Nothing was saved. Choose a category and save again.",
    leaves: null,
  },
};

// Whether the request may or may not have reached the server's data.
export function isUnconfirmed(failure: { kind: TripFailureKind }): boolean {
  return failure.kind === "no-reply" || failure.kind === "server-error";
}

// How a failed request says this device is out of the trip, or null when it says
// nothing about that. Takes any failure kind, including no reply at all.
export function leavesTrip(failure: {
  kind: TripFailureKind;
}): TripExit | null {
  if (isUnconfirmed(failure)) return null;
  // Every other kind is a refusal code.
  return TRIP_ERRORS[failure.kind as TripErrorCode].leaves;
}

export function leftMessage(reason: TripExit): string {
  const code = reason === "removed" ? "not-a-member" : "trip-gone";
  return TRIP_ERRORS[code].message;
}

export function refuse(code: TripErrorCode): Response {
  const { error, status } = TRIP_ERRORS[code];
  return Response.json({ error, code }, { status });
}
