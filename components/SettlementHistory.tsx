"use client";

import { useState } from "react";
import ConfirmPanel from "@/components/ConfirmPanel";
import type { useSubmitOnce } from "@/hooks/useSubmitOnce";
import {
  maySettle,
  undoSettlement,
  type TripBalancesData,
} from "@/lib/balances";
import { localToday } from "@/lib/localDate";
import type { TripViewer } from "@/lib/membership";
import { formatMoney } from "@/lib/money";
import type { TripFailure } from "@/lib/tripApi";
import { isUnconfirmed } from "@/lib/tripErrors";
import type { SharedSettlement } from "@/lib/types";

const UNCONFIRMED =
  "The undo could not be confirmed. Check your connection and try again.";

// The date on the viewer's own device.
function dateOf(instant: string): string {
  return localToday(new Date(instant));
}

function messageOf(failure: TripFailure): string {
  return isUnconfirmed(failure) ? UNCONFIRMED : failure.message;
}

function UndoConfirmation({
  entry,
  tripCurrency,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  entry: SharedSettlement;
  tripCurrency: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const amount = formatMoney(entry.amount, tripCurrency);

  return (
    <ConfirmPanel
      title="Undo this settlement?"
      headingLevel={3}
      confirmLabel="Yes, undo"
      tone="danger"
      pending={pending}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        {`${entry.fromName} paid ${entry.toName} ${amount} on ${dateOf(
          entry.recordedAt
        )}. Undoing it puts this amount back into the balances. The entry stays in the history as undone.`}
      </p>
    </ConfirmPanel>
  );
}

// `onUndo` is left out when this entry offers no undo.
function HistoryEntry({
  entry,
  tripCurrency,
  disabled,
  onUndo,
}: {
  entry: SharedSettlement;
  tripCurrency: string;
  disabled: boolean;
  onUndo?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1 text-sm text-(--muted)">
      <span>{`${entry.fromName} paid ${entry.toName}`}</span>
      <span className="font-mono text-lg font-semibold text-(--foreground)">
        {formatMoney(entry.amount, tripCurrency)}
      </span>
      <span className="font-mono">{dateOf(entry.recordedAt)}</span>
      {entry.recordedByName !== undefined && (
        <span>{`Recorded by ${entry.recordedByName}`}</span>
      )}
      {entry.undoneAt !== undefined && (
        <span className="font-medium text-(--foreground)">
          {`Undone by ${entry.undoneByName} on ${dateOf(entry.undoneAt)}`}
        </span>
      )}
      {onUndo && (
        <button
          type="button"
          className="btn-secondary mt-1 self-start"
          onClick={onUndo}
          disabled={disabled}
        >
          Undo
        </button>
      )}
    </div>
  );
}

// One entry of the history, or the confirmation of its undo in its place.
function SettlementItem({
  entry,
  tripCurrency,
  viewerId,
  ownerId,
  confirmation,
  pending,
  isStale,
  onAsk,
  onConfirm,
  onCancel,
}: {
  entry: SharedSettlement;
  tripCurrency: string;
  viewerId: string;
  ownerId: string;
  confirmation: { error: string | null } | null;
  pending: boolean;
  isStale: boolean;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const undone = entry.undoneAt !== undefined;
  const offersUndo = !undone && maySettle(viewerId, entry, ownerId);

  return (
    <li className="px-4 py-3 break-words">
      {confirmation && !undone ? (
        <UndoConfirmation
          entry={entry}
          tripCurrency={tripCurrency}
          pending={pending}
          error={confirmation.error}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : (
        <HistoryEntry
          entry={entry}
          tripCurrency={tripCurrency}
          disabled={pending || isStale}
          onUndo={offersUndo ? onAsk : undefined}
        />
      )}
    </li>
  );
}

// Every payment recorded on the trip, undone ones included, and the undo of one.
export default function SettlementHistory({
  settlements,
  tripCurrency,
  viewer,
  ownerId,
  isStale,
  write,
  onUndone,
  reportFailure,
}: {
  settlements: SharedSettlement[];
  tripCurrency: string;
  viewer: TripViewer;
  ownerId: string;
  isStale: boolean;
  // The screen's one gate, shared with settling.
  write: ReturnType<typeof useSubmitOnce>;
  onUndone: (data: TripBalancesData) => void;
  reportFailure: (failure: TripFailure) => boolean;
}) {
  const [confirming, setConfirming] = useState<{
    id: string;
    error: string | null;
  } | null>(null);
  const { pending, run } = write;

  function handleUndo(id: string) {
    run(async (): Promise<"again"> => {
      const result = await undoSettlement(viewer.tripId, id, viewer.auth);
      if (result.ok) {
        setConfirming(null);
        onUndone(result.data);
      } else if (!reportFailure(result.failure)) {
        setConfirming({ id, error: messageOf(result.failure) });
      }
      return "again";
    });
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="section-title">Settlement history</h2>
      {settlements.length === 0 ? (
        <p className="empty-state">No settlements yet.</p>
      ) : (
        <ul className="list-card">
          {settlements.map((entry) => (
            <SettlementItem
              key={entry.id}
              entry={entry}
              tripCurrency={tripCurrency}
              viewerId={viewer.optionId}
              ownerId={ownerId}
              confirmation={confirming?.id === entry.id ? confirming : null}
              pending={pending}
              isStale={isStale}
              onAsk={() => setConfirming({ id: entry.id, error: null })}
              onConfirm={() => handleUndo(entry.id)}
              onCancel={() => setConfirming(null)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
