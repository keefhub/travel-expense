"use client";

import { useState, type FormEvent } from "react";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import ConfirmPanel from "@/components/ConfirmPanel";
import Field from "@/components/Field";

export type RateSaveOutcome =
  | { status: "saved" }
  // A null `message` means the caller shows the reason itself, or replaces the card.
  | { status: "refused"; message: string | null }
  | { status: "needs-confirmation" };

type SaveRate = (
  currency: string,
  rateInput: string,
  confirmed: boolean,
) => RateSaveOutcome | Promise<RateSaveOutcome>;

// What one save shows afterwards: its message, its success or its warning.
function useRateSave(save: SaveRate) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useSubmitOnce();

  function submit(currency: string, rateInput: string, confirmed: boolean) {
    run(async (): Promise<"again"> => {
      setError(null);
      setSaved(false);
      const outcome = await save(currency, rateInput, confirmed);
      setConfirming(outcome.status === "needs-confirmation");
      if (outcome.status === "saved") setSaved(true);
      if (outcome.status === "refused") setError(outcome.message);
      return "again";
    });
  }

  function clearMessages() {
    setError(null);
    setSaved(false);
  }

  function cancel() {
    setConfirming(false);
  }

  return { error, saved, confirming, pending, submit, clearMessages, cancel };
}

function CurrencySelect({
  currencies,
  value,
  onChange,
  disabled,
}: {
  currencies: string[];
  value: string;
  onChange: (currency: string) => void;
  disabled: boolean;
}) {
  return (
    <Field id="rateCurrency" label="Currency">
      {(control) => (
        <select
          {...control}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        >
          {currencies.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

// The rate field and its button. Nothing can be typed while a save is out, so
// the reply is shown beside what was sent.
function RateForm({
  label,
  hint,
  value,
  onChange,
  onSubmit,
  error,
  saved,
  pending,
  disabled,
}: {
  label: string;
  hint: string | null | undefined;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  error: string | null;
  saved: boolean;
  pending: boolean;
  disabled: boolean;
}) {
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!disabled) onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Field id="rateValue" label={label} error={error} hint={hint}>
        {(control) => (
          <input
            {...control}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={pending}
            className="font-mono"
          />
        )}
      </Field>

      {saved && (
        <p role="status" className="notice notice-success">
          Exchange rate saved.
        </p>
      )}

      <button type="submit" className="btn-secondary" disabled={pending || disabled}>
        Save exchange rate
      </button>
    </form>
  );
}

// Shown instead of the form when a new rate would move settled balances.
function RateWarning({
  rate,
  pending,
  onConfirm,
  onCancel,
}: {
  rate: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmPanel
      title="Recalculate balances?"
      headingLevel={3}
      confirmLabel="Save new rate"
      tone="primary"
      pending={pending}
      error={null}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        A payment has already been settled on this trip. Saving {rate} recalculates
        the balances.
      </p>
    </ConfirmPanel>
  );
}

// What the form holds for one currency: choosing another starts it afresh.
function useRateDraft(
  currencies: string[],
  savedRate: (currency: string) => number | null,
) {
  function draftFor(currency: string) {
    const rate = currency === "" ? null : savedRate(currency);
    return { currency, rateInput: rate === null ? "" : String(rate) };
  }

  const [draft, setDraft] = useState(() => draftFor(currencies[0] ?? ""));
  return [draft, setDraft, draftFor] as const;
}

function NoCurrencies() {
  return (
    <div className="card flex flex-col gap-2">
      <h2 className="section-title">Exchange rate</h2>
      <p className="text-sm text-(--muted)">No other currencies recorded yet.</p>
    </div>
  );
}

// The exchange rate card, for a solo or a shared trip. `currencies` are those a
// rate can be entered for.
export default function RateEditor({
  currencies,
  tripCurrency,
  savedRate,
  hint,
  save,
  disabled = false,
}: {
  currencies: string[];
  tripCurrency: string;
  savedRate: (currency: string) => number | null;
  hint?: (currency: string) => string | null;
  save: SaveRate;
  disabled?: boolean;
}) {
  const [draft, setDraft, draftFor] = useRateDraft(currencies, savedRate);
  const rateSave = useRateSave(save);
  const { currency, rateInput } = draft;

  if (currencies.length === 0) return <NoCurrencies />;

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="section-title">Exchange rate</h2>

      {rateSave.confirming ? (
        <RateWarning
          rate={`1 ${currency} = ${rateInput.trim()} ${tripCurrency}`}
          pending={rateSave.pending}
          onConfirm={() => rateSave.submit(currency, rateInput, true)}
          onCancel={rateSave.cancel}
        />
      ) : (
        <>
          <CurrencySelect
            currencies={currencies}
            value={currency}
            onChange={(next) => {
              setDraft(draftFor(next));
              rateSave.clearMessages();
            }}
            disabled={rateSave.pending}
          />
          <RateForm
            label={`Rate (1 ${currency} = ? ${tripCurrency})`}
            hint={hint?.(currency)}
            value={rateInput}
            onChange={(value) => setDraft({ currency, rateInput: value })}
            onSubmit={() => rateSave.submit(currency, rateInput, false)}
            error={rateSave.error}
            saved={rateSave.saved}
            pending={rateSave.pending}
            disabled={disabled}
          />
        </>
      )}
    </div>
  );
}
