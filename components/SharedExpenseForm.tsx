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
  const { state, reload, reloadStale, setData, reportFailure } = useSharedTrip(
    token,
    loadEntry
  );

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
        reload={reload}
        reportFailure={reportFailure}
        reloadMembers={reloadStale}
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
  reload(): void;
  reportFailure(failure: TripFailure): boolean;
  reloadMembers(): void;
};

// Sends a new expense, then opens it or says what stopped it.
function useRecordSave({
  token,
  viewer,
  refreshCategories,
  reportFailure,
  reloadMembers,
}: Pick<
  ExpenseEntryProps,
  "token" | "viewer" | "reportFailure" | "reloadMembers"
> & { refreshCategories(): Promise<void> }) {
  const router = useRouter();

  return async function save(
    payload: CreateSharedExpensePayload
  ): Promise<SaveOutcome> {
    const result = await createSharedExpense(
      viewer.tripId,
      payload,
      viewer.auth
    );

    if (!result.ok) {
      const handled = reportFailure(result.failure);
      if (result.failure.kind === "members-changed") reloadMembers();
      if (result.failure.kind === "expense-category-changed") {
        void refreshCategories();
      }
      return { saved: false, message: handled ? null : result.failure.message };
    }

    router.push(`/trips/${token}/expenses/${result.data.id}`);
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
  reloadMembers,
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
  });

  const save = useRecordSave({
    token,
    viewer,
    refreshCategories: actions.refresh,
    reportFailure,
    reloadMembers,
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
