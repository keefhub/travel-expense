"use client";

import Link from "next/link";
import type { Trip } from "@/lib/types";
import { getExpenses, getExchangeRates } from "@/lib/storage";
import { calculateTripDurationDays } from "@/lib/trip";
import {
  getExpenseTotalsByCurrency,
  getConvertedTotals,
  getRemainingBudget,
  getCategoryTotals,
} from "@/lib/currency";
import { getRecentExpenses } from "@/lib/expenses";
import {
  BudgetSection,
  CategorySection,
  RecentExpenses,
  TotalSection,
} from "@/components/DashboardSections";
import Skeleton from "@/components/Skeleton";

// One column on a phone; from `lg`, the totals sit beside the transactions.
const LAYOUT =
  "mx-auto grid w-full max-w-xl gap-5 px-4 pt-6 pb-8 lg:max-w-5xl lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-x-8";

/** Shaped like the real dashboard, so the entry point never paints blank on a cold load. */
export function DashboardSkeleton() {
  return (
    <div className={LAYOUT}>
      <div className="flex flex-col gap-2 lg:col-span-2">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-5 w-64" />
      </div>
      <Skeleton className="h-44 w-full rounded-[0.875rem]" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-64 w-full rounded-[0.875rem]" />
      </div>
    </div>
  );
}

export default function Dashboard({
  trip,
  showSavedMessage,
}: {
  trip: Trip;
  showSavedMessage: boolean;
}) {
  const durationDays = calculateTripDurationDays(trip.startDate, trip.endDate);

  // Plain synchronous storage reads, not useSyncExternalStore: this component is only ever
  // mounted by app/page.tsx after ITS useSyncExternalStore gate has already resolved past
  // `undefined`/`null`, so there is no server render or hydration pass of Dashboard itself
  // to mismatch. Do not "fix" this with useEffect — that would add a data pop-in flash.
  const expenses = getExpenses();
  const rates = getExchangeRates();
  const currencyTotals = getExpenseTotalsByCurrency(expenses);
  const convertedTotals = getConvertedTotals(
    currencyTotals,
    trip.currency,
    rates,
  );
  const remainingBudget =
    trip.budget !== undefined
      ? getRemainingBudget(trip.budget, convertedTotals)
      : null;
  const categoryTotals = getCategoryTotals(
    expenses,
    trip.currency,
    rates,
  ).categoryTotals;
  const recentRows = getRecentExpenses(expenses, expenses.length).map(
    (expense) => ({
      id: expense.id,
      href: `/expenses/${expense.id}`,
      date: expense.date,
      category: expense.category,
      amountText: `${expense.currency} ${expense.amount.toFixed(2)}`,
    }),
  );

  // How much of the budget is gone, for the bar. The figures beside it say the same in words.
  const spentShare =
    trip.budget !== undefined && remainingBudget !== null
      ? Math.min(Math.max((trip.budget - remainingBudget) / (trip.budget || 1), 0), 1)
      : null;
  const isOverBudget = remainingBudget !== null && remainingBudget < 0;

  return (
    <div className={LAYOUT}>
      <div className="flex flex-col gap-4 lg:col-span-2">
        {showSavedMessage && (
          <p role="status" className="notice notice-success">
            Expense saved.
          </p>
        )}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-medium text-(--muted)">Home</h1>
            <p className="text-sm text-(--muted)">
              <span className="page-title block text-(--foreground)">
                Trip to {trip.destinationCountry}
              </span>{" "}
              <span className="mt-1 block">
                ({trip.startDate} to {trip.endDate}, {durationDays}{" "}
                {durationDays === 1 ? "day" : "days"})
              </span>
            </p>
          </div>
          <Link href="/trip/edit" className="btn-secondary shrink-0">
            Edit trip
          </Link>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <TotalSection
          currency={trip.currency}
          amountText={convertedTotals.convertedTotal.toFixed(2)}
          currencyLines={currencyTotals.map(
            (total) => `${total.currency} ${total.amount.toFixed(2)}`,
          )}
          missingCurrencies={convertedTotals.missingCurrencies}
        />

        {trip.budget !== undefined && (
          <BudgetSection
            spentShare={spentShare}
            isOverBudget={isOverBudget}
            remainingText={
              remainingBudget !== null
                ? `${trip.currency} ${remainingBudget.toFixed(2)}`
                : null
            }
            budgetText={`${trip.currency} ${trip.budget.toFixed(2)}`}
            warnings={
              remainingBudget === null
                ? ["Remaining budget cannot be fully calculated yet."]
                : []
            }
          />
        )}

        {categoryTotals.length > 0 && (
          <CategorySection categoryTotals={categoryTotals} />
        )}
      </div>

      <RecentExpenses
        rows={recentRows}
        emptyText="No expenses recorded yet. Add one from the Add Expense tab."
      />
    </div>
  );
}
