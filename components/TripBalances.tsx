"use client";

import { useEffect, useState } from "react";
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
import { createPaymentRetry } from "@/lib/paymentRetry";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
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
  const { pending, run } = useSubmitOnce();
  // What was on screen at a "balance changed" refusal. Nothing is settled from
  // it: an answer read before the next payment would drop that payment's key.
  const [staleData, setStaleData] = useState<TripBalancesData | null>(null);
  const [paymentRetry] = useState(createPaymentRetry);
  const data = state.status === "ready" ? state.data : null;

  // Fresh balances show what was recorded, so the next payment is a new one.
  useEffect(() => {
    if (data !== null) paymentRetry.clear();
  }, [data, paymentRetry]);

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Balances" state={state} onRetry={reload} />
    );
  }

  const { viewer } = state;
  const { balances, tripCurrency } = state.data;

  function handleSettleConfirm(amount: number) {
    if (confirmTarget === null) return;
    const fromId =
      confirmTarget.fromId === TRIP_CREATOR_ID ? null : confirmTarget.fromId;
    const toId =
      confirmTarget.toId === TRIP_CREATOR_ID ? null : confirmTarget.toId;

    run(async (): Promise<"again"> => {
      const retryKey = paymentRetry.keyFor({ fromId, toId, amount });
      const result = await settleBalance(
        viewer.tripId,
        { fromId, toId, amount, retryKey },
        viewer.auth
      );
      setConfirmTarget(null);

      if (!result.ok) {
        if (!reportFailure(result.failure)) {
          setActionError(result.failure.message);
          if (result.failure.kind === "balance-changed") {
            setStaleData(data);
            reload();
          }
        }
        return "again";
      }

      setActionError(null);
      setData(result.data);
      return "again";
    });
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
                  disabled={data === staleData}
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
          pending={pending}
          onConfirm={handleSettleConfirm}
          onCancel={() => setConfirmTarget(null)}
        />
      )}
    </div>
  );
}
