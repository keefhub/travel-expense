"use client";

// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/TripSwitcher.tsx).
import type { JSX } from "react";
import type { AttributionOption, SplitMethod } from "@/lib/sharedExpenses";
import { calculateEvenSplit } from "@/lib/sharedExpenses";
import Field from "@/components/Field";
import { formatAmount } from "@/lib/money";

const SPLIT_METHODS: { value: SplitMethod; label: string }[] = [
  { value: "even", label: "Even" },
  { value: "exact", label: "Exact amount" },
];

const SHARE_ROW =
  "flex min-h-14 items-center justify-between gap-3 border-b border-(--border) py-1.5 last:border-b-0 last:pb-0";

// Fully controlled: payerId, splitMethod, selectedIds and exactAmounts are all
// owned by the parent (components/SharedExpenseForm.tsx / SharedExpenseDetail.tsx)
// and only ever changed through the callbacks below, so this component holds no
// state of its own. Even-split amounts are never stored either; they are computed
// fresh on every render, which is why switching split method cannot show a stale
// amount.
export default function AttributionFields(props: {
  options: AttributionOption[];
  // The expense's currency: how amounts are divided and written.
  currency: string;
  totalAmount: number;
  payerId: string;
  onPayerChange: (id: string) => void;
  splitMethod: SplitMethod;
  onSplitMethodChange: (method: SplitMethod) => void;
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  exactAmounts: Record<string, string>;
  onExactAmountsChange: (amounts: Record<string, string>) => void;
  error?: string;
  // Shares that cannot change; totalAmount is then what they leave.
  fixedShares?: { name: string; amount: number }[];
}): JSX.Element {
  const evenAmounts =
    props.splitMethod === "even"
      ? calculateEvenSplit(props.totalAmount, props.selectedIds, props.currency)
      : {};

  function toggle(id: string, checked: boolean) {
    props.onSelectedIdsChange(
      checked ? [...props.selectedIds, id] : props.selectedIds.filter((other) => other !== id),
    );
  }

  return (
    <div className="card flex flex-col gap-4">
      <Field id="payer" label="Payer">
        {(control) => (
          <select
            {...control}
            value={props.payerId}
            onChange={(e) => props.onPayerChange(e.target.value)}
          >
            {props.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      <fieldset>
        <legend className="mb-1.5">Split method</legend>
        <div className="grid grid-cols-[2fr_3fr] gap-2">
          {SPLIT_METHODS.map((method) => (
            <label key={method.value} className="choice choice-box">
              <input
                type="radio"
                name="splitMethod"
                value={method.value}
                checked={props.splitMethod === method.value}
                onChange={() => props.onSplitMethodChange(method.value)}
              />
              {method.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col">
        <span className="text-[0.9375rem] font-medium">Split among</span>
        {props.options.map((option) => {
          const checked = props.selectedIds.includes(option.id);
          return (
            <div key={option.id} className={SHARE_ROW}>
              <label className="choice flex-1">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => toggle(option.id, e.target.checked)}
                />
                {option.name}
              </label>
              {checked && props.splitMethod === "even" && (
                <span className="shrink-0 font-mono">{formatAmount(evenAmounts[option.id], props.currency)}</span>
              )}
              {checked && props.splitMethod === "exact" && (
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`${option.name} share`}
                  value={props.exactAmounts[option.id] ?? ""}
                  onChange={(e) =>
                    props.onExactAmountsChange({
                      ...props.exactAmounts,
                      [option.id]: e.target.value,
                    })
                  }
                  className="w-32 shrink-0 text-right font-mono"
                />
              )}
            </div>
          );
        })}
        {props.fixedShares?.map((share, index) => (
          <div key={index} className={`${SHARE_ROW} text-(--muted)`}>
            <span className="min-w-0 break-words">{share.name}</span>
            <span className="shrink-0 font-mono">{formatAmount(share.amount, props.currency)}</span>
          </div>
        ))}
      </div>

      {props.error && (
        <p role="alert" className="notice notice-danger">
          {props.error}
        </p>
      )}
    </div>
  );
}
