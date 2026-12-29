"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { Trip } from "@/lib/types";
import {
  getTrip,
  saveExpenses,
  saveExchangeRates,
  getSharedTripLink,
  clearSharedTripLink,
  isStorageAvailable,
} from "@/lib/storage";
import { submitNewTrip } from "@/lib/trip";
import { deleteSharedTrip } from "@/lib/sharedTrip";
import TripSetupForm from "@/components/TripSetupForm";
import NewTripConfirm from "@/components/NewTripConfirm";

type TripSnapshot = { trip: Trip | null; sharedTripId: string | null } | undefined;

function createTripStore() {
  let cached: TripSnapshot;

  return {
    subscribe(): () => void {
      return () => {};
    },
    getSnapshot(): TripSnapshot {
      cached ??= { trip: getTrip(), sharedTripId: getSharedTripLink()?.tripId ?? null };
      return cached;
    },
    getServerSnapshot(): TripSnapshot {
      return undefined;
    },
  };
}

export default function NewTripPage() {
  const router = useRouter();
  const [store] = useState(createTripStore);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const trip = snapshot?.trip;
  const [confirmed, setConfirmed] = useState(false);
  // Set when the link stored at submit time is not the one the warning was about.
  const [changedTripId, setChangedTripId] = useState<string | null>();

  useEffect(() => {
    if (trip === null) {
      router.replace("/");
    }
  }, [trip, router]);

  if (!snapshot?.trip) {
    return null;
  }

  const toldTripId = changedTripId === undefined ? snapshot.sharedTripId : changedTripId;

  if (!confirmed) {
    return (
      <NewTripConfirm
        shared={toldTripId !== null}
        onConfirm={() => setConfirmed(true)}
        onCancel={() => router.push("/trip/edit")}
      />
    );
  }

  return (
    <TripSetupForm
      onSaved={() => router.push("/")}
      onNeedsConfirmation={(sharedTripId) => {
        setChangedTripId(sharedTripId);
        setConfirmed(false);
      }}
      submit={(values, deps) =>
        submitNewTrip(values, toldTripId, {
          ...deps,
          saveExpenses,
          saveExchangeRates,
          getSharedTripLink,
          clearSharedTripLink,
          deleteSharedTrip,
          isStorageAvailable,
        })
      }
    />
  );
}
