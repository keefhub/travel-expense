"use client";

import {
  useState,
  type FormEvent,
  type JSX,
  type ReactNode,
} from "react";
import type {
  AttributionOption,
  FixedShare,
  SplitMethod,
} from "@/lib/sharedExpenses";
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

type SharedExpenseEditorProps<Payload> = {
  initialDraft: ExpenseDraft;
  options: AttributionOption[];
  payerOptions: AttributionOption[];
  fixedShares?: FixedShare[];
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
};

// One shared expense form: what it holds, its errors and its saving.
function useExpenseDraft<Payload>({
  initialDraft,
  check,
  onSave,
  onSubmitPress,
}: Pick<
  SharedExpenseEditorProps<Payload>,
  "initialDraft" | "check" | "onSave" | "onSubmitPress"
>) {
  const [start] = useState(initialDraft);
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  useUnsavedChangesWarning(JSON.stringify(draft) !== JSON.stringify(start));

  const change = (changes: Partial<ExpenseDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  function changeSplitMethod(splitMethod: SplitMethod) {
    change({
      splitMethod,
      ...(splitMethod === "exact" ? { exactAmounts: {} } : {}),
    });
  }

  function submit(e: FormEvent) {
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

  return {
    draft,
    change,
    changeSplitMethod,
    errors,
    saveError,
    pending,
    submit,
    evenAmounts: check(draft).evenAmounts,
  };
}

/** The fields of a shared expense over one draft. */
export default function SharedExpenseEditor<Payload>(
  props: SharedExpenseEditorProps<Payload>,
): JSX.Element {
  const { trip, categoryNames, onCancel } = props;
  const form = useExpenseDraft(props);
  const { draft, change, errors, pending } = form;

  return (
    <form
      onSubmit={form.submit}
      className={onCancel ? "flex flex-col gap-4" : "page"}
    >
      {props.children}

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
        options={props.options}
        payerOptions={props.payerOptions}
        currency={draft.currency}
        evenAmounts={form.evenAmounts}
        fixedShares={props.fixedShares}
        payerId={draft.payerId}
        onPayerChange={(payerId) => change({ payerId })}
        splitMethod={draft.splitMethod}
        onSplitMethodChange={form.changeSplitMethod}
        selectedIds={draft.selectedIds}
        onSelectedIdsChange={(selectedIds) => change({ selectedIds })}
        exactAmounts={draft.exactAmounts}
        onExactAmountsChange={(exactAmounts) => change({ exactAmounts })}
        error={errors.split}
      />

      <EditorFooter
        error={form.saveError}
        submitLabel={props.submitLabel}
        pending={pending}
        onCancel={onCancel}
      />
    </form>
  );
}

// Both buttons wait for a save in flight, so its reply cannot land on a newer action.
function EditorFooter({
  error,
  submitLabel,
  pending,
  onCancel,
}: {
  error: string | null;
  submitLabel: string;
  pending: boolean;
  onCancel?(): void;
}): JSX.Element {
  return (
    <>
      {error && (
        <p role="alert" className="notice notice-danger">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <button type="submit" className="btn-primary" disabled={pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            className="btn-secondary"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </button>
        )}
      </div>
    </>
  );
}
