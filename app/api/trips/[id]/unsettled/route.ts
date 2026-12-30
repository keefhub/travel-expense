import { db } from "@/lib/db";
import { requireTripOwner } from "@/lib/tripAccess";
import { loadUnsettledReply } from "@/lib/tripLedger";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripOwner(db, request, id);
    if (!access.ok) return access.response;

    return Response.json(await loadUnsettledReply(db, access.trip), {
      status: 200,
    });
  } catch (error) {
    console.error("GET /api/trips/[id]/unsettled failed:", error);
    return Response.json(
      { error: "Could not load the balances." },
      { status: 500 }
    );
  }
}
