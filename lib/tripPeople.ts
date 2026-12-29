// Server only: who is on a trip, and what each of them is called.
import type { Prisma } from "@prisma/client";
import { UNNAMED_CREATOR } from "@/lib/names";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import type { ParticipantSummary } from "@/lib/types";

const FORMER_MEMBER = "Former member";

// In payers, shares and settlements a null id means the creator. The creator's
// record only holds a name, so its own id stands for nobody.
export async function loadTripPeople(
  client: Prisma.TransactionClient,
  tripId: string
) {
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

  return {
    creatorName,
    participants,
    isCurrent: (id: string | null): boolean =>
      id === null || currentNames.has(id),
    nameOf,
    // Who did something, where null means that nobody is recorded.
    actorName: (actor: string | null): string | null =>
      actor === null ? null : nameOf(actor),
  };
}

export type TripPeople = Awaited<ReturnType<typeof loadTripPeople>>;

/** A stored expense row, with the payer and each share under their current name. */
export function withCurrentNames<
  T extends {
    payerParticipantIdSnapshot: string | null;
    payerName: string;
    shares: { participantIdSnapshot: string | null; name: string }[];
  },
>(people: TripPeople, expense: T): T {
  return {
    ...expense,
    payerName: people.nameOf(
      expense.payerParticipantIdSnapshot,
      expense.payerName
    ),
    shares: expense.shares.map((share) => ({
      ...share,
      name: people.nameOf(share.participantIdSnapshot, share.name),
    })),
  };
}
