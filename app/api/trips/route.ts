import { db } from "@/lib/db";
import { readBody } from "@/lib/requestBody";
import { parseTripInput } from "@/lib/tripInput";

function invalidTrip(): Response {
  return Response.json({ error: "Invalid trip data." }, { status: 400 });
}

export async function POST(request: Request): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalidTrip();

  try {
    const input = parseTripInput(body);
    const { currency } = body;

    if (input === null || typeof currency !== "string") return invalidTrip();

    const shareToken = crypto.randomUUID();
    const creatorToken = crypto.randomUUID();

    const trip = await db.trip.create({
      data: {
        ...input,
        currency,
        shareToken,
        creatorToken,
      },
    });

    return Response.json(
      { id: trip.id, shareToken, creatorToken },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/trips failed:", error);
    return Response.json({ error: "Could not create the trip." }, { status: 500 });
  }
}
