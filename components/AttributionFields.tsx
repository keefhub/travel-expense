"use client";

// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/TripSwitcher.tsx).
import type { ComponentProps, JSX } from "react";
import type {
  AttributionOption,
  FixedShare,
  SplitMethod,
} from "@/lib/sharedExpenses";
import PayerFields from "@/components/PayerFields";
import PersonAmounts from "@/components/PersonAmounts";

const SPLIT_METHODS: { value: SplitMethod; label: string }[] = [
  { value: "even", label: "Even" },
  { value: "exact", label: "Exact amount" },
];

// Fully controlled: everything it shows is owned by the parent
// (components/SharedExpenseEditor.tsx) and only ever changed through the
// callbacks below, so this component holds no state of its own. The parent
// computes the even-split amounts from the same values on every render, so
// switching split method cannot show a stale amount.
export default function AttributionFields({
  payers,
  ...props
}: {
  payers: ComponentProps<typeof PayerFields>;
  // Who can share the expense.
  options: AttributionOption[];
  // The expense's currency: how amounts are written.
  currency: string;
  // What each selected person owes when the split is even.
  evenAmounts: Record<string, number>;
  splitMethod: SplitMethod;
  onSplitMethodChange: (method: SplitMethod) => void;
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  exactAmounts: Record<string, string>;
  onExactAmountsChange: (amounts: Record<string, string>) => void;
  error?: string;
  // Shares that cannot change.
  fixedShares?: FixedShare[];
}): JSX.Element {
  return (
    <div className="card flex flex-col gap-4">
      <PayerFields {...payers} />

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

      <PersonAmounts
        title="Split among"
        people={props.options}
        selectedIds={props.selectedIds}
        onSelectedIdsChange={props.onSelectedIdsChange}
        amount={
          props.splitMethod === "even"
            ? { kind: "shown", values: props.evenAmounts, currency: props.currency }
            : {
                kind: "typed",
                label: (name) => `${name} share`,
                values: props.exactAmounts,
                onChange: props.onExactAmountsChange,
              }
        }
        fixed={props.fixedShares}
      />

      {props.error && (
        <p role="alert" className="notice notice-danger">
          {props.error}
        </p>
      )}
    </div>
  );
}
