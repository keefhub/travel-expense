import type { Trip, Expense } from "@/lib/types";
import type { SaveResult } from "@/lib/storage";
import { getSupportedCurrencies } from "./countries";

export interface ExpenseFormValues {
  amount: string;
  currency: string;
  category: string;
  date: string;
  paymentMethod: string;
  location: string;
  description: string;
}

export const PAYMENT_METHODS: readonly string[] = [
  "Cash",
  "Credit Card",
  "Debit Card",
  "Mobile Payment",
  "Other",
];

export const EXPENSE_SAVED_FLAG_KEY = "travel-expense:expense-saved";

export const MAX_EXPENSE_AMOUNT = 999999999;

export const EXPENSE_LIMIT_MESSAGE = `Enter an amount of ${MAX_EXPENSE_AMOUNT.toLocaleString("en-US")} or less.`;

export function getInitialExpenseFormValues(
  trip: Pick<Trip, "currency">,
  today: string,
): ExpenseFormValues {
  return {
    amount: "",
    currency: trip.currency,
    category: "",
    date: today,
    paymentMethod: "",
    location: "",
    description: "",
  };
}

export interface ExpenseValidationResult {
  errors: Partial<Record<keyof ExpenseFormValues, string>>;
  warnings: Partial<Record<keyof ExpenseFormValues, string>>;
}

export function validateExpenseForm(
  values: ExpenseFormValues,
  trip: { startDate: string; endDate: string },
  categoryNames: string[],
): ExpenseValidationResult {
  const errors: ExpenseValidationResult["errors"] = {};
  const warnings: ExpenseValidationResult["warnings"] = {};

  const trimmedAmount = values.amount.trim();
  if (trimmedAmount === "") {
    errors.amount = "Enter an amount.";
  } else {
    const parsed = Number(trimmedAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.amount = "Enter an amount greater than 0.";
    } else if (parsed > MAX_EXPENSE_AMOUNT) {
      errors.amount = EXPENSE_LIMIT_MESSAGE;
    }
  }

  if (!getSupportedCurrencies().includes(values.currency)) {
    errors.currency = "Select a valid currency.";
  }

  if (!categoryNames.includes(values.category)) {
    errors.category = "Select a valid category.";
  }

  if (values.date.trim() === "") {
    errors.date = "Enter a date.";
  } else if (values.date < trip.startDate || values.date > trip.endDate) {
    warnings.date = "This date is outside your trip dates.";
  }

  if (!PAYMENT_METHODS.includes(values.paymentMethod)) {
    errors.paymentMethod = "Select a valid payment method.";
  }

  if (values.location.trim() === "") {
    errors.location = "Enter a location.";
  }

  return { errors, warnings };
}

export type SubmitExpenseResult =
  | { status: "invalid"; errors: ExpenseValidationResult["errors"] }
  | { status: "saved"; expense: Expense }
  | { status: "storage-error"; error: string };

export function submitExpense(
  values: ExpenseFormValues,
  trip: { startDate: string; endDate: string },
  categoryNames: string[],
  deps: {
    getExpenses: () => Expense[];
    saveExpenses: (expenses: Expense[]) => SaveResult;
    generateId: () => string;
  },
): SubmitExpenseResult {
  const { errors } = validateExpenseForm(values, trip, categoryNames);
  if (Object.keys(errors).length > 0) {
    return { status: "invalid", errors };
  }

  const trimmedDescription = values.description.trim();
  const expense: Expense = {
    id: deps.generateId(),
    amount: Number(values.amount.trim()),
    currency: values.currency,
    category: values.category,
    date: values.date,
    paymentMethod: values.paymentMethod,
    location: values.location.trim(),
    ...(trimmedDescription !== "" ? { description: trimmedDescription } : {}),
  };

  const result = deps.saveExpenses([...deps.getExpenses(), expense]);
  if (!result.ok) {
    return { status: "storage-error", error: result.error };
  }

  return { status: "saved", expense };
}

export const RECENT_EXPENSE_LIMIT = 5;

export const EXPENSE_BATCH_SIZE = 10;

export function getRecentExpenses(
  expenses: Expense[],
  limit: number = RECENT_EXPENSE_LIMIT,
): Expense[] {
  return [...expenses]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}
