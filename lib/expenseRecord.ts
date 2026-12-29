// Server only: reads stored expenses. A deleted one is kept but never listed.
import type { Expense, ExpenseShare, Prisma } from "@prisma/client";
import type { ExpenseInput } from "@/lib/expenseInput";
import { withCurrentNames, type TripPeople } from "@/lib/tripPeople";
import type { SharedExpense } from "@/lib/types";

export type ExpenseRow = Expense & { shares: ExpenseShare[] };

// Postgres guarantees no order without one, and netting gives a rounding
// remainder to the last share it is handed.
const SHARES = { shares: { orderBy: { id: "asc" } } } as const;

/** A trip's live expenses, oldest entry first. */
export function findExpenses(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<ExpenseRow[]> {
  return client.expense.findMany({
    where: { tripId, deletedBy: null },
    include: SHARES,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

export async function findExpense(
  client: Prisma.TransactionClient,
  tripId: string,
  expenseId: string
): Promise<
  | { status: "live" | "deleted"; expense: ExpenseRow }
  | { status: "unknown" }
> {
  const expense = await client.expense.findUnique({
    where: { id: expenseId },
    include: SHARES,
  });
  if (expense === null || expense.tripId !== tripId) {
    return { status: "unknown" };
  }
  return { status: expense.deletedBy === null ? "live" : "deleted", expense };
}

/** A stored row in the shape a request body is read into. */
export function toExpenseInput(row: ExpenseRow): ExpenseInput {
  return {
    amount: row.amount,
    currency: row.currency,
    category: row.category,
    date: row.date,
    paymentMethod: row.paymentMethod,
    location: row.location,
    description: row.description ?? "",
    payerParticipantId: row.payerParticipantIdSnapshot,
    shares: row.shares.map((share) => ({
      participantId: share.participantIdSnapshot,
      amount: share.amount,
    })),
    evenSplit: row.evenSplit,
  };
}

/** A stored row as members are told of it. */
export function toSharedExpense(
  row: ExpenseRow,
  people: TripPeople
): SharedExpense {
  const shown = withCurrentNames(people, row);
  const editedByName = people.actorName(shown.editedBy);
  return {
    id: shown.id,
    tripId: shown.tripId,
    amount: shown.amount,
    currency: shown.currency,
    category: shown.category,
    date: shown.date.toISOString().slice(0, 10),
    paymentMethod: shown.paymentMethod,
    location: shown.location,
    ...(shown.description !== null ? { description: shown.description } : {}),
    payerParticipantId: shown.payerParticipantIdSnapshot,
    payerName: shown.payerName,
    shares: shown.shares.map((s) => ({
      participantId: s.participantIdSnapshot,
      name: s.name,
      amount: s.amount,
    })),
    version: shown.version,
    evenSplit: shown.evenSplit,
    ...(editedByName !== null ? { editedByName } : {}),
  };
}
