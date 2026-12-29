import Field from "@/components/Field";
import { MAX_NAME_LENGTH } from "@/lib/names";

// The one input for a person's name. Each form decides its own blank message.
export default function NameField({
  id,
  value,
  onChange,
  error,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange(value: string): void;
  error: string | null;
  autoFocus?: boolean;
}) {
  return (
    <Field id={id} label="Your name" error={error}>
      {(control) => (
        <input
          {...control}
          type="text"
          autoComplete="given-name"
          autoFocus={autoFocus}
          maxLength={MAX_NAME_LENGTH}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}
