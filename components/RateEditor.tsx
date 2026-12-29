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
  save: (
    currency: string,
    rateInput: string,
    confirmed: boolean,
  ) => RateSaveOutcome | Promise<RateSaveOutcome>;
  disabled?: boolean;
}) {
  // What the form holds for one currency: choosing another starts it afresh.
  function draftFor(currency: string) {
    const rate = currency === "" ? null : savedRate(currency);
    return { currency, rateInput: rate === null ? "" : String(rate) };
  }

  const [draft, setDraft] = useState(() => draftFor(currencies[0] ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useSubmitOnce();
  const { currency, rateInput } = draft;

  function submit(confirmed: boolean) {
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

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!disabled) submit(false);
  }

  if (currencies.length === 0) {
    return (
      <div className="card flex flex-col gap-2">
        <h2 className="section-title">Exchange rate</h2>
        <p className="text-sm text-(--muted)">No other currencies recorded yet.</p>
      </div>
    );
  }

  return (
    <div className="card flex flex-col gap-4">
      <h2 className="section-title">Exchange rate</h2>

      {confirming ? (
        <ConfirmPanel
          title="Recalculate balances?"
          headingLevel={3}
          confirmLabel="Save new rate"
          tone="primary"
          pending={pending}
          error={null}
          onConfirm={() => submit(true)}
          onCancel={() => setConfirming(false)}
        >
          <p>
            A payment has already been settled on this trip. Saving 1 {currency} ={" "}
            {rateInput.trim()} {tripCurrency} recalculates the balances.
          </p>
        </ConfirmPanel>
      ) : (
        <>
          <Field id="rateCurrency" label="Currency">
            {(control) => (
              <select
                {...control}
                value={currency}
                onChange={(e) => {
                  setDraft(draftFor(e.target.value));
                  setError(null);
                  setSaved(false);
                }}
              >
                {currencies.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field
              id="rateValue"
              label={`Rate (1 ${currency} = ? ${tripCurrency})`}
              error={error}
              hint={hint?.(currency)}
            >
              {(control) => (
                <input
                  {...control}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={rateInput}
                  onChange={(e) => setDraft({ currency, rateInput: e.target.value })}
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
        </>
      )}
    </div>
  );
}
