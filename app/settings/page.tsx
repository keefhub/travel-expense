"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Trip } from "@/lib/types";
import {
  SAVE_ERROR_MESSAGE,
  getTrip,
  getExpenses,
  getJoinedTrips,
  getSharedTripLink,
  isStorageAvailable,
  resetAppData,
} from "@/lib/storage";
import { formatExpensesAsCsv } from "@/lib/export";
import ExchangeRateForm from "@/components/ExchangeRateForm";
import ResetAppDataConfirm from "@/components/ResetAppDataConfirm";
import ShareTripLink from "@/components/ShareTripLink";
import ThemeToggle from "@/components/ThemeToggle";

type TripSnapshot = Trip | null | undefined;

// What the reset warning on screen was rendered with.
interface ResetWarning {
  sharedTripId: string | null;
  hasJoinedTrips: boolean;
}

function readResetWarning(): ResetWarning {
  return {
    sharedTripId: getSharedTripLink()?.tripId ?? null,
    hasJoinedTrips: getJoinedTrips().length > 0,
  };
}

function createTripStore() {
  let cached: TripSnapshot;
  let hasRead = false;

  return {
    subscribe(): () => void {
      return () => {};
    },
    getSnapshot(): TripSnapshot {
      if (!hasRead) {
        cached = getTrip();
        hasRead = true;
      }
      return cached;
    },
    getServerSnapshot(): TripSnapshot {
      return undefined;
    },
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
  const [store] = useState(createTripStore);
  const trip = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const [resetWarning, setResetWarning] = useState<ResetWarning | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  useEffect(() => {
    if (trip === null) {
      router.replace("/");
    }
  }, [trip, router]);

  if (trip === undefined || trip === null) {
    return null;
  }

  if (resetWarning) {
    return (
      <ResetAppDataConfirm
        shared={resetWarning.sharedTripId !== null}
        hasJoinedTrips={resetWarning.hasJoinedTrips}
        error={resetError}
        onConfirm={() => {
          // Storage first: broken storage would read as "no link".
          if (!isStorageAvailable()) {
            setResetError(SAVE_ERROR_MESSAGE);
            return;
          }
          const current = readResetWarning();
          if (current.sharedTripId !== resetWarning.sharedTripId) {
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
      <ShareTripLink trip={trip} />
      <ExchangeRateForm trip={trip} />
      <div className="card flex flex-col gap-4">
        <ThemeToggle />
        <p className="text-sm text-(--muted)">
          Trip currency: <span className="font-mono text-(--foreground)">{trip.currency}</span>
        </p>
      </div>
      <div className="flex flex-col gap-2">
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
