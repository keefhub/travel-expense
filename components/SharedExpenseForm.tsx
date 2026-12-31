"use client";

import { useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/AttributionFields.tsx).
import type { JSX } from "react";
import { useRouter } from "next/navigation";
import { loadParticipants } from "@/lib/participants";
import { loadTrip, type TripViewer } from "@/lib/membership";
import { loadAll, type TripFailure, type TripResult } from "@/lib/tripApi";
import type {
  Category,
  SaveOutcome,
  SharedTripDetails,
  Trip,
  TripMembers,
} from "@/lib/types";
import {
  buildAttributionOptions,
  createSharedExpense,
  type CreateSharedExpensePayload,
} from "@/lib/sharedExpenses";
import { checkDraft, newDraft } from "@/lib/expenseDraft";
import { fetchTripCategories } from "@/lib/tripCategories";
import { localToday } from "@/lib/localDate";
import SharedExpenseEditor from "@/components/SharedExpenseEditor";
import TripLoadState from "@/components/TripLoadState";
import { useCategoryActions } from "@/hooks/useCategoryActions";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { useStillHere } from "@/hooks/useStillHere";

type EntryData = [SharedTripDetails, TripMembers, Category[]];

function loadEntry(viewer: TripViewer): Promise<TripResult<EntryData>> {
  return loadAll<EntryData>([
    loadTrip(viewer),
    loadParticipants(viewer),
    fetchTripCategories(viewer),
  ]);
}

export default function SharedExpenseForm({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, setData, reportFailure, pageReadMark } =
    useSharedTrip(token, loadEntry);

  if (state.status === "ready") {
    const [trip, members, categories] = state.data;
    return (
      <ExpenseEntry
        key={token}
        token={token}
        viewer={state.viewer}
        trip={trip}
        members={members}
        categories={categories}
        setCategories={(next) =>
          setData(([trip, members]) => [trip, members, next])
        }
        setMembers={(next) =>
          setData(([trip, , categories]) => [trip, next, categories])
        }
        reload={reload}
        reportFailure={reportFailure}
        pageReadMark={pageReadMark}
      />
    );
  }

  return (
    <TripLoadState heading="Record an expense" state={state} onRetry={reload} />
  );
}

type ExpenseEntryProps = {
  token: string;
  viewer: TripViewer;
  trip: Pick<Trip, "startDate" | "endDate" | "currency">;
  members: TripMembers;
  categories: Category[];
  setCategories(categories: Category[]): void;
  setMembers(members: TripMembers): void;
  reload(): void;
  reportFailure(failure: TripFailure): boolean;
  pageReadMark(): number;
};

// Sends a new expense, then opens it or says what stopped it.
function useRecordSave({
  token,
  viewer,
  refreshCategories,
  reportFailure,
  setMembers,
}: Pick<
  ExpenseEntryProps,
  "token" | "viewer" | "reportFailure" | "setMembers"
> & { refreshCategories(): Promise<void> }) {
  const router = useRouter();
  const watchPlace = useStillHere();
  // One form records one expense, however often it has to be sent.
  const [retryKey] = useState(() => crypto.randomUUID());

  // Only the people are read again, so that a failed read keeps what was typed.
  async function refreshMembers(): Promise<void> {
    const result = await loadParticipants(viewer);
    if (result.ok) setMembers(result.data);
    else reportFailure(result.failure);
  }

  return async function save(
    payload: CreateSharedExpensePayload
  ): Promise<SaveOutcome> {
    const ifStillHere = watchPlace();
    const result = await createSharedExpense(
      viewer.tripId,
      { ...payload, retryKey },
      viewer.auth
    );

    if (!result.ok) {
      const handled = reportFailure(result.failure);
      if (result.failure.kind === "members-changed") void refreshMembers();
      if (result.failure.kind === "expense-category-changed") {
        void refreshCategories();
      }
      return { saved: false, message: handled ? null : result.failure.message };
    }

    ifStillHere(() =>
      router.push(`/trips/${token}/expenses/${result.data.id}`)
    );
    return { saved: true };
  };
}

// Mounted only once the trip is loaded, so its state starts from that data.
function ExpenseEntry({
  token,
  viewer,
  trip,
  members,
  categories,
  setCategories,
  reload,
  reportFailure,
  setMembers,
  pageReadMark,
}: ExpenseEntryProps): JSX.Element {
  // From the members as they are now: a reload may have taken someone off.
  const options = buildAttributionOptions(members);
  const [initialDraft] = useState(() =>
    newDraft(trip, localToday(), viewer.optionId, options)
  );
  const actions = useCategoryActions({
    viewer,
    setCategories,
    reload,
    reportFailure,
    pageReadMark,
  });

  const save = useRecordSave({
    token,
    viewer,
    refreshCategories: actions.refresh,
    reportFailure,
    setMembers,
  });

  return (
    <SharedExpenseEditor
      initialDraft={initialDraft}
      options={options}
      payerOptions={options}
      trip={trip}
      offeredCategories={categories.map((c) => c.name)}
      storedCategory={null}
      addCategory={actions.add}
      check={(draft, categoryNames) =>
        checkDraft(draft, { trip, categoryNames, options })
      }
      submitLabel="Save expense"
      onSave={save}
    >
      <h1 className="page-title">Record an expense</h1>
    </SharedExpenseEditor>
  );
}
