import {
  checkExpenseCategory,
  storeCategoryNames,
} from "@/lib/categoryRecord";
import { db } from "@/lib/db";
import {
  createExpense,
  findExpenses,
  toSharedExpense,
} from "@/lib/expenseRecord";
import {
  invalidExpense,
  moneyRefusal,
  parseExpenseInput,
  parseRefusal,
} from "@/lib/expenseInput";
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
    const people = await loadTripPeople(db, access.trip);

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
      if (!parsed.ok) return parseRefusal(parsed.reason);
      const { amount, currency, shares, payers } = parsed.input;

      const money = checkExpenseMoney(
        { amount, currency, shares, payers },
        null,
        { shares: [], payers: [] }
      );
      if (!money.ok) return moneyRefusal(money.reason, currency);

      // Referential validation against this trip's participants.
      const people = await loadTripPeople(tx, access.trip);
      const referencedIds = [...payers, ...shares].map((p) => p.participantId);

      const gone = referencedIds.filter((pid) => !people.isCurrent(pid));
      if (gone.length > 0) {
        // Only people who have left: the form's list was out of date.
        return gone.every(people.isFormer)
          ? refuse("members-changed")
          : invalidExpense();
      }

      await storeCategoryNames(tx, id);
      const category = await checkExpenseCategory(
        tx,
        id,
        parsed.input.category,
        null
      );
      if (!category.ok) return refuse(category.reason);

      const expense = await createExpense(tx, id, parsed.input, people);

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
