import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "Invalid exchange rate." }, { status: 400 });
  }

  try {
    const body = (rawBody ?? {}) as Record<string, unknown>;
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    if (
      typeof body.currency !== "string" ||
      (body.currency as string).trim() === ""
    ) {
      return Response.json({ error: "Invalid exchange rate." }, { status: 400 });
    }

    if (
      typeof body.rate !== "number" ||
      !Number.isFinite(body.rate) ||
      (body.rate as number) <= 0
    ) {
      return Response.json({ error: "Invalid exchange rate." }, { status: 400 });
    }

    const currency = (body.currency as string).trim();
    const rate = body.rate as number;

    const exchangeRate = await db.exchangeRate.upsert({
      where: { tripId_currency: { tripId: id, currency } },
      update: { rate },
      create: { tripId: id, currency, rate },
    });

    return Response.json(
      {
        exchangeRate: {
          id: exchangeRate.id,
          tripId: exchangeRate.tripId,
          currency: exchangeRate.currency,
          rate: exchangeRate.rate,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PUT /api/trips/[id]/exchange-rates failed:", error);
    return Response.json(
      { error: "Could not save the exchange rate." },
      { status: 500 }
    );
  }
}
