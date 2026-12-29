// Server only: a trip's balances and rates, from what is stored.
import type { Prisma, Trip } from "@prisma/client";
import { compareBalanceLines, getTripBalances } from "@/lib/balances";
import type { BalanceExpenseInput, BalanceSettlementInput } from "@/lib/balances";
import { getCurrenciesNeedingRates } from "@/lib/currency";
import { findExpenses, payersOf, type ExpenseRow } from "@/lib/expenseRecord";
import { loadTripPeople } from "@/lib/tripPeople";
import type { TripBalancesResult, TripRates } from "@/lib/types";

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

export async function loadTripBalances(
  client: Prisma.TransactionClient,
  trip: Trip
): Promise<TripBalancesResult> {
  const expenses = await findExpenses(client, trip.id);

  const rates = await client.exchangeRate.findMany({
    where: { tripId: trip.id },
  });

  const settlements = await client.settlement.findMany({
    where: { tripId: trip.id },
  });

  // Read the snapshot columns rather than the live foreign keys: a departed
  // participant's FK is null but their snapshot survives.
  const balanceExpenses: BalanceExpenseInput[] = expenses.map((expense) => ({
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
  }));

  const balanceSettlements: BalanceSettlementInput[] = settlements.map((s) => ({
    fromId: s.fromId,
    toId: s.toId,
    amount: s.amount,
  }));

  const result = getTripBalances(
    balanceExpenses,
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

  return { ...result, lines };
}
