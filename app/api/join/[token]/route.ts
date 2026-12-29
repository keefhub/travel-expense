import { db } from "@/lib/db";
import { toTripSummary } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";

// Helper to resolve a shared trip by token
async function resolveTrip(token: string) {
  return db.trip.findUnique({ where: { shareToken: token } });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
): Promise<Response> {
  try {
    const { token } = await params;
    const trip = await resolveTrip(token);

    if (!trip) {
      return refuse("link-invalid");
    }

    return Response.json(toTripSummary(trip), { status: 200 });
  } catch (error) {
    console.error("GET /api/join/[token] failed:", error);
    return Response.json(
      { error: "Could not look up this link." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid join request." }, { status: 400 });
  }

  try {
    const { token } = await params;
    const trip = await resolveTrip(token);

    if (!trip) {
      return refuse("link-invalid");
    }

    const { name } = (body as Record<string, unknown>) ?? {};

    if (typeof name !== "string" || name.trim() === "") {
      return Response.json({ error: "Enter your name to join." }, { status: 400 });
    }

    const trimmedName = name.trim().slice(0, 50);

    const participant = await db.participant.create({
      data: {
        tripId: trip.id,
        name: trimmedName,
        participantToken: crypto.randomUUID(),
      },
    });

    return Response.json(
      {
        participantId: participant.id,
        participantToken: participant.participantToken,
        trip: toTripSummary(trip),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/join/[token] failed:", error);
    return Response.json({ error: "Could not join the trip." }, { status: 500 });
  }
}
