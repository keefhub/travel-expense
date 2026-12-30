import type { ReactNode } from "react";

/** A confirmation's text, error and buttons. With no `children` there is no text box. */
export function ConfirmBody({
  children,
  confirmLabel,
  tone,
  pending,
  confirmDisabled,
  scrollText,
  error,
  onConfirm,
  onCancel,
}: {
  children?: ReactNode;
  confirmLabel: string;
  tone: "danger" | "primary";
  pending: boolean;
  confirmDisabled?: boolean;
  // A long text scrolls by itself, so the buttons stay in view.
  scrollText?: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      {children && (
        <div
          role="alert"
          className={`notice flex flex-col gap-2 text-[0.9375rem] font-normal text-(--foreground) ${
            tone === "danger" ? "notice-danger" : "notice-neutral"
          }${scrollText ? " max-h-[40dvh] overflow-y-auto" : ""}`}
        >
          {children}
        </div>
      )}
      {error && (
        <p role="alert" className="notice notice-danger">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending || confirmDisabled}
          className={tone === "danger" ? "btn-danger" : "btn-primary"}
        >
          {pending ? "Working..." : confirmLabel}
        </button>
        <button
          type="button"
          data-initial-focus
          onClick={onCancel}
          disabled={pending}
          className="btn-secondary"
        >
          Cancel
        </button>
      </div>
    </>
  );
}

export default function ConfirmPanel({
  title,
  headingLevel,
  ...body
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
    <div className={isScreen ? "page" : "flex flex-col gap-4"}>
      <Heading className={isScreen ? "page-title" : "font-semibold"}>{title}</Heading>
      <ConfirmBody {...body} />
    </div>
  );
}
