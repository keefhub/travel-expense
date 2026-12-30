// Server only: decides who may read or change a shared trip.
import type { Prisma, Trip } from "@prisma/client";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { refuse } from "@/lib/tripErrors";
import { isOwner, ownerFieldOf } from "@/lib/tripOwner";
import { loadTripPeople } from "@/lib/tripPeople";
import type { SharedTripDetails, SharedTripSummary } from "@/lib/types";

export type TripMember =
  | { role: "creator" }
  | { role: "participant"; participantId: string };

export type TripAccess =
  | { ok: true; trip: Trip; member: TripMember }
  | { ok: false; response: Response };

/** How a member is recorded as having done something. */
export function actorOf(member: TripMember): string {
  return member.role === "creator" ? TRIP_CREATOR_ID : member.participantId;
}

export async function requireTripMember(
  client: Prisma.TransactionClient,
  request: Request,
  tripId: string
): Promise<TripAccess> {
  const trip = await client.trip.findUnique({ where: { id: tripId } });

  if (!trip) {
    return { ok: false, response: refuse("trip-gone") };
  }

  const creatorToken = request.headers.get("x-creator-token");

  if (creatorToken !== null && creatorToken === trip.creatorToken) {
    if (trip.founderLeft) {
      return { ok: false, response: refuse("creator-left") };
    }
    return { ok: true, trip, member: { role: "creator" } };
  }

  const participantToken = request.headers.get("x-participant-token");

  if (participantToken !== null) {
    const participant = await client.participant.findFirst({
      where: { tripId, participantToken },
    });

    if (participant) {
      return {
        ok: true,
        trip,
        member: { role: "participant", participantId: participant.id },
      };
    }
  }

  return { ok: false, response: refuse("not-a-member") };
}

export async function requireTripOwner(
  client: Prisma.TransactionClient,
  request: Request,
  tripId: string
): Promise<TripAccess> {
  const access = await requireTripMember(client, request, tripId);

  if (access.ok && !isOwner(actorOf(access.member), access.trip)) {
    return { ok: false, response: refuse("owner-only") };
  }

  return access;
}

export function toTripSummary(trip: Trip): SharedTripSummary {
  return {
    id: trip.id,
    destinationCountry: trip.destinationCountry,
    currency: trip.currency,
    startDate: trip.startDate.toISOString().slice(0, 10),
    endDate: trip.endDate.toISOString().slice(0, 10),
  };
}

// For members only: a link holder who has not joined gets the summary.
export async function toTripDetails(
  client: Prisma.TransactionClient,
  trip: Trip
): Promise<SharedTripDetails> {
  const people = await loadTripPeople(client, trip);
  const editedByName = people.actorName(trip.editedBy);
  return {
    ...toTripSummary(trip),
    ...(trip.budget !== null ? { budget: trip.budget } : {}),
    ...(editedByName !== null ? { editedByName } : {}),
    ...ownerFieldOf(trip),
  };
}
