"use client";

// The sections of a trip dashboard, solo and shared. They take prepared text and
// marks, not trips.
import { useState } from "react";
import Link from "next/link";
import CategoryPieChart, {
  type CategoryEntry,
} from "@/components/CategoryPieChart";
import { EXPENSE_BATCH_SIZE, RECENT_EXPENSE_LIMIT } from "@/lib/expenses";

export function TotalSection({
  currency,
  amountText,
  currencyLines,
  missingCurrencies,
}: {
  currency: string;
  amountText: string;
  // One line per currency spent.
  currencyLines: string[];
  // Non-empty means the total is incomplete.
  missingCurrencies: string[];
}) {
  return (
    <section className="flex flex-col gap-1 rounded-[0.875rem] bg-(--panel) p-5 text-(--panel-foreground)">
      <h2 className="text-sm font-medium text-(--panel-muted)">Total spending</h2>
      <p className="font-mono text-4xl leading-tight font-semibold tracking-tighter break-words">
        <span className="text-xl font-medium tracking-normal text-(--panel-muted)">
          {currency}{" "}
        </span>
        {amountText}
      </p>
      {currencyLines.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-(--panel-muted)/25 pt-3 text-sm text-(--panel-muted)">
          {currencyLines.map((line) => (
            <li key={line} className="font-mono">
              {line}
            </li>
          ))}
        </ul>
      )}
      {missingCurrencies.length > 0 && (
        <p role="status" className="mt-2 text-sm font-medium text-(--panel-warning)">
          Converted total is incomplete. Missing a rate for{" "}
          {missingCurrencies.join(", ")}.
        </p>
      )}
    </section>
  );
}

export function BudgetSection({
  spentShare,
  isOverBudget,
  remainingText,
  budgetText,
  warnings,
}: {
  // How much of the budget is gone, 0 to 1, for the bar. Null draws no bar.
  spentShare: number | null;
  isOverBudget: boolean;
  remainingText: string | null;
  budgetText: string;
  warnings: string[];
}) {
  return (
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
      {remainingText !== null && (
        <p
          className={`font-mono font-semibold break-words ${isOverBudget ? "text-(--danger)" : ""}`}
        >
          Remaining: {remainingText}
        </p>
      )}
      {warnings.map((warning) => (
        <p key={warning} role="status" className="text-sm font-medium text-(--warning)">
          {warning}
        </p>
      ))}
      <p className="font-mono text-sm break-words text-(--muted)">Budget: {budgetText}</p>
    </section>
  );
}

export function CategorySection({
  categoryTotals,
  warning,
}: {
  categoryTotals: CategoryEntry[];
  warning?: string;
}) {
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="section-title">Spending by category</h2>
      <CategoryPieChart categoryTotals={categoryTotals} />
      {warning && (
        <p role="status" className="text-sm font-medium text-(--warning)">
          {warning}
        </p>
      )}
    </section>
  );
}

function ShowMoreControls({
  total,
  visibleCount,
  onChange,
}: {
  total: number;
  visibleCount: number;
  onChange: (count: number) => void;
}) {
  const hasMore = visibleCount < total;
  const hasLess = visibleCount > RECENT_EXPENSE_LIMIT;
  if (!hasMore && !hasLess) return null;

  return (
    <div className="flex justify-center gap-2">
      {hasMore && (
        <button
          type="button"
          className="btn-text"
          onClick={() =>
            onChange(Math.min(visibleCount + EXPENSE_BATCH_SIZE, total))
          }
        >
          Show more
        </button>
      )}
      {hasLess && (
        <button
          type="button"
          className="btn-text"
          onClick={() => onChange(RECENT_EXPENSE_LIMIT)}
        >
          Show less
        </button>
      )}
    </div>
  );
}

export function RecentExpenses({
  rows,
  emptyText,
}: {
  // Every expense, in the order shown.
  rows: {
    id: string;
    href: string;
    date: string;
    category: string;
    amountText: string;
  }[];
  emptyText: string;
}) {
  const [visibleCount, setVisibleCount] = useState(RECENT_EXPENSE_LIMIT);

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="section-title">Recent transactions</h2>
      {rows.length === 0 ? (
        <p className="empty-state">{emptyText}</p>
      ) : (
        <ul className="list-card">
          {rows.slice(0, visibleCount).map((row) => (
            <li key={row.id}>
              <Link href={row.href} className="row">
                {/* Date first in the markup, second on screen: the category is what people scan for. */}
                <span className="flex min-w-0 flex-col-reverse">
                  <span className="font-mono text-xs text-(--muted)">{row.date}</span>
                  <span className="sr-only"> · </span>
                  <span className="truncate font-medium">{row.category}</span>
                </span>
                <span className="shrink-0 font-mono font-medium">{row.amountText}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ShowMoreControls
        total={rows.length}
        visibleCount={visibleCount}
        onChange={setVisibleCount}
      />
    </section>
  );
}
