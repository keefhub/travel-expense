// The figures of a shared trip's dashboard, and the one statement of how its
// expenses are converted and when a figure is incomplete. Pure.
import {
  getExpenseTotalsByCurrency,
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
    const rate =
      expense.currency === trip.currency
        ? 1
        : rates.find((r) => r.currency === expense.currency)?.rate;
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      missing.add(expense.currency);
      continue;
    }
    // Each expense is rounded before it is added.
    const units = toUnits(expense.amount * rate, trip.currency);
    const group = groups.get(expense.category) ?? expense.category;
    totalUnits += units;
    categoryUnits.set(group, (categoryUnits.get(group) ?? 0) + units);
  }

  return {
    total: fromUnits(totalUnits, trip.currency),
    remaining:
      trip.budget === undefined
        ? null
        : fromUnits(
            toUnits(trip.budget, trip.currency) - totalUnits,
            trip.currency
          ),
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
