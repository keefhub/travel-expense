import { MAX_EXCHANGE_RATE } from "@/lib/currency";
import { db } from "@/lib/db";
import { readAmount, readBody, readText } from "@/lib/requestBody";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { hasSettlement, loadTripRates } from "@/lib/tripLedger";
import { withTripLock } from "@/lib/tripLock";

function invalidRate(): Response {
  return Response.json({ error: "Invalid exchange rate." }, { status: 400 });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;
    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    return Response.json(await loadTripRates(db, access.trip), {
      status: 200,
    });
  } catch (error) {
    console.error("GET /api/trips/[id]/exchange-rates failed:", error);
    return Response.json(
      { error: "Could not load the exchange rates." },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalidRate();

  try {
    const { id } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;
      const { trip, member } = access;

      const currency = readText(body.currency);
      const rate = readAmount(body.rate);
      if (
        currency === null ||
        rate === null ||
        rate <= 0 ||
        rate > MAX_EXCHANGE_RATE
      ) {
        return invalidRate();
      }

      // The rate was typed against a currency the trip no longer has.
      if (
        body.tripCurrency !== undefined &&
        body.tripCurrency !== trip.currency
      ) {
        return refuse("trip-currency-changed");
      }

      const key = { tripId_currency: { tripId: id, currency } };
      let exchangeRate = await tx.exchangeRate.findUnique({ where: key });

      // Already as asked: a request sent again writes nothing.
      if (exchangeRate === null || exchangeRate.rate !== rate) {
        // Someone saved another rate since the page showed `previousRate`.
        if (
          body.previousRate !== undefined &&
          body.previousRate !== (exchangeRate?.rate ?? null)
        ) {
          return refuse("rate-changed");
        }
        if (body.confirmed !== true && (await hasSettlement(tx, id))) {
          return refuse("rate-needs-confirmation");
        }

        const setBy = actorOf(member);
        exchangeRate = await tx.exchangeRate.upsert({
          where: key,
          update: { rate, setBy },
          create: { tripId: id, currency, rate, setBy },
        });
      }

      return Response.json(
        {
          exchangeRate: {
            id: exchangeRate.id,
            tripId: exchangeRate.tripId,
            currency: exchangeRate.currency,
            rate: exchangeRate.rate,
          },
          ...(await loadTripRates(tx, trip)),
        },
        { status: 200 }
      );
    });
  } catch (error) {
    console.error("PUT /api/trips/[id]/exchange-rates failed:", error);
    return Response.json(
      { error: "Could not save the exchange rate." },
      { status: 500 }
    );
  }
}
