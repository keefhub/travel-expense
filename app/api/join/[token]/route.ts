import { db } from "@/lib/db";
import { cleanName } from "@/lib/names";
import { readBody } from "@/lib/requestBody";
import { toTripDetails, toTripSummary } from "@/lib/tripAccess";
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
  const body = await readBody(request);
  if (body === null) {
    return Response.json({ error: "Invalid join request." }, { status: 400 });
  }

  try {
    const { token } = await params;
    const trip = await resolveTrip(token);

    if (!trip) {
      return refuse("link-invalid");
    }

    const name = cleanName(body.name);

    if (name === null) {
      return Response.json({ error: "Enter your name to join." }, { status: 400 });
    }

    // Read before the member exists, so a failed read leaves no member behind.
    const details = await toTripDetails(db, trip);

    const participant = await db.participant.create({
      data: {
        tripId: trip.id,
        name,
        participantToken: crypto.randomUUID(),
      },
    });

    return Response.json(
      {
        participantId: participant.id,
        participantToken: participant.participantToken,
        trip: details,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/join/[token] failed:", error);
    return Response.json({ error: "Could not join the trip." }, { status: 500 });
  }
}
