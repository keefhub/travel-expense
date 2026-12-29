"use client";

import { useEffect, useState } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/TripSwitcher.tsx).
import type { JSX } from "react";
import Link from "next/link";
import type { BalanceLine, TripBalancesResult } from "@/lib/types";
import {
  fetchTripBalances,
  maySettle,
  settleBalance,
  type TripBalancesData,
} from "@/lib/balances";
import type { TripViewer } from "@/lib/membership";
import type { TripResult } from "@/lib/tripApi";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { formatMoney } from "@/lib/money";
import { createPaymentRetry } from "@/lib/paymentRetry";
import { TRIP_SCREENS } from "@/lib/tripScreens";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import ConfirmSettleBalance from "@/components/ConfirmSettleBalance";
import SettlementHistory from "@/components/SettlementHistory";
import TripLoadState from "@/components/TripLoadState";

function loadBalances(
  viewer: TripViewer
): Promise<TripResult<TripBalancesData>> {
  return fetchTripBalances(viewer.tripId, viewer.auth);
}

// "Settle" is offered only on a line this viewer may settle.
function BalanceList({
  lines,
  tripCurrency,
  viewerId,
  disabled,
  onSettle,
}: {
  lines: BalanceLine[];
  tripCurrency: string;
  viewerId: string;
  disabled: boolean;
  onSettle: (line: BalanceLine) => void;
}): JSX.Element {
  return (
    <ul className="list-card">
      {lines.map((line) => (
        <li key={`${line.fromId}-${line.toId}`} className="row py-3">
          <span className="min-w-0 text-sm break-words text-(--muted)">
            {`${line.fromName} owes ${line.toName} `}
            <span className="block font-mono text-lg font-semibold text-(--foreground)">
              {formatMoney(line.amount, tripCurrency)}
            </span>
          </span>
          {maySettle(viewerId, line) && (
            <button
              type="button"
              className="btn-secondary shrink-0"
              onClick={() => onSettle(line)}
              disabled={disabled}
            >
              Settle
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function BalanceSummary({
  balances,
  ratesHref,
  ...list
}: {
  balances: TripBalancesResult;
  ratesHref: string;
  tripCurrency: string;
  viewerId: string;
  disabled: boolean;
  onSettle: (line: BalanceLine) => void;
}): JSX.Element {
  if (balances.isComplete === false) {
    return (
      <>
        <p role="status" className="notice notice-warning">
          {`Balances are incomplete. Missing a rate for ${balances.missingCurrencies.join(
            ", "
          )}.`}
        </p>
        <Link href={ratesHref} className="link self-start">
          Enter exchange rates
        </Link>
      </>
    );
  }

  return balances.lines.length === 0 ? (
    <p role="status" className="empty-state">
      Everyone is settled up.
    </p>
  ) : (
    <BalanceList lines={balances.lines} {...list} />
  );
}

export default function TripBalances({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, reloadStale, isStale, setData, reportFailure } =
    useSharedTrip(token, loadBalances);
  const [confirmTarget, setConfirmTarget] = useState<BalanceLine | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();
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
  const { balances, tripCurrency, settlements } = state.data;

  function handleUndone(next: TripBalancesData) {
    setActionError(null);
    setData(next);
  }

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
            reloadStale();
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
    <div className="page">
      {/* The history stays outside the element that holds this heading. */}
      <div className="flex flex-col gap-5">
        <h1 className="page-title">Balances</h1>
        {actionError && (
          <p role="alert" className="notice notice-danger">
            {actionError}
          </p>
        )}
        <BalanceSummary
          balances={balances}
          ratesHref={`/trips/${token}/${TRIP_SCREENS.rates.path}`}
          tripCurrency={tripCurrency}
          viewerId={viewer.optionId}
          disabled={isStale}
          onSettle={setConfirmTarget}
        />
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
      <SettlementHistory
        settlements={settlements}
        tripCurrency={tripCurrency}
        viewer={viewer}
        isStale={isStale}
        onUndone={handleUndone}
        reportFailure={reportFailure}
      />
    </div>
  );
}
