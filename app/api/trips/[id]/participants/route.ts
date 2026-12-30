import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";
import { ownerFieldOf } from "@/lib/tripOwner";
import { loadTripPeople } from "@/lib/tripPeople";
import type { TripMembers } from "@/lib/types";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const { participants, creatorName } = await loadTripPeople(db, id);
    const members: TripMembers = {
      participants,
      creatorName,
      ...ownerFieldOf(access.trip),
    };

    return Response.json(members, { status: 200 });
  } catch (error) {
    console.error("GET /api/trips/[id]/participants failed:", error);
    return Response.json(
      { error: "Could not load participants." },
      { status: 500 }
    );
  }
}
