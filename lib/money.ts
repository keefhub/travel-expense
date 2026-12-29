// How a shared trip's money is written. Imports nothing.

const WHOLE_UNIT_CURRENCIES = new Set(["JPY", "KRW", "VND"]);

export function isWholeUnitCurrency(currency: string): boolean {
  return WHOLE_UNIT_CURRENCIES.has(currency);
}

// A stored fraction of a whole-unit currency keeps its two decimals.
export function formatAmount(amount: number, currency: string): string {
  const whole = isWholeUnitCurrency(currency) && Number.isInteger(amount);
  return amount.toFixed(whole ? 0 : 2);
}

export function formatMoney(amount: number, currency: string): string {
  return `${currency} ${formatAmount(amount, currency)}`;
}
