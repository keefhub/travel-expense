// What the server accepts for a new trip.
import { isSupportedCountry } from "@/lib/countries";
import { readAmount, readDate } from "@/lib/requestBody";

export interface TripInput {
  destinationCountry: string;
  startDate: Date;
  endDate: Date;
  budget?: number;
}

/** The trip a request body describes, or null when it is not one the server accepts. */
export function parseTripInput(body: Record<string, unknown>): TripInput | null {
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
  if (budget === null || budget <= 0) return null;

  return { destinationCountry, startDate, endDate, budget };
}
