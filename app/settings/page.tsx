"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  SAVE_ERROR_MESSAGE,
  getTrip,
  getExpenses,
  getJoinedTrips,
  getSharedTripLink,
  isStorageAvailable,
  resetAppData,
} from "@/lib/storage";
import { creatorAccesses } from "@/lib/deviceTrips";
import { formatExpensesAsCsv } from "@/lib/export";
import ExchangeRateForm from "@/components/ExchangeRateForm";
import ResetAppDataConfirm from "@/components/ResetAppDataConfirm";
import ShareTripLink from "@/components/ShareTripLink";
import ThemeToggle from "@/components/ThemeToggle";
import { useStoredOnce } from "@/hooks/useStoredOnce";

// What the reset warning on screen was rendered with.
interface ResetWarning {
  hasSoloTrip: boolean;
  sharedTripId: string | null;
  keepsCreatedTrips: boolean;
  hasJoinedTrips: boolean;
}

function readResetWarning(): ResetWarning {
  const hasSoloTrip = getTrip() !== null;
  return {
    hasSoloTrip,
    sharedTripId: getSharedTripLink()?.tripId ?? null,
    // The old link without a solo trip is a created trip too.
    keepsCreatedTrips: creatorAccesses().some(
      (access) => access.source === "created" || !hasSoloTrip
    ),
    hasJoinedTrips: getJoinedTrips().length > 0,
  };
}

function downloadExpensesCsv(): void {
  const csv = formatExpensesAsCsv(getExpenses());
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "expenses.csv";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function SettingsPage() {
  const router = useRouter();
  const trip = useStoredOnce(getTrip);
  const [resetWarning, setResetWarning] = useState<ResetWarning | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  if (trip === undefined) {
    return null;
  }

  if (resetWarning) {
    return (
      <ResetAppDataConfirm
        hasSoloTrip={resetWarning.hasSoloTrip}
        shared={resetWarning.sharedTripId !== null}
        keepsCreatedTrips={resetWarning.keepsCreatedTrips}
        hasJoinedTrips={resetWarning.hasJoinedTrips}
        error={resetError}
        onConfirm={() => {
          // Storage first: broken storage would read as "no link".
          if (!isStorageAvailable()) {
            setResetError(SAVE_ERROR_MESSAGE);
            return;
          }
          const current = readResetWarning();
          if (
            current.sharedTripId !== resetWarning.sharedTripId ||
            // Another tab set up a trip that this warning does not name.
            (current.hasSoloTrip && !resetWarning.hasSoloTrip)
          ) {
            setResetWarning(current);
            setResetError(null);
            return;
          }
          const result = resetAppData();
          if (result.ok) {
            router.push("/");
            return;
          }
          setResetError(result.error);
        }}
        onCancel={() => {
          setResetWarning(null);
          setResetError(null);
        }}
      />
    );
  }

  return (
    <div className="page">
      <h1 className="page-title">Settings</h1>
      {trip !== null && (
        <>
          <ShareTripLink trip={trip} />
          <ExchangeRateForm trip={trip} />
        </>
      )}
      <div className="card flex flex-col gap-4">
        <ThemeToggle />
        {trip !== null && (
          <p className="text-sm text-(--muted)">
            Trip currency: <span className="font-mono text-(--foreground)">{trip.currency}</span>
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {trip !== null && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const expenses = getExpenses();
              if (expenses.length === 0) {
                setExportMessage("You have no expenses to export.");
                return;
              }
              setExportMessage(null);
              downloadExpensesCsv();
            }}
          >
            Export expenses
          </button>
        )}
        {exportMessage && (
          <p role="status" className="hint text-center">
            {exportMessage}
          </p>
        )}
        <button
          type="button"
          onClick={() => setResetWarning(readResetWarning())}
          className="btn-text danger"
        >
          Reset app data
        </button>
      </div>
    </div>
  );
}
