// Server only: a trip's balances and rates, from what is stored.
import type { Prisma, Settlement, Trip } from "@prisma/client";
import {
  compareBalanceLines,
  getTripBalances,
  getUnsettledTotals,
} from "@/lib/balances";
import type {
  BalanceExpenseInput,
  BalanceSettlementInput,
  TripBalancesData,
} from "@/lib/balances";
import { getCurrenciesNeedingRates } from "@/lib/currency";
import {
  findExpenses,
  payersOf,
  type ExpenseRow,
} from "@/lib/expenseRecord";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { ownerFieldOf } from "@/lib/tripOwner";
import { loadTripPeople, type TripPeople } from "@/lib/tripPeople";
import type {
  BalanceLine,
  SharedSettlement,
  TripRates,
  TripUnsettled,
} from "@/lib/types";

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
  const people = await loadTripPeople(client, trip);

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
  expense: ExpenseRow,
  people: TripPeople
): Pick<BalanceExpenseInput, "payers"> {
  const payers = payersOf(expense);
  if (payers.length < 2) return {};
  return {
    payers: payers.map((payer) => ({
      id: payer.participantIdSnapshot,
      name: payer.name,
      amount: payer.amount,
      departed: people.isDeparted(payer.participantIdSnapshot),
    })),
  };
}

// Read the snapshot columns rather than the live foreign keys: a departed
// participant's FK is null but their snapshot survives.
function toBalanceExpense(
  expense: ExpenseRow,
  people: TripPeople
): BalanceExpenseInput {
  return {
    amount: expense.amount,
    currency: expense.currency,
    payerId: expense.payerParticipantIdSnapshot,
    payerName: expense.payerName,
    ...severalPayersOf(expense, people),
    wholeUnits: expense.wholeUnits,
    shares: expense.shares.map((share) => ({
      id: share.participantIdSnapshot,
      name: share.name,
      amount: share.amount,
      departed: people.isDeparted(share.participantIdSnapshot),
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

// What balances are netted from: one read of everything stored.
async function loadLedger(client: Prisma.TransactionClient, trip: Trip) {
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

  const people = await loadTripPeople(client, trip);

  return {
    balanceExpenses: expenses.map((expense) =>
      toBalanceExpense(expense, people)
    ),
    rates: rates.map((r) => ({ currency: r.currency, rate: r.rate })),
    settlements,
    balanceSettlements,
    people,
    storedNames: storedNamesOf(expenses),
  };
}

// Netting and matching use the stored names, so a rename cannot change who owes
// whom. Only the finished lines take the current names.
function nameLines(
  lines: BalanceLine[],
  people: TripPeople,
  storedNames: Map<string, string>
): BalanceLine[] {
  const nameOf = (id: string, netted: string) =>
    people.nameOf(id, netted || storedNames.get(id));
  return lines
    .map((line) => ({
      ...line,
      fromName: nameOf(line.fromId, line.fromName),
      toName: nameOf(line.toId, line.toName),
    }))
    .sort(compareBalanceLines);
}

// The balances and the settlement history, netted and listed from one read.
export async function loadBalancesReply(
  client: Prisma.TransactionClient,
  trip: Trip
): Promise<TripBalancesData> {
  const { balanceExpenses, rates, balanceSettlements, ...ledger } =
    await loadLedger(client, trip);
  const { settlements, people, storedNames } = ledger;

  const result = getTripBalances(
    balanceExpenses,
    trip.currency,
    rates,
    balanceSettlements
  );

  return {
    balances: {
      ...result,
      lines: nameLines(result.lines, people, storedNames),
    },
    tripCurrency: trip.currency,
    settlements: settlements.map((row) =>
      toHistoryEntry(row, people, storedNames)
    ),
    ...ownerFieldOf(trip),
  };
}

// What deleting the trip would leave unpaid.
export async function loadUnsettledReply(
  client: Prisma.TransactionClient,
  trip: Trip
): Promise<TripUnsettled> {
  const { balanceExpenses, rates, balanceSettlements, people, storedNames } =
    await loadLedger(client, trip);

  const { missingCurrencies, totals } = getUnsettledTotals(
    balanceExpenses,
    trip.currency,
    rates,
    balanceSettlements
  );

  return {
    missingCurrencies,
    totals: totals.map(({ currency, lines }) => ({
      currency,
      lines: nameLines(lines, people, storedNames),
    })),
  };
}
