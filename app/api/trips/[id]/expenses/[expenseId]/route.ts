import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  parseExpenseInput,
  sameExpenseInput,
  type ExpenseInput,
} from "@/lib/expenseInput";
import {
  findExpense,
  toExpenseInput,
  toSharedExpense,
  type ExpenseRow,
} from "@/lib/expenseRecord";
import { readBody } from "@/lib/requestBody";
import {
  checkExpenseMoney,
  checkSplitChange,
  sameMoney,
  type ShareInput,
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

function invalidExpense(): Response {
  return Response.json({ error: "Invalid expense data." }, { status: 400 });
}

// Departed rows stay as they are stored; every other row is deleted and the
// returned ones take their place. Deleted first, so the delete cannot take the
// new rows with it.
async function replaceShares(
  tx: Prisma.TransactionClient,
  row: ExpenseRow,
  shares: ShareInput[],
  people: TripPeople
) {
  const departed = row.shares.filter(isDepartedShare);
  const departedIds = new Set(departed.map((s) => s.participantIdSnapshot));
  await tx.expenseShare.deleteMany({
    where: { expenseId: row.id, id: { notIn: departed.map((s) => s.id) } },
  });
  return shares
    .filter(
      (s) => s.participantId === null || !departedIds.has(s.participantId)
    )
    .map((s) => ({
      participantId: s.participantId,
      participantIdSnapshot: s.participantId,
      name: people.nameOf(s.participantId),
      amount: s.amount,
    }));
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

  const split = checkSplitChange(
    departed,
    next,
    people.participants.map((p) => p.id),
    row.payerParticipantIdSnapshot
  );
  if (!split.ok) return refuse(split.reason);

  const money = checkExpenseMoney(next, toExpenseInput(row), departed);
  if (money.ok) return null;
  switch (money.reason) {
    case "currency-fixed":
    case "below-fixed":
      return refuse("members-changed");
    case "whole-amount":
    case "whole-share":
      return Response.json(
        { error: `${next.currency} amounts are whole numbers.` },
        { status: 400 }
      );
    case "sum":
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
  const { shares, description, payerParticipantId, ...fields } = next;
  // A record involving someone who has left keeps the rule it already had.
  const departedInvolved =
    row.shares.some(isDepartedShare) ||
    !people.isCurrent(row.payerParticipantIdSnapshot);
  const moneyChanged = !sameMoney(next, toExpenseInput(row));
  // A payer who has left has no row to point at, so an unchanged payer is left.
  const payer =
    payerParticipantId === row.payerParticipantIdSnapshot
      ? {}
      : {
          payerParticipantId,
          payerParticipantIdSnapshot: payerParticipantId,
          payerName: people.nameOf(payerParticipantId),
        };

  return tx.expense.update({
    where: { id: row.id },
    data: {
      ...fields,
      ...payer,
      description: description === "" ? null : description,
      wholeUnits: row.wholeUnits || (moneyChanged && !departedInvolved),
      version: row.version + 1,
      editedBy,
      ...(sendsShares
        ? { shares: { create: await replaceShares(tx, row, shares, people) } }
        : {}),
    },
    include: { shares: { orderBy: { id: "asc" } } },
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
