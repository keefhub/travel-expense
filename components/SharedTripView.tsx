"use client";

import { useRouter } from "next/navigation";
import ShareLinkPanel from "@/components/ShareLinkPanel";
import SharedTripHome from "@/components/SharedTripHome";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { loadTrip } from "@/lib/membership";

export default function SharedTripView({ token }: { token: string }) {
  const router = useRouter();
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
        sharePanel={
          viewer.role === "creator" && (
            <ShareLinkPanel
              link={{
                tripId: viewer.tripId,
                shareToken: token,
                creatorToken: viewer.auth.token,
              }}
              // The page's address holds the old token.
              onNewLink={(link) => {
                if (link.tripId === viewer.tripId) {
                  router.replace(`/trips/${link.shareToken}`);
                }
              }}
            />
          )
        }
      />
    );
  }

  return <TripLoadState heading="Trip" state={state} onRetry={reload} />;
}
