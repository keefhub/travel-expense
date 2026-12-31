// What a shared expense form holds, its checks, and what it sends.
import {
  getInitialExpenseFormValues,
  validateExpenseForm,
  type ExpenseFormValues,
} from "@/lib/expenses";
import {
  TOO_SMALL_MESSAGE,
  amountProblem,
  formatAmount,
  formatMoney,
  readDecimal,
  wholeAmountsMessage,
} from "@/lib/money";
import {
  SUM_MISMATCH,
  TRIP_CREATOR_ID,
  calculateEvenSplit,
  checkExpenseMoney,
  checkPaidMoney,
  fixedPayersOf,
  partitionShares,
  remainingAmount,
  sumCents,
  toSharesPayload,
  validateAttribution,
  validatePayers,
  type AttributionOption,
  type CreateSharedExpensePayload,
  type ExpenseMoney,
  type PayerInput,
  type ShareInput,
  type SplitMethod,
} from "@/lib/sharedExpenses";
import { categoryKey } from "@/lib/tripCategories";
import type { SharedExpense, SharedExpenseShare, Trip } from "@/lib/types";

export interface ExpenseDraft extends ExpenseFormValues {
  payerId: string;
  // With several, each ticked person's typed amount; else `payerId` pays it all.
  severalPayers: boolean;
  paidIds: string[];
  paidAmounts: Record<string, string>;
  splitMethod: SplitMethod;
  selectedIds: string[];
  exactAmounts: Record<string, string>;
}

export type DraftErrors = Partial<
  Record<keyof ExpenseFormValues | "split" | "payers", string>
>;

// A split left as it was is not sent, nor is a category.
export type EditExpensePayload = Omit<
  CreateSharedExpensePayload,
  "category" | "shares" | "evenSplit" | "description"
> & {
  category?: string;
  description: string;
  shares?: ShareInput[];
  evenSplit?: boolean;
  version: number;
};

// What people who have left put on a stored expense and keep.
type DepartedMoney = {
  shares: SharedExpenseShare[];
  payers: SharedExpenseShare[];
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
    severalPayers: false,
    paidIds: [],
    paidAmounts: {},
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
  const severalPayers = expense.payers.length > 1;
  const paid = new Map(
    partitionShares(severalPayers ? expense.payers : [], options).current.map(
      (p) => [p.participantId ?? TRIP_CREATOR_ID, p.amount],
    ),
  );
  const paidIds = options.map((o) => o.id).filter((id) => paid.has(id));

  return {
    amount: formatAmount(expense.amount, expense.currency),
    currency: expense.currency,
    category: expense.category,
    date: expense.date,
    paymentMethod: expense.paymentMethod,
    location: expense.location,
    description: expense.description ?? "",
    payerId: expense.payerParticipantId ?? TRIP_CREATOR_ID,
    severalPayers,
    paidIds,
    paidAmounts: Object.fromEntries(
      paidIds.map((id) => [id, formatAmount(paid.get(id)!, expense.currency)]),
    ),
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

// A change of currency clears the typed payments and keeps the ticks; one payer
// clears both.
export function applyDraftChange(
  draft: ExpenseDraft,
  changes: Partial<ExpenseDraft>,
): ExpenseDraft {
  const next = { ...draft, ...changes };
  if (next.currency !== draft.currency) next.paidAmounts = {};
  if (changes.severalPayers === false) {
    next.paidIds = [];
    next.paidAmounts = {};
  }
  return next;
}

// The draft without the people who are no longer offered. A payer who is gone
// becomes `fallbackPayerId`. The same draft when nobody is gone.
export function withoutGonePeople(
  draft: ExpenseDraft,
  payerOptions: AttributionOption[],
  fallbackPayerId: string,
): ExpenseDraft {
  const offered = new Set(payerOptions.map((o) => o.id));
  const named = [draft.payerId, ...draft.selectedIds, ...draft.paidIds];
  if (named.every((id) => offered.has(id))) return draft;
  const kept = (ids: string[]) => ids.filter((id) => offered.has(id));
  const keptAmounts = (amounts: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(amounts).filter(([id]) => offered.has(id)),
    );
  return {
    ...draft,
    payerId: offered.has(draft.payerId) ? draft.payerId : fallbackPayerId,
    selectedIds: kept(draft.selectedIds),
    exactAmounts: keptAmounts(draft.exactAmounts),
    paidIds: kept(draft.paidIds),
    paidAmounts: keptAmounts(draft.paidAmounts),
  };
}

// A form's category list and the category it holds. One choice per key, spelled
// as the edited expense stores it (`stored`, null on the record form) or as it is
// held, so a form never rewrites a spelling. The stored category is listed even
// when it is no longer offered; a held one that is not listed is emptied.
export function categoryChoices(
  offered: string[],
  held: string,
  stored: string | null,
): { names: string[]; category: string } {
  const spellings = stored === null ? [held] : [stored, held];
  const names = offered.map(
    (name) =>
      spellings.find((s) => categoryKey(s) === categoryKey(name)) ?? name,
  );
  const listed = (value: string) =>
    names.find((name) => categoryKey(name) === categoryKey(value));
  if (stored !== null && listed(stored) === undefined) names.push(stored);
  return { names, category: listed(held) ?? "" };
}

// Whether "who paid" says the same, by what is ticked and typed.
function samePaid(a: ExpenseDraft, b: ExpenseDraft): boolean {
  const key = (draft: ExpenseDraft) =>
    JSON.stringify([
      draft.severalPayers,
      draft.severalPayers ? null : draft.payerId,
      [...draft.paidIds].sort().map((id) => [id, draft.paidAmounts[id]]),
    ]);
  return key(a) === key(b);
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

// Why departed shares and payments keep the amount or the currency where it is.
function fixedMessage(
  departed: DepartedMoney,
  currency: string,
  reason: "currency-fixed" | "below-fixed",
): string {
  const least = Math.max(sumCents(departed.shares), sumCents(departed.payers));
  return [
    ...departed.shares.map(
      (s) =>
        `The share of ${s.name} stays at ${formatMoney(s.amount, currency)}.`,
    ),
    ...departed.payers.map(
      (p) =>
        `The amount ${p.name} paid stays at ${formatMoney(p.amount, currency)}.`,
    ),
    reason === "below-fixed"
      ? `The amount cannot be less than ${formatMoney(least / 100, currency)}.`
      : "The currency cannot change.",
  ].join(" ");
}

// The form's field checks, then what the currency allows of an amount they
// accept. A stored amount left as it was is not judged again.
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
  const { currency } = draft;
  if (amount === stored?.amount && currency === stored.currency) {
    delete errors.amount;
  } else if (errors.amount === undefined) {
    const problem = amountProblem(amount, currency);
    if (problem !== null) errors.amount = problem;
  }
  return errors;
}

// The chosen payer pays the whole amount.
function solePayer(draft: ExpenseDraft, amount: number): PayerInput[] {
  const participantId =
    draft.payerId === TRIP_CREATOR_ID ? null : draft.payerId;
  return [{ participantId, amount }];
}

const toInputs = (entries: SharedExpenseShare[]): PayerInput[] =>
  entries.map(({ participantId, amount }) => ({ participantId, amount }));

// Who paid what, as the draft has it: the departed payments unchanged, then the
// ticked people. Left untouched, the stored payers go as they are.
function payersToSend(
  draft: ExpenseDraft,
  amount: number,
  fixedPayers: PayerInput[],
  stored: SharedExpense | undefined,
  untouched: boolean,
): PayerInput[] {
  if (!draft.severalPayers) return solePayer(draft, amount);
  if (stored && untouched) return toInputs(stored.payers);
  return [
    ...fixedPayers,
    ...draft.paidIds.map((id) => ({
      participantId: id === TRIP_CREATOR_ID ? null : id,
      amount: readDecimal(draft.paidAmounts[id] ?? ""),
    })),
  ];
}

// Why several payments cannot be saved. The sum is not judged against an amount
// that has an error of its own.
function payerError(
  draft: ExpenseDraft,
  next: { amount: number; currency: string; payers: PayerInput[] },
  fixedPayers: PayerInput[],
  stored: SharedExpense | undefined,
  amountRefused: boolean,
): string | undefined {
  const allFixed =
    fixedPayers.length > 0 &&
    remainingAmount(next.amount || 0, fixedPayers) === 0;
  const entry = validatePayers(draft.paidIds, draft.paidAmounts, allFixed);
  if (entry !== undefined) return entry;
  const paid = checkPaidMoney(next, stored ?? null, fixedPayers);
  if (paid.ok) return undefined;
  if (paid.reason === "whole-paid") return wholeAmountsMessage(next.currency);
  return amountRefused
    ? undefined
    : `The amounts paid must add up to ${formatMoney(next.amount, next.currency)}`;
}

// The refusal of an edit that departed shares or payments do not allow, if there
// is one.
function fixedRefusal(
  next: ExpenseMoney,
  stored: SharedExpense,
  departed: DepartedMoney,
): DraftErrors | null {
  const money = checkExpenseMoney(next, stored, {
    shares: next.shares,
    payers: toInputs(departed.payers),
  });
  if (money.ok) return null;
  const { reason } = money;
  if (reason !== "currency-fixed" && reason !== "below-fixed") return null;
  const message = fixedMessage(departed, stored.currency, reason);
  return reason === "currency-fixed"
    ? { currency: message }
    : { amount: message };
}

// Every error of a refused edit of departed money. The currency refusal replaces
// a field error; the amount one does not.
function refusedErrors(
  errors: DraftErrors,
  next: ExpenseMoney,
  stored: SharedExpense,
  departed: DepartedMoney,
): DraftErrors | null {
  const refusal = fixedRefusal(next, stored, departed);
  if (!refusal) return null;
  return {
    ...errors,
    ...refusal,
    ...(errors.amount !== undefined && { amount: errors.amount }),
  };
}

// Nothing to divide yet: no amount, or digits beyond what can be counted.
const countable = (amount: number): number =>
  Number.isFinite(amount * 100) ? amount : 0;

// What each ticked person owes under an even split: the stored shares when the
// split is left as it was, else the remainder divided.
function previewAmounts(
  draft: ExpenseDraft,
  remainder: number,
  kept: SharedExpenseShare[] | null,
): Record<string, number> {
  if (draft.splitMethod !== "even") return {};
  if (kept === null) {
    return calculateEvenSplit(
      Math.max(remainder, 0),
      draft.selectedIds,
      draft.currency,
    );
  }
  return Object.fromEntries(
    kept.map((s) => [s.participantId ?? TRIP_CREATOR_ID, s.amount]),
  );
}

// The split that is to be sent: its shares, or why it cannot be saved. Neither
// when only the amount's own error stands in the way.
function checkSplit(
  draft: ExpenseDraft,
  amount: number,
  fixedShares: ShareInput[],
  stored: SharedExpense | undefined,
  amountRefused: boolean,
): { shares?: ShareInput[]; error?: string } {
  const remainder = remainingAmount(countable(amount), fixedShares);
  const { split } = validateAttribution(
    draft.selectedIds,
    draft.splitMethod,
    remainder,
    draft.exactAmounts,
    fixedShares.length > 0 && remainder === 0,
  ).errors;
  if (split !== undefined) return { error: split };
  if (amountRefused) return {};
  const built = buildShares(draft, amount, fixedShares, stored);
  return built.ok ? { shares: built.shares } : { error: built.error };
}

// The departed shares unchanged, then the current ones, if they add up.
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
  // Only the split's reasons; the payers are judged by payerError.
  if (!money.ok && money.reason === "whole-share") {
    return { ok: false, error: wholeAmountsMessage(currency) };
  }
  if (!money.ok && money.reason === "tiny-share") {
    return { ok: false, error: TOO_SMALL_MESSAGE };
  }
  if (!money.ok && money.reason === "sum") {
    return { ok: false, error: SUM_MISMATCH };
  }
  return { ok: true, shares };
}

// The split's error and the payers', worked out separately so both show at once.
function moneyErrors(
  draft: ExpenseDraft,
  next: { amount: number; currency: string; payers: PayerInput[] },
  splitError: string | undefined,
  fixedPayers: PayerInput[],
  stored: SharedExpense | undefined,
  amountError: string | undefined,
): DraftErrors {
  const paid = draft.severalPayers
    ? payerError(draft, next, fixedPayers, stored, amountError !== undefined)
    : undefined;
  return {
    ...(splitError !== undefined && { split: splitError }),
    ...(paid !== undefined && { payers: paid }),
  };
}

// What a draft that passed its checks sends. `payers` goes only when the draft or
// the stored expense has several, and `shares` only when the split changed.
function buildPayload(
  draft: ExpenseDraft,
  amount: number,
  payers: PayerInput[],
  shares: ShareInput[] | null,
  stored: SharedExpense | undefined,
): CreateSharedExpensePayload | EditExpensePayload {
  const several = draft.severalPayers || (stored?.payers.length ?? 0) > 1;
  const fields = {
    amount,
    currency: draft.currency,
    date: draft.date,
    paymentMethod: draft.paymentMethod,
    location: draft.location,
    payerParticipantId: solePayer(draft, amount)[0].participantId,
    ...(several && { payers }),
  };
  const description = draft.description.trim();
  const split = shares && {
    shares,
    evenSplit: draft.splitMethod === "even",
  };
  const { category } = draft;
  if (stored) {
    // The category the editor opened with is left out, so the server keeps its
    // own: another member may have renamed it and added the old name again.
    const changed = categoryKey(category) !== categoryKey(stored.category);
    return {
      ...fields,
      ...(changed && { category }),
      ...split,
      description,
      version: stored.version,
    };
  }
  return {
    ...fields,
    category,
    ...split!,
    ...(description !== "" ? { description } : {}),
  };
}

// The people and amounts of a draft that may not change: those who have left.
export function departedMoney(
  stored: SharedExpense | undefined,
  options: AttributionOption[],
): DepartedMoney {
  const departedPayers = new Set(
    partitionShares(stored?.payers ?? [], options).departed,
  );
  return {
    shares: partitionShares(stored?.shares ?? [], options).departed,
    payers: fixedPayersOf(stored?.payers ?? [], (p) => departedPayers.has(p)),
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
    paidIds: inOptionOrder(input.paidIds, options),
  };
  const seed = stored ? draftOf(stored, options) : null;
  const { current } = partitionShares(stored?.shares ?? [], options);
  const departed = departedMoney(stored, options);
  const fixedShares = toInputs(departed.shares);
  const fixedPayers = toInputs(departed.payers);
  // The stored amount may be finer than the two decimals its input shows.
  const amount =
    stored && draft.amount === seed!.amount
      ? stored.amount
      : readDecimal(draft.amount);
  const remainder = remainingAmount(countable(amount), fixedShares);
  const { currency } = draft;
  const unsentSplit = seed !== null && sameSplit(draft, seed);
  // A split left as it was is not sent, so what is stored is what it previews.
  const evenAmounts = previewAmounts(
    draft,
    remainder,
    unsentSplit ? current : null,
  );
  const invalid = (errors: DraftErrors) =>
    ({ ok: false, errors, evenAmounts }) as const;

  const errors = fieldErrors(draft, amount, context, stored);
  const payers = payersToSend(
    draft,
    amount,
    fixedPayers,
    stored,
    seed !== null && samePaid(draft, seed),
  );
  if (stored && !unsentSplit) {
    const next = { amount, currency, shares: fixedShares, payers };
    const refused = refusedErrors(errors, next, stored, departed);
    if (refused) return invalid(refused);
  }
  const split = unsentSplit
    ? null
    : checkSplit(draft, amount, fixedShares, stored, errors.amount !== undefined);
  const money = { amount, currency, payers };
  Object.assign(
    errors,
    moneyErrors(draft, money, split?.error, fixedPayers, stored, errors.amount),
  );
  if (Object.keys(errors).length > 0) return invalid(errors);

  const payload = buildPayload(
    draft,
    amount,
    payers,
    split?.shares ?? null,
    stored,
  );
  return { ok: true, payload, evenAmounts };
}
