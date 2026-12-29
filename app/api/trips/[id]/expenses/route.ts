import { db } from "@/lib/db";
import { MAX_EXPENSE_AMOUNT } from "@/lib/expenses";
import { readAmount, readBody, readDate, readText } from "@/lib/requestBody";
import type { ShareInput } from "@/lib/sharedExpenses";
import { requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) {
    return Response.json({ error: "Invalid expense data." }, { status: 400 });
  }

  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    // Field validation, checked in order.
    const amount = readAmount(body.amount);
    if (amount === null || amount <= 0) {
      return Response.json({ error: "Invalid expense data." }, { status: 400 });
    }

    if (amount > MAX_EXPENSE_AMOUNT) {
      return refuse("expense-amount-too-large");
    }

    const currency = readText(body.currency);
    const category = readText(body.category);
    const date = readDate(body.date);
    const paymentMethod = readText(body.paymentMethod);
    const location = readText(body.location);

    if (
      currency === null ||
      category === null ||
      date === null ||
      paymentMethod === null ||
      location === null
    ) {
      return Response.json({ error: "Invalid expense data." }, { status: 400 });
    }

    if (body.description !== undefined && typeof body.description !== "string") {
      return Response.json({ error: "Invalid expense data." }, { status: 400 });
    }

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

    const sharesCents = shares.reduce(
      (sum, s) => sum + Math.round(s.amount * 100),
      0
    );
    const totalCents = Math.round(amount * 100);

    if (sharesCents !== totalCents) {
      return Response.json({ error: "Invalid expense data." }, { status: 400 });
    }

    const payerParticipantId = body.payerParticipantId as string | null;

    // Referential validation against this trip's participants.
    const referencedIds = Array.from(
      new Set(
        [payerParticipantId, ...shares.map((s) => s.participantId)].filter(
          (pid): pid is string => pid !== null
        )
      )
    );

    const foundParticipants = await db.participant.findMany({
      where: { id: { in: referencedIds }, tripId: id },
    });

    if (foundParticipants.length !== referencedIds.length) {
      return Response.json({ error: "Invalid expense data." }, { status: 400 });
    }

    const nameById = new Map(foundParticipants.map((p) => [p.id, p.name]));

    // Resolve name snapshots.
    const payerName =
      payerParticipantId === null
        ? "Trip creator"
        : nameById.get(payerParticipantId)!;

    const shareRows = shares.map((s) => ({
      participantId: s.participantId,
      participantIdSnapshot: s.participantId,
      name:
        s.participantId === null ? "Trip creator" : nameById.get(s.participantId)!,
      amount: s.amount,
    }));

    const trimmedDescription =
      typeof body.description === "string" ? body.description.trim() : "";

    const expense = await db.expense.create({
      data: {
        tripId: id,
        amount,
        currency,
        category,
        date,
        paymentMethod,
        location,
        ...(trimmedDescription !== "" ? { description: trimmedDescription } : {}),
        payerParticipantId,
        payerParticipantIdSnapshot: payerParticipantId,
        payerName,
        shares: { create: shareRows },
      },
      include: { shares: true },
    });

    return Response.json(
      {
        expense: {
          id: expense.id,
          tripId: expense.tripId,
          amount: expense.amount,
          currency: expense.currency,
          category: expense.category,
          date: expense.date.toISOString().slice(0, 10),
          paymentMethod: expense.paymentMethod,
          location: expense.location,
          ...(expense.description !== null
            ? { description: expense.description }
            : {}),
          payerParticipantId: expense.payerParticipantIdSnapshot,
          payerName: expense.payerName,
          shares: expense.shares.map((s) => ({
            participantId: s.participantIdSnapshot,
            name: s.name,
            amount: s.amount,
          })),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/trips/[id]/expenses failed:", error);
    return Response.json(
      { error: "Could not save the expense." },
      { status: 500 }
    );
  }
}
