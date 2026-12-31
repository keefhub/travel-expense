"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import DeleteTrip from "@/components/DeleteTrip";
import ExportExpenses from "@/components/ExportExpenses";
import InvitePanel from "@/components/InvitePanel";
import SharedTripHome from "@/components/SharedTripHome";
import TripDashboard from "@/components/TripDashboard";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { loadTrip, type TripViewer } from "@/lib/membership";
import { listSharedExpenses } from "@/lib/sharedExpenses";
import { fetchTripRates } from "@/lib/sharedRates";
import {
  loadAll,
  unreachable,
  type TripFailure,
  type TripResult,
} from "@/lib/tripApi";
import { fetchTripCategories } from "@/lib/tripCategories";
import { isOwner } from "@/lib/tripOwner";
import type {
  Category,
  SharedExpense,
  SharedTripDetails,
  TripRates,
} from "@/lib/types";

type PageData = [SharedTripDetails, SharedExpense[], TripRates, Category[]];

async function loadPage(viewer: TripViewer): Promise<TripResult<PageData>> {
  const result = await loadAll<PageData>([
    loadTrip(viewer),
    listSharedExpenses(viewer.tripId, viewer.auth),
    fetchTripRates(viewer.tripId, viewer.auth),
    fetchTripCategories(viewer),
  ]);
  if (!result.ok) return result;

  // The currency changed between the two reads: the rates are not for this trip.
  const [trip, , rates] = result.data;
  if (rates.tripCurrency !== trip.currency) {
    return unreachable("server-error");
  }
  return result;
}

export default function SharedTripView({ token }: { token: string }) {
  const router = useRouter();
  const { state, reload, reportFailure } = useSharedTrip(token, loadPage, {
    rereadOnReturn: true,
  });
  // Refused as not the owner: the page is read again, to drop the owner's
  // controls. Stable, or the invite would be read in a loop.
  const reportInviteFailure = useCallback(
    (failure: TripFailure) => {
      if (failure.kind === "owner-only") reload();
      return reportFailure(failure);
    },
    [reload, reportFailure]
  );

  if (state.status === "ready") {
    const { viewer } = state;
    const [trip, expenses, { rates }, categories] = state.data;
    const owns = isOwner(viewer.optionId, trip);
    return (
      <SharedTripHome
        shareToken={token}
        trip={trip}
        memberName={
          viewer.role === "participant" ? viewer.joined.participantName : null
        }
        isOwner={owns}
        dashboard={
          <TripDashboard
            shareToken={token}
            trip={trip}
            expenses={expenses}
            rates={rates}
            categories={categories}
          />
        }
        exportExpenses={
          <ExportExpenses viewer={viewer} reportFailure={reportFailure} />
        }
        sharePanel={
          <InvitePanel
            viewer={viewer}
            isOwner={owns}
            // The page's address holds the old token.
            onReplaced={(shareToken) => router.replace(`/trips/${shareToken}`)}
            reportFailure={reportInviteFailure}
          />
        }
        deleteTrip={
          owns && (
            <DeleteTrip
              viewer={viewer}
              reportFailure={reportFailure}
              reload={reload}
            />
          )
        }
      />
    );
  }

  return <TripLoadState heading="Trip" state={state} onRetry={reload} />;
}
