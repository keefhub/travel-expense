// Server only: the fields of an expense request body.
import { MAX_EXPENSE_AMOUNT } from "@/lib/expenses";
import { amountProblem, wholeAmountsMessage } from "@/lib/money";
import { readAmount, readDate, readText } from "@/lib/requestBody";
import {
  TRIP_CREATOR_ID,
  checkExpenseMoney,
  hasAtMostCents,
  isPayerAmount,
  sameMoney,
  samePayers,
  type PayerInput,
  type ShareInput,
} from "@/lib/sharedExpenses";
import { MAX_CATEGORY_LENGTH, categoryKey } from "@/lib/tripCategories";
import { refuse } from "@/lib/tripErrors";

export interface ExpenseInput {
  amount: number;
  currency: string;
  category: string;
  date: Date;
  paymentMethod: string;
  location: string;
  description: string; // "" = none
  payers: PayerInput[]; // at least one
  shares: ShareInput[];
  evenSplit: boolean;
}

type ParseFailure = "invalid" | "too-large";

export type ParsedExpenseInput =
  | { ok: true; input: ExpenseInput }
  | { ok: false; reason: ParseFailure };

type MoneyFailure = Extract<
  ReturnType<typeof checkExpenseMoney>,
  { ok: false }
>["reason"];

const INVALID = { ok: false, reason: "invalid" } as const;

export function invalidExpense(): Response {
  return Response.json({ error: "Invalid expense data." }, { status: 400 });
}

/** The reply to a body that could not be read into an expense. */
export function parseRefusal(reason: ParseFailure): Response {
  return reason === "too-large"
    ? refuse("expense-amount-too-large")
    : invalidExpense();
}

/** The reply to an expense whose money cannot be saved. */
export function moneyRefusal(
  reason: MoneyFailure,
  { amount, currency }: Pick<ExpenseInput, "amount" | "currency">
): Response {
  switch (reason) {
    case "amount-too-fine":
      return Response.json(
        { error: amountProblem(amount, currency) },
        { status: 400 }
      );
    case "whole-share":
    case "whole-paid":
      return Response.json(
        { error: wholeAmountsMessage(currency) },
        { status: 400 }
      );
    default:
      return invalidExpense();
  }
}

// Too long to be a new name. One already stored on the expense may stay.
function isOverLong(category: string, stored: string | undefined): boolean {
  return (
    category.trim().length > MAX_CATEGORY_LENGTH &&
    (stored === undefined || categoryKey(category) !== categoryKey(stored))
  );
}

// A list of people and amounts, each person once. Shares and payers are read
// alike; `isAmount` says which amounts each accepts.
function readEntries(
  value: unknown,
  isAmount: (amount: number) => boolean
): PayerInput[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;

  const items = value as unknown[];
  // Reject any non-object element (null, primitives, nested arrays) before
  // reading properties off it.
  const objects = items.filter(
    (s): s is { participantId: unknown; amount: unknown } =>
      typeof s === "object" && s !== null && !Array.isArray(s)
  );
  if (objects.length !== items.length) return null;

  const wrong = objects.some(
    (s) =>
      (s.participantId !== null && typeof s.participantId !== "string") ||
      typeof s.amount !== "number" ||
      !Number.isFinite(s.amount) ||
      !isAmount(s.amount)
  );
  if (wrong) return null;

  const entries = objects as PayerInput[];
  const people = entries.map((s) => s.participantId ?? TRIP_CREATOR_ID);
  return new Set(people).size === people.length ? entries : null;
}

const readShares = (value: unknown): ShareInput[] | null =>
  readEntries(value, (amount) => amount >= 0);

// `payers` when sent; else the one payer, named or stored, pays the whole amount.
function readPayers(
  body: Record<string, unknown>,
  amount: number,
  stored: ExpenseInput | undefined
): PayerInput[] | null {
  if (body.payers !== undefined) {
    const payers = readEntries(body.payers, isPayerAmount);
    const tooFine =
      payers !== null &&
      payers.length > 1 &&
      !payers.every((p) => hasAtMostCents(p.amount));
    return tooFine ? null : payers;
  }
  const participantId =
    body.payerParticipantId === undefined
      ? stored?.payers[0].participantId
      : body.payerParticipantId;
  return participantId === null || typeof participantId === "string"
    ? [{ participantId, amount }]
    : null;
}

/** Every field of the expense; one left out of the body keeps its `stored` value. */
export function parseExpenseInput(
  body: Record<string, unknown>,
  stored?: ExpenseInput
): ParsedExpenseInput {
  function field<K extends keyof ExpenseInput>(
    name: K,
    read: (value: unknown) => ExpenseInput[K] | null
  ): ExpenseInput[K] | null | undefined {
    return body[name] === undefined ? stored?.[name] : read(body[name]);
  }

  const amount = field("amount", readAmount);
  if (amount === null || amount === undefined || amount <= 0) return INVALID;
  // One stored before the limit may stay.
  if (amount > MAX_EXPENSE_AMOUNT && amount !== stored?.amount) return { ok: false, reason: "too-large" };

  const currency = field("currency", readText);
  const category = field("category", readText);
  const date = field("date", readDate);
  const paymentMethod = field("paymentMethod", readText);
  const location = field("location", readText);
  const shares = field("shares", readShares);
  if (!currency || !category || !date || !paymentMethod || !location || !shares) {
    return INVALID;
  }
  if (isOverLong(category, stored?.category)) return INVALID;

  const description =
    body.description === undefined
      ? (stored?.description ?? "")
      : body.description;
  if (typeof description !== "string") return INVALID;

  const payers = readPayers(body, amount, stored);
  if (payers === null) return INVALID;

  // New shares sent without saying how they were divided count as exact.
  const evenSplit =
    body.evenSplit === undefined
      ? body.shares === undefined && (stored?.evenSplit ?? false)
      : body.evenSplit;
  if (typeof evenSplit !== "boolean") return INVALID;

  return {
    ok: true,
    input: {
      amount,
      currency,
      category,
      date,
      paymentMethod,
      location,
      description: description.trim(),
      payers,
      shares,
      evenSplit,
    },
  };
}

/** Whether both say the same in every field. */
export function sameExpenseInput(a: ExpenseInput, b: ExpenseInput): boolean {
  return (
    sameMoney(a, b) &&
    a.category === b.category &&
    a.date.getTime() === b.date.getTime() &&
    a.paymentMethod === b.paymentMethod &&
    a.location === b.location &&
    a.description.trim() === b.description.trim() &&
    samePayers(a.payers, b.payers) &&
    a.evenSplit === b.evenSplit
  );
}
