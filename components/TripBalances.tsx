"use client";

import { useRef, useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/TripSwitcher.tsx).
import type { JSX } from "react";
import type { BalanceLine } from "@/lib/types";
import {
  fetchTripBalances,
  settleBalance,
  type TripBalancesData,
} from "@/lib/balances";
import type { TripViewer } from "@/lib/membership";
import type { TripResult } from "@/lib/tripApi";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import ConfirmSettleBalance from "@/components/ConfirmSettleBalance";
import TripLoadState from "@/components/TripLoadState";

function loadBalances(
  viewer: TripViewer
): Promise<TripResult<TripBalancesData>> {
  return fetchTripBalances(viewer.tripId, viewer.auth);
}

export default function TripBalances({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, setData, reportFailure } = useSharedTrip(
    token,
    loadBalances
  );
  const [confirmTarget, setConfirmTarget] = useState<BalanceLine | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const settlingRef = useRef(false);

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Balances" state={state} onRetry={reload} />
    );
  }

  const { viewer } = state;
  const { balances, tripCurrency } = state.data;

  async function handleSettleConfirm(amount: number) {
    if (confirmTarget === null || settlingRef.current) return;
    settlingRef.current = true;

    try {
      const fromId =
        confirmTarget.fromId === TRIP_CREATOR_ID ? null : confirmTarget.fromId;
      const toId =
        confirmTarget.toId === TRIP_CREATOR_ID ? null : confirmTarget.toId;

      const result = await settleBalance(
        viewer.tripId,
        { fromId, toId, amount },
        viewer.auth
      );
      setConfirmTarget(null);

      if (!result.ok) {
        if (!reportFailure(result.failure)) {
          setActionError(result.failure.message);
        }
        return;
      }

      setActionError(null);
      setData(result.data);
    } finally {
      settlingRef.current = false;
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">Balances</h1>
      {actionError && <p role="alert">{actionError}</p>}
      {balances.isComplete === false ? (
          <p role="status">
            {`Balances are incomplete. Missing a rate for ${balances.missingCurrencies.join(
              ", "
            )}.`}
          </p>
        ) : balances.lines.length === 0 ? (
          <p role="status">Everyone is settled up.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-(--border)">
            {balances.lines.map((line) => (
              <li
                key={`${line.fromId}-${line.toId}`}
                className="flex items-center justify-between gap-2 py-2"
              >
                <span>
                  {`${line.fromName} owes ${line.toName} `}
                  <span className="font-mono">
                    {`${tripCurrency} ${line.amount.toFixed(2)}`}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn-text"
                  onClick={() => setConfirmTarget(line)}
                >
                  Settle
                </button>
              </li>
            ))}
          </ul>
        )}
      {confirmTarget && (
        <ConfirmSettleBalance
          line={confirmTarget}
          tripCurrency={tripCurrency}
          onConfirm={handleSettleConfirm}
          onCancel={() => setConfirmTarget(null)}
        />
      )}
    </div>
  );
}
