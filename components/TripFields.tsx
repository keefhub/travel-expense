import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import Field from "@/components/Field";

/** The destination select, shared by trip setup and trip settings. */
export function CountryField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (country: string) => void;
  error?: string;
}) {
  return (
    <Field id="destinationCountry" label="Destination country" error={error}>
      {(control) => (
        <select {...control} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select a country</option>
          {SUPPORTED_COUNTRIES.map((c) => (
            <option key={c.code} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** The optional budget, shared by trip setup and trip settings. */
export function BudgetField({
  value,
  onChange,
  error,
  hint,
}: {
  value: string;
  onChange: (budget: string) => void;
  error?: string;
  hint?: string | null;
}) {
  return (
    <Field id="budget" label="Budget (optional)" error={error} hint={hint}>
      {(control) => (
        <input
          {...control}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono"
        />
      )}
    </Field>
  );
}
