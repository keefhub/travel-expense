import { db } from "@/lib/db";
import { requireTripOwner } from "@/lib/tripAccess";
import { withTripLock } from "@/lib/tripLock";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;
    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripOwner(tx, request, id);
      if (!access.ok) return access.response;

      const shareToken = crypto.randomUUID();

      await tx.trip.update({
        where: { id },
        data: { shareToken },
      });

      return Response.json({ shareToken }, { status: 200 });
    });
  } catch (error) {
    console.error("POST /api/trips/[id]/regenerate failed:", error);
    return Response.json(
      { error: "Could not regenerate the link." },
      { status: 500 }
    );
  }
}
