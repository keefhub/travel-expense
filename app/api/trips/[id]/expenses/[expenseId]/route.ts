import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  invalidExpense,
  parseExpenseInput,
  sameExpenseInput,
  type ExpenseInput,
} from "@/lib/expenseInput";
import {
  EXPENSE_PEOPLE,
  findExpense,
  toExpenseInput,
  toPayerWrite,
  toPersonRows,
  toSharedExpense,
  type ExpenseRow,
} from "@/lib/expenseRecord";
import { wholeAmountsMessage } from "@/lib/money";
import { readBody } from "@/lib/requestBody";
import {
  checkExpenseMoney,
  checkSplitChange,
  fixedPayersOf,
  sameMoney,
  samePayers,
  type PayerInput,
} from "@/lib/sharedExpenses";
import { actorOf, requireTripMember } from "@/lib/tripAccess";
import { refuse } from "@/lib/tripErrors";
import { isDepartedShare } from "@/lib/tripLedger";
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

    const people = await loadTripPeople(db, id);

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

// Departed rows stay as they are stored; every other row is deleted and the
// entries of `next` for other people are to take their place. Deleted first, so
// the delete cannot take the new rows with it.
async function keepDeparted<
  R extends {
    id: string;
    participantId: string | null;
    participantIdSnapshot: string | null;
  },
>(
  stored: R[],
  next: PayerInput[],
  deleteAllBut: (ids: string[]) => Promise<unknown>
): Promise<{ kept: R[]; added: PayerInput[] }> {
  const kept = stored.filter(isDepartedShare);
  const keptIds = new Set(kept.map((row) => row.participantIdSnapshot));
  await deleteAllBut(kept.map((row) => row.id));
  const added = next.filter(
    (s) => s.participantId === null || !keptIds.has(s.participantId)
  );
  return { kept, added };
}

// The payer columns and rows to write for new payers. One payer has no rows.
async function replacePayers(
  tx: Prisma.TransactionClient,
  row: ExpenseRow,
  payers: PayerInput[],
  people: TripPeople
) {
  const { kept, added } = await keepDeparted(row.payers, payers, (ids) =>
    tx.expensePayer.deleteMany({
      where: {
        expenseId: row.id,
        id: { notIn: payers.length > 1 ? ids : [] },
      },
    })
  );
  const { columns, rows } = toPayerWrite(added, people, kept);
  return { ...columns, payers: { create: rows } };
}

async function replaceShares(
  tx: Prisma.TransactionClient,
  row: ExpenseRow,
  shares: PayerInput[],
  people: TripPeople
) {
  const { added } = await keepDeparted(row.shares, shares, (ids) =>
    tx.expenseShare.deleteMany({
      where: { expenseId: row.id, id: { notIn: ids } },
    })
  );
  return { create: toPersonRows(added, people) };
}

// Why `next` may not replace what is stored, as the reply to send, or null.
function refusalOf(
  row: ExpenseRow,
  next: ExpenseInput,
  people: TripPeople,
  sendsShares: boolean
): Response | null {
  const departed = row.shares.filter(isDepartedShare).map((s) => ({
    participantId: s.participantIdSnapshot!,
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
    people.participants.map((p) => p.id),
    stored.payers
  );
  if (!split.ok) return refuse(split.reason);

  const money = checkExpenseMoney(next, stored, {
    shares: departed,
    payers: fixedPayersOf(
      stored.payers,
      (p) => !people.isCurrent(p.participantId)
    ),
  });
  if (money.ok) return null;
  switch (money.reason) {
    case "currency-fixed":
    case "below-fixed":
      return refuse("members-changed");
    case "whole-amount":
    case "whole-share":
    case "whole-paid":
      return Response.json(
        { error: wholeAmountsMessage(next.currency) },
        { status: 400 }
      );
    case "sum":
    case "paid-sum":
      return invalidExpense();
  }
}

// Writes `next` as a new version of the expense.
async function writeExpense(
  tx: Prisma.TransactionClient,
  row: ExpenseRow,
  next: ExpenseInput,
  people: TripPeople,
  { sendsShares, editedBy }: { sendsShares: boolean; editedBy: string }
): Promise<ExpenseRow> {
  const { shares, description, payers, ...fields } = next;
  const stored = toExpenseInput(row);
  // A record involving someone who has left keeps the rule it already had.
  const departedInvolved =
    row.shares.some(isDepartedShare) ||
    stored.payers.some((p) => !people.isCurrent(p.participantId));
  const moneyChanged = !sameMoney(next, stored);
  // A sole payer who stays is left as stored: one who has left has no row to
  // point at.
  const payersKept =
    samePayers(payers, stored.payers) ||
    (payers.length === 1 &&
      stored.payers.length === 1 &&
      payers[0].participantId === stored.payers[0].participantId);

  return tx.expense.update({
    where: { id: row.id },
    data: {
      ...fields,
      ...(payersKept ? {} : await replacePayers(tx, row, payers, people)),
      description: description === "" ? null : description,
      wholeUnits: row.wholeUnits || (moneyChanged && !departedInvolved),
      version: row.version + 1,
      editedBy,
      ...(sendsShares
        ? { shares: await replaceShares(tx, row, shares, people) }
        : {}),
    },
    include: EXPENSE_PEOPLE,
  });
}

function expenseReply(row: ExpenseRow, people: TripPeople): Response {
  return Response.json(
    { expense: toSharedExpense(row, people) },
    { status: 200 }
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
      if (!parsed.ok) {
        return parsed.reason === "too-large"
          ? refuse("expense-amount-too-large")
          : invalidExpense();
      }
      const next = parsed.input;
      const { version } = body;
      if (version !== undefined && !Number.isInteger(version)) {
        return invalidExpense();
      }

      const people = await loadTripPeople(tx, id);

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

      const updated = await writeExpense(tx, row, next, people, {
        sendsShares,
        editedBy: actorOf(access.member),
      });
      return expenseReply(updated, people);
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
