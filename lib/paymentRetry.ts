import type { BalanceSettlementInput } from "@/lib/balances";

// The retry keys of one screen: a payment sent again carries the key it was first
// sent with, so the server records it once.
export function createPaymentRetry(): {
  keyFor(payment: BalanceSettlementInput): string;
  clear(): void;
} {
  const keys = new Map<string, string>();

  return {
    keyFor({ fromId, toId, amount }) {
      const id = JSON.stringify([fromId, toId, Math.round(amount * 100)]);
      const key = keys.get(id) ?? crypto.randomUUID();
      keys.set(id, key);
      return key;
    },
    clear() {
      keys.clear();
    },
  };
}
