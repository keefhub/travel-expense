"use client";

import Link from "next/link";
import Chevron from "@/components/Chevron";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import type { TripViewer } from "@/lib/membership";
import { formatMoney } from "@/lib/money";
import { listSharedExpenses } from "@/lib/sharedExpenses";

function loadExpenses(viewer: TripViewer) {
  return listSharedExpenses(viewer.tripId, viewer.auth);
}

// Every expense of a shared trip, in the order the server gives them.
export default function SharedExpenseList({ token }: { token: string }) {
  const { state, reload } = useSharedTrip(token, loadExpenses);

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Expenses" state={state} onRetry={reload} />
    );
  }

  const base = `/trips/${token}/expenses`;

  return (
    <div className="page">
      <h1 className="page-title">Expenses</h1>
      {state.data.length === 0 ? (
        <>
          <p className="empty-state">No expenses yet.</p>
          <Link href={`${base}/new`} className="btn-primary">
            Record an expense
          </Link>
        </>
      ) : (
        <ul className="list-card">
          {state.data.map((expense) => (
            <li key={expense.id}>
              <Link href={`${base}/${expense.id}`} className="row">
                <span className="flex min-w-0 flex-1 flex-col break-words">
                  <span className="font-medium">{expense.category}</span>
                  <span className="font-mono text-sm text-(--muted)">
                    {expense.date}
                  </span>
                  <span className="text-sm text-(--muted)">
                    Paid by {expense.payers.map((p) => p.name).join(", ")}
                  </span>
                </span>
                <span className="min-w-0 text-right font-mono font-semibold break-words">
                  {formatMoney(expense.amount, expense.currency)}
                </span>
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
