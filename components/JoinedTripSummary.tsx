"use client";

import Link from "next/link";
import type { JoinedTrip } from "@/lib/types";
import Chevron from "@/components/Chevron";

export default function JoinedTripSummary({
  joinedTrip,
  storageWarning,
}: {
  joinedTrip: JoinedTrip;
  storageWarning?: string | null;
}) {
  return (
    <div className="page">
      <h1 className="page-title">{joinedTrip.trip.destinationCountry}</h1>
      <div className="-mt-3 flex flex-col gap-1 text-(--muted)">
        <p className="font-mono text-sm">
          {joinedTrip.trip.startDate} to {joinedTrip.trip.endDate}
        </p>
        <p className="text-sm">Joined as {joinedTrip.participantName}.</p>
      </div>
      {storageWarning && (
        <p role="status" className="notice notice-warning">
          {storageWarning}
        </p>
      )}
      <Link href={`/trips/${joinedTrip.shareToken}/expenses/new`} className="btn-primary">
        Add expense
      </Link>
      <nav aria-label="Trip" className="list-card">
        <Link href={`/trips/${joinedTrip.shareToken}/balances`} className="row font-medium">
          View balances
          <Chevron />
        </Link>
        <Link href={`/trips/${joinedTrip.shareToken}/participants`} className="row font-medium">
          View participants
          <Chevron />
        </Link>
      </nav>
      <Link href="/" className="link self-start">
        Back to home
      </Link>
    </div>
  );
}
