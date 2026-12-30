"use client";

// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" (same reason as components/AttributionFields.tsx).
import { useId, type JSX } from "react";
import type { AttributionOption, FixedShare } from "@/lib/sharedExpenses";
import { formatAmount } from "@/lib/money";

const ROW =
  "flex min-h-14 items-center justify-between gap-3 border-b border-(--border) py-1.5 last:border-b-0 last:pb-0";

// What stands beside a ticked person: a figure, or a box to type it in.
export type PersonAmount =
  | { kind: "shown"; values: Record<string, number>; currency: string }
  | {
      kind: "typed";
      label(name: string): string;
      values: Record<string, string>;
      onChange(values: Record<string, string>): void;
    };

// A titled list of people to tick, with an amount each, then the rows that
// cannot change. Fully controlled: it holds no state of its own.
export default function PersonAmounts(props: {
  title: string;
  people: AttributionOption[];
  selectedIds: string[];
  onSelectedIdsChange(ids: string[]): void;
  amount: PersonAmount;
  fixed?: FixedShare[];
}): JSX.Element {
  const titleId = useId();

  function toggle(id: string, checked: boolean) {
    props.onSelectedIdsChange(
      checked ? [...props.selectedIds, id] : props.selectedIds.filter((other) => other !== id),
    );
  }

  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col">
      <span id={titleId} className="text-[0.9375rem] font-medium">
        {props.title}
      </span>
      {props.people.map((person) => {
        const checked = props.selectedIds.includes(person.id);
        return (
          <div key={person.id} className={ROW}>
            <label className="choice flex-1">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => toggle(person.id, e.target.checked)}
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">{person.name}</span>
            </label>
            {checked && <Amount person={person} amount={props.amount} />}
          </div>
        );
      })}
      {props.fixed?.map((row, index) => (
        <div key={index} className={`${ROW} text-(--muted)`}>
          <span className="min-w-0 break-words">{row.name}</span>
          <span className="shrink-0 font-mono">{formatAmount(row.amount, row.currency)}</span>
        </div>
      ))}
    </div>
  );
}

function Amount({
  person,
  amount,
}: {
  person: AttributionOption;
  amount: PersonAmount;
}): JSX.Element {
  if (amount.kind === "shown") {
    return (
      <span className="shrink-0 font-mono">
        {formatAmount(amount.values[person.id], amount.currency)}
      </span>
    );
  }
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={amount.label(person.name)}
      value={amount.values[person.id] ?? ""}
      onChange={(e) => amount.onChange({ ...amount.values, [person.id]: e.target.value })}
      className="w-32 shrink-0 text-right font-mono"
    />
  );
}
