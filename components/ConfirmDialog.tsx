"use client";

import { useEffect, type ComponentProps } from "react";
import { ConfirmBody } from "@/components/ConfirmPanel";
import Dialog from "@/components/Dialog";

/** A confirmation in a window. Escape does what "Cancel" does, and nothing while pending. */
export default function ConfirmDialog({
  title,
  ...body
}: { title: string } & Omit<
  ComponentProps<typeof ConfirmBody>,
  "scrollText"
>) {
  const { pending } = body;

  // A browser closes a dialog on a second Escape whatever its cancel handler
  // says, so the key itself is stopped. Disabled buttons hold no focus, hence
  // the listener on the window.
  useEffect(() => {
    if (!pending) return;
    const stopEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", stopEscape);
    return () => window.removeEventListener("keydown", stopEscape);
  }, [pending]);

  return (
    <Dialog
      title={title}
      onClose={() => {
        if (!pending) body.onCancel();
      }}
    >
      <ConfirmBody {...body} scrollText />
    </Dialog>
  );
}
