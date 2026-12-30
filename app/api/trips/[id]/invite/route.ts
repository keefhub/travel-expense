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

    return Response.json(
      { shareToken: access.trip.shareToken },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/trips/[id]/invite failed:", error);
    return Response.json(
      { error: "Could not load the invite link." },
      { status: 500 }
    );
  }
}
