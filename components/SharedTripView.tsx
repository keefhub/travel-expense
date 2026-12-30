"use client";

import { useRouter } from "next/navigation";
import DeleteTrip from "@/components/DeleteTrip";
import InvitePanel from "@/components/InvitePanel";
import SharedTripHome from "@/components/SharedTripHome";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { loadTrip } from "@/lib/membership";
import { isOwner } from "@/lib/tripOwner";

export default function SharedTripView({ token }: { token: string }) {
  const router = useRouter();
  const { state, reload, reportFailure } = useSharedTrip(token, loadTrip);

  if (state.status === "ready") {
    const { viewer, data } = state;
    const owns = isOwner(viewer.optionId, data);
    return (
      <SharedTripHome
        shareToken={token}
        trip={data}
        memberName={
          viewer.role === "participant" ? viewer.joined.participantName : null
        }
        isOwner={owns}
        sharePanel={
          owns && (
            <InvitePanel
              viewer={viewer}
              isOwner
              // The page's address holds the old token.
              onReplaced={(shareToken) =>
                router.replace(`/trips/${shareToken}`)
              }
              reportFailure={reportFailure}
            />
          )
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
