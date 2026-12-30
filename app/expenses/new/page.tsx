"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getTrip, getSharedTripLink } from "@/lib/storage";
import { homeEntry } from "@/lib/deviceTrips";
import ExpenseForm from "@/components/ExpenseForm";
import { useStoredOnce } from "@/hooks/useStoredOnce";

export default function RecordExpensePage() {
  const router = useRouter();
  const trip = useStoredOnce(getTrip);

  useEffect(() => {
    if (trip === undefined) return;
    if (trip === null) {
      // No solo trip: the form of the trip the app opens on.
      const home = homeEntry();
      router.replace(home === null ? "/" : `${home.href}/expenses/new`);
      return;
    }
    const sharedLink = getSharedTripLink();
    if (sharedLink !== null) {
      router.replace(`/trips/${sharedLink.shareToken}/expenses/new`);
    }
  }, [trip, router]);

  if (trip === undefined || trip === null) {
    return null;
  }

  if (getSharedTripLink() !== null) {
    return null;
  }

  return <ExpenseForm trip={trip} />;
}
