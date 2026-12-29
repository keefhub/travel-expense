// What a shared expense form holds, its checks, and what it sends.
import {
  getInitialExpenseFormValues,
  validateExpenseForm,
  type ExpenseFormValues,
} from "@/lib/expenses";
import {
  formatAmount,
  formatMoney,
  wholeAmountsMessage,
} from "@/lib/money";
import {
  SUM_MISMATCH,
  TRIP_CREATOR_ID,
  calculateEvenSplit,
  checkExpenseMoney,
  isAmountTooFine,
  partitionShares,
  remainingAmount,
  sumCents,
  toSharesPayload,
  validateAttribution,
  type AttributionOption,
  type CreateSharedExpensePayload,
  type ExpenseMoney,
  type ShareInput,
  type SplitMethod,
} from "@/lib/sharedExpenses";
import type { SharedExpense, Trip } from "@/lib/types";

export interface ExpenseDraft extends ExpenseFormValues {
  payerId: string;
  splitMethod: SplitMethod;
  selectedIds: string[];
  exactAmounts: Record<string, string>;
}

export type DraftErrors = Partial<
  Record<keyof ExpenseFormValues | "split", string>
>;

// A split left as it was is not sent.
export type EditExpensePayload = Omit<
  CreateSharedExpensePayload,
  "shares" | "evenSplit" | "description"
> & {
  description: string;
  shares?: ShareInput[];
  evenSplit?: boolean;
  version: number;
};

export type DraftCheck<Payload> = {
  evenAmounts: Record<string, number>;
} & ({ ok: true; payload: Payload } | { ok: false; errors: DraftErrors });

export interface DraftContext {
  trip: { startDate: string; endDate: string };
  categoryNames: string[];
  options: AttributionOption[];
}

export function newDraft(
  trip: Pick<Trip, "currency">,
  today: string,
  payerId: string,
  options: AttributionOption[],
): ExpenseDraft {
  return {
    ...getInitialExpenseFormValues(trip, today),
    payerId,
    splitMethod: "even",
    selectedIds: options.map((o) => o.id),
    exactAmounts: {},
  };
}

export function draftOf(
  expense: SharedExpense,
  options: AttributionOption[],
): ExpenseDraft {
  const { current } = partitionShares(expense.shares, options);
  const amounts = new Map(
    current.map((s) => [s.participantId ?? TRIP_CREATOR_ID, s.amount]),
  );
  const selectedIds = options.map((o) => o.id).filter((id) => amounts.has(id));

  return {
    amount: formatAmount(expense.amount, expense.currency),
    currency: expense.currency,
    category: expense.category,
    date: expense.date,
    paymentMethod: expense.paymentMethod,
    location: expense.location,
    description: expense.description ?? "",
    payerId: expense.payerParticipantId ?? TRIP_CREATOR_ID,
    splitMethod: expense.evenSplit ? "even" : "exact",
    selectedIds,
    exactAmounts: Object.fromEntries(
      selectedIds.map((id) => [
        id,
        formatAmount(amounts.get(id)!, expense.currency),
      ]),
    ),
  };
}

function sameSplit(a: ExpenseDraft, b: ExpenseDraft): boolean {
  const key = (draft: ExpenseDraft) =>
    JSON.stringify([
      draft.amount,
      draft.currency,
      draft.splitMethod,
      [...draft.selectedIds].sort(),
      Object.entries(draft.exactAmounts).sort(),
    ]);
  return key(a) === key(b);
}

// The selection as the people are listed, so that ticking someone again does not
// move who gets the extra unit of an even split.
function inOptionOrder(
  ids: string[],
  options: AttributionOption[],
): string[] {
  const listed = options.map((o) => o.id);
  const rank = (id: string) => {
    const index = listed.indexOf(id);
    return index === -1 ? listed.length : index;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b));
}

// Why departed shares keep the amount or the currency where it is.
function fixedMessage(
  departed: SharedExpense["shares"],
  currency: string,
  reason: "currency-fixed" | "below-fixed",
): string {
  const total = sumCents(departed);
  return [
    ...departed.map(
      (s) =>
        `The share of ${s.name} stays at ${formatMoney(s.amount, currency)}.`,
    ),
    reason === "below-fixed"
      ? `The amount cannot be less than ${formatMoney(total / 100, currency)}.`
      : "The currency cannot change.",
  ].join(" ");
}

// The form's field checks, then the whole-unit rule on an amount they accept.
function fieldErrors(
  draft: ExpenseDraft,
  amount: number,
  { trip, categoryNames }: DraftContext,
  stored: SharedExpense | undefined,
): DraftErrors {
  const errors: DraftErrors = validateExpenseForm(
    draft,
    trip,
    categoryNames,
  ).errors;
  const next = { amount, currency: draft.currency };
  if (errors.amount === undefined && isAmountTooFine(next, stored ?? null)) {
    errors.amount = wholeAmountsMessage(draft.currency);
  }
  return errors;
}

// The chosen payer pays the whole amount.
function solePayer(draft: ExpenseDraft, amount: number) {
  const participantId =
    draft.payerId === TRIP_CREATOR_ID ? null : draft.payerId;
  return [{ participantId, amount }];
}

// The refusal of an edit that departed shares do not allow, if there is one.
function fixedRefusal(
  next: ExpenseMoney,
  stored: SharedExpense,
  departed: SharedExpense["shares"],
): DraftErrors | null {
  const money = checkExpenseMoney(next, stored, {
    shares: next.shares,
    payers: [],
  });
  if (money.ok) return null;
  const { reason } = money;
  if (reason !== "currency-fixed" && reason !== "below-fixed") return null;
  const message = fixedMessage(departed, stored.currency, reason);
  return reason === "currency-fixed"
    ? { currency: message }
    : { amount: message };
}

// The departed shares unchanged, then the current ones, if the money adds up.
function buildShares(
  draft: ExpenseDraft,
  amount: number,
  fixedShares: ShareInput[],
  stored: SharedExpense | undefined,
): { ok: true; shares: ShareInput[] } | { ok: false; error: string } {
  const { currency } = draft;
  const shares = [
    ...fixedShares,
    ...toSharesPayload(
      draft.selectedIds,
      draft.splitMethod,
      remainingAmount(amount || 0, fixedShares),
      draft.exactAmounts,
      currency,
    ),
  ];
  const money = checkExpenseMoney(
    { amount, currency, shares, payers: solePayer(draft, amount) },
    stored ?? null,
    { shares: fixedShares, payers: [] },
  );
  if (money.ok) return { ok: true, shares };
  return {
    ok: false,
    error:
      money.reason === "whole-share"
        ? wholeAmountsMessage(currency)
        : SUM_MISMATCH,
  };
}

// What a draft that passed its checks sends.
function buildPayload(
  draft: ExpenseDraft,
  amount: number,
  fixedShares: ShareInput[],
  stored: SharedExpense | undefined,
  unsentSplit: boolean,
):
  | { ok: true; payload: CreateSharedExpensePayload | EditExpensePayload }
  | { ok: false; error: string } {
  const fields = {
    amount,
    currency: draft.currency,
    category: draft.category,
    date: draft.date,
    paymentMethod: draft.paymentMethod,
    location: draft.location,
    payerParticipantId: solePayer(draft, amount)[0].participantId,
  };
  const description = draft.description.trim();
  if (stored && unsentSplit) {
    return {
      ok: true,
      payload: { ...fields, description, version: stored.version },
    };
  }

  const built = buildShares(draft, amount, fixedShares, stored);
  if (!built.ok) return built;
  const split = {
    shares: built.shares,
    evenSplit: draft.splitMethod === "even",
  };
  return {
    ok: true,
    payload: stored
      ? { ...fields, ...split, description, version: stored.version }
      : { ...fields, ...split, ...(description !== "" ? { description } : {}) },
  };
}

export function checkDraft(
  draft: ExpenseDraft,
  context: DraftContext,
): DraftCheck<CreateSharedExpensePayload>;
export function checkDraft(
  draft: ExpenseDraft,
  context: DraftContext & { stored: SharedExpense },
): DraftCheck<EditExpensePayload>;
export function checkDraft(
  input: ExpenseDraft,
  context: DraftContext & { stored?: SharedExpense },
): DraftCheck<CreateSharedExpensePayload | EditExpensePayload> {
  const { options, stored } = context;
  const draft = {
    ...input,
    selectedIds: inOptionOrder(input.selectedIds, options),
  };
  const seed = stored ? draftOf(stored, options) : null;
  const { current, departed } = partitionShares(stored?.shares ?? [], options);
  const fixedShares = departed.map(({ participantId, amount: share }) => ({
    participantId,
    amount: share,
  }));
  // The stored amount may be finer than the two decimals its input shows.
  const amount =
    stored && draft.amount === seed!.amount
      ? stored.amount
      : Number(draft.amount.trim());
  const remainder = remainingAmount(amount || 0, departed);
  const { splitMethod, selectedIds, exactAmounts, currency } = draft;
  const unsentSplit = seed !== null && sameSplit(draft, seed);
  // A split left as it was is not sent, so what is stored is what it previews.
  const evenAmounts =
    splitMethod !== "even"
      ? {}
      : unsentSplit
        ? Object.fromEntries(
            current.map((s) => [s.participantId ?? TRIP_CREATOR_ID, s.amount]),
          )
        : calculateEvenSplit(Math.max(remainder, 0), selectedIds, currency);
  const invalid = (errors: DraftErrors) =>
    ({ ok: false, errors, evenAmounts }) as const;

  const errors = fieldErrors(draft, amount, context, stored);
  if (stored && !unsentSplit) {
    const next = {
      amount,
      currency,
      shares: fixedShares,
      payers: solePayer(draft, amount),
    };
    const refusal = fixedRefusal(next, stored, departed);
    // The currency refusal replaces a field error; the amount one does not.
    if (refusal) {
      return invalid({
        ...errors,
        ...refusal,
        ...(errors.amount !== undefined && { amount: errors.amount }),
      });
    }
  }
  if (!unsentSplit) {
    const { split } = validateAttribution(
      selectedIds,
      splitMethod,
      remainder,
      exactAmounts,
      departed.length > 0 && remainder === 0,
    ).errors;
    if (split !== undefined) errors.split = split;
  }
  if (Object.keys(errors).length > 0) return invalid(errors);

  const built = buildPayload(draft, amount, fixedShares, stored, unsentSplit);
  return built.ok
    ? { ok: true, payload: built.payload, evenAmounts }
    : invalid({ split: built.error });
}
