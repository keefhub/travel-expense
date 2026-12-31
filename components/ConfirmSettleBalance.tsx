import { useState } from "react";
import type { JSX } from "react";

import type { BalanceLine } from "@/lib/types";
import { owesText, validateSettlementAmount } from "@/lib/balances";
import { formatAmount, formatMoney } from "@/lib/money";
import Dialog, { useBlockEscape } from "@/components/Dialog";
import Field from "@/components/Field";

export default function ConfirmSettleBalance({
  line,
  tripCurrency,
  pending,
  onConfirm,
  onCancel,
}: {
  line: BalanceLine;
  tripCurrency: string;
  pending: boolean;
  onConfirm: (amount: number) => void;
  onCancel: () => void;
}): JSX.Element {
  const [amountInput, setAmountInput] = useState(() => formatAmount(line.amount, tripCurrency));
  const [error, setError] = useState<string | null>(null);
  // The payment's reply closes this window, so it stays until then.
  useBlockEscape(pending);

  function handleSettle() {
    const result = validateSettlementAmount(
      amountInput,
      line.amount,
      tripCurrency
    );
    if (!result.valid) {
      setError(result.error);
      return;
    }
    onConfirm(result.amount);
  }

  return (
    <Dialog
      title="Settle a balance"
      onClose={() => {
        if (!pending) onCancel();
      }}
    >
      <p>
        {owesText(line)}
        <span className="font-mono font-medium">{formatMoney(line.amount, tripCurrency)}</span>
      </p>
      <Field id="settleAmount" label="Amount to settle" error={error}>
        {(control) => (
          <input
            {...control}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="min-h-14 font-mono text-2xl font-semibold"
          />
        )}
      </Field>
      <div className="flex flex-col gap-2">
        <button type="button" className="btn-primary" disabled={pending} onClick={handleSettle}>
          Settle
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
