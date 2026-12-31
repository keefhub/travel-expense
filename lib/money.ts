// How a shared trip's money is written. Imports nothing.

const WHOLE_UNIT_CURRENCIES = new Set(["JPY", "KRW", "VND"]);

export function isWholeUnitCurrency(currency: string): boolean {
  return WHOLE_UNIT_CURRENCIES.has(currency);
}

// The integer units money is added in: what the currency shows, so whole yen,
// won and dong and otherwise cents.
export function toUnits(amount: number, currency: string): number {
  return Math.round(isWholeUnitCurrency(currency) ? amount : amount * 100);
}

export function fromUnits(units: number, currency: string): number {
  return isWholeUnitCurrency(currency) ? units : units / 100;
}

// A stored fraction of a whole-unit currency keeps its two decimals.
export function formatAmount(amount: number, currency: string): string {
  const whole = isWholeUnitCurrency(currency) && Number.isInteger(amount);
  // From here on `toFixed` writes an exponent.
  if (Math.abs(amount) >= 1e21) {
    return decimalText(amount) + (whole ? "" : ".00");
  }
  return amount.toFixed(whole ? 0 : 2);
}

// The number as it can be typed: every digit, never an exponent. A negative one
// only when it is large.
export function decimalText(value: number): string {
  const [digits, exponent] = String(value).split("e");
  if (exponent === undefined) return digits;
  const [whole, fraction = ""] = digits.split(".");
  const shift = Number(exponent);
  return shift < 0
    ? `0.${"0".repeat(-shift - 1)}${whole}${fraction}`
    : whole + fraction.padEnd(shift, "0");
}

// A typed number, written as plain decimals. Anything else, such as "0x10" or
// "1e3", is NaN.
export function readDecimal(text: string): number {
  const trimmed = text.trim();
  return /^(\d+(\.\d*)?|\.\d+)$/.test(trimmed) ? Number(trimmed) : NaN;
}

export function formatMoney(amount: number, currency: string): string {
  return `${currency} ${formatAmount(amount, currency)}`;
}

// A comma means "thousands" to some and "decimals" to others, so a number with
// one is refused and never read either way.
const COMMA_MESSAGE =
  "Do not use commas. Write the number like 1000 or 1.5.";

const PLAIN_MESSAGE =
  "Use only digits and a point. Write the number like 1000 or 1.5.";

// Why a typed number is refused for how it is written, or null.
export function writingProblem(text: string): string | null {
  if (text.includes(",")) return COMMA_MESSAGE;
  return Number.isNaN(readDecimal(text)) && Number(text) > 0
    ? PLAIN_MESSAGE
    : null;
}

export function wholeAmountsMessage(currency: string): string {
  return `${currency} amounts are whole numbers.`;
}

export const TOO_SMALL_MESSAGE =
  "Amounts smaller than 0.01 cannot be recorded.";

// Why an amount above zero is too fine for its currency, or null.
export function amountProblem(amount: number, currency: string): string | null {
  if (isWholeUnitCurrency(currency)) {
    return Number.isInteger(amount) ? null : wholeAmountsMessage(currency);
  }
  return toUnits(amount, currency) === 0 ? TOO_SMALL_MESSAGE : null;
}

// Integer units divided evenly, one extra each to the last ones.
export function spreadUnits(total: number, count: number): number[] {
  const base = Math.floor(total / count);
  const extra = total - base * count;
  return Array.from({ length: count }, (_, index) =>
    index < count - extra ? base : base + 1
  );
}

// `converted` units shared in proportion to each part of `total`. What rounding
// leaves over or short moves one unit at a time through the last parts that are
// not fixed.
export function apportion(
  parts: { amount: number; fixed?: boolean }[],
  total: number,
  converted: number
): number[] {
  const units = parts.map((part) =>
    total === 0 ? 0 : Math.round((part.amount / total) * converted)
  );
  const free = parts.flatMap((part, index) => (part.fixed ? [] : [index]));
  const owing = free.filter((index) => parts[index].amount > 0);
  const takers = (owing.length > 0 ? owing : free.slice(-1)).reverse();
  if (takers.length === 0) return units;

  const difference = converted - units.reduce((sum, unit) => sum + unit, 0);
  for (let moved = 0; moved < Math.abs(difference); moved += 1) {
    units[takers[moved % takers.length]] += Math.sign(difference);
  }
  return units;
}
