import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { cleanName } from "@/lib/names";
import { isRetryKey, readBody } from "@/lib/requestBody";
import { toTripDetails, toTripSummary } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { withTripLock } from "@/lib/tripLock";

// Helper to resolve a shared trip by token
async function resolveTrip(token: string) {
  return db.trip.findUnique({ where: { shareToken: token } });
}

// The member a join makes. A join sent again under its retry key is that same
// member, by the name sent last.
async function joinMember(
  tx: Prisma.TransactionClient,
  tripId: string,
  name: string,
  joinKey: string | null
) {
  if (joinKey !== null) {
    const { count } = await tx.participant.updateMany({
      where: { tripId, joinKey },
      data: { name },
    });
    if (count > 0) {
      return tx.participant.findFirstOrThrow({ where: { tripId, joinKey } });
    }
  }
  return tx.participant.create({
    data: { tripId, name, joinKey, participantToken: crypto.randomUUID() },
  });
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

    const { retryKey } = body;
    if (retryKey !== undefined && !isRetryKey(retryKey)) {
      return Response.json({ error: "Invalid join request." }, { status: 400 });
    }

    // Read before the member exists, so a failed read leaves no member behind.
    const details = await toTripDetails(db, trip);

    // The lock keeps the same join sent twice at once from making two members.
    const participant = await withTripLock(db, trip.id, (tx) =>
      joinMember(tx, trip.id, name, retryKey ?? null)
    );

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
