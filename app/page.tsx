"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getTrip } from "@/lib/storage";
import { homeEntry } from "@/lib/deviceTrips";
import { EXPENSE_SAVED_FLAG_KEY } from "@/lib/expenses";
import TripSetupForm from "@/components/TripSetupForm";
import Dashboard, { DashboardSkeleton } from "@/components/Dashboard";
import { useStoredOnce } from "@/hooks/useStoredOnce";

// Read once, and cleared so the message shows only after the save.
function takeSavedFlag(): boolean {
  try {
    const saved = window.sessionStorage.getItem(EXPENSE_SAVED_FLAG_KEY) !== null;
    if (saved) {
      window.sessionStorage.removeItem(EXPENSE_SAVED_FLAG_KEY);
    }
    return saved;
  } catch {
    return false;
  }
}

export default function Home() {
  const router = useRouter();
  const trip = useStoredOnce(getTrip);
  const showSavedMessage = useStoredOnce(takeSavedFlag) ?? false;

  useEffect(() => {
    if (trip !== null) return;
    const home = homeEntry();
    if (home !== null) {
      router.replace(home.href);
    }
  }, [trip, router]);

  if (trip === undefined) {
    return <DashboardSkeleton />;
  }

  if (trip === null) {
    if (homeEntry() !== null) {
      return null;
    }
    return (
      <TripSetupForm
        onSaved={(access) => router.push(`/trips/${access.shareToken}`)}
      />
    );
  }

  return <Dashboard trip={trip} showSavedMessage={showSavedMessage} />;
}
