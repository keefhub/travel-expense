import type { Prisma } from "@prisma/client";
import {
  checkExpenseCategory,
  storeCategoryNames,
} from "@/lib/categoryRecord";
import { db } from "@/lib/db";
import {
  invalidExpense,
  moneyRefusal,
  parseExpenseInput,
  parseRefusal,
  sameExpenseInput,
  type ExpenseInput,
} from "@/lib/expenseInput";
import {
  findExpense,
  toExpenseInput,
  toSharedExpense,
  updateExpense,
  type ExpenseRow,
} from "@/lib/expenseRecord";
import { readBody } from "@/lib/requestBody";
import {
  checkExpenseMoney,
  checkSplitChange,
  fixedPayersOf,
} from "@/lib/sharedExpenses";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import { categoryKey } from "@/lib/tripCategories";
import { refuse } from "@/lib/tripErrors";
import { withTripLock } from "@/lib/tripLock";
import { loadTripPeople, type TripPeople } from "@/lib/tripPeople";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
): Promise<Response> {
  try {
    const { id, expenseId } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    const found = await findExpense(db, id, expenseId);
    if (found.status !== "live") return refuse("expense-not-found");

    const people = await loadTripPeople(db, access.trip);

    return Response.json(
      { expense: toSharedExpense(found.expense, people) },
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

// Why `next` may not replace what is stored, as the reply to send, or null.
function refusalOf(
  row: ExpenseRow,
  next: ExpenseInput,
  people: TripPeople,
  sendsShares: boolean
): Response | null {
  const departed = row.shares
    .filter((s) => people.isDeparted(s.participantIdSnapshot))
    .map((s) => ({
      participantId: s.participantIdSnapshot,
      amount: s.amount,
    }));
  // Two departed rows for one person (a past double save) cannot be carried by a
  // split that names each person once, so the split cannot be changed.
  const departedPeople = new Set(departed.map((s) => s.participantId));
  if (sendsShares && departedPeople.size !== departed.length) return invalidExpense();

  const stored = toExpenseInput(row);
  const split = checkSplitChange(
    departed,
    next,
    [
      ...(people.isCurrent(null) ? [null] : []),
      ...people.participants.map((p) => p.id),
    ],
    stored.payers
  );
  if (!split.ok) return refuse(split.reason);

  const money = checkExpenseMoney(next, stored, {
    shares: departed,
    payers: fixedPayersOf(
      stored.payers,
      (p) => people.isDeparted(p.participantId)
    ),
  });
  if (money.ok) return null;
  return money.reason === "currency-fixed" || money.reason === "below-fixed"
    ? refuse("members-changed")
    : moneyRefusal(money.reason, next.currency);
}

function expenseReply(row: ExpenseRow, people: TripPeople): Response {
  return Response.json(
    { expense: toSharedExpense(row, people) },
    { status: 200 }
  );
}

// The held category keeps its stored spelling, so a page opened before a rename
// of capitals only cannot write the old name back.
function keepSpelling(input: ExpenseInput, stored: ExpenseInput): ExpenseInput {
  return categoryKey(input.category) === categoryKey(stored.category)
    ? { ...input, category: stored.category }
    : input;
}

// The last check, on the category, and then the write.
async function writeEdit(
  tx: Prisma.TransactionClient,
  tripId: string,
  row: ExpenseRow,
  next: ExpenseInput,
  people: TripPeople,
  changes: { sendsShares: boolean; editedBy: string }
): Promise<Response> {
  // Before the write, which may take a name off its only expense.
  await storeCategoryNames(tx, tripId);
  const category = await checkExpenseCategory(
    tx,
    tripId,
    next.category,
    toExpenseInput(row).category
  );
  if (!category.ok) return refuse(category.reason);

  return expenseReply(
    await updateExpense(tx, row, next, people, changes),
    people
  );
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

      const found = await findExpense(tx, id, expenseId);
      if (found.status === "unknown") return refuse("expense-not-found");
      if (found.status === "deleted") return refuse("expense-deleted");
      const row = found.expense;

      const stored = toExpenseInput(row);
      const parsed = parseExpenseInput(body, stored);
      if (!parsed.ok) return parseRefusal(parsed.reason);
      const next = keepSpelling(parsed.input, stored);
      const { version } = body;
      if (version !== undefined && !Number.isInteger(version)) {
        return invalidExpense();
      }

      const people = await loadTripPeople(tx, access.trip);

      // A page that sends no `payers` for several would drop all but one.
      if (body.payers === undefined && stored.payers.length > 1) {
        return refuse("expense-changed");
      }

      // Already stored, so a request sent again counts as saved.
      if (sameExpenseInput(next, stored)) return expenseReply(row, people);
      if (version !== undefined && version !== row.version) {
        return refuse("expense-changed");
      }

      const sendsShares = body.shares !== undefined;
      const refusal = refusalOf(row, next, people, sendsShares);
      if (refusal !== null) return refusal;

      return writeEdit(tx, id, row, next, people, {
        sendsShares,
        editedBy: actorOf(access.member),
      });
    });
  } catch (error) {
    console.error("PATCH /api/trips/[id]/expenses/[expenseId] failed:", error);
    return Response.json(
      { error: "Could not update the expense." },
      { status: 500 }
    );
  }
}

// The expense is kept, marked with who deleted it. No version is asked for.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
): Promise<Response> {
  try {
    const { id, expenseId } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;

      const found = await findExpense(tx, id, expenseId);
      if (found.status === "unknown") return refuse("expense-not-found");

      const actor = actorOf(access.member);
      if (found.status === "live") {
        await tx.expense.update({
          where: { id: found.expense.id },
          data: { deletedBy: actor },
        });
      } else if (found.expense.deletedBy !== actor) {
        // The same person asking again counts as deleted.
        return refuse("expense-deleted");
      }
      return Response.json({ deleted: true }, { status: 200 });
    });
  } catch (error) {
    console.error("DELETE /api/trips/[id]/expenses/[expenseId] failed:", error);
    return Response.json(
      { error: "Could not delete the expense." },
      { status: 500 }
    );
  }
}
