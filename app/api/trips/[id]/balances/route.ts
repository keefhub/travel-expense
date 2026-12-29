import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";
import { loadBalancesReply } from "@/lib/tripLedger";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;
    const { trip } = access;

    return Response.json(await loadBalancesReply(db, trip), { status: 200 });
  } catch (error) {
    console.error("GET /api/trips/[id]/balances failed:", error);
    return Response.json({ error: "Could not load balances." }, { status: 500 });
  }
}
