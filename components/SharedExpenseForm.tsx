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
import type { SharedTripDetails, Trip, TripMembers } from "@/lib/types";
import {
  buildAttributionOptions,
  createSharedExpense,
  type CreateSharedExpensePayload,
} from "@/lib/sharedExpenses";
import { checkDraft, newDraft } from "@/lib/expenseDraft";
import { getAllCategories } from "@/lib/categories";
import { localToday } from "@/lib/localDate";
import SharedExpenseEditor, {
  type SaveOutcome,
} from "@/components/SharedExpenseEditor";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";

function loadEntry(
  viewer: TripViewer
): Promise<TripResult<[SharedTripDetails, TripMembers]>> {
  return loadAll<[SharedTripDetails, TripMembers]>([
    loadTrip(viewer),
    loadParticipants(viewer),
  ]);
}

export default function SharedExpenseForm({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, reloadStale, reportFailure } = useSharedTrip(
    token,
    loadEntry
  );

  if (state.status === "ready") {
    const [trip, members] = state.data;
    return (
      <ExpenseEntry
        key={token}
        token={token}
        viewer={state.viewer}
        trip={trip}
        members={members}
        reportFailure={reportFailure}
        reloadMembers={reloadStale}
      />
    );
  }

  return (
    <TripLoadState heading="Record an expense" state={state} onRetry={reload} />
  );
}

// Mounted only once the trip is loaded, so its state starts from that data.
function ExpenseEntry({
  token,
  viewer,
  trip,
  members,
  reportFailure,
  reloadMembers,
}: {
  token: string;
  viewer: TripViewer;
  trip: Pick<Trip, "startDate" | "endDate" | "currency">;
  members: TripMembers;
  reportFailure(failure: TripFailure): boolean;
  reloadMembers(): void;
}): JSX.Element {
  const router = useRouter();

  // From the members as they are now: a reload may have taken someone off.
  const options = buildAttributionOptions(members);
  const [initialDraft] = useState(() =>
    newDraft(trip, localToday(), viewer.optionId, options)
  );
  const categoryNames = getAllCategories().map((c) => c.name);

  async function save(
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
      return { saved: false, message: handled ? null : result.failure.message };
    }

    router.push(`/trips/${token}/expenses/${result.data.id}`);
    return { saved: true };
  }

  return (
    <SharedExpenseEditor
      initialDraft={initialDraft}
      options={options}
      payerOptions={options}
      trip={trip}
      categoryNames={categoryNames}
      check={(draft) => checkDraft(draft, { trip, categoryNames, options })}
      submitLabel="Save expense"
      onSave={save}
    >
      <h1 className="page-title">Record an expense</h1>
    </SharedExpenseEditor>
  );
}
