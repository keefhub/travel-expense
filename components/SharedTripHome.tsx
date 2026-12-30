"use client";

import Link from "next/link";
import Chevron from "@/components/Chevron";
import { formatMoney } from "@/lib/money";
import { calculateTripDurationDays } from "@/lib/trip";
import { TRIP_SCREENS } from "@/lib/tripScreens";
import type { SharedTripDetails } from "@/lib/types";

// One row per trip screen the owner or a member may open. The caller supplies the container.
export function TripScreenRows({
  shareToken,
  as,
  rowClassName,
}: {
  shareToken: string;
  as: "owner" | "member";
  rowClassName: string;
}) {
  return Object.values(TRIP_SCREENS).map(({ path, label }) =>
    label[as] === null ? null : (
      <Link
        key={path}
        href={`/trips/${shareToken}/${path}`}
        className={rowClassName}
      >
        {label[as]}
        <Chevron />
      </Link>
    )
  );
}

// The page of one shared trip. `memberName` is null for its creator.
export default function SharedTripHome({
  shareToken,
  trip,
  memberName,
  isOwner,
  storageWarning,
  dashboard,
  exportExpenses,
  sharePanel,
  deleteTrip,
}: {
  shareToken: string;
  trip: SharedTripDetails;
  memberName: string | null;
  isOwner: boolean;
  storageWarning?: string | null;
  // Shows the budget itself, so the details above leave it out.
  dashboard?: React.ReactNode;
  exportExpenses?: React.ReactNode;
  sharePanel?: React.ReactNode;
  deleteTrip?: React.ReactNode;
}) {
  const base = `/trips/${shareToken}`;
  const days = calculateTripDurationDays(trip.startDate, trip.endDate);

  return (
    <div className="page">
      <h1 className="page-title">{trip.destinationCountry}</h1>
      <div className="-mt-3 flex flex-col gap-1 text-(--muted)">
        <p className="font-mono text-sm">
          {trip.startDate} to {trip.endDate}
        </p>
        <p className="text-sm">{days === 1 ? "1 day" : `${days} days`}</p>
        <p className="text-sm">Currency: {trip.currency}</p>
        {dashboard === undefined && trip.budget !== undefined && (
          <p className="text-sm">
            Budget: {formatMoney(trip.budget, trip.currency)}
          </p>
        )}
        {memberName !== null && (
          <p className="text-sm">Joined as {memberName}.</p>
        )}
        {trip.editedByName !== undefined && (
          <p className="text-sm">Details last edited by {trip.editedByName}.</p>
        )}
      </div>
      {storageWarning && (
        <p role="status" className="notice notice-warning">
          {storageWarning}
        </p>
      )}
      <Link href={`${base}/expenses/new`} className="btn-primary">
        Add expense
      </Link>
      {dashboard}
      <nav aria-label="Trip" className="list-card">
        <TripScreenRows
          shareToken={shareToken}
          as={isOwner ? "owner" : "member"}
          rowClassName="row font-medium"
        />
      </nav>
      {exportExpenses}
      {sharePanel && <div className="card">{sharePanel}</div>}
      <Link href="/trip/new" className="btn-secondary">
        New trip
      </Link>
      {deleteTrip}
      {memberName !== null && (
        <Link href="/" className="link self-start">
          Back to home
        </Link>
      )}
    </div>
  );
}
