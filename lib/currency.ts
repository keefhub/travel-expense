import { readDecimal, writingProblem } from "@/lib/money";
import type { Expense } from "@/lib/types";

export interface CurrencyTotal {
  currency: string;
  amount: number;
}

export function getExpenseTotalsByCurrency(
  expenses: Pick<Expense, "currency" | "amount">[]
): CurrencyTotal[] {
  const totals = new Map<string, number>();
  for (const expense of expenses) {
    totals.set(expense.currency, (totals.get(expense.currency) ?? 0) + expense.amount);
  }
  return Array.from(totals.entries())
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export const MAX_EXCHANGE_RATE = 1_000_000;

// The one rule for a usable rate: what an amount in `currency` is multiplied by
// to be in the trip currency, or null when there is nothing to convert it with.
// One stored before the limit and above it would make no sense of any amount.
export function usableRate(
  rates: { currency: string; rate: number | null }[],
  currency: string,
  tripCurrency: string
): number | null {
  if (currency === tripCurrency) return 1;
  const rate = rates.find((r) => r.currency === currency)?.rate;
  return typeof rate === "number" && rate > 0 && rate <= MAX_EXCHANGE_RATE
    ? rate
    : null;
}

export function validateExchangeRateInput(
  currency: string,
  rateInput: string,
  tripCurrency: string
): { error?: string } {
  if (currency === "") {
    return { error: "Select a currency." };
  }

  if (currency === tripCurrency) {
    return { error: "Exchange rate is not needed for the trip's own currency." };
  }

  const trimmed = rateInput.trim();
  if (trimmed === "") {
    return { error: "Enter an exchange rate." };
  }

  const writing = writingProblem(trimmed);
  if (writing !== null) {
    return { error: writing };
  }

  const parsed = readDecimal(trimmed);
  if (!(parsed > 0)) {
    return { error: "Enter an exchange rate greater than 0." };
  }

  if (parsed > MAX_EXCHANGE_RATE) {
    return {
      error: `Enter an exchange rate of ${MAX_EXCHANGE_RATE.toLocaleString("en-US")} or less.`,
    };
  }

  return {};
}

export interface CategoryTotal {
  category: string;
  amount: number;
}

// Despite the name, this returns every non-trip currency in use, including ones that
// already have a saved rate — the currency selector needs the full in-use set so an
// existing rate can still be found and edited (BR-007-05/06), not just currencies that
// are still missing one. Named for its primary purpose (surfacing what needs attention),
// not as a promise to exclude already-rated currencies.
export function getCurrenciesNeedingRates(
  expenses: { currency: string }[],
  tripCurrency: string
): string[] {
  const currencies = new Set(expenses.map((e) => e.currency));
  currencies.delete(tripCurrency);
  return Array.from(currencies).sort();
}
