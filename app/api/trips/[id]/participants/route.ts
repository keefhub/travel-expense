import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";
import { loadTripPeople, toTripMembers } from "@/lib/tripPeople";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const people = await loadTripPeople(db, access.trip);

    return Response.json(toTripMembers(people, access.trip), { status: 200 });
  } catch (error) {
    console.error("GET /api/trips/[id]/participants failed:", error);
    return Response.json(
      { error: "Could not load participants." },
      { status: 500 }
    );
  }
}
