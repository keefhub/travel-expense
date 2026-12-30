import type { BalanceSettlementInput } from "@/lib/balances";

// The retry keys of one screen: a request sent again under the same id carries
// the key it was first sent with, so the server applies it once.
export function createRetryKeys(): {
  keyFor(id: string): string;
  forget(id: string): void;
  clear(): void;
} {
  const keys = new Map<string, string>();

  return {
    keyFor(id) {
      const key = keys.get(id) ?? crypto.randomUUID();
      keys.set(id, key);
      return key;
    },
    forget(id) {
      keys.delete(id);
    },
    clear() {
      keys.clear();
    },
  };
}

// The same for payments: the same people and amount are the same payment.
export function createPaymentRetry(): {
  keyFor(payment: BalanceSettlementInput): string;
  clear(): void;
} {
  const keys = createRetryKeys();

  return {
    keyFor({ fromId, toId, amount }) {
      return keys.keyFor(JSON.stringify([fromId, toId, Math.round(amount * 100)]));
    },
    clear: keys.clear,
  };
}
