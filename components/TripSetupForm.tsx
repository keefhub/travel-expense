"use client";

import { useState, type FormEvent } from "react";
import type { SharedTripLink } from "@/lib/types";
import type { SetupValues } from "@/lib/trip";
import { createSharedTrip, type CreateSharedTripResult } from "@/lib/sharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import NameField from "@/components/NameField";
import {
  BudgetField,
  CountryField,
  DateRangeFields,
} from "@/components/TripFields";

type SubmitTripSetup = (values: SetupValues) => Promise<CreateSharedTripResult>;

// The typed values, and what the last save said about them.
function useTripSetup(
  onSaved: (access: SharedTripLink) => void,
  submit: SubmitTripSetup
) {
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

  return { values, setValues, errors, saveError, pending, handleSubmit };
}

export default function TripSetupForm({
  onSaved,
  submit = createSharedTrip,
  embedded = false,
}: {
  onSaved: (access: SharedTripLink) => void;
  submit?: SubmitTripSetup;
  // Inside a screen that has its own heading and padding.
  embedded?: boolean;
}) {
  const { values, setValues, errors, saveError, pending, handleSubmit } =
    useTripSetup(onSaved, submit);
  const Title = embedded ? "h2" : "h1";

  return (
    <form onSubmit={handleSubmit} className={embedded ? "flex flex-col gap-5" : "page"}>
      <Title className={embedded ? "section-title" : "page-title"}>Set up your trip</Title>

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
        <DateRangeFields
          startDate={values.startDate}
          endDate={values.endDate}
          errors={errors}
          onChange={(dates) => setValues({ ...values, ...dates })}
        />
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
