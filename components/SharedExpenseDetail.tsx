"use client";

import { useCallback, useRef, useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/SharedExpenseForm.tsx).
import type { JSX } from "react";
import { getParticipants } from "@/lib/participants";
import type { TripViewer } from "@/lib/membership";
import type { TripFailure, TripResult } from "@/lib/tripApi";
import { TRIP_ERRORS } from "@/lib/tripErrors";
import {
  TRIP_CREATOR_ID,
  buildAttributionOptions,
  validateAttribution,
  toSharesPayload,
  getSharedExpense,
  updateSharedExpenseAttribution,
  type SplitMethod,
} from "@/lib/sharedExpenses";
import type { ParticipantSummary, SharedExpense } from "@/lib/types";
import AttributionFields from "@/components/AttributionFields";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";

type DetailData = {
  expense: SharedExpense;
  participants: ParticipantSummary[];
};

// Whether a failure confirms that this device is out of the trip.
function isOut({ kind }: TripFailure): boolean {
  return (
    kind !== "no-reply" &&
    kind !== "server-error" &&
    TRIP_ERRORS[kind].leaves !== null
  );
}

// View-only for every field the expense was recorded with; only the payer and
// the split can be changed here, by swapping AttributionFields in behind the
// "Edit split" button and PATCHing those two things alone.
export default function SharedExpenseDetail({
  token,
  expenseId,
}: {
  token: string;
  expenseId: string;
}): JSX.Element | null {
  const load = useCallback(
    async (viewer: TripViewer): Promise<TripResult<DetailData>> => {
      const [expense, participants] = await Promise.all([
        getSharedExpense(viewer.tripId, expenseId, viewer.auth),
        getParticipants(viewer.tripId, viewer.auth),
      ]);

      // A confirmed refusal from either read wins; otherwise the expense's.
      if (!participants.ok && isOut(participants.failure)) {
        if (expense.ok || !isOut(expense.failure)) return participants;
      }
      if (!expense.ok) return expense;
      if (!participants.ok) return participants;

      return {
        ok: true,
        data: { expense: expense.data, participants: participants.data },
      };
    },
    [expenseId]
  );
  const { state, reload, setData, reportFailure } = useSharedTrip(token, load);

  if (state.status === "ready") {
    return (
      <ExpenseView
        key={state.data.expense.id}
        viewer={state.viewer}
        data={state.data}
        setData={setData}
        reportFailure={reportFailure}
      />
    );
  }

  return (
    <TripLoadState heading="Expense details" state={state} onRetry={reload} />
  );
}

// Mounted only once the expense is loaded, so its state starts from that data.
function ExpenseView({
  viewer,
  data,
  setData,
  reportFailure,
}: {
  viewer: TripViewer;
  data: DetailData;
  setData(data: DetailData): void;
  reportFailure(failure: TripFailure): boolean;
}): JSX.Element {
  // A synchronous in-flight guard, not state: it is checked and set before any
  // await so a double-tap on "Save split" on a slow connection cannot fire two
  // PATCH requests (same guard shape as components/SharedExpenseForm.tsx).
  // Reset in a finally, so a retry after a failed save is still possible.
  const savingRef = useRef(false);

  const { expense, participants } = data;
  const [options] = useState(() => buildAttributionOptions(participants));
  // The edit-mode state starts from the loaded expense, filtered to the options
  // that still exist: a departed member keeps their name and amount in the
  // view-mode split list (from the expense's own snapshots), but is never
  // offered as a selectable option.
  const [initial] = useState(() => {
    const currentIds = options.map((o) => o.id);
    const loadedPayerId = expense.payerParticipantId ?? TRIP_CREATOR_ID;
    const payerStillCurrent = currentIds.includes(loadedPayerId);
    const loadedSelected = expense.shares
      .map((s) => s.participantId ?? TRIP_CREATOR_ID)
      .filter((id) => currentIds.includes(id));
    const loadedAmounts: Record<string, string> = {};
    expense.shares.forEach((s) => {
      const id = s.participantId ?? TRIP_CREATOR_ID;
      if (currentIds.includes(id)) loadedAmounts[id] = s.amount.toFixed(2);
    });
    return {
      payerId: payerStillCurrent ? loadedPayerId : options[0].id,
      payerNeedsReselection: !payerStillCurrent,
      selectedIds: loadedSelected.length > 0 ? loadedSelected : currentIds,
      exactAmounts: loadedAmounts,
    };
  });
  const [editing, setEditing] = useState(false);
  const [payerId, setPayerId] = useState(initial.payerId);
  // True only when the loaded expense's payer is no longer among the trip's
  // current participants. Blocks "Save split" until the user explicitly picks a
  // new payer, so a departed payer is never silently swapped for "Trip creator"
  // without the user noticing.
  const [payerNeedsReselection, setPayerNeedsReselection] = useState(
    initial.payerNeedsReselection
  );
  // "exact": the persisted shares are always reconstructable as an exact split,
  // and there is no stored record of which method originally created them.
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("exact");
  const [selectedIds, setSelectedIds] = useState(initial.selectedIds);
  const [exactAmounts, setExactAmounts] = useState(initial.exactAmounts);
  const [splitError, setSplitError] = useState<string | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function handleSplitMethodChange(method: SplitMethod) {
    setSplitMethod(method);
    if (method === "exact") setExactAmounts({});
  }

  // Any explicit payer choice clears the reselection requirement, including
  // re-selecting the very option the user started with; only an unmodified
  // auto-defaulted value stays blocked.
  function handlePayerChange(id: string) {
    setPayerId(id);
    setPayerNeedsReselection(false);
  }

  async function handleSaveAttribution() {
    // Checked before validateAttribution: a departed payer that was never
    // re-selected must block saving even when the split itself is valid.
    if (payerNeedsReselection) {
      setSplitError("Choose who paid - the previous payer has left the trip.");
      setSaveError(null);
      return;
    }

    const { errors } = validateAttribution(
      selectedIds,
      splitMethod,
      expense.amount,
      exactAmounts
    );

    if (errors.split !== undefined) {
      setSplitError(errors.split);
      setSaveError(null);
      return;
    }

    setSplitError(undefined);

    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);

    const payerPayload = payerId === TRIP_CREATOR_ID ? null : payerId;
    const shares = toSharesPayload(
      selectedIds,
      splitMethod,
      expense.amount,
      exactAmounts
    );

    try {
      const result = await updateSharedExpenseAttribution(
        viewer.tripId,
        expense.id,
        payerPayload,
        shares,
        viewer.auth
      );

      if (!result.ok) {
        if (!reportFailure(result.failure)) {
          setSaveError(result.failure.message);
        }
        return;
      }

      setData({ ...data, expense: result.data });
      setEditing(false);
      setSaveError(null);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Expense details</h1>
        <p className="font-mono text-2xl font-semibold">
          {expense.currency} {expense.amount.toFixed(2)}
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-(--border)">
        {[
          { label: "Category", value: expense.category },
          { label: "Date", value: expense.date, mono: true },
          { label: "Payment method", value: expense.paymentMethod },
          { label: "Location", value: expense.location },
          {
            label: "Description",
            value: expense.description ?? "No description entered.",
          },
          { label: "Payer", value: expense.payerName },
        ].map((field) => (
          <li key={field.label} className="flex justify-between gap-4 py-2">
            <span className="shrink-0 text-sm text-(--muted)">
              {field.label}
            </span>
            <span
              className={`min-w-0 text-right break-words ${
                field.mono ? "font-mono" : ""
              }`}
            >
              {field.value}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2">
        <span>Split</span>
        <ul className="flex flex-col divide-y divide-(--border)">
          {expense.shares.map((share) => (
            <li
              key={share.participantId ?? "creator"}
              className="flex justify-between gap-4 py-2"
            >
              <span>{share.name}</span>
              <span className="font-mono">{share.amount.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </div>
      {!editing && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setEditing(true)}
        >
          Edit split
        </button>
      )}
      {editing && (
        <>
          <AttributionFields
            options={options}
            totalAmount={expense.amount}
            payerId={payerId}
            onPayerChange={handlePayerChange}
            splitMethod={splitMethod}
            onSplitMethodChange={handleSplitMethodChange}
            selectedIds={selectedIds}
            onSelectedIdsChange={setSelectedIds}
            exactAmounts={exactAmounts}
            onExactAmountsChange={setExactAmounts}
            error={splitError}
          />
          {saveError && <p role="alert">{saveError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={handleSaveAttribution}
              disabled={isSaving}
            >
              Save split
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}
