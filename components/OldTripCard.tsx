"use client";

import { useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useStoredOnce } from "@/hooks/useStoredOnce";
import { downloadCsv } from "@/lib/download";
import { eraseOldTrip, oldTripCsv, readOldTrip, type OldTrip } from "@/lib/oldTrip";

const ERASE_FAILED = "The old trip could not be erased. Try again.";

/** The old solo trip on this device, to download and erase. Nothing when there is none. */
export default function OldTripCard({ onGone }: { onGone?: () => void }) {
  const stored = useStoredOnce(readOldTrip);
  // What a later read found, or what erasing left.
  const [latest, setLatest] = useState<OldTrip | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const oldTrip = latest ?? stored;

  if (oldTrip === undefined || oldTrip.status === "none") return null;

  const show = (next: OldTrip) => {
    setLatest(next);
    if (next.status === "none") onGone?.();
  };

  const closeDialog = () => {
    setConfirming(false);
    setError(null);
  };

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="section-title">Old trip</h2>
      {oldTrip.status === "unreadable" ? (
        <p>The old trip on this device cannot be read. Nothing has been erased.</p>
      ) : (
        <>
          <p>An old trip is saved on this device only. You can download its expenses, then erase it.</p>
          {oldTrip.trip && (
            <p className="text-sm text-(--muted) wrap-break-word">
              {oldTrip.trip.destinationCountry}, {oldTrip.trip.startDate} to {oldTrip.trip.endDate}
            </p>
          )}
          {oldTrip.expenses.length === 0 ? (
            <p className="hint">It has no expenses to download.</p>
          ) : (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                // What is stored now, which another tab may have changed.
                const current = readOldTrip();
                show(current);
                if (current.status === "held" && current.expenses.length > 0) {
                  downloadCsv("expenses.csv", oldTripCsv(current.expenses));
                }
              }}
            >
              Download CSV
            </button>
          )}
          <button type="button" className="btn-text danger" onClick={() => setConfirming(true)}>
            Erase old trip
          </button>
        </>
      )}
      {confirming && oldTrip.status === "held" && (
        <ConfirmDialog
          title="Erase old trip?"
          confirmLabel="Erase for good"
          tone="danger"
          pending={false}
          error={error}
          onConfirm={() => {
            const result = eraseOldTrip();
            if (!result.ok && result.reason === "failed") {
              setError(ERASE_FAILED);
              return;
            }
            closeDialog();
            show({ status: result.ok ? "none" : "unreadable" });
          }}
          onCancel={closeDialog}
        >
          <p>The old trip and its expenses are erased from this device and cannot be recovered.</p>
          <p>Its budget, exchange rates and categories are erased too, and are not in the CSV file.</p>
          <p>Your shared trips stay.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
