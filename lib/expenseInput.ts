// Server only: the fields of an expense request body.
import { MAX_EXPENSE_AMOUNT } from "@/lib/expenses";
import { readAmount, readDate, readText } from "@/lib/requestBody";
import {
  TRIP_CREATOR_ID,
  sameMoney,
  type ShareInput,
} from "@/lib/sharedExpenses";

export interface ExpenseInput {
  amount: number;
  currency: string;
  category: string;
  date: Date;
  paymentMethod: string;
  location: string;
  description: string; // "" = none
  payerParticipantId: string | null;
  shares: ShareInput[];
  evenSplit: boolean;
}

export type ParsedExpenseInput =
  | { ok: true; input: ExpenseInput }
  | { ok: false; reason: "invalid" | "too-large" };

const INVALID = { ok: false, reason: "invalid" } as const;

export function invalidExpense(): Response {
  return Response.json({ error: "Invalid expense data." }, { status: 400 });
}

function readShares(value: unknown): ShareInput[] | null {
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
      s.amount < 0
  );
  if (wrong) return null;

  const shares = objects as ShareInput[];
  const people = shares.map((s) => s.participantId ?? TRIP_CREATOR_ID);
  return new Set(people).size === people.length ? shares : null;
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
  if (amount > MAX_EXPENSE_AMOUNT) return { ok: false, reason: "too-large" };

  const currency = field("currency", readText);
  const category = field("category", readText);
  const date = field("date", readDate);
  const paymentMethod = field("paymentMethod", readText);
  const location = field("location", readText);
  const shares = field("shares", readShares);
  if (!currency || !category || !date || !paymentMethod || !location || !shares) {
    return INVALID;
  }

  const description =
    body.description === undefined
      ? (stored?.description ?? "")
      : body.description;
  if (typeof description !== "string") return INVALID;

  const payerParticipantId =
    body.payerParticipantId === undefined
      ? stored?.payerParticipantId
      : body.payerParticipantId;
  if (payerParticipantId !== null && typeof payerParticipantId !== "string") {
    return INVALID;
  }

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
      payerParticipantId,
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
    a.payerParticipantId === b.payerParticipantId &&
    a.evenSplit === b.evenSplit
  );
}
