import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; participantId: string }> }
): Promise<Response> {
  try {
    const { id, participantId } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const target = await db.participant.findUnique({
      where: { id: participantId },
    });

    if (!target || target.tripId !== id) {
      return Response.json({ error: "Participant not found." }, { status: 404 });
    }

    // A participant may remove only themselves.
    if (
      access.member.role === "participant" &&
      access.member.participantId !== target.id
    ) {
      return Response.json({ error: "Not authorized." }, { status: 403 });
    }

    await db.participant.delete({ where: { id: participantId } });

    return Response.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error(
      "DELETE /api/trips/[id]/participants/[participantId] failed:",
      error
    );
    return Response.json(
      { error: "Could not remove the participant." },
      { status: 500 }
    );
  }
}
