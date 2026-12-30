"use client";

import Link from "next/link";
import Chevron from "@/components/Chevron";
import { formatMoney } from "@/lib/money";
import { calculateTripDurationDays } from "@/lib/trip";
import { TRIP_SCREENS } from "@/lib/tripScreens";
import type { SharedTripDetails } from "@/lib/types";

// One row per trip screen the role may open. The caller supplies the container.
export function TripScreenRows({
  shareToken,
  role,
  rowClassName,
}: {
  shareToken: string;
  role: "creator" | "participant";
  rowClassName: string;
}) {
  return Object.values(TRIP_SCREENS).map(({ path, label }) =>
    label[role] === null ? null : (
      <Link
        key={path}
        href={`/trips/${shareToken}/${path}`}
        className={rowClassName}
      >
        {label[role]}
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
  storageWarning,
  sharePanel,
}: {
  shareToken: string;
  trip: SharedTripDetails;
  memberName: string | null;
  storageWarning?: string | null;
  sharePanel?: React.ReactNode;
}) {
  const base = `/trips/${shareToken}`;
  const role = memberName === null ? "creator" : "participant";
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
        {trip.budget !== undefined && (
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
      <nav aria-label="Trip" className="list-card">
        <TripScreenRows
          shareToken={shareToken}
          role={role}
          rowClassName="row font-medium"
        />
      </nav>
      {sharePanel && <div className="card">{sharePanel}</div>}
      <Link href="/trip/new" className="btn-secondary">
        New trip
      </Link>
      {memberName !== null && (
        <Link href="/" className="link self-start">
          Back to home
        </Link>
      )}
    </div>
  );
}
