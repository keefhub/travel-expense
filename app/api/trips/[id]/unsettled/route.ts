import { db } from "@/lib/db";
import { requireTripOwner } from "@/lib/tripAccess";
import { loadUnsettledReply } from "@/lib/tripLedger";
import { withSnapshot } from "@/lib/tripLock";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    return await withSnapshot(db, async (tx) => {
      const access = await requireTripOwner(tx, request, id);
      if (!access.ok) return access.response;

      const reply = await loadUnsettledReply(tx, access.trip);
      return Response.json(reply, { status: 200 });
    });
  } catch (error) {
    console.error("GET /api/trips/[id]/unsettled failed:", error);
    return Response.json(
      { error: "Could not load the balances." },
      { status: 500 }
    );
  }
}
