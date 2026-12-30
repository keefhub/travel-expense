"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deviceEntries, homeEntry } from "@/lib/deviceTrips";
import { readOldTrip } from "@/lib/oldTrip";
import type { SharedTripLink } from "@/lib/types";
import OldTripCard from "@/components/OldTripCard";
import { PageSkeleton } from "@/components/Skeleton";
import TripEntryList from "@/components/TripEntryList";
import TripSetupForm from "@/components/TripSetupForm";
import { useStoredOnce } from "@/hooks/useStoredOnce";

export default function Home() {
  const router = useRouter();
  const oldTrip = useStoredOnce(readOldTrip);
  const [oldTripGone, setOldTripGone] = useState(false);
  // Undefined until the device has been read.
  const hasOldTrip =
    oldTrip === undefined ? undefined : !oldTripGone && oldTrip.status !== "none";

  useEffect(() => {
    if (hasOldTrip !== false) return;
    const home = homeEntry();
    if (home !== null) {
      router.replace(home.href);
    }
  }, [hasOldTrip, router]);

  const openTrip = (access: SharedTripLink) => router.push(`/trips/${access.shareToken}`);

  if (hasOldTrip === undefined) {
    return <PageSkeleton />;
  }

  if (!hasOldTrip) {
    if (homeEntry() !== null) {
      return null;
    }
    return <TripSetupForm onSaved={openTrip} />;
  }

  const entries = deviceEntries();

  return (
    <div className="page">
      <h1 className="page-title">Home</h1>
      <OldTripCard onGone={() => setOldTripGone(true)} />
      {entries.length > 0 ? (
        <>
          <TripEntryList entries={entries} />
          <Link href="/trip/new" className="btn-secondary">
            New trip
          </Link>
        </>
      ) : (
        <TripSetupForm embedded onSaved={openTrip} />
      )}
    </div>
  );
}
