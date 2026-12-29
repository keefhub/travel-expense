import { db } from "@/lib/db";
import { checkSplitChange } from "@/lib/sharedExpenses";
import { requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { isDepartedShare } from "@/lib/tripLedger";
import { withTripLock } from "@/lib/tripLock";

type ShareInput = { participantId: string | null; amount: number };

function serialize(expense: {
  id: string;
  tripId: string;
  amount: number;
  currency: string;
  category: string;
  date: Date;
  paymentMethod: string;
  location: string;
  description: string | null;
  payerParticipantId: string | null;
  payerParticipantIdSnapshot: string | null;
  payerName: string;
  shares: {
    participantId: string | null;
    participantIdSnapshot: string | null;
    name: string;
    amount: number;
  }[];
}) {
  return {
    id: expense.id,
    tripId: expense.tripId,
    amount: expense.amount,
    currency: expense.currency,
    category: expense.category,
    date: expense.date.toISOString().slice(0, 10),
    paymentMethod: expense.paymentMethod,
    location: expense.location,
    ...(expense.description !== null ? { description: expense.description } : {}),
    payerParticipantId: expense.payerParticipantIdSnapshot,
    payerName: expense.payerName,
    shares: expense.shares.map((s) => ({
      participantId: s.participantIdSnapshot,
      name: s.name,
      amount: s.amount,
    })),
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
): Promise<Response> {
  try {
    const { id, expenseId } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const expense = await db.expense.findUnique({
      where: { id: expenseId },
      include: { shares: true },
    });

    if (!expense || expense.tripId !== id) {
      return Response.json({ error: "Expense not found." }, { status: 404 });
    }

    return Response.json({ expense: serialize(expense) }, { status: 200 });
  } catch (error) {
    console.error("GET /api/trips/[id]/expenses/[expenseId] failed:", error);
    return Response.json(
      { error: "Could not load the expense." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
): Promise<Response> {
  let rawBody: unknown;

  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "Invalid expense data." }, { status: 400 });
  }

  try {
    const { id, expenseId } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;

      const existing = await tx.expense.findUnique({
        where: { id: expenseId },
        include: { shares: true },
      });

      if (!existing || existing.tripId !== id) {
        return Response.json({ error: "Expense not found." }, { status: 404 });
      }

      const body = (rawBody ?? {}) as Record<string, unknown>;

      // Field validation, checked in order. This endpoint updates only the
      // payer and the split; every other expense field is ignored if sent.
      if (
        body.payerParticipantId !== null &&
        typeof body.payerParticipantId !== "string"
      ) {
        return Response.json({ error: "Invalid expense data." }, { status: 400 });
      }

      if (!Array.isArray(body.shares) || body.shares.length === 0) {
        return Response.json({ error: "Invalid expense data." }, { status: 400 });
      }

      const shareInputs = body.shares as unknown[];

      // Reject any non-object element (null, primitives, nested arrays) before
      // reading properties off it, so malformed input stays a 400 rather than
      // throwing into the 500 handler below.
      const shareObjects = shareInputs.filter(
        (s): s is { participantId: unknown; amount: unknown } =>
          typeof s === "object" && s !== null && !Array.isArray(s)
      );

      if (shareObjects.length !== shareInputs.length) {
        return Response.json({ error: "Invalid expense data." }, { status: 400 });
      }

      if (
        shareObjects.some(
          (s) =>
            (s.participantId !== null && typeof s.participantId !== "string") ||
            typeof s.amount !== "number" ||
            !Number.isFinite(s.amount) ||
            s.amount < 0
        )
      ) {
        return Response.json({ error: "Invalid expense data." }, { status: 400 });
      }

      const shareKeys = shareObjects.map(
        (s) => (s.participantId as string | null) ?? "__creator__"
      );

      if (new Set(shareKeys).size !== shareKeys.length) {
        return Response.json({ error: "Invalid expense data." }, { status: 400 });
      }

      const shares = shareObjects as ShareInput[];

      const payerParticipantId = body.payerParticipantId as string | null;

      const participants = await tx.participant.findMany({
        where: { tripId: id },
      });
      const nameById = new Map(participants.map((p) => [p.id, p.name]));

      const departed = existing.shares.filter(isDepartedShare).map((s) => ({
        participantId: s.participantIdSnapshot!,
        amount: s.amount,
      }));
      const check = checkSplitChange(
        departed,
        { payerParticipantId, shares },
        [...nameById.keys()]
      );
      if (!check.ok) return refuse(check.reason);

      // The split must still sum to the expense's stored amount, which this
      // endpoint never changes.
      const sharesCents = shares.reduce(
        (sum, s) => sum + Math.round(s.amount * 100),
        0
      );

      if (sharesCents !== Math.round(existing.amount * 100)) {
        return Response.json({ error: "Invalid expense data." }, { status: 400 });
      }

      // Resolve name snapshots.
      const payerName =
        payerParticipantId === null
          ? "Trip creator"
          : nameById.get(payerParticipantId)!;

      // Departed rows stay as they are stored; every other row is replaced.
      const departedIds = new Set(departed.map((s) => s.participantId));
      const shareRows = shares
        .filter(
          (s) => s.participantId === null || !departedIds.has(s.participantId)
        )
        .map((s) => ({
          participantId: s.participantId,
          participantIdSnapshot: s.participantId,
          name:
            s.participantId === null
              ? "Trip creator"
              : nameById.get(s.participantId)!,
          amount: s.amount,
        }));

      const keptIds = existing.shares.filter(isDepartedShare).map((s) => s.id);
      await tx.expenseShare.deleteMany({
        where: { expenseId, id: { notIn: keptIds } },
      });
      const updated = await tx.expense.update({
        where: { id: expenseId },
        data: {
          payerParticipantId,
          payerParticipantIdSnapshot: payerParticipantId,
          payerName,
          shares: { create: shareRows },
        },
        include: { shares: true },
      });

      return Response.json({ expense: serialize(updated) }, { status: 200 });
    });
  } catch (error) {
    console.error("PATCH /api/trips/[id]/expenses/[expenseId] failed:", error);
    return Response.json(
      { error: "Could not update the expense." },
      { status: 500 }
    );
  }
}
