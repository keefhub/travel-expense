import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import DateField from "@/components/DateField";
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

const DATE_HINT = "Tap the field to pick a date from the calendar.";

/** The start and end dates, shared by trip setup and trip settings. */
export function DateRangeFields({
  startDate,
  endDate,
  errors,
  onChange,
}: {
  startDate: string;
  endDate: string;
  errors: { startDate?: string; endDate?: string };
  onChange: (dates: { startDate: string; endDate: string }) => void;
}) {
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-3">
      <DateField
        id="startDate"
        label="Start date"
        value={startDate}
        onChange={(value) => onChange({ startDate: value, endDate })}
        error={errors.startDate}
        hint={DATE_HINT}
      />
      <DateField
        id="endDate"
        label="End date"
        value={endDate}
        onChange={(value) => onChange({ startDate, endDate: value })}
        error={errors.endDate}
        hint={DATE_HINT}
      />
    </div>
  );
}
