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
import {
  applyDraftChange,
  categoryChoices,
  withoutGonePeople,
  type DraftCheck,
  type DraftErrors,
  type ExpenseDraft,
} from "@/lib/expenseDraft";
import type { SaveOutcome } from "@/lib/types";
import AddCategoryModal from "@/components/AddCategoryModal";
import AttributionFields from "@/components/AttributionFields";
import ExpenseFields from "@/components/ExpenseFields";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

type SharedExpenseEditorProps<Payload> = {
  initialDraft: ExpenseDraft;
  options: AttributionOption[];
  payerOptions: AttributionOption[];
  fixedShares?: FixedShare[];
  fixedPayments?: FixedShare[];
  trip: { startDate: string; endDate: string };
  // The names the trip offers now.
  offeredCategories: string[];
  // The category the edited expense holds now; null when recording.
  storedCategory: string | null;
  addCategory(name: string): Promise<SaveOutcome>;
  check(draft: ExpenseDraft, categoryNames: string[]): DraftCheck<Payload>;
  submitLabel: string;
  onSave(payload: Payload): Promise<SaveOutcome>;
  onSubmitPress?(): void;
  // Given when the editor sits inside a screen: adds "Cancel".
  onCancel?(): void;
  // What the screen puts above the fields.
  children?: ReactNode;
};

// A draft as it is shown, checked and sent: someone no longer offered, and a
// category no longer listed, are left out of it.
function offeredDraft(
  held: ExpenseDraft,
  payerOptions: AttributionOption[],
  offeredCategories: string[],
  storedCategory: string | null,
  startPayerId: string,
): { draft: ExpenseDraft; categoryNames: string[] } {
  const { names, category } = categoryChoices(
    offeredCategories,
    held.category,
    storedCategory,
  );
  return {
    draft: {
      ...withoutGonePeople(held, payerOptions, startPayerId),
      category,
    },
    categoryNames: names,
  };
}

// Checking and sending the draft, with the errors either one leaves.
function useDraftSave<Payload>({
  draft,
  categoryNames,
  check,
  onSave,
  onSubmitPress,
}: Pick<
  SharedExpenseEditorProps<Payload>,
  "check" | "onSave" | "onSubmitPress"
> & { draft: ExpenseDraft; categoryNames: string[] }) {
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmitPress?.();
    run(async () => {
      const result = check(draft, categoryNames);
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

  return { errors, saveError, pending, submit };
}

type DraftSource<Payload> = Pick<
  SharedExpenseEditorProps<Payload>,
  | "initialDraft"
  | "payerOptions"
  | "offeredCategories"
  | "storedCategory"
  | "check"
  | "onSave"
  | "onSubmitPress"
>;

// One shared expense form: what it holds and its saving.
function useExpenseDraft<Payload>({
  initialDraft,
  payerOptions,
  offeredCategories,
  storedCategory,
  check,
  onSave,
  onSubmitPress,
}: DraftSource<Payload>) {
  const [start] = useState(initialDraft);
  const [held, setDraft] = useState(start);
  const offered = (of: ExpenseDraft) =>
    offeredDraft(
      of,
      payerOptions,
      offeredCategories,
      storedCategory,
      start.payerId,
    );
  const { draft, categoryNames } = offered(held);
  const saving = useDraftSave({
    draft,
    categoryNames,
    check,
    onSave,
    onSubmitPress,
  });

  useUnsavedChangesWarning(
    JSON.stringify(draft) !== JSON.stringify(offered(start).draft),
    { saving: saving.pending },
  );

  const change = (changes: Partial<ExpenseDraft>) =>
    setDraft((current) => applyDraftChange(current, changes));

  function changeSplitMethod(splitMethod: SplitMethod) {
    change({
      splitMethod,
      ...(splitMethod === "exact" ? { exactAmounts: {} } : {}),
    });
  }

  return {
    draft,
    categoryNames,
    change,
    changeSplitMethod,
    ...saving,
    evenAmounts: check(draft, categoryNames).evenAmounts,
  };
}

// The draft's payer fields and what changes them.
function payerFields<Payload>(
  { options, payerOptions, fixedPayments }: SharedExpenseEditorProps<Payload>,
  { draft, change, errors }: ReturnType<typeof useExpenseDraft<Payload>>,
) {
  return {
    options,
    payerOptions,
    fixedPayments,
    severalPayers: draft.severalPayers,
    onSeveralPayersChange: (severalPayers: boolean) => change({ severalPayers }),
    payerId: draft.payerId,
    onPayerChange: (payerId: string) => change({ payerId }),
    paidIds: draft.paidIds,
    onPaidIdsChange: (paidIds: string[]) => change({ paidIds }),
    paidAmounts: draft.paidAmounts,
    onPaidAmountsChange: (paidAmounts: Record<string, string>) =>
      change({ paidAmounts }),
    error: errors.payers,
  };
}

// Who paid for the draft and who owes it.
function EditorAttribution<Payload>({
  props,
  form,
}: {
  props: SharedExpenseEditorProps<Payload>;
  form: ReturnType<typeof useExpenseDraft<Payload>>;
}): JSX.Element {
  const { draft, change, errors } = form;
  return (
    <AttributionFields
      payers={payerFields(props, form)}
      options={props.options}
      currency={draft.currency}
      evenAmounts={form.evenAmounts}
      fixedShares={props.fixedShares}
      splitMethod={draft.splitMethod}
      onSplitMethodChange={form.changeSplitMethod}
      selectedIds={draft.selectedIds}
      onSelectedIdsChange={(selectedIds) => change({ selectedIds })}
      exactAmounts={draft.exactAmounts}
      onExactAmountsChange={(exactAmounts) => change({ exactAmounts })}
      error={errors.split}
    />
  );
}

/** The fields of a shared expense over one draft. */
export default function SharedExpenseEditor<Payload>(
  props: SharedExpenseEditorProps<Payload>,
): JSX.Element {
  const { trip, onCancel } = props;
  const form = useExpenseDraft(props);
  const { draft, categoryNames, change, errors, pending } = form;
  const [adding, setAdding] = useState(false);

  // The window has its own form, so it sits outside this one.
  return (
    <>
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
          onAddCategory={() => setAdding(true)}
        />

        <EditorAttribution props={props} form={form} />

        <EditorFooter
          error={form.saveError}
          submitLabel={props.submitLabel}
          pending={pending}
          onCancel={onCancel}
        />
      </form>
      {adding && (
        <AddCategoryModal
          add={props.addCategory}
          onAdded={(category) => {
            change({ category });
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </>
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
