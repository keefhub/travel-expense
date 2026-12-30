"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/TripSwitcher.tsx).
import type { JSX, ReactNode } from "react";
import { loadParticipants, removeParticipant } from "@/lib/participants";
import { forgetMembership, saveMemberName } from "@/lib/membership";
import { UNNAMED_CREATOR } from "@/lib/names";
import type { TripMembers } from "@/lib/types";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import ConfirmParticipantAction from "@/components/ConfirmParticipantAction";
import TripLoadState from "@/components/TripLoadState";
import ChangeNameForm, {
  type NameChange,
} from "@/components/ChangeNameForm";

// One person. `change` is given for the viewer's own row only.
function ParticipantRow({
  name,
  mark,
  change,
  action,
}: {
  name: string;
  mark?: string;
  change?: NameChange;
  action?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  // Set on closing the form, so focus goes back to the button that opened it.
  const returnFocusRef = useRef(false);
  const changeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing || !returnFocusRef.current) return;
    returnFocusRef.current = false;
    changeRef.current?.focus();
  }, [editing]);

  function close() {
    returnFocusRef.current = true;
    setEditing(false);
  }

  return (
    <li className="row flex-wrap gap-y-0 py-1">
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <span className="min-w-0 break-words">{name}</span>
        {mark && <span className="text-sm text-(--muted)">{mark}</span>}
      </span>
      {((change && !editing) || action) && (
        <span className="-mr-2 flex shrink-0">
          {change && !editing && (
            <button
              ref={changeRef}
              type="button"
              className="btn-text"
              onClick={() => setEditing(true)}
            >
              Change name
            </button>
          )}
          {action}
        </span>
      )}
      {change && editing && (
        <ChangeNameForm
          {...change}
          onSaved={(saved) => {
            change.onSaved(saved);
            close();
          }}
          onCancel={close}
        />
      )}
    </li>
  );
}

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
  // The viewer's own name as last saved here, by trip.
  const savedNamesRef = useRef(new Map<string, string>());

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Participants" state={state} onRetry={reload} />
    );
  }

  const { viewer, data: members } = state;
  const { participants, creatorName } = members;

  // A reply may arrive after another change, so every update of the list applies
  // both the removals made here and the saved name.
  function showChanges() {
    const saved = savedNamesRef.current.get(viewer.tripId);
    const next: TripMembers = {
      participants: members.participants
        .filter((p) => !removedRef.current.has(p.id))
        .map((p) =>
          saved !== undefined && p.id === viewer.optionId
            ? { ...p, name: saved }
            : p
        ),
      creatorName:
        viewer.role === "creator" && saved !== undefined
          ? saved
          : members.creatorName,
    };
    setData(next);
  }

  function handleNameSaved(name: string) {
    savedNamesRef.current.set(viewer.tripId, name);
    if (viewer.role === "participant") {
      saveMemberName(viewer.tripId, viewer.auth.token, name);
    }
    showChanges();
  }

  const nameChange = {
    tripId: viewer.tripId,
    participantId: viewer.optionId,
    auth: viewer.auth,
    reportFailure,
    onSaved: handleNameSaved,
  };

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
    showChanges();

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
        <ParticipantRow
          name={creatorName ?? UNNAMED_CREATOR}
          mark={creatorName === null ? undefined : UNNAMED_CREATOR}
          change={
            viewer.role === "creator"
              ? { ...nameChange, initialName: creatorName ?? "" }
              : undefined
          }
        />
        {participants.map((p) => {
          const isOwn =
            viewer.role === "participant" && viewer.optionId === p.id;
          const actionLabel =
            viewer.role === "creator" ? "Remove" : isOwn ? "Leave" : null;
          return (
            <ParticipantRow
              key={p.id}
              name={p.name}
              change={
                isOwn ? { ...nameChange, initialName: p.name } : undefined
              }
              action={
                actionLabel && (
                  <button
                    type="button"
                    className="btn-text danger shrink-0"
                    onClick={() =>
                      setConfirmTarget({ id: p.id, name: p.name, actionLabel })
                    }
                  >
                    {actionLabel}
                  </button>
                )
              }
            />
          );
        })}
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
