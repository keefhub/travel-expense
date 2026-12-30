import { db } from "@/lib/db";
import { readBody } from "@/lib/requestBody";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import {
  decidePayment,
  maySettle,
  type BalanceSettlementInput,
} from "@/lib/balances";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { loadBalancesReply } from "@/lib/tripLedger";
import { withTripLock } from "@/lib/tripLock";
import { refuse } from "@/lib/tripErrors";
import { ownerIdOf } from "@/lib/tripOwner";

const MAX_RETRY_KEY_LENGTH = 100;

function invalidSettlement(): Response {
  return Response.json({ error: "Invalid settlement." }, { status: 400 });
}

function invalidAmount(): Response {
  return Response.json(
    { error: "Enter a valid amount greater than zero." },
    { status: 400 }
  );
}

type PaymentRequest = {
  payment: BalanceSettlementInput;
  retryKey: string | undefined;
};

// The payment the body asks for, or the answer to a body that asks for none.
function readPayment(
  body: Record<string, unknown>
): PaymentRequest | Response {
  const { fromId, toId, retryKey } = body;

  if (fromId !== null && (typeof fromId !== "string" || fromId === "")) {
    return invalidSettlement();
  }

  if (toId !== null && (typeof toId !== "string" || toId === "")) {
    return invalidSettlement();
  }

  if ((fromId ?? TRIP_CREATOR_ID) === (toId ?? TRIP_CREATOR_ID)) {
    return invalidSettlement();
  }

  if (
    typeof body.amount !== "number" ||
    !Number.isFinite(body.amount) ||
    Math.round(body.amount * 100) <= 0
  ) {
    return invalidAmount();
  }

  if (
    retryKey !== undefined &&
    (typeof retryKey !== "string" ||
      retryKey === "" ||
      retryKey.length > MAX_RETRY_KEY_LENGTH)
  ) {
    return invalidSettlement();
  }

  const amount = Math.round(body.amount * 100) / 100;
  return { payment: { fromId, toId, amount }, retryKey };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalidSettlement();

  try {
    const { id } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;
      const { trip, member } = access;

      const read = readPayment(body);
      if (read instanceof Response) return read;
      const { payment, retryKey } = read;

      const actor = actorOf(member);
      if (!maySettle(actor, payment, ownerIdOf(trip))) return refuse("not-your-settlement");

      const stored =
        retryKey === undefined
          ? null
          : await tx.settlement.findUnique({
              where: { tripId_retryKey: { tripId: id, retryKey } },
            });

      let reply = await loadBalancesReply(tx, trip);

      const decision = decidePayment(
        payment,
        stored,
        reply.balances,
        trip.currency
      );
      if (!decision.ok) {
        return decision.reason === "key-reused"
          ? invalidSettlement()
          : refuse("balance-changed");
      }

      if (decision.action === "record") {
        await tx.settlement.create({
          data: { tripId: id, ...payment, retryKey, recordedBy: actor },
        });
        reply = await loadBalancesReply(tx, trip);
      }

      return Response.json(reply, { status: 200 });
    });
  } catch (error) {
    console.error("POST /api/trips/[id]/settlements failed:", error);
    return Response.json(
      { error: "Could not settle the balance." },
      { status: 500 }
    );
  }
}
