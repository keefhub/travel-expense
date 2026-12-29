"use client";

import { useCallback, useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/SharedExpenseForm.tsx).
import type { JSX } from "react";
import { getParticipants } from "@/lib/participants";
import type { TripViewer } from "@/lib/membership";
import type { TripFailure, TripResult } from "@/lib/tripApi";
import { leavesTrip } from "@/lib/tripErrors";
import {
  TRIP_CREATOR_ID,
  buildAttributionOptions,
  validateAttribution,
  toSharesPayload,
  getSharedExpense,
  updateSharedExpenseAttribution,
  partitionShares,
  remainingAmount,
  type AttributionOption,
  type SplitChange,
  type SplitMethod,
} from "@/lib/sharedExpenses";
import type { ParticipantSummary, SharedExpense } from "@/lib/types";
import AttributionFields from "@/components/AttributionFields";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";

type SharesPayload = ReturnType<typeof toSharesPayload>;

type DetailData = {
  expense: SharedExpense;
  participants: ParticipantSummary[];
};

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
      if (!participants.ok && leavesTrip(participants.failure) !== null) {
        if (expense.ok || leavesTrip(expense.failure) === null) {
          return participants;
        }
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
        reload={reload}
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
  viewer,
  data,
  reload,
  setData,
  reportFailure,
}: {
  viewer: TripViewer;
  data: DetailData;
  reload(): void;
  setData(data: DetailData): void;
  reportFailure(failure: TripFailure): boolean;
}): JSX.Element {
  const { expense, participants } = data;
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Why the last save was refused; stays until "Save split" is pressed again.
  const [notice, setNotice] = useState<string | null>(null);
  // What was on screen at that refusal. No editor opens from it: the reload's
  // answer replaces it.
  const [staleData, setStaleData] = useState<DetailData | null>(null);
  const { pending, run } = useSubmitOnce();

  function handleSavePress() {
    setNotice(null);
    setSaveError(null);
  }

  function handleSave(
    payerParticipantId: string | null,
    shares: SharesPayload
  ) {
    run(async (): Promise<"again"> => {
      const result = await updateSharedExpenseAttribution(
        viewer.tripId,
        expense.id,
        payerParticipantId,
        shares,
        viewer.auth
      );

      if (!result.ok) {
        if (reportFailure(result.failure)) return "again";
        if (result.failure.kind === "members-changed") {
          setNotice(result.failure.message);
          setEditing(false);
          setStaleData(data);
          reload();
        } else {
          setSaveError(result.failure.message);
        }
        return "again";
      }

      setData({ ...data, expense: result.data });
      setEditing(false);
      return "again";
    });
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
      {notice && <p role="alert">{notice}</p>}
      {!editing && (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setSaveError(null);
            setEditing(true);
          }}
          disabled={data === staleData}
        >
          Edit split
        </button>
      )}
      {editing && (
        <SplitEditor
          expense={expense}
          participants={participants}
          saveError={saveError}
          pending={pending}
          onSavePress={handleSavePress}
          onSave={handleSave}
          onCancel={() => setEditing(false)}
        />
      )}
    </div>
  );
}

// What a new editor starts from. A departed person's share is shown but cannot
// be changed, and they are never offered as payer or member; the others divide
// what it leaves.
function seedSplit(expense: SharedExpense, participants: ParticipantSummary[]) {
  const options: AttributionOption[] = buildAttributionOptions(participants);
  const { departed, current } = partitionShares(expense.shares, options);
  const loadedPayerId = expense.payerParticipantId ?? TRIP_CREATOR_ID;
  const payerStillCurrent = options.some((o) => o.id === loadedPayerId);
  return {
    options,
    departed,
    remainder: remainingAmount(expense.amount, departed),
    payerId: payerStillCurrent ? loadedPayerId : options[0].id,
    payerNeedsReselection: !payerStillCurrent,
    selectedIds: current.map((s) => s.participantId ?? TRIP_CREATOR_ID),
    exactAmounts: Object.fromEntries(
      current.map((s) => [
        s.participantId ?? TRIP_CREATOR_ID,
        s.amount.toFixed(2),
      ])
    ),
  };
}

// The checks "Save split" runs, then the payer and whole split to send.
function checkEditor({
  payerNeedsReselection,
  payerId,
  departed,
  remainder,
  selectedIds,
  splitMethod,
  exactAmounts,
}: {
  payerNeedsReselection: boolean;
  payerId: string;
  departed: SharedExpense["shares"];
  remainder: number;
  selectedIds: string[];
  splitMethod: SplitMethod;
  exactAmounts: Record<string, string>;
}):
  | { error: string; split: null }
  | { error: undefined; split: SplitChange } {
  // Checked before validateAttribution: a departed payer that was never
  // re-selected must block saving even when the split itself is valid.
  if (payerNeedsReselection) {
    return {
      error: "Choose who paid - the previous payer has left the trip.",
      split: null,
    };
  }

  const { errors } = validateAttribution(
    selectedIds,
    splitMethod,
    remainder,
    exactAmounts,
    departed.length > 0 && remainder === 0
  );
  if (errors.split !== undefined) return { error: errors.split, split: null };

  return {
    error: undefined,
    split: {
      payerParticipantId: payerId === TRIP_CREATOR_ID ? null : payerId,
      shares: [
        ...departed.map(({ participantId, amount }) => ({
          participantId,
          amount,
        })),
        ...toSharesPayload(selectedIds, splitMethod, remainder, exactAmounts),
      ],
    },
  };
}

// The editor's values, and what "Save split" sends.
function useSplitEditor(
  expense: SharedExpense,
  participants: ParticipantSummary[]
) {
  const [initial] = useState(() => seedSplit(expense, participants));
  const { options, departed, remainder } = initial;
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
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>(
    initial.exactAmounts
  );
  const [splitError, setSplitError] = useState<string | undefined>(undefined);

  function onSplitMethodChange(method: SplitMethod) {
    setSplitMethod(method);
    if (method === "exact") setExactAmounts({});
  }

  // Any explicit payer choice clears the reselection requirement, including
  // re-selecting the very option the user started with; only an unmodified
  // auto-defaulted value stays blocked.
  function onPayerChange(id: string) {
    setPayerId(id);
    setPayerNeedsReselection(false);
  }

  // The payer and whole split to send, or null when a check fails; the reason is
  // then shown in the editor.
  function validatedSplit() {
    const result = checkEditor({
      payerNeedsReselection,
      payerId,
      departed,
      remainder,
      selectedIds,
      splitMethod,
      exactAmounts,
    });
    setSplitError(result.error);
    return result.split;
  }

  return {
    fields: {
      options,
      totalAmount: remainder,
      fixedShares: departed,
      payerId,
      onPayerChange,
      splitMethod,
      onSplitMethodChange,
      selectedIds,
      onSelectedIdsChange: setSelectedIds,
      exactAmounts,
      onExactAmountsChange: setExactAmounts,
      error: splitError,
    },
    validatedSplit,
  };
}

// Mounted by each press of "Edit split", so it starts from the data loaded then
// and "Cancel" discards what was typed.
function SplitEditor({
  expense,
  participants,
  saveError,
  pending,
  onSavePress,
  onSave,
  onCancel,
}: {
  expense: SharedExpense;
  participants: ParticipantSummary[];
  saveError: string | null;
  pending: boolean;
  onSavePress(): void;
  onSave(payerParticipantId: string | null, shares: SharesPayload): void;
  onCancel(): void;
}): JSX.Element {
  const { fields, validatedSplit } = useSplitEditor(expense, participants);

  function handleSaveAttribution() {
    onSavePress();
    const split = validatedSplit();
    if (split !== null) onSave(split.payerParticipantId, split.shares);
  }

  return (
    <>
      <AttributionFields {...fields} />
      {saveError && <p role="alert">{saveError}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primary"
          onClick={handleSaveAttribution}
          disabled={pending}
        >
          Save split
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </>
  );
}
