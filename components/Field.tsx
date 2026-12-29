import type { ReactNode } from "react";

interface ControlProps {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

/**
 * A label, its control, and one message below: the error, else the warning, else the hint.
 * Spread the props it passes onto the control, so the message is read out with the field.
 */
export default function Field({
  id,
  label,
  error,
  warning,
  hint,
  className = "",
  children,
}: {
  id: string;
  label: string;
  error?: string | null;
  warning?: string | null;
  hint?: string | null;
  className?: string;
  children: (control: ControlProps) => ReactNode;
}) {
  const messageId = `${id}-message`;

  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error || warning || hint ? messageId : undefined,
      })}
      {error ? (
        <p id={messageId} role="alert">
          {error}
        </p>
      ) : warning ? (
        <p id={messageId} role="status" className="text-sm font-medium text-(--warning)">
          {warning}
        </p>
      ) : hint ? (
        <p id={messageId} className="hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
