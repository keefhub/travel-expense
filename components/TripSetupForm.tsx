"use client";

import { useState, type FormEvent } from "react";
import type { Trip } from "@/lib/types";
import { getCurrencyForCountry } from "@/lib/countries";
import { getTrip, saveTrip, type SaveResult } from "@/lib/storage";
import {
  submitTripSetup,
  type TripFormValues,
  type TripValidationResult,
  type SubmitTripSetupResult,
  type SubmitNewTripResult,
  SHARED_TRIP_NOT_DELETED_MESSAGE,
  TRIP_ALREADY_SET_UP_MESSAGE,
} from "@/lib/trip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import DateField from "@/components/DateField";
import { BudgetField, CountryField } from "@/components/TripFields";

export default function TripSetupForm({
  onSaved,
  submit = submitTripSetup,
  onNeedsConfirmation,
}: {
  onSaved: (trip: Trip) => void;
  submit?: (
    values: TripFormValues,
    deps: {
      getSavedTrip: () => Trip | null;
      getCurrencyForCountry: (country: string) => string | null;
      saveTrip: (trip: Trip) => SaveResult;
    },
  ) =>
    | SubmitTripSetupResult
    | SubmitNewTripResult
    | Promise<SubmitTripSetupResult | SubmitNewTripResult>;
  onNeedsConfirmation?: (sharedTripId: string | null) => void;
}) {
  const [values, setValues] = useState<TripFormValues>({
    destinationCountry: "",
    startDate: "",
    endDate: "",
    budget: "",
  });
  const [errors, setErrors] = useState<TripValidationResult["errors"]>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tripExists, setTripExists] = useState(false);

  const { pending, run } = useSubmitOnce();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      setSaveError(null);
      setTripExists(false);
      const result = await submit(values, {
        getSavedTrip: getTrip,
        getCurrencyForCountry,
        saveTrip,
      });
      switch (result.status) {
        case "invalid":
          setErrors(result.errors);
          return "again";
        case "storage-error":
          setErrors({});
          setSaveError(result.error);
          return "again";
        case "delete-failed":
          setErrors({});
          setSaveError(SHARED_TRIP_NOT_DELETED_MESSAGE);
          return "again";
        case "trip-exists":
          setErrors({});
          setSaveError(TRIP_ALREADY_SET_UP_MESSAGE);
          setTripExists(true);
          return "again";
        case "needs-confirmation":
          onNeedsConfirmation?.(result.sharedTripId);
          return "done";
        case "saved":
          setErrors({});
          onSaved(result.trip);
          return "done";
      }
    });
  }

  function handleShowTrip() {
    const savedTrip = getTrip();
    if (savedTrip) {
      onSaved(savedTrip);
      return;
    }
    // The other tab's trip is gone again, so this form can create one.
    setSaveError(null);
    setTripExists(false);
  }

  return (
    <form onSubmit={handleSubmit} className="page">
      <h1 className="page-title">Set up your trip</h1>

      <div className="card flex flex-col gap-4">
        <CountryField
          value={values.destinationCountry}
          onChange={(destinationCountry) => setValues({ ...values, destinationCountry })}
          error={errors.destinationCountry}
        />
        <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-3">
          <DateField
            id="startDate"
            label="Start date"
            value={values.startDate}
            onChange={(startDate) => setValues({ ...values, startDate })}
            error={errors.startDate}
            hint="Tap the field to pick a date from the calendar."
          />
          <DateField
            id="endDate"
            label="End date"
            value={values.endDate}
            onChange={(endDate) => setValues({ ...values, endDate })}
            error={errors.endDate}
            hint="Tap the field to pick a date from the calendar."
          />
        </div>
        <BudgetField
          value={values.budget}
          onChange={(budget) => setValues({ ...values, budget })}
          error={errors.budget}
        />
      </div>

      {saveError && (
        <p role="alert" className="notice notice-danger">
          {saveError}
        </p>
      )}
      {tripExists && (
        <button type="button" className="btn-secondary" onClick={handleShowTrip}>
          Show the trip
        </button>
      )}

      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Working..." : "Start tracking"}
      </button>
    </form>
  );
}
