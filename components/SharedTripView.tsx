"use client";

import JoinedTripSummary from "@/components/JoinedTripSummary";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { loadMembership, type TripViewer } from "@/lib/membership";
import { UNREACHABLE_MESSAGE, type TripResult } from "@/lib/tripApi";
import type { JoinedTrip } from "@/lib/types";

function isParticipant(viewer: TripViewer): boolean {
  return viewer.role === "participant";
}

async function loadTrip(viewer: TripViewer): Promise<TripResult<JoinedTrip>> {
  // Unreachable behind isParticipant; it narrows the viewer's type.
  if (viewer.role !== "participant") {
    return {
      ok: false,
      failure: { kind: "server-error", message: UNREACHABLE_MESSAGE },
    };
  }
  return loadMembership(viewer);
}

export default function SharedTripView({ token }: { token: string }) {
  const { state, reload } = useSharedTrip(token, loadTrip, isParticipant);

  if (state.status === "ready") {
    return <JoinedTripSummary joinedTrip={state.data} />;
  }

  return <TripLoadState heading="Trip" state={state} onRetry={reload} />;
}
