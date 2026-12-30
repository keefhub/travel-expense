"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/TripSwitcher.tsx).
import type { JSX, ReactNode } from "react";
import {
  loadParticipants,
  makeOwner,
  removeParticipant,
} from "@/lib/participants";
import {
  forgetAfterExit,
  saveMemberName,
  type TripViewer,
} from "@/lib/membership";
import { UNNAMED_CREATOR } from "@/lib/names";
import {
  TRIP_CREATOR_ID,
  buildAttributionOptions,
  type AttributionOption,
} from "@/lib/sharedExpenses";
import { isOwner } from "@/lib/tripOwner";
import { isUnconfirmed } from "@/lib/tripErrors";
import type { TripFailure } from "@/lib/tripApi";
import type { TripMembers } from "@/lib/types";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import ConfirmDialog from "@/components/ConfirmDialog";
import TripLoadState from "@/components/TripLoadState";
import ChangeNameForm, {
  type NameChange,
} from "@/components/ChangeNameForm";

const HAND_OVER_UNCONFIRMED =
  "The hand-over could not be confirmed. Check your connection and try again.";

type RowAction = "make-owner" | "remove" | "leave";

// What the viewer may do on one person's row.
function rowActions(
  viewerId: string,
  members: TripMembers,
  rowId: string
): RowAction[] {
  const isOwn = rowId === viewerId;
  if (isOwner(viewerId, members)) {
    return isOwn ? [] : ["make-owner", "remove"];
  }
  return isOwn ? ["leave"] : [];
}

// A refusal that shows the screen's controls are out of date.
function isOutdated({ kind }: TripFailure): boolean {
  return (
    kind === "new-owner-left" ||
    kind === "owner-only" ||
    kind === "owner-stays"
  );
}

const ACTION_LABELS: Record<RowAction, string> = {
  "make-owner": "Make owner",
  remove: "Remove",
  leave: "Leave",
};

// One person. `change` is given for the viewer's own row only.
function ParticipantRow({
  name,
  marks,
  change,
  action,
}: {
  name: string;
  marks: string[];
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
        {marks.map((mark) => (
          <span key={mark} className="text-sm text-(--muted)">
            {mark}
          </span>
        ))}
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

function ParticipantList({
  viewerId,
  members,
  nameChange,
  disabled,
  onAction,
}: {
  viewerId: string;
  members: TripMembers;
  nameChange: Omit<NameChange, "initialName">;
  disabled: boolean;
  onAction: (action: RowAction, person: AttributionOption) => void;
}) {
  const { creatorName } = members;

  return (
    <ul className="list-card">
      {buildAttributionOptions(members).map((person) => {
        const isFounder = person.id === TRIP_CREATOR_ID;
        const marks = [
          ...(isFounder && creatorName !== null ? [UNNAMED_CREATOR] : []),
          ...(isOwner(person.id, members) ? ["Owner"] : []),
        ];
        // An unnamed founder starts the name form empty.
        const initialName = isFounder ? (creatorName ?? "") : person.name;
        const actions = rowActions(viewerId, members, person.id);
        return (
          <ParticipantRow
            key={person.id}
            name={person.name}
            marks={marks}
            change={
              person.id === viewerId
                ? { ...nameChange, initialName }
                : undefined
            }
            action={
              actions.length > 0 &&
              actions.map((action) => (
                <button
                  key={action}
                  type="button"
                  className={`btn-text shrink-0 ${
                    action === "make-owner" ? "" : "danger"
                  }`}
                  disabled={disabled}
                  onClick={() => onAction(action, person)}
                >
                  {ACTION_LABELS[action]}
                </button>
              ))
            }
          />
        );
      })}
    </ul>
  );
}

function HandOverDialog({
  viewer,
  person,
  onDone,
  onOutdated,
  reportFailure,
  onCancel,
}: {
  viewer: TripViewer;
  person: AttributionOption;
  onDone: (members: TripMembers) => void;
  onOutdated: (message: string) => void;
  reportFailure: (failure: TripFailure) => boolean;
  onCancel: () => void;
}) {
  const { pending, run } = useSubmitOnce();
  const [error, setError] = useState<string | null>(null);
  const { name } = person;

  function confirm() {
    run(async () => {
      setError(null);
      const result = await makeOwner(viewer.tripId, person.id, viewer.auth);
      if (result.ok) {
        onDone(result.data);
        return "done";
      }
      const { failure } = result;
      if (isUnconfirmed(failure)) {
        setError(HAND_OVER_UNCONFIRMED);
        return "again";
      }
      if (reportFailure(failure)) return "done";
      if (isOutdated(failure)) {
        onOutdated(failure.message);
        return "done";
      }
      setError(failure.message);
      return "again";
    });
  }

  return (
    <ConfirmDialog
      title={`Make ${name} the owner?`}
      confirmLabel={ACTION_LABELS["make-owner"]}
      tone="primary"
      pending={pending}
      error={error}
      onConfirm={confirm}
      onCancel={onCancel}
    >
      <p>
        {`This happens at once. Only ${name} can hand the trip back to you. If ${name} has lost access to this trip on their phone, nobody can manage it.`}
      </p>
    </ConfirmDialog>
  );
}

// Changes the shown list. A reply may arrive after another change, so every
// update applies both the removals made here and the viewer's saved name to the
// newest list.
function useListChanges(
  viewer: TripViewer,
  setData: (next: (previous: TripMembers) => TripMembers) => void
) {
  // Every id removed here, so a slower second reply cannot bring one back.
  const removedRef = useRef(new Set<string>());
  // The viewer's own name as last saved here.
  const savedNameRef = useRef<string | null>(null);

  function withChanges(members: TripMembers): TripMembers {
    const saved = savedNameRef.current;
    const removed = removedRef.current;
    return {
      ...members,
      participants: members.participants
        .filter((p) => !removed.has(p.id))
        .map((p) =>
          saved !== null && p.id === viewer.optionId
            ? { ...p, name: saved }
            : p
        ),
      creatorName:
        viewer.role === "creator" && saved !== null
          ? saved
          : members.creatorName,
      ...(removed.has(TRIP_CREATOR_ID) ? { creatorLeft: true as const } : {}),
    };
  }

  return {
    showReply: (reply: TripMembers) => setData(() => withChanges(reply)),
    showRemoval(id: string) {
      removedRef.current.add(id);
      setData(withChanges);
    },
    showName(name: string) {
      savedNameRef.current = name;
      setData(withChanges);
    },
  };
}

type Screen = {
  viewer: TripViewer;
  members: TripMembers;
  isStale: boolean;
  setData: (next: (previous: TripMembers) => TripMembers) => void;
  reloadStale: () => void;
  reportFailure: (failure: TripFailure) => boolean;
};

// Confirms removing a person, or the viewer on "Leave", who is then forgotten
// here. The window stays until the reply, so a second DELETE cannot be sent.
function RemovalDialog({
  viewer,
  action,
  person,
  onRemoved,
  onOutdated,
  onFailed,
  reportFailure,
  onClose,
}: {
  viewer: TripViewer;
  action: "remove" | "leave";
  person: AttributionOption;
  onRemoved: (id: string) => void;
  onOutdated: (message: string) => void;
  onFailed: (message: string) => void;
  reportFailure: (failure: TripFailure) => boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { pending, run } = useSubmitOnce();

  function confirm() {
    run(async (): Promise<"done"> => {
      const { tripId, auth, optionId } = viewer;
      const result = await removeParticipant(tripId, person.id, auth);
      // A failure is shown above the list: this window's title names the person.
      onClose();
      if (!result.ok) {
        const { failure } = result;
        if (reportFailure(failure)) return "done";
        if (isOutdated(failure)) onOutdated(failure.message);
        else onFailed(failure.message);
        return "done";
      }
      onRemoved(person.id);
      if (person.id === optionId) {
        forgetAfterExit(viewer);
        router.push("/");
      }
      return "done";
    });
  }

  return (
    <ConfirmDialog
      title={
        action === "remove"
          ? `Remove ${person.name} from the trip?`
          : "Leave this trip?"
      }
      confirmLabel={ACTION_LABELS[action]}
      tone="danger"
      pending={pending}
      error={null}
      onConfirm={confirm}
      onCancel={onClose}
    />
  );
}

type Target = { action: RowAction; person: AttributionOption };

// The row action being confirmed, what each reply does to the list, and the
// sentence shown above it.
function useRowActions({
  viewer,
  setData,
  reloadStale,
}: Pick<Screen, "viewer" | "setData" | "reloadStale">) {
  const [target, setTarget] = useState<Target | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const list = useListChanges(viewer, setData);
  const close = () => setTarget(null);

  // The caller closes its own window.
  function showOutdated(message: string) {
    setActionError(message);
    reloadStale();
  }

  return {
    target,
    actionError,
    open: setTarget,
    close,
    showOutdated,
    showFailure: setActionError,
    showName: list.showName,
    showRemoval(id: string) {
      setActionError(null);
      list.showRemoval(id);
    },
    showHandOver(reply: TripMembers) {
      close();
      setActionError(null);
      list.showReply(reply);
    },
  };
}

// The window that confirms one row action.
function RowDialog({
  viewer,
  target: { action, person },
  rows,
  reportFailure,
}: {
  viewer: TripViewer;
  target: Target;
  rows: ReturnType<typeof useRowActions>;
  reportFailure: (failure: TripFailure) => boolean;
}) {
  if (action === "make-owner") {
    return (
      <HandOverDialog
        viewer={viewer}
        person={person}
        onDone={rows.showHandOver}
        onOutdated={(message) => {
          rows.close();
          rows.showOutdated(message);
        }}
        reportFailure={reportFailure}
        onCancel={rows.close}
      />
    );
  }
  return (
    <RemovalDialog
      viewer={viewer}
      action={action}
      person={person}
      onRemoved={rows.showRemoval}
      onOutdated={rows.showOutdated}
      onFailed={rows.showFailure}
      reportFailure={reportFailure}
      onClose={rows.close}
    />
  );
}

function Participants(screen: Screen) {
  const { viewer, members, isStale, reportFailure } = screen;
  const rows = useRowActions(screen);
  const viewerId = viewer.optionId;

  function handleNameSaved(name: string) {
    if (viewer.role === "participant") {
      saveMemberName(viewer.tripId, viewer.auth.token, name);
    }
    rows.showName(name);
  }

  const isAlone =
    isOwner(viewerId, members) &&
    buildAttributionOptions(members).every((person) => person.id === viewerId);

  return (
    <div className="page">
      <h1 className="page-title">Participants</h1>
      {rows.actionError && (
        <p role="alert" className="notice notice-danger">
          {rows.actionError}
        </p>
      )}
      <ParticipantList
        viewerId={viewerId}
        members={members}
        nameChange={{
          tripId: viewer.tripId,
          participantId: viewerId,
          auth: viewer.auth,
          reportFailure,
          onSaved: handleNameSaved,
        }}
        disabled={isStale}
        onAction={(action, person) => rows.open({ action, person })}
      />
      {isAlone && (
        <p className="text-sm text-(--muted)">
          Someone has to join before you can hand the trip over.
        </p>
      )}
      {rows.target && (
        <RowDialog
          viewer={viewer}
          target={rows.target}
          rows={rows}
          reportFailure={reportFailure}
        />
      )}
    </div>
  );
}

export default function ManageParticipants({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, reloadStale, isStale, setData, reportFailure } =
    useSharedTrip(token, loadParticipants);

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Participants" state={state} onRetry={reload} />
    );
  }

  return (
    <Participants
      key={token}
      viewer={state.viewer}
      members={state.data}
      isStale={isStale}
      setData={setData}
      reloadStale={reloadStale}
      reportFailure={reportFailure}
    />
  );
}
