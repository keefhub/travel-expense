import { db } from "@/lib/db";
import { cleanName, NAME_REQUIRED } from "@/lib/names";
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

    // Optional: a caller that sends no name makes a trip with an unnamed creator.
    const sentName = body.creatorName !== undefined;
    const creatorName = cleanName(body.creatorName);

    if (sentName && creatorName === null) {
      return Response.json({ error: NAME_REQUIRED }, { status: 400 });
    }

    const shareToken = crypto.randomUUID();
    const creatorToken = crypto.randomUUID();

    const trip = await db.trip.create({
      data: {
        ...input,
        currency,
        shareToken,
        creatorToken,
        // The creator's record. Its token is never sent to anyone.
        ...(creatorName !== null
          ? {
              participants: {
                create: {
                  name: creatorName,
                  isCreator: true,
                  participantToken: crypto.randomUUID(),
                },
              },
            }
          : {}),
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
