import type { Prisma, Trip } from "@prisma/client";
import { db } from "@/lib/db";
import { cleanName, NAME_REQUIRED } from "@/lib/names";
import { readBody } from "@/lib/requestBody";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { withTripLock } from "@/lib/tripLock";
import { isOwner } from "@/lib/tripOwner";

// The creator has no record until a name is first given. The trip lock keeps two
// first names from making two records.
async function saveCreatorName(
  tx: Prisma.TransactionClient,
  tripId: string,
  name: string
) {
  const { count } = await tx.participant.updateMany({
    where: { tripId, isCreator: true },
    data: { name },
  });
  if (count === 0) {
    await tx.participant.create({
      data: {
        tripId,
        name,
        isCreator: true,
        participantToken: crypto.randomUUID(),
      },
    });
  }
}

// Who a removal addresses, by actor id, or null when nobody on the trip. The
// creator's record only holds a name, so its own id addresses nobody.
async function findTarget(
  tx: Prisma.TransactionClient,
  trip: Trip,
  participantId: string
) {
  if (participantId === TRIP_CREATOR_ID) {
    return trip.founderLeft ? null : { id: TRIP_CREATOR_ID };
  }
  const row = await tx.participant.findUnique({
    where: { id: participantId },
  });
  return !row || row.tripId !== trip.id || row.isCreator ? null : row;
}

// Whether this person was on the trip and has left it.
async function hasGone(
  tx: Prisma.TransactionClient,
  trip: Trip,
  participantId: string
): Promise<boolean> {
  if (participantId === TRIP_CREATOR_ID) return trip.founderLeft;
  const former = await tx.formerMember.findFirst({
    where: { participantId, tripId: trip.id },
  });
  return former !== null;
}

// The creator's record stays, so what they are on can still name them.
async function removeCreator(tx: Prisma.TransactionClient, tripId: string) {
  await tx.trip.update({
    where: { id: tripId },
    data: { founderLeft: true },
  });
}

// Remembered in the same transaction, so what they are on can name them.
async function removeParticipant(
  tx: Prisma.TransactionClient,
  tripId: string,
  { id, name }: { id: string; name: string }
) {
  await tx.formerMember.create({
    data: { participantId: id, tripId, name },
  });
  await tx.participant.delete({ where: { id } });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; participantId: string }> }
): Promise<Response> {
  // Read before the lock is taken, judged only after the caller is.
  const body = await readBody(request);

  try {
    const { id, participantId } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;
      const { member } = access;

      // Everyone, the creator too, may name only themselves.
      if (participantId !== actorOf(member)) {
        return Response.json({ error: "Not authorized." }, { status: 403 });
      }

      const name = cleanName(body?.name);
      if (name === null) {
        return Response.json({ error: NAME_REQUIRED }, { status: 400 });
      }

      if (member.role === "creator") {
        await saveCreatorName(tx, id, name);
      } else {
        await tx.participant.update({
          where: { id: member.participantId },
          data: { name },
        });
      }

      return Response.json({ name }, { status: 200 });
    });
  } catch (error) {
    console.error(
      "PATCH /api/trips/[id]/participants/[participantId] failed:",
      error
    );
    return Response.json(
      { error: "Could not change the name." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; participantId: string }> }
): Promise<Response> {
  try {
    const { id, participantId } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;

      const target = await findTarget(tx, access.trip, participantId);
      const gone =
        target === null && (await hasGone(tx, access.trip, participantId));
      if (target === null && !gone) {
        return Response.json({ error: "Participant not found." }, { status: 404 });
      }

      // Only the person themselves or the owner may remove them.
      const actor = actorOf(access.member);
      if (actor !== participantId && !isOwner(actor, access.trip)) {
        return refuse("owner-only");
      }
      // A request sent again, or someone removed since the list was read.
      if (target === null) return Response.json({ ok: true }, { status: 200 });
      if (isOwner(target.id, access.trip)) return refuse("owner-stays");

      if ("name" in target) {
        await removeParticipant(tx, id, target);
      } else {
        await removeCreator(tx, id);
      }

      return Response.json({ ok: true }, { status: 200 });
    });
  } catch (error) {
    console.error(
      "DELETE /api/trips/[id]/participants/[participantId] failed:",
      error
    );
    return Response.json(
      { error: "Could not remove the participant." },
      { status: 500 }
    );
  }
}
