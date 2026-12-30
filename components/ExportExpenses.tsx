"use client";

import { useState } from "react";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import { downloadCsv } from "@/lib/download";
import { sharedExpensesCsv } from "@/lib/export";
import type { TripViewer } from "@/lib/membership";
import { listSharedExpenses } from "@/lib/sharedExpenses";
import type { TripFailure } from "@/lib/tripApi";

type Outcome = "empty" | "failed";

// "Export expenses" of a shared trip. The expenses are read again at each press.
export default function ExportExpenses({
  viewer,
  reportFailure,
}: {
  viewer: TripViewer;
  reportFailure: (failure: TripFailure) => boolean;
}) {
  const { pending, run } = useSubmitOnce();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  function exportExpenses() {
    run(async (): Promise<"again"> => {
      setOutcome(null);
      const result = await listSharedExpenses(viewer.tripId, viewer.auth);
      if (!result.ok) {
        if (!reportFailure(result.failure)) setOutcome("failed");
      } else if (result.data.length === 0) {
        setOutcome("empty");
      } else {
        downloadCsv("expenses.csv", sharedExpensesCsv(result.data));
      }
      return "again";
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="btn-secondary"
        disabled={pending}
        onClick={exportExpenses}
      >
        Export expenses
      </button>
      {outcome === "empty" && (
        <p role="status" className="hint text-center">
          This trip has no expenses to export.
        </p>
      )}
      {outcome === "failed" && (
        <p role="alert" className="notice notice-danger">
          The expenses could not be downloaded. Check your connection and try
          again.
        </p>
      )}
    </div>
  );
}
