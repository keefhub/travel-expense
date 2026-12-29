import { db } from "@/lib/db";
import { findExpenses, toSharedExpense } from "@/lib/expenseRecord";
import { parseExpenseInput } from "@/lib/expenseInput";
import { amountProblem } from "@/lib/money";
import { readBody } from "@/lib/requestBody";
import { checkExpenseMoney } from "@/lib/sharedExpenses";
import { requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { withTripLock } from "@/lib/tripLock";
import { loadTripPeople } from "@/lib/tripPeople";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const rows = await findExpenses(db, id);
    const people = await loadTripPeople(db, id);

    // Newest date first. The sort is stable, so reversing first leaves the
    // newest entry first within a day.
    const expenses = rows
      .reverse()
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .map((row) => toSharedExpense(row, people));

    return Response.json({ expenses }, { status: 200 });
  } catch (error) {
    console.error("GET /api/trips/[id]/expenses failed:", error);
    return Response.json(
      { error: "Could not load the expenses." },
      { status: 500 }
    );
  }
}

function invalidExpense(): Response {
  return Response.json({ error: "Invalid expense data." }, { status: 400 });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalidExpense();

  try {
    const { id } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;

      const parsed = parseExpenseInput(body);
      if (!parsed.ok) {
        return parsed.reason === "too-large"
          ? refuse("expense-amount-too-large")
          : invalidExpense();
      }
      const { description, shares, ...fields } = parsed.input;
      const { amount, currency, payerParticipantId } = fields;

      const money = checkExpenseMoney({ amount, currency, shares }, null, []);
      if (!money.ok) {
        if (money.reason !== "whole-amount" && money.reason !== "whole-share") {
          return invalidExpense();
        }
        // Either refusal means a fraction of a whole-unit currency.
        const fraction = [amount, ...shares.map((s) => s.amount)].find(
          (value) => !Number.isInteger(value)
        )!;
        return Response.json(
          { error: amountProblem(fraction, currency) },
          { status: 400 }
        );
      }

      // Referential validation against this trip's participants.
      const people = await loadTripPeople(tx, id);
      const referencedIds = [
        payerParticipantId,
        ...shares.map((s) => s.participantId),
      ];

      if (!referencedIds.every(people.isCurrent)) return invalidExpense();

      // Resolve name snapshots.
      const shareRows = shares.map((s) => ({
        participantId: s.participantId,
        participantIdSnapshot: s.participantId,
        name: people.nameOf(s.participantId),
        amount: s.amount,
      }));

      const expense = await tx.expense.create({
        data: {
          tripId: id,
          ...fields,
          ...(description !== "" ? { description } : {}),
          payerParticipantIdSnapshot: payerParticipantId,
          payerName: people.nameOf(payerParticipantId),
          wholeUnits: true,
          shares: { create: shareRows },
        },
        include: { shares: true },
      });

      return Response.json(
        { expense: toSharedExpense(expense, people) },
        { status: 201 }
      );
    });
  } catch (error) {
    console.error("POST /api/trips/[id]/expenses failed:", error);
    return Response.json(
      { error: "Could not save the expense." },
      { status: 500 }
    );
  }
}
