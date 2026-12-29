"use client";

import { useState, type FormEvent, type JSX, type ReactNode } from "react";
import type { AttributionOption, SplitMethod } from "@/lib/sharedExpenses";
import { validateExpenseForm } from "@/lib/expenses";
import type {
  DraftCheck,
  DraftErrors,
  ExpenseDraft,
} from "@/lib/expenseDraft";
import AttributionFields from "@/components/AttributionFields";
import ExpenseFields from "@/components/ExpenseFields";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

// `message` is the failure to show under the fields, if there is one to show.
export type SaveOutcome =
  | { saved: true }
  | { saved: false; message: string | null };

/** The fields of a shared expense over one draft. */
export default function SharedExpenseEditor<Payload>({
  initialDraft,
  options,
  payerOptions,
  fixedShares,
  trip,
  categoryNames,
  check,
  submitLabel,
  onSave,
  onSubmitPress,
  onCancel,
  children,
}: {
  initialDraft: ExpenseDraft;
  options: AttributionOption[];
  payerOptions: AttributionOption[];
  fixedShares?: { name: string; amount: number }[];
  trip: { startDate: string; endDate: string };
  categoryNames: string[];
  check(draft: ExpenseDraft): DraftCheck<Payload>;
  submitLabel: string;
  onSave(payload: Payload): Promise<SaveOutcome>;
  onSubmitPress?(): void;
  // Given when the editor sits inside a screen: adds "Cancel".
  onCancel?(): void;
  // What the screen puts above the fields.
  children?: ReactNode;
}): JSX.Element {
  const [start] = useState(initialDraft);
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  useUnsavedChangesWarning(JSON.stringify(draft) !== JSON.stringify(start));

  const change = (changes: Partial<ExpenseDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  function handleSplitMethodChange(splitMethod: SplitMethod) {
    change({
      splitMethod,
      ...(splitMethod === "exact" ? { exactAmounts: {} } : {}),
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmitPress?.();
    run(async () => {
      const result = check(draft);
      if (!result.ok) {
        setErrors(result.errors);
        setSaveError(null);
        return "again";
      }
      setErrors({});
      const outcome = await onSave(result.payload);
      if (outcome.saved) return "done";
      setSaveError(outcome.message);
      return "again";
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={onCancel ? "flex flex-col gap-4" : "page"}
    >
      {children}

      <ExpenseFields
        values={draft}
        onChange={change}
        errors={errors}
        dateWarning={
          validateExpenseForm(draft, trip, categoryNames).warnings.date
        }
        categoryNames={categoryNames}
      />

      <AttributionFields
        options={options}
        payerOptions={payerOptions}
        currency={draft.currency}
        evenAmounts={check(draft).evenAmounts}
        fixedShares={fixedShares}
        payerId={draft.payerId}
        onPayerChange={(payerId) => change({ payerId })}
        splitMethod={draft.splitMethod}
        onSplitMethodChange={handleSplitMethodChange}
        selectedIds={draft.selectedIds}
        onSelectedIdsChange={(selectedIds) => change({ selectedIds })}
        exactAmounts={draft.exactAmounts}
        onExactAmountsChange={(exactAmounts) => change({ exactAmounts })}
        error={errors.split}
      />

      {saveError && (
        <p role="alert" className="notice notice-danger">
          {saveError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <button type="submit" className="btn-primary" disabled={pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
