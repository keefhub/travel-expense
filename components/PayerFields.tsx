"use client";

import type { JSX } from "react";
import type { AttributionOption, FixedShare } from "@/lib/sharedExpenses";
import Field from "@/components/Field";
import PersonAmounts from "@/components/PersonAmounts";

const PAYER_MODES = [
  { value: "one", label: "One person paid" },
  { value: "several", label: "Several people paid" },
] as const;

// A titled row of radio buttons drawn as boxes.
export function RadioBoxes<T extends string>({
  title,
  name,
  columns,
  options,
  value,
  onChange,
  disabledValue,
}: {
  title: string;
  name: string;
  // The grid's column classes.
  columns: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
  disabledValue?: T;
}): JSX.Element {
  return (
    <fieldset>
      <legend className="mb-1.5">{title}</legend>
      <div className={`grid ${columns} gap-2`}>
        {options.map((option) => (
          <label key={option.value} className="choice choice-box">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={disabledValue === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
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
      <RadioBoxes
        title="Who paid"
        name="severalPayers"
        columns="grid-cols-2"
        options={PAYER_MODES}
        value={props.severalPayers ? "several" : "one"}
        onChange={(mode) => props.onSeveralPayersChange(mode === "several")}
        disabledValue={hasFixed ? "one" : undefined}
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
