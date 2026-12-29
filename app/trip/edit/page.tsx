"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { Trip } from "@/lib/types";
import { getCurrencyForCountry } from "@/lib/countries";
import { getTrip, saveExchangeRates, saveTrip } from "@/lib/storage";
import {
  submitTripEdit,
  type CurrencyChange,
  type TripFormValues,
} from "@/lib/trip";
import { useStoredOnce } from "@/hooks/useStoredOnce";
import TripEditForm, { type TripEditOutcome } from "@/components/TripEditForm";

function saveSoloTrip(
  openedTrip: Trip,
  values: TripFormValues,
  confirmed: CurrencyChange | null,
): TripEditOutcome {
  const result = submitTripEdit(values, confirmed, {
    getSavedTrip: () => getTrip() ?? openedTrip,
    getCurrencyForCountry,
    saveTrip,
    saveExchangeRates,
  });
  switch (result.status) {
    case "storage-error":
      return { status: "refused", error: result.error, keepConfirmation: true };
    case "saved":
      return { status: "saved" };
    default:
      return result;
  }
}

export default function EditTripPage() {
  const router = useRouter();
  const trip = useStoredOnce(getTrip);

  useEffect(() => {
    if (trip === null) {
      router.replace("/");
    }
  }, [trip, router]);

  if (trip === undefined || trip === null) {
    return null;
  }

  return (
    <TripEditForm
      trip={trip}
      submit={(values, confirmed) => saveSoloTrip(trip, values, confirmed)}
      savedHref="/"
      confirmationNotes={[
        "Your saved exchange rates will be cleared, and the old budget will not carry over.",
        "Expenses you have already recorded keep their own currency.",
      ]}
      showNewTripLink
    />
  );
}
