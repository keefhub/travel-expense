"use client";

import type { ComponentProps } from "react";
import { ConfirmBody } from "@/components/ConfirmPanel";
import Dialog, { useBlockEscape } from "@/components/Dialog";

/** A confirmation in a window. Escape does what "Cancel" does, and nothing while pending. */
export default function ConfirmDialog({
  title,
  ...body
}: { title: string } & Omit<
  ComponentProps<typeof ConfirmBody>,
  "scrollText"
>) {
  const { pending } = body;

  useBlockEscape(pending);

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
