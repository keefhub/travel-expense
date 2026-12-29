"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Trip } from "@/lib/types";
import { getTrip } from "@/lib/storage";
import { homeEntry } from "@/lib/deviceTrips";
import { EXPENSE_SAVED_FLAG_KEY } from "@/lib/expenses";
import TripSetupForm from "@/components/TripSetupForm";
import Dashboard, { DashboardSkeleton } from "@/components/Dashboard";
import { useAnnounceStoredChange, useStoredOnce } from "@/hooks/useStoredOnce";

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
  const storedTrip = useStoredOnce(getTrip);
  // The trip the setup form hands back, over what was read at first.
  const [setUpTrip, setSetUpTrip] = useState<Trip | null>(null);
  const trip = setUpTrip ?? storedTrip;
  const showSavedMessage = useStoredOnce(takeSavedFlag) ?? false;
  const announceStoredChange = useAnnounceStoredChange();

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
        onSaved={(saved) => {
          setSetUpTrip(saved);
          announceStoredChange();
        }}
      />
    );
  }

  return <Dashboard trip={trip} showSavedMessage={showSavedMessage} />;
}
