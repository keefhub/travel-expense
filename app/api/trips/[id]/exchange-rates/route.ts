import { db } from "@/lib/db";
import { readAmount, readBody, readText } from "@/lib/requestBody";
import { requireTripMember } from "@/lib/tripAccess";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) {
    return Response.json({ error: "Invalid exchange rate." }, { status: 400 });
  }

  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const currency = readText(body.currency);
    const rate = readAmount(body.rate);

    if (currency === null || rate === null || rate <= 0) {
      return Response.json({ error: "Invalid exchange rate." }, { status: 400 });
    }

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
