"use client";

import { useState, type FormEvent } from "react";
import type { SharedTripLink } from "@/lib/types";
import type { SetupValues } from "@/lib/trip";
import { createSharedTrip, type CreateSharedTripResult } from "@/lib/sharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import DateField from "@/components/DateField";
import NameField from "@/components/NameField";
import { BudgetField, CountryField } from "@/components/TripFields";

export default function TripSetupForm({
  onSaved,
  submit = createSharedTrip,
}: {
  onSaved: (access: SharedTripLink) => void;
  submit?: (values: SetupValues) => Promise<CreateSharedTripResult>;
}) {
  const [values, setValues] = useState<SetupValues>({
    creatorName: "",
    destinationCountry: "",
    startDate: "",
    endDate: "",
    budget: "",
  });
  const [errors, setErrors] = useState<
    Extract<CreateSharedTripResult, { status: "invalid" }>["errors"]
  >({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const { pending, run } = useSubmitOnce();
  useUnsavedChangesWarning(
    Object.values(values).some((value) => value !== ""),
    { links: false }
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      setSaveError(null);
      const result = await submit(values);
      switch (result.status) {
        case "invalid":
          setErrors(result.errors);
          return "again";
        case "storage-error":
        case "failed":
          setErrors({});
          setSaveError(result.error);
          return "again";
        case "saved":
          setErrors({});
          onSaved(result.access);
          return "done";
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="page">
      <h1 className="page-title">Set up your trip</h1>

      <div className="card flex flex-col gap-4">
        <NameField
          id="creatorName"
          value={values.creatorName}
          onChange={(creatorName) => setValues({ ...values, creatorName })}
          error={errors.creatorName ?? null}
        />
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
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Working..." : "Start tracking"}
      </button>
    </form>
  );
}
