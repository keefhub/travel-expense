"use client";

import { useRef, useState, type FormEvent } from "react";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare (same reason as
// components/ManageParticipants.tsx and components/AttributionFields.tsx).
import type { JSX } from "react";
import { useRouter } from "next/navigation";
import { getParticipants } from "@/lib/participants";
import type { TripViewer } from "@/lib/membership";
import type { TripFailure, TripResult } from "@/lib/tripApi";
import type { ParticipantSummary, Trip } from "@/lib/types";
import {
  TRIP_CREATOR_ID,
  buildAttributionOptions,
  validateAttribution,
  toSharesPayload,
  createSharedExpense,
  type SplitMethod,
} from "@/lib/sharedExpenses";
import { getSupportedCurrencies } from "@/lib/countries";
import { getAllCategories } from "@/lib/categories";
import {
  validateExpenseForm,
  PAYMENT_METHODS,
  type ExpenseFormValues,
} from "@/lib/expenses";
import AttributionFields from "@/components/AttributionFields";
import TripLoadState from "@/components/TripLoadState";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";

// The creator needs the local trip for its dates and currency.
function canRecord(viewer: TripViewer): boolean {
  return viewer.role === "participant" || viewer.localTrip !== null;
}

function loadParticipants(
  viewer: TripViewer
): Promise<TripResult<ParticipantSummary[]>> {
  return getParticipants(viewer.tripId, viewer.auth);
}

export default function SharedExpenseForm({
  token,
}: {
  token: string;
}): JSX.Element | null {
  const { state, reload, reportFailure } = useSharedTrip(
    token,
    loadParticipants,
    canRecord
  );

  if (state.status === "ready") {
    const { viewer, data } = state;
    const trip =
      viewer.role === "participant" ? viewer.joined.trip : viewer.localTrip;
    if (trip !== null) {
      return (
        <ExpenseEntry
          key={token}
          token={token}
          viewer={viewer}
          trip={trip}
          participants={data}
          reportFailure={reportFailure}
        />
      );
    }
  }

  return (
    <TripLoadState heading="Record an expense" state={state} onRetry={reload} />
  );
}

// Mounted only once the trip is loaded, so its state starts from that data.
function ExpenseEntry({
  token,
  viewer,
  trip,
  participants,
  reportFailure,
}: {
  token: string;
  viewer: TripViewer;
  trip: Pick<Trip, "startDate" | "endDate" | "currency">;
  participants: ParticipantSummary[];
  reportFailure(failure: TripFailure): boolean;
}): JSX.Element {
  const router = useRouter();

  // A synchronous in-flight guard, not state: it is checked and set before any
  // await so a double-tap on "Save expense" on a slow connection cannot fire two
  // POST requests and create two Expense rows (same guard as
  // components/ShareTripLink.tsx). Reset in a finally, so a retry after a failed
  // save is still possible.
  const submittingRef = useRef(false);

  const [options] = useState(() => buildAttributionOptions(participants));
  // The snapshot isDirty is measured against. It already holds the trip
  // currency, so an untouched form is not dirty.
  const [initialValues] = useState<ExpenseFormValues>(() => ({
    amount: "",
    currency: trip.currency,
    category: "",
    date: new Date().toISOString().slice(0, 10),
    paymentMethod: "",
    location: "",
    description: "",
  }));
  const [values, setValues] = useState<ExpenseFormValues>(initialValues);
  const [payerId, setPayerId] = useState(viewer.optionId);
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("even");
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    options.map((o) => o.id)
  );
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<
    Partial<Record<keyof ExpenseFormValues, string>>
  >({});
  const [splitError, setSplitError] = useState<string | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Tracks the seven base fields only, exactly as components/ExpenseForm.tsx
  // tracks its own seven — attribution selections are not part of this check.
  const isDirty = JSON.stringify(values) !== JSON.stringify(initialValues);
  useUnsavedChangesWarning(isDirty);

  function handleSplitMethodChange(method: SplitMethod) {
    setSplitMethod(method);
    if (method === "exact") setExactAmounts({});
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const categoryNames = getAllCategories().map((c) => c.name);
    const { errors: fieldErrors } = validateExpenseForm(
      values,
      { startDate: trip.startDate, endDate: trip.endDate },
      categoryNames
    );

    const totalAmount = Number(values.amount.trim());
    const { errors: attributionErrors } = validateAttribution(
      selectedIds,
      splitMethod,
      totalAmount,
      exactAmounts
    );

    if (
      Object.keys(fieldErrors).length > 0 ||
      attributionErrors.split !== undefined
    ) {
      setErrors(fieldErrors);
      setSplitError(attributionErrors.split);
      setSaveError(null);
      return;
    }

    setErrors({});
    setSplitError(undefined);

    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);

    const trimmedDescription = values.description.trim();
    const payload = {
      amount: totalAmount,
      currency: values.currency,
      category: values.category,
      date: values.date,
      paymentMethod: values.paymentMethod,
      location: values.location,
      ...(trimmedDescription !== "" ? { description: trimmedDescription } : {}),
      payerParticipantId: payerId === TRIP_CREATOR_ID ? null : payerId,
      shares: toSharesPayload(
        selectedIds,
        splitMethod,
        totalAmount,
        exactAmounts
      ),
    };

    try {
      const result = await createSharedExpense(
        viewer.tripId,
        payload,
        viewer.auth
      );

      if (!result.ok) {
        if (!reportFailure(result.failure)) {
          setSaveError(result.failure.message);
        }
        return;
      }

      router.push(`/trips/${token}/expenses/${result.data.id}`);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">Record an expense</h1>

      <div className="flex flex-col gap-1">
        <label htmlFor="amount">Amount</label>
        <input
          id="amount"
          type="text"
          inputMode="decimal"
          value={values.amount}
          onChange={(e) => setValues({ ...values, amount: e.target.value })}
        />
        {errors.amount && <p role="alert">{errors.amount}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="currency">Currency</label>
        <select
          id="currency"
          value={values.currency}
          onChange={(e) => setValues({ ...values, currency: e.target.value })}
        >
          <option value="">Select a currency</option>
          {getSupportedCurrencies().map((currency) => (
            <option key={currency} value={currency}>
              {currency}
            </option>
          ))}
        </select>
        {errors.currency && <p role="alert">{errors.currency}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="category">Category</label>
        <select
          id="category"
          value={values.category}
          onChange={(e) => setValues({ ...values, category: e.target.value })}
        >
          <option value="">Select a category</option>
          {getAllCategories().map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        {errors.category && <p role="alert">{errors.category}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="date">Date</label>
        <input
          id="date"
          type="date"
          value={values.date}
          onChange={(e) => setValues({ ...values, date: e.target.value })}
        />
        {errors.date && <p role="alert">{errors.date}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="paymentMethod">Payment method</label>
        <select
          id="paymentMethod"
          value={values.paymentMethod}
          onChange={(e) =>
            setValues({ ...values, paymentMethod: e.target.value })
          }
        >
          <option value="">Select a payment method</option>
          {PAYMENT_METHODS.map((method) => (
            <option key={method} value={method}>
              {method}
            </option>
          ))}
        </select>
        {errors.paymentMethod && <p role="alert">{errors.paymentMethod}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="location">Location</label>
        <input
          id="location"
          type="text"
          value={values.location}
          onChange={(e) => setValues({ ...values, location: e.target.value })}
        />
        {errors.location && <p role="alert">{errors.location}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="description">Description (optional)</label>
        <input
          id="description"
          type="text"
          value={values.description}
          onChange={(e) => setValues({ ...values, description: e.target.value })}
        />
      </div>

      <AttributionFields
        options={options}
        totalAmount={Number(values.amount.trim()) || 0}
        payerId={payerId}
        onPayerChange={setPayerId}
        splitMethod={splitMethod}
        onSplitMethodChange={handleSplitMethodChange}
        selectedIds={selectedIds}
        onSelectedIdsChange={setSelectedIds}
        exactAmounts={exactAmounts}
        onExactAmountsChange={setExactAmounts}
        error={splitError}
      />

      {saveError && <p role="alert">{saveError}</p>}

      <button type="submit" className="btn-primary" disabled={isSubmitting}>
        Save expense
      </button>
    </form>
  );
}
