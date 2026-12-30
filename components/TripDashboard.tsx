"use client";

import {
  BudgetSection,
  CategorySection,
  RecentExpenses,
  TotalSection,
} from "@/components/DashboardSections";
import { formatAmount, formatMoney } from "@/lib/money";
import { tripFigures } from "@/lib/tripDashboard";
import type {
  Category,
  SharedExpense,
  SharedTripDetails,
  TripRate,
} from "@/lib/types";

// The dashboard of one shared trip, the same for its owner and its members.
export default function TripDashboard({
  shareToken,
  trip,
  expenses,
  rates,
  categories,
}: {
  shareToken: string;
  trip: SharedTripDetails;
  expenses: SharedExpense[];
  rates: TripRate[];
  categories: Category[];
}) {
  const { currency, budget } = trip;
  const { total, remaining, categoryTotals, byCurrency, missingCurrencies } =
    tripFigures(trip, expenses, rates, categories);
  const isIncomplete = missingCurrencies.length > 0;
  const isOverBudget = remaining !== null && remaining < 0;

  return (
    <>
      <TotalSection
        currency={currency}
        amountText={formatAmount(total, currency)}
        currencyLines={byCurrency.map((line) =>
          formatMoney(line.amount, line.currency)
        )}
        missingCurrencies={missingCurrencies}
      />
      {budget !== undefined && remaining !== null && (
        <BudgetSection
          spentShare={Math.min(
            Math.max((budget - remaining) / (budget || 1), 0),
            1
          )}
          isOverBudget={isOverBudget}
          remainingText={formatMoney(remaining, currency)}
          budgetText={formatMoney(budget, currency)}
          warnings={[
            ...(isOverBudget ? ["Over budget."] : []),
            ...(isIncomplete ? ["Remaining budget is incomplete."] : []),
          ]}
        />
      )}
      {categoryTotals.length > 0 && (
        <CategorySection
          categoryTotals={categoryTotals.map((entry) => ({
            ...entry,
            amountText: formatMoney(entry.amount, currency),
          }))}
          warning={
            isIncomplete ? "Category totals are incomplete." : undefined
          }
        />
      )}
      <RecentExpenses
        rows={expenses.map((expense) => ({
          id: expense.id,
          href: `/trips/${shareToken}/expenses/${expense.id}`,
          date: expense.date,
          category: expense.category,
          amountText: formatMoney(expense.amount, expense.currency),
        }))}
        emptyText="No expenses recorded yet."
      />
    </>
  );
}
