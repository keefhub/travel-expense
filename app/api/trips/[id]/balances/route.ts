import { db } from "@/lib/db";
import { requireTripMember } from "@/lib/tripAccess";
import { getTripBalances } from "@/lib/balances";
import type { BalanceExpenseInput, BalanceSettlementInput } from "@/lib/balances";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;
    const { trip } = access;

    // `orderBy` on shares is required, not cosmetic: getTripBalances assigns
    // any rounding remainder to whichever share is last in the array it gets,
    // and Postgres guarantees no row order without an explicit ORDER BY.
    const expenses = await db.expense.findMany({
      where: { tripId: id },
      include: { shares: { orderBy: { id: "asc" } } },
    });

    const rates = await db.exchangeRate.findMany({ where: { tripId: id } });

    const settlements = await db.settlement.findMany({ where: { tripId: id } });

    // Read the snapshot columns rather than the live foreign keys: a departed
    // participant's FK is null but their snapshot survives.
    const balanceExpenses: BalanceExpenseInput[] = expenses.map((expense) => ({
      amount: expense.amount,
      currency: expense.currency,
      payerId: expense.payerParticipantIdSnapshot,
      payerName: expense.payerName,
      shares: expense.shares.map((share) => ({
        id: share.participantIdSnapshot,
        name: share.name,
        amount: share.amount,
      })),
    }));

    const balanceSettlements: BalanceSettlementInput[] = settlements.map((s) => ({
      fromId: s.fromId,
      toId: s.toId,
      amount: s.amount,
    }));

    const balances = getTripBalances(
      balanceExpenses,
      trip.currency,
      rates.map((r) => ({ currency: r.currency, rate: r.rate })),
      balanceSettlements
    );

    return Response.json(
      { balances, tripCurrency: trip.currency },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/trips/[id]/balances failed:", error);
    return Response.json({ error: "Could not load balances." }, { status: 500 });
  }
}
