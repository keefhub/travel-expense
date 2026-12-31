// The figures of a shared trip's dashboard. An expense without a usable rate is
// left out and its currency reported as missing; lib/currency.ts's usableRate
// decides whether a rate is usable. Pure.
import {
  getExpenseTotalsByCurrency,
  usableRate,
  type CategoryTotal,
  type CurrencyTotal,
} from "@/lib/currency";
import { fromUnits, toUnits } from "@/lib/money";
import { categoryGroupNames } from "@/lib/tripCategories";
import type {
  Category,
  SharedExpense,
  SharedTripDetails,
  TripRate,
} from "@/lib/types";

export function tripFigures(
  trip: Pick<SharedTripDetails, "currency" | "budget">,
  expenses: SharedExpense[], // in the server's order
  rates: TripRate[],
  categories: Category[]
): {
  total: number;
  remaining: number | null;
  categoryTotals: CategoryTotal[];
  byCurrency: CurrencyTotal[];
  missingCurrencies: string[];
} {
  const groups = categoryGroupNames(
    expenses.map((expense) => expense.category),
    categories
  );
  const categoryUnits = new Map<string, number>();
  const missing = new Set<string>();
  let totalUnits = 0;

  for (const expense of expenses) {
    const rate = usableRate(rates, expense.currency, trip.currency);
    if (rate === null) {
      missing.add(expense.currency);
      continue;
    }
    // Each expense is rounded before it is added.
    const units = toUnits(expense.amount * rate, trip.currency);
    const group = groups.get(expense.category) ?? expense.category;
    totalUnits += units;
    categoryUnits.set(group, (categoryUnits.get(group) ?? 0) + units);
  }

  const total = fromUnits(totalUnits, trip.currency);
  // Not finite for a budget stored before the limit that is too large to count.
  const budgetUnits = toUnits(trip.budget ?? 0, trip.currency);

  return {
    total,
    remaining:
      trip.budget === undefined
        ? null
        : Number.isFinite(budgetUnits)
          ? fromUnits(budgetUnits - totalUnits, trip.currency)
          : trip.budget - total,
    categoryTotals: Array.from(categoryUnits, ([category, units]) => ({
      category,
      amount: fromUnits(units, trip.currency),
    })).sort(
      (a, b) => b.amount - a.amount || a.category.localeCompare(b.category)
    ),
    byCurrency: getExpenseTotalsByCurrency(expenses),
    missingCurrencies: Array.from(missing).sort(),
  };
}
