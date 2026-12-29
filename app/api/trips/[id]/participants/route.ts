import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const participants = await db.participant.findMany({
      where: { tripId: id },
      orderBy: { createdAt: "asc" },
    });

    return Response.json(
      { participants: participants.map((p) => ({ id: p.id, name: p.name })) },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/trips/[id]/participants failed:", error);
    return Response.json(
      { error: "Could not load participants." },
      { status: 500 }
    );
  }
}
