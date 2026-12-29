import { db } from "@/lib/db";
import {
  requireTripCreator,
  requireTripMember,
  toTripDetails,
} from "@/lib/tripAccess";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;
    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    return Response.json(toTripDetails(access.trip), { status: 200 });
  } catch (error) {
    console.error("GET /api/trips/[id] failed:", error);
    return Response.json({ error: "Could not load the trip." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;
    const access = await requireTripCreator(db, request, id);
    if (!access.ok) return access.response;

    await db.trip.delete({ where: { id } });

    return Response.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("DELETE /api/trips/[id] failed:", error);
    return Response.json(
      { error: "Could not delete the trip." },
      { status: 500 }
    );
  }
}
