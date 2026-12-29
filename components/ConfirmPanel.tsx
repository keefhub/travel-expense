import type { ReactNode } from "react";

export default function ConfirmPanel({
  title,
  headingLevel,
  children,
  confirmLabel,
  tone,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  headingLevel: 1 | 2 | 3;
  children: ReactNode;
  confirmLabel: string;
  tone: "danger" | "primary";
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const Heading = `h${headingLevel}` as const;
  // A level 1 panel is a whole screen; a lower one sits inside a padded section.
  const isScreen = headingLevel === 1;

  return (
    <div className={isScreen ? "flex flex-col gap-4 p-4" : "flex flex-col gap-4"}>
      <Heading className={isScreen ? "text-xl font-semibold" : "font-semibold"}>{title}</Heading>
      <div role="alert" className="flex flex-col gap-2">
        {children}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className={tone === "danger" ? "btn-danger" : "btn-primary"}
        >
          {pending ? "Working..." : confirmLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className="btn-secondary">
          Cancel
        </button>
      </div>
    </div>
  );
}
