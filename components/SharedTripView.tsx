"use client";

import SharedTripHome from "@/components/SharedTripHome";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { loadTrip } from "@/lib/membership";

export default function SharedTripView({ token }: { token: string }) {
  const { state, reload } = useSharedTrip(token, loadTrip);

  if (state.status === "ready") {
    const { viewer, data } = state;
    return (
      <SharedTripHome
        shareToken={token}
        trip={data}
        memberName={
          viewer.role === "participant" ? viewer.joined.participantName : null
        }
      />
    );
  }

  return <TripLoadState heading="Trip" state={state} onRetry={reload} />;
}
