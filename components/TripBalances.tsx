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
import type { TripFailure, TripResult } from "@/lib/tripApi";
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";
import { ownerIdOf } from "@/lib/tripOwner";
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
  ownerId,
  disabled,
  onSettle,
}: {
  lines: BalanceLine[];
  tripCurrency: string;
  viewerId: string;
  ownerId: string;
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
          {maySettle(viewerId, line, ownerId) && (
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
  ownerId: string;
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

// The payment being confirmed, sending it, and the message of one that failed.
function useSettlement({
  viewer,
  data,
  run,
  reloadStale,
  setData,
  reportFailure,
}: {
  viewer: TripViewer | null;
  data: TripBalancesData | null;
  run: ReturnType<typeof useSubmitOnce>["run"];
  reloadStale(): void;
  setData(data: TripBalancesData): void;
  reportFailure(failure: TripFailure): boolean;
}) {
  const [confirmTarget, setConfirmTarget] = useState<BalanceLine | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [paymentRetry] = useState(createPaymentRetry);

  // Fresh balances show what was recorded, so the next payment is a new one.
  useEffect(() => {
    if (data !== null) paymentRetry.clear();
  }, [data, paymentRetry]);

  function settle(amount: number) {
    if (confirmTarget === null || viewer === null) return;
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

  return {
    confirmTarget,
    setConfirmTarget,
    actionError,
    setActionError,
    settle,
  };
}

// The heading, what is owed now, and the dialog that settles a line of it.
function CurrentBalances({
  settlement,
  pending,
  ...summary
}: {
  balances: TripBalancesResult;
  ratesHref: string;
  tripCurrency: string;
  viewerId: string;
  ownerId: string;
  disabled: boolean;
  pending: boolean;
  settlement: ReturnType<typeof useSettlement>;
}): JSX.Element {
  const { confirmTarget, setConfirmTarget, actionError } = settlement;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="page-title">Balances</h1>
      {actionError && (
        <p role="alert" className="notice notice-danger">
          {actionError}
        </p>
      )}
      <BalanceSummary {...summary} onSettle={setConfirmTarget} />
      {confirmTarget && (
        <ConfirmSettleBalance
          line={confirmTarget}
          tripCurrency={summary.tripCurrency}
          pending={pending}
          onConfirm={settlement.settle}
          onCancel={() => setConfirmTarget(null)}
        />
      )}
    </div>
  );
}

export default function TripBalances({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, reloadStale, isStale, setData, reportFailure } =
    useSharedTrip(token, loadBalances);
  // One write at a time: a payment and an undo share this gate.
  const write = useSubmitOnce();
  const settlement = useSettlement({
    viewer: state.status === "ready" ? state.viewer : null,
    data: state.status === "ready" ? state.data : null,
    run: write.run,
    reloadStale,
    setData,
    reportFailure,
  });

  if (state.status !== "ready") {
    return (
      <TripLoadState heading="Balances" state={state} onRetry={reload} />
    );
  }

  const { viewer } = state;
  const { balances, tripCurrency, settlements } = state.data;

  function handleUndone(next: TripBalancesData) {
    // An open "Settle" dialog holds a line of the balances being replaced.
    settlement.setConfirmTarget(null);
    settlement.setActionError(null);
    setData(next);
  }

  return (
    <div className="page">
      {/* The history stays outside the element that holds this heading. */}
      <CurrentBalances
        balances={balances}
        ratesHref={`/trips/${token}/${TRIP_SCREENS.rates.path}`}
        tripCurrency={tripCurrency}
        viewerId={viewer.optionId}
        ownerId={ownerIdOf(state.data)}
        disabled={isStale}
        pending={write.pending}
        settlement={settlement}
      />
      <SettlementHistory
        settlements={settlements}
        tripCurrency={tripCurrency}
        viewer={viewer}
        ownerId={ownerIdOf(state.data)}
        isStale={isStale}
        write={write}
        onUndone={handleUndone}
        reportFailure={reportFailure}
      />
    </div>
  );
}
