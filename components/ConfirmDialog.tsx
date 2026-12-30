import type { ComponentProps } from "react";
import { ConfirmBody } from "@/components/ConfirmPanel";
import Dialog from "@/components/Dialog";

/** A confirmation in a window. Escape does what "Cancel" does, and nothing while pending. */
export default function ConfirmDialog({
  title,
  ...body
}: { title: string } & ComponentProps<typeof ConfirmBody>) {
  return (
    <Dialog
      title={title}
      onClose={() => {
        if (!body.pending) body.onCancel();
      }}
    >
      <ConfirmBody {...body} />
    </Dialog>
  );
}
