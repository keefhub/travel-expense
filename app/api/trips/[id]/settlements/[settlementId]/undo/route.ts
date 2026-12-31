import { db } from "@/lib/db";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import { maySettle } from "@/lib/balances";
import { loadBalancesReply } from "@/lib/tripLedger";
import { withTripLock } from "@/lib/tripLock";
import { refuse } from "@/lib/tripErrors";
import { ownerIdOf } from "@/lib/tripOwner";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; settlementId: string }> }
): Promise<Response> {
  try {
    const { id, settlementId } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;
      const { trip, member } = access;

      const settlement = await tx.settlement.findFirst({
        where: { id: settlementId, tripId: id },
      });
      if (settlement === null) {
        return Response.json(
          { error: "Settlement not found." },
          { status: 404 }
        );
      }

      const actor = actorOf(member);
      if (!maySettle(actor, settlement, ownerIdOf(trip))) {
        return refuse("not-your-settlement");
      }

      // An entry already undone keeps who undid it first.
      if (settlement.undoneAt === null) {
        await tx.settlement.update({
          where: { id: settlement.id },
          data: { undoneAt: new Date(), undoneBy: actor },
        });
      }

      return Response.json(await loadBalancesReply(tx, trip), { status: 200 });
    });
  } catch (error) {
    console.error(
      "POST /api/trips/[id]/settlements/[settlementId]/undo failed:",
      error
    );
    return Response.json(
      { error: "Could not undo the settlement." },
      { status: 500 }
    );
  }
}
