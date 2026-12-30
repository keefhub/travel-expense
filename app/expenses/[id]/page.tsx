"use client";

import { use, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { Expense } from "@/lib/types";
import { getExpenses } from "@/lib/storage";
import { ExpenseHeading, FieldList } from "@/components/ExpenseSummary";

type ExpensesSnapshot = Expense[] | undefined;

function createExpensesStore() {
  let cached: ExpensesSnapshot;
  let hasRead = false;

  return {
    subscribe(): () => void {
      return () => {};
    },
    getSnapshot(): ExpensesSnapshot {
      if (!hasRead) {
        cached = getExpenses();
        hasRead = true;
      }
      return cached;
    },
    getServerSnapshot(): ExpensesSnapshot {
      return undefined;
    },
  };
}

export default function ExpenseDetailPage(props: PageProps<"/expenses/[id]">) {
  const { id } = use(props.params);
  const [store] = useState(createExpensesStore);
  const expenses = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );

  if (expenses === undefined) {
    return null;
  }

  const expense = expenses.find((e) => e.id === id);

  if (!expense) {
    return (
      <div className="page">
        <p className="empty-state">Expense not found.</p>
        <Link href="/" className="link self-start">
          Back to home
        </Link>
      </div>
    );
  }

  const fields: { label: string; value: string; mono?: boolean }[] = [
    { label: "Category", value: expense.category },
    { label: "Date", value: expense.date, mono: true },
    { label: "Payment method", value: expense.paymentMethod },
    { label: "Location", value: expense.location },
    { label: "Description", value: expense.description ?? "No description entered." },
  ];

  return (
    <div className="page">
      <ExpenseHeading currency={expense.currency} amount={expense.amount.toFixed(2)} />
      <FieldList fields={fields} />
      <Link href="/" className="link self-start">
        Back to home
      </Link>
    </div>
  );
}
