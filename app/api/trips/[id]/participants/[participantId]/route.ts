import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { cleanName, NAME_REQUIRED } from "@/lib/names";
import { readBody } from "@/lib/requestBody";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { requireTripMember } from "@/lib/tripAccess";
import { withTripLock } from "@/lib/tripLock";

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
      const ownId =
        member.role === "creator" ? TRIP_CREATOR_ID : member.participantId;
      if (participantId !== ownId) {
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

      const target = await tx.participant.findUnique({
        where: { id: participantId },
      });

      // The creator's record only holds a name; it is not a member to remove.
      if (!target || target.tripId !== id || target.isCreator) {
        return Response.json({ error: "Participant not found." }, { status: 404 });
      }

      // A participant may remove only themselves.
      if (
        access.member.role === "participant" &&
        access.member.participantId !== target.id
      ) {
        return Response.json({ error: "Not authorized." }, { status: 403 });
      }

      // Remembered in the same transaction, so what they are on can name them.
      await tx.formerMember.create({
        data: { participantId: target.id, tripId: id, name: target.name },
      });
      await tx.participant.delete({ where: { id: participantId } });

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
