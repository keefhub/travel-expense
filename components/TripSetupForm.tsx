"use client";

import { useState, type FormEvent } from "react";
import type { Trip } from "@/lib/types";
import { SUPPORTED_COUNTRIES, getCurrencyForCountry } from "@/lib/countries";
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
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">Set up your trip</h1>

      <div className="flex flex-col gap-1">
        <label htmlFor="destinationCountry">Destination country</label>
        <select
          id="destinationCountry"
          value={values.destinationCountry}
          onChange={(e) =>
            setValues({ ...values, destinationCountry: e.target.value })
          }
        >
          <option value="">Select a country</option>
          {SUPPORTED_COUNTRIES.map((c) => (
            <option key={c.code} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        {errors.destinationCountry && (
          <p role="alert">{errors.destinationCountry}</p>
        )}
      </div>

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

      <div className="flex flex-col gap-1">
        <label htmlFor="budget">Budget (optional)</label>
        <input
          id="budget"
          type="text"
          inputMode="decimal"
          value={values.budget}
          onChange={(e) => setValues({ ...values, budget: e.target.value })}
        />
        {errors.budget && <p role="alert">{errors.budget}</p>}
      </div>

      {saveError && <p role="alert">{saveError}</p>}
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
