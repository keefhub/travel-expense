"use client";

import type { JSX } from "react";
import type { AttributionOption, FixedShare } from "@/lib/sharedExpenses";
import Field from "@/components/Field";
import PersonAmounts from "@/components/PersonAmounts";

const PAYER_MODES = [
  { several: false, label: "One person paid" },
  { several: true, label: "Several people paid" },
];

function PayerMode({
  severalPayers,
  onChange,
  oneDisabled,
}: {
  severalPayers: boolean;
  onChange(several: boolean): void;
  oneDisabled: boolean;
}): JSX.Element {
  return (
    <fieldset>
      <legend className="mb-1.5">Who paid</legend>
      <div className="grid grid-cols-2 gap-2">
        {PAYER_MODES.map((mode) => (
          <label key={mode.label} className="choice choice-box">
            <input
              type="radio"
              name="severalPayers"
              checked={severalPayers === mode.several}
              disabled={!mode.several && oneDisabled}
              onChange={() => onChange(mode.several)}
            />
            {mode.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Who paid: one person, or several with an amount each. Fully controlled.
export default function PayerFields(props: {
  // Who can be ticked, and who can be picked as the one payer.
  options: AttributionOption[];
  payerOptions: AttributionOption[];
  // Payments that cannot change; while there is one, one payer cannot be chosen.
  fixedPayments?: FixedShare[];
  severalPayers: boolean;
  onSeveralPayersChange(several: boolean): void;
  payerId: string;
  onPayerChange(id: string): void;
  paidIds: string[];
  onPaidIdsChange(ids: string[]): void;
  paidAmounts: Record<string, string>;
  onPaidAmountsChange(amounts: Record<string, string>): void;
  error?: string;
}): JSX.Element {
  const hasFixed = (props.fixedPayments?.length ?? 0) > 0;

  return (
    <>
      <PayerMode
        severalPayers={props.severalPayers}
        onChange={props.onSeveralPayersChange}
        oneDisabled={hasFixed}
      />

      {props.severalPayers ? (
        <PersonAmounts
          title="Amounts paid"
          people={props.options}
          selectedIds={props.paidIds}
          onSelectedIdsChange={props.onPaidIdsChange}
          amount={{
            kind: "typed",
            label: (name) => `${name} paid`,
            values: props.paidAmounts,
            onChange: props.onPaidAmountsChange,
          }}
          fixed={props.fixedPayments}
        />
      ) : (
        <Field id="payer" label="Payer">
          {(control) => (
            <select
              {...control}
              value={props.payerId}
              onChange={(e) => props.onPayerChange(e.target.value)}
            >
              {props.payerOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {props.error && (
        <p role="alert" className="notice notice-danger">
          {props.error}
        </p>
      )}
    </>
  );
}
