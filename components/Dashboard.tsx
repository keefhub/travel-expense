"use client";

import { useState } from "react";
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
import {
  getRecentExpenses,
  RECENT_EXPENSE_LIMIT,
  EXPENSE_BATCH_SIZE,
} from "@/lib/expenses";
import CategoryPieChart from "@/components/CategoryPieChart";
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
  const [visibleCount, setVisibleCount] = useState(RECENT_EXPENSE_LIMIT);
  const recentExpenses = getRecentExpenses(expenses, visibleCount);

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
        <section className="flex flex-col gap-1 rounded-[0.875rem] bg-(--panel) p-5 text-(--panel-foreground)">
          <h2 className="text-sm font-medium text-(--panel-muted)">Total spending</h2>
          <p className="font-mono text-4xl leading-tight font-semibold tracking-tighter break-words">
            <span className="text-xl font-medium tracking-normal text-(--panel-muted)">
              {trip.currency}{" "}
            </span>
            {convertedTotals.convertedTotal.toFixed(2)}
          </p>
          {currencyTotals.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-(--panel-muted)/25 pt-3 text-sm text-(--panel-muted)">
              {currencyTotals.map((total) => (
                <li key={total.currency} className="font-mono">
                  {total.currency} {total.amount.toFixed(2)}
                </li>
              ))}
            </ul>
          )}
          {!convertedTotals.isComplete && (
            <p role="status" className="mt-2 text-sm font-medium text-(--panel-warning)">
              Converted total is incomplete. Missing a rate for{" "}
              {convertedTotals.missingCurrencies.join(", ")}.
            </p>
          )}
        </section>

        {trip.budget !== undefined && (
          <section className="card flex flex-col gap-2">
            <h2 className="section-title">Budget</h2>
            {spentShare !== null && (
              <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-(--border)">
                <div
                  className={`h-full rounded-full ${isOverBudget ? "bg-(--danger)" : "bg-(--accent)"}`}
                  style={{ width: `${spentShare * 100}%` }}
                />
              </div>
            )}
            {remainingBudget !== null ? (
              <p
                className={`font-mono font-semibold break-words ${isOverBudget ? "text-(--danger)" : ""}`}
              >
                Remaining: {trip.currency} {remainingBudget.toFixed(2)}
              </p>
            ) : (
              <p role="status" className="text-sm font-medium text-(--warning)">
                Remaining budget cannot be fully calculated yet.
              </p>
            )}
            <p className="font-mono text-sm break-words text-(--muted)">
              Budget: {trip.currency} {trip.budget.toFixed(2)}
            </p>
          </section>
        )}

        {categoryTotals.length > 0 && (
          <section className="card flex flex-col gap-3">
            <h2 className="section-title">Spending by category</h2>
            <CategoryPieChart categoryTotals={categoryTotals} />
          </section>
        )}
      </div>

      <section className="flex min-w-0 flex-col gap-3">
        <h2 className="section-title">Recent transactions</h2>
        {recentExpenses.length === 0 ? (
          <p className="empty-state">
            No expenses recorded yet. Add one from the Add Expense tab.
          </p>
        ) : (
          <ul className="list-card">
            {recentExpenses.map((expense) => (
              <li key={expense.id}>
                <Link href={`/expenses/${expense.id}`} className="row">
                  {/* Date first in the markup, second on screen: the category is what people scan for. */}
                  <span className="flex min-w-0 flex-col-reverse">
                    <span className="font-mono text-xs text-(--muted)">{expense.date}</span>
                    <span className="sr-only"> · </span>
                    <span className="truncate font-medium">{expense.category}</span>
                  </span>
                  <span className="shrink-0 font-mono font-medium">
                    {expense.currency} {expense.amount.toFixed(2)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {(visibleCount < expenses.length || visibleCount > RECENT_EXPENSE_LIMIT) && (
          <div className="flex justify-center gap-2">
            {visibleCount < expenses.length && (
              <button
                type="button"
                className="btn-text"
                onClick={() =>
                  setVisibleCount(
                    Math.min(visibleCount + EXPENSE_BATCH_SIZE, expenses.length),
                  )
                }
              >
                Show more
              </button>
            )}
            {visibleCount > RECENT_EXPENSE_LIMIT && (
              <button
                type="button"
                className="btn-text"
                onClick={() => setVisibleCount(RECENT_EXPENSE_LIMIT)}
              >
                Show less
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
