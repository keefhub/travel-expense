"use client";

import { useCallback, useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/SharedExpenseForm.tsx).
import type { JSX } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getParticipants } from "@/lib/participants";
import { loadTrip, type TripViewer } from "@/lib/membership";
import { loadAll, type TripFailure, type TripResult } from "@/lib/tripApi";
import {
  buildAttributionOptions,
  deleteSharedExpense,
  getSharedExpense,
  updateSharedExpense,
  type AttributionOption,
} from "@/lib/sharedExpenses";
import {
  checkDraft,
  departedMoney,
  draftOf,
  type EditExpensePayload,
} from "@/lib/expenseDraft";
import { fetchTripCategories } from "@/lib/tripCategories";
import { formatAmount, formatMoney } from "@/lib/money";
import { isUnconfirmed } from "@/lib/tripErrors";
import type {
  Category,
  SaveOutcome,
  SharedExpense,
  SharedExpenseShare,
  SharedTripDetails,
  TripMembers,
} from "@/lib/types";
import ConfirmPanel from "@/components/ConfirmPanel";
import { ExpenseHeading, FieldList } from "@/components/ExpenseSummary";
import SharedExpenseEditor from "@/components/SharedExpenseEditor";
import TripLoadState from "@/components/TripLoadState";
import { useCategoryActions } from "@/hooks/useCategoryActions";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { useStillHere } from "@/hooks/useStillHere";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

// No reply, so the change may or may not have been made.
const DELETE_UNCONFIRMED =
  "The delete could not be confirmed. Check your connection and try again.";
const SAVE_UNCONFIRMED =
  "Your change could not be confirmed. Check your connection and try again.";

type DetailData = {
  expense: SharedExpense;
  members: TripMembers;
  trip: SharedTripDetails;
  categories: Category[];
};

export default function SharedExpenseDetail({
  token,
  expenseId,
}: {
  token: string;
  expenseId: string;
}): JSX.Element | null {
  const load = useCallback(
    async (viewer: TripViewer): Promise<TripResult<DetailData>> => {
      const result = await loadAll<
        [SharedExpense, TripMembers, SharedTripDetails, Category[]]
      >([
        getSharedExpense(viewer.tripId, expenseId, viewer.auth),
        getParticipants(viewer.tripId, viewer.auth),
        loadTrip(viewer),
        fetchTripCategories(viewer),
      ]);
      if (!result.ok) return result;
      const [expense, members, trip, categories] = result.data;
      return { ok: true, data: { expense, members, trip, categories } };
    },
    [expenseId]
  );
  const {
    state,
    reload,
    reloadStale,
    isStale,
    setData,
    reportFailure,
    pageReadMark,
  } = useSharedTrip(token, load);
  if (state.status === "ready") {
    return (
      <ExpenseView
        key={state.data.expense.id}
        token={token}
        viewer={state.viewer}
        data={state.data}
        isStale={isStale}
        reload={reload}
        reloadStale={reloadStale}
        setData={setData}
        reportFailure={reportFailure}
        pageReadMark={pageReadMark}
      />
    );
  }

  return (
    <TripLoadState
      heading="Expense details"
      state={state}
      onRetry={reload}
      missing={{ href: `/trips/${token}/expenses`, label: "Back to expenses" }}
    />
  );
}

type ExpenseViewProps = {
  token: string;
  viewer: TripViewer;
  data: DetailData;
  isStale: boolean;
  reload(): void;
  reloadStale(): void;
  setData(next: DetailData | ((previous: DetailData) => DetailData)): void;
  reportFailure(failure: TripFailure): boolean;
  pageReadMark(): number;
};

// Which of the editor and the delete panel is open, and what the screen says.
function useExpenseActions() {
  // The editor and the delete panel are never open together.
  const [open, setOpen] = useState<"editor" | "delete" | null>(null);
  const [deleted, setDeleted] = useState(false);
  // Why the last save was refused, or that someone else deleted the expense;
  // stays until a save or delete is sent again.
  const [notice, setNotice] = useState<string | null>(null);

  // Nothing is left to edit or delete; the old details stay.
  function showDeleted(message: string) {
    setNotice(message);
    setOpen(null);
    setDeleted(true);
  }

  return { open, setOpen, deleted, notice, setNotice, showDeleted };
}

// Sends the delete; a deleted expense leaves for the list.
function useExpenseDelete({
  token,
  viewer,
  expenseId,
  setNotice,
  showDeleted,
  reportFailure,
}: {
  token: string;
  viewer: TripViewer;
  expenseId: string;
  setNotice(notice: string | null): void;
  showDeleted(message: string): void;
  reportFailure(failure: TripFailure): boolean;
}) {
  const router = useRouter();
  const watchPlace = useStillHere();

  // What the panel is to show; null when the screen has dealt with it.
  return async function remove(): Promise<string | null> {
    setNotice(null);
    const ifStillHere = watchPlace();
    const result = await deleteSharedExpense(
      viewer.tripId,
      expenseId,
      viewer.auth
    );
    if (result.ok) {
      ifStillHere(() => router.replace(`/trips/${token}/expenses`));
      return null;
    }
    if (reportFailure(result.failure)) return null;
    const { kind, message } = result.failure;
    if (kind === "expense-deleted") {
      showDeleted(message);
      return null;
    }
    return isUnconfirmed(result.failure) ? DELETE_UNCONFIRMED : message;
  };
}

// What the screen does about a refused save; the editor shows what is returned.
function useRefusedSave({
  setOpen,
  setNotice,
  showDeleted,
  reloadStale,
  rereadCategories,
  reportFailure,
}: Pick<ExpenseViewProps, "reloadStale" | "reportFailure"> &
  Pick<
    ReturnType<typeof useExpenseActions>,
    "setOpen" | "setNotice" | "showDeleted"
  > & { rereadCategories(): void }) {
  return function refusedSave(failure: TripFailure): string | null {
    if (reportFailure(failure)) return null;
    const { kind, message } = failure;
    if (
      kind === "members-changed" ||
      kind === "expense-changed" ||
      kind === "expense-deleted"
    ) {
      if (kind === "expense-deleted") {
        showDeleted(message);
      } else {
        setNotice(message);
        setOpen(null);
        reloadStale();
      }
      return null;
    }
    // The editor stays open with what was typed; only the choices are re-read.
    if (kind === "expense-category-changed") rereadCategories();
    return isUnconfirmed(failure) ? SAVE_UNCONFIRMED : message;
  };
}

// Sends the editor's changes and applies what comes back.
function useExpenseSave(
  props: Pick<
    ExpenseViewProps,
    "viewer" | "data" | "reloadStale" | "setData" | "reportFailure"
  > &
    Pick<
      ReturnType<typeof useExpenseActions>,
      "setOpen" | "setNotice" | "showDeleted"
    > & { rereadCategories(): void }
) {
  const { viewer, data, setOpen, setData } = props;
  const refusedSave = useRefusedSave(props);

  return async function save(
    payload: EditExpensePayload
  ): Promise<SaveOutcome> {
    const result = await updateSharedExpense(
      viewer.tripId,
      data.expense.id,
      payload,
      viewer.auth
    );
    if (!result.ok) {
      return { saved: false, message: refusedSave(result.failure) };
    }
    // The newest data: the categories may have changed while this was sent.
    setData((previous) => ({ ...previous, expense: result.data }));
    setOpen(null);
    return { saved: true };
  };
}

// Mounted only once the expense is loaded, and stays mounted across a reload.
function ExpenseView(props: ExpenseViewProps): JSX.Element {
  const { token, data, isStale } = props;
  const { expense } = data;
  const actions = useExpenseActions();
  const { open, setOpen, deleted, notice, setNotice } = actions;
  const categoryActions = useCategoryActions({
    viewer: props.viewer,
    setCategories: (categories) =>
      props.setData((previous) => ({ ...previous, categories })),
    reload: props.reload,
    reportFailure: props.reportFailure,
    pageReadMark: props.pageReadMark,
  });
  const save = useExpenseSave({
    ...props,
    ...actions,
    rereadCategories: () => void categoryActions.refresh(),
  });
  const remove = useExpenseDelete({
    ...props,
    ...actions,
    expenseId: expense.id,
  });

  return (
    <div className="page">
      <ExpenseSummaryView expense={expense} />
      {notice && (
        <p role="alert" className="notice notice-danger">
          {notice}
        </p>
      )}
      {open === null && !deleted && (
        <ExpenseButtons disabled={isStale} onOpen={setOpen} />
      )}
      {open === "editor" && (
        <ExpenseEdit
          data={data}
          addCategory={categoryActions.add}
          onSave={save}
          onSubmitPress={() => setNotice(null)}
          onCancel={() => setOpen(null)}
        />
      )}
      {open === "delete" && (
        <ExpenseDelete
          expense={expense}
          onDelete={remove}
          onCancel={() => setOpen(null)}
        />
      )}
      <Link href={`/trips/${token}/expenses`} className="link self-start">
        Back to expenses
      </Link>
    </div>
  );
}

function ExpenseButtons({
  disabled,
  onOpen,
}: {
  disabled: boolean;
  onOpen(open: "editor" | "delete"): void;
}): JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="btn-secondary"
        onClick={() => onOpen("editor")}
        disabled={disabled}
      >
        Edit expense
      </button>
      <button
        type="button"
        className="btn-danger"
        onClick={() => onOpen("delete")}
        disabled={disabled}
      >
        Delete expense
      </button>
    </div>
  );
}

// Asks before deleting. A failure keeps the panel open, to try again.
function ExpenseDelete({
  expense,
  onDelete,
  onCancel,
}: {
  expense: SharedExpense;
  onDelete(): Promise<string | null>;
  onCancel(): void;
}): JSX.Element {
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  function confirm() {
    run(async () => {
      setError(null);
      const message = await onDelete();
      // With no message the screen has moved on, so the button stays closed.
      if (message === null) return "done";
      setError(message);
      return "again";
    });
  }

  return (
    <ConfirmPanel
      title="Delete this expense?"
      headingLevel={2}
      confirmLabel="Yes, delete"
      tone="danger"
      pending={pending}
      error={error}
      onConfirm={confirm}
      onCancel={onCancel}
    >
      <p>
        {formatMoney(expense.amount, expense.currency)} for {expense.category}{" "}
        on {expense.date} will be removed from the list and the balances. It
        cannot be restored.
      </p>
    </ConfirmPanel>
  );
}

// A titled list of people and an amount each.
function PeopleList({
  title,
  people,
  write,
}: {
  title: string;
  people: SharedExpenseShare[];
  write(amount: number): string;
}): JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <span className="section-title">{title}</span>
      <ul className="list-card">
        {people.map((person) => (
          <li key={person.participantId ?? "creator"} className="row">
            <span className="min-w-0 break-words">{person.name}</span>
            <span className="shrink-0 font-mono">{write(person.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Everything that is stored about the expense.
function ExpenseSummaryView({
  expense,
}: {
  expense: SharedExpense;
}): JSX.Element {
  return (
    <>
      <ExpenseHeading
        currency={expense.currency}
        amount={formatAmount(expense.amount, expense.currency)}
      />
      <FieldList
        fields={[
          { label: "Category", value: expense.category },
          { label: "Date", value: expense.date, mono: true },
          { label: "Payment method", value: expense.paymentMethod },
          { label: "Location", value: expense.location },
          {
            label: "Description",
            value: expense.description ?? "No description entered.",
          },
          ...(expense.payers.length === 1
            ? [{ label: "Payer", value: expense.payerName }]
            : []),
        ]}
      />
      {expense.payers.length > 1 && (
        <PeopleList
          title="Paid by"
          people={expense.payers}
          write={(amount) => formatMoney(amount, expense.currency)}
        />
      )}
      <PeopleList
        title="Split"
        people={expense.shares}
        write={(amount) => formatAmount(amount, expense.currency)}
      />
      {expense.editedByName !== undefined && (
        <p className="text-sm text-(--muted)">
          Last edited by {expense.editedByName}.
        </p>
      )}
    </>
  );
}

// What an editor starts from. A departed person's share is shown but cannot be
// changed; a departed payer stays offered while the expense holds them.
function seedEditor({ expense, members }: DetailData) {
  const options = buildAttributionOptions(members);
  const initialDraft = draftOf(expense, options);
  const payerOptions: AttributionOption[] = options.some(
    (option) => option.id === initialDraft.payerId
  )
    ? options
    : [
        ...options,
        {
          id: initialDraft.payerId,
          name: `${expense.payerName} (left the trip)`,
        },
      ];
  const departed = departedMoney(expense, options);
  const inCurrency = (entry: SharedExpenseShare) => ({
    ...entry,
    currency: expense.currency,
  });
  return {
    options,
    payerOptions,
    initialDraft,
    fixedShares: departed.shares.map(inCurrency),
    fixedPayments: departed.payers.map(inCurrency),
  };
}

// Mounted by each press of "Edit expense", so it starts from the data loaded
// then and "Cancel" discards what was typed. A later reload changes only the
// category choices and the category the expense holds.
function ExpenseEdit({
  data,
  addCategory,
  onSave,
  onSubmitPress,
  onCancel,
}: {
  data: DetailData;
  addCategory(name: string): Promise<SaveOutcome>;
  onSave(payload: EditExpensePayload): Promise<SaveOutcome>;
  onSubmitPress(): void;
  onCancel(): void;
}): JSX.Element {
  const { trip, categories } = data;
  // What is compared and sent, `version` included, stays as it was at the press,
  // so a re-save cannot overwrite another member's edit.
  const [expense] = useState(data.expense);
  const [seed] = useState(() => seedEditor(data));
  const { options } = seed;

  return (
    <SharedExpenseEditor
      {...seed}
      trip={trip}
      offeredCategories={categories.map((c) => c.name)}
      storedCategory={data.expense.category}
      addCategory={addCategory}
      check={(draft, categoryNames) =>
        checkDraft(draft, { trip, categoryNames, options, stored: expense })
      }
      submitLabel="Save changes"
      onSave={onSave}
      onSubmitPress={onSubmitPress}
      onCancel={onCancel}
    />
  );
}
