import type { ExpenseShare, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { readBody } from "@/lib/requestBody";
import {
  checkSplitChange,
  type ShareInput,
  type SplitChange,
} from "@/lib/sharedExpenses";
import { requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { isDepartedShare } from "@/lib/tripLedger";
import { withTripLock } from "@/lib/tripLock";
import {
  loadTripPeople,
  withCurrentNames,
  type TripPeople,
} from "@/lib/tripPeople";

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

    const people = await loadTripPeople(db, id);

    return Response.json(
      { expense: serialize(withCurrentNames(people, expense)) },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/trips/[id]/expenses/[expenseId] failed:", error);
    return Response.json(
      { error: "Could not load the expense." },
      { status: 500 }
    );
  }
}

function invalidExpense(): Response {
  return Response.json({ error: "Invalid expense data." }, { status: 400 });
}

// The payer and split of a request body, or null when its shape is wrong. The
// endpoint updates only those two; every other expense field is ignored if sent.
function parseSplit(body: Record<string, unknown>): SplitChange | null {
  const { payerParticipantId } = body;

  if (payerParticipantId !== null && typeof payerParticipantId !== "string") {
    return null;
  }

  if (!Array.isArray(body.shares) || body.shares.length === 0) return null;

  const shareInputs = body.shares as unknown[];

  // Reject any non-object element (null, primitives, nested arrays) before
  // reading properties off it, so malformed input stays a 400 rather than
  // throwing into the 500 handler.
  const shareObjects = shareInputs.filter(
    (s): s is { participantId: unknown; amount: unknown } =>
      typeof s === "object" && s !== null && !Array.isArray(s)
  );

  if (shareObjects.length !== shareInputs.length) return null;

  if (
    shareObjects.some(
      (s) =>
        (s.participantId !== null && typeof s.participantId !== "string") ||
        typeof s.amount !== "number" ||
        !Number.isFinite(s.amount) ||
        s.amount < 0
    )
  ) {
    return null;
  }

  const shares = shareObjects as ShareInput[];
  const shareKeys = shares.map((s) => s.participantId ?? "__creator__");
  if (new Set(shareKeys).size !== shareKeys.length) return null;

  return { payerParticipantId, shares };
}

// Departed rows stay as they are stored; every other row is replaced, with the
// payer. The caller has run checkSplitChange and the sum check.
async function writeSplit(
  tx: Prisma.TransactionClient,
  existing: { id: string; shares: ExpenseShare[] },
  split: SplitChange,
  people: TripPeople
) {
  const { payerParticipantId, shares } = split;
  const departed = existing.shares.filter(isDepartedShare);
  const departedIds = new Set(departed.map((s) => s.participantIdSnapshot));
  const shareRows = shares
    .filter(
      (s) => s.participantId === null || !departedIds.has(s.participantId)
    )
    .map((s) => ({
      participantId: s.participantId,
      participantIdSnapshot: s.participantId,
      name: people.nameOf(s.participantId),
      amount: s.amount,
    }));

  // Deleted first, so the delete cannot take the new rows with it.
  await tx.expenseShare.deleteMany({
    where: { expenseId: existing.id, id: { notIn: departed.map((s) => s.id) } },
  });
  return tx.expense.update({
    where: { id: existing.id },
    data: {
      payerParticipantId,
      payerParticipantIdSnapshot: payerParticipantId,
      payerName: people.nameOf(payerParticipantId),
      shares: { create: shareRows },
    },
    include: { shares: true },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalidExpense();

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

      const split = parseSplit(body);
      if (split === null) return invalidExpense();

      const people = await loadTripPeople(tx, id);

      const departed = existing.shares.filter(isDepartedShare).map((s) => ({
        participantId: s.participantIdSnapshot!,
        amount: s.amount,
      }));
      // Two departed rows for one person (a past double save) cannot be carried
      // by a split that names each person once, so the split cannot be changed.
      if (new Set(departed.map((s) => s.participantId)).size !== departed.length) {
        return invalidExpense();
      }

      const check = checkSplitChange(
        departed,
        split,
        people.participants.map((p) => p.id)
      );
      if (!check.ok) return refuse(check.reason);

      // The split must still sum to the expense's stored amount, which this
      // endpoint never changes.
      const sharesCents = split.shares.reduce(
        (sum, s) => sum + Math.round(s.amount * 100),
        0
      );

      if (sharesCents !== Math.round(existing.amount * 100)) {
        return invalidExpense();
      }

      const updated = await writeSplit(tx, existing, split, people);

      return Response.json(
        { expense: serialize(withCurrentNames(people, updated)) },
        { status: 200 }
      );
    });
  } catch (error) {
    console.error("PATCH /api/trips/[id]/expenses/[expenseId] failed:", error);
    return Response.json(
      { error: "Could not update the expense." },
      { status: 500 }
    );
  }
}
