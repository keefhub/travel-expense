"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";

/**
 * Stops Escape while `pending`. A browser closes a dialog on a second Escape whatever its cancel
 * handler says, so the key itself is stopped. Disabled buttons hold no focus, hence the listener on
 * the window.
 */
export function useBlockEscape(pending: boolean): void {
  useEffect(() => {
    if (!pending) return;
    const stopEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", stopEscape);
    return () => window.removeEventListener("keydown", stopEscape);
  }, [pending]);
}

/**
 * The one window shell: a sheet from the bottom on a phone, a centred window above that.
 *
 * It is a native modal `<dialog>`, so the browser keeps focus inside, makes the page behind it
 * inert and gives focus back to the opener on close. Mount it to open it. Escape does what
 * "Cancel" does; a press outside does nothing, so typed text is never lost to a stray tap.
 * Mark the control that should take focus with `data-initial-focus`; otherwise the first one does.
 */
export default function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();

    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = overflow;
      dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex flex-col gap-4">
        <h2 id={titleId} className="section-title">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
