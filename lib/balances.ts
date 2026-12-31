import type {
  SharedExchangeRate,
  BalanceLine,
  SharedSettlement,
  TripBalancesResult,
  TripUnsettled,
} from "@/lib/types";
import {
  amountProblem,
  apportion,
  formatMoney,
  isWholeUnitCurrency,
  readDecimal,
  writingProblem,
} from "@/lib/money";
import { usableRate } from "@/lib/currency";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";

export interface BalanceExpenseInput {
  amount: number;
  currency: string;
  payerId: string | null; // null = trip creator, same convention as SharedExpense.payerParticipantId
  payerName: string;
  // Several payers; `payerId` and `payerName` are then not netted.
  payers?: {
    id: string | null;
    name: string;
    amount: number;
    departed?: boolean;
  }[];
  shares: {
    id: string | null;
    name: string;
    amount: number;
    departed?: boolean; // the person has left the trip
  }[];
  wholeUnits?: boolean; // netted in whole units of a whole-unit trip currency
}

export interface BalanceSettlementInput {
  fromId: string | null; // null = trip creator, same convention as BalanceExpenseInput.payerId
  toId: string | null; // null = trip creator
  amount: number; // trip-currency; a settlement is never expressed in another currency
}

// Who may record or undo a payment: the trip owner or either of its two people.
export function maySettle(
  actor: string,
  line: { fromId: string | null; toId: string | null },
  ownerId: string
): boolean {
  return (
    actor === ownerId ||
    actor === (line.fromId ?? TRIP_CREATOR_ID) ||
    actor === (line.toId ?? TRIP_CREATOR_ID)
  );
}

type Converted = { shareCents: number[]; creditCents: number };

// A share that takes no rounding remainder: a departed one, or one of nothing.
const takesNoRemainder = (share: BalanceExpenseInput["shares"][number]) =>
  share.departed === true || Math.round(share.amount * 100) === 0;

// With no share able to take a remainder, the payer is credited only what the
// shares add up to.
function withCredit(
  expense: BalanceExpenseInput,
  shareCents: number[],
  convertedTotalCents: number
): Converted {
  const noTaker =
    expense.shares.length > 0 && expense.shares.every(takesNoRemainder);
  const creditCents = noTaker
    ? shareCents.reduce((sum, cents) => sum + cents, 0)
    : convertedTotalCents;
  return { shareCents, creditCents };
}

// The same in whole units of the trip currency.
function convertInWholeUnits(
  expense: BalanceExpenseInput,
  rate: number
): Converted {
  const total = Math.round(expense.amount * rate);
  const units = apportion(
    expense.shares.map((s) => ({
      amount: s.amount,
      fixed: takesNoRemainder(s),
    })),
    expense.amount,
    total
  );
  return withCredit(
    expense,
    units.map((unit) => unit * 100),
    total * 100
  );
}

// One expense in trip-currency cents: what each share owes, in share order, and
// what the payer is credited.
function convertExpense(
  expense: BalanceExpenseInput,
  rate: number
): Converted {
  const convertedTotalCents = Math.round(expense.amount * rate * 100);
  const originalTotalCents = Math.round(expense.amount * 100);

  // A departed share converts on its own rounding, so what that person owes
  // does not depend on the other shares. The last current share that owes
  // something takes what is left of the converted total.
  const shareCents = expense.shares.map((share) =>
    originalTotalCents === 0
      ? 0
      : Math.round(
          (Math.round(share.amount * 100) / originalTotalCents) *
            convertedTotalCents
        )
  );
  const remainderIndex = expense.shares.findLastIndex(
    (share) => !takesNoRemainder(share)
  );
  if (remainderIndex !== -1) {
    const othersCents = shareCents.reduce(
      (sum, cents, index) => (index === remainderIndex ? sum : sum + cents),
      0
    );
    shareCents[remainderIndex] = convertedTotalCents - othersCents;
  }

  return withCredit(expense, shareCents, convertedTotalCents);
}

// Who is credited what. Several payers divide the credit by what each paid. A
// departed payment converts on its own rounding; with every payer departed, the
// last one takes what is left.
function creditPayers(
  expense: BalanceExpenseInput,
  creditCents: number,
  centsPerUnit: number
): { id: string | null; name: string; cents: number }[] {
  const { payers } = expense;
  if (payers === undefined) {
    const { payerId: id, payerName: name } = expense;
    return [{ id, name, cents: creditCents }];
  }
  const allDeparted = payers.every((p) => p.departed);
  const units = apportion(
    payers.map((p, index) => ({
      amount: p.amount,
      fixed: p.departed && !(allDeparted && index === payers.length - 1),
    })),
    expense.amount,
    creditCents / centsPerUnit
  );
  return payers.map(({ id, name }, index) => ({
    id,
    name,
    cents: units[index] * centsPerUnit,
  }));
}

// The order balance lines are listed in.
export function compareBalanceLines(a: BalanceLine, b: BalanceLine): number {
  return (
    a.fromName.localeCompare(b.fromName) || a.toName.localeCompare(b.toName)
  );
}

// Matches creditors with debtors, largest first, into the fewest lines.
function matchDebts(
  netCents: Map<string, number>,
  names: Map<string, string>
): BalanceLine[] {
  const creditors = Array.from(netCents.entries())
    .filter(([, cents]) => cents > 0)
    .map(([id, cents]) => ({ id, name: names.get(id)!, cents }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const debtors = Array.from(netCents.entries())
    .filter(([, cents]) => cents < 0)
    .map(([id, cents]) => ({ id, name: names.get(id)!, cents: -cents }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const lines: BalanceLine[] = [];
  let i = 0;
  let j = 0;
  while (i < creditors.length && j < debtors.length) {
    const amountCents = Math.min(creditors[i].cents, debtors[j].cents);
    lines.push({
      fromId: debtors[j].id,
      fromName: debtors[j].name,
      toId: creditors[i].id,
      toName: creditors[i].name,
      amount: amountCents / 100,
    });
    creditors[i].cents -= amountCents;
    debtors[j].cents -= amountCents;
    if (!(creditors[i].cents > 0)) i += 1;
    if (!(debtors[j].cents > 0)) j += 1;
  }

  lines.sort(compareBalanceLines);

  return lines;
}

export function owesText(line: BalanceLine): string {
  return `${line.fromName} owes ${line.toName} `;
}

export function balanceText(line: BalanceLine, currency: string): string {
  return `${owesText(line)}${formatMoney(line.amount, currency)}`;
}

export function incompleteBalancesMessage(currencies: string[]): string {
  return `Balances are incomplete. Missing a rate for ${currencies.join(", ")}.`;
}

export function getTripBalances(
  expenses: BalanceExpenseInput[],
  tripCurrency: string,
  rates: Pick<SharedExchangeRate, "currency" | "rate">[],
  settlements: BalanceSettlementInput[] = []
): TripBalancesResult {
  const usedCurrencies = Array.from(new Set(expenses.map((e) => e.currency)));
  const missingCurrencies = usedCurrencies
    .filter((c) => usableRate(rates, c, tripCurrency) === null)
    .sort();

  if (missingCurrencies.length > 0) {
    return { lines: [], isComplete: false, missingCurrencies };
  }

  const netCents = new Map<string, number>();
  const names = new Map<string, string>();

  function addNet(id: string, name: string, deltaCents: number): void {
    netCents.set(id, (netCents.get(id) ?? 0) + deltaCents);
    if (!names.has(id)) names.set(id, name);
  }

  for (const expense of expenses) {
    // Not null: every missing currency returned above.
    const rate = usableRate(rates, expense.currency, tripCurrency)!;
    const wholeUnits = expense.wholeUnits && isWholeUnitCurrency(tripCurrency);
    const convert = wholeUnits ? convertInWholeUnits : convertExpense;
    const { creditCents, shareCents } = convert(expense, rate);

    for (const payer of creditPayers(expense, creditCents, wholeUnits ? 100 : 1)) {
      addNet(payer.id ?? TRIP_CREATOR_ID, payer.name, payer.cents);
    }

    expense.shares.forEach((share, index) => {
      addNet(share.id ?? TRIP_CREATOR_ID, share.name, -shareCents[index]);
    });
  }

  for (const settlement of settlements) {
    const fromId = settlement.fromId ?? TRIP_CREATOR_ID;
    const toId = settlement.toId ?? TRIP_CREATOR_ID;
    const cents = Math.round(settlement.amount * 100);
    addNet(fromId, names.get(fromId) ?? "", cents);
    addNet(toId, names.get(toId) ?? "", -cents);
  }

  const lines = matchDebts(netCents, names);

  return { lines, isComplete: true, missingCurrencies: [] };
}

// Everything still owed, whether or not every rate is there. What converts is
// netted in the trip currency with the payments taken off; each currency without
// a rate is netted by itself, and nothing is offset between the two.
export function getUnsettledTotals(
  expenses: BalanceExpenseInput[],
  tripCurrency: string,
  rates: Pick<SharedExchangeRate, "currency" | "rate">[],
  settlements: BalanceSettlementInput[]
): TripUnsettled {
  const { missingCurrencies } = getTripBalances(expenses, tripCurrency, rates);
  const convertible = expenses.filter(
    (e) => !missingCurrencies.includes(e.currency)
  );
  const groups = [
    {
      currency: tripCurrency,
      lines: getTripBalances(convertible, tripCurrency, rates, settlements)
        .lines,
    },
    ...missingCurrencies.map((currency) => ({
      currency,
      lines: getTripBalances(
        expenses.filter((e) => e.currency === currency),
        currency,
        []
      ).lines,
    })),
  ];
  return {
    missingCurrencies,
    totals: groups.filter((group) => group.lines.length > 0),
  };
}

export type PaymentDecision =
  | { ok: true; action: "record" | "repeat" }
  | { ok: false; reason: "key-reused" | "balance-changed" };

// In a whole-unit currency a payment with a fraction must be exactly what is owed.
function fractionProblem(
  amount: number,
  outstandingCents: number,
  currency: string
): string | null {
  return Math.round(amount * 100) === outstandingCents
    ? null
    : amountProblem(amount, currency);
}

// `stored` is the settlement already holding the request's retry key.
export function decidePayment(
  payment: BalanceSettlementInput,
  stored: BalanceSettlementInput | null,
  balances: TripBalancesResult,
  currency: string
): PaymentDecision {
  const amountCents = Math.round(payment.amount * 100);

  if (stored !== null) {
    const same =
      stored.fromId === payment.fromId &&
      stored.toId === payment.toId &&
      Math.round(stored.amount * 100) === amountCents;
    return same
      ? { ok: true, action: "repeat" }
      : { ok: false, reason: "key-reused" };
  }

  const line = balances.lines.find(
    (l) =>
      l.fromId === (payment.fromId ?? TRIP_CREATOR_ID) &&
      l.toId === (payment.toId ?? TRIP_CREATOR_ID)
  );
  const outstandingCents =
    line === undefined ? 0 : Math.round(line.amount * 100);

  return amountCents > outstandingCents ||
    fractionProblem(payment.amount, outstandingCents, currency) !== null
    ? { ok: false, reason: "balance-changed" }
    : { ok: true, action: "record" };
}

export type TripBalancesData = {
  balances: TripBalancesResult;
  tripCurrency: string;
  settlements: SharedSettlement[]; // newest first, undone ones included
  ownerId?: string; // a participant id; left out while the creator owns the trip
};

export async function fetchTripBalances(
  tripId: string,
  auth: ParticipantAuth
): Promise<TripResult<TripBalancesData>> {
  return tripRequest<TripBalancesData>(`/api/trips/${tripId}/balances`, {
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function fetchUnsettled(
  tripId: string,
  auth: ParticipantAuth
): Promise<TripResult<TripUnsettled>> {
  return tripRequest<TripUnsettled>(`/api/trips/${tripId}/unsettled`, {
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export type SettlementAmountValidation =
  | { valid: true; amount: number }
  | { valid: false; error: string };

export function validateSettlementAmount(
  amountInput: string,
  outstandingAmount: number,
  currency: string
): SettlementAmountValidation {
  const writing = writingProblem(amountInput);
  if (writing !== null) return { valid: false, error: writing };

  const amount = readDecimal(amountInput);
  // Also refuses what rounds to nothing.
  if (!(Math.round(amount * 100) > 0)) {
    return { valid: false, error: "Enter a valid amount greater than zero." };
  }

  const outstandingCents = Math.round(outstandingAmount * 100);
  if (Math.round(amount * 100) > outstandingCents) {
    return {
      valid: false,
      error: "This amount is more than the outstanding balance.",
    };
  }

  const problem = fractionProblem(amount, outstandingCents, currency);
  if (problem !== null) return { valid: false, error: problem };

  return { valid: true, amount };
}

export interface SettleBalanceInput {
  fromId: string | null;
  toId: string | null;
  amount: number;
  retryKey?: string;
}

export async function settleBalance(
  tripId: string,
  input: SettleBalanceInput,
  auth: ParticipantAuth
): Promise<TripResult<TripBalancesData>> {
  // Time limited: sent again under its retry key, it is recorded once.
  return tripRequest<TripBalancesData>(`/api/trips/${tripId}/settlements`, {
    method: "POST",
    auth,
    body: input,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function undoSettlement(
  tripId: string,
  settlementId: string,
  auth: ParticipantAuth
): Promise<TripResult<TripBalancesData>> {
  return tripRequest<TripBalancesData>(
    `/api/trips/${tripId}/settlements/${settlementId}/undo`,
    { method: "POST", auth, timeoutMs: REPLY_TIMEOUT_MS }
  );
}
