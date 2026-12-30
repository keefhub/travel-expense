import { db } from "@/lib/db";
import { requireTripMember, toTripDetails } from "@/lib/tripAccess";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tripId: string }> }
): Promise<Response> {
  try {
    const { tripId } = await params;

    const access = await requireTripMember(db, request, tripId);
    if (!access.ok) return access.response;

    // Members only: the creator holds no membership to ask about.
    if (access.member.role === "creator") {
      return Response.json({ error: "Not authorized." }, { status: 403 });
    }

    return Response.json(await toTripDetails(db, access.trip), {
      status: 200,
    });
  } catch (error) {
    console.error("GET /api/join/membership/[tripId] failed:", error);
    return Response.json({ error: "Could not load the trip." }, { status: 500 });
  }
}
