import { getCurrencyForCountry } from "@/lib/countries";
import { db } from "@/lib/db";
import { readBody, readText } from "@/lib/requestBody";
import {
  actorOf,
  requireTripMember,
  requireTripOwner,
  toTripDetails,
} from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { parseTripInput } from "@/lib/tripInput";
import { isCurrencyFixed } from "@/lib/tripLedger";
import { withTripLock } from "@/lib/tripLock";

function invalidTrip(): Response {
  return Response.json({ error: "Invalid trip data." }, { status: 400 });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;
    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    // What the edit screen asks before it offers a change of currency.
    if (new URL(request.url).searchParams.has("currency-fixed")) {
      return Response.json(
        { currencyFixed: await isCurrencyFixed(db, id) },
        { status: 200 }
      );
    }

    return Response.json(await toTripDetails(db, access.trip), {
      status: 200,
    });
  } catch (error) {
    console.error("GET /api/trips/[id] failed:", error);
    return Response.json({ error: "Could not load the trip." }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalidTrip();

  try {
    const { id } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripOwner(tx, request, id);
      if (!access.ok) return access.response;
      const { trip, member } = access;

      const input = parseTripInput(body, trip);
      const fromCurrency = readText(body.fromCurrency);
      if (input === null || fromCurrency === null) return invalidTrip();

      const budget = input.budget ?? null;

      // Already as asked: a request sent again after a lost reply.
      if (
        input.destinationCountry === trip.destinationCountry &&
        input.startDate.getTime() === trip.startDate.getTime() &&
        input.endDate.getTime() === trip.endDate.getTime() &&
        budget === trip.budget
      ) {
        return Response.json(await toTripDetails(tx, trip), { status: 200 });
      }

      if (fromCurrency !== trip.currency) {
        return refuse("trip-currency-changed");
      }

      // A supported country, which parseTripInput has checked, has a currency.
      const currency =
        getCurrencyForCountry(input.destinationCountry) ?? trip.currency;
      const changesCurrency = currency !== trip.currency;

      if (changesCurrency && (await isCurrencyFixed(tx, id))) {
        return refuse("trip-currency-fixed");
      }

      // The saved rates convert into the old currency.
      if (changesCurrency) {
        await tx.exchangeRate.deleteMany({ where: { tripId: id } });
      }

      const saved = await tx.trip.update({
        where: { id },
        data: { ...input, budget, currency, editedBy: actorOf(member) },
      });

      return Response.json(await toTripDetails(tx, saved), { status: 200 });
    });
  } catch (error) {
    console.error("PATCH /api/trips/[id] failed:", error);
    return Response.json({ error: "Could not save the trip." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;
    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripOwner(tx, request, id);
      if (!access.ok) return access.response;

      await tx.trip.delete({ where: { id } });

      return Response.json({ ok: true }, { status: 200 });
    });
  } catch (error) {
    console.error("DELETE /api/trips/[id] failed:", error);
    return Response.json(
      { error: "Could not delete the trip." },
      { status: 500 }
    );
  }
}
