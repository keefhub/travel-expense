// The CSV files of the expenses. Imports at runtime by relative path only, so a
// test can load it in plain Node.
import type { Expense, SharedExpense, SharedExpenseShare } from "@/lib/types";
import { formatAmount, formatMoney } from "./money";

const EXPENSE_HEADER = [
  "Date",
  "Category",
  "Currency",
  "Amount",
  "Payment Method",
  "Location",
  "Description",
];

// The only place a cell is guarded and quoted. The apostrophe stops a
// spreadsheet from running typed text as a formula. One that separates cells with
// ";" also starts a cell after each ";" and line break inside a value, where a
// quote would hide the formula from the guard.
function csvCell(value: string): string {
  const inner = value.replace(/(;|\r\n?|\n)( *)(?=[=+\-@\t"])/g, "$1$2'");
  const guarded = /^[=+\-@\t\r\n]/.test(value) ? `'${inner}` : inner;
  return /[",\r\n]/.test(guarded)
    ? `"${guarded.replace(/"/g, '""')}"`
    : guarded;
}

// Starts with a byte order mark, so a spreadsheet reads the file as UTF-8.
export function csvOf(header: string[], rows: string[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}`;
}

export function expenseCells(expense: Expense | SharedExpense): string[] {
  return [
    expense.date,
    expense.category,
    expense.currency,
    formatAmount(expense.amount, expense.currency),
    expense.paymentMethod,
    expense.location,
    expense.description ?? "",
  ];
}

function peopleCell(people: SharedExpenseShare[], currency: string): string {
  return people
    .map((person) => `${person.name} ${formatMoney(person.amount, currency)}`)
    .join("; ");
}

export function sharedExpensesCsv(expenses: SharedExpense[]): string {
  return csvOf(
    [...EXPENSE_HEADER, "Paid by", "Split among"],
    expenses.map((expense) => [
      ...expenseCells(expense),
      peopleCell(expense.payers, expense.currency),
      peopleCell(expense.shares, expense.currency),
    ])
  );
}

export function formatExpensesAsCsv(expenses: Expense[]): string {
  return csvOf(EXPENSE_HEADER, expenses.map(expenseCells));
}
