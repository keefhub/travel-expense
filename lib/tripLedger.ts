// Server only: a trip's balances and rates, from what is stored.
import type { Prisma, Settlement, Trip } from "@prisma/client";
import { compareBalanceLines, getTripBalances } from "@/lib/balances";
import type {
  BalanceExpenseInput,
  BalanceSettlementInput,
  TripBalancesData,
} from "@/lib/balances";
import { getCurrenciesNeedingRates } from "@/lib/currency";
import { findExpenses, payersOf, type ExpenseRow } from "@/lib/expenseRecord";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { loadTripPeople, type TripPeople } from "@/lib/tripPeople";
import type { SharedSettlement, TripRates } from "@/lib/types";

// A share whose person has left the trip: the live link is gone and the
// snapshot remains. The trip creator's share has neither and is never departed.
export function isDepartedShare(share: {
  participantId: string | null;
  participantIdSnapshot: string | null;
}): boolean {
  return share.participantId === null && share.participantIdSnapshot !== null;
}

export async function hasSettlement(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<boolean> {
  return (await client.settlement.findFirst({ where: { tripId } })) !== null;
}

// Stored amounts are in the trip currency or converted into it, so it stays once
// there is one.
export async function isCurrencyFixed(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<boolean> {
  if ((await client.expense.findFirst({ where: { tripId } })) !== null) {
    return true;
  }
  return hasSettlement(client, tripId);
}

// Every other currency of an expense or a saved rate, sorted by code.
export async function loadTripRates(
  client: Prisma.TransactionClient,
  trip: Trip
): Promise<TripRates> {
  const expenses = await findExpenses(client, trip.id);
  const saved = await client.exchangeRate.findMany({
    where: { tripId: trip.id },
  });
  const people = await loadTripPeople(client, trip.id);

  const rates = getCurrenciesNeedingRates(
    [...expenses, ...saved],
    trip.currency
  ).map((currency) => {
    const row = saved.find((r) => r.currency === currency);
    const setByName = row ? people.actorName(row.setBy) : null;
    return {
      currency,
      rate: row?.rate ?? null,
      ...(setByName !== null ? { setByName } : {}),
    };
  });

  return { tripCurrency: trip.currency, rates };
}

// Given only for an expense with several payers; one payer is netted from
// `payerId` alone.
function severalPayersOf(
  expense: ExpenseRow
): Pick<BalanceExpenseInput, "payers"> {
  const payers = payersOf(expense);
  if (payers.length < 2) return {};
  return {
    payers: payers.map((payer) => ({
      id: payer.participantIdSnapshot,
      name: payer.name,
      amount: payer.amount,
      departed: isDepartedShare(payer),
    })),
  };
}

// Read the snapshot columns rather than the live foreign keys: a departed
// participant's FK is null but their snapshot survives.
function toBalanceExpense(expense: ExpenseRow): BalanceExpenseInput {
  return {
    amount: expense.amount,
    currency: expense.currency,
    payerId: expense.payerParticipantIdSnapshot,
    payerName: expense.payerName,
    ...severalPayersOf(expense),
    wholeUnits: expense.wholeUnits,
    shares: expense.shares.map((share) => ({
      id: share.participantIdSnapshot,
      name: share.name,
      amount: share.amount,
      departed: isDepartedShare(share),
    })),
  };
}

// The names kept beside ids on expenses, for someone no record names any more.
function storedNamesOf(expenses: ExpenseRow[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const expense of expenses) {
    for (const row of [...payersOf(expense), ...expense.shares]) {
      if (row.participantIdSnapshot !== null) {
        names.set(row.participantIdSnapshot, row.name);
      }
    }
  }
  return names;
}

function toHistoryEntry(
  row: Settlement,
  people: TripPeople,
  storedNames: Map<string, string>
): SharedSettlement {
  const fromId = row.fromId ?? TRIP_CREATOR_ID;
  const toId = row.toId ?? TRIP_CREATOR_ID;
  const recordedByName = people.actorName(row.recordedBy);
  const undoneByName = people.actorName(row.undoneBy);
  return {
    id: row.id,
    fromId,
    fromName: people.nameOf(fromId, storedNames.get(fromId)),
    toId,
    toName: people.nameOf(toId, storedNames.get(toId)),
    amount: row.amount,
    recordedAt: row.createdAt.toISOString(),
    ...(recordedByName !== null ? { recordedByName } : {}),
    ...(row.undoneAt !== null && undoneByName !== null
      ? { undoneAt: row.undoneAt.toISOString(), undoneByName }
      : {}),
  };
}

// The balances and the settlement history, netted and listed from one read.
export async function loadBalancesReply(
  client: Prisma.TransactionClient,
  trip: Trip
): Promise<TripBalancesData> {
  const expenses = await findExpenses(client, trip.id);

  const rates = await client.exchangeRate.findMany({
    where: { tripId: trip.id },
  });

  const settlements = await client.settlement.findMany({
    where: { tripId: trip.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  const balanceSettlements: BalanceSettlementInput[] = settlements
    .filter((s) => s.undoneAt === null)
    .map((s) => ({ fromId: s.fromId, toId: s.toId, amount: s.amount }));

  const result = getTripBalances(
    expenses.map(toBalanceExpense),
    trip.currency,
    rates.map((r) => ({ currency: r.currency, rate: r.rate })),
    balanceSettlements
  );

  // Netting and matching use the stored names, so a rename cannot change who
  // owes whom. Only the finished lines take the current names.
  const people = await loadTripPeople(client, trip.id);
  const lines = result.lines
    .map((line) => ({
      ...line,
      fromName: people.nameOf(line.fromId, line.fromName),
      toName: people.nameOf(line.toId, line.toName),
    }))
    .sort(compareBalanceLines);

  const storedNames = storedNamesOf(expenses);

  return {
    balances: { ...result, lines },
    tripCurrency: trip.currency,
    settlements: settlements.map((row) =>
      toHistoryEntry(row, people, storedNames)
    ),
  };
}
