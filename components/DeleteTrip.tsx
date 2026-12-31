"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useNewestRead } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import {
  balanceText,
  fetchUnsettled,
  incompleteBalancesMessage,
} from "@/lib/balances";
import { forgetAfterExit, type TripViewer } from "@/lib/membership";
import { deleteTrip } from "@/lib/sharedTrip";
import type { TripFailure, TripResult } from "@/lib/tripApi";
import type { TripUnsettled } from "@/lib/types";

type ReportFailure = (failure: TripFailure) => boolean;

// The balances still unsettled, read once per opening and again on `retry`.
// A failure the screen acts on is left to `reportFailure`.
function useUnsettled(viewer: TripViewer, reportFailure: ReportFailure) {
  const [result, setResult] = useState<TripResult<TripUnsettled> | null>(null);
  const read = useCallback(
    async (isNewest: () => boolean) => {
      const next = await fetchUnsettled(viewer.tripId, viewer.auth);
      if (!isNewest()) return;
      if (!next.ok && reportFailure(next.failure)) return;
      setResult(next);
    },
    [viewer, reportFailure]
  );
  const { reload } = useNewestRead(read);

  function retry() {
    setResult(null);
    reload();
  }

  return { result, retry };
}

// What the warning says about the balances, once or while they are read.
function Unsettled({
  result,
  onRetry,
}: {
  result: TripResult<TripUnsettled> | null;
  onRetry: () => void;
}) {
  if (result === null) return <p>Checking the balances...</p>;
  if (!result.ok) {
    return (
      <>
        <p>The balances could not be loaded. {result.failure.message}</p>
        <button type="button" className="btn-secondary" onClick={onRetry}>
          Try again
        </button>
      </>
    );
  }

  const { missingCurrencies, totals } = result.data;
  return (
    <>
      {missingCurrencies.length > 0 && (
        <p>{incompleteBalancesMessage(missingCurrencies)}</p>
      )}
      {totals.length > 0 && (
        <>
          <p>Still unsettled:</p>
          <ul className="flex flex-col gap-1 break-words">
            {totals.flatMap(({ currency, lines }) =>
              lines.map((line) => (
                <li key={`${currency}-${line.fromId}-${line.toId}`}>
                  {balanceText(line, currency)}
                </li>
              ))
            )}
          </ul>
        </>
      )}
    </>
  );
}

// The warning and the delete itself. Mounted for one opening.
function DeleteWarning({
  viewer,
  reportFailure,
  onClose,
}: {
  viewer: TripViewer;
  reportFailure: ReportFailure;
  onClose: (refused: boolean) => void;
}) {
  const router = useRouter();
  // Kept once seen: a later try that gets no reply does not undo a refusal.
  const refusedRef = useRef(false);
  const report = useCallback(
    (failure: TripFailure) => {
      if (failure.kind === "owner-only") refusedRef.current = true;
      return reportFailure(failure);
    },
    [reportFailure]
  );
  const { result, retry } = useUnsettled(viewer, report);
  const { pending, run } = useSubmitOnce();
  const [failure, setFailure] = useState<TripFailure | null>(null);

  function confirm() {
    run(async () => {
      setFailure(null);
      const reply = await deleteTrip(viewer);
      if (!reply.ok) {
        if (!report(reply.failure)) setFailure(reply.failure);
        return "again";
      }
      forgetAfterExit(viewer);
      router.replace("/");
      return "done";
    });
  }

  return (
    <ConfirmDialog
      title="Delete this trip?"
      confirmLabel="Delete trip"
      tone="danger"
      pending={pending}
      confirmDisabled={result?.ok !== true}
      error={failure?.message ?? null}
      onConfirm={confirm}
      onCancel={() => onClose(refusedRef.current)}
    >
      <p>
        Deleting is permanent. The trip, its expenses and its balances are
        removed for everyone, and nobody can get them back.
      </p>
      <Unsettled result={result} onRetry={retry} />
    </ConfirmDialog>
  );
}

// The owner's "Delete trip" button and the warning it opens. `reload` reads the
// trip again after the server said this viewer is not the owner.
export default function DeleteTrip({
  viewer,
  reportFailure,
  reload,
}: {
  viewer: TripViewer;
  reportFailure: ReportFailure;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="btn-text danger"
        onClick={() => setOpen(true)}
      >
        Delete trip
      </button>
      {open && (
        <DeleteWarning
          viewer={viewer}
          reportFailure={reportFailure}
          onClose={(refused) => {
            setOpen(false);
            if (refused) reload();
          }}
        />
      )}
    </>
  );
}
