import { db } from "@/lib/db";
import { readBody, readText } from "@/lib/requestBody";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { withTripLock } from "@/lib/tripLock";
import { isOwner, ownerFieldOf } from "@/lib/tripOwner";
import { loadTripPeople } from "@/lib/tripPeople";
import type { TripMembers } from "@/lib/types";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  // Read before the lock is taken, judged only after the caller is.
  const body = await readBody(request);

  try {
    const { id } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;
      const { trip, member } = access;

      const newOwner = readText(body?.ownerId);
      if (newOwner === null) {
        return Response.json({ error: "Invalid owner." }, { status: 400 });
      }

      const people = await loadTripPeople(tx, id);
      const { participants, creatorName } = people;
      const reply = (owned: { ownerId: string | null }) => {
        const members: TripMembers = {
          participants,
          creatorName,
          ...ownerFieldOf(owned),
        };
        return Response.json(members, { status: 200 });
      };

      // Already as asked: a request sent again after a lost reply.
      if (isOwner(newOwner, trip)) return reply(trip);

      if (!isOwner(actorOf(member), trip)) return refuse("owner-only");

      // The creator is stored as no owner.
      const ownerId = newOwner === TRIP_CREATOR_ID ? null : newOwner;
      if (!people.isCurrent(ownerId)) return refuse("new-owner-left");

      return reply(await tx.trip.update({ where: { id }, data: { ownerId } }));
    });
  } catch (error) {
    console.error("PUT /api/trips/[id]/owner failed:", error);
    return Response.json(
      { error: "Could not change the owner." },
      { status: 500 }
    );
  }
}
