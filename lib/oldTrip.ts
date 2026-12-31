// The solo trip an earlier release left on this device: the one reader and eraser.
import { formatExpensesAsCsv } from "@/lib/export";
import { readSoloValues, removeSoloData } from "@/lib/storage";
import type { Expense, Trip } from "@/lib/types";

export type OldTrip =
  | { status: "none" }
  | { status: "unreadable" }
  | { status: "held"; trip: Trip | null; expenses: Expense[] };

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasStrings = (value: Fields, names: string[]) =>
  names.every((name) => typeof value[name] === "string");

const isListOf = (value: unknown, isItem: (item: Fields) => boolean) =>
  Array.isArray(value) && value.every((item) => isObject(item) && isItem(item));

const isTrip = (value: unknown): value is Trip =>
  isObject(value) &&
  hasStrings(value, ["destinationCountry", "currency", "startDate", "endDate"]) &&
  (value.budget === undefined || typeof value.budget === "number");

const isExpenses = (value: unknown): value is Expense[] =>
  isListOf(
    value,
    (item) =>
      hasStrings(item, ["id", "currency", "category", "date", "paymentMethod", "location"]) &&
      typeof item.amount === "number" &&
      (item.description === undefined || typeof item.description === "string")
  );

const isCategories = (value: unknown) =>
  isListOf(value, (item) => hasStrings(item, ["name"]));

const isRates = (value: unknown) =>
  isListOf(value, (item) => hasStrings(item, ["currency"]) && typeof item.rate === "number");

// An absent value reads as `fallback`; one that does not parse as undefined,
// which no shape check accepts.
function parse(raw: string | null, fallback: unknown): unknown {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function readOldTrip(): OldTrip {
  const values = readSoloValues();
  if (values === null) return { status: "none" };

  const trip = parse(values.trip, null);
  const expenses = parse(values.expenses, []);
  if ((trip !== null && !isTrip(trip)) || !isExpenses(expenses)) {
    return { status: "unreadable" };
  }
  if (trip === null && expenses.length === 0) return { status: "none" };

  if (!isCategories(parse(values.categories, [])) || !isRates(parse(values.exchangeRates, []))) {
    return { status: "unreadable" };
  }
  return { status: "held", trip, expenses };
}

export function oldTripCsv(expenses: Expense[]): string {
  return formatExpensesAsCsv(expenses);
}

export function eraseOldTrip(): { ok: true } | { ok: false; reason: "unreadable" | "failed" } {
  const { status } = readOldTrip();
  if (status === "unreadable") return { ok: false, reason: "unreadable" };
  if (status === "none") return { ok: true };
  return removeSoloData().ok ? { ok: true } : { ok: false, reason: "failed" };
}
