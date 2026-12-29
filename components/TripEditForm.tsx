"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Trip } from "@/lib/types";
import { getCurrencyForCountry } from "@/lib/countries";
import {
  calculateTripDurationDays,
  changeTripCountry,
  getTripFormValues,
  type CurrencyChange,
  type TripFormValues,
  type TripValidationResult,
} from "@/lib/trip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import ConfirmPanel from "@/components/ConfirmPanel";
import DateField from "@/components/DateField";
import { BudgetField, CountryField } from "@/components/TripFields";

export type TripEditOutcome =
  | { status: "invalid"; errors: TripValidationResult["errors"] }
  | ({ status: "needs-currency-confirmation" } & CurrencyChange)
  // A null `error` means the caller shows the reason itself, or replaces the form.
  | { status: "refused"; error: string | null; keepConfirmation: boolean }
  | { status: "saved" };

type SubmitTripEditValues = (
  values: TripFormValues,
  confirmed: CurrencyChange | null,
) => TripEditOutcome | Promise<TripEditOutcome>;

// The typed values, and what the last save said about them.
function useTripEdit(trip: Trip, submit: SubmitTripEditValues, savedHref: string) {
  const router = useRouter();
  const [values, setValues] = useState<TripFormValues>(() =>
    getTripFormValues(trip),
  );
  const [errors, setErrors] = useState<TripValidationResult["errors"]>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<CurrencyChange | null>(null);
  const { pending, run } = useSubmitOnce();

  function save(confirmed: CurrencyChange | null) {
    run(async () => {
      setSaveError(null);
      const result = await submit(values, confirmed);
      switch (result.status) {
        case "invalid":
          setErrors(result.errors);
          setConfirmation(null);
          return "again";
        case "refused":
          setErrors({});
          setSaveError(result.error);
          if (!result.keepConfirmation) setConfirmation(null);
          return "again";
        case "needs-currency-confirmation":
          setErrors({});
          setConfirmation({ from: result.from, to: result.to });
          return "again";
        case "saved":
          setErrors({});
          router.push(savedHref);
          return "done";
      }
    });
  }

  function cancel() {
    setConfirmation(null);
    setSaveError(null);
  }

  return { values, setValues, errors, saveError, confirmation, pending, save, cancel };
}

function TripDetailsCard({
  trip,
  values,
  onChange,
  errors,
}: {
  trip: Trip;
  values: TripFormValues;
  onChange: (values: TripFormValues) => void;
  errors: TripValidationResult["errors"];
}) {
  const durationDays = calculateTripDurationDays(
    values.startDate,
    values.endDate,
  );
  const currency = getCurrencyForCountry(values.destinationCountry);
  const budgetHint =
    currency !== null && currency !== trip.currency
      ? `Enter the budget in ${currency}.`
      : null;

  return (
    <div className="card flex flex-col gap-4">
      <CountryField
        value={values.destinationCountry}
        onChange={(country) => onChange(changeTripCountry(values, country, trip))}
        error={errors.destinationCountry}
      />
      <p className="text-sm text-(--muted)">
        Trip currency: <span className="font-mono text-(--foreground)">{currency ?? "-"}</span>
      </p>
      <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-3">
        <DateField
          id="startDate"
          label="Start date"
          value={values.startDate}
          onChange={(startDate) => onChange({ ...values, startDate })}
          error={errors.startDate}
          hint="Tap the field to pick a date from the calendar."
        />
        <DateField
          id="endDate"
          label="End date"
          value={values.endDate}
          onChange={(endDate) => onChange({ ...values, endDate })}
          error={errors.endDate}
          hint="Tap the field to pick a date from the calendar."
        />
      </div>
      <p className="font-mono text-sm text-(--muted)">
        {Number.isFinite(durationDays) && durationDays > 0
          ? `${durationDays} ${durationDays === 1 ? "day" : "days"}`
          : "-"}
      </p>
      <BudgetField
        value={values.budget}
        onChange={(budget) => onChange({ ...values, budget })}
        error={errors.budget}
        hint={budgetHint}
      />
    </div>
  );
}

function CurrencyConfirmation({
  change,
  notes,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  change: CurrencyChange;
  notes: string[];
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmPanel
      title="Change the trip currency?"
      headingLevel={1}
      confirmLabel="Change currency"
      tone="danger"
      pending={pending}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        Your trip currency will change from {change.from} to {change.to}.
      </p>
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </ConfirmPanel>
  );
}

// The trip details form, for a solo or a shared trip. `confirmationNotes` say
// what a currency change does; `notice` is an alert the caller keeps on the form.
export default function TripEditForm({
  trip,
  submit,
  savedHref,
  confirmationNotes,
  showNewTripLink = false,
  disabled = false,
  notice = null,
}: {
  trip: Trip;
  submit: SubmitTripEditValues;
  savedHref: string;
  confirmationNotes: string[];
  showNewTripLink?: boolean;
  disabled?: boolean;
  notice?: string | null;
}) {
  const { values, setValues, errors, saveError, confirmation, pending, save, cancel } =
    useTripEdit(trip, submit, savedHref);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    save(null);
  }

  if (confirmation) {
    return (
      <CurrencyConfirmation
        change={confirmation}
        notes={confirmationNotes}
        pending={pending}
        error={saveError}
        onConfirm={() => save(confirmation)}
        onCancel={cancel}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="page">
      <h1 className="page-title">Trip settings</h1>

      <TripDetailsCard
        trip={trip}
        values={values}
        onChange={setValues}
        errors={errors}
      />

      {(saveError ?? notice) && (
        <p role="alert" className="notice notice-danger">
          {saveError ?? notice}
        </p>
      )}

      <button type="submit" className="btn-primary" disabled={pending || disabled}>
        {pending ? "Working..." : "Save changes"}
      </button>
      {showNewTripLink && (
        <Link href="/trip/new" className="btn-secondary">
          Start a new trip
        </Link>
      )}
    </form>
  );
}
