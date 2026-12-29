"use client";

import { useCallback, useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/SharedExpenseForm.tsx).
import type { JSX } from "react";
import Link from "next/link";
import { getParticipants } from "@/lib/participants";
import { loadTrip, type TripViewer } from "@/lib/membership";
import { loadAll, type TripFailure, type TripResult } from "@/lib/tripApi";
import {
  buildAttributionOptions,
  getSharedExpense,
  partitionShares,
  updateSharedExpense,
  type AttributionOption,
} from "@/lib/sharedExpenses";
import {
  checkDraft,
  draftOf,
  type EditExpensePayload,
} from "@/lib/expenseDraft";
import { getAllCategories } from "@/lib/categories";
import { formatAmount } from "@/lib/money";
import type {
  SharedExpense,
  SharedTripDetails,
  TripMembers,
} from "@/lib/types";
import { ExpenseHeading, FieldList } from "@/components/ExpenseSummary";
import SharedExpenseEditor, {
  type SaveOutcome,
} from "@/components/SharedExpenseEditor";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";

type DetailData = {
  expense: SharedExpense;
  members: TripMembers;
  trip: SharedTripDetails;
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
        [SharedExpense, TripMembers, SharedTripDetails]
      >([
        getSharedExpense(viewer.tripId, expenseId, viewer.auth),
        getParticipants(viewer.tripId, viewer.auth),
        loadTrip(viewer),
      ]);
      if (!result.ok) return result;
      const [expense, members, trip] = result.data;
      return { ok: true, data: { expense, members, trip } };
    },
    [expenseId]
  );
  const { state, reload, reloadStale, isStale, setData, reportFailure } =
    useSharedTrip(token, load);
  if (state.status === "ready") {
    return (
      <ExpenseView
        key={state.data.expense.id}
        token={token}
        viewer={state.viewer}
        data={state.data}
        isStale={isStale}
        reloadStale={reloadStale}
        setData={setData}
        reportFailure={reportFailure}
      />
    );
  }

  return (
    <TripLoadState heading="Expense details" state={state} onRetry={reload} />
  );
}

// Mounted only once the expense is loaded, and stays mounted across a reload.
function ExpenseView({
  token,
  viewer,
  data,
  isStale,
  reloadStale,
  setData,
  reportFailure,
}: {
  token: string;
  viewer: TripViewer;
  data: DetailData;
  isStale: boolean;
  reloadStale(): void;
  setData(data: DetailData): void;
  reportFailure(failure: TripFailure): boolean;
}): JSX.Element {
  const { expense } = data;
  const [editing, setEditing] = useState(false);
  const [deleted, setDeleted] = useState(false);
  // Why the last save was refused; stays until "Save changes" is pressed again.
  const [notice, setNotice] = useState<string | null>(null);

  // What the screen does about a refused save; the editor shows what is returned.
  function refusedSave(failure: TripFailure): string | null {
    if (reportFailure(failure)) return null;
    const { kind, message } = failure;
    if (
      kind === "members-changed" ||
      kind === "expense-changed" ||
      kind === "expense-deleted"
    ) {
      setNotice(message);
      setEditing(false);
      if (kind === "expense-deleted") setDeleted(true);
      else reloadStale();
      return null;
    }
    return kind === "no-reply" || kind === "server-error"
      ? `Your change was not saved. ${message}`
      : message;
  }

  async function save(payload: EditExpensePayload): Promise<SaveOutcome> {
    const result = await updateSharedExpense(
      viewer.tripId,
      expense.id,
      payload,
      viewer.auth
    );
    if (!result.ok) {
      return { saved: false, message: refusedSave(result.failure) };
    }
    setData({ ...data, expense: result.data });
    setEditing(false);
    return { saved: true };
  }

  return (
    <div className="page">
      <ExpenseSummaryView expense={expense} />
      {notice && (
        <p role="alert" className="notice notice-danger">
          {notice}
        </p>
      )}
      {!editing && !deleted && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setEditing(true)}
          disabled={isStale}
        >
          Edit expense
        </button>
      )}
      {editing && (
        <ExpenseEdit
          data={data}
          onSave={save}
          onSubmitPress={() => setNotice(null)}
          onCancel={() => setEditing(false)}
        />
      )}
      <Link href={`/trips/${token}/expenses`} className="link self-start">
        Back to expenses
      </Link>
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
          { label: "Payer", value: expense.payerName },
        ]}
      />
      <div className="flex flex-col gap-3">
        <span className="section-title">Split</span>
        <ul className="list-card">
          {expense.shares.map((share) => (
            <li key={share.participantId ?? "creator"} className="row">
              <span className="min-w-0 break-words">{share.name}</span>
              <span className="shrink-0 font-mono">
                {formatAmount(share.amount, expense.currency)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {expense.editedByName !== undefined && (
        <p className="text-sm text-(--muted)">
          Last edited by {expense.editedByName}.
        </p>
      )}
    </>
  );
}

// What an editor starts from. A departed person's share is shown but cannot be
// changed; a departed payer stays offered while the expense holds them, and so
// does a category this device does not have.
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
  const known = getAllCategories().map((category) => category.name);
  return {
    options,
    payerOptions,
    initialDraft,
    fixedShares: partitionShares(expense.shares, options).departed,
    categoryNames: known.includes(expense.category)
      ? known
      : [...known, expense.category],
  };
}

// Mounted by each press of "Edit expense", so it starts from the data loaded
// then and "Cancel" discards what was typed.
function ExpenseEdit({
  data,
  onSave,
  onSubmitPress,
  onCancel,
}: {
  data: DetailData;
  onSave(payload: EditExpensePayload): Promise<SaveOutcome>;
  onSubmitPress(): void;
  onCancel(): void;
}): JSX.Element {
  const { expense, trip } = data;
  const [seed] = useState(() => seedEditor(data));
  const { options, categoryNames } = seed;

  return (
    <SharedExpenseEditor
      {...seed}
      trip={trip}
      check={(draft) =>
        checkDraft(draft, { trip, categoryNames, options, stored: expense })
      }
      submitLabel="Save changes"
      onSave={onSave}
      onSubmitPress={onSubmitPress}
      onCancel={onCancel}
    />
  );
}
