"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/TripSwitcher.tsx).
import type { JSX } from "react";
import { loadParticipants, removeParticipant } from "@/lib/participants";
import { forgetMembership } from "@/lib/membership";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import ConfirmParticipantAction from "@/components/ConfirmParticipantAction";
import TripLoadState from "@/components/TripLoadState";

export default function ManageParticipants({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const router = useRouter();
  const { state, reload, setData, reportFailure } = useSharedTrip(
    token,
    loadParticipants
  );
  const [confirmTarget, setConfirmTarget] = useState<{
    id: string;
    name: string;
    actionLabel: "Remove" | "Leave";
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Every id removed here, so a slower second reply cannot bring one back.
  const removedRef = useRef(new Set<string>());
  // Ids with a removal in flight: a second tap must not send another DELETE,
  // which would answer "not-a-member" to someone who has just left.
  const pendingRef = useRef(new Set<string>());

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Participants" state={state} onRetry={reload} />
    );
  }

  const { viewer, data: participants } = state;

  async function handleConfirm() {
    if (confirmTarget === null) return;
    const removedId = confirmTarget.id;
    if (pendingRef.current.has(removedId)) return;
    pendingRef.current.add(removedId);

    const result = await removeParticipant(
      viewer.tripId,
      removedId,
      viewer.auth
    );
    pendingRef.current.delete(removedId);
    setConfirmTarget(null);

    if (!result.ok) {
      if (!reportFailure(result.failure)) {
        setActionError(result.failure.message);
      }
      return;
    }

    setActionError(null);
    removedRef.current.add(removedId);
    setData(participants.filter((p) => !removedRef.current.has(p.id)));

    if (viewer.role === "participant" && removedId === viewer.optionId) {
      forgetMembership(viewer.tripId, viewer.auth.token);
      router.push("/");
    }
  }

  return (
    <div className="page">
      <h1 className="page-title">Participants</h1>
      {actionError && (
        <p role="alert" className="notice notice-danger">
          {actionError}
        </p>
      )}
      <ul className="list-card">
        <li className="row py-1">
          <span>Trip creator</span>
        </li>
        {participants.map((p) => (
          <li key={p.id} className="row py-1">
            <span className="min-w-0 break-words">{p.name}</span>
            {viewer.role === "creator" && (
              <button
                type="button"
                className="btn-text danger -mr-2 shrink-0"
                onClick={() =>
                  setConfirmTarget({ id: p.id, name: p.name, actionLabel: "Remove" })
                }
              >
                Remove
              </button>
            )}
            {viewer.role === "participant" && viewer.optionId === p.id && (
              <button
                type="button"
                className="btn-text danger -mr-2 shrink-0"
                onClick={() =>
                  setConfirmTarget({ id: p.id, name: p.name, actionLabel: "Leave" })
                }
              >
                Leave
              </button>
            )}
          </li>
        ))}
      </ul>
      {confirmTarget && (
        <ConfirmParticipantAction
          actionLabel={confirmTarget.actionLabel}
          participantName={confirmTarget.name}
          onConfirm={handleConfirm}
          onCancel={() => setConfirmTarget(null)}
        />
      )}
    </div>
  );
}
