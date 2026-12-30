"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { SaveOutcome } from "@/lib/types";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import Dialog from "@/components/Dialog";
import Field from "@/components/Field";

export default function AddCategoryModal({
  add,
  onAdded,
  onCancel,
}: {
  add: (name: string) => SaveOutcome | Promise<SaveOutcome>;
  // The add was saved; `name` is the typed name without its outer spaces.
  onAdded: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  // As in ConfirmDialog: a browser closes a dialog on a second Escape whatever
  // its cancel handler says, so the key itself is stopped while pending.
  useEffect(() => {
    if (!pending) return;
    const stopEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.preventDefault();
    };
    window.addEventListener("keydown", stopEscape);
    return () => window.removeEventListener("keydown", stopEscape);
  }, [pending]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      setError(null);
      const outcome = await add(name);
      if (outcome.saved) {
        onAdded(name.trim());
        return "done";
      }
      if (outcome.message === null) {
        onCancel();
        return "done";
      }
      setError(outcome.message);
      return "again";
    });
  }

  return (
    <Dialog
      title="Add category"
      onClose={() => {
        if (!pending) onCancel();
      }}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field id="newCategoryName" label="Category name" error={error}>
          {(control) => (
            <input
              {...control}
              type="text"
              autoComplete="off"
              data-initial-focus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <button type="submit" className="btn-primary" disabled={pending}>
            Add
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="btn-secondary"
          >
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
