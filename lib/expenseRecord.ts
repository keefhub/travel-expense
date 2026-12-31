// Server only: reads and writes stored expenses. A deleted one is kept but never listed.
import type {
  Expense,
  ExpensePayer,
  ExpenseShare,
  Prisma,
} from "@prisma/client";
import type { ExpenseInput } from "@/lib/expenseInput";
import {
  sameMoney,
  samePayers,
  type PayerInput,
} from "@/lib/sharedExpenses";
import { categoryKey } from "@/lib/tripCategories";
import { withCurrentNames, type TripPeople } from "@/lib/tripPeople";
import type { SharedExpense } from "@/lib/types";

export type ExpenseRow = Expense & {
  shares: ExpenseShare[];
  payers: ExpensePayer[];
};

// Postgres guarantees no order without one, and netting gives a rounding
// remainder to the last share or payer it is handed.
const EXPENSE_PEOPLE = {
  shares: { orderBy: { id: "asc" } },
  payers: { orderBy: { id: "asc" } },
} as const;

/** A person on an expense with their amount, as a share or payer row holds it. */
export type PersonRow = Pick<
  ExpenseShare,
  "participantId" | "participantIdSnapshot" | "name" | "amount"
>;

/** Who paid what: the payer rows, else the one payer of the expense's columns. */
export function payersOf(row: ExpenseRow): PersonRow[] {
  if (row.payers.length > 0) return row.payers;
  return [
    {
      participantId: row.payerParticipantId,
      participantIdSnapshot: row.payerParticipantIdSnapshot,
      name: row.payerName,
      amount: row.amount,
    },
  ];
}

/** Entries as rows to write. Someone who has left has no row to point at. */
function toPersonRows(
  entries: PayerInput[],
  people: TripPeople
): PersonRow[] {
  return entries.map(({ participantId, amount }) => ({
    participantId: people.isCurrent(participantId) ? participantId : null,
    participantIdSnapshot: participantId,
    name: people.nameOf(participantId),
    amount,
  }));
}

/**
 * The expense's payer columns and the payer rows to create. `kept` rows are
 * stored already and come first; a single payer has no rows.
 */
function toPayerWrite(
  added: PayerInput[],
  people: TripPeople,
  kept: PersonRow[] = []
) {
  const rows = toPersonRows(added, people);
  const all = [...kept, ...rows];
  const [first] = all;
  return {
    columns: {
      payerParticipantId: first.participantId,
      payerParticipantIdSnapshot: first.participantIdSnapshot,
      payerName: first.name,
    },
    rows: all.length > 1 ? rows : [],
  };
}

/** A trip's live expenses, oldest entry first. */
export function findExpenses(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<ExpenseRow[]> {
  return client.expense.findMany({
    where: { tripId, deletedBy: null },
    include: EXPENSE_PEOPLE,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * The category name on each of a trip's expenses, deleted ones included, oldest
 * entry first.
 */
export async function findCategoryUses(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<{ category: string; live: boolean }[]> {
  const rows = await client.expense.findMany({
    where: { tripId },
    select: { category: true, deletedBy: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map((row) => ({
    category: row.category,
    live: row.deletedBy === null,
  }));
}

/**
 * Writes `name` over every spelling of `key` on a trip's expenses. The expense's
 * version and last editor are left alone.
 */
export async function rewriteCategory(
  tx: Prisma.TransactionClient,
  tripId: string,
  key: string,
  name: string
): Promise<void> {
  const spellings = (await findCategoryUses(tx, tripId))
    .map((use) => use.category)
    .filter((category) => categoryKey(category) === key);
  if (spellings.length === 0) return;
  await tx.expense.updateMany({
    where: { tripId, category: { in: spellings } },
    data: { category: name },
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
    include: EXPENSE_PEOPLE,
  });
  if (expense === null || expense.tripId !== tripId) {
    return { status: "unknown" };
  }
  return { status: expense.deletedBy === null ? "live" : "deleted", expense };
}

/** The expense a retry key recorded, deleted or not. */
export function findExpenseByRetryKey(
  client: Prisma.TransactionClient,
  tripId: string,
  retryKey: string
): Promise<ExpenseRow | null> {
  return client.expense.findUnique({
    where: { tripId_retryKey: { tripId, retryKey } },
    include: EXPENSE_PEOPLE,
  });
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
    payers: payersOf(row).map((payer) => ({
      participantId: payer.participantIdSnapshot,
      amount: payer.amount,
    })),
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
  const asShare = (person: PersonRow) => ({
    participantId: person.participantIdSnapshot,
    name: person.name,
    amount: person.amount,
  });
  const payers = payersOf(shown).map(asShare);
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
    payerParticipantId: payers[0].participantId,
    payerName: payers[0].name,
    payers,
    shares: shown.shares.map(asShare),
    version: shown.version,
    evenSplit: shown.evenSplit,
    ...(editedByName !== null ? { editedByName } : {}),
  };
}

/** A new expense with its shares and payers, in one nested write. */
export function createExpense(
  tx: Prisma.TransactionClient,
  tripId: string,
  input: ExpenseInput,
  people: TripPeople,
  retryKey?: string
): Promise<ExpenseRow> {
  const { description, shares, payers, ...fields } = input;
  const paid = toPayerWrite(payers, people);
  return tx.expense.create({
    data: {
      tripId,
      retryKey,
      ...fields,
      ...(description !== "" ? { description } : {}),
      ...paid.columns,
      wholeUnits: true,
      shares: { create: toPersonRows(shares, people) },
      payers: { create: paid.rows },
    },
    include: EXPENSE_PEOPLE,
  });
}

// Departed rows stay as they are stored; every other row is deleted and the
// entries of `next` for other people are to take their place. Deleted first, so
// the delete cannot take the new rows with it.
async function keepDeparted<
  R extends { id: string; participantIdSnapshot: string | null },
>(
  people: TripPeople,
  stored: R[],
  next: PayerInput[],
  deleteAllBut: (ids: string[]) => Promise<unknown>
): Promise<{ kept: R[]; added: PayerInput[] }> {
  const kept = stored.filter((row) =>
    people.isDeparted(row.participantIdSnapshot)
  );
  const keptIds = new Set(kept.map((row) => row.participantIdSnapshot));
  await deleteAllBut(kept.map((row) => row.id));
  const added = next.filter((s) => !keptIds.has(s.participantId));
  return { kept, added };
}

// The payer columns and rows to write for new payers. One payer has no rows.
async function replacePayers(
  tx: Prisma.TransactionClient,
  row: ExpenseRow,
  payers: PayerInput[],
  people: TripPeople
) {
  const { kept, added } = await keepDeparted(people, row.payers, payers, (ids) =>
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
  const { added } = await keepDeparted(people, row.shares, shares, (ids) =>
    tx.expenseShare.deleteMany({
      where: { expenseId: row.id, id: { notIn: ids } },
    })
  );
  return { create: toPersonRows(added, people) };
}

/** Writes `next` as a new version of the expense. */
export async function updateExpense(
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
    row.shares.some((s) => people.isDeparted(s.participantIdSnapshot)) ||
    stored.payers.some((p) => people.isDeparted(p.participantId));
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
