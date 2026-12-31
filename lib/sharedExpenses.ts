import type {
  SharedExpense,
  SharedExpenseShare,
  TripMembers,
} from "@/lib/types";
import {
  amountProblem,
  isWholeUnitCurrency,
  readDecimal,
  spreadUnits,
  writingProblem,
} from "@/lib/money";
import { UNNAMED_CREATOR } from "@/lib/names";
import type { EditExpensePayload } from "@/lib/expenseDraft";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";

export const TRIP_CREATOR_ID = "__creator__";
// Never collides with a Prisma cuid. Represents the trip creator (who has no
// Participant row) in the attribution UI and domain layer. Converted to/from `null`
// only inside the fetch wrappers below — nowhere else in this module.

export interface AttributionOption {
  id: string; // TRIP_CREATOR_ID, or a real Participant.id
  name: string;
}

export type SplitMethod = "even" | "exact";

export function buildAttributionOptions(
  { participants, creatorName, creatorLeft }: TripMembers
): AttributionOption[] {
  const creator = { id: TRIP_CREATOR_ID, name: creatorName ?? UNNAMED_CREATOR };
  return [
    ...(creatorLeft ? [] : [creator]),
    ...participants.map((p) => ({ id: p.id, name: p.name })),
  ];
}

// Structurally identical to the plan's `{ participantId: string | null; amount: number }`
// (a `SharedExpenseShare` without the server-supplied `name` snapshot), expressed via
// Pick so the input shape stays tied to the shared type.
export type ShareInput = Pick<SharedExpenseShare, "participantId" | "amount">;

// One person and what they paid.
export type PayerInput = ShareInput;

// A share that cannot change, as the split lists it.
export type FixedShare = Pick<SharedExpenseShare, "name" | "amount"> & {
  currency: string;
};

export const SUM_MISMATCH = "The amounts must add up to the total.";

// The payers and whole split a split change sends.
export type SplitChange = {
  payers: PayerInput[];
  shares: ShareInput[];
};

// A departed share names someone who is no longer an option; null is the
// creator.
export function partitionShares(
  shares: SharedExpenseShare[],
  options: AttributionOption[]
): { departed: SharedExpenseShare[]; current: SharedExpenseShare[] } {
  const ids = new Set(options.map((o) => o.id));
  const departed: SharedExpenseShare[] = [];
  const current: SharedExpenseShare[] = [];
  for (const share of shares) {
    const isCurrent = ids.has(share.participantId ?? TRIP_CREATOR_ID);
    (isCurrent ? current : departed).push(share);
  }
  return { departed, current };
}

const toCents = (amount: number): number => Math.round(amount * 100);

export const sumCents = (shares: { amount: number }[]): number =>
  shares.reduce((sum, share) => sum + toCents(share.amount), 0);

const addsUpTo = (shares: { amount: number }[], total: number): boolean =>
  sumCents(shares) === toCents(total);

// What is left of the total for the other shares, computed in cents.
export function remainingAmount(
  total: number,
  fixedShares: { amount: number }[]
): number {
  return (toCents(total) - sumCents(fixedShares)) / 100;
}

// The payments that cannot change: those of people who have left, on an expense
// with two or more. A single payer who has left may still be replaced.
export function fixedPayersOf<T>(
  stored: T[],
  isDeparted: (payer: T) => boolean
): T[] {
  return stored.length > 1 ? stored.filter(isDeparted) : [];
}

// Whether a new split may replace the stored one: every departed share and fixed
// payment must be carried unchanged, and everyone else named must still be on
// the trip. A sole stored payer may stay, though departed.
export function checkSplitChange(
  departed: ShareInput[],
  change: SplitChange,
  currentIds: (string | null)[],
  storedPayers: PayerInput[]
): { ok: true } | { ok: false; reason: "members-changed" } {
  const refused = { ok: false, reason: "members-changed" } as const;
  const current = new Set(currentIds);
  const isCurrent = (id: string | null) => current.has(id);
  const departedIds = new Set(departed.map((s) => s.participantId));
  const fixed = fixedPayersOf(storedPayers, (p) => !isCurrent(p.participantId));
  const carries = (entries: PayerInput[], stored: PayerInput) =>
    entries.some(
      (s) =>
        s.participantId === stored.participantId &&
        toCents(s.amount) === toCents(stored.amount)
    );

  const carried =
    departed.every((stored) => carries(change.shares, stored)) &&
    fixed.every((stored) => carries(change.payers, stored));
  const fixedPayerIds = new Set(fixed.map((p) => p.participantId));
  const keepsSolePayer = (id: string | null) =>
    storedPayers.length === 1 &&
    change.payers.length === 1 &&
    storedPayers[0].participantId === id;
  const payersAllowed = change.payers.every(
    ({ participantId: id }) =>
      fixedPayerIds.has(id) || isCurrent(id) || keepsSolePayer(id)
  );
  if (!carried || !payersAllowed) return refused;

  const known = change.shares.every(
    (s) => isCurrent(s.participantId) || departedIds.has(s.participantId)
  );
  return known ? { ok: true } : refused;
}

export interface ExpenseMoney {
  amount: number;
  currency: string;
  shares: ShareInput[];
  payers: PayerInput[];
}

export type ExpenseMoneyRefusal =
  | "currency-fixed"
  | "below-fixed"
  | "amount-too-fine"
  | "whole-share"
  | "tiny-share"
  | "sum"
  | "whole-paid"
  | "paid-sum";

export const isPayerAmount = (value: number): boolean =>
  Number.isFinite(value) && value > 0;

export const hasAtMostCents = (value: number): boolean =>
  Number(value.toFixed(2)) === value;

// Each person and their cents, in no particular order.
const peopleKey = (entries: PayerInput[]): string =>
  entries
    .map((s) => `${s.participantId ?? TRIP_CREATOR_ID}:${toCents(s.amount)}`)
    .sort()
    .join();

export const samePayers = (a: PayerInput[], b: PayerInput[]): boolean =>
  peopleKey(a) === peopleKey(b);

// The same amount, currency and shares, by person and cents.
export function sameMoney(
  a: Omit<ExpenseMoney, "payers">,
  b: Omit<ExpenseMoney, "payers">
): boolean {
  return (
    toCents(a.amount) === toCents(b.amount) &&
    a.currency === b.currency &&
    peopleKey(a.shares) === peopleKey(b.shares)
  );
}

// Whether an amount is too fine for its currency. A stored fraction may stay
// while the amount and currency do.
export function isAmountTooFine(
  next: Pick<ExpenseMoney, "amount" | "currency">,
  stored: Pick<ExpenseMoney, "amount" | "currency"> | null
): boolean {
  const kept =
    stored !== null &&
    next.amount === stored.amount &&
    next.currency === stored.currency;
  return !kept && amountProblem(next.amount, next.currency) !== null;
}

// Whether more of the parts that may change hold a fraction than the total
// leaves for them: what they divide may itself hold one, which one part carries.
function tooManyFractions(
  parts: PayerInput[],
  fixed: PayerInput[],
  total: number
): boolean {
  const fixedIds = new Set(fixed.map((s) => s.participantId));
  const fractions = parts.filter(
    (s) => !fixedIds.has(s.participantId) && !Number.isInteger(s.amount)
  ).length;
  const allowed = (toCents(total) - sumCents(fixed)) % 100 === 0 ? 0 : 1;
  return fractions > allowed;
}

// Whether a part that may change is above zero and would still show as 0.00.
function hasTinyShare(parts: ShareInput[], fixed: ShareInput[]): boolean {
  const fixedIds = new Set(fixed.map((s) => s.participantId));
  return parts.some(
    (s) =>
      !fixedIds.has(s.participantId) && s.amount > 0 && toCents(s.amount) === 0
  );
}

type PaidMoney = Pick<ExpenseMoney, "amount" | "currency" | "payers">;

// Whether what each person paid is allowed. `stored` is null for a new expense.
export function checkPaidMoney(
  next: PaidMoney,
  stored: PaidMoney | null,
  fixedPayers: PayerInput[]
): { ok: true } | { ok: false; reason: "whole-paid" | "paid-sum" } {
  const unchanged =
    stored !== null &&
    toCents(next.amount) === toCents(stored.amount) &&
    next.currency === stored.currency &&
    samePayers(next.payers, stored.payers);
  if (unchanged) return { ok: true };
  if (
    isWholeUnitCurrency(next.currency) &&
    tooManyFractions(next.payers, fixedPayers, next.amount)
  ) {
    return { ok: false, reason: "whole-paid" };
  }
  return addsUpTo(next.payers, next.amount)
    ? { ok: true }
    : { ok: false, reason: "paid-sum" };
}

// The one home of the money rule. `fixed` holds the shares and payments of
// people who have left, and `stored` is null for a new expense.
export function checkExpenseMoney(
  next: ExpenseMoney,
  stored: ExpenseMoney | null,
  fixed: { shares: ShareInput[]; payers: PayerInput[] }
): { ok: true } | { ok: false; reason: ExpenseMoneyRefusal } {
  const refuse = (reason: ExpenseMoneyRefusal) =>
    ({ ok: false, reason }) as const;
  const splitKept = stored !== null && sameMoney(next, stored);
  const hasFixed = fixed.shares.length > 0 || fixed.payers.length > 0;

  if (hasFixed && stored !== null && next.currency !== stored.currency) {
    return refuse("currency-fixed");
  }
  const total = toCents(next.amount);
  if (
    (!splitKept && total < sumCents(fixed.shares)) ||
    total < sumCents(fixed.payers)
  ) {
    return refuse("below-fixed");
  }

  if (isAmountTooFine(next, stored)) return refuse("amount-too-fine");

  if (!splitKept) {
    if (
      isWholeUnitCurrency(next.currency) &&
      tooManyFractions(next.shares, fixed.shares, next.amount)
    ) {
      return refuse("whole-share");
    }
    if (hasTinyShare(next.shares, fixed.shares)) return refuse("tiny-share");
    if (!addsUpTo(next.shares, next.amount)) return refuse("sum");
  }

  return checkPaidMoney(next, stored, fixed.payers);
}

// In whole units for a whole-unit currency (a fraction of the total goes to the
// last one), else in cents.
export function calculateEvenSplit(
  totalAmount: number,
  selectedIds: string[],
  currency: string
): Record<string, number> {
  if (selectedIds.length === 0) return {};
  const totalCents = Math.round(totalAmount * 100);
  const unitCents = isWholeUnitCurrency(currency) ? 100 : 1;
  const units = spreadUnits(
    Math.floor(totalCents / unitCents),
    selectedIds.length
  );
  const fractionCents = totalCents % unitCents;
  return Object.fromEntries(
    selectedIds.map((id, index) => {
      const rest = index === selectedIds.length - 1 ? fractionCents : 0;
      return [id, (units[index] * unitCents + rest) / 100];
    })
  );
}

export interface ExactSplitValidation {
  valid: boolean;
  error?: string;
}

export function validateExactSplit(
  totalAmount: number,
  amounts: Record<string, string>,
  selectedIds: string[]
): ExactSplitValidation {
  // Said before a box left empty: how a number is written is the thing to put right.
  for (const id of selectedIds) {
    const writing = writingProblem(amounts[id] ?? "");
    if (writing !== null) return { valid: false, error: writing };
  }

  for (const id of selectedIds) {
    if (!Number.isFinite(readDecimal(amounts[id] ?? ""))) {
      return {
        valid: false,
        error: "Enter an amount for every selected participant.",
      };
    }
  }

  const entered = selectedIds.map((id) => ({
    amount: readDecimal(amounts[id]),
  }));

  if (!addsUpTo(entered, totalAmount)) {
    return { valid: false, error: SUM_MISMATCH };
  }

  return { valid: true };
}

// Why the typed payments cannot be saved, or undefined.
export function validatePayers(
  ids: string[],
  amounts: Record<string, string>,
  allowEmpty: boolean
): string | undefined {
  if (ids.length === 0) {
    return allowEmpty ? undefined : "Choose at least one person who paid";
  }
  const typed = ids.map((id) => (amounts[id] ?? "").trim());
  for (const raw of typed) {
    const writing = writingProblem(raw);
    if (writing !== null) return writing;
  }
  if (typed.some((raw) => !isPayerAmount(readDecimal(raw)))) {
    return "Enter an amount above zero for each person who paid";
  }
  return typed.every((raw) => hasAtMostCents(readDecimal(raw)))
    ? undefined
    : "Amounts paid can have at most 2 decimal places.";
}

export function validateAttribution(
  selectedIds: string[],
  splitMethod: SplitMethod,
  totalAmount: number,
  exactAmounts: Record<string, string>,
  allowEmpty = false
): { errors: { split?: string } } {
  if (selectedIds.length === 0) {
    if (allowEmpty) return { errors: {} };
    return {
      errors: { split: "Select at least one participant for the split." },
    };
  }

  if (splitMethod === "exact") {
    const result = validateExactSplit(totalAmount, exactAmounts, selectedIds);
    if (!result.valid) {
      return { errors: { split: result.error } };
    }
  }

  return { errors: {} };
}

export function toSharesPayload(
  selectedIds: string[],
  splitMethod: SplitMethod,
  totalAmount: number,
  exactAmounts: Record<string, string>,
  currency: string
): ShareInput[] {
  const amounts =
    splitMethod === "even"
      ? calculateEvenSplit(totalAmount, selectedIds, currency)
      : Object.fromEntries(
          selectedIds.map((id) => [id, readDecimal(exactAmounts[id])])
        );

  return selectedIds.map((id) => ({
    participantId: id === TRIP_CREATOR_ID ? null : id,
    amount: amounts[id],
  }));
}

export interface CreateSharedExpensePayload {
  amount: number;
  currency: string;
  category: string;
  date: string;
  paymentMethod: string;
  location: string;
  description?: string;
  payerParticipantId: string | null;
  // When sent, `payerParticipantId` is ignored.
  payers?: PayerInput[];
  shares: ShareInput[];
  evenSplit?: boolean;
  // Sent again under the same key, the expense is recorded once.
  retryKey?: string;
}

async function expenseRequest(
  path: string,
  options: Parameters<typeof tripRequest>[1]
): Promise<TripResult<SharedExpense>> {
  const result = await tripRequest<{ expense: SharedExpense }>(path, options);
  if (!result.ok) return result;
  return { ok: true, data: result.data.expense };
}

export async function createSharedExpense(
  tripId: string,
  payload: CreateSharedExpensePayload,
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense>> {
  // Time limited: sent again under its retry key, it is recorded once.
  return expenseRequest(`/api/trips/${tripId}/expenses`, {
    method: "POST",
    auth,
    body: payload,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function getSharedExpense(
  tripId: string,
  expenseId: string,
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense>> {
  return expenseRequest(`/api/trips/${tripId}/expenses/${expenseId}`, {
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

// Newest date first, then newest entry first.
export async function listSharedExpenses(
  tripId: string,
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense[]>> {
  const result = await tripRequest<{ expenses: SharedExpense[] }>(
    `/api/trips/${tripId}/expenses`,
    { auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.expenses };
}

export async function updateSharedExpense(
  tripId: string,
  expenseId: string,
  payload: EditExpensePayload,
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense>> {
  return expenseRequest(`/api/trips/${tripId}/expenses/${expenseId}`, {
    method: "PATCH",
    auth,
    body: payload,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function deleteSharedExpense(
  tripId: string,
  expenseId: string,
  auth: ParticipantAuth
): Promise<TripResult<{ deleted: true }>> {
  return tripRequest<{ deleted: true }>(
    `/api/trips/${tripId}/expenses/${expenseId}`,
    { method: "DELETE", auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
}
