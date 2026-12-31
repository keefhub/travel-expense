// Server only: who is on a trip, and what each of them is called.
import type { Prisma, Trip } from "@prisma/client";
import { UNNAMED_CREATOR } from "@/lib/names";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { ownerFieldOf } from "@/lib/tripOwner";
import type { ParticipantSummary, TripMembers } from "@/lib/types";

const FORMER_MEMBER = "Former member";

// In payers, shares and settlements a null id means the creator. The creator's
// record only holds a name, so its own id stands for nobody.
export async function loadTripPeople(
  client: Prisma.TransactionClient,
  trip: Trip
) {
  const { id: tripId, founderLeft } = trip;
  // One after the other: `client` may be a transaction, which has one connection.
  const rows = await client.participant.findMany({
    where: { tripId },
    orderBy: { createdAt: "asc" },
  });
  const former = await client.formerMember.findMany({ where: { tripId } });

  const creatorName = rows.find((row) => row.isCreator)?.name ?? null;
  const participants: ParticipantSummary[] = rows
    .filter((row) => !row.isCreator)
    .map(({ id, name }) => ({ id, name }));
  const currentNames = new Map(participants.map((p) => [p.id, p.name]));
  const formerNames = new Map(former.map((f) => [f.participantId, f.name]));

  // `stored` is the name kept beside the id, for someone no record names.
  function nameOf(id: string | null, stored?: string): string {
    if (id === null || id === TRIP_CREATOR_ID) {
      return creatorName ?? UNNAMED_CREATOR;
    }
    return (
      currentNames.get(id) ?? formerNames.get(id) ?? (stored || FORMER_MEMBER)
    );
  }

  const isCurrent = (id: string | null): boolean =>
    id === null ? !founderLeft : currentNames.has(id);

  return {
    creatorName,
    participants,
    creatorLeft: founderLeft,
    isCurrent,
    // Whether a stored row's person is no longer on the trip.
    isDeparted: (id: string | null): boolean => !isCurrent(id),
    // Someone who was on the trip and has since left.
    isFormer: (id: string | null): boolean =>
      id === null ? founderLeft : formerNames.has(id),
    nameOf,
    // Who did something, where null means that nobody is recorded.
    actorName: (actor: string | null): string | null =>
      actor === null ? null : nameOf(actor),
  };
}

export type TripPeople = Awaited<ReturnType<typeof loadTripPeople>>;

/** Everyone on the trip, as members are told of them. */
export function toTripMembers(people: TripPeople, trip: Trip): TripMembers {
  const { participants, creatorName, creatorLeft } = people;
  return {
    participants,
    creatorName,
    ...ownerFieldOf(trip),
    ...(creatorLeft ? { creatorLeft: true as const } : {}),
  };
}

/** A stored expense row, with each payer and share under their current name. */
export function withCurrentNames<
  T extends {
    payerParticipantIdSnapshot: string | null;
    payerName: string;
    payers: { participantIdSnapshot: string | null; name: string }[];
    shares: { participantIdSnapshot: string | null; name: string }[];
  },
>(people: TripPeople, expense: T): T {
  const renamed = <R extends T["shares"][number]>(row: R): R => ({
    ...row,
    name: people.nameOf(row.participantIdSnapshot, row.name),
  });
  return {
    ...expense,
    payerName: people.nameOf(
      expense.payerParticipantIdSnapshot,
      expense.payerName
    ),
    payers: expense.payers.map(renamed),
    shares: expense.shares.map(renamed),
  };
}
