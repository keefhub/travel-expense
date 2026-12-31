// What the server accepts for a new trip.
import { getCurrencyForCountry, isSupportedCountry } from "@/lib/countries";
import { readAmount, readDate } from "@/lib/requestBody";
import { budgetProblem, type StoredBudget } from "@/lib/trip";

export interface TripInput {
  destinationCountry: string;
  startDate: Date;
  endDate: Date;
  budget?: number;
}

/**
 * The trip a request body describes, or null when it is not one the server accepts.
 * `stored` is the trip it changes, if there is one.
 */
export function parseTripInput(
  body: Record<string, unknown>,
  stored?: StoredBudget
): TripInput | null {
  const { destinationCountry } = body;
  const startDate = readDate(body.startDate);
  const endDate = readDate(body.endDate);

  if (
    typeof destinationCountry !== "string" ||
    !isSupportedCountry(destinationCountry) ||
    startDate === null ||
    endDate === null ||
    endDate < startDate
  ) {
    return null;
  }

  if (body.budget === undefined) {
    return { destinationCountry, startDate, endDate };
  }

  const budget = readAmount(body.budget);
  const currency = getCurrencyForCountry(destinationCountry) ?? "";
  if (budget === null || budgetProblem(budget, currency, stored) !== null) {
    return null;
  }

  return { destinationCountry, startDate, endDate, budget };
}
